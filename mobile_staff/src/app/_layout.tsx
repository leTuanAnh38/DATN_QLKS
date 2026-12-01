import React, { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { AuthProvider, useAuth } from '../contexts/AuthContext';
import { ThemeProvider, useAppTheme } from '../contexts/ThemeContext';
import { ToastProvider } from '../contexts/ToastContext';
import { NotificationProvider, useNotifications } from '../contexts/NotificationContext';
import { resolveNotificationRoute } from '../services/notificationService';

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigation() {
  const { isDark, colors } = useAppTheme();
  const { user, token, isLoading } = useAuth();
  const { refreshUnreadCount, refreshTabBadges } = useNotifications();
  const handledResponseIdRef = useRef<string | null>(null);

  // Giữ native splash cho đến khi AuthContext đọc xong token -> tránh nhấp nháy 2 lần splash
  useEffect(() => {
    if (!isLoading) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [isLoading]);

  // Lắng nghe chạm vào OS Push Notification (cả lúc app đang mở lẫn cold-start từ màn hình khóa)
  useEffect(() => {
    if (Platform.OS === 'web' || isLoading || !token || !user) return;

    const handleNotificationResponse = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const responseId = response.notification?.request?.identifier || '';
      if (responseId && handledResponseIdRef.current === responseId) return;
      handledResponseIdRef.current = responseId;

      const content = response.notification?.request?.content;
      const data = (content?.data || {}) as Record<string, any>;
      const targetRoute = resolveNotificationRoute(
        {
          title: content?.title,
          body: content?.body,
          message: typeof data.message === 'string' ? data.message : undefined,
          notification_type: typeof data.notification_type === 'string' ? data.notification_type : undefined,
          type: typeof data.type === 'string' ? data.type : undefined,
          action_url: typeof data.action_url === 'string' ? data.action_url : undefined,
          screen: typeof data.screen === 'string' ? data.screen : undefined,
          tab: typeof data.tab === 'string' ? data.tab : undefined,
        },
        user
      );

      refreshUnreadCount().catch(() => {});
      refreshTabBadges().catch(() => {});
      router.push(targetRoute as any);
    };

    // Cold-start: app vừa được mở từ 1 thông báo đẩy
    Notifications.getLastNotificationResponseAsync()
      .then((lastResponse) => {
        if (lastResponse) {
          handleNotificationResponse(lastResponse);
        }
      })
      .catch(() => {});

    // Foreground / Background tap
    const sub = Notifications.addNotificationResponseReceivedListener(handleNotificationResponse);
    // Khi nhận push lúc app đang mở -> cập nhật ngay badge chưa đọc + tab badges
    const recvSub = Notifications.addNotificationReceivedListener(() => {
      refreshUnreadCount().catch(() => {});
      refreshTabBadges().catch(() => {});
    });

    return () => {
      sub.remove();
      recvSub.remove();
    };
  }, [isLoading, token, user, refreshUnreadCount, refreshTabBadges]);

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'fade',
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <NotificationProvider>
            <ToastProvider>
              <RootNavigation />
            </ToastProvider>
          </NotificationProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
