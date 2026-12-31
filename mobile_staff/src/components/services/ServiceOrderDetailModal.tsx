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
import { ServiceOrder, ServiceLockReason, SlaStatus, StatusBadgeConfig } from './types';
import {
  getServiceItemImage,
  formatOrderTime,
  getServiceActionConfig,
  detectAllergyWarning,
  getServiceCategoryType,
} from './serviceHelpers';

export interface ServiceOrderDetailModalProps {
  visible: boolean;
  isDark: boolean;
  item: ServiceOrder | null;
  isMyTask: boolean;
  isActionLoading: boolean;
  canOperate?: boolean;
  canAssign?: boolean;
  canAccessCrm?: boolean;
  badge: StatusBadgeConfig | null;
  actionConfig: ReturnType<typeof getServiceActionConfig> | null;
  lockReason: ServiceLockReason;
  sla: SlaStatus | null;
  sameRoomCount?: number;
  onClose: () => void;
  onClaim: (item: ServiceOrder) => void;
  onOpenAssign?: (item: ServiceOrder) => void;
  onUpdateStatus: (item: ServiceOrder, status: string, label: string) => void;
  onPromptComplete: (item: ServiceOrder, label: string) => void;
  onOpenCancelModal: (item: ServiceOrder) => void;
  onOpenCrm: (item: ServiceOrder) => void;
  onCallGuest: (phone?: string, name?: string, room?: string) => void;
}

