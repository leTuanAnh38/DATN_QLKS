import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { styles } from './styles';
import { getStatusConfig } from './RoomCard';
import type { RoomItem } from './types';
import { useAppTheme } from '../../contexts/ThemeContext';
import { safeOpenUrl } from '../../utils/linking';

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
  const isInspectReq = hasGuest && room.latest_minibar_check?.status === 'requested';
  const runAfterClose = (action: () => void) => {
    onClose();
    setTimeout(action, 150);
  };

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
          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Header */}
            <View style={[styles.detailHeader, !isDark && { borderBottomColor: '#F1F5F9' }]}>
              <View>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={[styles.detailRoomTitle, !isDark && { color: '#0F172A' }]}>Phòng {room.room_number}</Text>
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
              <TouchableOpacity onPress={onClose} style={[styles.detailCloseBtn, !isDark && { backgroundColor: '#F1F5F9' }]}>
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

            {/* Thông tin khách & Lưu trú */}
            <View style={[styles.detailSectionBox, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
              <View style={styles.detailSectionHeader}>
                <Ionicons name="person-circle-outline" size={18} color="#0284C7" />
                <Text style={[styles.detailSectionTitle, !isDark && { color: '#0F172A' }]}>Thông tin lưu trú</Text>
                {bk?.status_display ? (
                  <View style={[styles.detailBkStatusBadge, !isDark && { backgroundColor: 'rgba(2, 132, 199, 0.12)' }]}>
                    <Text style={[styles.detailBkStatusText, !isDark && { color: '#0284C7' }]}>{bk.status_display}</Text>
                  </View>
                ) : null}
              </View>

              {bk ? (
                <View style={styles.detailInfoGrid}>
                  <View style={styles.detailRow}>
                    <Text style={[styles.detailLabel, !isDark && { color: '#64748B' }]}>Họ tên khách:</Text>
                    <Text style={[styles.detailValueBold, !isDark && { color: '#0F172A' }]}>{bk.guest_name || 'Khách lưu trú'}</Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={[styles.detailLabel, !isDark && { color: '#64748B' }]}>Mã đặt phòng:</Text>
                    <Text style={[styles.detailValueCode, !isDark && { color: '#D97706' }]}>#{bk.booking_code}</Text>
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
                      <Text style={[styles.detailValue, !isDark && { color: '#334155' }]}>{bk.check_in_date}</Text>
                    </View>
                  ) : null}
                  {bk.check_out_date ? (
                    <View style={styles.detailRow}>
                      <Text style={[styles.detailLabel, !isDark && { color: '#64748B' }]}>Trả phòng:</Text>
                      <Text style={[styles.detailValue, !isDark && { color: '#334155' }]}>{bk.check_out_date}</Text>
                    </View>
                  ) : null}

                  {canOpenCrm && (bk.guest_id || (bk as any).guest) ? (
                    <TouchableOpacity
                      style={styles.detailCrmBtn}
                      onPress={() => {
                        const gid = bk.guest_id || (typeof (bk as any).guest === 'object' ? (bk as any).guest?.id : (bk as any).guest);
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        runAfterClose(() => onOpenCrm(gid));
                      }}
                    >
                      <Ionicons name="person-circle" size={16} color="#0A0F1D" style={{ marginRight: 6 }} />
                      <Text style={styles.detailCrmBtnText}>Xem Hồ Sơ CRM & Lịch Sử Khách</Text>
                    </TouchableOpacity>
                  ) : null}

                  {onOpenTranslator ? (
                    <TouchableOpacity
                      style={[
                        styles.detailToolBtn,
                        {
                          marginTop: 6,
                          borderColor: 'rgba(14, 165, 233, 0.4)',
                          backgroundColor: isDark ? 'rgba(14, 165, 233, 0.12)' : '#F0F9FF',
                        },
                      ]}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        runAfterClose(() => onOpenTranslator(room, bk));
                      }}
                    >
                      <Ionicons name="language" size={16} color={isDark ? '#38BDF8' : '#0284C7'} style={{ marginRight: 6 }} />
                      <Text style={[styles.detailToolBtnText, { color: isDark ? '#38BDF8' : '#0284C7' }]}>
                        Giao tiếp khách quốc tế (Dịch 1 chạm)
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : (
                <Text style={styles.detailEmptyText}>Hiện không có thông tin khách lưu trú.</Text>
              )}
            </View>

            {/* Sự cố kỹ thuật nếu có */}
            {room.active_maintenance && (
              <View
                style={[
                  styles.detailSectionBox,
                  { borderColor: 'rgba(239, 68, 68, 0.3)' },
                  !isDark && { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
                ]}
              >
                <View style={styles.detailSectionHeader}>
                  <Ionicons name="construct-outline" size={18} color="#EF4444" />
                  <Text style={[styles.detailSectionTitle, { color: '#EF4444' }]}>
                    Phiếu bảo trì đang xử lý
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={[styles.detailLabel, !isDark && { color: '#64748B' }]}>Mã sự cố:</Text>
                  <Text style={[styles.detailValueCode, { color: '#DC2626' }]}>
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
                  <View style={{ marginTop: 6 }}>
                    <Text style={[styles.detailLabel, !isDark && { color: '#64748B' }]}>Mô tả lỗi:</Text>
                    <Text style={[styles.detailDescText, !isDark && { color: '#334155' }]}>
                      {room.active_maintenance.description}
                    </Text>
                  </View>
                ) : null}
              </View>
            )}

            {/* Hành động nhanh theo phân quyền */}
            {room.status === 'maintenance' ? (
              <View
                style={[
                  styles.maintenanceIsolatedBox,
                  !isDark && { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                  <Ionicons name="construct" size={18} color="#D97706" style={{ marginRight: 6 }} />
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
            ) : isCashier ? (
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
                      marginBottom: 12,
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
                  {/* 1. Nút Đổi trạng thái Dọn phòng: phòng 'cleaning' hoặc 'available' */}
                  {canMarkCleaned && (room.status === 'cleaning' || room.status === 'available') && (
                    <TouchableOpacity
                      style={[
                        styles.detailActionBtn,
                        {
                          backgroundColor:
                            room.status === 'cleaning' && hasCurrentGuest ? '#0284C7' : config.actionBg,
                        },
                      ]}
                      onPress={() => runAfterClose(() => onToggleCleaning(room))}
                    >
                      <Ionicons
                        name={config.actionIcon as any}
                        size={18}
                        color={config.actionColor}
                        style={{ marginRight: 6 }}
                      />
                      <Text style={[styles.detailActionBtnText, { color: config.actionColor }]}>
                        {room.status === 'cleaning' && hasCurrentGuest
                          ? 'Dọn xong (Khách ở tiếp)'
                          : config.actionText}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {/* 1b. Nút Hoàn tất dọn phòng khách đang ở khi có yêu cầu dọn */}
                  {canMarkCleaned &&
                    room.status === 'occupied' &&
                    room.is_cleaning_requested &&
                    onCompleteMakeUp && (
                      <TouchableOpacity
                        style={[styles.detailActionBtn, { backgroundColor: '#0284C7' }]}
                        onPress={() => runAfterClose(() => onCompleteMakeUp(room))}
                      >
                        <Ionicons name="sparkles" size={17} color="#FFFFFF" style={{ marginRight: 6 }} />
                        <Text style={[styles.detailActionBtnText, { color: '#FFFFFF' }]}>
                          Đã dọn xong phòng khách ở
                        </Text>
                      </TouchableOpacity>
                    )}

                  {/* 2. Kiểm Minibar: CHỈ khi phòng có khách (occupied) hoặc vừa trả phòng đang dọn (cleaning) VÀ có khách */}
                  {canAccessMinibar && hasGuest && (room.status === 'occupied' || room.status === 'cleaning') && (
                    <TouchableOpacity
                      style={[
                        styles.detailToolBtn,
                        !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
                      ]}
                      onPress={() => runAfterClose(() => onOpenMinibar(room))}
                    >
                      <Ionicons name="wine" size={16} color="#F59E0B" style={{ marginRight: 6 }} />
                      <Text style={[styles.detailToolBtnText, { color: '#F59E0B' }]}>Kiểm Minibar</Text>
                    </TouchableOpacity>
                  )}

                  {/* 3. Thêm dịch vụ & Đặt xe: CHỈ khi phòng có khách (kèm current_booking) và vai trò có quyền truy cập tab tương ứng */}
                  {canNavigateServices && room.status === 'occupied' && hasCurrentGuest && (
                    <TouchableOpacity
                      style={[
                        styles.detailToolBtn,
                        { borderColor: 'rgba(56, 189, 248, 0.4)', backgroundColor: 'rgba(56, 189, 248, 0.08)' },
                      ]}
                      onPress={() => runAfterClose(() => onNavigateServices(room))}
                    >
                      <Ionicons name="restaurant" size={16} color="#0284C7" style={{ marginRight: 6 }} />
                      <Text style={[styles.detailToolBtnText, { color: '#0284C7' }]}>Thêm dịch vụ & Gọi món</Text>
                    </TouchableOpacity>
                  )}

                  {canNavigateTransport && room.status === 'occupied' && hasCurrentGuest && (
                    <TouchableOpacity
                      style={[
                        styles.detailToolBtn,
                        { borderColor: 'rgba(245, 158, 11, 0.4)', backgroundColor: 'rgba(245, 158, 11, 0.08)' },
                      ]}
                      onPress={() => runAfterClose(() => onNavigateTransport(room))}
                    >
                      <Ionicons name="car-sport" size={16} color="#D97706" style={{ marginRight: 6 }} />
                      <Text style={[styles.detailToolBtnText, { color: '#D97706' }]}>Đặt xe đưa đón</Text>
                    </TouchableOpacity>
                  )}

                  {/* 4. Báo đồ bỏ quên: CHỈ cho phòng có khách hoặc đang dọn (cleaning) VÀ có khách */}
                  {canReportLostItem && hasGuest && (room.status === 'occupied' || room.status === 'cleaning') && (
                    <TouchableOpacity
                      style={[
                        styles.detailToolBtn,
                        !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
                      ]}
                      onPress={() => runAfterClose(() => onOpenLostFound(room))}
                    >
                      <Ionicons name="briefcase" size={16} color="#8B5CF6" style={{ marginRight: 6 }} />
                      <Text style={[styles.detailToolBtnText, { color: '#8B5CF6' }]}>Báo đồ bỏ quên</Text>
                    </TouchableOpacity>
                  )}

                  {/* 5. Báo hỏng thiết bị: Phòng chưa ở trạng thái Bảo trì */}
                  {canReportMaintenance && (
                    <TouchableOpacity
                      style={[
                        styles.detailToolBtn,
                        !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
                      ]}
                      onPress={() => runAfterClose(() => onOpenBreakdown(room))}
                    >
                      <Ionicons name="construct" size={16} color="#EF4444" style={{ marginRight: 6 }} />
                      <Text style={[styles.detailToolBtnText, { color: '#EF4444' }]}>Báo hỏng thiết bị</Text>
                    </TouchableOpacity>
                  )}

                  {/* 6. Đổi phòng khẩn cấp: CHỈ cho phòng có khách (kèm current_booking) và vai trò có quyền */}
                  {canChangeRoom && room.status === 'occupied' && hasCurrentGuest && onOpenChangeRoom && (
                    <TouchableOpacity
                      style={[
                        styles.detailToolBtn,
                        { borderColor: 'rgba(99, 102, 241, 0.4)', backgroundColor: 'rgba(99, 102, 241, 0.08)' },
                      ]}
                      onPress={() => runAfterClose(() => onOpenChangeRoom(room, room.current_booking))}
                    >
                      <Ionicons name="swap-horizontal" size={16} color="#6366F1" style={{ marginRight: 6 }} />
                      <Text style={[styles.detailToolBtnText, { color: '#6366F1' }]}>Đổi phòng cho khách (Sự cố nặng)</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
});
