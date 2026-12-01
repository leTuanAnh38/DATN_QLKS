import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  FlatList,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { safeOpenUrl } from '../../utils/linking';
import * as Haptics from 'expo-haptics';
import { styles } from './styles';
import {
  BookingListViewProps,
  getStatusBadge,
  getLocalIsoDate,
  formatBookingDateShort,
  calcBookingNights,
} from './types';

export default function BookingListView({
  bookings,
  loading,
  refreshing = false,
  onRefresh,
  isDark,
  onSelectGuest,
}: BookingListViewProps) {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [todayFilter, setTodayFilter] = useState<'all' | 'arrivals' | 'departures'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(15);
  const [loadingMore, setLoadingMore] = useState(false);

  const todayIso = useMemo(() => getLocalIsoDate(), []);

  // Quick stats
  const stats = useMemo(() => {
    const total = bookings.length;
    const checkedIn = bookings.filter((b) => b.status === 'checked_in').length;
    const confirmed = bookings.filter((b) => b.status === 'confirmed').length;
    const completed = bookings.filter((b) => b.status === 'completed' || b.status === 'checked_out').length;
    const arrivalsToday = bookings.filter(
      (b) =>
        String(b.check_in_date || '').slice(0, 10) === todayIso &&
        !['cancelled', 'no_show', 'completed', 'checked_out'].includes(b.status)
    ).length;
    const departuresToday = bookings.filter(
      (b) =>
        String(b.check_out_date || '').slice(0, 10) === todayIso &&
        b.status === 'checked_in'
    ).length;
    return { total, checkedIn, confirmed, completed, arrivalsToday, departuresToday };
  }, [bookings, todayIso]);

  // Filtered & PMS-prioritized List
  const filteredBookings = useMemo(() => {
    const filtered = bookings.filter((b) => {
      // 0. Today Arrivals / Departures Filter
      if (todayFilter === 'arrivals') {
        if (
          String(b.check_in_date || '').slice(0, 10) !== todayIso ||
          ['cancelled', 'no_show', 'completed', 'checked_out'].includes(b.status)
        ) {
          return false;
        }
      } else if (todayFilter === 'departures') {
        if (String(b.check_out_date || '').slice(0, 10) !== todayIso || b.status !== 'checked_in') {
          return false;
        }
      }

      // 1. Status Filter
      if (statusFilter !== 'all') {
        if (statusFilter === 'completed') {
          if (b.status !== 'completed' && b.status !== 'checked_out') return false;
        } else if (b.status !== statusFilter) {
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
  }, [bookings, statusFilter, todayFilter, todayIso, searchQuery]);

  useEffect(() => {
    setVisibleCount(15);
  }, [statusFilter, todayFilter, searchQuery]);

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
      {/* KPI Filter Bar */}
      <View style={styles.kpiRow}>
        {[
          { key: 'all', label: 'Tất cả', count: stats.total, color: '#F8FAFC' },
          { key: 'checked_in', label: 'Đang ở', count: stats.checkedIn, color: '#34D399' },
          { key: 'confirmed', label: 'Sắp nhận', count: stats.confirmed, color: '#F59E0B' },
          { key: 'completed', label: 'Đã trả', count: stats.completed, color: '#94A3B8' },
        ].map((item) => {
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
            >
              <Text
                style={[
                  styles.kpiNumber,
                  { color: isSelected ? '#F59E0B' : (!isDark && item.color === '#F8FAFC' ? '#0F172A' : item.color) },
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
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Quick Today Arrivals / Departures Strip */}
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
        {[
          {
            key: 'arrivals' as const,
            label: `Nhận hôm nay (${stats.arrivalsToday})`,
            icon: 'enter-outline' as const,
            accent: '#38BDF8',
          },
          {
            key: 'departures' as const,
            label: `Trả hôm nay (${stats.departuresToday})`,
            icon: 'exit-outline' as const,
            accent: '#F59E0B',
          },
        ].map((chip) => {
          const active = todayFilter === chip.key;
          return (
            <TouchableOpacity
              key={chip.key}
              onPress={() => {
                Haptics.selectionAsync();
                setTodayFilter((prev) => (prev === chip.key ? 'all' : chip.key));
              }}
              activeOpacity={0.75}
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                paddingVertical: 7,
                paddingHorizontal: 10,
                borderRadius: 10,
                borderWidth: 1,
                backgroundColor: active
                  ? `${chip.accent}24`
                  : isDark
                    ? '#111827'
                    : '#F8FAFC',
                borderColor: active ? chip.accent : isDark ? '#1F2937' : '#E2E8F0',
              }}
            >
              <Ionicons
                name={chip.icon}
                size={13}
                color={active ? chip.accent : isDark ? '#94A3B8' : '#64748B'}
              />
              <Text
                style={{
                  fontSize: 11.5,
                  fontWeight: '800',
                  color: active
                    ? chip.accent === '#F59E0B'
                      ? isDark
                        ? '#FBBF24'
                        : '#B45309'
                      : isDark
                        ? '#38BDF8'
                        : '#0284C7'
                    : isDark
                      ? '#CBD5E1'
                      : '#475569',
                }}
                numberOfLines={1}
              >
                {chip.label}
              </Text>
            </TouchableOpacity>
          );
        })}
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
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor="#F59E0B"
                colors={['#F59E0B']}
                progressBackgroundColor={isDark ? '#1E293B' : '#FFFFFF'}
              />
            ) : undefined
          }
          renderItem={({ item: b }) => {
            const badge = getStatusBadge(b.status);
            const grandTotal = b.grand_total_amount || b.total_amount;
            const priceFormatted = grandTotal
              ? `${parseInt(grandTotal, 10).toLocaleString('vi-VN')} đ`
              : '—';
            const guestId =
              (typeof b.guest === 'object' && b.guest !== null ? b.guest.id : b.guest) ||
              b.guest_id ||
              null;
            const nights = b.nights || calcBookingNights(b.check_in_date, b.check_out_date);
            const isArrivingToday =
              String(b.check_in_date || '').slice(0, 10) === todayIso &&
              !['cancelled', 'no_show', 'completed', 'checked_out'].includes(b.status);
            const isDepartingToday =
              String(b.check_out_date || '').slice(0, 10) === todayIso &&
              b.status === 'checked_in';
            const pStatus = String(b.payment_status || '').toUpperCase();
            const isPaid = Boolean(
              b.is_paid === true ||
                pStatus === 'PAID' ||
                pStatus === 'COMPLETED' ||
                b.status === 'completed' ||
                b.status === 'checked_out' ||
                b.status === 'paid'
            );
            const isCancelled = b.status === 'cancelled' || b.status === 'no_show';
            const adults = b.num_adults || b.adults || 1;
            const children = b.num_children || b.children || 0;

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
                  <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4, flex: 1, marginRight: 6 }}>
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
                    {isArrivingToday && (
                      <View
                        style={{
                          paddingHorizontal: 6,
                          paddingVertical: 1.5,
                          borderRadius: 6,
                          backgroundColor: 'rgba(56, 189, 248, 0.16)',
                        }}
                      >
                        <Text style={{ fontSize: 9.5, fontWeight: '800', color: isDark ? '#38BDF8' : '#0284C7' }}>
                          Đến hôm nay
                        </Text>
                      </View>
                    )}
                    {isDepartingToday && (
                      <View
                        style={{
                          paddingHorizontal: 6,
                          paddingVertical: 1.5,
                          borderRadius: 6,
                          backgroundColor: 'rgba(245, 158, 11, 0.2)',
                        }}
                      >
                        <Text style={{ fontSize: 9.5, fontWeight: '800', color: isDark ? '#FBBF24' : '#B45309' }}>
                          Trả hôm nay
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={[styles.statusBadge, { backgroundColor: badge.bg, borderColor: badge.border }]}>
                    <Text style={[styles.statusBadgeText, { color: badge.text }]}>
                      {b.status_display || badge.label}
                    </Text>
                  </View>
                </View>

                {/* Room & Category + Group tag */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <Text style={[styles.roomNameText, { flex: 1 }, !isDark && { color: '#0F172A' }]} numberOfLines={1}>
                    {b.room_name || b.category_name || 'Phòng tiêu chuẩn'}
                  </Text>
                  {b.group_name ? (
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingHorizontal: 6,
                        paddingVertical: 2,
                        borderRadius: 6,
                        backgroundColor: 'rgba(245, 158, 11, 0.14)',
                        maxWidth: 130,
                      }}
                    >
                      <Ionicons name="people" size={10} color="#D97706" style={{ marginRight: 3 }} />
                      <Text style={{ fontSize: 10, fontWeight: '800', color: isDark ? '#FBBF24' : '#B45309' }} numberOfLines={1}>
                        {b.group_name}
                      </Text>
                    </View>
                  ) : null}
                </View>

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

                {/* Stay Dates + Guest Count */}
                <View style={[styles.dateRow, { justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Ionicons name="calendar-outline" size={13} color={isDark ? '#94A3B8' : '#64748B'} style={{ marginRight: 6 }} />
                    <Text style={[styles.dateText, !isDark && { color: '#334155', fontWeight: '600' }]}>
                      {formatBookingDateShort(b.check_in_date, true)} → {formatBookingDateShort(b.check_out_date, true)}
                      {nights ? ` (${nights} đêm)` : ''}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 11, fontWeight: '600', color: isDark ? '#94A3B8' : '#64748B' }}>
                    {adults} NL{children > 0 ? ` • ${children} TE` : ''}
                  </Text>
                </View>

                {/* Bottom Row: Total amount + Payment pill + Quick CRM shortcut */}
                <View style={[styles.bottomCardRow, !isDark && { borderTopColor: '#E2E8F0' }]}>
                  <View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={[styles.priceLabel, !isDark && { color: '#64748B' }]}>Tổng tiền:</Text>
                      {!isCancelled && (
                        <View
                          style={{
                            paddingHorizontal: 6,
                            paddingVertical: 1,
                            borderRadius: 6,
                            backgroundColor: isPaid
                              ? 'rgba(16, 185, 129, 0.14)'
                              : 'rgba(245, 158, 11, 0.14)',
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 9.5,
                              fontWeight: '800',
                              color: isPaid ? '#10B981' : isDark ? '#FBBF24' : '#B45309',
                            }}
                          >
                            {isPaid ? 'Đã thanh toán' : 'Chờ thanh toán'}
                          </Text>
                        </View>
                      )}
                    </View>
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

