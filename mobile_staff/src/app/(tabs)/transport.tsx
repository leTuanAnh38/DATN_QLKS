import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Alert,
  TextInput,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import apiClient from '../../api/client';
import { safeOpenUrl } from '../../utils/linking';
import { useFocusPolling } from '../../hooks/use-focus-polling';
import { useAuth } from '../../contexts/AuthContext';
import { useAppTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { useNotifications } from '../../contexts/NotificationContext';
import NotificationBell from '../../components/NotificationBell';
import AssignStaffModal, { AssignableStaff, getStaffDisplayName } from '../../components/AssignStaffModal';
import { TransportListSkeleton } from '../../components/SkeletonLoader';
import { enqueueOfflineAction } from '../../services/offlineQueue';
import {
  TransportCard,
  ServiceRequestItem,
  TransportInfo,
  CreateTransportModal,
  CancelTransportModal,
  TransportDispatchModal,
  DriverDispatchPayload,
} from '../../components/transport';

export default function TransportScreen() {
  const { user } = useAuth();
  const { colors, isDark, hotelStars, hotelName } = useAppTheme();
  const { showToast } = useToast();
  const { setTabBadge } = useNotifications();
  const routeParams = useLocalSearchParams<{ openCreate?: string; bookingId?: string; reqTs?: string }>();
  const lastHandledReqTsRef = useRef<string | null>(null);
  const canOperateTransport = Boolean(
    user?.is_superuser ||
      ['service_staff', 'receptionist', 'manager', 'owner', 'admin'].includes(user?.role || '')
  );
  const canAssignDriver = Boolean(
    user?.is_superuser || ['admin', 'owner', 'manager', 'receptionist'].includes(user?.role || '')
  );
  const [requests, setRequests] = useState<ServiceRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filterType, setFilterType] = useState<string>('all');
  const [dispatchFilter, setDispatchFilter] = useState<'all' | 'pickup' | 'dropoff' | 'no_vehicle'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [actionLoadingId, setActionLoadingId] = useState<number | null>(null);

  // Modal Đặt xe đưa đón khách
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [preselectBookingId, setPreselectBookingId] = useState<number | null>(null);

  // Tự động mở modal Đặt xe kèm chọn sẵn phòng/booking khi điều hướng từ Chi tiết phòng
  useEffect(() => {
    if (!canOperateTransport) return;
    if (routeParams.openCreate === '1') {
      const triggerKey = routeParams.reqTs || `${routeParams.bookingId || 'default'}`;
      if (lastHandledReqTsRef.current === triggerKey) return;
      lastHandledReqTsRef.current = triggerKey;
      const bId = routeParams.bookingId ? Number(routeParams.bookingId) : null;
      setPreselectBookingId(bId && !isNaN(bId) ? bId : null);
      setCreateModalVisible(true);
    }
  }, [routeParams.openCreate, routeParams.bookingId, routeParams.reqTs, canOperateTransport]);
  // Modal Hủy cuốc xe có lý do
  const [cancelTarget, setCancelTarget] = useState<ServiceRequestItem | null>(null);
  const [cancellingTrip, setCancellingTrip] = useState(false);

  // Modal Phân công / Điều phối tài xế
  const [assignTarget, setAssignTarget] = useState<ServiceRequestItem | null>(null);
  const [assigningDriver, setAssigningDriver] = useState(false);

  // Modal Nhập / Cập nhật thông tin Xe, Biển số & SĐT tài xế
  const [dispatchTarget, setDispatchTarget] = useState<ServiceRequestItem | null>(null);
  const [savingDispatch, setSavingDispatch] = useState(false);

  const fetchTransportRequests = useCallback(async () => {
    try {
      const res = await apiClient.get('/services/requests/?category_type=transport&no_page=true');
      const data = res.data;
      const list = data.results || data.requests || data.data || [];
      const arr = Array.isArray(list) ? list : [];
      setRequests(arr);
      setTabBadge(
        'transport',
        arr.filter((r: any) => r.status === 'pending').length
      );
    } catch (err: any) {
      console.warn('Lỗi tải cuốc xe vận chuyển:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [setTabBadge]);

  useEffect(() => {
    setLoading(true);
    fetchTransportRequests();
  }, [fetchTransportRequests]);

  // Real-time polling 6 giây đồng bộ hiện trường đội xe (chỉ khi tab hiển thị & app ở foreground)
  useFocusPolling(fetchTransportRequests, 6000);

  const onRefresh = () => {
    setRefreshing(true);
    setVisibleCount(15);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    fetchTransportRequests();
  };

  // Thống kê nhanh KPI (Lọc bỏ các cuốc xe đã bị hủy)
  const stats = useMemo(() => {
    const valid = requests.filter((r) => r.status !== 'cancelled');
    const total = valid.length;
    const pending = valid.filter((r) => r.status === 'pending').length;
    const active = valid.filter((r) => r.status === 'in_progress' || r.status === 'delivering').length;
    const completed = valid.filter((r) => r.status === 'completed').length;
    const cancelled = requests.filter((r) => r.status === 'cancelled').length;
    const myTasks = valid.filter((r) => r.assigned_staff === user?.id).length;
    const missingVehicle = valid.filter(
      (r) => r.status !== 'completed' && !r.transport_info?.vehicle_plate
    ).length;
    const nowMs = Date.now();
    const departingSoon = valid.filter((r) => {
      if (r.status === 'completed' || r.status === 'delivering' || !r.request_time) return false;
      const diffMin = (new Date(r.request_time).getTime() - nowMs) / 60000;
      return Number.isFinite(diffMin) && diffMin <= 60;
    }).length;
    return { total, pending, active, completed, cancelled, myTasks, missingVehicle, departingSoon };
  }, [requests, user?.id]);

  // Bộ lọc & sắp xếp vận hành đội xe:
  // Đang đón/chở -> Chờ nhận (FIFO theo giờ hẹn đón gần nhất) -> Hoàn thành (mới nhất trước) -> Đã hủy
  const filteredRequests = useMemo(() => {
    const filtered = requests.filter((item) => {
      let matchFilter = true;
      if (filterType === 'pending') {
        matchFilter = item.status === 'pending';
      } else if (filterType === 'active') {
        matchFilter = item.status === 'in_progress' || item.status === 'delivering';
      } else if (filterType === 'my') {
        matchFilter = item.assigned_staff === user?.id && item.status !== 'cancelled';
      } else if (filterType === 'completed') {
        matchFilter = item.status === 'completed';
      } else if (filterType === 'cancelled') {
        matchFilter = item.status === 'cancelled';
      } else {
        // Tab "Tất cả" mặc định chỉ hiển thị các cuốc xe còn hiệu lực
        matchFilter = item.status !== 'cancelled';
      }

      const q = searchQuery.trim().toLowerCase();
      const tInfo = item.transport_info;

      let matchDispatch = true;
      if (dispatchFilter === 'pickup') {
        matchDispatch = tInfo?.trip_type === 'pickup' || tInfo?.trip_type === 'round_trip';
      } else if (dispatchFilter === 'dropoff') {
        matchDispatch = tInfo?.trip_type === 'dropoff' || tInfo?.trip_type === 'round_trip';
      } else if (dispatchFilter === 'no_vehicle') {
        matchDispatch = item.status !== 'completed' && item.status !== 'cancelled' && !tInfo?.vehicle_plate;
      }

      const matchSearch =
        !q ||
        (item.guest_name && item.guest_name.toLowerCase().includes(q)) ||
        (item.room_number && item.room_number.toLowerCase().includes(q)) ||
        (item.service_name && item.service_name.toLowerCase().includes(q)) ||
        (item.note && item.note.toLowerCase().includes(q)) ||
        (item.booking_code && item.booking_code.toLowerCase().includes(q)) ||
        (tInfo?.flight_code && tInfo.flight_code.toLowerCase().includes(q)) ||
        (tInfo?.pickup_location && tInfo.pickup_location.toLowerCase().includes(q)) ||
        (tInfo?.vehicle_plate && tInfo.vehicle_plate.toLowerCase().includes(q)) ||
        (tInfo?.driver_name && tInfo.driver_name.toLowerCase().includes(q));

      return matchFilter && matchDispatch && matchSearch;
    });

    const getPriority = (status: string) => {
      if (status === 'delivering') return 1;
      if (status === 'in_progress') return 2;
      if (status === 'pending') return 3;
      if (status === 'completed') return 4;
      return 5;
    };
    const getTimeMs = (val?: string | null) => {
      if (!val) return 0;
      const t = new Date(val).getTime();
      return Number.isNaN(t) ? 0 : t;
    };

    return filtered.sort((a, b) => {
      const pA = getPriority(a.status);
      const pB = getPriority(b.status);
      if (pA !== pB) return pA - pB;

      // Nhóm đang vận hành: FIFO theo giờ hẹn đón (request_time) hoặc giờ đặt sớm nhất lên đầu
      if (pA <= 3) {
        const tA = getTimeMs((a as any).request_time || a.created_at);
        const tB = getTimeMs((b as any).request_time || b.created_at);
        return tA - tB;
      }
      // Nhóm đã hoàn thành / hủy: LIFO mới nhất lên đầu
      const tA = getTimeMs((a as any).updated_at || a.created_at);
      const tB = getTimeMs((b as any).updated_at || b.created_at);
      return tB - tA;
    });
  }, [requests, filterType, dispatchFilter, searchQuery, user?.id]);

  // Infinite Scroll cho Cuốc xe
  const [visibleCount, setVisibleCount] = useState(15);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    setVisibleCount(15);
  }, [filterType, dispatchFilter, searchQuery]);

  const displayedRequests = useMemo(() => {
    return filteredRequests.slice(0, visibleCount);
  }, [filteredRequests, visibleCount]);

  const handleLoadMore = () => {
    if (loadingMore || visibleCount >= filteredRequests.length) return;
    setLoadingMore(true);
    setTimeout(() => {
      setVisibleCount((prev) => Math.min(prev + 15, filteredRequests.length));
      setLoadingMore(false);
    }, 250);
  };

  const renderFooter = () => {
    if (filteredRequests.length <= 15) return <View style={{ height: 20 }} />;
    if (loadingMore) {
      return (
        <View style={styles.loadMoreFooter}>
          <ActivityIndicator size="small" color="#F59E0B" />
          <Text style={styles.loadMoreText}>Đang tải thêm cuốc xe cũ hơn...</Text>
        </View>
      );
    }
    if (visibleCount >= filteredRequests.length) {
      return (
        <View style={styles.endOfListFooter}>
          <Ionicons name="checkmark-circle-outline" size={15} color="#64748B" style={{ marginRight: 6 }} />
          <Text style={styles.endOfListText}>Đã hiển thị toàn bộ {filteredRequests.length} cuốc xe</Text>
        </View>
      );
    }
    return (
      <View style={styles.endOfListFooter}>
        <Text style={styles.loadMoreHintText}>
          Đang xem {visibleCount}/{filteredRequests.length} cuốc xe • Cuộn xuống để xem thêm
        </Text>
      </View>
    );
  };

  // Tài xế tiếp nhận cuốc xe (Khóa chống double tap + Hỗ trợ Ngoại tuyến)
  const handleClaim = async (item: ServiceRequestItem) => {
    if (actionLoadingId) return;
    setActionLoadingId(item.id);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const res = await apiClient.post(`/services/requests/${item.id}/claim/`);
      if (res.data.success) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        showToast(`Đã tiếp nhận cuốc xe cho khách ${item.guest_name}`, 'success');
        fetchTransportRequests();
      }
    } catch (err: any) {
      if (!err.response) {
        await enqueueOfflineAction({
          description: `Cuốc xe #${item.booking_code} (${item.guest_name}): Tiếp nhận cuốc xe`,
          url: `/services/requests/${item.id}/claim/`,
          method: 'POST',
        });
        setRequests((prev) =>
          prev.map((r) =>
            r.id === item.id
              ? {
                  ...r,
                  status: r.status === 'pending' ? 'in_progress' : r.status,
                  assigned_staff: user?.id || null,
                  assigned_staff_name: user?.first_name || 'Bạn',
                }
              : r
          )
        );
        Alert.alert(
          'Đã lưu ngoại tuyến',
          `Mất kết nối máy chủ! Thao tác tiếp nhận cuốc xe #${item.booking_code} đã được lưu vào hàng đợi và sẽ tự động đồng bộ khi có mạng lại.`
        );
      } else {
        const msg = err.response?.data?.message || 'Không thể tiếp nhận cuốc xe.';
        Alert.alert('Lỗi', msg);
      }
    } finally {
      setActionLoadingId(null);
    }
  };

  // Cập nhật trạng thái chuyến đi (Khóa chống double tap + Hỗ trợ Ngoại tuyến)
  const handleUpdateStatus = async (item: ServiceRequestItem, newStatus: string, statusLabel: string) => {
    if (actionLoadingId) return;
    setActionLoadingId(item.id);
    const payload = {
      status: newStatus,
      assigned_staff: item.assigned_staff || user?.id,
    };
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const res = await apiClient.patch(`/services/requests/${item.id}/`, payload);
      if (res.data.success) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert('Đã cập nhật', `Cuốc xe đã chuyển sang "${statusLabel}"!`);
        fetchTransportRequests();
      }
    } catch (err: any) {
      if (!err.response) {
        await enqueueOfflineAction({
          description: `Cuốc xe #${item.booking_code} (${item.guest_name}): Chuyển sang "${statusLabel}"`,
          url: `/services/requests/${item.id}/`,
          method: 'PATCH',
          data: payload,
        });
        setRequests((prev) =>
          prev.map((r) =>
            r.id === item.id ? { ...r, status: newStatus, status_display: statusLabel } : r
          )
        );
        Alert.alert(
          'Đã lưu ngoại tuyến',
          `Mất kết nối máy chủ! Trạng thái "${statusLabel}" của cuốc xe #${item.booking_code} đã được lưu vào hàng đợi và sẽ tự động đồng bộ khi có mạng lại.`
        );
      } else {
        const msg = err.response?.data?.message || 'Không thể cập nhật trạng thái.';
        Alert.alert('Lỗi', msg);
      }
    } finally {
      setActionLoadingId(null);
    }
  };

  const callGuest = (phone: string) => {
    if (!phone) {
      Alert.alert('Thông báo', 'Khách hàng chưa cung cấp số điện thoại.');
      return;
    }
    safeOpenUrl(`tel:${phone}`, 'Thiết bị không hỗ trợ thực hiện cuộc gọi.');
  };

  // Chỉ đường GPS bản đồ tối ưu cho iPhone (Apple Maps) & Android (Google Maps)
  const openMapNavigation = (destination: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const cleaned = (destination || '')
      .split(/\s*(?:→|->)\s*/)
      .map((s) => s.trim())
      .filter(Boolean)[0];
    const query = encodeURIComponent(cleaned || 'Sân bay quốc tế Đà Nẵng');
    const url = Platform.select({
      ios: `http://maps.apple.com/?daddr=${query}`,
      android: `google.navigation:q=${query}`,
      default: `https://www.google.com/maps/dir/?api=1&destination=${query}`,
    });
    safeOpenUrl(
      url || `https://www.google.com/maps/dir/?api=1&destination=${query}`,
      'Không thể mở ứng dụng bản đồ trên thiết bị này.'
    );
  };

  const sendSmsToGuest = (phone: string, guestName: string, transportInfo?: TransportInfo | null) => {
    if (!phone) {
      Alert.alert('Thông báo', 'Khách hàng chưa có số điện thoại.');
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const vehicleParts: string[] = [];
    if (transportInfo?.vehicle_plate) {
      vehicleParts.push(`biển số ${transportInfo.vehicle_plate}`);
    }
    if (transportInfo?.vehicle_type) {
      vehicleParts.push(transportInfo.vehicle_type);
    }
    const driverPart = transportInfo?.driver_name ? ` (Tài xế: ${transportInfo.driver_name})` : '';
    const vehicleDetail = vehicleParts.length > 0 ? ` (${vehicleParts.join(' - ')})` : '';
    const msg = encodeURIComponent(
      `Kính chào Quý khách ${guestName || ''}, xe đưa đón${vehicleDetail} của ${hotelName || 'TA Luxury Hotel'}${driverPart} đã sẵn sàng phục vụ. Quý khách vui lòng liên hệ tài xế khi đến điểm hẹn.`
    );
    safeOpenUrl(`sms:${phone}?body=${msg}`, 'Thiết bị không hỗ trợ nhắn tin SMS.');
  };

  const handleOpenDispatch = useCallback((item: ServiceRequestItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setDispatchTarget(item);
  }, []);

  const handleSaveDispatch = async (driverPayload: DriverDispatchPayload) => {
    if (!dispatchTarget) return;
    setSavingDispatch(true);
    const patchBody = {
      transport_info: driverPayload,
    };
    try {
      const res = await apiClient.patch(`/services/requests/${dispatchTarget.id}/`, patchBody);
      if (res.data?.success || res.data?.id || res.data?.data) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert(
          'Đã cập nhật xe đón',
          `Thông tin tài xế & biển số xe cho cuốc #${dispatchTarget.booking_code} đã được lưu và gửi tới khách hàng.`
        );
        setDispatchTarget(null);
        fetchTransportRequests();
      }
    } catch (err: any) {
      if (!err.response) {
        await enqueueOfflineAction({
          description: `Cuốc xe #${dispatchTarget.booking_code}: Cập nhật biển số/tài xế`,
          url: `/services/requests/${dispatchTarget.id}/`,
          method: 'PATCH',
          data: patchBody,
        });
        setRequests((prev) =>
          prev.map((r) =>
            r.id === dispatchTarget.id
              ? {
                  ...r,
                  transport_info: {
                    ...(r.transport_info || {}),
                    ...driverPayload,
                  },
                }
              : r
          )
        );
        setDispatchTarget(null);
        Alert.alert(
          'Đã lưu ngoại tuyến',
          'Mất kết nối máy chủ! Thông tin xe đón đã được lưu vào hàng đợi và sẽ tự đồng bộ khi có mạng lại.'
        );
      } else {
        const msg = err.response?.data?.message || 'Không thể cập nhật thông tin xe đón.';
        Alert.alert('Lỗi', msg);
      }
    } finally {
      setSavingDispatch(false);
    }
  };

  const handleOpenCancelTrip = useCallback((item: ServiceRequestItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCancelTarget(item);
  }, []);

  const handleConfirmCancelTrip = async (reason: string) => {
    if (!cancelTarget) return;
    try {
      setCancellingTrip(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const res = await apiClient.patch(`/services/requests/${cancelTarget.id}/`, {
        status: 'cancelled',
        reason,
      });
      if (res.data?.success || res.data?.id) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        Alert.alert(
          'Đã hủy cuốc xe',
          `Cuốc xe cho khách ${cancelTarget.guest_name || ''} đã được hủy.\nLý do: ${reason}`
        );
        setCancelTarget(null);
        await fetchTransportRequests();
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Không thể hủy cuốc xe này.';
      Alert.alert('Lỗi', msg);
    } finally {
      setCancellingTrip(false);
    }
  };

  const handleOpenAssignDriver = useCallback((item: ServiceRequestItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setAssignTarget(item);
  }, []);

  const handleAssignDriver = async (staff: AssignableStaff) => {
    if (!assignTarget) return;
    setAssigningDriver(true);
    try {
      const res = await apiClient.post(`/services/requests/${assignTarget.id}/assign/`, {
        staff_id: staff.id,
      });
      if (res.data?.success || res.data?.data) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert(
          'Điều phối thành công',
          res.data?.message || `Đã giao cuốc xe cho ${getStaffDisplayName(staff)}!`
        );
        setAssignTarget(null);
        fetchTransportRequests();
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Không thể phân công tài xế.';
      Alert.alert('Lỗi', msg);
    } finally {
      setAssigningDriver(false);
    }
  };

  const renderItem = useCallback(
    ({ item }: { item: ServiceRequestItem }) => (
      <TransportCard
        item={item}
        isMyTask={item.assigned_staff === user?.id}
        isActionLoading={actionLoadingId === item.id}
        canOperate={canOperateTransport}
        canAssign={canAssignDriver}
        onClaim={handleClaim}
        onOpenAssign={handleOpenAssignDriver}
        onOpenDispatch={handleOpenDispatch}
        onUpdateStatus={handleUpdateStatus}
        onOpenCancel={handleOpenCancelTrip}
        onCallGuest={callGuest}
        onSendSms={sendSmsToGuest}
        onOpenMap={openMapNavigation}
      />
    ),
    [user?.id, actionLoadingId, canOperateTransport, canAssignDriver, handleClaim, handleOpenAssignDriver, handleOpenDispatch, handleUpdateStatus, handleOpenCancelTrip]
  );

  return (
    <SafeAreaView style={[styles.safeContainer, { backgroundColor: colors.background }]} edges={['top']}>
      {/* 1. Header Khách Sạn & Thông Tin Đội Xe */}
      <View style={styles.topHeader}>
        <View style={{ flex: 1, marginRight: 8 }}>
          <Text style={styles.brandSubtitle} numberOfLines={1} ellipsizeMode="tail">
            {hotelName.toUpperCase()} • {hotelStars} SAO
          </Text>
          <Text style={[styles.greetingTitle, { color: colors.text }]} numberOfLines={1}>
            Đội Xe & Vận Chuyển
          </Text>
        </View>
        <View style={styles.headerRightActions}>
          {canOperateTransport && (
            <TouchableOpacity
              style={styles.headerBookCarBtn}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setCreateModalVisible(true);
              }}
              activeOpacity={0.8}
            >
              <Ionicons name="add" size={15} color="#0A0F1D" />
              <Text style={styles.headerBookCarBtnText}>Đặt xe</Text>
            </TouchableOpacity>
          )}

          <NotificationBell />
          <TouchableOpacity
            style={[
              styles.refreshCircleBtn,
              !isDark && { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0' },
            ]}
            onPress={onRefresh}
            disabled={refreshing}
            activeOpacity={0.7}
            accessibilityLabel="Làm mới danh sách đội xe"
          >
            {refreshing ? (
              <ActivityIndicator size="small" color="#F59E0B" />
            ) : (
              <Ionicons name="refresh" size={17} color="#F59E0B" />
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* 2. Dải Bộ Lọc & KPI Cố Định 100% */}
      <View style={styles.fixedFilterBar}>
        {[
          { key: 'all', label: 'Tất cả', count: stats.total, color: isDark ? '#F8FAFC' : '#0F172A' },
          { key: 'pending', label: 'Chờ nhận', count: stats.pending, color: '#F59E0B' },
          { key: 'active', label: 'Đang chạy', count: stats.active, color: isDark ? '#38BDF8' : '#0284C7' },
          { key: 'my', label: 'Của tôi', count: stats.myTasks, color: '#A855F7' },
          { key: 'completed', label: 'Đã xong', count: stats.completed, color: isDark ? '#34D399' : '#059669' },
        ].map((item) => {
          const isSelected = filterType === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              style={[
                styles.fixedFilterCard,
                !isDark && {
                  backgroundColor: isSelected ? 'rgba(245, 158, 11, 0.12)' : '#FFFFFF',
                  borderColor: isSelected ? '#F59E0B' : '#E2E8F0',
                  shadowColor: '#64748B',
                  shadowOffset: { width: 0, height: 1 },
                  shadowOpacity: 0.06,
                  shadowRadius: 3,
                  elevation: 1,
                },
                isSelected && isDark && styles.fixedFilterCardSelected,
              ]}
              onPress={() => {
                setFilterType(item.key);
                Haptics.selectionAsync();
              }}
              activeOpacity={0.7}
            >
              <Text style={[styles.fixedFilterNumber, { color: isSelected ? '#F59E0B' : item.color }]}>
                {item.count}
              </Text>
              <Text
                style={[
                  styles.fixedFilterLabel,
                  !isDark && { color: isSelected ? '#D97706' : '#64748B' },
                  isSelected && isDark && styles.fixedFilterLabelSelected,
                ]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* 2b. Dải Lọc Nhanh Điều Phối & Cảnh Báo Chuyến Sắp Xuất Phát */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          marginHorizontal: 14,
          marginBottom: 8,
          gap: 6,
          flexWrap: 'wrap',
        }}
      >
        {[
          { key: 'pickup' as const, label: 'Đón sân bay', icon: 'airplane-outline' as const },
          { key: 'dropoff' as const, label: 'Tiễn sân bay', icon: 'paper-plane-outline' as const },
          {
            key: 'no_vehicle' as const,
            label: `Chưa nhập xe${stats.missingVehicle > 0 ? ` (${stats.missingVehicle})` : ''}`,
            icon: 'car-outline' as const,
          },
        ].map((chip) => {
          const active = dispatchFilter === chip.key;
          return (
            <TouchableOpacity
              key={chip.key}
              onPress={() => {
                Haptics.selectionAsync();
                setDispatchFilter((prev) => (prev === chip.key ? 'all' : chip.key));
              }}
              activeOpacity={0.75}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 9,
                paddingVertical: 5,
                borderRadius: 9,
                borderWidth: 1,
                backgroundColor: active
                  ? 'rgba(245, 158, 11, 0.18)'
                  : isDark
                    ? '#111827'
                    : '#FFFFFF',
                borderColor: active ? '#F59E0B' : isDark ? '#1F2937' : '#E2E8F0',
              }}
            >
              <Ionicons
                name={chip.icon}
                size={12}
                color={active ? '#F59E0B' : isDark ? '#94A3B8' : '#64748B'}
              />
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '700',
                  color: active ? (isDark ? '#FBBF24' : '#B45309') : isDark ? '#CBD5E1' : '#475569',
                }}
              >
                {chip.label}
              </Text>
            </TouchableOpacity>
          );
        })}

        {stats.departingSoon > 0 && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              marginLeft: 'auto',
              paddingHorizontal: 8,
              paddingVertical: 4.5,
              borderRadius: 9,
              backgroundColor: 'rgba(239, 68, 68, 0.14)',
              borderWidth: 1,
              borderColor: 'rgba(239, 68, 68, 0.35)',
            }}
          >
            <Ionicons name="alarm" size={11} color="#EF4444" />
            <Text style={{ fontSize: 10.5, fontWeight: '800', color: isDark ? '#FCA5A5' : '#B91C1C' }}>
              {stats.departingSoon} chuyến sắp đón
            </Text>
          </View>
        )}
      </View>

      {/* 3. Ô Tìm Kiếm Nhanh & Nút xem cuốc đã hủy nếu có */}
      <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: 14, marginBottom: 8, gap: 8 }}>
        <View
          style={[
            styles.searchWrapper,
            { flex: 1, marginHorizontal: 0, marginBottom: 0 },
            !isDark && { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0' },
          ]}
        >
          <Ionicons name="search-outline" size={17} color={isDark ? '#64748B' : '#94A3B8'} style={{ marginLeft: 10 }} />
          <TextInput
            style={[styles.searchInput, !isDark && { color: '#0F172A' }]}
            placeholder="Tìm khách, phòng, chuyến bay, biển số..."
            placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')} style={{ padding: 6 }}>
              <Ionicons name="close-circle" size={17} color="#94A3B8" />
            </TouchableOpacity>
          ) : null}
        </View>

        {stats.cancelled > 0 && (
          <TouchableOpacity
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              height: 40,
              paddingHorizontal: 10,
              borderRadius: 12,
              borderWidth: 1,
              backgroundColor:
                filterType === 'cancelled'
                  ? 'rgba(239, 68, 68, 0.16)'
                  : (isDark ? '#1E293B' : '#FFFFFF'),
              borderColor:
                filterType === 'cancelled'
                  ? '#EF4444'
                  : (isDark ? '#334155' : '#E2E8F0'),
            }}
            onPress={() => {
              setFilterType((prev) => (prev === 'cancelled' ? 'all' : 'cancelled'));
              Haptics.selectionAsync();
            }}
            activeOpacity={0.75}
          >
            <Ionicons
              name={filterType === 'cancelled' ? 'close-circle' : 'ban-outline'}
              size={14}
              color={filterType === 'cancelled' ? '#EF4444' : (isDark ? '#94A3B8' : '#64748B')}
              style={{ marginRight: 4 }}
            />
            <Text
              style={{
                fontSize: 11.5,
                fontWeight: '800',
                color: filterType === 'cancelled' ? '#EF4444' : (isDark ? '#CBD5E1' : '#475569'),
              }}
            >
              Hủy ({stats.cancelled})
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* 4. Danh Sách Cuốc Xe */}
      {loading ? (
        <TransportListSkeleton />
      ) : filteredRequests.length === 0 ? (
        <View style={styles.centerContainer}>
          <Ionicons name="car-sport-outline" size={56} color={isDark ? '#334155' : '#CBD5E1'} />
          <Text style={[styles.emptyTitle, { color: colors.text }]}>Không có cuốc xe nào</Text>
          <Text style={[styles.emptySubtitle, { color: colors.textMuted }]}>
            Hiện chưa có yêu cầu đưa đón nào trong danh mục này.
          </Text>
          {(filterType !== 'all' || dispatchFilter !== 'all' || searchQuery.trim() !== '') && (
            <TouchableOpacity
              onPress={() => {
                setFilterType('all');
                setDispatchFilter('all');
                setSearchQuery('');
                Haptics.selectionAsync();
              }}
              activeOpacity={0.8}
              style={{
                marginTop: 14,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: 14,
                paddingVertical: 8,
                borderRadius: 12,
                backgroundColor: isDark ? 'rgba(245, 158, 11, 0.16)' : '#FEF3C7',
                borderWidth: 1,
                borderColor: '#F59E0B',
              }}
            >
              <Ionicons name="refresh" size={14} color={isDark ? '#FBBF24' : '#B45309'} />
              <Text style={{ fontSize: 12, fontWeight: '800', color: isDark ? '#FBBF24' : '#B45309' }}>
                Đặt lại bộ lọc
              </Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <FlatList
          data={displayedRequests}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          contentContainerStyle={styles.listContainer}
          showsVerticalScrollIndicator={false}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.2}
          ListFooterComponent={renderFooter}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor="#F59E0B"
              colors={['#F59E0B']}
              progressBackgroundColor={isDark ? '#1E293B' : '#FFFFFF'}
            />
          }
        />
      )}

      {/* Modal Đặt Xe Đưa Đón Khách Hàng */}
      <CreateTransportModal
        visible={createModalVisible}
        isDark={isDark}
        initialBookingId={preselectBookingId}
        onClose={() => {
          setCreateModalVisible(false);
          setPreselectBookingId(null);
        }}
        onSuccess={fetchTransportRequests}
      />

      {/* Modal Hủy Cuốc Xe Có Lý Do */}
      <CancelTransportModal
        visible={Boolean(cancelTarget)}
        isDark={isDark}
        item={cancelTarget}
        submitting={cancellingTrip}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleConfirmCancelTrip}
      />

      {/* Modal Điều Phối / Phân Công Tài Xế */}
      <AssignStaffModal
        visible={Boolean(assignTarget)}
        title="Điều Phối Tài Xế"
        subtitle={
          assignTarget
            ? `${assignTarget.room_number ? `Phòng ${assignTarget.room_number}` : assignTarget.transport_info?.trip_type === 'pickup' ? 'Đón Sân Bay' : 'Chờ nhận phòng'} • ${assignTarget.service_name} (${assignTarget.guest_name})`
            : undefined
        }
        recommendedRoles={['service_staff']}
        recommendedLabel="Đội xe & Phục vụ"
        currentAssigneeId={assignTarget?.assigned_staff}
        currentAssigneeName={assignTarget?.assigned_staff_name}
        submitting={assigningDriver}
        onClose={() => setAssignTarget(null)}
        onAssign={handleAssignDriver}
      />

      {/* Modal Cập Nhật Biển Số Xe & Thông Tin Tài Xế */}
      <TransportDispatchModal
        visible={Boolean(dispatchTarget)}
        isDark={isDark}
        item={dispatchTarget}
        defaultDriverName={
          user
            ? `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username
            : ''
        }
        defaultDriverPhone={(user as any)?.phone_number || ''}
        submitting={savingDispatch}
        onClose={() => setDispatchTarget(null)}
        onSave={handleSaveDispatch}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeContainer: {
    flex: 1,
    backgroundColor: '#0A0F1D',
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
  },
  brandSubtitle: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#F59E0B',
    letterSpacing: 0.5,
  },
  greetingTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: '#F8FAFC',
    marginTop: 2,
  },
  refreshCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#111827',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerBookCarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F59E0B',
    paddingHorizontal: 10,
    height: 34,
    borderRadius: 14,
    gap: 3,
    shadowColor: '#F59E0B',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  headerBookCarBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#0A0F1D',
  },
  fixedFilterBar: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    gap: 5,
    marginBottom: 8,
  },
  fixedFilterCard: {
    flex: 1,
    backgroundColor: '#111827',
    borderRadius: 12,
    paddingVertical: 7,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#1F2937',
  },
  fixedFilterCardSelected: {
    borderColor: '#F59E0B',
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
  },
  fixedFilterNumber: {
    fontSize: 15,
    fontWeight: '900',
  },
  fixedFilterLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94A3B8',
    marginTop: 2,
  },
  fixedFilterLabelSelected: {
    color: '#F59E0B',
    fontWeight: '800',
  },
  searchWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#111827',
    marginHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
    height: 40,
    marginBottom: 8,
  },
  searchInput: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 13,
    paddingHorizontal: 10,
  },
  listContainer: {
    paddingHorizontal: 14,
    paddingBottom: 56,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  loadingMessage: {
    color: '#94A3B8',
    marginTop: 12,
    fontSize: 13,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#E2E8F0',
    marginTop: 14,
  },
  emptySubtitle: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
  },
  loadMoreFooter: {
    paddingVertical: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadMoreText: {
    fontSize: 12,
    color: '#F59E0B',
    fontWeight: '600',
  },
  endOfListFooter: {
    paddingVertical: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  endOfListText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  loadMoreHintText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
});
