import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Image,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import apiClient from '../../api/client';
import { useAppTheme } from '../../contexts/ThemeContext';
import { isTransportService } from '../services/serviceHelpers';
import { getVehicleImage } from './TransportCard';

interface SelectableBooking {
  bookingId: number;
  bookingCode: string;
  guestName: string;
  roomLabel: string;
  statusTag: 'occupied' | 'confirmed' | 'paid';
  checkInDate?: string;
  checkOutDate?: string;
}

const formatIsoDateLocal = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const normalizeDatePrefix = (raw?: string | null): string => {
  if (!raw) return '';
  const m = String(raw).match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
};

export interface CreateTransportModalProps {
  visible: boolean;
  isDark?: boolean;
  initialBookingId?: number | null;
  onClose: () => void;
  onSuccess: () => void;
}

export const CreateTransportModal: React.FC<CreateTransportModalProps> = ({
  visible,
  isDark = true,
  initialBookingId = null,
  onClose,
  onSuccess,
}) => {
  const insets = useSafeAreaInsets();
  const { hotelName } = useAppTheme();
  const defaultLobby = `Sảnh ${hotelName || 'TA Luxury Hotel'}`;
  const [selectableBookings, setSelectableBookings] = useState<SelectableBooking[]>([]);
  const [selectedBooking, setSelectedBooking] = useState<SelectableBooking | null>(null);
  const [transportServices, setTransportServices] = useState<any[]>([]);
  const [selectedService, setSelectedService] = useState<any | null>(null);
  const [tripType, setTripType] = useState<'pickup' | 'dropoff' | 'round_trip'>('pickup');
  const [pickupLocation, setPickupLocation] = useState('Sân bay quốc tế Đà Nẵng');
  const [dropoffLocation, setDropoffLocation] = useState(defaultLobby);
  const [flightCode, setFlightCode] = useState('');
  const [pickupDate, setPickupDate] = useState(() => formatIsoDateLocal(new Date()));
  const [pickupTime, setPickupTime] = useState('14:00');
  const [passengerCount, setPassengerCount] = useState(2);
  const [luggage, setLuggage] = useState('');
  const [note, setNote] = useState('');
  const [loadingModalData, setLoadingModalData] = useState(false);
  const [submittingBooking, setSubmittingBooking] = useState(false);

  const fetchModalData = async () => {
    setLoadingModalData(true);
    try {
      const [resRooms, resConfirmed, resPaid, resServices] = await Promise.all([
        apiClient.get('/rooms/admin/rooms/'),
        apiClient.get('/bookings/?status=confirmed&no_page=true').catch(() => ({ data: [] })),
        apiClient.get('/bookings/?status=paid&no_page=true').catch(() => ({ data: [] })),
        apiClient.get('/services/items/?all=true'),
      ]);

      const rList = resRooms.data.results || resRooms.data.rooms || resRooms.data.data || resRooms.data || [];
      const bMap = new Map<number, SelectableBooking>();

      (Array.isArray(rList) ? rList : [])
        .filter((r: any) => r.status === 'occupied' && r.current_booking?.id)
        .forEach((r: any) => {
          bMap.set(r.current_booking.id, {
            bookingId: r.current_booking.id,
            bookingCode: r.current_booking.booking_code || '',
            guestName: r.current_booking.guest_name || 'Khách lưu trú',
            roomLabel: `P.${r.room_number}`,
            statusTag: 'occupied',
            checkInDate: normalizeDatePrefix(r.current_booking.check_in_date),
            checkOutDate: normalizeDatePrefix(r.current_booking.check_out_date),
          });
        });

      const extractBookings = (res: any) =>
        res?.data?.results || res?.data?.bookings || res?.data?.data || res?.data || [];

      const upcomingList = [
        ...(Array.isArray(extractBookings(resConfirmed)) ? extractBookings(resConfirmed) : []),
        ...(Array.isArray(extractBookings(resPaid)) ? extractBookings(resPaid) : []),
      ];

      upcomingList
        .filter((b: any) => b?.id && ['confirmed', 'paid', 'PAID'].includes(b.status) && !bMap.has(b.id))
        .forEach((b: any) => {
          const isPaid = String(b.status).toLowerCase() === 'paid';
          bMap.set(b.id, {
            bookingId: b.id,
            bookingCode: b.booking_code || '',
            guestName: b.guest_name || b.guest_full_name || 'Khách sắp đến',
            roomLabel: b.room_number ? `P.${b.room_number}` : isPaid ? 'Đã TT' : 'Sắp đến',
            statusTag: isPaid ? 'paid' : 'confirmed',
            checkInDate: normalizeDatePrefix(b.check_in_date),
            checkOutDate: normalizeDatePrefix(b.check_out_date),
          });
        });

      const combined = Array.from(bMap.values());
      setSelectableBookings(combined);
      const preselected = initialBookingId
        ? combined.find((b) => Number(b.bookingId) === Number(initialBookingId))
        : null;
      const chosen = preselected || (combined.length > 0 ? combined[0] : null);
      setSelectedBooking(chosen);
      if (chosen?.checkInDate && chosen.statusTag !== 'occupied') {
        setPickupDate(chosen.checkInDate);
      }

      const sList = resServices.data.results || resServices.data.items || resServices.data.data || resServices.data || [];
      const activeList = (Array.isArray(sList) ? sList : []).filter((s: any) => s.is_active !== false);
      const trans = activeList.filter((s: any) => isTransportService(s));
      setTransportServices(trans.length > 0 ? trans : activeList.slice(0, 3));
      if (trans.length > 0) {
        setSelectedService(trans[0]);
      } else if (activeList.length > 0) {
        setSelectedService(activeList[0]);
      }
    } catch (e) {
      console.warn('Lỗi tải dữ liệu đặt xe:', e);
      Alert.alert('Lỗi', 'Không thể tải danh sách khách hoặc dịch vụ xe.');
    } finally {
      setLoadingModalData(false);
    }
  };

  useEffect(() => {
    if (visible) {
      setTripType('pickup');
      setPickupLocation('Sân bay quốc tế Đà Nẵng');
      setDropoffLocation(defaultLobby);
      setFlightCode('');
      setPickupDate(formatIsoDateLocal(new Date()));
      setPickupTime('14:00');
      setPassengerCount(2);
      setLuggage('');
      setNote('');
      fetchModalData();
    }
  }, [visible, defaultLobby, initialBookingId]);

  const handleSelectTripType = (nextType: 'pickup' | 'dropoff' | 'round_trip') => {
    setTripType(nextType);
    Haptics.selectionAsync();
    if (nextType === 'dropoff') {
      setPickupLocation(defaultLobby);
      setDropoffLocation('Sân bay quốc tế Đà Nẵng');
      if (selectedBooking?.checkOutDate) setPickupDate(selectedBooking.checkOutDate);
      setPickupTime('11:00');
    } else {
      setPickupLocation('Sân bay quốc tế Đà Nẵng');
      setDropoffLocation(defaultLobby);
      if (selectedBooking?.checkInDate && selectedBooking.statusTag !== 'occupied') {
        setPickupDate(selectedBooking.checkInDate);
      }
      setPickupTime('14:00');
    }
  };

  const submitTransportBooking = async () => {
    if (!selectedBooking) {
      Alert.alert('Chưa chọn khách', 'Vui lòng chọn đơn đặt phòng của khách đang ở hoặc sắp đến để điều xe.');
      return;
    }
    if (!selectedService) {
      Alert.alert('Chưa chọn xe', 'Vui lòng chọn loại xe đưa đón.');
      return;
    }
    if (!pickupLocation.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập điểm đón khách.');
      return;
    }
    if (!dropoffLocation.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập điểm đến / trả khách.');
      return;
    }

    setSubmittingBooking(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const bookingId = selectedBooking.bookingId;
    const pickupCombined =
      dropoffLocation.trim() && dropoffLocation.trim() !== pickupLocation.trim()
        ? `${pickupLocation.trim()} → ${dropoffLocation.trim()}`
        : pickupLocation.trim();

    const transportInfoPayload: Record<string, any> = {
      trip_type: tripType,
      pickup_location: pickupCombined,
      passengers: passengerCount,
    };
    if (flightCode.trim()) {
      transportInfoPayload.flight_code = flightCode.trim().toUpperCase();
    }
    if (luggage.trim()) {
      transportInfoPayload.luggage = luggage.trim();
    }

    try {
      const payload: any = {
        booking: bookingId,
        service_id: selectedService.id,
        quantity: 1,
        note: note.trim(),
        transport_info: transportInfoPayload,
      };

      if (pickupTime.trim()) {
        const timeMatch = pickupTime.trim().match(/^(\d{1,2})[:hH](\d{2})?$/);
        if (timeMatch) {
          const hours = parseInt(timeMatch[1], 10);
          const minutes = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
          if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
            const dateMatch = pickupDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
            const target = dateMatch
              ? new Date(
                  parseInt(dateMatch[1], 10),
                  parseInt(dateMatch[2], 10) - 1,
                  parseInt(dateMatch[3], 10),
                  hours,
                  minutes,
                  0,
                  0
                )
              : new Date();
            if (!dateMatch) {
              target.setHours(hours, minutes, 0, 0);
              if (target.getTime() < Date.now() - 30 * 60 * 1000) {
                target.setDate(target.getDate() + 1);
              }
            }
            payload.is_scheduled = true;
            payload.request_time = target.toISOString();
          }
        }
      }

      const res = await apiClient.post('/services/requests/', payload);

      if (res.data.success || res.data.id) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert(
          'Đặt xe thành công',
          `Đã tạo cuốc xe đưa đón cho ${selectedBooking.roomLabel} (${selectedBooking.guestName})!\nTài xế sẽ nhận được thông báo ngay lập tức.`
        );
        onClose();
        onSuccess();
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Không thể tạo yêu cầu đặt xe.';
      Alert.alert('Lỗi', msg);
    } finally {
      setSubmittingBooking(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.modalOverlay}
      >
        <View
          style={[
            styles.modalContent,
            !isDark && {
              backgroundColor: '#FFFFFF',
              borderTopColor: '#E2E8F0',
              shadowColor: '#64748B',
            },
          ]}
        >
          {/* Modal Header */}
          <View style={[styles.modalHeaderRow, !isDark && { borderBottomColor: '#F1F5F9' }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.modalTitle, !isDark && { color: '#0F172A' }]}>Đặt Xe Đưa Đón</Text>
              <Text style={[styles.modalSubtitle, !isDark && { color: '#64748B' }]}>
                Điều xe đưa đón sân bay, ga tàu hoặc tham quan cho khách
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.modalCloseBtn, !isDark && { backgroundColor: '#F1F5F9' }]}
              onPress={onClose}
              activeOpacity={0.7}
            >
              <Ionicons name="close" size={20} color={isDark ? '#94A3B8' : '#475569'} />
            </TouchableOpacity>
          </View>

          {loadingModalData ? (
            <View style={styles.modalLoadingBox}>
              <ActivityIndicator size="large" color="#F59E0B" />
              <Text style={[styles.modalLoadingText, !isDark && { color: '#64748B' }]}>
                Đang tải danh sách khách & dịch vụ xe...
              </Text>
            </View>
          ) : (
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: Math.max(24, insets.bottom + 14) }}
            >
              {/* BƯỚC 1: CHỌN KHÁCH ĐANG Ở HOẶC SẮP ĐẾN */}
              <Text style={[styles.formSectionLabel, !isDark && { color: '#B45309' }]}>
                1. CHỌN KHÁCH ĐANG Ở / SẮP ĐẾN (*)
              </Text>
              {selectableBookings.length === 0 ? (
                <View style={styles.warningBox}>
                  <Ionicons name="alert-circle" size={16} color="#F59E0B" style={{ marginRight: 6 }} />
                  <Text style={styles.warningText}>Hiện không có đơn đặt phòng đang ở hoặc sắp đến.</Text>
                </View>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.roomSelectScroll}
                  style={{ flexGrow: 0, marginBottom: 14 }}
                >
                  {selectableBookings.map((bk) => {
                    const isSel = selectedBooking?.bookingId === bk.bookingId;
                    return (
                      <TouchableOpacity
                        key={bk.bookingId}
                        style={[
                          styles.roomSelectCard,
                          !isDark && !isSel && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
                          isSel && styles.roomSelectCardActive,
                        ]}
                        onPress={() => {
                          setSelectedBooking(bk);
                          if (tripType === 'dropoff' && bk.checkOutDate) {
                            setPickupDate(bk.checkOutDate);
                          } else if (bk.checkInDate && bk.statusTag !== 'occupied') {
                            setPickupDate(bk.checkInDate);
                          }
                          Haptics.selectionAsync();
                        }}
                        activeOpacity={0.7}
                      >
                        <View style={styles.roomSelectTop}>
                          <Text
                            style={[
                              styles.roomSelectNum,
                              !isDark && !isSel && { color: '#0F172A' },
                              isSel && { color: '#0A0F1D' },
                            ]}
                          >
                            {bk.roomLabel}
                          </Text>
                          {bk.bookingCode ? (
                            <Text
                              style={[
                                styles.roomSelectCode,
                                isSel && { color: '#0A0F1D', backgroundColor: 'rgba(0,0,0,0.15)' },
                              ]}
                            >
                              #{bk.bookingCode}
                            </Text>
                          ) : null}
                        </View>
                        <Text
                          style={[
                            styles.roomSelectGuest,
                            !isDark && !isSel && { color: '#64748B' },
                            isSel && { color: '#0A0F1D', fontWeight: '900' },
                          ]}
                          numberOfLines={1}
                        >
                          {bk.statusTag !== 'occupied' ? '✈ ' : ''}
                          {bk.guestName}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              )}

              {/* BƯỚC 2: CHỌN DỊCH VỤ XE / GÓI ĐƯA ĐÓN */}
              <Text style={[styles.formSectionLabel, !isDark && { color: '#B45309' }]}>
                2. CHỌN LOẠI XE / DỊCH VỤ ĐƯA ĐÓN (*)
              </Text>
              <View style={styles.serviceSelectWrapper}>
                {transportServices.map((svc) => {
                  const isSel = selectedService?.id === svc.id;
                  const priceFmt = svc.price ? `${parseInt(svc.price, 10).toLocaleString('vi-VN')} đ` : 'Liên hệ';
                  return (
                    <TouchableOpacity
                      key={svc.id}
                      style={[
                        styles.serviceSelectCard,
                        !isDark && !isSel && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
                        isSel && styles.serviceSelectCardActive,
                      ]}
                      onPress={() => {
                        setSelectedService(svc);
                        Haptics.selectionAsync();
                      }}
                      activeOpacity={0.7}
                    >
                      <View style={styles.serviceCarThumbBox}>
                        <Image
                          source={{ uri: getVehicleImage(svc) }}
                          style={styles.serviceCarThumbImg}
                          resizeMode="cover"
                        />
                      </View>
                      <View style={{ flex: 1, marginLeft: 12 }}>
                        <Text
                          style={[
                            styles.serviceSelectName,
                            !isDark && { color: '#0F172A' },
                            isSel && { color: isDark ? '#F8FAFC' : '#B45309' },
                          ]}
                          numberOfLines={1}
                        >
                          {svc.name}
                        </Text>
                        <Text style={[styles.serviceSelectPrice, !isDark && { color: '#059669' }]}>{priceFmt}</Text>
                      </View>
                      {isSel && <Ionicons name="checkmark-circle" size={20} color="#F59E0B" />}
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* BƯỚC 3: CHIỀU ĐƯA ĐÓN & LỘ TRÌNH */}
              <Text style={[styles.formSectionLabel, !isDark && { color: '#B45309' }]}>3. CHIỀU ĐI & LỘ TRÌNH ĐÓN TRẢ (*)</Text>
              <View style={styles.tripTypeRow}>
                {[
                  { key: 'pickup' as const, label: 'Đón về KS', icon: 'airplane-outline' as const },
                  { key: 'dropoff' as const, label: 'Tiễn đi', icon: 'paper-plane-outline' as const },
                  { key: 'round_trip' as const, label: 'Khứ hồi', icon: 'swap-horizontal-outline' as const },
                ].map((opt) => {
                  const active = tripType === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[
                        styles.tripTypeBtn,
                        !isDark && !active && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
                        active && styles.tripTypeBtnActive,
                      ]}
                      onPress={() => handleSelectTripType(opt.key)}
                      activeOpacity={0.75}
                    >
                      <Ionicons
                        name={opt.icon}
                        size={13}
                        color={active ? '#0A0F1D' : isDark ? '#94A3B8' : '#475569'}
                        style={{ marginRight: 4 }}
                      />
                      <Text
                        style={[
                          styles.tripTypeText,
                          !isDark && !active && { color: '#334155' },
                          active && { color: '#0A0F1D', fontWeight: '900' },
                        ]}
                        numberOfLines={1}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, !isDark && { color: '#475569' }]}>Điểm đón khách:</Text>
                <TextInput
                  style={[
                    styles.textInput,
                    !isDark && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', color: '#0F172A' },
                  ]}
                  value={pickupLocation}
                  onChangeText={setPickupLocation}
                  placeholder="VD: Sân bay quốc tế Đà Nẵng, Ga tàu..."
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                />
                <View style={styles.quickTagsRow}>
                  {[
                    { label: 'Sân bay Đà Nẵng', icon: 'airplane-outline' as const },
                    { label: 'Sảnh khách sạn', icon: 'business-outline' as const },
                    { label: 'Ga Đà Nẵng', icon: 'train-outline' as const },
                  ].map((item) => (
                    <TouchableOpacity
                      key={item.label}
                      style={[
                        styles.quickTag,
                        !isDark && { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' },
                      ]}
                      onPress={() => {
                        setPickupLocation(item.label);
                        Haptics.selectionAsync();
                      }}
                    >
                      <Ionicons
                        name={item.icon}
                        size={12}
                        color={isDark ? '#94A3B8' : '#475569'}
                        style={{ marginRight: 4 }}
                      />
                      <Text style={[styles.quickTagText, !isDark && { color: '#475569' }]}>{item.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={[styles.inputGroup, { marginTop: 10 }]}>
                <Text style={[styles.inputLabel, !isDark && { color: '#475569' }]}>Điểm đến / Trả khách:</Text>
                <TextInput
                  style={[
                    styles.textInput,
                    !isDark && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', color: '#0F172A' },
                  ]}
                  value={dropoffLocation}
                  onChangeText={setDropoffLocation}
                  placeholder="VD: Sảnh khách sạn, Hội An, Bà Nà..."
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                />
                <View style={styles.quickTagsRow}>
                  {[
                    { label: 'Sảnh khách sạn', icon: 'business-outline' as const },
                    { label: 'Sân bay Đà Nẵng', icon: 'airplane-outline' as const },
                    { label: 'Phố cổ Hội An', icon: 'map-outline' as const },
                    { label: 'Bà Nà Hills', icon: 'trail-sign-outline' as const },
                  ].map((item) => (
                    <TouchableOpacity
                      key={item.label}
                      style={[
                        styles.quickTag,
                        !isDark && { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' },
                      ]}
                      onPress={() => {
                        setDropoffLocation(item.label);
                        Haptics.selectionAsync();
                      }}
                    >
                      <Ionicons
                        name={item.icon}
                        size={12}
                        color={isDark ? '#94A3B8' : '#475569'}
                        style={{ marginRight: 4 }}
                      />
                      <Text style={[styles.quickTagText, !isDark && { color: '#475569' }]}>{item.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* BƯỚC 4: NGÀY GIỜ HẸN & CHUYẾN BAY */}
              <Text style={[styles.formSectionLabel, !isDark && { color: '#B45309' }]}>4. NGÀY GIỜ ĐÓN & CHUYẾN BAY</Text>
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, !isDark && { color: '#475569' }]}>Ngày đón (YYYY-MM-DD):</Text>
                <TextInput
                  style={[
                    styles.textInput,
                    !isDark && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', color: '#0F172A' },
                  ]}
                  value={pickupDate}
                  onChangeText={setPickupDate}
                  placeholder="VD: 2026-12-01"
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                />
                <View style={styles.quickTagsRow}>
                  {(() => {
                    const today = formatIsoDateLocal(new Date());
                    const tomorrowDate = new Date();
                    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
                    const tomorrow = formatIsoDateLocal(tomorrowDate);
                    const chips: Array<{ label: string; value: string }> = [
                      { label: 'Hôm nay', value: today },
                      { label: 'Ngày mai', value: tomorrow },
                    ];
                    if (selectedBooking?.checkInDate && selectedBooking.checkInDate !== today && selectedBooking.checkInDate !== tomorrow) {
                      chips.push({ label: `Check-in (${selectedBooking.checkInDate})`, value: selectedBooking.checkInDate });
                    }
                    if (selectedBooking?.checkOutDate && selectedBooking.checkOutDate !== today && selectedBooking.checkOutDate !== tomorrow) {
                      chips.push({ label: `Check-out (${selectedBooking.checkOutDate})`, value: selectedBooking.checkOutDate });
                    }
                    return chips.map((c) => (
                      <TouchableOpacity
                        key={c.label}
                        style={[
                          styles.quickTag,
                          !isDark && { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' },
                          pickupDate === c.value && { borderColor: '#F59E0B', backgroundColor: 'rgba(245, 158, 11, 0.14)' },
                        ]}
                        onPress={() => {
                          setPickupDate(c.value);
                          Haptics.selectionAsync();
                        }}
                      >
                        <Text
                          style={[
                            styles.quickTagText,
                            !isDark && { color: '#475569' },
                            pickupDate === c.value && { color: '#F59E0B', fontWeight: '800' },
                          ]}
                        >
                          {c.label}
                        </Text>
                      </TouchableOpacity>
                    ));
                  })()}
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={[styles.inputLabel, !isDark && { color: '#475569' }]}>Giờ hẹn đón:</Text>
                  <TextInput
                    style={[
                      styles.textInput,
                      !isDark && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', color: '#0F172A' },
                    ]}
                    value={pickupTime}
                    onChangeText={setPickupTime}
                    placeholder="VD: 14:30 hoặc 18:00"
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  />
                </View>
                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={[styles.inputLabel, !isDark && { color: '#475569' }]}>Mã chuyến bay (nếu có):</Text>
                  <TextInput
                    style={[
                      styles.textInput,
                      !isDark && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', color: '#0F172A' },
                    ]}
                    value={flightCode}
                    onChangeText={setFlightCode}
                    placeholder="VD: VN128, VJ512"
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                    autoCapitalize="characters"
                  />
                </View>
              </View>

              {/* BƯỚC 5: SỐ LƯỢNG KHÁCH, HÀNH LÝ & GHI CHÚ */}
              <Text style={[styles.formSectionLabel, !isDark && { color: '#B45309' }]}>5. SỐ KHÁCH, HÀNH LÝ & GHI CHÚ</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                <Text style={[styles.inputLabel, { flex: 1, marginBottom: 0 }, !isDark && { color: '#475569' }]}>
                  Số lượng hành khách:
                </Text>
                <View
                  style={[
                    styles.stepperBox,
                    !isDark && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1' },
                  ]}
                >
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => {
                      setPassengerCount((p) => Math.max(1, p - 1));
                      Haptics.selectionAsync();
                    }}
                  >
                    <Ionicons name="remove" size={16} color={isDark ? '#F8FAFC' : '#0F172A'} />
                  </TouchableOpacity>
                  <Text style={[styles.stepperValue, !isDark && { color: '#0F172A' }]}>{passengerCount} người</Text>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => {
                      setPassengerCount((p) => Math.min(16, p + 1));
                      Haptics.selectionAsync();
                    }}
                  >
                    <Ionicons name="add" size={16} color={isDark ? '#F8FAFC' : '#0F172A'} />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, !isDark && { color: '#475569' }]}>Hành lý (nếu có):</Text>
                <TextInput
                  style={[
                    styles.textInput,
                    !isDark && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', color: '#0F172A' },
                  ]}
                  value={luggage}
                  onChangeText={setLuggage}
                  placeholder="VD: 2 vali lớn, 1 túi golf..."
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, !isDark && { color: '#475569' }]}>Ghi chú thêm cho tài xế:</Text>
                <TextInput
                  style={[
                    styles.textInput,
                    { height: 60, textAlignVertical: 'top' },
                    !isDark && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', color: '#0F172A' },
                  ]}
                  value={note}
                  onChangeText={setNote}
                  placeholder="VD: Cần ghế em bé, 3 kiện vali lớn, khách VIP..."
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  multiline
                />
              </View>

              {/* NÚT XÁC NHẬN ĐẶT XE */}
              <TouchableOpacity
                style={[styles.submitBookBtn, submittingBooking && { opacity: 0.7 }]}
                onPress={submitTransportBooking}
                disabled={submittingBooking}
                activeOpacity={0.8}
              >
                {submittingBooking ? (
                  <ActivityIndicator size="small" color="#0A0F1D" style={{ marginRight: 8 }} />
                ) : (
                  <Ionicons name="car-sport" size={18} color="#0A0F1D" style={{ marginRight: 8 }} />
                )}
                <Text style={styles.submitBookBtnText}>
                  {submittingBooking ? 'Đang điều phối xe...' : 'Xác Nhận Đặt Xe Cho Khách'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#111827',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    paddingHorizontal: 20,
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  modalSubtitle: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1E293B',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 10,
  },
  modalLoadingBox: {
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalLoadingText: {
    marginTop: 12,
    fontSize: 13,
    color: '#94A3B8',
  },
  formSectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#F59E0B',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginTop: 6,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  warningText: {
    fontSize: 12,
    color: '#F59E0B',
    flex: 1,
  },
  roomSelectScroll: {
    gap: 8,
  },
  roomSelectCard: {
    backgroundColor: '#0A0F1D',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1.5,
    borderColor: '#1F2937',
    minWidth: 120,
  },
  roomSelectCardActive: {
    borderColor: '#F59E0B',
    backgroundColor: '#F59E0B',
  },
  roomSelectTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 4,
  },
  roomSelectNum: {
    fontSize: 14,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  roomSelectCode: {
    fontSize: 10,
    fontWeight: '700',
    color: '#F59E0B',
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  roomSelectGuest: {
    fontSize: 11,
    color: '#94A3B8',
  },
  serviceSelectWrapper: {
    gap: 8,
    marginBottom: 14,
  },
  serviceSelectCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A0F1D',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1.5,
    borderColor: '#1F2937',
  },
  serviceSelectCardActive: {
    borderColor: '#F59E0B',
    backgroundColor: 'rgba(245, 158, 11, 0.08)',
  },
  serviceCarThumbBox: {
    width: 56,
    height: 44,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#1E293B',
  },
  serviceCarThumbImg: {
    width: '100%',
    height: '100%',
  },
  serviceSelectName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  serviceSelectPrice: {
    fontSize: 12,
    fontWeight: '800',
    color: '#10B981',
    marginTop: 2,
  },
  inputGroup: {
    marginBottom: 12,
  },
  tripTypeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  tripTypeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 38,
    borderRadius: 11,
    backgroundColor: '#0A0F1D',
    borderWidth: 1.5,
    borderColor: '#1F2937',
    paddingHorizontal: 6,
  },
  tripTypeBtnActive: {
    backgroundColor: '#F59E0B',
    borderColor: '#F59E0B',
  },
  tripTypeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#CBD5E1',
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#94A3B8',
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: '#0A0F1D',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#F8FAFC',
    fontSize: 13,
  },
  quickTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  quickTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: '#334155',
  },
  quickTagText: {
    fontSize: 10.5,
    color: '#94A3B8',
    fontWeight: '600',
  },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A0F1D',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1F2937',
    paddingHorizontal: 4,
  },
  stepperBtn: {
    padding: 8,
  },
  stepperValue: {
    fontSize: 13,
    fontWeight: '800',
    color: '#F8FAFC',
    paddingHorizontal: 12,
  },
  submitBookBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F59E0B',
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: 10,
    shadowColor: '#F59E0B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4,
  },
  submitBookBtnText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#0A0F1D',
    letterSpacing: 0.3,
  },
});
