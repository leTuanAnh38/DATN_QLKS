import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import apiClient from '../../api/client';
import { getCachedApiBaseUrl } from '../../api/config';
import { Palette } from '../../constants/theme';
import { useAppTheme, resolveMobileMediaUrl } from '../../contexts/ThemeContext';

export interface TransportInfo {
  trip_type?: string;
  trip_type_display?: string;
  flight_code?: string;
  pickup_location?: string;
  passengers?: number | null;
  luggage?: string;
  driver_name?: string;
  driver_phone?: string;
  vehicle_plate?: string;
  vehicle_type?: string;
}

export interface ServiceRequestItem {
  id: number;
  booking_code: string;
  room_number: string;
  guest_name: string;
  guest_phone: string;
  service_name: string;
  service_image?: string;
  quantity: number;
  total_price: string;
  request_time: string | null;
  status: string;
  status_display: string;
  is_scheduled?: boolean;
  assigned_staff: number | null;
  assigned_staff_name: string;
  note: string;
  transport_info?: TransportInfo | null;
  created_at: string;
}

// Helper lấy URL ảnh xe đưa đón
export const getVehicleImage = (item: any): string => {
  const raw =
    item?.service_image ||
    item?.service?.image ||
    item?.service?.image_url ||
    item?.image_url ||
    item?.image;
  if (!raw || typeof raw !== 'string') {
    return 'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?auto=format&fit=crop&w=800&q=80';
  }
  return resolveMobileMediaUrl(raw, apiClient.defaults.baseURL || getCachedApiBaseUrl());
};

