import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ServiceRequestItem } from './TransportCard';

export interface DriverDispatchPayload {
  driver_name: string;
  driver_phone: string;
  vehicle_plate: string;
  vehicle_type: string;
}

export interface TransportDispatchModalProps {
  visible: boolean;
  isDark: boolean;
  item: ServiceRequestItem | null;
  defaultDriverName?: string;
  defaultDriverPhone?: string;
  submitting: boolean;
  requireVehicleForDepart?: boolean;
  onClose: () => void;
  onSave: (payload: DriverDispatchPayload) => void;
}

const VEHICLE_TYPE_PRESETS = [
  'Sedan 4 chỗ',
  'SUV 7 chỗ',
  'Limousine 9 chỗ',
  'Xe 16 chỗ',
];

export const TransportDispatchModal: React.FC<TransportDispatchModalProps> = ({
  visible,
  isDark,
  item,
  defaultDriverName = '',
  defaultDriverPhone = '',
  submitting,
  requireVehicleForDepart = false,
  onClose,
  onSave,
}) => {
  const insets = useSafeAreaInsets();
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (visible && item) {
      const info = item.transport_info;
      setDriverName(info?.driver_name || item.assigned_staff_name || defaultDriverName || '');
      setDriverPhone(info?.driver_phone || defaultDriverPhone || '');
      setVehiclePlate(info?.vehicle_plate || '');
      setVehicleType(info?.vehicle_type || '');
      setValidationError('');
    }
  }, [visible, item, defaultDriverName, defaultDriverPhone]);

  const handleSubmit = () => {
    if (requireVehicleForDepart) {
      const missing: string[] = [];
      if (!vehiclePlate.trim()) missing.push('Biển số xe');
      if (!vehicleType.trim()) missing.push('Loại xe');
      if (missing.length > 0) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        setValidationError(`Vui lòng nhập đầy đủ ${missing.join(' và ')} trước khi bắt đầu di chuyển đón khách.`);
        return;
      }
    }
    setValidationError('');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSave({
      driver_name: driverName.trim(),
      driver_phone: driverPhone.trim(),
      vehicle_plate: vehiclePlate.trim().toUpperCase(),
      vehicle_type: vehicleType.trim(),
    });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={() => {
            Keyboard.dismiss();
            if (!submitting) onClose();
          }}
        />
        <View
          style={[
            styles.content,
            !isDark && { backgroundColor: '#FFFFFF', borderTopColor: '#E2E8F0' },
          ]}
        >
          {/* Header */}
          <View style={[styles.header, !isDark && { borderBottomColor: '#F1F5F9' }]}>
            <View style={{ flex: 1, marginRight: 10 }}>
              <Text style={[styles.title, !isDark && { color: '#0F172A' }]}>
                Thông Tin Xe & Tài Xế
              </Text>
              <Text style={[styles.subtitle, !isDark && { color: '#64748B' }]} numberOfLines={1}>
                {item
                  ? `#${item.booking_code} • ${item.guest_name || 'Khách'} • ${item.service_name}`
                  : 'Cập nhật xe đón & gửi thông báo về cho khách'}
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.closeBtn, !isDark && { backgroundColor: '#F1F5F9' }]}
              onPress={onClose}
              disabled={submitting}
              activeOpacity={0.7}
            >
              <Ionicons name="close" size={20} color={isDark ? '#94A3B8' : '#475569'} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: Math.max(24, insets.bottom + 14) }}
          >
            <View
              style={[
                styles.infoHintBox,
                !isDark && { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
              ]}
            >
              <Ionicons
                name="notifications-outline"
                size={15}
                color={isDark ? '#34D399' : '#059669'}
                style={{ marginRight: 6 }}
              />
              <Text style={[styles.infoHintText, !isDark && { color: '#065F46' }]}>
                {requireVehicleForDepart
                  ? 'Vui lòng nhập Biển số xe và Loại xe để bắt đầu di chuyển đón khách và gửi thông báo tới khách hàng.'
                  : 'Sau khi lưu, tên tài xế, SĐT và biển số xe sẽ tự động hiển thị & gửi thông báo tới khách hàng trên Web.'}
              </Text>
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.label, !isDark && { color: '#475569' }]}>Tên tài xế:</Text>
              <TextInput
                style={[
                  styles.input,
                  !isDark && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', color: '#0F172A' },
                ]}
                value={driverName}
                onChangeText={setDriverName}
                placeholder="VD: Nguyễn Văn Hùng"
                placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
              />
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={[styles.label, !isDark && { color: '#475569' }]}>SĐT tài xế:</Text>
                <TextInput
                  style={[
                    styles.input,
                    !isDark && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', color: '#0F172A' },
                  ]}
                  value={driverPhone}
                  onChangeText={setDriverPhone}
                  placeholder="VD: 0905123456"
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  keyboardType="phone-pad"
                />
              </View>

              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={[styles.label, !isDark && { color: '#475569' }]}>Biển số xe *:</Text>
                <TextInput
                  style={[
                    styles.input,
                    { fontWeight: '800' },
                    !isDark && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', color: '#0F172A' },
                    validationError && !vehiclePlate.trim() ? { borderColor: '#EF4444' } : null,
                  ]}
                  value={vehiclePlate}
                  onChangeText={(txt) => {
                    setVehiclePlate(txt);
                    if (validationError) setValidationError('');
                  }}
                  placeholder="VD: 43A-888.99"
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  autoCapitalize="characters"
                />
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.label, !isDark && { color: '#475569' }]}>Loại xe / Màu xe *:</Text>
              <TextInput
                style={[
                  styles.input,
                  !isDark && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', color: '#0F172A' },
                  validationError && !vehicleType.trim() ? { borderColor: '#EF4444' } : null,
                ]}
                value={vehicleType}
                onChangeText={(txt) => {
                  setVehicleType(txt);
                  if (validationError) setValidationError('');
                }}
                placeholder="VD: Mercedes E-Class Đen / Limousine 9 chỗ"
                placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
              />
              {validationError ? (
                <Text style={{ color: '#EF4444', fontSize: 12, fontWeight: '700', marginTop: 6 }}>
                  {validationError}
                </Text>
              ) : null}
              <View style={styles.quickTagsRow}>
                {VEHICLE_TYPE_PRESETS.map((preset) => (
                  <TouchableOpacity
                    key={preset}
                    style={[
                      styles.quickTag,
                      !isDark && { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' },
                      vehicleType === preset && styles.quickTagActive,
                    ]}
                    onPress={() => {
                      setVehicleType(preset);
                      Haptics.selectionAsync();
                    }}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.quickTagText,
                        !isDark && { color: '#475569' },
                        vehicleType === preset && { color: '#F59E0B', fontWeight: '800' },
                      ]}
                    >
                      {preset}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={styles.btnRow}>
              <TouchableOpacity
                style={[styles.cancelBtn, !isDark && { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }]}
                onPress={onClose}
                disabled={submitting}
                activeOpacity={0.75}
              >
                <Text style={[styles.cancelBtnText, !isDark && { color: '#475569' }]}>Đóng</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.saveBtn, submitting && { opacity: 0.65 }]}
                onPress={handleSubmit}
                disabled={submitting}
                activeOpacity={0.8}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#0A0F1D" />
                ) : (
                  <>
                    <Ionicons name="car-sport" size={16} color="#0A0F1D" style={{ marginRight: 6 }} />
                    <Text style={styles.saveBtnText}>
                      {requireVehicleForDepart ? 'Lưu & Bắt Đầu Đi Đón' : 'Lưu Xe & Báo Khách'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'flex-end',
  },
  content: {
    backgroundColor: '#111827',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 18,
    maxHeight: '85%',
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
    marginBottom: 14,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  subtitle: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1E293B',
    justifyContent: 'center',
    alignItems: 'center',
  },
  infoHintBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    borderRadius: 12,
    padding: 10,
    marginBottom: 14,
  },
  infoHintText: {
    flex: 1,
    fontSize: 11.5,
    color: '#6EE7B7',
    fontWeight: '600',
    lineHeight: 16,
  },
  inputGroup: {
    marginBottom: 12,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#CBD5E1',
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#0A0F1D',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#F8FAFC',
    fontSize: 13.5,
  },
  quickTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  quickTag: {
    backgroundColor: '#1E293B',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: '#334155',
  },
  quickTagActive: {
    borderColor: '#F59E0B',
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
  },
  quickTagText: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '600',
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  cancelBtn: {
    flex: 0.8,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#CBD5E1',
  },
  saveBtn: {
    flex: 1.5,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F59E0B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#0A0F1D',
  },
});

