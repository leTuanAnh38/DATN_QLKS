import React, { useState, useMemo } from 'react';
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
import { MAINTENANCE_ISSUE_TYPES, calculateTicketSLA } from '../../constants/maintenance';
import { Palette } from '../../constants/theme';
import { useAppTheme, resolveMobileMediaUrl } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { MaintenanceTicket, formatTicketDateTime } from './MaintenanceTicketCard';

export interface MaintenanceDetailModalProps {
  visible: boolean;
  ticket: MaintenanceTicket | null;
  canCompleteMaintenance: boolean;
  canCancelMaintenance?: boolean;
  canAssign?: boolean;
  isTechnicianOrManager?: boolean;
  currentUserId?: number;
  isLoading: boolean;
  onClose: () => void;
  onOpenComplete: (item: MaintenanceTicket) => void;
  onClaimTicket?: (item: MaintenanceTicket) => void;
  onOpenAssign?: (item: MaintenanceTicket) => void;
  onOpenCancel?: (item: MaintenanceTicket) => void;
}

export const MaintenanceDetailModal: React.FC<MaintenanceDetailModalProps> = ({
  visible,
  ticket,
  canCompleteMaintenance,
  canCancelMaintenance,
  canAssign = false,
  isTechnicianOrManager = true,
  currentUserId,
  isLoading,
  onClose,
  onOpenComplete,
  onClaimTicket,
  onOpenAssign,
  onOpenCancel,
}) => {
  const insets = useSafeAreaInsets();
  const { isDark, hotelStars } = useAppTheme();
  const { apiUrl } = useAuth();
  const [previewImage, setPreviewImage] = useState<{ uri: string; title: string } | null>(null);

  const isFixing = ticket?.status === 'fixing';
  const slaStatus = useMemo(
    () =>
      ticket
        ? calculateTicketSLA(ticket.start_date, ticket.priority, ticket.room_status, Boolean(isFixing))
        : null,
    [ticket, isFixing]
  );

  if (!ticket) return null;

  const isCancelled = ticket.status === 'cancelled';
  const isUrgent = ticket.priority === 'urgent';
  const isHigh = ticket.priority === 'high';
  const isMyTicket = Boolean(currentUserId && ticket.technician === currentUserId);
  const allowCancel = canCancelMaintenance ?? isTechnicianOrManager;

  const resolvedImageBefore = resolveMobileMediaUrl(ticket.image_before, apiUrl);
  const resolvedImageAfter = resolveMobileMediaUrl(ticket.image_after, apiUrl);

  const issueMeta = MAINTENANCE_ISSUE_TYPES.find((it) => it.key === ticket.issue_type) || {
    icon: 'construct',
    color: isFixing ? Palette.rose.main : Palette.emerald.main,
    label: 'Sự cố thiết bị',
  };

  const isOccupied = ticket.room_status === 'occupied';
  const isCleaning = ticket.room_status === 'cleaning';
  const floor =
    ticket.room_floor ||
    (ticket.room_number && ticket.room_number.length >= 3 ? ticket.room_number.slice(0, -2) : undefined);

  const costNum = Number(ticket.cost || 0);
  const hasCost = !Number.isNaN(costNum) && costNum > 0;
  const hasPartsOrCost = Boolean(ticket.parts_replaced || hasCost || ticket.is_guest_fault);

  const statusBadgeBg = isCancelled
    ? (isDark ? '#1E293B' : '#F1F5F9')
    : isFixing
      ? (isDark ? Palette.rose.subtle : 'rgba(239, 68, 68, 0.1)')
      : (isDark ? Palette.emerald.subtle : 'rgba(16, 185, 129, 0.1)');
  const statusBadgeBorder = isCancelled
    ? (isDark ? '#334155' : '#CBD5E1')
    : isFixing
      ? (isDark ? Palette.rose.border : 'rgba(239, 68, 68, 0.3)')
      : (isDark ? Palette.emerald.border : 'rgba(16, 185, 129, 0.3)');
  const statusBadgeColor = isCancelled
    ? (isDark ? '#94A3B8' : '#64748B')
    : isFixing
      ? (isDark ? Palette.rose.light : '#DC2626')
      : (isDark ? Palette.emerald.light : '#059669');
  const statusLabel = isCancelled ? 'Đã hủy' : isFixing ? 'Cần sửa chữa' : 'Đã xong';

  const handleClose = () => {
    if (previewImage) {
      setPreviewImage(null);
      return;
    }
    if (!isLoading) onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={handleClose} />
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
                  Phiếu #{ticket.ticket_code}
                </Text>
                <View style={[styles.statusBadge, { backgroundColor: statusBadgeBg, borderColor: statusBadgeBorder }]}>
                  <Text style={[styles.statusBadgeText, { color: statusBadgeColor }]}>{statusLabel}</Text>
                </View>
                {isUrgent ? (
                  <View style={styles.urgentBadge}>
                    <Ionicons name="flash" size={10} color="#FFFFFF" style={{ marginRight: 2 }} />
                    <Text style={styles.urgentText}>KHẨN CẤP</Text>
                  </View>
                ) : isHigh ? (
                  <View style={styles.highBadge}>
                    <Text style={styles.highText}>Ưu tiên cao</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.subtitle, !isDark && { color: '#64748B' }]} numberOfLines={1}>
                Phòng {ticket.room_number}{floor ? ` • Tầng ${floor}` : ''}
                {ticket.booking_code ? ` • #${ticket.booking_code}` : ''}
                {` • ${issueMeta.label}`}
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.closeBtn, !isDark && { backgroundColor: '#F1F5F9' }]}
              onPress={handleClose}
              disabled={isLoading}
              activeOpacity={0.75}
            >
              <Ionicons name="close" size={20} color={isDark ? '#94A3B8' : '#475569'} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 16 }}>
            {/* 1. Thiết bị, Thời gian & SLA */}
            <View style={[styles.sectionBox, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
              <View style={styles.equipmentHeaderRow}>
                <View style={[styles.equipmentIconBox, { backgroundColor: `${issueMeta.color}20` }]}>
                  <Ionicons name={issueMeta.icon as any} size={22} color={issueMeta.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.equipmentTitle, !isDark && { color: '#0F172A' }]}>
                    {ticket.equipment_name || 'Thiết bị buồng phòng'}
                  </Text>
                  <Text style={[styles.metaMuted, !isDark && { color: '#64748B' }]}>
                    Phân loại: {issueMeta.label}
                  </Text>
                </View>
              </View>

              <View style={[styles.divider, !isDark && { backgroundColor: '#E2E8F0' }]} />

              <View style={styles.timeGrid}>
                <View style={styles.timeCell}>
                  <Text style={[styles.fieldLabel, !isDark && { color: '#64748B' }]}>Thời điểm báo hỏng</Text>
                  <Text style={[styles.fieldValue, !isDark && { color: '#334155' }]}>
                    {formatTicketDateTime(ticket.start_date) || 'Chưa rõ'}
                  </Text>
                </View>
                <View style={styles.timeCell}>
                  <Text style={[styles.fieldLabel, !isDark && { color: '#64748B' }]}>Trạng thái phòng</Text>
                  <Text style={[styles.fieldValue, !isDark && { color: '#334155' }]}>
                    {isOccupied
                      ? `Có khách${ticket.guest_name ? ` (${ticket.guest_name})` : ''}`
                      : isCleaning
                        ? 'Đang dọn buồng'
                        : 'Phòng trống / Bảo trì'}
                  </Text>
                </View>
              </View>

              {isFixing && slaStatus ? (
                <View
                  style={[
                    styles.slaBanner,
                    { backgroundColor: slaStatus.statusBadge.bg, borderColor: slaStatus.statusBadge.border },
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                    <Ionicons
                      name={slaStatus.isOverdue ? 'alert-circle' : 'time-outline'}
                      size={14}
                      color={slaStatus.statusBadge.color}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={[styles.slaText, { color: slaStatus.statusBadge.color }]}>
                      {slaStatus.statusBadge.label}
                    </Text>
                  </View>
                  <Text style={[styles.slaSubText, { color: slaStatus.statusBadge.color }]}>
                    {slaStatus.isOverdue
                      ? `Vượt chuẩn ${slaStatus.slaLimitMinutes}p`
                      : `Chuẩn SLA: ${slaStatus.slaLimitMinutes}p`}
                  </Text>
                </View>
              ) : null}

              {isOccupied && !isCancelled ? (
                <View
                  style={[
                    styles.sopBanner,
                    !isDark && { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
                  ]}
                >
                  <Ionicons name="warning" size={14} color={isDark ? '#F59E0B' : '#B45309'} style={{ marginRight: 7 }} />
                  <Text style={[styles.sopBannerText, !isDark && { color: '#92400E' }]}>
                    SOP {hotelStars}★ • Phòng đang có khách{ticket.guest_name ? ` (${ticket.guest_name})` : ''} — Gõ cửa 3 lần và xin phép trước khi vào xử lý.
                  </Text>
                </View>
              ) : null}
            </View>

            {/* 2. Mô tả sự cố, Linh kiện & Chi phí */}
            <View style={[styles.sectionBox, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
              <Text style={[styles.sectionHeading, !isDark && { color: '#475569' }]}>
                {hasPartsOrCost ? 'HIỆN TƯỢNG, VẬT TƯ & CHI PHÍ' : 'HIỆN TƯỢNG BÁO HỎNG'}
              </Text>

              {ticket.description ? (
                <View style={[styles.descBox, !isDark && { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }]}>
                  {hasPartsOrCost ? (
                    <Text style={[styles.descLabel, !isDark && { color: '#B45309' }]}>Hiện tượng báo hỏng:</Text>
                  ) : null}
                  <Text style={[styles.descText, !isDark && { color: '#334155' }]}>{ticket.description}</Text>
                </View>
              ) : (
                <Text style={[styles.metaMuted, !isDark && { color: '#64748B' }]}>Không có mô tả chi tiết.</Text>
              )}

              {ticket.parts_replaced ? (
                <View style={[styles.partsBox, !isDark && { backgroundColor: '#F0F9FF', borderColor: '#BAE6FD' }]}>
                  <Ionicons name="build-outline" size={14} color="#0284C7" style={{ marginRight: 7, marginTop: 1 }} />
                  <Text style={[styles.partsText, !isDark && { color: '#0369A1' }]}>
                    Linh kiện thay thế: {ticket.parts_replaced}
                  </Text>
                </View>
              ) : null}

              {hasCost || ticket.is_guest_fault ? (
                <View
                  style={[
                    styles.costBox,
                    ticket.is_guest_fault
                      ? (!isDark && { backgroundColor: '#FEE2E2', borderColor: '#FECACA' })
                      : (!isDark && { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }),
                  ]}
                >
                  <Ionicons
                    name={ticket.is_guest_fault ? 'receipt' : 'cash-outline'}
                    size={14}
                    color={ticket.is_guest_fault ? '#EF4444' : '#059669'}
                    style={{ marginRight: 7 }}
                  />
                  <Text
                    style={[
                      styles.costText,
                      {
                        color: ticket.is_guest_fault
                          ? (isDark ? '#FCA5A5' : '#DC2626')
                          : (isDark ? '#34D399' : '#047857'),
                      },
                    ]}
                  >
                    {ticket.is_guest_fault
                      ? `Khách làm hư hỏng • ${hasCost ? `Bồi thường: ${costNum.toLocaleString('vi-VN')} đ` : 'Đã lập biên bản'}`
                      : `Chi phí vật tư / sửa chữa: ${costNum.toLocaleString('vi-VN')} đ`}
                  </Text>
                </View>
              ) : null}

              {isCancelled && ticket.note ? (
                <View style={[styles.cancelNoteBox, !isDark && { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }]}>
                  <Ionicons name="information-circle-outline" size={15} color="#64748B" style={{ marginRight: 7, marginTop: 1 }} />
                  <Text style={[styles.cancelNoteText, !isDark && { color: '#475569' }]}>{ticket.note}</Text>
                </View>
              ) : null}
            </View>

            {/* 3. Bằng chứng hình ảnh hiện trường (Trước / Sau) */}
            {(resolvedImageBefore || resolvedImageAfter) ? (
              <View style={[styles.sectionBox, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
                <Text style={[styles.sectionHeading, !isDark && { color: '#475569' }]}>
                  BẰNG CHỨNG HÌNH ẢNH HIỆN TRƯỜNG
                </Text>
                <View style={styles.evidenceRow}>
                  {resolvedImageBefore ? (
                    <TouchableOpacity
                      style={[styles.evidenceThumbWrapper, !isDark && { borderColor: '#E2E8F0' }]}
                      onPress={() =>
                        setPreviewImage({
                          uri: resolvedImageBefore,
                          title: 'Ảnh hiện trường hư hại (Trước sửa)',
                        })
                      }
                      activeOpacity={0.85}
                    >
                      <Image source={{ uri: resolvedImageBefore }} style={styles.evidenceThumb} />
                      <View style={[styles.evidenceBadge, { backgroundColor: '#EF4444' }]}>
                        <Text style={styles.evidenceBadgeText}>Trước sửa</Text>
                      </View>
                    </TouchableOpacity>
                  ) : null}
                  {resolvedImageAfter ? (
                    <TouchableOpacity
                      style={[styles.evidenceThumbWrapper, !isDark && { borderColor: '#E2E8F0' }]}
                      onPress={() =>
                        setPreviewImage({
                          uri: resolvedImageAfter,
                          title: 'Ảnh sau khi sửa chữa (Nghiệm thu)',
                        })
                      }
                      activeOpacity={0.85}
                    >
                      <Image source={{ uri: resolvedImageAfter }} style={styles.evidenceThumb} />
                      <View style={[styles.evidenceBadge, { backgroundColor: '#10B981' }]}>
                        <Text style={styles.evidenceBadgeText}>Đã sửa xong</Text>
                      </View>
                    </TouchableOpacity>
                  ) : null}
                </View>
                <Text style={[styles.photoHint, !isDark && { color: '#64748B' }]}>
                  Chạm vào ảnh để phóng to toàn màn hình
                </Text>
              </View>
            ) : null}

            {/* 4. Kỹ thuật viên phụ trách */}
            <View style={[styles.sectionBox, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionHeading, !isDark && { color: '#475569' }]}>
                  KỸ THUẬT VIÊN PHỤ TRÁCH
                </Text>
                {isFixing && canAssign && onOpenAssign ? (
                  <TouchableOpacity
                    style={[
                      styles.smallActionBtn,
                      {
                        backgroundColor: isDark ? 'rgba(56, 189, 248, 0.16)' : '#FFFFFF',
                        borderColor: isDark ? 'rgba(56, 189, 248, 0.4)' : '#93C5FD',
                      },
                    ]}
                    onPress={() => onOpenAssign(ticket)}
                    disabled={isLoading}
                    activeOpacity={0.75}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '800', color: isDark ? '#38BDF8' : '#0284C7' }}>
                      {ticket.technician_name ? 'Đổi KTV' : 'Phân công'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              <View style={styles.infoLine}>
                <Ionicons
                  name="hammer-outline"
                  size={15}
                  color={ticket.technician_name ? (isMyTicket ? '#10B981' : '#F59E0B') : '#EF4444'}
                  style={{ marginRight: 8 }}
                />
                <Text
                  style={[
                    styles.detailText,
                    !isDark && { color: '#334155' },
                    isMyTicket && { color: '#10B981', fontWeight: '800' },
                    !ticket.technician_name && { color: '#EF4444', fontStyle: 'italic' },
                  ]}
                >
                  {ticket.technician_name
                    ? `${ticket.technician_name}${isMyTicket ? ' (Bạn)' : ''}`
                    : 'Chưa có kỹ thuật viên nhận xử lý'}
                </Text>
              </View>
            </View>
          </ScrollView>

          {/* Footer hành động cố định (chỉ hiển thị cho phiếu đang sửa) */}
          {isFixing && (canCompleteMaintenance || allowCancel || (!ticket.technician_name && isTechnicianOrManager)) ? (
            <View
              style={[
                styles.footer,
                !isDark && { borderTopColor: '#F1F5F9', backgroundColor: '#FFFFFF' },
                { paddingBottom: Math.max(14, insets.bottom + 8) },
              ]}
            >
              {!ticket.technician_name && isTechnicianOrManager && onClaimTicket ? (
                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: '#F59E0B' }, isLoading && { opacity: 0.65 }]}
                  onPress={() => onClaimTicket(ticket)}
                  disabled={isLoading}
                  activeOpacity={0.8}
                >
                  {isLoading ? (
                    <ActivityIndicator size="small" color="#0A0F1D" />
                  ) : (
                    <>
                      <Ionicons name="hand-right" size={15} color="#0A0F1D" style={{ marginRight: 5 }} />
                      <Text style={styles.primaryBtnText}>Nhận việc</Text>
                    </>
                  )}
                </TouchableOpacity>
              ) : null}

              {canCompleteMaintenance ? (
                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: '#10B981' }, isLoading && { opacity: 0.65 }]}
                  onPress={() => onOpenComplete(ticket)}
                  disabled={isLoading}
                  activeOpacity={0.8}
                >
                  {isLoading ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="checkmark-done" size={16} color="#FFFFFF" style={{ marginRight: 5 }} />
                      <Text style={styles.completeBtnText}>Nghiệm thu</Text>
                    </>
                  )}
                </TouchableOpacity>
              ) : null}

              {allowCancel && onOpenCancel ? (
                <TouchableOpacity
                  style={[styles.cancelBtn, !isDark && { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
                  onPress={() => onOpenCancel(ticket)}
                  disabled={isLoading}
                  activeOpacity={0.75}
                >
                  <Ionicons name="close-circle-outline" size={15} color="#EF4444" style={{ marginRight: 4 }} />
                  <Text style={styles.cancelBtnText}>Báo sai</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : (
            <View style={{ height: Math.max(12, insets.bottom) }} />
          )}
        </View>

        {/* Lightbox phóng to ảnh ngay trong cùng Modal (tránh lỗi 2 Modal chồng nhau trên iOS) */}
        {previewImage ? (
          <View style={[styles.lightboxOverlay, { paddingTop: Math.max(16, insets.top) }]}>
            <View style={styles.lightboxHeader}>
              <Text style={styles.lightboxTitle} numberOfLines={1}>
                {previewImage.title} • P.{ticket.room_number}
              </Text>
              <TouchableOpacity
                style={styles.lightboxCloseBtn}
                onPress={() => setPreviewImage(null)}
                activeOpacity={0.75}
              >
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
            <View style={styles.lightboxBody}>
              <Image source={{ uri: previewImage.uri }} style={styles.lightboxImage} resizeMode="contain" />
            </View>
          </View>
        ) : null}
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
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  urgentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DC2626',
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  urgentText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  highBadge: {
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    borderColor: '#F59E0B',
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  highText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#F59E0B',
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
  equipmentHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  equipmentIconBox: {
    width: 46,
    height: 46,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  equipmentTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#F8FAFC',
    lineHeight: 20,
  },
  metaMuted: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 2,
    fontWeight: '600',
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
  slaBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
  },
  slaText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  slaSubText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  sopBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  sopBannerText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FCD34D',
    lineHeight: 16,
  },
  descBox: {
    backgroundColor: 'rgba(245, 158, 11, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.25)',
    borderRadius: 10,
    padding: 9,
  },
  descLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#FBBF24',
    marginBottom: 2,
  },
  descText: {
    fontSize: 12.5,
    color: '#E2E8F0',
    lineHeight: 18,
  },
  partsBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  partsText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#BAE6FD',
    lineHeight: 17,
  },
  costBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.25)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  costText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
  },
  cancelNoteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(100, 116, 139, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(100, 116, 139, 0.3)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  cancelNoteText: {
    flex: 1,
    fontSize: 12,
    color: '#CBD5E1',
    lineHeight: 17,
  },
  evidenceRow: {
    flexDirection: 'row',
    gap: 10,
  },
  evidenceThumbWrapper: {
    flex: 1,
    height: 110,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#334155',
    position: 'relative',
    backgroundColor: '#1E293B',
  },
  evidenceThumb: {
    width: '100%',
    height: '100%',
  },
  evidenceBadge: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  evidenceBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  photoHint: {
    fontSize: 11,
    color: '#94A3B8',
    fontStyle: 'italic',
  },
  infoLine: {
    flexDirection: 'row',
    alignItems: 'center',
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
    paddingHorizontal: 10,
  },
  primaryBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#0A0F1D',
    letterSpacing: 0.2,
  },
  completeBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 13,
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
  lightboxOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.94)',
    zIndex: 99,
  },
  lightboxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  lightboxTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    flex: 1,
    marginRight: 12,
  },
  lightboxCloseBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  lightboxBody: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  lightboxImage: {
    width: '100%',
    height: '100%',
  },
});
