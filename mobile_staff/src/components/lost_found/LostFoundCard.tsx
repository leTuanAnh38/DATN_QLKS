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
import { Palette } from '../../constants/theme';
import { useAppTheme, resolveMobileMediaUrl } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';

export interface LostFoundItem {
  id: number;
  tracking_code: string;
  room: number | null;
  room_number: string;
  location_found: string;
  item_name: string;
  category: string;
  category_display?: string;
  description: string;
  image?: string | null;
  image_url?: string | null;
  found_date: string;
  finder_name: string;
  guest_name: string;
  guest_phone: string;
  storage_location: string;
  status: 'stored' | 'contacted' | 'returned' | 'disposed';
  status_display?: string;
  returned_date?: string;
  returned_to?: string;
  return_note?: string;
}

export const getLostFoundStatusStyle = (status: LostFoundItem['status'], isDark: boolean) => {
  if (status === 'stored') {
    return {
      bg: isDark ? Palette.gold.subtle : 'rgba(245, 158, 11, 0.12)',
      border: isDark ? Palette.gold.border : 'rgba(245, 158, 11, 0.35)',
      text: isDark ? Palette.gold.light : '#D97706',
      label: 'Đang lưu kho',
      icon: 'archive' as const,
    };
  }
  if (status === 'contacted') {
    return {
      bg: isDark ? Palette.sky.subtle : 'rgba(56, 189, 248, 0.12)',
      border: isDark ? Palette.sky.border : 'rgba(56, 189, 248, 0.35)',
      text: isDark ? Palette.sky.main : '#0284C7',
      label: 'Đã báo khách',
      icon: 'call' as const,
    };
  }
  if (status === 'disposed') {
    return {
      bg: isDark ? 'rgba(148, 163, 184, 0.14)' : '#F1F5F9',
      border: isDark ? 'rgba(148, 163, 184, 0.35)' : '#CBD5E1',
      text: isDark ? '#94A3B8' : '#64748B',
      label: 'Đã thanh lý',
      icon: 'trash-outline' as const,
    };
  }
  return {
    bg: isDark ? Palette.emerald.subtle : 'rgba(16, 185, 129, 0.12)',
    border: isDark ? Palette.emerald.border : 'rgba(16, 185, 129, 0.35)',
    text: isDark ? Palette.emerald.light : '#059669',
    label: 'Đã trao trả',
    icon: 'checkmark-circle' as const,
  };
};

export interface LostFoundCardProps {
  item: LostFoundItem;
  isLoading: boolean;
  canReturn?: boolean;
  onOpenDetail?: (item: LostFoundItem) => void;
  onPreviewImage: (url: string | null) => void;
  onCallPhone: (phone: string) => void;
  onMarkContacted: (item: LostFoundItem) => void;
  onOpenReturn: (item: LostFoundItem) => void;
}

