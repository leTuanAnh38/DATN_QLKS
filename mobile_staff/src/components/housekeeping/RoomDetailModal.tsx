import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { styles } from './styles';
import { getStatusConfig } from './RoomCard';
import type { RoomItem } from './types';
import { useAppTheme } from '../../contexts/ThemeContext';
import { safeOpenUrl } from '../../utils/linking';

const formatDateVN = (dateStr?: string) => {
  if (!dateStr) return '';
  try {
    const clean = String(dateStr).trim().split('T')[0].split(' ')[0];
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(clean)) return clean;
    const parts = clean.split('-');
    if (parts.length === 3 && parts[0].length === 4) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return dateStr;
  } catch {
    return dateStr;
  }
};

interface SecondaryToolItem {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  iconBgLight: string;
  iconBgDark: string;
  onPress: () => void;
}

interface RoomDetailModalProps {
  visible: boolean;
  room: RoomItem | null;
  onClose: () => void;
  canMarkCleaned: boolean;
  canAccessMinibar: boolean;
  canReportLostItem: boolean;
  canReportMaintenance: boolean;
  canChangeRoom?: boolean;
  canOpenCrm?: boolean;
  canNavigateServices?: boolean;
  canNavigateTransport?: boolean;
  isTechnician: boolean;
  isHousekeeper?: boolean;
  isReceptionist?: boolean;
  isCashier?: boolean;
  isManagerOrAdmin: boolean;
  onToggleCleaning: (room: RoomItem) => void;
  onCompleteMakeUp?: (room: RoomItem) => void;
  onOpenMinibar: (room: RoomItem) => void;
  onOpenLostFound: (room: RoomItem) => void;
  onOpenBreakdown: (room: RoomItem) => void;
  onOpenChangeRoom?: (room: RoomItem, booking: any, initialData?: { reason?: string; issueType?: string; equipment?: string }) => void;
  onOpenCrm: (guestId: number) => void;
  onOpenTranslator?: (room: RoomItem, booking: any) => void;
  onNavigateServices: (room: RoomItem) => void;
  onNavigateTransport: (room: RoomItem) => void;
  onNavigateMaintenance: (room: RoomItem) => void;
}

