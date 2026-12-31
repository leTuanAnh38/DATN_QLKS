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
import { ServiceOrder, ServiceLockReason, SlaStatus, StatusBadgeConfig } from './types';
import {
  getServiceItemImage,
  formatOrderTime,
  getServiceActionConfig,
  detectAllergyWarning,
  getServiceCategoryType,
} from './serviceHelpers';

export interface ServiceOrderCardProps {
  item: ServiceOrder;
  isDark: boolean;
  isMyTask: boolean;
  isActionLoading: boolean;
  canOperate?: boolean;
  canAssign?: boolean;
  badge: StatusBadgeConfig;
  actionConfig: ReturnType<typeof getServiceActionConfig>;
  lockReason: ServiceLockReason;
  sla: SlaStatus | null;
  onOpenDetail?: (item: ServiceOrder) => void;
  onClaim: (item: ServiceOrder) => void;
  onOpenAssign?: (item: ServiceOrder) => void;
  onUpdateStatus: (item: ServiceOrder, status: string, label: string) => void;
  onPromptComplete: (item: ServiceOrder, label: string) => void;
  onOpenCancelModal: (item: ServiceOrder) => void;
  onOpenCrm: () => void;
  onCallGuest: (phone?: string, name?: string, room?: string) => void;
  sameRoomCount?: number;
}

