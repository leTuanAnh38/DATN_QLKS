import React from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Palette } from '../../constants/theme';
import { useAppTheme } from '../../contexts/ThemeContext';
import { styles } from './styles';
import type { RoomItem } from './types';

const formatElapsedShort = (iso?: string | null): string => {
  if (!iso) return '';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const mins = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (mins < 1) return 'vừa gửi';
  if (mins < 60) return `${mins}p trước`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}g${mins % 60 > 0 ? `${mins % 60}p` : ''} trước`;
  return `${Math.floor(hrs / 24)}ng trước`;
};

const getCheckoutUrgency = (dateStr?: string | null): 'overdue' | 'today' | 'normal' => {
  if (!dateStr) return 'normal';
  const raw = dateStr.slice(0, 10);
  const parts = raw.split('-');
  if (parts.length !== 3) return 'normal';
  const target = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (isNaN(target.getTime())) return 'normal';
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (target.getTime() < todayStart.getTime()) return 'overdue';
  if (target.getTime() === todayStart.getTime()) return 'today';
  return 'normal';
};

export const getStatusConfig = (status: string, isDark: boolean = true) => {
  switch (status) {
    case 'available':
      return {
        label: 'Phòng sạch',
        bg: isDark ? Palette.emerald.subtle : 'rgba(16, 185, 129, 0.12)',
        border: isDark ? Palette.emerald.border : 'rgba(16, 185, 129, 0.35)',
        text: isDark ? Palette.emerald.light : '#059669',
        dot: Palette.emerald.main,
        actionText: 'Dọn lại',
        actionBg: isDark ? Palette.surface.cardSecondary : '#F1F5F9',
        actionColor: isDark ? Palette.text.muted : '#475569',
        actionIcon: 'sparkles-outline',
      };
    case 'cleaning':
      return {
        label: 'Đang dọn',
        bg: isDark ? Palette.gold.subtle : 'rgba(245, 158, 11, 0.12)',
        border: isDark ? Palette.gold.border : 'rgba(245, 158, 11, 0.4)',
        text: isDark ? Palette.gold.light : '#D97706',
        dot: Palette.gold.main,
        actionText: 'DỌN XONG',
        actionBg: Palette.emerald.main,
        actionColor: '#FFFFFF',
        actionIcon: 'checkmark-circle',
      };
    case 'occupied':
      return {
        label: 'Có khách',
        bg: isDark ? Palette.sky.subtle : 'rgba(56, 189, 248, 0.12)',
        border: isDark ? Palette.sky.border : 'rgba(56, 189, 248, 0.35)',
        text: isDark ? Palette.sky.light : '#0284C7',
        dot: Palette.sky.main,
        actionText: 'Vào dọn',
        actionBg: isDark ? Palette.surface.cardSecondary : '#F1F5F9',
        actionColor: isDark ? Palette.sky.extraLight : '#0369A1',
        actionIcon: 'bed-outline',
      };
    case 'maintenance':
      return {
        label: 'Bảo trì',
        bg: isDark ? Palette.rose.subtle : 'rgba(239, 68, 68, 0.12)',
        border: isDark ? Palette.rose.border : 'rgba(239, 68, 68, 0.35)',
        text: isDark ? Palette.rose.light : '#DC2626',
        dot: Palette.rose.main,
        actionText: 'Chờ sửa',
        actionBg: 'transparent',
        actionColor: Palette.rose.main,
        actionIcon: 'construct-outline',
      };
    default:
      return {
        label: status,
        bg: isDark ? Palette.surface.cardSecondary : '#F1F5F9',
        border: isDark ? Palette.border.subtle : '#E2E8F0',
        text: isDark ? Palette.text.muted : '#64748B',
        dot: isDark ? Palette.text.subtle : '#94A3B8',
        actionText: 'Cập nhật',
        actionBg: isDark ? Palette.surface.cardSecondary : '#F1F5F9',
        actionColor: isDark ? Palette.text.secondary : '#334155',
        actionIcon: 'create-outline',
      };
  }
};

const formatDateShort = (dateStr?: string) => {
  if (!dateStr) return '';
  try {
    const parts = dateStr.split('T')[0].split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}`;
    return dateStr;
  } catch {
    return dateStr;
  }
};

