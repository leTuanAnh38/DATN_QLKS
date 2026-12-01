import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import apiClient from '../api/client';
import { savePushToken } from './authStorage';

// Cấu hình hiển thị notification khi app đang mở (Foreground)
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
    priority: Notifications.AndroidNotificationPriority.HIGH,
  }),
});

export async function registerForPushNotifications(): Promise<string | null> {
  let token: string | null = null;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('hotel-staff-alerts', {
      name: 'Khách sạn TA - Báo động tác nghiệp',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#D97706',
    });
  }

  if (Device.isDevice) {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      console.warn('Người dùng chưa cấp quyền nhận thông báo Push!');
      return null;
    }

    try {
      const projectId =
        Constants?.expoConfig?.extra?.eas?.projectId ??
        Constants?.easConfig?.projectId;

      if (!projectId) {
        console.log('[PUSH_SERVICE] Đang chạy Expo Go (chưa liên kết EAS Project ID). Bỏ qua push token.');
        return null;
      }

      // Lấy Expo push token
      const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
      token = tokenData.data;

      if (token) {
        await savePushToken(token);
        // Gửi token lên Backend Django
        await apiClient.post('/notifications/register-device/', {
          expo_push_token: token,
          device_name: `${Device.modelName || 'iPhone'} (${Device.osName || 'iOS'} ${Device.osVersion || ''})`,
          platform: Platform.OS,
        });
        console.log('[PUSH_SERVICE] Đăng ký Push Token thành công:', token);
      }
    } catch (err) {
      console.log('[PUSH_SERVICE] Không lấy được Push Token:', err);
    }
  } else {
    console.log('[PUSH_SERVICE] Cần chạy trên thiết bị vật lý thật (iPhone 14 Pro) để nhận Push Notification.');
  }

  return token;
}

export async function unregisterPushNotification(token: string): Promise<void> {
  try {
    if (token) {
      await apiClient.post('/notifications/unregister-device/', {
        expo_push_token: token,
      });
    }
  } catch (err) {
    console.warn('[PUSH_SERVICE] Lỗi hủy đăng ký push token:', err);
  }
}

export type StaffTabRoute =
  | '/(tabs)/housekeeping'
  | '/(tabs)/services'
  | '/(tabs)/transport'
  | '/(tabs)/maintenance'
  | '/(tabs)/lost_found'
  | '/(tabs)/profile';

/**
 * Xác định tab đích khi nhân viên chạm thông báo (dùng chung cho cả OS Push lẫn NotificationBell),
 * đồng thời tôn trọng phân quyền hiển thị tab theo RBAC.
 */
export function resolveNotificationRoute(
  payload: {
    title?: string | null;
    message?: string | null;
    body?: string | null;
    notification_type?: string | null;
    type?: string | null;
    action_url?: string | null;
    screen?: string | null;
    tab?: string | null;
  },
  user?: { role?: string | null; is_superuser?: boolean } | null
): StaffTabRoute {
  const role = user?.role || '';
  const isFullOps =
    Boolean(user?.is_superuser) ||
    ['admin', 'owner', 'manager', 'receptionist'].includes(role);
  const canMaintenance = isFullOps || role === 'technician';
  const canLostFound = isFullOps || ['housekeeper', 'service_staff'].includes(role);
  const canTransport = isFullOps || role === 'service_staff';
  const canServices = isFullOps || ['service_staff', 'housekeeper', 'cashier'].includes(role);

  const fallbackRoute: StaffTabRoute =
    role === 'service_staff'
      ? '/(tabs)/services'
      : role === 'technician'
      ? '/(tabs)/maintenance'
      : '/(tabs)/housekeeping';

  const pick = (target: StaffTabRoute, allowed: boolean): StaffTabRoute =>
    allowed ? target : fallbackRoute;

  const combined = [
    payload.title,
    payload.message,
    payload.body,
    payload.action_url,
    payload.screen,
    payload.tab,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  const type = String(payload.notification_type || payload.type || '').toLowerCase();

  // 1. Kỹ thuật & Bảo trì
  if (
    combined.includes('bảo trì') ||
    combined.includes('hỏng') ||
    combined.includes('sửa') ||
    type === 'maintenance' ||
    combined.includes('maintenance')
  ) {
    return pick('/(tabs)/maintenance', canMaintenance);
  }

  // 2. Đồ thất lạc / bỏ quên
  if (
    combined.includes('thất lạc') ||
    combined.includes('bỏ quên') ||
    combined.includes('tài sản') ||
    type === 'lost_found' ||
    combined.includes('lost-found') ||
    combined.includes('lost_found')
  ) {
    return pick('/(tabs)/lost_found', canLostFound);
  }

  // 3. Đội xe / Đưa đón sân bay
  if (
    /(?:^|[\s\-\/(\[])xe(?=$|[\s\-\/)\],.!?])/i.test(combined) ||
    combined.includes('đưa đón') ||
    combined.includes('transfer') ||
    combined.includes('sân bay') ||
    type === 'transport' ||
    combined.includes('transport')
  ) {
    return pick('/(tabs)/transport', canTransport);
  }

  // 4. Dịch vụ F&B, Spa, Giặt là
  if (
    combined.includes('f&b') ||
    combined.includes('spa') ||
    combined.includes('món') ||
    combined.includes('giặt') ||
    combined.includes('phục vụ') ||
    type === 'service' ||
    combined.includes('service')
  ) {
    return pick('/(tabs)/services', canServices);
  }

  // 5. Buồng phòng / Minibar / Check-in / Check-out
  return fallbackRoute;
}
