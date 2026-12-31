import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  FlatList,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { safeOpenUrl } from '../../utils/linking';
import * as Haptics from 'expo-haptics';
import { styles } from './styles';
import {
  BookingListViewProps,
  getBookingStatusBucket,
  getStatusBadge,
  formatBookingDate,
} from './types';

export default function BookingListView({
  bookings,
  loading,
  isDark,
  onSelectGuest,
}: BookingListViewProps) {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(15);
  const [loadingMore, setLoadingMore] = useState(false);

  // Quick stats (tổng các nhóm trạng thái luôn khớp 100% với Tất cả)
  const stats = useMemo(() => {
    const counts = {
      total: bookings.length,
      checked_in: 0,
      confirmed: 0,
      pending: 0,
      completed: 0,
      cancelled: 0,
      other: 0,
    };
    bookings.forEach((b) => {
      const bucket = getBookingStatusBucket(b.status);
      counts[bucket] += 1;
    });
    return counts;
  }, [bookings]);

  const filterCards = useMemo(() => {
    const items = [
      { key: 'all', label: 'Tất cả', count: stats.total, color: isDark ? '#F8FAFC' : '#0F172A' },
      { key: 'checked_in', label: 'Đang ở', count: stats.checked_in, color: isDark ? '#34D399' : '#059669' },
      { key: 'confirmed', label: 'Sắp nhận', count: stats.confirmed, color: isDark ? '#F59E0B' : '#D97706' },
    ];
    if (stats.pending > 0) {
      items.push({ key: 'pending', label: 'Chờ xác nhận', count: stats.pending, color: isDark ? '#38BDF8' : '#0284C7' });
    }
    items.push({ key: 'completed', label: 'Hoàn tất', count: stats.completed, color: isDark ? '#94A3B8' : '#475569' });
    if (stats.cancelled > 0) {
      items.push({ key: 'cancelled', label: 'Đã hủy', count: stats.cancelled, color: isDark ? '#F87171' : '#DC2626' });
    }
    if (stats.other > 0) {
      items.push({ key: 'other', label: 'Khác', count: stats.other, color: isDark ? '#CBD5E1' : '#64748B' });
    }
    return items;
  }, [stats, isDark]);

  // Filtered & PMS-prioritized List
  const filteredBookings = useMemo(() => {
    const filtered = bookings.filter((b) => {
      // 1. Status Filter (khớp 100% với bucket thống kê ở trên)
      if (statusFilter !== 'all') {
        if (getBookingStatusBucket(b.status) !== statusFilter) {
          return false;
        }
      }

      // 2. Search
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const code = (b.booking_code || '').toLowerCase();
        const name = (b.guest_name || b.guest?.full_name || '').toLowerCase();
        const phone = (b.guest_phone || b.guest?.phone_number || '');
        const room = String(b.room_number || '');
        if (!code.includes(q) && !name.includes(q) && !phone.includes(q) && !room.includes(q)) {
          return false;
        }
      }

      return true;
    });

    const getPriority = (status: string) => {
      if (status === 'pending' || status === 'paid' || status === 'PAID') return 1;
      if (status === 'confirmed') return 2;
      if (status === 'checked_in') return 3;
      if (status === 'checked_out' || status === 'completed') return 4;
      return 5;
    };
    const getDateMs = (str?: string, fallback = Number.MAX_SAFE_INTEGER) => {
      if (!str) return fallback;
      const t = new Date(str).getTime();
      return Number.isNaN(t) ? fallback : t;
    };

    // Đồng bộ luồng PMS với Web Admin: Chờ duyệt -> Sắp nhận (+check_in) -> Đang ở (+check_out) -> Đã trả -> Đã hủy
    return filtered.sort((a, b) => {
      const pA = getPriority(a.status);
      const pB = getPriority(b.status);
      if (pA !== pB) return pA - pB;

      if (pA === 2) {
        const ciDiff = getDateMs(a.check_in_date) - getDateMs(b.check_in_date);
        if (ciDiff !== 0) return ciDiff;
      } else if (pA === 3) {
        const coDiff = getDateMs(a.check_out_date) - getDateMs(b.check_out_date);
        if (coDiff !== 0) return coDiff;
      }
      return getDateMs(b.created_at, 0) - getDateMs(a.created_at, 0);
    });
  }, [bookings, statusFilter, searchQuery]);

  useEffect(() => {
    setVisibleCount(15);
  }, [statusFilter, searchQuery]);

  const displayedBookings = useMemo(() => {
    return filteredBookings.slice(0, visibleCount);
  }, [filteredBookings, visibleCount]);

  const handleLoadMore = () => {
    if (loadingMore || visibleCount >= filteredBookings.length) return;
    setLoadingMore(true);
    setTimeout(() => {
      setVisibleCount((prev) => Math.min(prev + 15, filteredBookings.length));
      setLoadingMore(false);
    }, 250);
  };

  const renderFooter = () => {
    if (filteredBookings.length <= 15) return <View style={{ height: 20 }} />;
    if (loadingMore) {
      return (
        <View style={styles.loadMoreFooter}>
          <ActivityIndicator size="small" color="#F59E0B" />
          <Text style={styles.loadMoreText}>Đang tải thêm đơn đặt phòng cũ...</Text>
        </View>
      );
    }
    if (visibleCount >= filteredBookings.length) {
      return (
        <View style={styles.endOfListFooter}>
          <Ionicons name="checkmark-circle-outline" size={15} color="#64748B" style={{ marginRight: 6 }} />
          <Text style={styles.endOfListText}>Đã hiển thị toàn bộ {filteredBookings.length} đơn đặt phòng</Text>
        </View>
      );
    }
    return (
      <View style={styles.endOfListFooter}>
        <Text style={styles.loadMoreHintText}>
          Đang xem {visibleCount}/{filteredBookings.length} đơn • Cuộn xuống để xem thêm
        </Text>
      </View>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      {/* KPI Filter Bar (cuộn ngang mượt, tổng số lượng luôn khớp 100% với Tất cả) */}
      <View style={{ flexShrink: 0, marginBottom: 10 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.kpiScroll}
          contentContainerStyle={styles.kpiRow}
        >
          {filterCards.map((item) => {
            const isSelected = statusFilter === item.key;
            return (
              <TouchableOpacity
                key={item.key}
                style={[
                  styles.kpiCard,
                  !isDark && !isSelected && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
                  isSelected && styles.kpiCardActive,
                ]}
                onPress={() => {
                  setStatusFilter(item.key);
                  Haptics.selectionAsync();
                }}
                activeOpacity={0.75}
              >
                <Text
                  style={[
                    styles.kpiNumber,
                    { color: isSelected ? (isDark ? '#F59E0B' : '#D97706') : item.color },
                  ]}
                >
                  {item.count}
                </Text>
                <Text
                  style={[
                    styles.kpiLabel,
                    !isDark && !isSelected && { color: '#64748B' },
                    isSelected && styles.kpiLabelActive,
                  ]}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Search Box */}
      <View
        style={[
          styles.searchBox,
          !isDark && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1' },
        ]}
      >
        <Ionicons name="search-outline" size={17} color={isDark ? '#64748B' : '#94A3B8'} style={{ marginRight: 8 }} />
        <TextInput
          style={[styles.searchInput, !isDark && { color: '#0F172A' }]}
          placeholder="Tìm mã đặt phòng, tên khách, số phòng, SĐT..."
          placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        {searchQuery ? (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <Ionicons name="close-circle" size={16} color={isDark ? '#94A3B8' : '#64748B'} />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* List */}
      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#F59E0B" />
          <Text style={[styles.loadingText, !isDark && { color: '#64748B' }]}>Đang tải danh sách đặt phòng...</Text>
        </View>
      ) : filteredBookings.length === 0 ? (
        <View style={styles.centerBox}>
          <Ionicons name="document-text-outline" size={48} color={isDark ? '#475569' : '#CBD5E1'} />
          <Text style={[styles.emptyText, !isDark && { color: '#64748B' }]}>Không tìm thấy đơn đặt phòng phù hợp</Text>
        </View>
      ) : (
        <FlatList
          data={displayedBookings}
          keyExtractor={(b) => String(b.id || b.booking_code)}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 25 }}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.2}
          ListFooterComponent={renderFooter}
          renderItem={({ item: b }) => {
            const badge = getStatusBadge(b.status, isDark);
            const grandTotal = b.grand_total_amount || b.total_amount;
            const priceFormatted = grandTotal
              ? `${parseInt(grandTotal, 10).toLocaleString('vi-VN')} đ`
              : '—';
            const guestId =
              (typeof b.guest === 'object' && b.guest !== null ? b.guest.id : b.guest) ||
              b.guest_id ||
              null;

            return (
              <View
                key={b.id || b.booking_code}
                style={[
                  styles.bookingCard,
                  !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
                ]}
              >
                {/* Top Card Line */}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={[styles.bookingCode, !isDark && { color: '#0284C7' }]}>#{b.booking_code}</Text>
                    {b.room_number ? (
                      <View
                        style={[
                          styles.roomBadge,
                          !isDark && { backgroundColor: 'rgba(2, 132, 199, 0.12)' },
                        ]}
                      >
                        <Text style={[styles.roomBadgeText, !isDark && { color: '#0284C7' }]}>P.{b.room_number}</Text>
                      </View>
                    ) : (
                      <View style={[styles.roomBadge, { backgroundColor: 'rgba(239, 68, 68, 0.15)' }]}>
                        <Text style={[styles.roomBadgeText, { color: '#DC2626' }]}>Chưa xếp</Text>
                      </View>
                    )}
                  </View>

                  <View style={[styles.statusBadge, { backgroundColor: badge.bg, borderColor: badge.border }]}>
                    <Text style={[styles.statusBadgeText, { color: badge.text }]}>
                      {badge.label}
                    </Text>
                  </View>
                </View>

                {/* Room & Category */}
                <Text style={[styles.roomNameText, !isDark && { color: '#0F172A' }]}>
                  {b.room_name || b.category_name || 'Phòng tiêu chuẩn'}
                </Text>

                {/* Guest Info Row */}
                <View style={styles.guestRow}>
                  <Ionicons name="person" size={14} color="#0284C7" style={{ marginRight: 6 }} />
                  <Text style={[styles.guestNameText, !isDark && { color: '#0284C7' }]}>{b.guest_name || 'Khách vãng lai'}</Text>
                  {b.guest_phone ? (
                    <TouchableOpacity
                      style={styles.phonePill}
                      onPress={() => safeOpenUrl(`tel:${b.guest_phone}`, 'Thiết bị không hỗ trợ thực hiện cuộc gọi.')}
                    >
                      <Ionicons name="call" size={12} color="#059669" style={{ marginRight: 4 }} />
                      <Text style={styles.phonePillText}>{b.guest_phone}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                {/* Stay Dates */}
                <View style={styles.dateRow}>
                  <Ionicons name="calendar-outline" size={13} color={isDark ? '#94A3B8' : '#64748B'} style={{ marginRight: 6 }} />
                  <Text style={[styles.dateText, !isDark && { color: '#64748B' }]}>
                    {formatBookingDate(b.check_in_date)} → {formatBookingDate(b.check_out_date)}
                  </Text>
                </View>

                {/* Bottom Row: Total amount & Quick CRM shortcut */}
                <View style={[styles.bottomCardRow, !isDark && { borderTopColor: '#E2E8F0' }]}>
                  <View>
                    <Text style={[styles.priceLabel, !isDark && { color: '#64748B' }]}>Tổng tiền:</Text>
                    <Text style={[styles.priceValue, !isDark && { color: '#059669' }]}>{priceFormatted}</Text>
                  </View>

                  {guestId && onSelectGuest ? (
                    <TouchableOpacity
                      style={styles.crmShortcutBtn}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        onSelectGuest(guestId);
                      }}
                    >
                      <Ionicons name="person-circle-outline" size={15} color="#D97706" />
                      <Text style={[styles.crmShortcutText, !isDark && { color: '#B45309' }]}>Hồ sơ CRM</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