// Helper định dạng ngày giờ chuẩn HH:mm • DD/MM (không phụ thuộc locale Hermes)
export const formatDateTime = (dateStr?: string | null): string => {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${hh}:${min} • ${dd}/${mm}`;
  } catch {
    return dateStr;
  }
};

export const getStatusBadgeConfig = (status: string, isDark: boolean = true) => {
  switch (status) {
    case 'pending':
      return {
        bg: isDark ? Palette.gold.subtle : '#FFFBEB',
        border: isDark ? Palette.gold.border : '#FDE68A',
        text: isDark ? Palette.gold.light : '#B45309',
        label: 'Chờ nhận cuốc',
        icon: 'time-outline' as const,
      };
    case 'in_progress':
      return {
        bg: isDark ? Palette.sky.subtle : '#F0F9FF',
        border: isDark ? Palette.sky.border : '#BAE6FD',
        text: isDark ? Palette.sky.main : '#0369A1',
        label: 'Đang chuẩn bị xe',
        icon: 'car-sport-outline' as const,
      };
    case 'delivering':
      return {
        bg: isDark ? Palette.purple.subtle : '#FAF5FF',
        border: isDark ? Palette.purple.border : '#E9D5FF',
        text: isDark ? Palette.purple.light : '#7E22CE',
        label: 'Đang đón khách',
        icon: 'navigate-outline' as const,
      };
    case 'completed':
      return {
        bg: isDark ? Palette.emerald.subtle : '#ECFDF5',
        border: isDark ? Palette.emerald.border : '#A7F3D0',
        text: isDark ? Palette.emerald.light : '#047857',
        label: 'Đã hoàn tất',
        icon: 'checkmark-circle-outline' as const,
      };
    case 'cancelled':
      return {
        bg: isDark ? Palette.rose.subtle : '#FEF2F2',
        border: isDark ? Palette.rose.border : '#FECACA',
        text: isDark ? Palette.rose.light : '#B91C1C',
        label: 'Đã hủy',
        icon: 'close-circle-outline' as const,
      };
    default:
      return {
        bg: Palette.surface.cardSecondary,
        border: Palette.border.subtle,
        text: Palette.text.muted,
        label: status,
        icon: 'ellipse-outline' as const,
      };
  }
};

export interface TransportCardProps {
  item: ServiceRequestItem;
  isMyTask: boolean;
  isActionLoading: boolean;
  canOperate?: boolean;
  canAssign?: boolean;
  onOpenDetail?: (item: ServiceRequestItem) => void;
  onClaim: (item: ServiceRequestItem) => void;
  onOpenAssign?: (item: ServiceRequestItem) => void;
  onOpenDispatch?: (item: ServiceRequestItem) => void;
  onUpdateStatus: (item: ServiceRequestItem, newStatus: string, label: string) => void;
  onOpenCancel?: (item: ServiceRequestItem) => void;
  onCallGuest: (phone: string) => void;
  onSendSms: (phone: string, guestName: string, transportInfo?: TransportInfo | null) => void;
  onOpenMap: (destination: string) => void;
}

export const TransportCard: React.FC<TransportCardProps> = React.memo(({
  item,
  isMyTask,
  isActionLoading,
  canOperate = true,
  onOpenDetail,
  onClaim,
  onOpenDispatch,
  onUpdateStatus,
  onCallGuest,
  onOpenMap,
}) => {
  const { isDark } = useAppTheme();
  const isClosed = item.status === 'completed' || item.status === 'cancelled';

  const badge = getStatusBadgeConfig(item.status, isDark);
  const tInfo = item.transport_info || null;
  const isPreCheckinPickup = !item.room_number && tInfo?.trip_type === 'pickup';
  const roomBadgeLabel = item.room_number
    ? `P.${item.room_number}`
    : isPreCheckinPickup
      ? 'Đón Sân Bay'
      : 'Chờ nhận phòng';

  const rawLocation = tInfo?.pickup_location || '';
  let mapDestination = item.note || item.service_name;
  if (rawLocation.trim()) {
    const parts = rawLocation.split(/\s*(?:→|->)\s*/).filter(Boolean);
    if (parts.length >= 2) {
      mapDestination = item.status === 'delivering' ? parts[parts.length - 1] : parts[0];
    } else {
      mapDestination = rawLocation.trim();
    }
  }

  const priceFormatted = item.total_price
    ? `${parseInt(item.total_price, 10).toLocaleString('vi-VN')} đ`
    : '';

  const pickupTimeStr = item.is_scheduled && item.request_time
    ? formatDateTime(item.request_time)
    : formatDateTime(item.created_at);

  const resolvedDriverName =
    (tInfo?.driver_name || '').trim() || (item.assigned_staff_name || '').trim() || '';

  const hasVehiclePlate = Boolean(tInfo?.vehicle_plate?.trim());

  return (
    <TouchableOpacity
      activeOpacity={0.86}
      onPress={() => onOpenDetail && onOpenDetail(item)}
      style={[
        styles.card,
        !isDark && {
          backgroundColor: '#FFFFFF',
          borderColor: !isClosed && isMyTask ? '#A855F7' : '#E2E8F0',
          shadowColor: '#64748B',
          shadowOffset: { width: 0, height: 1 },
          shadowOpacity: 0.06,
          shadowRadius: 4,
          elevation: 2,
        },
        !isClosed && isMyTask && isDark && styles.cardMyTask,
      ]}
    >
      {/* 1. HEADER: Phòng + Mã đơn | Trạng thái */}
      <View style={styles.cardHeader}>
        <View style={styles.headerLeft}>
          <View style={[styles.roomTag, !isDark && { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' }]}>
            <Ionicons
              name={item.room_number ? 'bed' : isPreCheckinPickup ? 'airplane' : 'calendar-outline'}
              size={12}
              color="#F59E0B"
              style={{ marginRight: 4 }}
            />
            <Text style={[styles.roomTagText, !isDark && { color: '#0F172A' }]}>
              {roomBadgeLabel}
            </Text>
          </View>
          <Text style={[styles.bookingCode, !isDark && { color: '#64748B' }]} numberOfLines={1}>
            #{item.booking_code}
          </Text>
        </View>

        <View style={[styles.statusBadge, { backgroundColor: badge.bg, borderColor: badge.border }]}>
          <Ionicons name={badge.icon} size={11.5} color={badge.text} style={{ marginRight: 3 }} />
          <Text style={[styles.statusBadgeText, { color: badge.text }]}>{badge.label}</Text>
        </View>
      </View>

      {/* 2. DỊCH VỤ + KHÁCH HÀNG + GIÁ */}
      <View style={styles.serviceRow}>
        <View style={styles.carThumbBox}>
          <Image
            source={{ uri: getVehicleImage(item) }}
            style={styles.carThumbImg}
            resizeMode="cover"
          />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.serviceName, !isDark && { color: '#0F172A' }]} numberOfLines={2}>
            {item.service_name}
          </Text>
          <View style={styles.guestSubRow}>
            <Ionicons name="person-outline" size={11.5} color={isDark ? '#94A3B8' : '#64748B'} style={{ marginRight: 3 }} />
            <Text style={[styles.guestInlineName, !isDark && { color: '#334155' }]} numberOfLines={1}>
              {item.guest_name || 'Khách lưu trú'}
            </Text>
            {priceFormatted ? (
              <>
                <Text style={styles.dotSeparator}>•</Text>
                <Text style={styles.priceTagText}>{priceFormatted}</Text>
              </>
            ) : null}
          </View>
        </View>
        <Ionicons
          name="chevron-forward"
          size={16}
          color={isDark ? '#475569' : '#94A3B8'}
          style={{ marginLeft: 4 }}
        />
      </View>

      {/* 3. DẢI TÓM TẮT GỌN: Giờ đón + Chuyến bay + Điểm đón + Biển số / Tài xế */}
      <View style={[styles.summaryStrip, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
        <View style={styles.metaChipsRow}>
          {pickupTimeStr ? (
            <View
              style={[
                styles.timePill,
                !isDark && {
                  backgroundColor: item.is_scheduled ? '#FFFBEB' : '#FFFFFF',
                  borderColor: item.is_scheduled ? '#FDE68A' : '#E2E8F0',
                },
              ]}
            >
              <Ionicons
                name={item.is_scheduled ? 'alarm-outline' : 'time-outline'}
                size={11.5}
                color={item.is_scheduled ? '#D97706' : '#0284C7'}
                style={{ marginRight: 3 }}
              />
              <Text
                style={[
                  styles.timePillText,
                  { color: item.is_scheduled ? (isDark ? '#FBBF24' : '#B45309') : (isDark ? '#E2E8F0' : '#334155') },
                ]}
              >
                {pickupTimeStr}
              </Text>
            </View>
          ) : null}

          {tInfo?.flight_code ? (
            <View style={[styles.flightBadge, !isDark && { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}>
              <Text style={[styles.flightBadgeText, !isDark && { color: '#1D4ED8' }]}>
                ✈ {tInfo.flight_code}
              </Text>
            </View>
          ) : null}

          {hasVehiclePlate ? (
            <View style={[styles.plateBadge, !isDark && { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
              <Ionicons name="car-sport-outline" size={11} color={isDark ? '#34D399' : '#059669'} style={{ marginRight: 3 }} />
              <Text style={[styles.plateBadgeText, !isDark && { color: '#047857' }]}>
                {tInfo?.vehicle_plate}
              </Text>
            </View>
          ) : !isClosed ? (
            <TouchableOpacity
              style={[styles.missingPlateBadge, !isDark && { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }]}
              onPress={() => onOpenDispatch && onOpenDispatch(item)}
              activeOpacity={0.75}
            >
              <Text style={[styles.missingPlateText, !isDark && { color: '#B45309' }]}>
                + Nhập xe
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={styles.bottomInfoLine}>
          <View style={styles.locationCompact}>
            <Ionicons
              name="location-outline"
              size={12}
              color={isDark ? '#F59E0B' : '#D97706'}
              style={{ marginRight: 3 }}
            />
            <Text style={[styles.locationCompactText, !isDark && { color: '#475569' }]} numberOfLines={1}>
              {tInfo?.pickup_location || tInfo?.trip_type_display || item.note || 'Xem chi tiết hành trình'}
            </Text>
          </View>
          {resolvedDriverName ? (
            <Text style={[styles.driverCompactText, !isDark && { color: '#64748B' }]} numberOfLines={1}>
              TX: {resolvedDriverName}{isMyTask ? ' (Bạn)' : ''}
            </Text>
          ) : null}
        </View>
      </View>

      {/* 4. THANH THAO TÁC NHANH 1 CHẠM (CHỈ HIỆN CHO CUỐC ĐANG HOẠT ĐỘNG) */}
      {!isClosed && canOperate && (
        <View style={styles.quickActionRow}>
          {!item.assigned_staff && (item.status === 'pending' || item.status === 'in_progress') && (
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: '#F59E0B' }, isActionLoading && { opacity: 0.65 }]}
              onPress={() => onClaim(item)}
              disabled={isActionLoading}
              activeOpacity={0.8}
            >
              {isActionLoading ? (
                <ActivityIndicator size="small" color="#0A0F1D" />
              ) : (
                <>
                  <Ionicons name="hand-right" size={14} color="#0A0F1D" style={{ marginRight: 5 }} />
                  <Text style={styles.primaryBtnText} numberOfLines={1}>TIẾP NHẬN CUỐC</Text>
                </>
              )}
            </TouchableOpacity>
          )}

          {item.status === 'in_progress' && (
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: '#38BDF8' }, isActionLoading && { opacity: 0.65 }]}
              onPress={() => onUpdateStatus(item, 'delivering', 'Đang đi đón khách')}
              disabled={isActionLoading}
              activeOpacity={0.8}
            >
              {isActionLoading ? (
                <ActivityIndicator size="small" color="#0A0F1D" />
              ) : (
                <>
                  <Ionicons name="navigate" size={14} color="#0A0F1D" style={{ marginRight: 5 }} />
                  <Text style={styles.primaryBtnText} numberOfLines={1}>BẮT ĐẦU ĐÓN KHÁCH</Text>
                </>
              )}
            </TouchableOpacity>
          )}

          {item.status === 'delivering' && (
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: '#10B981' }, isActionLoading && { opacity: 0.65 }]}
              onPress={() => onUpdateStatus(item, 'completed', 'Hoàn tất chuyến xe')}
              disabled={isActionLoading}
              activeOpacity={0.8}
            >
              {isActionLoading ? (
                <ActivityIndicator size="small" color="#0A0F1D" />
              ) : (
                <>
                  <Ionicons name="checkmark-done" size={15} color="#0A0F1D" style={{ marginRight: 5 }} />
                  <Text style={styles.primaryBtnText} numberOfLines={1}>ĐÃ TRẢ KHÁCH XONG</Text>
                </>
              )}
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[
              styles.iconQuickBtn,
              !isDark && { backgroundColor: '#F0F9FF', borderColor: '#BAE6FD' },
            ]}
            onPress={() => onOpenMap(mapDestination)}
            activeOpacity={0.75}
            accessibilityLabel="Chỉ đường"
          >
            <Ionicons name="navigate-circle-outline" size={17} color={isDark ? '#38BDF8' : '#0284C7'} />
          </TouchableOpacity>

          {item.guest_phone ? (
            <TouchableOpacity
              style={[
                styles.iconQuickBtn,
                {
                  backgroundColor: isDark ? 'rgba(16, 185, 129, 0.14)' : '#ECFDF5',
                  borderColor: isDark ? 'rgba(16, 185, 129, 0.35)' : '#A7F3D0',
                },
              ]}
              onPress={() => onCallGuest(item.guest_phone)}
              activeOpacity={0.75}
              accessibilityLabel="Gọi khách"
            >
              <Ionicons name="call-outline" size={16} color={isDark ? '#34D399' : '#059669'} />
            </TouchableOpacity>
          ) : null}
        </View>
      )}
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#111827',
    borderRadius: 15,
    padding: 11,
    marginBottom: 9,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  cardMyTask: {
    borderColor: 'rgba(245, 158, 11, 0.45)',
    backgroundColor: '#131B2E',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 7,
    gap: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  roomTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#334155',
  },
  roomTagText: {
    color: '#F8FAFC',
    fontSize: 11,
    fontWeight: '800',
  },
  bookingCode: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94A3B8',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7.5,
    paddingVertical: 2.5,
    borderRadius: 7,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 7,
  },
  carThumbBox: {
    width: 44,
    height: 36,
    borderRadius: 9,
    overflow: 'hidden',
    backgroundColor: '#1E293B',
    marginRight: 9,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  carThumbImg: {
    width: '100%',
    height: '100%',
  },
  serviceName: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#F8FAFC',
    lineHeight: 18,
  },
  guestSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  guestInlineName: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#CBD5E1',
    flexShrink: 1,
  },
  dotSeparator: {
    color: '#64748B',
    marginHorizontal: 5,
  },
  priceTagText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#10B981',
  },
  summaryStrip: {
    backgroundColor: '#0A0F1D',
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#1F2937',
    gap: 5,
  },
  metaChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    paddingHorizontal: 6.5,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.25)',
  },
  timePillText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  flightBadge: {
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    borderRadius: 6,
    paddingHorizontal: 6.5,
    paddingVertical: 2,
  },
  flightBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#7DD3FC',
  },
  plateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    borderRadius: 6,
    paddingHorizontal: 6.5,
    paddingVertical: 2,
  },
  plateBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#34D399',
  },
  missingPlateBadge: {
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  missingPlateText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#FBBF24',
  },
  bottomInfoLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  locationCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  locationCompactText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#CBD5E1',
    flex: 1,
  },
  driverCompactText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#94A3B8',
    flexShrink: 0,
    maxWidth: '42%',
  },
  quickActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 8,
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 38,
    borderRadius: 10,
    paddingHorizontal: 10,
  },
  primaryBtnText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: '#0A0F1D',
    letterSpacing: 0.3,
  },
  iconQuickBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderColor: 'rgba(56, 189, 248, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
