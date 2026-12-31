import React, { useState } from 'react';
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
import { useAppTheme, resolveMobileMediaUrl } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { LostFoundItem, getLostFoundStatusStyle } from './LostFoundCard';
import { LOST_FOUND_CATEGORIES } from './CreateLostFoundModal';

export interface LostFoundDetailModalProps {
  visible: boolean;
  item: LostFoundItem | null;
  isLoading: boolean;
  canReturn?: boolean;
  onClose: () => void;
  onCallPhone: (phone: string) => void;
  onMarkContacted: (item: LostFoundItem) => void;
  onOpenReturn: (item: LostFoundItem) => void;
}

const formatDateShort = (dateStr?: string | null) => {
  if (!dateStr) return 'Chưa rõ';
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  } catch {
    return dateStr;
  }
};

const formatFoundLocation = (locationFound?: string | null, roomNumber?: string | null): string => {
  const loc = String(locationFound || '')
    .replace(/\bPhòng\s+P\.(\d+)/gi, 'Phòng $1')
    .trim();
  const roomNum = String(roomNumber || '').trim();
  if (!loc) {
    return roomNum ? `Phòng ${roomNum}` : 'Khách sạn';
  }
  if (!roomNum) return loc;
  const hasRoomAlready = new RegExp(`(?:phòng|p\\.)?\\s*${roomNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(loc);
  if (hasRoomAlready) return loc;
  return `Phòng ${roomNum} - ${loc}`;
};

export const LostFoundDetailModal: React.FC<LostFoundDetailModalProps> = ({
  visible,
  item,
  isLoading,
  canReturn = true,
  onClose,
  onCallPhone,
  onMarkContacted,
  onOpenReturn,
}) => {
  const insets = useSafeAreaInsets();
  const { isDark } = useAppTheme();
  const { apiUrl } = useAuth();
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);

  if (!item) return null;

  const resolvedImageUrl = resolveMobileMediaUrl(item.image_url || item.image, apiUrl);
  const statusObj = getLostFoundStatusStyle(item.status, isDark);
  const isStored = item.status === 'stored';
  const isContacted = item.status === 'contacted';
  const isReturned = item.status === 'returned';
  const isDisposed = item.status === 'disposed';
  const isActive = isStored || isContacted;

  const catMeta = LOST_FOUND_CATEGORIES.find((c) => c.key === item.category);
  const categoryLabel = item.category_display || catMeta?.label || 'Tài sản khác';

  const handleClose = () => {
    if (zoomedImageUrl) {
      setZoomedImageUrl(null);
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
                  Phiếu #{item.tracking_code}
                </Text>
                <View style={[styles.statusBadge, { backgroundColor: statusObj.bg, borderColor: statusObj.border }]}>
                  <Ionicons name={statusObj.icon} size={11.5} color={statusObj.text} style={{ marginRight: 3 }} />
                  <Text style={[styles.statusBadgeText, { color: statusObj.text }]}>{statusObj.label}</Text>
                </View>
              </View>
              <Text style={[styles.subtitle, !isDark && { color: '#64748B' }]} numberOfLines={1}>
                {item.room_number
                  ? `Phòng ${item.room_number} • ${formatDateShort(item.found_date)}`
                  : `${item.location_found || 'Khách sạn'} • ${formatDateShort(item.found_date)}`}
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
            {/* 1. Thông tin vật phẩm & Hình ảnh */}
            <View style={[styles.sectionBox, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
              <View style={styles.itemHeaderRow}>
                {resolvedImageUrl ? (
                  <TouchableOpacity
                    style={styles.thumbWrap}
                    onPress={() => setZoomedImageUrl(resolvedImageUrl)}
                    activeOpacity={0.85}
                  >
                    <Image source={{ uri: resolvedImageUrl }} style={styles.thumbImg} resizeMode="cover" />
                    <View style={styles.zoomBadge}>
                      <Ionicons name="expand" size={11} color="#FFFFFF" />
                    </View>
                  </TouchableOpacity>
                ) : (
                  <View
                    style={[
                      styles.iconFallback,
                      !isDark && { backgroundColor: 'rgba(245, 158, 11, 0.12)', borderColor: 'rgba(245, 158, 11, 0.3)' },
                    ]}
                  >
                    <Ionicons name={(catMeta?.icon as any) || 'cube'} size={24} color="#F59E0B" />
                  </View>
                )}

                <View style={{ flex: 1 }}>
                  <Text style={[styles.itemTitle, !isDark && { color: '#0F172A' }]}>{item.item_name}</Text>
                  <Text style={[styles.metaMuted, !isDark && { color: '#64748B' }]}>
                    Danh mục: {categoryLabel}
                  </Text>
                  {resolvedImageUrl ? (
                    <Text style={[styles.tapPhotoHint, !isDark && { color: '#0284C7' }]}>
                      Chạm vào ảnh để phóng to
                    </Text>
                  ) : null}
                </View>
              </View>

              {item.description ? (
                <View style={[styles.descBox, !isDark && { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0' }]}>
                  <Text style={[styles.fieldLabel, !isDark && { color: '#64748B' }]}>Mô tả đặc điểm:</Text>
                  <Text style={[styles.descText, !isDark && { color: '#334155' }]}>{item.description}</Text>
                </View>
              ) : null}
            </View>

            {/* 2. Phát hiện & Lưu kho */}
            <View style={[styles.sectionBox, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
              <Text style={[styles.sectionHeading, !isDark && { color: '#475569' }]}>
                PHÁT HIỆN &amp; LƯU KHO
              </Text>

              <View style={styles.gridTwo}>
                <View style={styles.gridCell}>
                  <Text style={[styles.fieldLabel, !isDark && { color: '#64748B' }]}>Ngày phát hiện</Text>
                  <Text style={[styles.fieldValue, !isDark && { color: '#334155' }]}>
                    {formatDateShort(item.found_date)}
                  </Text>
                </View>
                <View style={styles.gridCell}>
                  <Text style={[styles.fieldLabel, !isDark && { color: '#64748B' }]}>Người nhặt</Text>
                  <Text style={[styles.fieldValue, !isDark && { color: '#334155' }]}>
                    {item.finder_name || 'Buồng phòng'}
                  </Text>
                </View>
              </View>

              <View style={[styles.divider, !isDark && { backgroundColor: '#E2E8F0' }]} />

              <View style={styles.infoLine}>
                <Ionicons name="location-outline" size={14} color="#F59E0B" style={{ marginRight: 8 }} />
                <Text style={[styles.detailText, !isDark && { color: '#334155' }]}>
                  Vị trí nhặt: <Text style={{ fontWeight: '800' }}>{formatFoundLocation(item.location_found, item.room_number)}</Text>
                </Text>
              </View>

              <View style={styles.infoLine}>
                <Ionicons name="archive-outline" size={14} color="#0284C7" style={{ marginRight: 8 }} />
                <Text style={[styles.detailText, !isDark && { color: '#334155' }]}>
                  Kho cất giữ: <Text style={{ fontWeight: '800' }}>{item.storage_location || 'Két an toàn Lễ tân'}</Text>
                </Text>
              </View>
            </View>

            {/* 3. Khách hàng liên quan */}
            {(item.guest_name || item.guest_phone) ? (
              <View style={[styles.sectionBox, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
                <Text style={[styles.sectionHeading, !isDark && { color: '#475569' }]}>
                  KHÁCH HÀNG LIÊN QUAN
                </Text>
                {item.guest_name ? (
                  <View style={styles.infoLine}>
                    <Ionicons name="person" size={14} color={isDark ? '#CBD5E1' : '#475569'} style={{ marginRight: 8 }} />
                    <Text style={[styles.guestName, !isDark && { color: '#0F172A' }]}>{item.guest_name}</Text>
                  </View>
                ) : null}
                {item.guest_phone ? (
                  <View style={styles.infoLine}>
                    <Ionicons name="call" size={14} color="#10B981" style={{ marginRight: 8 }} />
                    <Text style={[styles.guestPhone, !isDark && { color: '#047857' }]}>{item.guest_phone}</Text>
                  </View>
                ) : null}
                {item.guest_phone ? (
                  <TouchableOpacity
                    style={[
                      styles.callBtn,
                      !isDark && { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
                    ]}
                    onPress={() => onCallPhone(item.guest_phone)}
                    activeOpacity={0.75}
                  >
                    <Ionicons name="call-outline" size={15} color="#059669" style={{ marginRight: 6 }} />
                    <Text style={[styles.callBtnText, !isDark && { color: '#059669' }]}>
                      Gọi liên hệ khách ngay
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}

            {/* 4. Thông tin bàn giao / thanh lý (khi đã đóng) */}
            {(isReturned || isDisposed) ? (
              <View
                style={[
                  styles.sectionBox,
                  isReturned
                    ? (!isDark && { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' })
                    : (!isDark && { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }),
                ]}
              >
                <Text
                  style={[
                    styles.sectionHeading,
                    isReturned && { color: isDark ? '#34D399' : '#047857' },
                  ]}
                >
                  {isReturned ? 'BIÊN BẢN BÀN GIAO TRẢ KHÁCH' : 'THÔNG TIN THANH LÝ'}
                </Text>

                {isReturned ? (
                  <>
                    <View style={styles.infoLine}>
                      <Ionicons name="shield-checkmark" size={15} color="#10B981" style={{ marginRight: 8 }} />
                      <Text style={[styles.detailText, !isDark && { color: '#065F46' }]}>
                        Người nhận: <Text style={{ fontWeight: '800' }}>{item.returned_to || 'Khách hàng'}</Text>
                      </Text>
                    </View>
                    {item.returned_date ? (
                      <View style={styles.infoLine}>
                        <Ionicons name="calendar-outline" size={14} color="#10B981" style={{ marginRight: 8 }} />
                        <Text style={[styles.detailText, !isDark && { color: '#065F46' }]}>
                          Ngày bàn giao: <Text style={{ fontWeight: '800' }}>{formatDateShort(item.returned_date)}</Text>
                        </Text>
                      </View>
                    ) : null}
                    {item.return_note ? (
                      <View style={[styles.descBox, !isDark && { backgroundColor: '#FFFFFF', borderColor: '#A7F3D0' }]}>
                        <Text style={[styles.fieldLabel, !isDark && { color: '#047857' }]}>Ghi chú bàn giao:</Text>
                        <Text style={[styles.descText, !isDark && { color: '#065F46' }]}>{item.return_note}</Text>
                      </View>
                    ) : null}
                  </>
                ) : (
                  <Text style={[styles.detailText, !isDark && { color: '#475569' }]}>
                    Vật phẩm đã thanh lý / hủy bỏ theo quy định lưu kho.
                  </Text>
                )}
              </View>
            ) : null}
          </ScrollView>

          {/* Footer hành động (chỉ hiển thị cho đồ đang lưu kho / đã báo khách) */}
          {isActive && canReturn ? (
            <View
              style={[
                styles.footer,
                !isDark && { borderTopColor: '#F1F5F9', backgroundColor: '#FFFFFF' },
                { paddingBottom: Math.max(14, insets.bottom + 8) },
              ]}
            >
              {isStored ? (
                <TouchableOpacity
                  style={[
                    styles.secondaryBtn,
                    !isDark && { backgroundColor: '#F0F9FF', borderColor: '#BAE6FD' },
                    isLoading && { opacity: 0.65 },
                  ]}
                  onPress={() => onMarkContacted(item)}
                  disabled={isLoading}
                  activeOpacity={0.8}
                >
                  {isLoading ? (
                    <ActivityIndicator size="small" color="#0284C7" />
                  ) : (
                    <>
                      <Ionicons name="call-outline" size={14} color="#0284C7" style={{ marginRight: 5 }} />
                      <Text style={[styles.secondaryBtnText, !isDark && { color: '#0284C7' }]}>Đã gọi khách</Text>
                    </>
                  )}
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => onOpenReturn(item)}
                disabled={isLoading}
                activeOpacity={0.8}
              >
                <Ionicons name="hand-left" size={15} color="#0A0F1D" style={{ marginRight: 6 }} />
                <Text style={styles.primaryBtnText}>BÀN GIAO TRẢ KHÁCH</Text>
              </TouchableOpacity>
            </View>
          ) : isActive && !canReturn ? (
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
                  !isDark && { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
                ]}
              >
                <Ionicons name="time-outline" size={15} color="#D97706" style={{ marginRight: 6 }} />
                <Text style={{ fontSize: 12, fontWeight: '700', color: isDark ? '#FBBF24' : '#B45309' }}>
                  {isContacted
                    ? 'Lễ tân đã liên hệ • Chờ bàn giao tại quầy'
                    : 'Đã lưu kho • Chờ Lễ tân liên hệ & bàn giao'}
                </Text>
              </View>
            </View>
          ) : (
            <View style={{ height: Math.max(12, insets.bottom) }} />
          )}
        </View>

        {/* Lightbox phóng to ảnh ngay trong cùng Modal (an toàn trên iOS) */}
        {zoomedImageUrl ? (
          <View style={[styles.lightboxOverlay, { paddingTop: Math.max(16, insets.top) }]}>
            <View style={styles.lightboxHeader}>
              <Text style={styles.lightboxTitle} numberOfLines={1}>
                {item.item_name} • #{item.tracking_code}
              </Text>
              <TouchableOpacity
                style={styles.lightboxCloseBtn}
                onPress={() => setZoomedImageUrl(null)}
                activeOpacity={0.75}
              >
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
            <View style={styles.lightboxBody}>
              <Image source={{ uri: zoomedImageUrl }} style={styles.lightboxImage} resizeMode="contain" />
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
  sectionHeading: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: '#94A3B8',
  },
  itemHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  thumbWrap: {
    width: 72,
    height: 72,
    borderRadius: 12,
    overflow: 'hidden',
    marginRight: 12,
    backgroundColor: '#1E293B',
    position: 'relative',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  zoomBadge: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    backgroundColor: 'rgba(10, 15, 29, 0.78)',
    borderRadius: 5,
    padding: 3,
  },
  iconFallback: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  itemTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#F8FAFC',
    lineHeight: 20,
  },
  metaMuted: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 3,
    fontWeight: '600',
  },
  tapPhotoHint: {
    fontSize: 11,
    color: '#38BDF8',
    fontWeight: '700',
    marginTop: 4,
  },
  descBox: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1F2937',
    borderRadius: 10,
    padding: 9,
  },
  descText: {
    fontSize: 12.5,
    color: '#E2E8F0',
    lineHeight: 18,
  },
  gridTwo: {
    flexDirection: 'row',
    gap: 10,
  },
  gridCell: {
    flex: 1,
  },
  fieldLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#94A3B8',
    marginBottom: 2,
  },
  fieldValue: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#F1F5F9',
  },
  divider: {
    height: 1,
    backgroundColor: '#1F2937',
  },
  infoLine: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  detailText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#E2E8F0',
    flex: 1,
    lineHeight: 18,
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
  callBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderColor: 'rgba(16, 185, 129, 0.35)',
    marginTop: 2,
  },
  callBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#34D399',
  },
  footer: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    paddingHorizontal: 13,
    borderRadius: 12,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
  },
  secondaryBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#38BDF8',
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F59E0B',
    paddingHorizontal: 12,
  },
  primaryBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#0A0F1D',
    letterSpacing: 0.3,
  },
  readOnlyBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 40,
    borderRadius: 11,
    borderWidth: 1,
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    borderColor: 'rgba(245, 158, 11, 0.3)',
    paddingHorizontal: 10,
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

