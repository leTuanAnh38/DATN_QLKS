import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  Image,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ServiceRequestItem,
  TransportInfo,
  formatDateTime,
  getStatusBadgeConfig,
  getVehicleImage,
} from './TransportCard';

export interface TransportDetailModalProps {
  visible: boolean;
  isDark: boolean;
  item: ServiceRequestItem | null;
  isMyTask: boolean;
  isActionLoading: boolean;
  canOperate?: boolean;
  canAssign?: boolean;
  onClose: () => void;
  onClaim: (item: ServiceRequestItem) => void;
  onOpenAssign?: (item: ServiceRequestItem) => void;
  onOpenDispatch?: (item: ServiceRequestItem) => void;
  onUpdateStatus: (item: ServiceRequestItem, newStatus: string, label: string) => void;
  onOpenCancel?: (item: ServiceRequestItem) => void;
  onCallGuest: (phone: string) => void;
  onSendSms: (phone: string, guestName: string, transportInfo?: TransportInfo | null) => void;
  onOpenMap: (destination: string) => void;
  onOpenTranslator?: (item: ServiceRequestItem) => void;
}

export const TransportDetailModal: React.FC<TransportDetailModalProps> = ({
  visible,
  isDark,
  item,
  isMyTask,
  isActionLoading,
  canOperate = true,
  canAssign = false,
  onClose,
  onClaim,
  onOpenAssign,
  onOpenDispatch,
  onUpdateStatus,
  onOpenCancel,
  onCallGuest,
  onSendSms,
  onOpenMap,
  onOpenTranslator,
}) => {
  const insets = useSafeAreaInsets();
  if (!item) return null;

  const isClosed = item.status === 'completed' || item.status === 'cancelled';
  const badge = getStatusBadgeConfig(item.status, isDark);
  const tInfo = item.transport_info || null;
  const isPreCheckinPickup = !item.room_number && tInfo?.trip_type === 'pickup';
  const roomBadgeLabel = item.room_number
    ? `Phòng ${item.room_number}`
    : isPreCheckinPickup
      ? 'Đón Sân Bay (Chưa Check-in)'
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
    : '0 đ';

  const resolvedDriverName =
    (tInfo?.driver_name || '').trim() || (item.assigned_staff_name || '').trim() || '';
  const hasVehicleComplete = Boolean(tInfo?.vehicle_plate?.trim() && tInfo?.vehicle_type?.trim());

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={() => {
            if (!isActionLoading) onClose();
          }}
        />
        <View
          style={[
            styles.sheet,
            !isDark && { backgroundColor: '#FFFFFF', borderTopColor: '#E2E8F0' },
          ]}
        >
          {/* Thanh kéo nhỏ */}
          <View style={styles.handleWrap}>
            <View style={[styles.handleBar, !isDark && { backgroundColor: '#CBD5E1' }]} />
          </View>

          {/* Header */}
          <View style={[styles.header, !isDark && { borderBottomColor: '#F1F5F9' }]}>
            <View style={{ flex: 1, marginRight: 10 }}>
              <View style={styles.headerTopRow}>
                <Text style={[styles.title, !isDark && { color: '#0F172A' }]}>
                  Chi Tiết Cuốc Xe #{item.id}
                </Text>
                <View style={[styles.statusBadge, { backgroundColor: badge.bg, borderColor: badge.border }]}>
                  <Ionicons name={badge.icon} size={11.5} color={badge.text} style={{ marginRight: 3 }} />
                  <Text style={[styles.statusBadgeText, { color: badge.text }]}>{badge.label}</Text>
                </View>
              </View>
              <Text style={[styles.subtitle, !isDark && { color: '#64748B' }]} numberOfLines={1}>
                {roomBadgeLabel} • Mã đơn #{item.booking_code}
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.closeBtn, !isDark && { backgroundColor: '#F1F5F9' }]}
              onPress={onClose}
              disabled={isActionLoading}
              activeOpacity={0.75}
            >
              <Ionicons name="close" size={20} color={isDark ? '#94A3B8' : '#475569'} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 16 }}
          >
            {/* 1. Dịch vụ & Thời gian */}
            <View style={[styles.sectionBox, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
              <View style={styles.serviceHeaderRow}>
                <View style={styles.carImgWrap}>
                  <Image source={{ uri: getVehicleImage(item) }} style={styles.carImg} resizeMode="cover" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.serviceTitle, !isDark && { color: '#0F172A' }]}>
                    {item.service_name}
                  </Text>
                  <View style={styles.priceRow}>
                    <Text style={[styles.metaMuted, !isDark && { color: '#64748B' }]}>
                      {item.quantity || 1} chuyến
                    </Text>
                    <Text style={styles.dot}>•</Text>
                    <Text style={styles.priceText}>{priceFormatted}</Text>
                  </View>
                </View>
              </View>

              <View style={[styles.divider, !isDark && { backgroundColor: '#E2E8F0' }]} />

              <View style={styles.timeGrid}>
                {item.created_at ? (
                  <View style={styles.timeCell}>
                    <Text style={[styles.fieldLabel, !isDark && { color: '#64748B' }]}>Đặt lúc</Text>
                    <Text style={[styles.fieldValue, !isDark && { color: '#334155' }]}>
                      {formatDateTime(item.created_at)}
                    </Text>
                  </View>
                ) : null}
                <View style={styles.timeCell}>
                  <Text style={[styles.fieldLabel, !isDark && { color: '#B45309' }]}>
                    {item.is_scheduled ? 'Giờ hẹn đón' : 'Yêu cầu đón'}
                  </Text>
                  <Text style={[styles.fieldValue, { color: '#D97706', fontWeight: '800' }]}>
                    {item.is_scheduled && item.request_time
                      ? formatDateTime(item.request_time)
                      : 'Phục vụ ngay'}
                  </Text>
                </View>
              </View>
            </View>

            {/* 2. Thông tin khách hàng & Liên hệ nhanh */}
            <View style={[styles.sectionBox, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
              <Text style={[styles.sectionHeading, !isDark && { color: '#475569' }]}>
                KHÁCH HÀNG &amp; LIÊN HỆ
              </Text>
              <View style={styles.infoLine}>
                <Ionicons name="person" size={14} color={isDark ? '#CBD5E1' : '#475569'} style={{ marginRight: 8 }} />
                <Text style={[styles.guestName, !isDark && { color: '#0F172A' }]}>
                  {item.guest_name || 'Khách lưu trú'}
                </Text>
              </View>
              {item.guest_phone ? (
                <View style={styles.infoLine}>
                  <Ionicons name="call" size={14} color="#10B981" style={{ marginRight: 8 }} />
                  <Text style={[styles.guestPhone, !isDark && { color: '#047857' }]}>
                    {item.guest_phone}
                  </Text>
                </View>
              ) : null}

              {(!isClosed || item.guest_phone) ? (
                <View style={styles.utilityRow}>
                  {!isClosed ? (
                    <TouchableOpacity
                      style={[styles.utilityBtn, !isDark && { backgroundColor: '#F0F9FF', borderColor: '#BAE6FD' }]}
                      onPress={() => onOpenMap(mapDestination)}
                      activeOpacity={0.75}
                    >
                      <Ionicons name="navigate-circle-outline" size={15} color="#0284C7" style={{ marginRight: 4 }} />
                      <Text style={[styles.utilityBtnText, { color: isDark ? '#38BDF8' : '#0284C7' }]}>Chỉ đường</Text>
                    </TouchableOpacity>
                  ) : null}
                  {item.guest_phone ? (
                    <TouchableOpacity
                      style={[
                        styles.utilityBtn,
                        { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : '#FFFBEB', borderColor: isDark ? 'rgba(245, 158, 11, 0.3)' : '#FDE68A' },
                      ]}
                      onPress={() => onSendSms(item.guest_phone, item.guest_name, tInfo)}
                      activeOpacity={0.75}
                    >
                      <Ionicons name="chatbubble-ellipses-outline" size={14} color="#D97706" style={{ marginRight: 4 }} />
                      <Text style={[styles.utilityBtnText, { color: isDark ? '#FBBF24' : '#B45309' }]}>Nhắn tin</Text>
                    </TouchableOpacity>
                  ) : null}
                  {item.guest_phone ? (
                    <TouchableOpacity
                      style={[
                        styles.utilityBtn,
                        { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : '#ECFDF5', borderColor: isDark ? 'rgba(16, 185, 129, 0.3)' : '#A7F3D0' },
                      ]}
                      onPress={() => onCallGuest(item.guest_phone)}
                      activeOpacity={0.75}
                    >
                      <Ionicons name="call-outline" size={14} color="#10B981" style={{ marginRight: 4 }} />
                      <Text style={[styles.utilityBtnText, { color: isDark ? '#34D399' : '#059669' }]}>Gọi khách</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}

              {!isClosed && onOpenTranslator ? (
                <TouchableOpacity
                  style={[
                    styles.utilityBtn,
                    {
                      flex: 0,
                      marginTop: 2,
                      backgroundColor: isDark ? 'rgba(14, 165, 233, 0.12)' : '#F0F9FF',
                      borderColor: isDark ? 'rgba(14, 165, 233, 0.35)' : '#7DD3FC',
                    },
                  ]}
                  onPress={() => onOpenTranslator(item)}
                  activeOpacity={0.75}
                >
                  <Ionicons name="language-outline" size={15} color={isDark ? '#38BDF8' : '#0284C7'} style={{ marginRight: 6 }} />
                  <Text style={[styles.utilityBtnText, { color: isDark ? '#38BDF8' : '#0284C7' }]}>
                    Giao tiếp khách quốc tế (Dịch 1 chạm)
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {/* 3. Hành trình, Chuyến bay & Ghi chú đầy đủ */}
            <View
              style={[
                styles.sectionBox,
                !isDark && { backgroundColor: '#F0F9FF', borderColor: '#BAE6FD' },
              ]}
            >
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionHeading, !isDark && { color: '#0369A1' }]}>
                  HÀNH TRÌNH &amp; GHI CHÚ
                </Text>
                {tInfo?.flight_code ? (
                  <View style={[styles.flightBadge, !isDark && { backgroundColor: '#DBEAFE', borderColor: '#93C5FD' }]}>
                    <Text style={[styles.flightBadgeText, !isDark && { color: '#1D4ED8' }]}>
                      ✈ {tInfo.flight_code}
                    </Text>
                  </View>
                ) : null}
              </View>

              {tInfo?.trip_type_display ? (
                <View style={styles.infoLine}>
                  <Ionicons name="airplane-outline" size={14} color={isDark ? '#38BDF8' : '#0284C7'} style={{ marginRight: 8 }} />
                  <Text style={[styles.detailText, { fontWeight: '700' }, !isDark && { color: '#0369A1' }]}>
                    {tInfo.trip_type_display}
                  </Text>
                </View>
              ) : null}

              {tInfo?.pickup_location ? (
                <View style={styles.infoLine}>
                  <Ionicons name="location-outline" size={15} color="#D97706" style={{ marginRight: 8, marginTop: 1 }} />
                  <Text style={[styles.detailText, !isDark && { color: '#0F172A' }]}>
                    {tInfo.pickup_location}
                  </Text>
                </View>
              ) : null}

              {(tInfo?.passengers || tInfo?.luggage) ? (
                <View style={styles.pillsRow}>
                  {tInfo.passengers ? (
                    <View style={[styles.metaPill, !isDark && { backgroundColor: '#FFFFFF', borderColor: '#CBD5E1' }]}>
                      <Ionicons name="people-outline" size={12} color={isDark ? '#94A3B8' : '#475569'} style={{ marginRight: 4 }} />
                      <Text style={[styles.metaPillText, !isDark && { color: '#334155' }]}>
                        {tInfo.passengers} hành khách
                      </Text>
                    </View>
                  ) : null}
                  {tInfo.luggage ? (
                    <View style={[styles.metaPill, !isDark && { backgroundColor: '#FFFFFF', borderColor: '#CBD5E1' }]}>
                      <Ionicons name="briefcase-outline" size={12} color={isDark ? '#94A3B8' : '#475569'} style={{ marginRight: 4 }} />
                      <Text style={[styles.metaPillText, !isDark && { color: '#334155' }]}>
                        {tInfo.luggage}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {item.note ? (
                <View style={[styles.fullNoteBox, !isDark && { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }]}>
                  <Text style={[styles.fullNoteLabel, !isDark && { color: '#B45309' }]}>Ghi chú:</Text>
                  <Text style={[styles.fullNoteText, !isDark && { color: '#334155' }]}>{item.note}</Text>
                </View>
              ) : null}
            </View>

            {/* 4. Điều phối Xe & Tài xế */}
            <View
              style={[
                styles.sectionBox,
                hasVehicleComplete
                  ? (!isDark && { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' })
                  : (!isDark && { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }),
              ]}
            >
              <View style={styles.sectionHeaderRow}>
                <Text
                  style={[
                    styles.sectionHeading,
                    hasVehicleComplete
                      ? (!isDark && { color: '#065F46' })
                      : { color: isDark ? '#FBBF24' : '#B45309' },
                  ]}
                >
                  XE &amp; TÀI XẾ PHỤ TRÁCH
                </Text>
                {!isClosed && (
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {canOperate && onOpenDispatch && (
                      <TouchableOpacity
                        style={[
                          styles.smallActionBtn,
                          { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.16)' : '#FFFFFF', borderColor: isDark ? 'rgba(16, 185, 129, 0.4)' : '#6EE7B7' },
                        ]}
                        onPress={() => onOpenDispatch(item)}
                        activeOpacity={0.75}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '800', color: isDark ? '#34D399' : '#059669' }}>
                          {tInfo?.vehicle_plate ? 'Đổi xe' : 'Nhập xe'}
                        </Text>
                      </TouchableOpacity>
                    )}
                    {canAssign && onOpenAssign && (
                      <TouchableOpacity
                        style={[
                          styles.smallActionBtn,
                          { backgroundColor: isDark ? 'rgba(56, 189, 248, 0.16)' : '#FFFFFF', borderColor: isDark ? 'rgba(56, 189, 248, 0.4)' : '#93C5FD' },
                        ]}
                        onPress={() => onOpenAssign(item)}
                        activeOpacity={0.75}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '800', color: isDark ? '#38BDF8' : '#0284C7' }}>
                          {item.assigned_staff_name ? 'Đổi TX' : 'Phân công'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>

              <View style={styles.infoLine}>
                <Ionicons
                  name="car-sport"
                  size={15}
                  color={hasVehicleComplete ? (isDark ? '#34D399' : '#059669') : '#D97706'}
                  style={{ marginRight: 8 }}
                />
                <Text
                  style={[
                    styles.detailText,
                    { fontWeight: '800' },
                    hasVehicleComplete
                      ? (!isDark && { color: '#065F46' })
                      : { color: isDark ? '#FBBF24' : '#B45309' },
                  ]}
                >
                  {tInfo?.vehicle_plate || tInfo?.vehicle_type
                    ? `${tInfo?.vehicle_plate || '(Chưa có biển số)'} • ${tInfo?.vehicle_type || '(Chưa có loại xe)'}`
                    : 'Chưa nhập biển số & loại xe (bắt buộc trước khi xuất phát)'}
                </Text>
              </View>

              <View style={styles.infoLine}>
                <Ionicons name="id-card-outline" size={14} color={isDark ? '#94A3B8' : '#475569'} style={{ marginRight: 8 }} />
                <Text style={[styles.detailText, !isDark && { color: '#334155' }]}>
                  {resolvedDriverName
                    ? `Tài xế: ${resolvedDriverName}${isMyTask ? ' (Bạn)' : ''}${tInfo?.driver_phone ? ` • SĐT: ${tInfo.driver_phone}` : ''}`
                    : 'Chưa có tài xế tiếp nhận'}
                </Text>
              </View>
            </View>
          </ScrollView>

          {/* Footer hành động cố định (chỉ hiển thị cho cuốc đang hoạt động) */}
          {!isClosed && canOperate && (
            <View
              style={[
                styles.footer,
                !isDark && { borderTopColor: '#F1F5F9', backgroundColor: '#FFFFFF' },
                { paddingBottom: Math.max(14, insets.bottom + 8) },
              ]}
            >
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
                      <Ionicons name="hand-right" size={15} color="#0A0F1D" style={{ marginRight: 6 }} />
                      <Text style={styles.primaryBtnText}>TIẾP NHẬN CUỐC</Text>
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
                      <Ionicons name="navigate" size={15} color="#0A0F1D" style={{ marginRight: 6 }} />
                      <Text style={styles.primaryBtnText}>BẮT ĐẦU ĐÓN KHÁCH</Text>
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
                      <Ionicons name="checkmark-done" size={16} color="#0A0F1D" style={{ marginRight: 6 }} />
                      <Text style={styles.primaryBtnText}>ĐÃ TRẢ KHÁCH XONG</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}

              {onOpenCancel && (item.status === 'pending' || item.status === 'in_progress') && (
                <TouchableOpacity
                  style={[styles.cancelBtn, !isDark && { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
                  onPress={() => onOpenCancel(item)}
                  disabled={isActionLoading}
                  activeOpacity={0.75}
                >
                  <Ionicons name="close-circle-outline" size={15} color="#EF4444" style={{ marginRight: 4 }} />
                  <Text style={styles.cancelBtnText}>Hủy</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          {isClosed && <View style={{ height: Math.max(12, insets.bottom) }} />}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#111827',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    maxHeight: '88%',
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 6,
  },
  handleBar: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#334155',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  subtitle: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 3,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionBox: {
    backgroundColor: '#0A0F1D',
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#1F2937',
    gap: 8,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionHeading: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: '#94A3B8',
  },
  serviceHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  carImgWrap: {
    width: 68,
    height: 54,
    borderRadius: 12,
    overflow: 'hidden',
    marginRight: 12,
    backgroundColor: '#1E293B',
  },
  carImg: {
    width: '100%',
    height: '100%',
  },
  serviceTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#F8FAFC',
    lineHeight: 20,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  metaMuted: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '600',
  },
  dot: {
    color: '#64748B',
    marginHorizontal: 6,
  },
  priceText: {
    fontSize: 13.5,
    fontWeight: '900',
    color: '#10B981',
  },
  divider: {
    height: 1,
    backgroundColor: '#1F2937',
  },
  timeGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  timeCell: {
    flex: 1,
  },
  fieldLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#94A3B8',
    marginBottom: 2,
  },
  fieldValue: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#F1F5F9',
  },
  infoLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  guestName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#F8FAFC',
    flex: 1,
  },
  guestPhone: {
    fontSize: 13,
    fontWeight: '700',
    color: '#34D399',
  },
  utilityRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  utilityBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderColor: 'rgba(56, 189, 248, 0.3)',
    paddingHorizontal: 6,
  },
  utilityBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  flightBadge: {
    backgroundColor: 'rgba(56, 189, 248, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  flightBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#7DD3FC',
  },
  detailText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#E2E8F0',
    flex: 1,
    lineHeight: 18,
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1F2937',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  metaPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#CBD5E1',
  },
  fullNoteBox: {
    backgroundColor: 'rgba(245, 158, 11, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.25)',
    borderRadius: 10,
    padding: 9,
    marginTop: 2,
  },
  fullNoteLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#FBBF24',
    marginBottom: 2,
  },
  fullNoteText: {
    fontSize: 12,
    color: '#E2E8F0',
    lineHeight: 17,
  },
  smallActionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  footer: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  primaryBtnText: {
    fontSize: 12.5,
    fontWeight: '900',
    color: '#0A0F1D',
    letterSpacing: 0.3,
  },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
  },
  cancelBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#EF4444',
  },
});

