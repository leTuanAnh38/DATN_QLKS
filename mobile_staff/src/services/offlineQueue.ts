import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { useSyncExternalStore } from 'react';
import * as Haptics from 'expo-haptics';

const LEGACY_QUEUE_STORAGE_KEY = 'ta_hotel_offline_queue_v1';
const QUEUE_META_KEY = 'ta_hotel_offline_queue_v2_meta';
const QUEUE_CHUNK_PREFIX = 'ta_hotel_offline_queue_v2_c';
const CHUNK_SIZE_BYTES = 1800;
const MAX_CHUNKS = 20; // ~36KB dung lượng an toàn trên SecureStore mà không cần thêm native module

export interface OfflineQueueItem {
  id: string;
  description: string;
  url: string;
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  data?: any;
  createdAt: string;
  retryCount: number;
  lastError?: string;
  status: 'pending' | 'syncing' | 'failed';
}

let queueCache: OfflineQueueItem[] = [];
let isProcessing = false;
let isLoaded = false;
const listeners = new Set<() => void>();
const syncedListeners = new Set<(syncedCount: number) => void>();

/** Đăng ký lắng nghe khi hàng đợi ngoại tuyến đồng bộ thành công >= 1 tác vụ để màn hình tự làm mới */
export function subscribeQueueSynced(listener: (syncedCount: number) => void): () => void {
  syncedListeners.add(listener);
  return () => {
    syncedListeners.delete(listener);
  };
}

function notifyQueueSynced(syncedCount: number) {
  syncedListeners.forEach((listener) => {
    try {
      listener(syncedCount);
    } catch {}
  });
}

function notifyListeners() {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {}
  });
}

/** Lưu danh sách hàng đợi bằng cơ chế chia mảnh (chunked SecureStore) tránh cắt mất dữ liệu 2KB */
async function persistQueue(): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(LEGACY_QUEUE_STORAGE_KEY, JSON.stringify(queueCache));
      }
      return;
    }

    const maxBytes = CHUNK_SIZE_BYTES * MAX_CHUNKS;
    let listToSave = [...queueCache];
    let serialized = JSON.stringify(listToSave);
    while (serialized.length > maxBytes && listToSave.length > 1) {
      const failedIdx = listToSave.findIndex((it) => it.status === 'failed');
      if (failedIdx >= 0) {
        listToSave.splice(failedIdx, 1);
      } else {
        listToSave.shift();
      }
      serialized = JSON.stringify(listToSave);
    }
    if (listToSave.length !== queueCache.length) {
      queueCache = listToSave;
    }

    const prevMetaRaw = await SecureStore.getItemAsync(QUEUE_META_KEY);
    const prevCount = prevMetaRaw ? Number.parseInt(prevMetaRaw, 10) || 0 : 0;

    if (listToSave.length === 0) {
      await SecureStore.setItemAsync(QUEUE_META_KEY, '0');
      for (let i = 0; i < prevCount; i++) {
        await SecureStore.deleteItemAsync(`${QUEUE_CHUNK_PREFIX}${i}`).catch(() => {});
      }
      await SecureStore.deleteItemAsync(LEGACY_QUEUE_STORAGE_KEY).catch(() => {});
      return;
    }

    const chunks: string[] = [];
    for (let offset = 0; offset < serialized.length; offset += CHUNK_SIZE_BYTES) {
      chunks.push(serialized.slice(offset, offset + CHUNK_SIZE_BYTES));
    }

    for (let i = 0; i < chunks.length; i++) {
      await SecureStore.setItemAsync(`${QUEUE_CHUNK_PREFIX}${i}`, chunks[i]);
    }
    await SecureStore.setItemAsync(QUEUE_META_KEY, String(chunks.length));
    for (let i = chunks.length; i < prevCount; i++) {
      await SecureStore.deleteItemAsync(`${QUEUE_CHUNK_PREFIX}${i}`).catch(() => {});
    }
    await SecureStore.deleteItemAsync(LEGACY_QUEUE_STORAGE_KEY).catch(() => {});
  } catch (err) {
    console.warn('[OFFLINE_QUEUE] Không thể lưu queue vào SecureStore:', err);
  }
}

/** Tải danh sách hàng đợi từ SecureStore (hỗ trợ migrate từ khóa v1 cũ) */
export async function loadOfflineQueue(): Promise<OfflineQueueItem[]> {
  try {
    let raw: string | null = null;
    if (Platform.OS === 'web') {
      raw =
        typeof window !== 'undefined' && window.localStorage
          ? window.localStorage.getItem(LEGACY_QUEUE_STORAGE_KEY)
          : null;
    } else {
      const metaRaw = await SecureStore.getItemAsync(QUEUE_META_KEY);
      if (metaRaw !== null) {
        const chunkCount = Number.parseInt(metaRaw, 10) || 0;
        if (chunkCount > 0) {
          const parts: string[] = [];
          for (let i = 0; i < chunkCount; i++) {
            const part = await SecureStore.getItemAsync(`${QUEUE_CHUNK_PREFIX}${i}`);
            if (part === null) {
              parts.length = 0;
              break;
            }
            parts.push(part);
          }
          raw = parts.length > 0 ? parts.join('') : null;
        }
      } else {
        raw = await SecureStore.getItemAsync(LEGACY_QUEUE_STORAGE_KEY);
      }
    }
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        // Reset trạng thái 'syncing' về 'pending' nếu app bị đóng đột ngột
        queueCache = parsed.map((item) => ({
          ...item,
          status: item.status === 'syncing' ? 'pending' : item.status,
        }));
      }
    } else {
      queueCache = [];
    }
  } catch (err) {
    console.warn('[OFFLINE_QUEUE] Lỗi tải queue từ SecureStore:', err);
    queueCache = [];
  } finally {
    isLoaded = true;
    notifyListeners();
  }
  return queueCache;
}

