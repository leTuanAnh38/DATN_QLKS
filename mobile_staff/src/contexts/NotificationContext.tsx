import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import * as Haptics from 'expo-haptics';
import apiClient from '../api/client';
import { useAuth } from './AuthContext';
import { isTransportService, isHousekeepingService } from '../components/services/serviceHelpers';

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  notification_type: string;
  is_read: boolean;
  created_at: string;
  action_url?: string;
}

export type TabBadgeKey = 'housekeeping' | 'services' | 'transport' | 'maintenance';

export type TabBadges = Record<TabBadgeKey, number>;

interface NotificationContextValue {
  notifications: NotificationItem[];
  unreadCount: number;
  totalCount: number;
  loading: boolean;
  tabBadges: TabBadges;
  fetchNotifications: (isSilent?: boolean) => Promise<void>;
  refreshUnreadCount: () => Promise<void>;
  refreshTabBadges: () => Promise<void>;
  setTabBadge: (key: TabBadgeKey, count: number) => void;
  markAsRead: (id: number) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  clearRead: () => Promise<boolean>;
}

const DEFAULT_BADGES: TabBadges = {
  housekeeping: 0,
  services: 0,
  transport: 0,
  maintenance: 0,
};

const NotificationContext = createContext<NotificationContextValue>({
  notifications: [],
  unreadCount: 0,
  totalCount: 0,
  loading: false,
  tabBadges: DEFAULT_BADGES,
  fetchNotifications: async () => {},
  refreshUnreadCount: async () => {},
  refreshTabBadges: async () => {},
  setTabBadge: () => {},
  markAsRead: async () => {},
  markAllAsRead: async () => {},
  clearRead: async () => false,
});

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, token } = useAuth();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [tabBadges, setTabBadges] = useState<TabBadges>(DEFAULT_BADGES);
  const isAuthenticated = Boolean(token && user);
  const badgeSyncInFlight = useRef(false);

  const setTabBadge = useCallback((key: TabBadgeKey, count: number) => {
    const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
    setTabBadges((prev) => (prev[key] === safeCount ? prev : { ...prev, [key]: safeCount }));
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await apiClient.get('/notifications/unread-count/');
      const count = res.data?.unread_count;
      if (typeof count === 'number') {
        setUnreadCount(count);
      }
    } catch {
      // Bỏ qua lỗi mạng tạm thời trong lúc poll nền
    }
  }, [isAuthenticated]);

  const fetchNotifications = useCallback(
    async (isSilent = false) => {
      if (!isAuthenticated) return;
      try {
        if (!isSilent) setLoading(true);
        const res = await apiClient.get('/notifications/', {
          params: { page_size: 30 },
        });
        const data = res.data;
        const list = Array.isArray(data.results || data.data) ? (data.results || data.data) : [];
        const unread =
          typeof data.unread_count === 'number'
            ? data.unread_count
            : list.filter((n: NotificationItem) => !n.is_read).length;
        const rawTotal =
          typeof data.total_count === 'number'
            ? data.total_count
            : typeof data.all_count === 'number'
            ? data.all_count
            : typeof data.count === 'number'
            ? data.count
            : list.length;

        setNotifications(list);
        setUnreadCount(unread);
        setTotalCount(Math.max(rawTotal, unread, list.length));
      } catch (e) {
        console.warn('Lỗi lấy thông báo:', e);
      } finally {
        setLoading(false);
      }
    },
    [isAuthenticated]
  );

  /** Đồng bộ nhẹ số badge tác vụ cần xử lý cho các tab có quyền truy cập */
  const refreshTabBadges = useCallback(async () => {
    if (!isAuthenticated || !user || badgeSyncInFlight.current) return;
    badgeSyncInFlight.current = true;

    try {
      const role = user.role || '';
      const isFullOps =
        Boolean(user.is_superuser) ||
        ['admin', 'owner', 'manager', 'receptionist'].includes(role);
      const canHousekeeping =
        isFullOps || ['housekeeper', 'technician', 'service_staff', 'cashier'].includes(role);
      const canServices = isFullOps || ['service_staff', 'housekeeper', 'cashier'].includes(role);
      const canTransport = isFullOps || role === 'service_staff';
      const canMaintenance = isFullOps || role === 'technician';

      const tasks: Promise<void>[] = [];

      if (canHousekeeping) {
        tasks.push(
          apiClient
            .get('/rooms/admin/rooms/')
            .then((res) => {
              const raw = res.data?.results || res.data?.rooms || res.data?.data || res.data || [];
              if (!Array.isArray(raw)) return;
              const urgentRooms = raw.filter(
                (r: any) =>
                  r.status === 'cleaning' ||
                  Boolean(r.is_cleaning_requested) ||
                  r.latest_minibar_check?.status === 'requested'
              ).length;
              setTabBadge('housekeeping', urgentRooms);
            })
            .catch(() => {})
        );
      }

      if (canServices || canTransport) {
        tasks.push(
          apiClient
            .get('/services/requests/?no_page=true')
            .then((res) => {
              const raw = res.data?.results || res.data?.requests || res.data?.data || res.data || [];
              if (!Array.isArray(raw)) return;
              if (canServices) {
                const pendingSvc = raw.filter(
                  (o: any) =>
                    !isTransportService(o) &&
                    !isHousekeepingService(o) &&
                    o.status === 'pending'
                ).length;
                setTabBadge('services', pendingSvc);
              }
              if (canTransport) {
                const pendingTrans = raw.filter(
                  (o: any) => isTransportService(o) && o.status === 'pending'
                ).length;
                setTabBadge('transport', pendingTrans);
              }
            })
            .catch(() => {})
        );
      }

      if (canMaintenance) {
        tasks.push(
          apiClient
            .get('/rooms/maintenance-tickets/')
            .then((res) => {
              const raw = res.data?.results || res.data?.tickets || res.data?.data || res.data || [];
              if (!Array.isArray(raw)) return;
              const openTickets = raw.filter((t: any) => t.status === 'fixing').length;
              setTabBadge('maintenance', openTickets);
            })
            .catch(() => {})
        );
      }

      await Promise.all(tasks);
    } finally {
      badgeSyncInFlight.current = false;
    }
  }, [isAuthenticated, user, setTabBadge]);

  // Reset state khi đăng xuất
  useEffect(() => {
    if (!isAuthenticated) {
      setNotifications([]);
      setUnreadCount(0);
      setTotalCount(0);
      setTabBadges(DEFAULT_BADGES);
    }
  }, [isAuthenticated]);

  // Một vòng poll duy nhất cho toàn app (thay cho 6 vòng poll trùng lặp ở 6 tab)
  useEffect(() => {
    if (!isAuthenticated) return;

    refreshUnreadCount();
    refreshTabBadges();

    let unreadTimer: ReturnType<typeof setInterval> | null = null;
    let badgeTimer: ReturnType<typeof setInterval> | null = null;

    const startTimers = () => {
      if (unreadTimer) clearInterval(unreadTimer);
      if (badgeTimer) clearInterval(badgeTimer);
      unreadTimer = setInterval(() => {
        refreshUnreadCount();
      }, 20000);
      badgeTimer = setInterval(() => {
        refreshTabBadges();
      }, 45000);
    };

    const stopTimers = () => {
      if (unreadTimer) {
        clearInterval(unreadTimer);
        unreadTimer = null;
      }
      if (badgeTimer) {
        clearInterval(badgeTimer);
        badgeTimer = null;
      }
    };

    startTimers();

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshUnreadCount();
        refreshTabBadges();
        startTimers();
      } else {
        stopTimers();
      }
    });

    return () => {
      stopTimers();
      sub.remove();
    };
  }, [isAuthenticated, refreshUnreadCount, refreshTabBadges]);

  const markAsRead = useCallback(async (id: number) => {
    try {
      Haptics.selectionAsync();
      setNotifications((prev) => {
        const target = prev.find((n) => n.id === id);
        if (target && !target.is_read) {
          setUnreadCount((c) => Math.max(0, c - 1));
        }
        return prev.map((n) => (n.id === id ? { ...n, is_read: true } : n));
      });
      await apiClient.patch(`/notifications/${id}/read/`);
    } catch (e) {
      console.warn('Lỗi đánh dấu đã đọc:', e);
    }
  }, []);

  const markAllAsRead = useCallback(async () => {
    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
      await apiClient.patch('/notifications/read-all/');
    } catch (e) {
      console.warn('Lỗi đánh dấu tất cả đã đọc:', e);
    }
  }, []);

  const clearRead = useCallback(async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      await apiClient.delete('/notifications/clear-read/');
      await fetchNotifications(false);
      return true;
    } catch {
      return false;
    }
  }, [fetchNotifications]);

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        totalCount,
        loading,
        tabBadges,
        fetchNotifications,
        refreshUnreadCount,
        refreshTabBadges,
        setTabBadge,
        markAsRead,
        markAllAsRead,
        clearRead,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => useContext(NotificationContext);
