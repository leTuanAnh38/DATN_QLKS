import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, Animated, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from './ThemeContext';

export type ToastType = 'success' | 'info' | 'warning' | 'error';

interface ToastState {
  id: number;
  message: string;
  type: ToastType;
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType, durationMs?: number) => void;
  hideToast: () => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
  hideToast: () => {},
});

const TOAST_META: Record<ToastType, { icon: keyof typeof Ionicons.glyphMap; accent: string }> = {
  success: { icon: 'checkmark-circle', accent: '#10B981' },
  info: { icon: 'information-circle', accent: '#38BDF8' },
  warning: { icon: 'alert-circle', accent: '#F59E0B' },
  error: { icon: 'close-circle', accent: '#EF4444' },
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastState | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(18)).current;
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const hideToast = useCallback(() => {
    clearTimer();
    Animated.parallel([
      Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 18, duration: 180, useNativeDriver: true }),
    ]).start(() => {
      setToast(null);
    });
  }, [clearTimer, opacity, translateY]);

  const showToast = useCallback(
    (message: string, type: ToastType = 'success', durationMs = 2400) => {
      clearTimer();
      setToast({ id: Date.now(), message, type });
      opacity.setValue(0);
      translateY.setValue(18);
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.timing(translateY, { toValue: 0, duration: 200, useNativeDriver: true }),
      ]).start();

      hideTimerRef.current = setTimeout(() => {
        hideToast();
      }, durationMs);
    },
    [clearTimer, hideToast, opacity, translateY]
  );

  useEffect(() => () => clearTimer(), [clearTimer]);

  const meta = toast ? TOAST_META[toast.type] : TOAST_META.success;

  return (
    <ToastContext.Provider value={{ showToast, hideToast }}>
      {children}
      {toast && (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.wrapper,
            {
              bottom: 72 + Math.max(insets.bottom, 8),
              opacity,
              transform: [{ translateY }],
            },
          ]}
        >
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={hideToast}
            style={[
              styles.pill,
              {
                backgroundColor: isDark ? '#111827' : '#0F172A',
                borderColor: `${meta.accent}66`,
              },
            ]}
          >
            <View style={[styles.accentBar, { backgroundColor: meta.accent }]} />
            <Ionicons name={meta.icon} size={18} color={meta.accent} style={styles.icon} />
            <Text style={styles.message} numberOfLines={3}>
              {toast.message}
            </Text>
          </TouchableOpacity>
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
};

export const useToast = () => useContext(ToastContext);

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 9999,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: 420,
    width: '100%',
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 11,
    paddingRight: 14,
    paddingLeft: 10,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 12,
  },
  accentBar: {
    width: 3.5,
    alignSelf: 'stretch',
    borderRadius: 2,
    marginRight: 10,
  },
  icon: {
    marginRight: 8,
  },
  message: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
});

