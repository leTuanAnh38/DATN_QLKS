import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  FlatList,
  RefreshControl,
  ActivityIndicator,
  Animated,
  Dimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../contexts/AuthContext';
import { useAppTheme } from '../contexts/ThemeContext';
import { useNotifications, NotificationItem } from '../contexts/NotificationContext';
import { useToast } from '../contexts/ToastContext';
import { resolveNotificationRoute } from '../services/notificationService';

export type { NotificationItem };

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const DRAWER_WIDTH = Math.min(SCREEN_WIDTH * 0.88, 380);

const formatNotificationText = (text?: string | null): string => {
  if (!text) return '';
  return String(text)
    // Xóa lặp tiền tố "Đoàn Đoàn ..." / "Đoàn 'Đoàn ..." / "Quý đoàn Đoàn ..." (không dùng \b với ký tự Unicode Đ/đ)
    .replace(/(^|\s)(Đoàn|đoàn)\s+(?:Đoàn|đoàn)\s+/g, '$1$2 ')
    .replace(/(^|\s)(Đoàn|đoàn)\s+(['"])(?:Đoàn|đoàn)\s+/g, '$1$2 $3')
    // Bỏ cụm tiếng Anh thừa trong ngoặc như (Cleaning), (Completed), (Maintenance)...
    .replace(/\s*\((?:Cleaning|Completed|Maintenance|Occupied|Available|Pending|Confirmed|Cancelled)\)/gi, '')
    .trim();
};

export default function NotificationBell() {
  const { user } = useAuth();
  const { isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const {
    notifications,
    unreadCount,
    totalCount,
    loading,
    fetchNotifications,
    markAsRead,
    markAllAsRead,
    clearRead: clearReadFromCtx,
  } = useNotifications();
  const [modalVisible, setModalVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});

  const toggleExpand = (item: NotificationItem) => {
    Haptics.selectionAsync();
    if (!item.is_read) {
      markAsRead(item.id);
    }
    setExpandedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }));
  };

  // Animation trượt từ bên phải qua
  const slideAnim = useRef(new Animated.Value(DRAWER_WIDTH)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  const onOpenModal = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setModalVisible(true);
    fetchNotifications(false);
    slideAnim.setValue(DRAWER_WIDTH);
    fadeAnim.setValue(0);
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 260,
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 260,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const onCloseModal = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: DRAWER_WIDTH,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 220,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setModalVisible(false);
    });
  };

  const onRefresh = async () => {
    setRefreshing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await fetchNotifications(true);
    setRefreshing(false);
  };

  // Điều hướng nhanh (Deep link) từ thông báo sang đúng màn hình chuyên trách (có kiểm tra quyền tab theo RBAC)
  const handleNotificationPress = (item: NotificationItem) => {
    if (!item.is_read) {
      markAsRead(item.id);
    }
    onCloseModal();
    const targetRoute = resolveNotificationRoute(item, user);
    router.push(targetRoute as any);
  };

  const handleMarkAllAsRead = async () => {
    if (unreadCount === 0) return;
    await markAllAsRead();
    showToast('Đã đánh dấu đọc tất cả thông báo', 'success');
  };

  // Dọn dẹp thông báo đã đọc
  const clearRead = async () => {
    const ok = await clearReadFromCtx();
    if (ok) {
      showToast('Đã dọn dẹp thông báo đã đọc', 'info');
    } else {
      showToast('Không thể dọn dẹp thông báo', 'error');
    }
  };

  const formatTimeAgo = (isoString: string) => {
    try {
      const now = new Date();
      const past = new Date(isoString);
      if (Number.isNaN(past.getTime())) return '';
      const diffMs = now.getTime() - past.getTime();
      const diffMin = Math.floor(diffMs / 60000);
      if (diffMin < 1) return 'Vừa xong';
      if (diffMin < 60) return `${diffMin} phút trước`;
      const diffHours = Math.floor(diffMin / 60);
      if (diffHours < 24) return `${diffHours} giờ trước`;
      const dd = String(past.getDate()).padStart(2, '0');
      const mm = String(past.getMonth() + 1).padStart(2, '0');
      return `${dd}/${mm}`;
    } catch {
      return '';
    }
  };

  const getNotificationIcon = (title: string, type: string) => {
    const t = (title + ' ' + type).toLowerCase();
    if (t.includes('bảo trì') || t.includes('hỏng') || t.includes('sửa') || type === 'maintenance') {
      return { icon: 'construct', color: '#EF4444', bg: 'rgba(239, 68, 68, 0.15)' };
    }
    if (
      t.includes('thất lạc') ||
      t.includes('bỏ quên') ||
      t.includes('đồ thất lạc') ||
      t.includes('đồ bỏ quên') ||
      t.includes('tài sản') ||
      type === 'lost_found'
    ) {
      return { icon: 'briefcase', color: '#A78BFA', bg: 'rgba(167, 139, 250, 0.15)' };
    }
    if (t.includes('minibar') || t.includes('kiểm phòng') || t.includes('hóa đơn')) {
      return { icon: 'wine', color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.15)' };
    }
    if (
      /(?:^|[\s\-\/(\[])xe(?=$|[\s\-\/)\],.!?])/i.test(t) ||
      t.includes('đưa đón') ||
      t.includes('sân bay') ||
      type === 'transport'
    ) {
      return { icon: 'car-sport', color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.15)' };
    }
    if (t.includes('món') || t.includes('phục vụ') || t.includes('dịch vụ') || type === 'service') {
      return { icon: 'restaurant', color: '#10B981', bg: 'rgba(16, 185, 129, 0.15)' };
    }
    return { icon: 'notifications', color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.15)' };
  };

  const filteredList = notifications.filter((n) => {
    if (filter === 'unread') return !n.is_read;
    return true;
  });

  return (
    <>
      {/* 1. Nút Chuông Icon Trên Góc Màn Hình */}
      <TouchableOpacity
        style={[
          styles.bellButton,
          !isDark && {
            backgroundColor: '#FFFFFF',
            borderColor: '#E2E8F0',
            shadowColor: '#64748B',
            shadowOffset: { width: 0, height: 1 },
            shadowOpacity: 0.08,
            shadowRadius: 3,
            elevation: 2,
          },
        ]}
        onPress={onOpenModal}
        activeOpacity={0.7}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      >
        <Ionicons
          name={unreadCount > 0 ? 'notifications' : 'notifications-outline'}
          size={18}
          color="#F59E0B"
        />
        {unreadCount > 0 && (
          <View style={[styles.badgeContainer, !isDark && { borderColor: '#FFFFFF' }]}>
            <Text style={styles.badgeText}>
              {unreadCount > 9 ? '9+' : unreadCount}
            </Text>
          </View>
        )}
      </TouchableOpacity>

      {/* 2. Drawer Hiển Thị Danh Sách Thông Báo PMS Trượt Từ Bên Phải Qua */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="none"
        onRequestClose={onCloseModal}
      >
        <View style={styles.modalOverlay}>
          {/* Backdrop tối mờ dần - chạm vào để đóng */}
          <Animated.View style={[styles.backdropTouchable, { opacity: fadeAnim }]}>
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              onPress={onCloseModal}
              activeOpacity={1}
            />
          </Animated.View>

          {/* Drawer trượt từ bên phải */}
          <Animated.View
            style={[
              styles.drawerContent,
              {
                width: DRAWER_WIDTH,
                paddingTop: Math.max(insets.top + 12, 24),
                paddingBottom: Math.max(insets.bottom + 14, 24),
                transform: [{ translateX: slideAnim }],
              },
              !isDark && {
                backgroundColor: '#FFFFFF',
                borderLeftColor: '#E2E8F0',
                shadowColor: '#64748B',
              },
            ]}
          >
            {/* Header Drawer */}
            <View style={[styles.headerRow, !isDark && { borderBottomColor: '#F1F5F9' }]}>
              <View style={styles.headerTitleBox}>
                <View style={[styles.bellIconCircle, !isDark && { backgroundColor: 'rgba(245, 158, 11, 0.1)', borderColor: 'rgba(245, 158, 11, 0.25)' }]}>
                  <Ionicons name="notifications" size={18} color="#F59E0B" />
                </View>
                <View>
                  <Text style={[styles.headerTitle, !isDark && { color: '#0F172A' }]}>Thông Báo PMS</Text>
                  <Text style={[styles.headerSubtitle, !isDark && { color: '#64748B' }]}>
                    {unreadCount > 0
                      ? `${unreadCount} thông báo chưa đọc`
                      : 'Đã xem tất cả thông báo'}
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={[styles.closeBtn, !isDark && { backgroundColor: '#F1F5F9' }]}
                onPress={onCloseModal}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="arrow-forward" size={18} color={isDark ? '#94A3B8' : '#475569'} />
              </TouchableOpacity>
            </View>

            {/* Dải Thao Tác & Bộ Lọc */}
            <View style={styles.filterActionBar}>
              <View style={[styles.filterTabs, !isDark && { backgroundColor: '#F1F5F9' }]}>
                <TouchableOpacity
                  style={[
                    styles.filterTab,
                    filter === 'all' && (isDark ? styles.filterTabActive : { backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 2, elevation: 1 }),
                  ]}
                  onPress={() => setFilter('all')}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      styles.filterTabText,
                      !isDark && { color: filter === 'all' ? '#0F172A' : '#64748B' },
                      filter === 'all' && isDark && styles.filterTabTextActive,
                    ]}
                  >
                    Tất cả ({Math.max(totalCount, unreadCount, notifications.length)})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.filterTab,
                    filter === 'unread' && (isDark ? styles.filterTabActive : { backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 2, elevation: 1 }),
                  ]}
                  onPress={() => setFilter('unread')}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      styles.filterTabText,
                      !isDark && { color: filter === 'unread' ? '#0F172A' : '#64748B' },
                      filter === 'unread' && isDark && styles.filterTabTextActive,
                    ]}
                  >
                    Chưa đọc ({unreadCount})
                  </Text>
                </TouchableOpacity>
              </View>

              {unreadCount > 0 && (
                <TouchableOpacity
                  style={[
                    styles.markAllBtn,
                    !isDark && {
                      backgroundColor: '#ECFDF5',
                      borderColor: '#A7F3D0',
                    },
                  ]}
                  onPress={handleMarkAllAsRead}
                  activeOpacity={0.7}
                >
                  <Ionicons
                    name="checkmark-done"
                    size={14}
                    color={isDark ? '#34D399' : '#047857'}
                    style={{ marginRight: 3 }}
                  />
                  <Text style={[styles.markAllText, !isDark && { color: '#047857' }]}>
                    Đã đọc hết
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Danh Sách Thông Báo */}
            {loading && notifications.length === 0 ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="small" color="#F59E0B" />
                <Text style={styles.loadingText}>Đang tải thông báo...</Text>
              </View>
            ) : filteredList.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons name="file-tray-outline" size={48} color={isDark ? '#334155' : '#CBD5E1'} />
                <Text style={[styles.emptyTitle, !isDark && { color: '#334155' }]}>
                  {filter === 'unread'
                    ? 'Không có thông báo chưa đọc'
                    : 'Chưa có thông báo nào'}
                </Text>
                <Text style={[styles.emptySubtitle, !isDark && { color: '#94A3B8' }]}>
                  Các phát sinh về buồng phòng, sửa chữa, khách hàng sẽ hiển thị ở đây.
                </Text>
              </View>
            ) : (
              <FlatList
                data={filteredList}
                keyExtractor={(item) => String(item.id)}
                showsVerticalScrollIndicator={false}
                refreshControl={
                  <RefreshControl
                    refreshing={refreshing}
                    onRefresh={onRefresh}
                    tintColor="#F59E0B"
                    colors={['#F59E0B']}
                    progressBackgroundColor={isDark ? '#1E293B' : '#FFFFFF'}
                  />
                }
                contentContainerStyle={{ paddingBottom: 20 }}
                renderItem={({ item }) => {
                  const cleanTitle = formatNotificationText(item.title);
                  const cleanMessage = formatNotificationText(item.message);
                  const iconConfig = getNotificationIcon(cleanTitle, item.notification_type);
                  const isLongMessage = cleanMessage.length > 140 || cleanMessage.includes('\n');
                  const isExpanded = Boolean(expandedIds[item.id]);

                  return (
                    <TouchableOpacity
                      style={[
                        styles.notifCard,
                        !isDark && {
                          backgroundColor: '#FFFFFF',
                          borderColor: '#E2E8F0',
                          shadowColor: '#64748B',
                          shadowOffset: { width: 0, height: 1 },
                          shadowOpacity: 0.05,
                          shadowRadius: 3,
                          elevation: 1,
                        },
                        !item.is_read && (isDark ? styles.notifCardUnread : {
                          backgroundColor: '#F0FDF4',
                          borderColor: '#BBF7D0',
                        }),
                      ]}
                      onPress={() => handleNotificationPress(item)}
                      activeOpacity={0.75}
                    >
                      <View style={[styles.notifIconCircle, { backgroundColor: iconConfig.bg }]}>
                        <Ionicons name={iconConfig.icon as any} size={18} color={iconConfig.color} />
                      </View>

                      <View style={styles.notifTextBox}>
                        <View style={styles.notifTitleRow}>
                          <Text
                            style={[
                              styles.notifTitle,
                              !isDark && { color: '#1E293B' },
                              !item.is_read && (isDark ? styles.notifTitleUnread : { color: '#0F172A', fontWeight: '900' }),
                            ]}
                          >
                            {cleanTitle}
                          </Text>
                          {!item.is_read && <View style={styles.unreadDot} />}
                        </View>

                        <Text
                          style={[styles.notifMessage, !isDark && { color: '#475569' }]}
                          numberOfLines={isLongMessage && !isExpanded ? 4 : undefined}
                        >
                          {cleanMessage}
                        </Text>

                        {isLongMessage && (
                          <TouchableOpacity
                            style={styles.expandBtn}
                            onPress={(e) => {
                              e.stopPropagation();
                              toggleExpand(item);
                            }}
                            activeOpacity={0.7}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 12 }}
                          >
                            <Text style={[styles.expandBtnText, !isDark && { color: '#B45309' }]}>
                              {isExpanded ? 'Thu gọn' : 'Xem đầy đủ'}
                            </Text>
                            <Ionicons
                              name={isExpanded ? 'chevron-up' : 'chevron-down'}
                              size={12}
                              color={isDark ? '#FBBF24' : '#B45309'}
                              style={{ marginLeft: 2 }}
                            />
                          </TouchableOpacity>
                        )}

                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                          <Text style={[styles.notifTime, !isDark && { color: '#64748B' }]}>
                            {formatTimeAgo(item.created_at)}
                          </Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <Text style={[styles.notifActionHint, !isDark && { color: '#64748B' }]}>Mở mục</Text>
                            <Ionicons name="chevron-forward" size={13} color={isDark ? '#64748B' : '#94A3B8'} />
                          </View>
                        </View>
                      </View>
                    </TouchableOpacity>
                  );
                }}
              />
            )}

            {/* Footer Dọn Dẹp */}
            {notifications.some((n) => n.is_read) && (
              <TouchableOpacity style={styles.clearReadBtn} onPress={clearRead} activeOpacity={0.7}>
                <Ionicons
                  name="trash-outline"
                  size={13}
                  color={isDark ? '#94A3B8' : '#475569'}
                  style={{ marginRight: 4 }}
                />
                <Text style={[styles.clearReadText, !isDark && { color: '#475569' }]}>
                  Dọn dẹp các thông báo đã đọc
                </Text>
              </TouchableOpacity>
            )}
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bellButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#111827',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1F2937',
    position: 'relative',
  },
  badgeContainer: {
    position: 'absolute',
    top: -3,
    right: -3,
    backgroundColor: '#EF4444',
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#0A0F1D',
  },
  badgeText: {
    color: '#FFF',
    fontSize: 9.5,
    fontWeight: '900',
  },
  modalOverlay: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  backdropTouchable: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  drawerContent: {
    height: '100%',
    backgroundColor: '#0F172A',
    borderLeftWidth: 1,
    borderLeftColor: '#1E293B',
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: -4, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 20,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  headerTitleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bellIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#F8FAFC',
    letterSpacing: 0.3,
  },
  headerSubtitle: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 1,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1E293B',
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterActionBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 12,
  },
  filterTabs: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    borderRadius: 10,
    padding: 3,
    gap: 2,
  },
  filterTab: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  filterTabActive: {
    backgroundColor: '#334155',
  },
  filterTabText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
  },
  filterTabTextActive: {
    color: '#F8FAFC',
    fontWeight: '800',
  },
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  markAllText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#34D399',
  },
  loadingBox: {
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 8,
  },
  emptyBox: {
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#E2E8F0',
    marginTop: 12,
  },
  emptySubtitle: {
    fontSize: 11,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
    maxWidth: 240,
    lineHeight: 16,
  },
  notifCard: {
    flexDirection: 'row',
    backgroundColor: '#111827',
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#1F2937',
    alignItems: 'flex-start',
  },
  notifCardUnread: {
    backgroundColor: '#161F30',
    borderColor: 'rgba(59, 130, 246, 0.4)',
  },
  notifIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    marginTop: 2,
  },
  notifTextBox: {
    flex: 1,
  },
  notifTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  notifTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#CBD5E1',
    lineHeight: 18,
    flex: 1,
    paddingRight: 6,
  },
  notifTitleUnread: {
    color: '#F8FAFC',
    fontWeight: '900',
  },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#3B82F6',
    marginTop: 5,
  },
  notifMessage: {
    fontSize: 12,
    color: '#94A3B8',
    lineHeight: 18,
    marginBottom: 4,
  },
  expandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingVertical: 2,
    marginBottom: 4,
  },
  expandBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FBBF24',
  },
  notifActionHint: {
    fontSize: 10.5,
    color: '#64748B',
    fontWeight: '600',
    marginRight: 2,
  },
  notifTime: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '600',
  },
  clearReadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    marginTop: 4,
  },
  clearReadText: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '600',
  },
});