export const ServiceOrderCard: React.FC<ServiceOrderCardProps> = React.memo(({
  item,
  isDark,
  isMyTask,
  isActionLoading,
  canOperate = true,
  badge,
  actionConfig,
  lockReason,
  sla,
  onOpenDetail,
  onClaim,
  onUpdateStatus,
  onPromptComplete,
  onCallGuest,
  sameRoomCount,
}) => {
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
      text: `Còn ${waitText} đến giờ hẹn`,
    };
  })();

  const priceNum = item.total_price ? parseInt(item.total_price, 10) : 0;
  const priceText = !isNaN(priceNum) && priceNum > 0
    ? `${priceNum.toLocaleString('vi-VN')} đ`
    : 'Miễn phí';

  const displayTime = item.is_scheduled && item.request_time
    ? formatOrderTime(item.request_time)
    : formatOrderTime(item.created_at);

  const isFnbBatch = !isClosed && getServiceCategoryType(item) === 'fnb' && sameRoomCount && sameRoomCount >= 2;

  return (
    <TouchableOpacity
      activeOpacity={0.86}
      onPress={() => onOpenDetail && onOpenDetail(item)}
      style={[
        localStyles.card,
        !isDark && {
          backgroundColor: '#FFFFFF',
          borderColor: !isClosed && isMyTask ? '#F59E0B' : '#E2E8F0',
          shadowColor: '#64748B',
          shadowOffset: { width: 0, height: 1 },
          shadowOpacity: 0.06,
          shadowRadius: 4,
          elevation: 2,
        },
        !isClosed && isMyTask && isDark && localStyles.cardMyTask,
        !isClosed && sla?.isOverdue && { borderColor: sla.borderColor, borderWidth: 1.5 },
        !isClosed && allergyInfo?.hasAllergy && { borderColor: '#EF4444', borderWidth: 1.5 },
      ]}
    >
      {/* 1. HEADER GỌN: Phòng • Bộ phận | SLA + Trạng thái */}
      <View style={localStyles.cardHeader}>
        <View style={localStyles.headerLeft}>
          <View style={[localStyles.roomTag, !isDark && { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' }]}>
            <Ionicons name="bed" size={12} color="#F59E0B" style={{ marginRight: 4 }} />
            <Text style={[localStyles.roomTagText, !isDark && { color: '#0F172A' }]}>
              P.{item.room_number || '?'}{floorLabel ? ` • T.${floorLabel}` : ''}
            </Text>
          </View>

          <View style={[localStyles.categoryPill, { borderColor: actionConfig.catColor }]}>
            <Ionicons name={actionConfig.catIcon as any} size={10.5} color={actionConfig.catColor} style={{ marginRight: 3 }} />
            <Text style={[localStyles.categoryPillText, { color: actionConfig.catColor }]} numberOfLines={1}>
              {actionConfig.catLabel}
            </Text>
          </View>
        </View>

        <View style={localStyles.headerRight}>
          {sla?.isOverdue ? (
            <View
              style={[
                localStyles.slaBadge,
                { backgroundColor: sla.badgeBg, borderColor: sla.badgeBorderColor },
              ]}
            >
              <Ionicons name="alert-circle" size={10.5} color={sla.badgeTextColor} style={{ marginRight: 2 }} />
              <Text style={[localStyles.slaBadgeText, { color: sla.badgeTextColor }]}>{sla.label}</Text>
            </View>
          ) : null}

          <View style={[localStyles.statusBadge, { backgroundColor: badge.bg, borderColor: badge.border }]}>
            <Text style={[localStyles.statusBadgeText, { color: badge.text }]}>{badge.label}</Text>
          </View>
        </View>
      </View>

      {/* 2. DỊCH VỤ + SỐ LƯỢNG + KHÁCH + GIÁ */}
      <View style={localStyles.serviceRow}>
        <View style={localStyles.thumbBox}>
          <Image
            source={{ uri: getServiceItemImage(item) }}
            style={localStyles.thumbImg}
            resizeMode="cover"
          />
        </View>

        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={localStyles.titleLine}>
            <Text style={[localStyles.serviceName, !isDark && { color: '#0F172A' }]} numberOfLines={2}>
              {item.service_name}
            </Text>
            <View style={localStyles.qtyBadge}>
              <Text style={localStyles.qtyBadgeText}>x{item.quantity}</Text>
            </View>
          </View>

          <View style={localStyles.subLine}>
            <Ionicons name="person-outline" size={11.5} color={isDark ? '#94A3B8' : '#64748B'} style={{ marginRight: 3 }} />
            <Text style={[localStyles.guestInlineName, !isDark && { color: '#334155' }]} numberOfLines={1}>
              {item.guest_name}
            </Text>
            {item.is_vip ? (
              <View style={[localStyles.vipTag, !isDark && { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' }]}>
                <Text style={[localStyles.vipTagText, !isDark && { color: '#B45309' }]}>
                  {item.guest_tier_code === 'DIAMOND' ? 'VIP KC' : 'VIP'}
                </Text>
              </View>
            ) : null}
            <Text style={localStyles.dot}>•</Text>
            <Text style={localStyles.priceText}>{priceText}</Text>
            {item.is_paid ? (
              <Ionicons name="checkmark-circle" size={12} color="#059669" style={{ marginLeft: 3 }} />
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

      {/* 3. DẢI TÓM TẮT GỌN: Giờ đặt/hẹn • Cùng mâm • Nhân viên */}
      <View style={[localStyles.summaryStrip, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
        <View style={localStyles.summaryTopRow}>
          <View style={localStyles.metaChipsLeft}>
            {displayTime ? (
              <View
                style={[
                  localStyles.timePill,
                  !isDark && {
                    backgroundColor: item.is_scheduled ? '#FFFBEB' : '#FFFFFF',
                    borderColor: item.is_scheduled ? '#FDE68A' : '#E2E8F0',
                  },
                ]}
              >
                <Ionicons
                  name={item.is_scheduled ? 'alarm-outline' : 'time-outline'}
                  size={11}
                  color={item.is_scheduled ? '#D97706' : '#0284C7'}
                  style={{ marginRight: 3 }}
                />
                <Text
                  style={[
                    localStyles.timePillText,
                    { color: item.is_scheduled ? (isDark ? '#FBBF24' : '#B45309') : (isDark ? '#E2E8F0' : '#334155') },
                  ]}
                >
                  {item.is_scheduled ? `Hẹn ${displayTime}` : displayTime}
                </Text>
              </View>
            ) : null}

            {isFnbBatch ? (
              <View style={[localStyles.batchPill, !isDark && { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }]}>
                <Text style={[localStyles.batchPillText, !isDark && { color: '#B45309' }]}>
                  Cùng mâm ({sameRoomCount})
                </Text>
              </View>
            ) : null}
          </View>

          <Text
            style={[
              localStyles.staffCompact,
              !isDark && { color: '#64748B' },
              isMyTask && { color: '#F59E0B', fontWeight: '800' },
            ]}
            numberOfLines={1}
          >
            {item.assigned_staff_name
              ? `NV: ${item.assigned_staff_name}${isMyTask ? ' (Bạn)' : ''}`
              : 'Chưa nhận'}
          </Text>
        </View>

        {/* Cảnh báo sống còn cho đơn đang xử lý: Dị ứng / Đếm ngược hẹn giờ / Tóm tắt ghi chú / Khóa */}
        {!isClosed && allergyInfo && cleanNoteText ? (
          <View style={[localStyles.allergyCompact, !isDark && { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}>
            <Ionicons name="warning" size={13} color="#DC2626" style={{ marginRight: 5 }} />
            <Text style={[localStyles.allergyCompactText, !isDark && { color: '#B91C1C' }]} numberOfLines={2}>
              {allergyInfo.title === 'CẢNH BÁO DỊ ỨNG THỰC PHẨM' ? 'DỊ ỨNG: ' : 'ĂN KIÊNG: '}
              {cleanNoteText}
            </Text>
          </View>
        ) : !isClosed && cleanNoteText ? (
          <View style={localStyles.noteCompactRow}>
            <Ionicons name="receipt-outline" size={12} color="#F59E0B" style={{ marginRight: 4 }} />
            <Text style={[localStyles.noteCompactText, !isDark && { color: '#475569' }]} numberOfLines={1}>
              {cleanNoteText}
            </Text>
          </View>
        ) : null}

        {scheduledCountdown ? (
          <View style={localStyles.countdownCompactRow}>
            <Ionicons
              name="alarm"
              size={12}
              color={scheduledCountdown.isTooEarly ? '#D97706' : '#0284C7'}
              style={{ marginRight: 4 }}
            />
            <Text
              style={[
                localStyles.countdownCompactText,
                {
                  color: scheduledCountdown.isTooEarly
                    ? (isDark ? '#FBBF24' : '#B45309')
                    : (isDark ? '#38BDF8' : '#0369A1'),
                },
              ]}
              numberOfLines={1}
            >
              {scheduledCountdown.text}
              {scheduledCountdown.isTooEarly ? ' • Tránh làm quá sớm!' : ' • Sắp tới giờ!'}
            </Text>
          </View>
        ) : null}

        {!isClosed && lockReason ? (
          <View style={localStyles.noteCompactRow}>
            <Ionicons name="lock-closed" size={12} color="#F59E0B" style={{ marginRight: 4 }} />
            <Text style={[localStyles.countdownCompactText, { color: isDark ? '#FBBF24' : '#B45309' }]} numberOfLines={1}>
              {lockReason === 'NO_ROOM' ? 'Chưa gán phòng — chờ Lễ tân' : 'Khách chưa check-in'}
            </Text>
          </View>
        ) : null}

        {item.status === 'cancelled' && cancelReasonText ? (
          <View style={localStyles.noteCompactRow}>
            <Ionicons name="close-circle" size={12} color="#EF4444" style={{ marginRight: 4 }} />
            <Text style={[localStyles.noteCompactText, { color: isDark ? '#FCA5A5' : '#B91C1C' }]} numberOfLines={1}>
              Hủy: {cancelReasonText}
            </Text>
          </View>
        ) : null}
      </View>

      {/* 4. THANH HÀNH ĐỘNG 1 CHẠM (CHỈ HIỆN CHO ĐƠN ĐANG XỬ LÝ) */}
      {!isClosed && canOperate && (
        <View style={localStyles.quickActionRow}>
          {item.status === 'pending' && (
            <TouchableOpacity
              style={[
                localStyles.primaryBtn,
                { backgroundColor: '#F59E0B' },
                (isActionLoading || lockReason) && { opacity: isActionLoading ? 0.65 : 0.45 },
              ]}
              onPress={() => onClaim(item)}
              activeOpacity={0.8}
              disabled={isActionLoading}
            >
              {isActionLoading ? (
                <ActivityIndicator size="small" color="#0A0F1D" />
              ) : (
                <>
                  <Ionicons name={actionConfig.claimIcon as any} size={14} color="#0A0F1D" style={{ marginRight: 5 }} />
                  <Text style={localStyles.primaryBtnText} numberOfLines={1}>{actionConfig.claimText}</Text>
                </>
              )}
            </TouchableOpacity>
          )}

          {item.status === 'in_progress' && (
            <TouchableOpacity
              style={[
                localStyles.primaryBtn,
                { backgroundColor: '#38BDF8' },
                (isActionLoading || lockReason) && { opacity: isActionLoading ? 0.65 : 0.45 },
              ]}
              onPress={() => onUpdateStatus(item, 'delivering', actionConfig.deliveringLabel)}
              activeOpacity={0.8}
              disabled={isActionLoading}
            >
              {isActionLoading ? (
                <ActivityIndicator size="small" color="#0A0F1D" />
              ) : (
                <>
                  <Ionicons name={actionConfig.nextStepIcon as any} size={14} color="#0A0F1D" style={{ marginRight: 5 }} />
                  <Text style={localStyles.primaryBtnText} numberOfLines={1}>{actionConfig.nextStepLabel}</Text>
                </>
              )}
            </TouchableOpacity>
          )}

          {item.status === 'delivering' && (
            <TouchableOpacity
              style={[
                localStyles.primaryBtn,
                { backgroundColor: '#10B981' },
                (isActionLoading || lockReason) && { opacity: isActionLoading ? 0.65 : 0.45 },
              ]}
              onPress={() => onPromptComplete(item, actionConfig.completeSuccessMsg)}
              activeOpacity={0.8}
              disabled={isActionLoading}
            >
              {isActionLoading ? (
                <ActivityIndicator size="small" color="#0A0F1D" />
              ) : (
                <>
                  <Ionicons name="checkmark-done" size={15} color="#0A0F1D" style={{ marginRight: 5 }} />
                  <Text style={localStyles.primaryBtnText} numberOfLines={1}>{actionConfig.completeStepLabel}</Text>
                </>
              )}
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[
              localStyles.iconQuickBtn,
              {
                backgroundColor: isDark ? 'rgba(16, 185, 129, 0.14)' : '#ECFDF5',
                borderColor: isDark ? 'rgba(16, 185, 129, 0.35)' : '#A7F3D0',
              },
            ]}
            onPress={() => onCallGuest(item.guest_phone, item.guest_name, item.room_number)}
            activeOpacity={0.75}
            accessibilityLabel="Gọi khách"
          >
            <Ionicons name="call-outline" size={16} color={isDark ? '#34D399' : '#059669'} />
          </TouchableOpacity>
        </View>
      )}
    </TouchableOpacity>
  );
});

const localStyles = StyleSheet.create({
  card: {
    backgroundColor: '#111827',
    borderRadius: 15,
    padding: 11,
    marginBottom: 9,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  cardMyTask: {
    borderColor: 'rgba(245, 158, 11, 0.65)',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  roomTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  roomTagText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 7,
    borderWidth: 1,
    flexShrink: 1,
  },
  categoryPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  slaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 7,
    borderWidth: 1,
  },
  slaBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  statusBadge: {
    paddingHorizontal: 7.5,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  thumbBox: {
    width: 46,
    height: 46,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#1E293B',
    marginRight: 10,
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 6,
  },
  serviceName: {
    flex: 1,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  qtyBadge: {
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderColor: 'rgba(245, 158, 11, 0.4)',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  qtyBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#F59E0B',
  },
  subLine: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  guestInlineName: {
    fontSize: 12,
    fontWeight: '700',
    color: '#CBD5E1',
    flexShrink: 1,
  },
  vipTag: {
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 0.5,
    marginLeft: 4,
  },
  vipTagText: {
    fontSize: 8.5,
    fontWeight: '900',
    color: '#FBBF24',
  },
  dot: {
    color: '#64748B',
    marginHorizontal: 5,
    fontSize: 11,
  },
  priceText: {
    fontSize: 12,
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
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  metaChipsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1F2937',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  timePillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  batchPill: {
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  batchPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FBBF24',
  },
  staffCompact: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94A3B8',
    maxWidth: '45%',
  },
  allergyCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.45)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  allergyCompactText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '800',
    color: '#FCA5A5',
    lineHeight: 15,
  },
  noteCompactRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  noteCompactText: {
    flex: 1,
    fontSize: 11.5,
    color: '#CBD5E1',
  },
  countdownCompactRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  countdownCompactText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '800',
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
    letterSpacing: 0.25,
  },
  iconQuickBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