export const LostFoundCard: React.FC<LostFoundCardProps> = React.memo(({
  item,
  isLoading,
  canReturn = true,
  onOpenDetail,
  onCallPhone,
  onMarkContacted,
  onOpenReturn,
}) => {
  const { isDark } = useAppTheme();
  const { apiUrl } = useAuth();
  const resolvedImageUrl = resolveMobileMediaUrl(item.image_url || item.image, apiUrl);
  const isStored = item.status === 'stored';
  const isContacted = item.status === 'contacted';
  const isReturned = item.status === 'returned';
  const isActive = isStored || isContacted;

  const statusObj = getLostFoundStatusStyle(item.status, isDark);
  const foundDateLabel = (() => {
    try {
      const d = new Date(item.found_date);
      if (Number.isNaN(d.getTime())) return '';
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      return `${dd}/${mm}`;
    } catch {
      return '';
    }
  })();

  const rawStorage = (item.storage_location || 'Lễ tân').trim();
  const storageDisplay = /^kho\b/i.test(rawStorage) ? rawStorage : `Kho: ${rawStorage}`;

  const headerLocationText = item.room_number
    ? `P.${item.room_number}${item.location_found && !item.location_found.includes(item.room_number) ? ` • ${item.location_found}` : ''}`
    : (item.location_found || 'Khách sạn');

  return (
    <TouchableOpacity
      activeOpacity={0.86}
      onPress={() => onOpenDetail && onOpenDetail(item)}
      style={[
        styles.card,
        !isDark && {
          backgroundColor: '#FFFFFF',
          borderColor: isStored ? 'rgba(245, 158, 11, 0.35)' : '#E2E8F0',
          shadowColor: '#64748B',
          shadowOffset: { width: 0, height: 1 },
          shadowOpacity: 0.06,
          shadowRadius: 4,
          elevation: 2,
        },
        isActive && isDark && styles.cardStored,
      ]}
    >
      {/* 1. HEADER GỌN: Vị trí / Phòng | Trạng thái */}
      <View style={styles.cardHeader}>
        <View style={[styles.locationTag, !isDark && { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' }]}>
          <Ionicons
            name={item.room_number ? 'bed' : 'location'}
            size={12}
            color="#F59E0B"
            style={{ marginRight: 4 }}
          />
          <Text style={[styles.locationTagText, !isDark && { color: '#0F172A' }]} numberOfLines={1}>
            {headerLocationText}
          </Text>
        </View>

        <View
          style={[
            styles.statusBadge,
            { backgroundColor: statusObj.bg, borderColor: statusObj.border },
          ]}
        >
          <Ionicons name={statusObj.icon} size={11.5} color={statusObj.text} style={{ marginRight: 3 }} />
          <Text style={[styles.statusBadgeText, { color: statusObj.text }]}>{statusObj.label}</Text>
        </View>
      </View>

      {/* 2. VẬT PHẨM + MÃ + KHÁCH LIÊN QUAN */}
      <View style={styles.itemTitleRow}>
        {resolvedImageUrl ? (
          <View style={styles.itemThumbWrapper}>
            <Image
              source={{ uri: resolvedImageUrl }}
              style={styles.itemThumbnail}
              resizeMode="cover"
            />
          </View>
        ) : (
          <View
            style={[
              styles.itemIconBox,
              !isDark && { backgroundColor: 'rgba(245, 158, 11, 0.1)', borderColor: 'rgba(245, 158, 11, 0.25)' },
            ]}
          >
            <Ionicons name="cube" size={19} color="#F59E0B" />
          </View>
        )}

        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.itemName, !isDark && { color: '#0F172A' }]} numberOfLines={1}>
            {item.item_name}
          </Text>
          <View style={styles.subLine}>
            <Text style={[styles.trackingCode, !isDark && { color: '#64748B' }]} numberOfLines={1}>
              #{item.tracking_code}
            </Text>
            {item.guest_name ? (
              <>
                <Text style={styles.dot}>•</Text>
                <Ionicons name="person-outline" size={11} color="#0284C7" style={{ marginRight: 2 }} />
                <Text style={[styles.guestInline, !isDark && { color: '#0284C7' }]} numberOfLines={1}>
                  {item.guest_name}
                </Text>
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

      {/* 3. DẢI TÓM TẮT GỌN: Ngày nhặt + Kho cất giữ + Mô tả 1 dòng / Người nhận */}
      <View style={[styles.summaryStrip, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
        <View style={styles.summaryTopRow}>
          <View style={styles.metaLeft}>
            {foundDateLabel ? (
              <View style={[styles.datePill, !isDark && { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0' }]}>
                <Ionicons name="calendar-outline" size={10.5} color="#0284C7" style={{ marginRight: 3 }} />
                <Text style={[styles.datePillText, !isDark && { color: '#334155' }]}>{foundDateLabel}</Text>
              </View>
            ) : null}
            <Text style={[styles.storageCompact, !isDark && { color: '#475569' }]} numberOfLines={1}>
              {storageDisplay}
            </Text>
          </View>

          {item.finder_name ? (
            <Text style={[styles.finderCompact, !isDark && { color: '#64748B' }]} numberOfLines={1}>
              {item.finder_name}
            </Text>
          ) : null}
        </View>

        {isReturned ? (
          <View style={styles.noteCompactRow}>
            <Ionicons name="shield-checkmark" size={12} color={isDark ? '#34D399' : '#059669'} style={{ marginRight: 4 }} />
            <Text
              style={[styles.noteCompactText, { color: isDark ? '#34D399' : '#047857', fontWeight: '700' }]}
              numberOfLines={1}
            >
              Đã trả: {item.returned_to || 'Khách hàng'}
            </Text>
          </View>
        ) : item.description ? (
          <View style={styles.noteCompactRow}>
            <Ionicons name="document-text-outline" size={11.5} color="#94A3B8" style={{ marginRight: 4 }} />
            <Text style={[styles.noteCompactText, !isDark && { color: '#475569' }]} numberOfLines={1}>
              {item.description}
            </Text>
          </View>
        ) : null}
      </View>

      {/* 4. THANH HÀNH ĐỘNG 1 CHẠM (CHỈ HIỆN CHO ĐỒ CHƯA TRẢ KHI CÓ QUYỀN) */}
      {isActive && canReturn && (
        <View style={styles.quickActionRow}>
          {isStored ? (
            <TouchableOpacity
              style={[
                styles.contactActionBtn,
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
                  <Ionicons name="call-outline" size={13} color="#0284C7" style={{ marginRight: 4 }} />
                  <Text style={[styles.contactActionBtnText, !isDark && { color: '#0284C7' }]}>Đã gọi</Text>
                </>
              )}
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={styles.returnActionBtn}
            onPress={() => onOpenReturn(item)}
            activeOpacity={0.8}
          >
            <Ionicons name="hand-left" size={14} color="#0A0F1D" style={{ marginRight: 5 }} />
            <Text style={styles.returnActionBtnText} numberOfLines={1}>BÀN GIAO TRẢ KHÁCH</Text>
          </TouchableOpacity>

          {item.guest_phone ? (
            <TouchableOpacity
              style={[
                styles.iconCallBtn,
                {
                  backgroundColor: isDark ? 'rgba(16, 185, 129, 0.14)' : '#ECFDF5',
                  borderColor: isDark ? 'rgba(16, 185, 129, 0.35)' : '#A7F3D0',
                },
              ]}
              onPress={() => onCallPhone(item.guest_phone)}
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
  cardStored: {
    borderColor: 'rgba(245, 158, 11, 0.32)',
    backgroundColor: '#13192B',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  locationTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
    flexShrink: 1,
  },
  locationTagText: {
    color: '#F8FAFC',
    fontSize: 11.5,
    fontWeight: '800',
    flexShrink: 1,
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
  itemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  itemThumbWrapper: {
    marginRight: 10,
  },
  itemThumbnail: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  itemIconBox: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.25)',
  },
  itemName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  subLine: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  trackingCode: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
  },
  dot: {
    color: '#64748B',
    marginHorizontal: 4,
    fontSize: 10.5,
  },
  guestInline: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#38BDF8',
    flexShrink: 1,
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
  metaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  datePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1F2937',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  datePillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#CBD5E1',
  },
  storageCompact: {
    fontSize: 11,
    fontWeight: '600',
    color: '#CBD5E1',
    flexShrink: 1,
  },
  finderCompact: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#94A3B8',
    maxWidth: '34%',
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
  contactActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    paddingHorizontal: 11,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
  },
  contactActionBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#38BDF8',
  },
  returnActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F59E0B',
    height: 38,
    borderRadius: 10,
    paddingHorizontal: 10,
  },
  returnActionBtnText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: '#0A0F1D',
    letterSpacing: 0.25,
  },
  iconCallBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