export const ServiceOrderDetailModal: React.FC<ServiceOrderDetailModalProps> = ({
  visible,
  isDark,
  item,
  isMyTask,
  isActionLoading,
  canOperate = true,
  canAssign = false,
  canAccessCrm = false,
  badge,
  actionConfig,
  lockReason,
  sla,
  sameRoomCount = 0,
  onClose,
  onClaim,
  onOpenAssign,
  onUpdateStatus,
  onPromptComplete,
  onOpenCancelModal,
  onOpenCrm,
  onCallGuest,
}) => {
  const insets = useSafeAreaInsets();
  if (!item || !badge || !actionConfig) return null;

  const isClosed = item.status === 'completed' || item.status === 'cancelled';
  const allergyInfo = detectAllergyWarning(item.note);
  const cancelMatch = item.note ? item.note.match(/\[ĐÃ HỦY:\s*(.*?)\]/) : null;
  const cancelReasonText = cancelMatch?.[1] ? cancelMatch[1].trim() : '';
  const cleanNoteText = item.note
    ? item.note.replace(/\[ĐÃ HỦY:.*?\]\s*/, '').trim()
    : '';

  const floorLabel = item.room_floor
    ? String(item.room_floor)
    : (item.room_number && /^\d{3,}$/.test(item.room_number.trim()) ? item.room_number.trim().slice(0, -2) : null);

  const priceNum = item.total_price ? parseInt(item.total_price, 10) : 0;
  const priceFormatted = !isNaN(priceNum) && priceNum > 0
    ? `${priceNum.toLocaleString('vi-VN')} đ`
    : 'Miễn phí';

  const scheduledCountdown = (() => {
    if (!item.is_scheduled || !item.request_time || isClosed) return null;
    const schedTime = new Date(item.request_time);
    if (isNaN(schedTime.getTime())) return null;
    const diffMins = Math.floor((schedTime.getTime() - Date.now()) / 60000);
    if (diffMins <= 0) return null;
    const waitText =
      diffMins >= 60 ? `${Math.floor(diffMins / 60)}h ${diffMins % 60}p` : `${diffMins} phút`;
    return {
      isTooEarly: diffMins > 30,
      text: `Còn ${waitText} nữa đến giờ hẹn`,
    };
  })();

  const isFnbBatch = getServiceCategoryType(item) === 'fnb' && sameRoomCount >= 2;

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
                  Chi Tiết Đơn #{item.id}
                </Text>
                <View style={[styles.statusBadge, { backgroundColor: badge.bg, borderColor: badge.border }]}>
                  <Text style={[styles.statusBadgeText, { color: badge.text }]}>{badge.label}</Text>
                </View>
                {sla?.isOverdue ? (
                  <View
                    style={[
                      styles.statusBadge,
                      { backgroundColor: sla.badgeBg, borderColor: sla.badgeBorderColor },
                    ]}
                  >
                    <Ionicons name="alert-circle" size={11} color={sla.badgeTextColor} style={{ marginRight: 3 }} />
                    <Text style={[styles.statusBadgeText, { color: sla.badgeTextColor }]}>{sla.label}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.subtitle, !isDark && { color: '#64748B' }]} numberOfLines={1}>
                Phòng {item.room_number || '?'}{floorLabel ? ` • Tầng ${floorLabel}` : ''}
                {item.booking_code ? ` • #${item.booking_code}` : ''}
                {` • ${actionConfig.catLabel}`}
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
            {/* 1. Thông tin Dịch vụ & Thời gian */}
            <View style={[styles.sectionBox, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
              <View style={styles.serviceHeaderRow}>
                <View style={styles.thumbWrap}>
                  <Image
                    source={{ uri: getServiceItemImage(item) }}
                    style={styles.thumbImg}
                    resizeMode="cover"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={[styles.serviceTitle, !isDark && { color: '#0F172A' }]}>
                      {item.service_name}
                    </Text>
                    <View style={styles.qtyBadge}>
                      <Text style={styles.qtyBadgeText}>x{item.quantity}</Text>
                    </View>
                  </View>

                  <View style={styles.priceRow}>
                    <Text style={styles.priceText}>{priceFormatted}</Text>
                    {item.is_paid ? (
                      <>
                        <Text style={styles.dot}>•</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          <Ionicons name="checkmark-circle" size={12} color="#059669" style={{ marginRight: 3 }} />
                          <Text style={{ fontSize: 12, fontWeight: '800', color: '#059669' }}>Đã thu tiền</Text>
                        </View>
                      </>
                    ) : (
                      <>
                        <Text style={styles.dot}>•</Text>
                        <Text style={[styles.metaMuted, !isDark && { color: '#64748B' }]}>Ghi nợ phòng</Text>
                      </>
                    )}
                    {isFnbBatch ? (
                      <>
                        <Text style={styles.dot}>•</Text>
                        <Text style={{ fontSize: 11.5, fontWeight: '800', color: isDark ? '#FBBF24' : '#B45309' }}>
                          Cùng mâm ({sameRoomCount})
                        </Text>
                      </>
                    ) : null}
                  </View>
                </View>
              </View>

              <View style={[styles.divider, !isDark && { backgroundColor: '#E2E8F0' }]} />

              <View style={styles.timeGrid}>
                {item.created_at ? (
                  <View style={styles.timeCell}>
                    <Text style={[styles.fieldLabel, !isDark && { color: '#64748B' }]}>Đặt lúc</Text>
                    <Text style={[styles.fieldValue, !isDark && { color: '#334155' }]}>
                      {formatOrderTime(item.created_at)}
                    </Text>
                  </View>
                ) : null}
                <View style={styles.timeCell}>
                  <Text style={[styles.fieldLabel, !isDark && { color: item.is_scheduled ? '#B45309' : '#64748B' }]}>
                    {item.is_scheduled ? 'Giờ hẹn giao' : 'Yêu cầu phục vụ'}
                  </Text>
                  <Text
                    style={[
                      styles.fieldValue,
                      item.is_scheduled
                        ? { color: '#D97706', fontWeight: '800' }
                        : (!isDark && { color: '#334155' }),
                    ]}
                  >
                    {item.is_scheduled && item.request_time
                      ? formatOrderTime(item.request_time)
                      : 'Phục vụ ngay'}
                  </Text>
                </View>
                {isClosed && item.updated_at ? (
                  <View style={styles.timeCell}>
                    <Text style={[styles.fieldLabel, !isDark && { color: '#64748B' }]}>
                      {item.status === 'completed' ? 'Hoàn tất lúc' : 'Cập nhật lúc'}
                    </Text>
                    <Text style={[styles.fieldValue, !isDark && { color: '#334155' }]}>
                      {formatOrderTime(item.updated_at)}
                    </Text>
                  </View>
                ) : null}
              </View>

              {scheduledCountdown ? (
                <View
                  style={[
                    styles.countdownBox,
                    {
                      backgroundColor: scheduledCountdown.isTooEarly
                        ? (isDark ? 'rgba(245, 158, 11, 0.14)' : '#FEF3C7')
                        : (isDark ? 'rgba(56, 189, 248, 0.14)' : '#E0F2FE'),
                      borderColor: scheduledCountdown.isTooEarly ? '#F59E0B' : '#0284C7',
                    },
                  ]}
                >
                  <Ionicons
                    name="alarm"
                    size={14}
                    color={scheduledCountdown.isTooEarly ? '#D97706' : '#0284C7'}
                    style={{ marginRight: 6 }}
                  />
                  <Text
                    style={{
                      flex: 1,
                      fontSize: 11.5,
                      fontWeight: '800',
                      color: scheduledCountdown.isTooEarly
                        ? (isDark ? '#FBBF24' : '#B45309')
                        : (isDark ? '#38BDF8' : '#0369A1'),
                    }}
                  >
                    {scheduledCountdown.text}
                    {scheduledCountdown.isTooEarly ? ' • Tránh chế biến quá sớm!' : ' • Chuẩn bị phục vụ!'}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* 2. Thông tin khách hàng & Liên hệ */}
            <View style={[styles.sectionBox, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
              <Text style={[styles.sectionHeading, !isDark && { color: '#475569' }]}>
                KHÁCH HÀNG &amp; LIÊN HỆ
              </Text>
              <View style={[styles.infoLine, { alignItems: 'center' }]}>
                <Ionicons name="person" size={14} color={isDark ? '#CBD5E1' : '#475569'} style={{ marginRight: 8 }} />
                <Text style={[styles.guestName, !isDark && { color: '#0F172A' }]}>
                  {item.guest_name || 'Khách lưu trú'}
                </Text>
                {item.is_vip ? (
                  <View
                    style={[
                      styles.vipBadge,
                      !isDark && { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' },
                    ]}
                  >
                    <Ionicons name="ribbon" size={10} color={isDark ? '#FBBF24' : '#B45309'} />
                    <Text style={[styles.vipBadgeText, !isDark && { color: '#B45309' }]}>
                      {item.guest_tier_code === 'DIAMOND' ? 'VIP KC' : 'VIP'}
                    </Text>
                  </View>
                ) : null}
              </View>

              {item.guest_phone ? (
                <View style={styles.infoLine}>
                  <Ionicons name="call" size={14} color="#10B981" style={{ marginRight: 8 }} />
                  <Text style={[styles.guestPhone, !isDark && { color: '#047857' }]}>
                    {item.guest_phone}
                  </Text>
                </View>
              ) : null}

              <View style={styles.utilityRow}>
                {canAccessCrm ? (
                  <TouchableOpacity
                    style={[styles.utilityBtn, !isDark && { backgroundColor: '#F0F9FF', borderColor: '#BAE6FD' }]}
                    onPress={() => onOpenCrm(item)}
                    activeOpacity={0.75}
                  >
                    <Ionicons name="person-circle-outline" size={15} color="#0284C7" style={{ marginRight: 5 }} />
                    <Text style={[styles.utilityBtnText, { color: isDark ? '#38BDF8' : '#0284C7' }]}>
                      Hồ sơ CRM
                    </Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  style={[
                    styles.utilityBtn,
                    {
                      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : '#ECFDF5',
                      borderColor: isDark ? 'rgba(16, 185, 129, 0.3)' : '#A7F3D0',
                    },
                  ]}
                  onPress={() => onCallGuest(item.guest_phone, item.guest_name, item.room_number)}
                  activeOpacity={0.75}
                >
                  <Ionicons name="call-outline" size={14} color="#10B981" style={{ marginRight: 5 }} />
                  <Text style={[styles.utilityBtnText, { color: isDark ? '#34D399' : '#059669' }]}>
                    {item.guest_phone ? 'Gọi / Nhắn khách' : 'Liên hệ khách'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* 3. Ghi chú, Cảnh báo Dị ứng & Lý do hủy */}
            {(cancelReasonText || cleanNoteText) ? (
              <View style={[styles.sectionBox, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
                <Text style={[styles.sectionHeading, !isDark && { color: '#475569' }]}>
                  GHI CHÚ &amp; LƯU Ý PHỤC VỤ
                </Text>

                {item.status === 'cancelled' && cancelReasonText ? (
                  <View
                    style={[
                      styles.alertBox,
                      {
                        backgroundColor: isDark ? 'rgba(239, 68, 68, 0.14)' : '#FEE2E2',
                        borderColor: isDark ? 'rgba(239, 68, 68, 0.4)' : '#FECACA',
                      },
                    ]}
                  >
                    <Ionicons name="close-circle" size={16} color="#EF4444" style={{ marginRight: 7, marginTop: 1 }} />
                    <Text style={[styles.alertText, { color: isDark ? '#FCA5A5' : '#B91C1C' }]}>
                      Lý do hủy: {cancelReasonText}
                    </Text>
                  </View>
                ) : null}

                {cleanNoteText ? (
                  allergyInfo ? (
                    <View
                      style={[
                        styles.allergyBox,
                        !isDark && { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5' },
                      ]}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                        <Ionicons name="warning" size={15} color="#DC2626" style={{ marginRight: 6 }} />
                        <Text style={[styles.allergyTitle, !isDark && { color: '#B91C1C' }]}>
                          {allergyInfo.title}
                        </Text>
                      </View>
                      <Text style={[styles.allergyText, !isDark && { color: '#991B1B' }]}>
                        Lưu ý Bếp &amp; Phục vụ: {cleanNoteText}
                      </Text>
                    </View>
                  ) : (
                    <View
                      style={[
                        styles.fullNoteBox,
                        !isDark && { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
                      ]}
                    >
                      <Text style={[styles.fullNoteLabel, !isDark && { color: '#B45309' }]}>
                        Yêu cầu của khách:
                      </Text>
                      <Text style={[styles.fullNoteText, !isDark && { color: '#334155' }]}>
                        {cleanNoteText}
                      </Text>
                    </View>
                  )
                ) : null}
              </View>
            ) : null}

            {/* 4. Nhân viên phụ trách & Trạng thái khóa */}
            <View style={[styles.sectionBox, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionHeading, !isDark && { color: '#475569' }]}>
                  NHÂN VIÊN PHỤ TRÁCH
                </Text>
                {!isClosed && canAssign && onOpenAssign ? (
                  <TouchableOpacity
                    style={[
                      styles.smallActionBtn,
                      {
                        backgroundColor: isDark ? 'rgba(56, 189, 248, 0.16)' : '#FFFFFF',
                        borderColor: isDark ? 'rgba(56, 189, 248, 0.4)' : '#93C5FD',
                      },
                    ]}
                    onPress={() => onOpenAssign(item)}
                    disabled={isActionLoading}
                    activeOpacity={0.75}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '800', color: isDark ? '#38BDF8' : '#0284C7' }}>
                      {item.assigned_staff_name ? 'Đổi người' : 'Phân công'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              <View style={styles.infoLine}>
                <Ionicons
                  name="id-card-outline"
                  size={15}
                  color={isMyTask ? '#F59E0B' : (isDark ? '#94A3B8' : '#475569')}
                  style={{ marginRight: 8 }}
                />
                <Text
                  style={[
                    styles.detailText,
                    !isDark && { color: '#334155' },
                    isMyTask && { color: '#F59E0B', fontWeight: '800' },
                  ]}
                >
                  {item.assigned_staff_name
                    ? `${item.assigned_staff_name}${isMyTask ? ' (Bạn)' : ''}`
                    : 'Chưa có nhân viên tiếp nhận'}
                </Text>
              </View>

              {lockReason ? (
                <View
                  style={[
                    styles.alertBox,
                    {
                      backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : '#FFFBEB',
                      borderColor: isDark ? 'rgba(245, 158, 11, 0.4)' : '#FDE68A',
                      marginTop: 2,
                    },
                  ]}
                >
                  <Ionicons name="lock-closed" size={14} color="#F59E0B" style={{ marginRight: 7, marginTop: 1 }} />
                  <Text style={[styles.alertText, { color: isDark ? '#FBBF24' : '#B45309' }]}>
                    {lockReason === 'NO_ROOM'
                      ? 'Chưa gán phòng — chờ Lễ tân xếp phòng'
                      : 'Khách chưa check-in — chờ khách nhận phòng'}
                  </Text>
                </View>
              ) : null}
            </View>
          </ScrollView>

          {/* Footer hành động cố định (chỉ hiển thị cho đơn đang hoạt động) */}
          {!isClosed && canOperate && (
            <View
              style={[
                styles.footer,
                !isDark && { borderTopColor: '#F1F5F9', backgroundColor: '#FFFFFF' },
                { paddingBottom: Math.max(14, insets.bottom + 8) },
              ]}
            >
              {item.status === 'pending' && (
                <TouchableOpacity
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: '#F59E0B' },
                    (isActionLoading || lockReason) && { opacity: isActionLoading ? 0.65 : 0.45 },
                  ]}
                  onPress={() => onClaim(item)}
                  disabled={isActionLoading}
                  activeOpacity={0.8}
                >
                  {isActionLoading ? (
                    <ActivityIndicator size="small" color="#0A0F1D" />
                  ) : (
                    <>
                      <Ionicons name={actionConfig.claimIcon as any} size={15} color="#0A0F1D" style={{ marginRight: 6 }} />
                      <Text style={styles.primaryBtnText}>{actionConfig.claimText}</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}

              {item.status === 'in_progress' && (
                <TouchableOpacity
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: '#38BDF8' },
                    (isActionLoading || lockReason) && { opacity: isActionLoading ? 0.65 : 0.45 },
                  ]}
                  onPress={() => onUpdateStatus(item, 'delivering', actionConfig.deliveringLabel)}
                  disabled={isActionLoading}
                  activeOpacity={0.8}
                >
                  {isActionLoading ? (
                    <ActivityIndicator size="small" color="#0A0F1D" />
                  ) : (
                    <>
                      <Ionicons name={actionConfig.nextStepIcon as any} size={15} color="#0A0F1D" style={{ marginRight: 6 }} />
                      <Text style={styles.primaryBtnText}>{actionConfig.nextStepLabel}</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}

              {item.status === 'delivering' && (
                <TouchableOpacity
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: '#10B981' },
                    (isActionLoading || lockReason) && { opacity: isActionLoading ? 0.65 : 0.45 },
                  ]}
                  onPress={() => onPromptComplete(item, actionConfig.completeSuccessMsg)}
                  disabled={isActionLoading}
                  activeOpacity={0.8}
                >
                  {isActionLoading ? (
                    <ActivityIndicator size="small" color="#0A0F1D" />
                  ) : (
                    <>
                      <Ionicons name="checkmark-done" size={16} color="#0A0F1D" style={{ marginRight: 6 }} />
                      <Text style={styles.primaryBtnText}>{actionConfig.completeStepLabel}</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}

              {(item.status === 'pending' || item.status === 'in_progress') && (
                <TouchableOpacity
                  style={[styles.cancelBtn, !isDark && { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
                  onPress={() => onOpenCancelModal(item)}
                  disabled={isActionLoading}
                  activeOpacity={0.75}
                >
                  <Ionicons name="close-circle-outline" size={15} color="#EF4444" style={{ marginRight: 4 }} />
                  <Text style={styles.cancelBtnText}>Hủy</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {!isClosed && !canOperate && (
            <View
              style={[
                styles.footer,
                !isDark && { borderTopColor: '#F1F5F9', backgroundColor: '#FFFFFF' },
                { paddingBottom: Math.max(14, insets.bottom + 8) },
              ]}
            >
              <View
                style={[
                  styles.readOnlyBar,
                  !isDark && { backgroundColor: '#F0F9FF', borderColor: '#BAE6FD' },
                ]}
              >
                <Ionicons name="eye-outline" size={15} color={isDark ? '#38BDF8' : '#0284C7'} style={{ marginRight: 6 }} />
                <Text style={{ fontSize: 12, fontWeight: '700', color: isDark ? '#38BDF8' : '#0284C7' }}>
                  Chế độ chỉ xem • {badge.label}
                </Text>
              </View>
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
    gap: 6,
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
  thumbWrap: {
    width: 64,
    height: 54,
    borderRadius: 12,
    overflow: 'hidden',
    marginRight: 12,
    backgroundColor: '#1E293B',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  serviceTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '800',
    color: '#F8FAFC',
    lineHeight: 20,
  },
  qtyBadge: {
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderColor: 'rgba(245, 158, 11, 0.4)',
    borderWidth: 1,
    borderRadius: 7,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  qtyBadgeText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#F59E0B',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: 4,
    gap: 4,
  },
  metaMuted: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '600',
  },
  dot: {
    color: '#64748B',
    marginHorizontal: 2,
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
    gap: 10,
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
    fontSize: 12,
    fontWeight: '700',
    color: '#F1F5F9',
  },
  countdownBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  infoLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  guestName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#F8FAFC',
    flexShrink: 1,
  },
  vipBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    marginLeft: 8,
    gap: 3,
  },
  vipBadgeText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#FBBF24',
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
    paddingHorizontal: 8,
  },
  utilityBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  alertBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  alertText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
  },
  allergyBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.45)',
    borderRadius: 10,
    padding: 10,
  },
  allergyTitle: {
    fontSize: 11.5,
    fontWeight: '900',
    color: '#FCA5A5',
  },
  allergyText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FECACA',
    lineHeight: 18,
  },
  fullNoteBox: {
    backgroundColor: 'rgba(245, 158, 11, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.25)',
    borderRadius: 10,
    padding: 9,
  },
  fullNoteLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#FBBF24',
    marginBottom: 2,
  },
  fullNoteText: {
    fontSize: 12.5,
    color: '#E2E8F0',
    lineHeight: 18,
  },
  detailText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#E2E8F0',
    flex: 1,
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
  readOnlyBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 40,
    borderRadius: 11,
    borderWidth: 1,
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    borderColor: 'rgba(56, 189, 248, 0.3)',
  },
});