export const RoomDetailModal: React.FC<RoomDetailModalProps> = React.memo(({
  visible,
  room,
  onClose,
  canMarkCleaned,
  canAccessMinibar,
  canReportLostItem,
  canReportMaintenance,
  canChangeRoom = true,
  canOpenCrm = true,
  canNavigateServices = true,
  canNavigateTransport = true,
  isTechnician,
  isHousekeeper = false,
  isReceptionist = false,
  isCashier = false,
  isManagerOrAdmin,
  onToggleCleaning,
  onCompleteMakeUp,
  onOpenMinibar,
  onOpenLostFound,
  onOpenBreakdown,
  onOpenChangeRoom,
  onOpenCrm,
  onOpenTranslator,
  onNavigateServices,
  onNavigateTransport,
  onNavigateMaintenance,
}) => {
  const { isDark } = useAppTheme();

  if (!room) return null;

  const config = getStatusConfig(room.status, isDark);
  // Phòng trống đã dọn sạch không hiển thị lại khách đã check-out trước đó
  const bk = room.status === 'available' ? null : (room.current_booking || room.recent_booking);
  const hasCurrentGuest = Boolean(room.current_booking);
  const hasGuest = Boolean(bk);
  const isMaintenanceRoom = room.status === 'maintenance';
  const bkStatusRaw = String(bk?.status || '').toLowerCase();
  const bkStatusDisplay = String(bk?.status_display || '');
  const isCompletedBooking = Boolean(
    bk &&
      (!hasCurrentGuest ||
        bkStatusRaw === 'completed' ||
        bkStatusRaw === 'checked_out' ||
        /hoàn tất|đã trả/i.test(bkStatusDisplay))
  );
  const isActiveInHouseGuest = Boolean(
    room.status === 'occupied' && hasCurrentGuest && !isCompletedBooking
  );
  const isInspectReq = hasGuest && room.latest_minibar_check?.status === 'requested';

  const runAfterClose = (action: () => void) => {
    onClose();
    setTimeout(action, 150);
  };

  const guestId = bk
    ? bk.guest_id ||
      (typeof (bk as any).guest === 'object' ? (bk as any).guest?.id : (bk as any).guest)
    : null;
  const showCrmBtn = Boolean(canOpenCrm && guestId);
  // Chỉ hiển thị nút Dịch 1 chạm khi phòng đang có khách thực tế (ẩn khi khách đã trả phòng / Đã hoàn tất)
  const showTranslatorBtn = Boolean(onOpenTranslator && isActiveInHouseGuest);

  const renderMaintenanceTicketSection = () => {
    if (!room.active_maintenance) return null;
    return (
      <View
        style={[
          styles.detailSectionBox,
          { borderColor: 'rgba(239, 68, 68, 0.3)' },
          !isDark && { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
        ]}
      >
        <View style={styles.detailSectionHeader}>
          <Ionicons name="construct-outline" size={18} color="#EF4444" />
          <Text style={[styles.detailSectionTitle, { color: isDark ? '#FCA5A5' : '#DC2626' }]}>
            Phiếu bảo trì đang xử lý
          </Text>
        </View>
        <View style={{ gap: 6 }}>
          <View style={styles.detailRow}>
            <Text style={[styles.detailLabel, !isDark && { color: '#64748B' }]}>Mã sự cố:</Text>
            <Text style={[styles.detailValueCode, { color: isDark ? '#FCA5A5' : '#DC2626' }]}>
              #{room.active_maintenance.ticket_code}
            </Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={[styles.detailLabel, !isDark && { color: '#64748B' }]}>Thiết bị:</Text>
            <Text style={[styles.detailValueBold, !isDark && { color: '#0F172A' }]}>
              {room.active_maintenance.equipment_name}
            </Text>
          </View>
          {room.active_maintenance.description ? (
            <View style={{ marginTop: 2 }}>
              <Text style={[styles.detailLabel, !isDark && { color: '#64748B' }]}>Mô tả lỗi:</Text>
              <Text style={[styles.detailDescText, !isDark && { color: '#334155' }]}>
                {room.active_maintenance.description}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    );
  };

  const renderMaintenanceIsolatedSection = () => (
    <View
      style={[
        styles.maintenanceIsolatedBox,
        !isDark && { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
        <Ionicons name="construct" size={17} color="#D97706" style={{ marginRight: 6 }} />
        <Text style={[styles.maintenanceIsolatedTitle, !isDark && { color: '#B45309' }]}>
          Phòng đang cách ly sửa chữa
        </Text>
      </View>
      <Text style={[styles.maintenanceIsolatedDesc, !isDark && { color: '#78350F' }]}>
        Thiết bị trong phòng đang được Đội Kỹ thuật khắc phục theo phiếu #{room.active_maintenance?.ticket_code || 'Bảo trì'}.
        {isTechnician || isManagerOrAdmin
          ? ' Bạn có thể chuyển sang tab Kỹ thuật để nghiệm thu hoặc hoàn tất sửa chữa.'
          : isReceptionist
          ? ' Bạn có thể chuyển sang tab Kỹ thuật để theo dõi tiến độ hoặc phân công kỹ thuật viên.'
          : ' Sau khi kỹ thuật viên sửa xong, phòng sẽ tự động chuyển sang "Đang dọn dẹp" để buồng phòng vào làm vệ sinh đón khách.'}
      </Text>

      {(isTechnician || isManagerOrAdmin || isReceptionist) && (
        <TouchableOpacity
          style={styles.maintenanceGoBtn}
          onPress={() => runAfterClose(() => onNavigateMaintenance(room))}
          activeOpacity={0.8}
        >
          <Ionicons name="build" size={15} color="#0A0F1D" style={{ marginRight: 6 }} />
          <Text style={styles.maintenanceGoBtnText}>
            {isReceptionist && !isManagerOrAdmin
              ? 'Xem phiếu bảo trì & Phân công KTV'
              : 'Đi đến Phiếu bảo trì & Nghiệm thu'}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );

  const renderGuestInfoSection = () => {
    // Trên phòng bảo trì không có khách gần nhất thì ẩn luôn khối rỗng để modal gọn
    if (isMaintenanceRoom && !bk) return null;

    const sectionTitle = isCompletedBooking ? 'Khách lưu trú gần nhất' : 'Thông tin lưu trú';
    const compactStyle = isCompletedBooking ? { padding: 12, marginBottom: 12 } : null;

    return (
      <View
        style={[
          styles.detailSectionBox,
          compactStyle,
          !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
        ]}
      >
        <View style={[styles.detailSectionHeader, isCompletedBooking && { marginBottom: 8 }]}>
          <Ionicons
            name={isCompletedBooking ? 'time-outline' : 'person-circle-outline'}
            size={17}
            color={isCompletedBooking ? (isDark ? '#94A3B8' : '#64748B') : '#0284C7'}
          />
          <Text style={[styles.detailSectionTitle, !isDark && { color: '#0F172A' }]}>
            {sectionTitle}
          </Text>
          {bk?.status_display ? (
            <View
              style={[
                styles.detailBkStatusBadge,
                isCompletedBooking
                  ? {
                      backgroundColor: isDark ? 'rgba(148, 163, 184, 0.14)' : '#E2E8F0',
                    }
                  : !isDark && { backgroundColor: 'rgba(2, 132, 199, 0.12)' },
              ]}
            >
              <Text
                style={[
                  styles.detailBkStatusText,
                  isCompletedBooking
                    ? { color: isDark ? '#CBD5E1' : '#475569' }
                    : !isDark && { color: '#0284C7' },
                ]}
              >
                {bk.status_display}
              </Text>
            </View>
          ) : null}
        </View>

        {bk ? (
          <View style={[styles.detailInfoGrid, isCompletedBooking && { gap: 6 }]}>
            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, !isDark && { color: '#64748B' }]}>Họ tên khách:</Text>
              <Text style={[styles.detailValueBold, !isDark && { color: '#0F172A' }]}>
                {bk.guest_name || 'Khách lưu trú'}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, !isDark && { color: '#64748B' }]}>Mã đặt phòng:</Text>
              <Text style={[styles.detailValueCode, !isDark && { color: '#D97706' }]}>
                #{bk.booking_code}
              </Text>
            </View>
            {bk.guest_phone ? (
              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, !isDark && { color: '#64748B' }]}>Số điện thoại:</Text>
                <TouchableOpacity
                  style={{ flexDirection: 'row', alignItems: 'center' }}
                  onPress={() => safeOpenUrl(`tel:${bk.guest_phone}`, 'Thiết bị không hỗ trợ thực hiện cuộc gọi.')}
                >
                  <Ionicons name="call" size={13} color="#059669" style={{ marginRight: 4 }} />
                  <Text style={[styles.detailValueBold, { color: '#059669' }]}>
                    {bk.guest_phone}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {bk.check_in_date ? (
              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, !isDark && { color: '#64748B' }]}>Nhận phòng:</Text>
                <Text style={[styles.detailValue, !isDark && { color: '#334155' }]}>
                  {formatDateVN(bk.check_in_date)}
                </Text>
              </View>
            ) : null}
            {bk.check_out_date ? (
              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, !isDark && { color: '#64748B' }]}>Trả phòng:</Text>
                <Text style={[styles.detailValue, !isDark && { color: '#334155' }]}>
                  {formatDateVN(bk.check_out_date)}
                </Text>
              </View>
            ) : null}

            {(showCrmBtn || showTranslatorBtn) && (
              <View
                style={[
                  styles.detailSubActionRow,
                  showCrmBtn && showTranslatorBtn && { flexDirection: 'row', gap: 8 },
                ]}
              >
                {showCrmBtn && (
                  <TouchableOpacity
                    style={[
                      styles.detailSecondaryBtn,
                      showTranslatorBtn && { flex: 1 },
                      !isDark && {
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E2E8F0',
                      },
                    ]}
                    activeOpacity={0.75}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      runAfterClose(() => onOpenCrm(guestId));
                    }}
                  >
                    <Ionicons
                      name="person-circle-outline"
                      size={16}
                      color={isDark ? '#CBD5E1' : '#475569'}
                      style={{ marginRight: 6 }}
                    />
                    <Text
                      style={[
                        styles.detailSecondaryBtnText,
                        !isDark && { color: '#1E293B' },
                      ]}
                      numberOfLines={1}
                    >
                      {showTranslatorBtn ? 'Hồ sơ CRM' : 'Xem Hồ Sơ CRM & Lịch Sử Khách'}
                    </Text>
                  </TouchableOpacity>
                )}

                {showTranslatorBtn && (
                  <TouchableOpacity
                    style={[
                      styles.detailSecondaryBtn,
                      showCrmBtn && { flex: 1 },
                      !isDark && {
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E2E8F0',
                      },
                    ]}
                    activeOpacity={0.75}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      runAfterClose(() => onOpenTranslator!(room, bk));
                    }}
                  >
                    <Ionicons
                      name="language-outline"
                      size={16}
                      color={isDark ? '#38BDF8' : '#0284C7'}
                      style={{ marginRight: 6 }}
                    />
                    <Text
                      style={[
                        styles.detailSecondaryBtnText,
                        !isDark && { color: '#1E293B' },
                      ]}
                      numberOfLines={1}
                    >
                      {showCrmBtn ? 'Dịch 1 chạm' : 'Giao tiếp khách quốc tế'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>
        ) : (
          <Text style={styles.detailEmptyText}>Hiện không có thông tin khách lưu trú.</Text>
        )}
      </View>
    );
  };

  // Gom nhóm các nút thao tác phụ về chung một bảng màu sạch sẽ (nền trắng/viền xám, chỉ nhấn icon pastel)
  const secondaryTools: SecondaryToolItem[] = [];
  if (canAccessMinibar && hasGuest && (room.status === 'occupied' || room.status === 'cleaning')) {
    secondaryTools.push({
      key: 'minibar',
      label: 'Kiểm Minibar',
      icon: 'wine-outline',
      iconColor: isDark ? '#FBBF24' : '#D97706',
      iconBgLight: '#FEF3C7',
      iconBgDark: 'rgba(245, 158, 11, 0.16)',
      onPress: () => runAfterClose(() => onOpenMinibar(room)),
    });
  }
  if (canNavigateServices && room.status === 'occupied' && hasCurrentGuest) {
    secondaryTools.push({
      key: 'services',
      label: 'Thêm dịch vụ & Gọi món',
      icon: 'restaurant-outline',
      iconColor: isDark ? '#38BDF8' : '#0284C7',
      iconBgLight: '#E0F2FE',
      iconBgDark: 'rgba(56, 189, 248, 0.16)',
      onPress: () => runAfterClose(() => onNavigateServices(room)),
    });
  }
  if (canNavigateTransport && room.status === 'occupied' && hasCurrentGuest) {
    secondaryTools.push({
      key: 'transport',
      label: 'Đặt xe đưa đón',
      icon: 'car-sport-outline',
      iconColor: isDark ? '#2DD4BF' : '#0D9488',
      iconBgLight: '#CCFBF1',
      iconBgDark: 'rgba(20, 184, 166, 0.16)',
      onPress: () => runAfterClose(() => onNavigateTransport(room)),
    });
  }
  if (canReportLostItem && hasGuest && (room.status === 'occupied' || room.status === 'cleaning')) {
    secondaryTools.push({
      key: 'lost_found',
      label: 'Báo đồ bỏ quên',
      icon: 'briefcase-outline',
      iconColor: isDark ? '#A78BFA' : '#7C3AED',
      iconBgLight: '#EDE9FE',
      iconBgDark: 'rgba(139, 92, 246, 0.16)',
      onPress: () => runAfterClose(() => onOpenLostFound(room)),
    });
  }
  if (canReportMaintenance) {
    secondaryTools.push({
      key: 'breakdown',
      label: 'Báo hỏng thiết bị',
      icon: 'construct-outline',
      iconColor: isDark ? '#F87171' : '#DC2626',
      iconBgLight: '#FEE2E2',
      iconBgDark: 'rgba(239, 68, 68, 0.16)',
      onPress: () => runAfterClose(() => onOpenBreakdown(room)),
    });
  }
  if (canChangeRoom && room.status === 'occupied' && hasCurrentGuest && onOpenChangeRoom) {
    secondaryTools.push({
      key: 'change_room',
      label: 'Đổi phòng cho khách (Sự cố nặng)',
      icon: 'swap-horizontal-outline',
      iconColor: isDark ? '#818CF8' : '#4F46E5',
      iconBgLight: '#E0E7FF',
      iconBgDark: 'rgba(99, 102, 241, 0.16)',
      onPress: () => runAfterClose(() => onOpenChangeRoom(room, room.current_booking)),
    });
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.detailModalOverlay}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          activeOpacity={1}
        />
        <View
          style={[
            styles.detailModalCard,
            !isDark && {
              backgroundColor: '#FFFFFF',
              borderColor: '#E2E8F0',
              shadowColor: '#64748B',
            },
          ]}
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 8 }}
          >
            {/* Header */}
            <View style={[styles.detailHeader, !isDark && { borderBottomColor: '#F1F5F9' }]}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                  <Text style={[styles.detailRoomTitle, !isDark && { color: '#0F172A' }]}>
                    Phòng {room.room_number}
                  </Text>
                  <View
                    style={[
                      styles.detailStatusBadge,
                      { backgroundColor: config.bg, borderColor: config.border },
                    ]}
                  >
                    <View style={[styles.pulseDot, { backgroundColor: config.dot }]} />
                    <Text style={[styles.detailStatusText, { color: config.text }]}>
                      {config.label}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.detailRoomSub, !isDark && { color: '#64748B' }]}>
                  Tầng {room.floor} • {room.category_name || 'Phòng tiêu chuẩn'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={onClose}
                style={[styles.detailCloseBtn, !isDark && { backgroundColor: '#F1F5F9' }]}
              >
                <Ionicons name="close" size={20} color={isDark ? '#94A3B8' : '#475569'} />
              </TouchableOpacity>
            </View>

            {/* Banner Lễ tân cần kiểm check-out (Chỉ Buồng phòng & Quản lý) */}
            {canAccessMinibar && isInspectReq && (
              <View style={styles.detailAlertBox}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                  <Ionicons name="warning" size={16} color="#F59E0B" style={{ marginRight: 6 }} />
                  <Text style={styles.detailAlertTitle}>LỄ TÂN ĐỢI KIỂM CHECK-OUT</Text>
                </View>
                <Text style={styles.detailAlertSub}>
                  Khách đang tại quầy lễ tân chờ trả phòng. Vui lòng kiểm tra minibar và hiện trạng đồ đạc ngay.
                </Text>
                <TouchableOpacity
                  style={styles.detailAlertActionBtn}
                  onPress={() => runAfterClose(() => onOpenMinibar(room))}
                >
                  <Ionicons name="wine" size={14} color="#0A0F1D" style={{ marginRight: 4 }} />
                  <Text style={styles.detailAlertActionText}>KIỂM TRA MINIBAR NGAY</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Thứ tự ưu tiên:
                - Phòng Bảo trì: Phiếu bảo trì + Cách ly sửa chữa lên ĐẦU TIÊN -> Khách lưu trú gần nhất bên dưới.
                - Phòng khác: Thông tin lưu trú / Khách gần nhất -> Phiếu bảo trì (nếu có) -> Thao tác nhanh. */}
            {isMaintenanceRoom ? (
              <>
                {renderMaintenanceTicketSection()}
                {renderMaintenanceIsolatedSection()}
                {renderGuestInfoSection()}
              </>
            ) : (
              <>
                {renderGuestInfoSection()}
                {renderMaintenanceTicketSection()}

                {isCashier ? (
                  <View
                    style={[
                      styles.detailSectionBox,
                      { marginTop: 4, borderColor: 'rgba(56, 189, 248, 0.25)' },
                      !isDark && { backgroundColor: '#F0F9FF', borderColor: '#BAE6FD' },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Ionicons name="eye-outline" size={16} color="#0284C7" style={{ marginRight: 8 }} />
                      <Text style={{ fontSize: 12.5, fontWeight: '600', color: isDark ? '#7DD3FC' : '#0369A1', flex: 1 }}>
                        Chế độ đối chiếu Thu ngân (Chỉ xem trạng thái phòng & khách lưu trú).
                      </Text>
                    </View>
                  </View>
                ) : (
                  <>
                    <Text style={[styles.detailActionsHeading, !isDark && { color: '#64748B' }]}>
                      {isTechnician
                        ? 'Thao tác cho Kỹ thuật viên'
                        : isHousekeeper
                        ? 'Thao tác nhanh cho Buồng phòng'
                        : isManagerOrAdmin
                        ? 'Điều phối & Thao tác phòng'
                        : isReceptionist
                        ? 'Thao tác nhanh cho Lễ tân'
                        : 'Thao tác nhanh'}
                    </Text>

                    {room.status === 'cleaning' && !hasGuest && (
                      <View
                        style={{
                          backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : '#FFFBEB',
                          borderColor: isDark ? 'rgba(245, 158, 11, 0.3)' : '#FDE68A',
                          borderWidth: 1,
                          borderRadius: 10,
                          paddingHorizontal: 12,
                          paddingVertical: 8,
                          marginBottom: 10,
                          flexDirection: 'row',
                          alignItems: 'center',
                        }}
                      >
                        <Ionicons name="sparkles" size={15} color="#D97706" style={{ marginRight: 8 }} />
                        <Text style={{ fontSize: 12, color: !isDark ? '#B45309' : '#FBBF24', fontWeight: '600', flex: 1 }}>
                          Vệ sinh sau sửa chữa / Phòng trống (Không có khách)
                        </Text>
                      </View>
                    )}

                    <View style={styles.detailActionsGrid}>
                      {/* Duy nhất 1 nút hành động chính nổi bật nền đặc cho phòng đang dọn */}
                      {canMarkCleaned && room.status === 'cleaning' && (
                        <TouchableOpacity
                          style={[
                            styles.detailActionBtn,
                            {
                              backgroundColor: hasCurrentGuest ? '#0284C7' : '#10B981',
                            },
                          ]}
                          activeOpacity={0.85}
                          onPress={() => runAfterClose(() => onToggleCleaning(room))}
                        >
                          <Ionicons
                            name="checkmark-circle"
                            size={18}
                            color="#FFFFFF"
                            style={{ marginRight: 6 }}
                          />
                          <Text style={[styles.detailActionBtnText, { color: '#FFFFFF' }]}>
                            {hasCurrentGuest ? 'Dọn xong (Khách ở tiếp)' : 'Đã dọn xong'}
                          </Text>
                        </TouchableOpacity>
                      )}

                      {/* Nút chính hoàn tất dọn phòng khách đang ở khi có yêu cầu dọn */}
                      {canMarkCleaned &&
                        room.status === 'occupied' &&
                        room.is_cleaning_requested &&
                        onCompleteMakeUp && (
                          <TouchableOpacity
                            style={[styles.detailActionBtn, { backgroundColor: '#0284C7' }]}
                            activeOpacity={0.85}
                            onPress={() => runAfterClose(() => onCompleteMakeUp(room))}
                          >
                            <Ionicons name="sparkles" size={17} color="#FFFFFF" style={{ marginRight: 6 }} />
                            <Text style={[styles.detailActionBtnText, { color: '#FFFFFF' }]}>
                              Đã dọn xong phòng khách ở
                            </Text>
                          </TouchableOpacity>
                        )}

                      {/* Nút Dọn lại (dạng trung tính trên phòng đã sạch) */}
                      {canMarkCleaned && room.status === 'available' && (
                        <TouchableOpacity
                          style={[
                            styles.detailSecondaryBtn,
                            !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
                          ]}
                          activeOpacity={0.75}
                          onPress={() => runAfterClose(() => onToggleCleaning(room))}
                        >
                          <Ionicons
                            name="sparkles-outline"
                            size={16}
                            color={isDark ? '#FBBF24' : '#D97706'}
                            style={{ marginRight: 6 }}
                          />
                          <Text style={[styles.detailSecondaryBtnText, !isDark && { color: '#1E293B' }]}>
                            Bắt đầu dọn lại phòng
                          </Text>
                        </TouchableOpacity>
                      )}

                      {/* Lưới 2 cột các nút thao tác phụ đồng nhất hệ màu */}
                      {secondaryTools.length > 0 && (
                        <View style={styles.detailToolGrid}>
                          {secondaryTools.map((tool, index) => {
                            const isLastOddFull =
                              secondaryTools.length % 2 === 1 && index === secondaryTools.length - 1;
                            return (
                              <TouchableOpacity
                                key={tool.key}
                                style={[
                                  styles.detailToolTile,
                                  isLastOddFull && styles.detailToolTileFull,
                                  !isDark && {
                                    backgroundColor: '#FFFFFF',
                                    borderColor: '#E2E8F0',
                                  },
                                ]}
                                activeOpacity={0.75}
                                onPress={tool.onPress}
                              >
                                <View
                                  style={[
                                    styles.detailToolIconBox,
                                    { backgroundColor: isDark ? tool.iconBgDark : tool.iconBgLight },
                                  ]}
                                >
                                  <Ionicons name={tool.icon} size={15} color={tool.iconColor} />
                                </View>
                                <Text
                                  style={[
                                    styles.detailToolTileText,
                                    isLastOddFull && styles.detailToolTileTextFull,
                                    !isDark && { color: '#334155' },
                                  ]}
                                  numberOfLines={2}
                                >
                                  {tool.label}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      )}
                    </View>
                  </>
                )}
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
});