interface RoomCardProps {
  item: RoomItem;
  canAccessMinibar: boolean;
  canMarkCleaned: boolean;
  canReportMaintenance?: boolean;
  /** true khi phòng này đang xử lý 1 thao tác (hiện spinner, khóa nút) */
  actionLoading: boolean;
  onOpenDetail: (room: RoomItem) => void;
  onOpenMinibar: (room: RoomItem) => void;
  onOpenLostFound: (room: RoomItem) => void;
  onOpenBreakdown: (room: RoomItem) => void;
  onToggleCleaning: (room: RoomItem) => void;
  onCompleteMakeUp: (room: RoomItem) => void;
}

/**
 * Thẻ phòng (tách từ renderRoomCard). Bọc React.memo: chỉ render lại khi dữ liệu phòng
 * hoặc trạng thái loading của CHÍNH phòng đó đổi, không render lại cả lưới mỗi lần polling.
 */
function RoomCard({
  item,
  canAccessMinibar,
  canMarkCleaned,
  canReportMaintenance = true,
  actionLoading,
  onOpenDetail,
  onOpenMinibar,
  onOpenLostFound,
  onOpenBreakdown,
  onToggleCleaning,
  onCompleteMakeUp,
}: RoomCardProps) {
  const { isDark } = useAppTheme();
  const config = getStatusConfig(item.status, isDark);
  const isAvailable = item.status === 'available';
  const isCleaning = item.status === 'cleaning';
  const isOccupied = item.status === 'occupied';
  const isMaintenance = item.status === 'maintenance';

  const currentBk = item.current_booking;
  const recentBk = item.recent_booking;
  const hasCurrentGuest = Boolean(currentBk);
  const hasGuest = Boolean(currentBk || recentBk);
  const activeBk = isOccupied ? (currentBk || recentBk) : (recentBk || currentBk);
  const isVipGuest = Boolean(activeBk?.is_vip);
  const isDiamondVip = activeBk?.guest_tier_code === 'DIAMOND';
  const vipBadgeLabel = isDiamondVip ? 'VIP KC' : 'VIP VÀNG';
  const vipColors = isDiamondVip
    ? {
        bg: isDark ? 'rgba(56, 189, 248, 0.2)' : '#E0F2FE',
        border: isDark ? '#38BDF8' : '#0284C7',
        text: isDark ? '#7DD3FC' : '#0369A1',
        icon: 'diamond' as const,
      }
    : {
        bg: isDark ? 'rgba(245, 158, 11, 0.2)' : '#FEF3C7',
        border: '#F59E0B',
        text: isDark ? '#FBBF24' : '#B45309',
        icon: 'ribbon' as const,
      };
  const guestName = isOccupied
    ? (currentBk?.guest_name || recentBk?.guest_name)
    : isCleaning
    ? (recentBk?.guest_name || currentBk?.guest_name)
    : null;
  const bookingCode = isOccupied
    ? (currentBk?.booking_code || recentBk?.booking_code)
    : isCleaning
    ? (recentBk?.booking_code || currentBk?.booking_code)
    : null;
  const checkOutDate = currentBk?.check_out_date;
  const isInspectionRequested = hasGuest && item.latest_minibar_check?.status === 'requested';

  return (
    <TouchableOpacity
      style={[
        styles.card,
        !isDark && {
          backgroundColor: '#FFFFFF',
          borderColor: '#E2E8F0',
          shadowColor: '#64748B',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.08,
          shadowRadius: 6,
          elevation: 2,
        },
        isCleaning && (isDark ? styles.cardHighlightCleaning : {
          borderColor: '#F59E0B',
          backgroundColor: 'rgba(245, 158, 11, 0.05)',
        }),
        isInspectionRequested && (isDark ? styles.cardHighlightInspection : {
          borderColor: '#F59E0B',
          borderWidth: 2,
          backgroundColor: 'rgba(245, 158, 11, 0.08)',
        }),
      ]}
      onPress={() => onOpenDetail(item)}
      activeOpacity={0.85}
    >
      {/* Hàng 1: Số phòng to + Badge tầng (Trái) + Trạng thái phòng (Phải) */}
      <View style={styles.cardTopRow}>
        <View
          style={[
            styles.roomBadge,
            !isDark && {
              backgroundColor: '#F1F5F9',
              borderColor: '#CBD5E1',
            },
          ]}
        >
          <Text style={[styles.roomNumber, !isDark && { color: '#0F172A', fontWeight: '900' }]}>
            P.{item.room_number}
          </Text>
          <View
            style={[
              styles.floorPill,
              !isDark && {
                backgroundColor: 'rgba(245, 158, 11, 0.18)',
                borderColor: 'rgba(245, 158, 11, 0.45)',
              },
            ]}
          >
            <Text style={[styles.floorPillText, !isDark && { color: '#B45309', fontWeight: '900' }]}>
              {item.floor}F
            </Text>
          </View>
        </View>
        <View style={[styles.statusPill, { backgroundColor: config.bg, borderColor: config.border }]}>
          <View style={[styles.pulseDot, { backgroundColor: config.dot }]} />
          <Text style={[styles.statusPillText, { color: config.text }]} numberOfLines={1} ellipsizeMode="tail">
            {config.label}
          </Text>
        </View>
      </View>

      {/* Hàng 2: Hạng phòng (gọn gàng, thanh lịch) */}
      <Text style={[styles.roomType, !isDark && { color: '#64748B' }]} numberOfLines={1}>
        {item.category_name || 'Phòng tiêu chuẩn'}
      </Text>

      {/* Cảnh báo Lễ tân đợi kiểm tra Minibar (Check-out) - Chỉ Buồng phòng & Quản lý */}
      {canAccessMinibar && isInspectionRequested && (
        <TouchableOpacity
          style={styles.inspectionAlertBanner}
          onPress={() => onOpenMinibar(item)}
          activeOpacity={0.8}
        >
          <View style={styles.inspectionAlertHeader}>
            <View style={styles.inspectionPulseBadge}>
              <Ionicons name="notifications" size={10} color="#FFF" style={{ marginRight: 3 }} />
              <Text style={styles.inspectionPulseText}>CHECK-OUT</Text>
            </View>
            <Text style={styles.inspectionActionText}>
              {formatElapsedShort(item.latest_minibar_check?.created_at) || 'Kiểm ngay'}
            </Text>
          </View>
          <Text style={styles.inspectionSubText} numberOfLines={1}>Lễ tân đang đợi quyết toán</Text>
        </TouchableOpacity>
      )}

      {/* Hàng 3: Khối thông tin khách hàng / Sự cố theo chuẩn PMS Web */}
      {isOccupied ? (
        <View style={[styles.guestInfoCardOccupied, !isDark && { backgroundColor: 'rgba(59, 130, 246, 0.08)', borderColor: 'rgba(59, 130, 246, 0.22)' }]}>
          <View style={[styles.guestNameRow, { gap: 4 }]}>
            <Ionicons name="person" size={11} color={!isDark ? '#2563EB' : '#60A5FA'} />
            <Text style={[styles.guestNameText, !isDark && { color: '#1D4ED8' }]} numberOfLines={1}>
              {guestName || 'Khách lưu trú'}
            </Text>
            {isVipGuest && (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: vipColors.bg,
                  borderColor: vipColors.border,
                  borderWidth: 1,
                  borderRadius: 5,
                  paddingHorizontal: 4,
                  paddingVertical: 1,
                  gap: 2,
                }}
              >
                <Ionicons name={vipColors.icon} size={8.5} color={vipColors.text} />
                <Text style={{ fontSize: 8.5, fontWeight: '900', color: vipColors.text }}>
                  {vipBadgeLabel}
                </Text>
              </View>
            )}
          </View>
          <View style={styles.guestMetaRow}>
            {bookingCode ? (
              <Text style={[styles.bookingCodeBadge, !isDark && { color: '#2563EB' }]}>#{bookingCode}</Text>
            ) : null}
            {(() => {
              const urgency = getCheckoutUrgency(checkOutDate);
              if (!checkOutDate) return null;
              if (urgency === 'today' || urgency === 'overdue') {
                const isLate = urgency === 'overdue';
                return (
                  <View
                    style={{
                      paddingHorizontal: 5,
                      paddingVertical: 1.5,
                      borderRadius: 5,
                      backgroundColor: isLate
                        ? 'rgba(239, 68, 68, 0.18)'
                        : 'rgba(245, 158, 11, 0.2)',
                      borderWidth: 1,
                      borderColor: isLate ? '#EF4444' : '#F59E0B',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 9,
                        fontWeight: '900',
                        color: isLate
                          ? isDark
                            ? '#FCA5A5'
                            : '#B91C1C'
                          : isDark
                            ? '#FBBF24'
                            : '#B45309',
                      }}
                    >
                      {isLate ? 'Quá hạn trả' : 'Trả hôm nay'}
                    </Text>
                  </View>
                );
              }
              return (
                <Text style={[styles.checkoutDateText, !isDark && { color: '#64748B' }]}>
                  Trả: {formatDateShort(checkOutDate)}
                </Text>
              );
            })()}
          </View>
          {item.latest_minibar_check?.status === 'completed' && (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                marginTop: 4,
              }}
            >
              <Ionicons name="checkmark-done-circle" size={11} color={isDark ? '#34D399' : '#059669'} />
              <Text style={{ fontSize: 9.5, fontWeight: '700', color: isDark ? '#34D399' : '#047857' }} numberOfLines={1}>
                Đã kiểm Minibar{item.latest_minibar_check?.has_damage ? ' • Có hư hỏng' : ''}
              </Text>
            </View>
          )}
          {item.is_cleaning_requested && (
            <View
              style={{
                backgroundColor: isDark ? 'rgba(56, 189, 248, 0.15)' : '#E0F2FE',
                borderColor: isDark ? 'rgba(56, 189, 248, 0.5)' : '#7DD3FC',
                borderWidth: 1,
                borderRadius: 8,
                paddingHorizontal: 8,
                paddingVertical: 4,
                marginTop: 5,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <Ionicons name="sparkles" size={12} color={isDark ? '#38BDF8' : '#0284C7'} style={{ marginRight: 4 }} />
              <Text
                style={{ fontSize: 10, color: isDark ? '#38BDF8' : '#0369A1', fontWeight: '700', flex: 1 }}
                numberOfLines={1}
              >
                {item.cleaning_requested_at
                  ? `Dọn gấp (${formatElapsedShort(item.cleaning_requested_at)})`
                  : `Yêu cầu dọn: ${item.cleaning_request_note || 'Dọn phòng lưu trú'}`}
              </Text>
            </View>
          )}
        </View>
      ) : isCleaning ? (
        <View
          style={[
            styles.cleaningInfoCard,
            !guestName && { justifyContent: 'center', paddingVertical: 7 },
            !isDark && { backgroundColor: 'rgba(245, 158, 11, 0.08)', borderColor: 'rgba(245, 158, 11, 0.25)' },
          ]}
        >
          <View style={[styles.guestNameRow, !guestName && { justifyContent: 'center', marginBottom: 0 }]}>
            <Ionicons name="sparkles" size={11} color={!isDark ? '#D97706' : '#FBBF24'} style={{ marginRight: 5 }} />
            <Text
              style={[
                styles.cleaningGuestText,
                !isDark && { color: '#B45309' },
                !guestName && { flex: 0, textAlign: 'center' },
              ]}
              numberOfLines={1}
            >
              {guestName ? `Khách: ${guestName}` : 'Vệ sinh sau sửa chữa / Phòng trống'}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 }}>
            {bookingCode ? (
              <Text style={[styles.bookingCodeCleaning, !isDark && { color: '#D97706' }]}>#{bookingCode}</Text>
            ) : <View />}
            {isVipGuest && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                <Ionicons name={vipColors.icon} size={9} color={vipColors.text} />
                <Text style={{ fontSize: 9, fontWeight: '900', color: vipColors.text }}>
                  {vipBadgeLabel}
                </Text>
              </View>
            )}
          </View>
        </View>
      ) : isMaintenance ? (
        <View
          style={[
            styles.maintenanceInfoCard,
            { flexDirection: 'column', alignItems: 'flex-start' },
            !isDark && { backgroundColor: 'rgba(239, 68, 68, 0.08)', borderColor: 'rgba(239, 68, 68, 0.22)' },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%', gap: 4 }}>
            <Ionicons name="construct" size={11} color="#EF4444" />
            <Text style={[styles.maintenanceEquipText, { flex: 1 }, !isDark && { color: '#B91C1C' }]} numberOfLines={1}>
              {item.active_maintenance?.equipment_name || 'Đang bảo trì'}
            </Text>
            {(item.active_maintenance?.priority === 'urgent' || item.active_maintenance?.priority === 'high') && (
              <View
                style={{
                  backgroundColor: item.active_maintenance.priority === 'urgent' ? '#EF4444' : '#F59E0B',
                  paddingHorizontal: 4,
                  paddingVertical: 1,
                  borderRadius: 4,
                }}
              >
                <Text style={{ fontSize: 8, fontWeight: '900', color: '#FFFFFF' }}>
                  {item.active_maintenance.priority === 'urgent' ? 'KHẨN' : 'CAO'}
                </Text>
              </View>
            )}
          </View>
          {item.active_maintenance?.description ? (
            <Text
              style={{
                fontSize: 10,
                color: isDark ? '#FCA5A5' : '#DC2626',
                marginTop: 2,
                fontStyle: 'italic',
              }}
              numberOfLines={1}
            >
              Lỗi: {item.active_maintenance.description}
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={[styles.availableInfoCard, !isDark && { backgroundColor: 'rgba(16, 185, 129, 0.08)', borderColor: 'rgba(16, 185, 129, 0.22)' }]}>
          <Ionicons name="checkmark-circle" size={11} color={!isDark ? '#059669' : '#34D399'} style={{ marginRight: 5 }} />
          <Text style={[styles.availableInfoText, !isDark && { color: '#047857' }]} numberOfLines={1}>
            Sẵn sàng đón khách
          </Text>
        </View>
      )}

      {/* Hàng 4: Dải thao tác tinh gọn 1 chạm (Thao tác phụ mở qua RoomDetailModal khi chạm thẻ) */}
      {isMaintenance ? (
        <View style={styles.cardToolBarSingle}>
          <View style={[styles.cardToolBtnSingle, { borderColor: 'rgba(239, 68, 68, 0.25)', backgroundColor: 'rgba(239, 68, 68, 0.08)' }]}>
            <Ionicons name="time" size={13} color="#EF4444" />
            <Text style={[styles.cardToolBtnTextSingle, { color: '#EF4444' }]}>Kỹ thuật đang xử lý</Text>
          </View>
        </View>
      ) : isCleaning && canMarkCleaned ? (
        <View style={styles.actionGroupCleaning}>
          <TouchableOpacity
            style={[
              styles.actionFullBtn,
              { backgroundColor: hasCurrentGuest ? '#0284C7' : '#10B981', minHeight: 36 },
              actionLoading && { opacity: 0.65 },
            ]}
            onPress={() => onToggleCleaning(item)}
            disabled={actionLoading}
            activeOpacity={0.8}
          >
            {actionLoading ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={[styles.actionFullBtnText, { color: '#FFFFFF' }]} numberOfLines={1}>
                {hasCurrentGuest ? 'Dọn xong (Khách ở tiếp)' : 'Đã dọn xong'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      ) : canMarkCleaned && item.is_cleaning_requested ? (
        <TouchableOpacity
          style={[
            styles.actionFullBtn,
            { backgroundColor: '#0284C7', minHeight: 36 },
            actionLoading && { opacity: 0.65 },
          ]}
          onPress={() => onCompleteMakeUp(item)}
          disabled={actionLoading}
          activeOpacity={0.8}
        >
          {actionLoading ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <Ionicons name="sparkles" size={13} color="#FFFFFF" style={{ marginRight: 4 }} />
              <Text style={[styles.actionFullBtnText, { color: '#FFFFFF', fontWeight: 'bold' }]} numberOfLines={1}>
                Đã dọn xong phòng
              </Text>
            </>
          )}
        </TouchableOpacity>
      ) : (
        <View style={styles.cardToolBarSingle}>
          <View
            style={[
              styles.cardToolBtnSingle,
              !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
            ]}
          >
            <Ionicons
              name={isAvailable && canReportMaintenance ? 'construct-outline' : 'eye-outline'}
              size={13}
              color={isDark ? '#94A3B8' : '#64748B'}
            />
            <Text style={[styles.cardToolBtnTextSingle, { color: isDark ? '#94A3B8' : '#64748B' }]} numberOfLines={1}>
              {!canReportMaintenance
                ? 'Chạm xem chi tiết'
                : isAvailable
                  ? 'Chạm để báo hỏng'
                  : 'Chạm để thao tác'}
            </Text>
          </View>
        </View>
      )}
    </TouchableOpacity>
  );
}

export default React.memo(RoomCard);