// Tự động nạp queue khi file được nạp
loadOfflineQueue();

/** Lấy danh sách hàng đợi hiện tại */
export function getOfflineQueue(): OfflineQueueItem[] {
  return queueCache;
}

/** Thêm một tác vụ vào hàng đợi ngoại tuyến */
export async function enqueueOfflineAction(action: {
  description: string;
  url: string;
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  data?: any;
}): Promise<OfflineQueueItem> {
  if (!isLoaded) {
    await loadOfflineQueue();
  }

  const newItem: OfflineQueueItem = {
    id: `queue_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    description: action.description,
    url: action.url,
    method: action.method,
    data: action.data,
    createdAt: new Date().toISOString(),
    retryCount: 0,
    status: 'pending',
  };

  queueCache = [...queueCache, newItem];
  await persistQueue();
  notifyListeners();
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);

  return newItem;
}

/** Xóa một tác vụ khỏi hàng đợi */
export async function removeQueueItem(id: string): Promise<void> {
  queueCache = queueCache.filter((item) => item.id !== id);
  await persistQueue();
  notifyListeners();
}

/** Xóa toàn bộ hàng đợi ngoại tuyến */
export async function clearOfflineQueue(): Promise<void> {
  queueCache = [];
  await persistQueue();
  notifyListeners();
}

/**
 * Xử lý tuần tự các tác vụ trong hàng đợi ngoại tuyến và gửi lên máy chủ
 */
export async function processOfflineQueue(
  onProgress?: (synced: number, total: number) => void
): Promise<{ success: number; failed: number; remaining: number }> {
  if (isProcessing) {
    return { success: 0, failed: 0, remaining: queueCache.length };
  }

  if (!isLoaded) {
    await loadOfflineQueue();
  }

  if (queueCache.length === 0) {
    return { success: 0, failed: 0, remaining: 0 };
  }

  isProcessing = true;
  notifyListeners();

  let successCount = 0;
  let failedCount = 0;
  const itemsToProcess = [...queueCache];

  // Tránh import vòng: import dynamic apiClient
  const { default: apiClient } = await import('../api/client');

  for (let i = 0; i < itemsToProcess.length; i++) {
    const item = itemsToProcess[i];

    // Cập nhật trạng thái đang gửi
    queueCache = queueCache.map((it) =>
      it.id === item.id ? { ...it, status: 'syncing' as const } : it
    );
    notifyListeners();

    try {
      const response = await apiClient.request({
        url: item.url,
        method: item.method,
        data: item.data,
        timeout: 10000,
      });

      if (response.status >= 200 && response.status < 300) {
        successCount++;
        // Gỡ bỏ tác vụ đã gửi thành công
        queueCache = queueCache.filter((it) => it.id !== item.id);
        await persistQueue();
        notifyListeners();
      } else {
        throw new Error(`HTTP ${response.status}`);
      }
    } catch (err: any) {
      failedCount++;
      const isNetworkError = !err.response;
      const errorMsg =
        err.response?.data?.message ||
        err.response?.data?.detail ||
        err.message ||
        'Không thể kết nối máy chủ';

      queueCache = queueCache.map((it) =>
        it.id === item.id
          ? {
              ...it,
              status: 'failed' as const,
              retryCount: it.retryCount + 1,
              lastError: errorMsg,
            }
          : it
      );
      await persistQueue();
      notifyListeners();

      // Nếu là lỗi mất mạng, tạm dừng xử lý các tác vụ tiếp theo để tránh gọi thừa
      if (isNetworkError) {
        break;
      }
    }

    if (onProgress) {
      onProgress(i + 1, itemsToProcess.length);
    }
  }

  isProcessing = false;
  notifyListeners();

  if (successCount > 0) {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    notifyQueueSynced(successCount);
  }

  return {
    success: successCount,
    failed: failedCount,
    remaining: queueCache.length,
  };
}

/** Kiểm tra trạng thái đang xử lý đồng bộ */
export function isOfflineQueueProcessing(): boolean {
  return isProcessing;
}

/** Hook React theo dõi danh sách hàng đợi ngoại tuyến (Reactive) */
export function useOfflineQueue(): OfflineQueueItem[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => queueCache,
    () => []
  );
}

/** Hook React theo dõi số lượng tác vụ đang chờ */
export function useOfflineQueueCount(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => queueCache.length,
    () => 0
  );
}

