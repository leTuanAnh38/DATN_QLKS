import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  Animated,
  PanResponder,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import apiClient from '../../api/client';
import { useAppTheme } from '../../contexts/ThemeContext';
import { styles } from './styles';
import { BookingManagementModalProps } from './types';
import BookingListView from './BookingListView';
import BookingTimelineView from './BookingTimelineView';

export default function BookingManagementModal({
  visible,
  onClose,
  onSelectGuest,
}: BookingManagementModalProps) {
  const { isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [activeMainTab, setActiveMainTab] = useState<'list' | 'timeline'>('list');

  // Bookings for Tab 1 & reload trigger for Tab 2
  const [bookings, setBookings] = useState<any[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [timelineRefreshKey, setTimelineRefreshKey] = useState(0);

  const translateY = useRef(new Animated.Value(0)).current;
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) => gs.dy > 4,
      onPanResponderMove: (_, gs) => {
        if (gs.dy > 0) translateY.setValue(gs.dy);
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dy > 90 || gs.vy > 0.8) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          Animated.timing(translateY, {
            toValue: 600,
            duration: 180,
            useNativeDriver: true,
          }).start(() => onCloseRef.current());
        } else {
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: true,
            bounciness: 6,
          }).start();
        }
      },
    })
  ).current;

  const fetchBookings = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await apiClient.get('/bookings/?no_page=true');
      const list = res.data.results || res.data.bookings || res.data.data || res.data || [];
      setBookings(Array.isArray(list) ? list : []);
    } catch (err: any) {
      console.warn('Lỗi tải danh sách đặt phòng:', err);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      translateY.setValue(0);
    }
    if (visible && activeMainTab === 'list') {
      fetchBookings();
    }
  }, [visible, activeMainTab, fetchBookings, translateY]);

  const handleManualReload = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (activeMainTab === 'list') {
      fetchBookings();
    } else {
      setTimelineRefreshKey((k) => k + 1);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Animated.View
          style={[
            styles.modalContent,
            { paddingBottom: Math.max(insets.bottom, 8), transform: [{ translateY }] },
            !isDark && {
              backgroundColor: '#FFFFFF',
              borderTopColor: '#E2E8F0',
              shadowColor: '#64748B',
            },
          ]}
        >
          {/* Drag indicator (vuốt xuống để đóng) */}
          <View
            style={{ alignItems: 'center', paddingTop: 4, paddingBottom: 10 }}
            {...panResponder.panHandlers}
          >
            <View
              style={{
                width: 38,
                height: 4,
                borderRadius: 2,
                backgroundColor: isDark ? '#334155' : '#CBD5E1',
              }}
            />
          </View>

          {/* Header */}
          <View style={[styles.headerRow, !isDark && { borderBottomColor: '#F1F5F9' }]}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={[styles.headerTitle, !isDark && { color: '#0F172A' }]} numberOfLines={1}>
                Quản Lý Đặt Phòng &amp; Lịch Trình
              </Text>
              <Text style={[styles.headerSubtitle, !isDark && { color: '#64748B' }]} numberOfLines={1}>
                Tra cứu đơn phòng, lịch lưu trú và thông tin khách
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TouchableOpacity
                style={[styles.closeBtn, !isDark && { backgroundColor: '#F1F5F9' }]}
                onPress={handleManualReload}
                activeOpacity={0.7}
                accessibilityLabel="Làm mới"
              >
                <Ionicons name="reload" size={16} color={isDark ? '#F59E0B' : '#D97706'} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.closeBtn, !isDark && { backgroundColor: '#F1F5F9' }]}
                onPress={onClose}
                activeOpacity={0.7}
              >
                <Ionicons name="close" size={20} color={isDark ? '#94A3B8' : '#475569'} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Top Mode Switcher */}
          <View style={styles.modeSwitcher}>
            <TouchableOpacity
              style={[
                styles.modeBtn,
                !isDark && activeMainTab !== 'list' && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
                activeMainTab === 'list' && styles.modeBtnActive,
              ]}
              onPress={() => {
                setActiveMainTab('list');
                Haptics.selectionAsync();
              }}
            >
              <Ionicons
                name="list"
                size={16}
                color={activeMainTab === 'list' ? '#0A0F1D' : isDark ? '#94A3B8' : '#64748B'}
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.modeBtnText,
                  !isDark && activeMainTab !== 'list' && { color: '#64748B' },
                  activeMainTab === 'list' && styles.modeBtnTextActive,
                ]}
                numberOfLines={1}
              >
                Danh sách ({bookings.length})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.modeBtn,
                !isDark && activeMainTab !== 'timeline' && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
                activeMainTab === 'timeline' && styles.modeBtnActive,
              ]}
              onPress={() => {
                setActiveMainTab('timeline');
                Haptics.selectionAsync();
              }}
            >
              <Ionicons
                name="calendar"
                size={16}
                color={activeMainTab === 'timeline' ? '#0A0F1D' : isDark ? '#94A3B8' : '#64748B'}
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.modeBtnText,
                  !isDark && activeMainTab !== 'timeline' && { color: '#64748B' },
                  activeMainTab === 'timeline' && styles.modeBtnTextActive,
                ]}
                numberOfLines={1}
              >
                Lịch lưu trú
              </Text>
            </TouchableOpacity>
          </View>

          {/* Body Tabs */}
          {activeMainTab === 'list' ? (
            <BookingListView
              bookings={bookings}
              loading={loadingList}
              isDark={isDark}
              onSelectGuest={onSelectGuest}
            />
          ) : (
            <BookingTimelineView
              isDark={isDark}
              refreshKey={timelineRefreshKey}
              onSelectGuest={onSelectGuest}
            />
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

