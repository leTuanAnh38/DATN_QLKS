import React, { useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MAINTENANCE_ISSUE_TYPES, calculateTicketSLA } from '../../constants/maintenance';
import { Palette } from '../../constants/theme';
import { useAppTheme, resolveMobileMediaUrl } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';

export interface MaintenanceTicket {
  id: number;
  ticket_code: string;
  room_number: string;
  room_status?: string;
  room_floor?: number;
  guest_name?: string;
  booking_code?: string;
  equipment_name: string;
  issue_type: string;
  priority?: 'urgent' | 'high' | 'normal' | 'low';
  priority_display?: string;
  description: string;
  status: string;
  status_display: string;
  parts_replaced: string;
  cost: number;
  is_guest_fault?: boolean;
  technician?: number | null;
  technician_name: string;
  start_date: string;
  note?: string;
  image_before?: string | null;
  image_after?: string | null;
}

export const formatTicketDateTime = (dateStr?: string | null): string => {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${hh}:${min} • ${dd}/${mm}`;
  } catch {
    return dateStr;
  }
};

export interface MaintenanceTicketCardProps {
  item: MaintenanceTicket;
  canCompleteMaintenance: boolean;
  canCancelMaintenance?: boolean;
  canAssign?: boolean;
  isTechnicianOrManager?: boolean;
  currentUserId?: number;
  isLoading: boolean;
  isClaiming?: boolean;
  onOpenDetail?: (item: MaintenanceTicket) => void;
  onOpenComplete: (item: MaintenanceTicket) => void;
  onClaimTicket?: (item: MaintenanceTicket) => void;
  onOpenAssign?: (item: MaintenanceTicket) => void;
  onOpenCancel?: (item: MaintenanceTicket) => void;
}

export const MaintenanceTicketCard: React.FC<MaintenanceTicketCardProps> = React.memo(({
  item,
  canCompleteMaintenance,
  isTechnicianOrManager = true,
  currentUserId,
  isLoading,
  isClaiming = false,
  onOpenDetail,
  onOpenComplete,
  onClaimTicket,
}) => {
  const { isDark, hotelStars } = useAppTheme();
  const { apiUrl } = useAuth();
  const resolvedImageBefore = resolveMobileMediaUrl(item.image_before, apiUrl);
  const resolvedImageAfter = resolveMobileMediaUrl(item.image_after, apiUrl);
  const photoCount = (resolvedImageBefore ? 1 : 0) + (resolvedImageAfter ? 1 : 0);

  const isFixing = item.status === 'fixing';
  const isCancelled = item.status === 'cancelled';
  const isCompleted = item.status === 'completed';
  const isUrgent = item.priority === 'urgent';
  const isHigh = item.priority === 'high';
  const isMyTicket = Boolean(currentUserId && item.technician === currentUserId);

  const issueMeta = MAINTENANCE_ISSUE_TYPES.find((it) => it.key === item.issue_type) || {
    icon: 'construct',
    color: isFixing ? Palette.rose.main : Palette.emerald.main,
    label: 'Sự cố',
  };
  const shortIssueLabel = issueMeta.label.replace(/\s*\([^)]*\)/g, '').trim() || issueMeta.label;
  const isOccupied = item.room_status === 'occupied';
  const isCleaning = item.room_status === 'cleaning';
  const floor =
    item.room_floor ||
    (item.room_number && item.room_number.length >= 3 ? item.room_number.slice(0, -2) : undefined);

  const slaStatus = useMemo(
    () => calculateTicketSLA(item.start_date, item.priority, item.room_status, isFixing),
    [item.start_date, item.priority, item.room_status, isFixing]
  );

  const costNum = Number(item.cost || 0);
  const hasCost = !Number.isNaN(costNum) && costNum > 0;
  const startTimeLabel = formatTicketDateTime(item.start_date);

  const showClaimAction = Boolean(isFixing && !item.technician_name && isTechnicianOrManager && onClaimTicket);
  const showCompleteAction = Boolean(isFixing && canCompleteMaintenance);

  return (
    <TouchableOpacity
      activeOpacity={0.86}
      onPress={() => onOpenDetail && onOpenDetail(item)}
      style={[
        styles.card,
        !isDark && {
          backgroundColor: '#FFFFFF',
          borderColor:
            isFixing && (slaStatus?.isOverdue || isUrgent)
              ? '#EF4444'
              : isFixing
                ? 'rgba(239, 68, 68, 0.35)'
                : '#E2E8F0',
          shadowColor: '#64748B',
          shadowOffset: { width: 0, height: 1 },
          shadowOpacity: 0.06,
          shadowRadius: 4,
          elevation: 2,
        },
        isFixing && isDark && styles.cardFixing,
        isFixing && (isUrgent || slaStatus?.isOverdue) && { borderWidth: 1.5, borderColor: '#EF4444' },
      ]}
    >
      {/* 1. HEADER GỌN: Phòng • Ưu tiên | Trạng thái */}
      <View style={styles.cardHeader}>
        <View style={styles.headerLeft}>
          <View style={[styles.roomTag, !isDark && { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' }]}>
            <Ionicons name="bed" size={12} color={Palette.gold.main} style={{ marginRight: 4 }} />
            <Text style={[styles.roomTagText, !isDark && { color: '#0F172A' }]}>
              P.{item.room_number}{floor ? ` • T.${floor}` : ''}
            </Text>
          </View>

          {isUrgent ? (
            <View style={styles.urgentPriorityBadge}>
              <Ionicons name="flash" size={9.5} color="#FFFFFF" style={{ marginRight: 2 }} />
              <Text style={styles.urgentPriorityText}>KHẨN</Text>
            </View>
          ) : isHigh ? (
            <View style={styles.highPriorityBadge}>
              <Text style={styles.highPriorityText}>Cao</Text>
            </View>
          ) : null}

          {item.is_guest_fault ? (
            <View style={[styles.faultChip, !isDark && { backgroundColor: '#FEE2E2', borderColor: '#FECACA' }]}>
              <Text style={[styles.faultChipText, !isDark && { color: '#DC2626' }]}>Khách làm hỏng</Text>
            </View>
          ) : null}
        </View>

        <View
          style={[
            styles.statusBadge,
            {
              backgroundColor: isCancelled
                ? (isDark ? '#1E293B' : '#F1F5F9')
                : isFixing
                  ? (isDark ? Palette.rose.subtle : 'rgba(239, 68, 68, 0.1)')
                  : (isDark ? Palette.emerald.subtle : 'rgba(16, 185, 129, 0.1)'),
              borderColor: isCancelled
                ? (isDark ? '#334155' : '#CBD5E1')
                : isFixing
                  ? (isDark ? Palette.rose.border : 'rgba(239, 68, 68, 0.3)')
                  : (isDark ? Palette.emerald.border : 'rgba(16, 185, 129, 0.3)'),
            },
          ]}
        >
          <Ionicons
            name={isCancelled ? 'close-circle' : isFixing ? 'alert-circle' : 'checkmark-circle'}
            size={11.5}
            color={
              isCancelled
                ? (isDark ? '#94A3B8' : '#64748B')
                : isFixing
                  ? (isDark ? Palette.rose.light : '#DC2626')
                  : (isDark ? Palette.emerald.light : '#059669')
            }
            style={{ marginRight: 3 }}
          />
          <Text
            style={[
              styles.statusBadgeText,
              {
                color: isCancelled
                  ? (isDark ? '#94A3B8' : '#64748B')
                  : isFixing
                    ? (isDark ? Palette.rose.light : '#DC2626')
                    : (isDark ? Palette.emerald.light : '#059669'),
              },
            ]}
          >
            {isCancelled ? 'Đã hủy' : isFixing ? 'Cần sửa' : 'Đã xong'}
          </Text>
        </View>
      </View>

      {/* 2. THIẾT BỊ + MÃ PHIẾU + CHỈ BÁO ẢNH / CHI PHÍ */}
      <View style={styles.equipmentRow}>
        <View style={[styles.equipmentIconBox, { backgroundColor: `${issueMeta.color}20` }]}>
          <Ionicons name={issueMeta.icon as any} size={18} color={issueMeta.color} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.equipmentName, !isDark && { color: '#0F172A' }]} numberOfLines={1}>
            {item.equipment_name || 'Thiết bị buồng phòng'}
          </Text>
          <View style={styles.subLine}>
            <Text style={[styles.ticketCode, !isDark && { color: '#64748B' }]} numberOfLines={1}>
              #{item.ticket_code}
            </Text>
            <Text style={styles.dot}>•</Text>
            <Text style={[styles.metaInline, !isDark && { color: '#475569' }]} numberOfLines={1}>
              {shortIssueLabel}
            </Text>
            {photoCount > 0 ? (
              <>
                <Text style={styles.dot}>•</Text>
                <View style={styles.photoPill}>
                  <Ionicons name="camera-outline" size={11} color={isDark ? '#38BDF8' : '#0284C7'} style={{ marginRight: 2 }} />
                  <Text style={[styles.photoPillText, !isDark && { color: '#0284C7' }]}>{photoCount} ảnh</Text>
                </View>
              </>
            ) : null}
            {hasCost ? (
              <>
                <Text style={styles.dot}>•</Text>
                <Text style={styles.costInline}>{costNum.toLocaleString('vi-VN')} đ</Text>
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

      {/* 3. DẢI TÓM TẮT GỌN: SLA / Giờ báo + KTV + Cảnh báo sống còn / Mô tả 1 dòng */}
      <View style={[styles.summaryStrip, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
        <View style={styles.summaryTopRow}>
          <View style={styles.metaChipsLeft}>
            {isFixing && slaStatus ? (
              <View
                style={[
                  styles.slaPill,
                  { backgroundColor: slaStatus.statusBadge.bg, borderColor: slaStatus.statusBadge.border },
                ]}
              >
                <Ionicons
                  name={slaStatus.isOverdue ? 'alert-circle' : 'time-outline'}
                  size={11}
                  color={slaStatus.statusBadge.color}
                  style={{ marginRight: 3 }}
                />
                <Text style={[styles.slaPillText, { color: slaStatus.statusBadge.color }]} numberOfLines={1}>
                  {slaStatus.statusBadge.label}
                </Text>
              </View>
            ) : startTimeLabel ? (
              <View style={[styles.timePill, !isDark && { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0' }]}>
                <Ionicons name="time-outline" size={11} color="#0284C7" style={{ marginRight: 3 }} />
                <Text style={[styles.timePillText, !isDark && { color: '#334155' }]}>{startTimeLabel}</Text>
              </View>
            ) : null}
          </View>

          <Text
            style={[
              styles.techCompact,
              !isDark && { color: '#64748B' },
              isMyTicket && { color: '#10B981', fontWeight: '800' },
              !item.technician_name && isFixing && { color: '#EF4444', fontWeight: '700' },
            ]}
            numberOfLines={1}
          >
            {item.technician_name
              ? `KTV: ${item.technician_name}${isMyTicket ? ' (Bạn)' : ''}`
              : 'Chưa nhận'}
          </Text>
        </View>

        {/* Cảnh báo SOP Có khách (chỉ hiện với phiếu đang sửa) */}
        {isFixing && isOccupied ? (
          <View style={[styles.sopCompact, !isDark && { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }]}>
            <Ionicons name="warning" size={12} color={isDark ? '#F59E0B' : '#B45309'} style={{ marginRight: 5 }} />
            <Text style={[styles.sopCompactText, !isDark && { color: '#92400E' }]} numberOfLines={1}>
              SOP {hotelStars}★ • Có khách{item.guest_name ? ` (${item.guest_name})` : ''} • Gõ cửa 3 lần
            </Text>
          </View>
        ) : isFixing && isCleaning ? (
          <View style={styles.noteCompactRow}>
            <Ionicons name="sparkles" size={11.5} color={isDark ? '#F59E0B' : '#B45309'} style={{ marginRight: 4 }} />
            <Text style={[styles.noteCompactText, { color: isDark ? '#FBBF24' : '#92400E' }]} numberOfLines={1}>
              Buồng phòng đang dọn dẹp
            </Text>
          </View>
        ) : null}

        {/* Mô tả sự cố 1 dòng (đang sửa) hoặc Linh kiện / Lý do hủy (đã đóng) */}
        {isFixing && item.description ? (
          <View style={styles.noteCompactRow}>
            <Ionicons name="warning-outline" size={12} color="#F59E0B" style={{ marginRight: 4 }} />
            <Text style={[styles.noteCompactText, !isDark && { color: '#475569' }]} numberOfLines={1}>
              {item.description}
            </Text>
          </View>
        ) : isCompleted && item.parts_replaced ? (
          <View style={styles.noteCompactRow}>
            <Ionicons name="build-outline" size={11.5} color="#0284C7" style={{ marginRight: 4 }} />
            <Text style={[styles.noteCompactText, !isDark && { color: '#475569' }]} numberOfLines={1}>
              Linh kiện: {item.parts_replaced}
            </Text>
          </View>
        ) : isCancelled && item.note ? (
          <View style={styles.noteCompactRow}>
            <Ionicons name="information-circle-outline" size={12} color="#94A3B8" style={{ marginRight: 4 }} />
            <Text style={[styles.noteCompactText, !isDark && { color: '#64748B' }]} numberOfLines={1}>
              {item.note}
            </Text>
          </View>
        ) : null}
      </View>

      {/* 4. THANH HÀNH ĐỘNG 1 CHẠM (1 HÀNG DUY NHẤT — CHỈ HIỆN CHO PHIẾU ĐANG SỬA) */}
      {(showClaimAction || showCompleteAction) && (
        <View style={styles.quickActionRow}>
          {showClaimAction && onClaimTicket ? (
            <TouchableOpacity
              style={[styles.claimBtn, (isClaiming || isLoading) && { opacity: 0.65 }]}
              onPress={() => onClaimTicket(item)}
              disabled={isClaiming || isLoading}
              activeOpacity={0.8}
            >
              {isClaiming || isLoading ? (
                <ActivityIndicator size="small" color="#0A0F1D" />
              ) : (
                <>
                  <Ionicons name="hand-right" size={14} color="#0A0F1D" style={{ marginRight: 5 }} />
                  <Text style={styles.primaryBtnText} numberOfLines={1}>Nhận việc</Text>
                </>
              )}
            </TouchableOpacity>
          ) : null}

          {showCompleteAction ? (
            <TouchableOpacity
              style={[styles.completeBtn, isLoading && { opacity: 0.65 }]}
              onPress={() => onOpenComplete(item)}
              disabled={isLoading}
              activeOpacity={0.8}
            >
              {isLoading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="checkmark-done" size={15} color="#FFFFFF" style={{ marginRight: 5 }} />
                  <Text style={styles.completeBtnText} numberOfLines={1}>Nghiệm thu</Text>
                </>
              )}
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
  cardFixing: {
    borderColor: 'rgba(239, 68, 68, 0.3)',
    backgroundColor: '#13192B',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    minWidth: 0,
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
    color: '#F8FAFC',
    fontSize: 11.5,
    fontWeight: '800',
  },
  urgentPriorityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DC2626',
    paddingHorizontal: 5.5,
    paddingVertical: 2,
    borderRadius: 6,
  },
  urgentPriorityText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  highPriorityBadge: {
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    paddingHorizontal: 5.5,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  highPriorityText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#F59E0B',
  },
  faultChip: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderColor: 'rgba(239, 68, 68, 0.35)',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 5.5,
    paddingVertical: 2,
  },
  faultChipText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#FCA5A5',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7.5,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  equipmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  equipmentIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  equipmentName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  subLine: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    flexWrap: 'wrap',
    rowGap: 2,
  },
  ticketCode: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
  },
  metaInline: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#CBD5E1',
    flexShrink: 1,
  },
  dot: {
    color: '#64748B',
    marginHorizontal: 4,
    fontSize: 10.5,
  },
  photoPill: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  photoPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#38BDF8',
  },
  costInline: {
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
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  metaChipsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  slaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
  },
  slaPillText: {
    fontSize: 10.5,
    fontWeight: '800',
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
    color: '#CBD5E1',
  },
  techCompact: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94A3B8',
    maxWidth: '48%',
  },
  sopCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderRadius: 7,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.3)',
  },
  sopCompactText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: '#FCD34D',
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
  quickActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 8,
  },
  claimBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F59E0B',
    height: 38,
    borderRadius: 10,
    paddingHorizontal: 10,
  },
  completeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10B981',
    height: 38,
    borderRadius: 10,
    paddingHorizontal: 10,
  },
  primaryBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0A0F1D',
    letterSpacing: 0.2,
  },
  completeBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
});
