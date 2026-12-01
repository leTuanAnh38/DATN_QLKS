import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Modal,
  Image,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../contexts/AuthContext';
import { useAppTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { DEFAULT_API_URL } from '../api/config';

const VALID_URL_REGEX = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;

interface DemoAccount {
  label: string;
  role: string;
  username: string;
  icon: keyof typeof Ionicons.glyphMap;
}

const DEMO_ACCOUNTS: DemoAccount[] = [
  { label: 'Hoa (Buồng phòng)', role: 'Dọn phòng', username: 'buongphong_hoa', icon: 'bed' },
  { label: 'An (Đội xe & Phục vụ)', role: 'Tài xế / F&B', username: 'phucvu_an', icon: 'car-sport' },
  { label: 'Dũng (Kỹ thuật)', role: 'Bảo trì', username: 'kythuat_dung', icon: 'construct' },
];

export default function LoginScreen() {
  const { login, apiUrl, updateServerUrl } = useAuth();
  const { colors, isDark, hotelName, hotelLogoUrl, refreshHotelSettings } = useAppTheme();
  const { showToast } = useToast();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showDemoAccounts, setShowDemoAccounts] = useState(__DEV__);
  const [loading, setLoading] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const passwordInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    setLogoError(false);
  }, [hotelLogoUrl]);

  // Modal cấu hình IP máy chủ
  const [modalVisible, setModalVisible] = useState(false);
  const [tempUrl, setTempUrl] = useState(apiUrl);

  const handleLogin = async () => {
    if (!username.trim() || !password) {
      Alert.alert('Thông báo', 'Vui lòng nhập tài khoản và mật khẩu.');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }

    setLoading(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    const res = await login(username, password);
    setLoading(false);

    if (res.success) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const role = res.user?.role;
      if (role === 'technician') {
        router.replace('/(tabs)/maintenance');
      } else if (role === 'service_staff') {
        router.replace('/(tabs)/services');
      } else {
        router.replace('/(tabs)/housekeeping');
      }
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert('Đăng nhập thất bại', res.message || 'Sai thông tin đăng nhập.');
    }
  };

  const selectDemoAccount = (acc: DemoAccount) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setUsername(acc.username);
    setPassword('123456');
  };

  const handleSaveUrl = async () => {
    const clean = tempUrl.trim().replace(/\/+$/, '');
    if (!clean) {
      Alert.alert('Lỗi', 'URL máy chủ không được để trống.');
      return;
    }
    if (!VALID_URL_REGEX.test(clean)) {
      Alert.alert('URL không hợp lệ', 'Vui lòng nhập đường dẫn bắt đầu bằng https:// hoặc http://');
      return;
    }
    await updateServerUrl(clean);
    await refreshHotelSettings();
    setModalVisible(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    showToast(`Đã cập nhật máy chủ API`, 'success');
  };

  return (
    <SafeAreaView style={[styles.container, !isDark && { backgroundColor: '#F8FAFC' }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {/* Header Nút cấu hình IP góc trên phải */}
          <View style={styles.topBar}>
            <TouchableOpacity
              style={[
                styles.serverButton,
                !isDark && {
                  backgroundColor: '#FFFFFF',
                  borderColor: '#E2E8F0',
                  shadowColor: '#64748B',
                  shadowOffset: { width: 0, height: 1 },
                  shadowOpacity: 0.05,
                  shadowRadius: 2,
                  elevation: 1,
                },
              ]}
              onPress={() => {
                setTempUrl(apiUrl);
                setModalVisible(true);
              }}
              activeOpacity={0.7}
            >
              <Ionicons name="wifi" size={15} color="#F59E0B" />
              <Text style={styles.serverButtonText}>Máy chủ API</Text>
            </TouchableOpacity>
          </View>

          {/* Logo & Tiêu đề Khách sạn (đồng bộ từ Cài đặt Hệ thống) */}
          <View style={styles.logoSection}>
            <View style={[styles.logoOuterGlow, !isDark && { backgroundColor: 'rgba(245, 158, 11, 0.12)' }]}>
              <View
                style={[
                  styles.logoBadge,
                  (!isDark || (hotelLogoUrl && !logoError)) && {
                    backgroundColor: '#FFFFFF',
                    borderColor: '#F59E0B',
                  },
                ]}
              >
                {hotelLogoUrl && !logoError ? (
                  <Image
                    source={{ uri: hotelLogoUrl }}
                    style={styles.logoImage}
                    resizeMode="cover"
                    onError={() => setLogoError(true)}
                  />
                ) : (
                  <Ionicons name="business" size={38} color="#F59E0B" />
                )}
              </View>
            </View>
            <Text style={[styles.brandTitle, !isDark && { color: '#0F172A' }]}>
              {(hotelName || 'TA LUXURY HOTEL').toUpperCase()}
            </Text>
            <Text style={styles.brandSubtitle}>HỆ THỐNG ĐIỀU HÀNH HIỆN TRƯỜNG</Text>
            <Text style={[styles.brandDescription, !isDark && { color: '#64748B' }]}>
              Buồng phòng • Đội xe • Phục vụ • Kỹ thuật
            </Text>
          </View>

          {/* Form đăng nhập */}
          <View style={[styles.formCard, !isDark && { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', shadowColor: '#64748B', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.08, shadowRadius: 20, elevation: 4 }]}>
            <Text style={[styles.formTitle, !isDark && { color: '#0F172A' }]}>Đăng Nhập Ca Trực</Text>

            {/* Input Tài khoản */}
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, !isDark && { color: '#475569' }]}>Tên tài khoản / Mã nhân viên</Text>
              <View style={[styles.inputWrapper, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1' }]}>
                <Ionicons name="person-outline" size={18} color={isDark ? "#94A3B8" : "#64748B"} style={styles.inputIcon} />
                <TextInput
                  style={[styles.input, { flex: 1 }, !isDark && { color: '#0F172A' }]}
                  placeholder="Nhập tên đăng nhập nhân viên..."
                  placeholderTextColor={isDark ? "#475569" : "#94A3B8"}
                  value={username}
                  onChangeText={setUsername}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="next"
                  onSubmitEditing={() => passwordInputRef.current?.focus()}
                />
                {username.trim().length > 0 && (
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setUsername('');
                    }}
                    style={styles.clearButton}
                    activeOpacity={0.7}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityLabel="Xóa tên đăng nhập"
                  >
                    <Ionicons name="close-circle" size={18} color={isDark ? "#94A3B8" : "#64748B"} />
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* Input Mật khẩu */}
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, !isDark && { color: '#475569' }]}>Mật khẩu bảo mật</Text>
              <View style={[styles.inputWrapper, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1' }]}>
                <Ionicons name="lock-closed-outline" size={18} color={isDark ? "#94A3B8" : "#64748B"} style={styles.inputIcon} />
                <TextInput
                  ref={passwordInputRef}
                  style={[styles.input, { flex: 1 }, !isDark && { color: '#0F172A' }]}
                  placeholder="Nhập mật khẩu..."
                  placeholderTextColor={isDark ? "#475569" : "#94A3B8"}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  returnKeyType="done"
                  onSubmitEditing={handleLogin}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword(!showPassword)}
                  style={styles.eyeButton}
                  activeOpacity={0.7}
                  accessibilityLabel={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={18}
                    color={isDark ? "#94A3B8" : "#64748B"}
                  />
                </TouchableOpacity>
              </View>
            </View>

            {/* Nút bấm Đăng nhập */}
            <TouchableOpacity
              style={[styles.loginButton, loading && styles.loginButtonDisabled]}
              onPress={handleLogin}
              disabled={loading}
              activeOpacity={0.8}
            >
              {loading ? (
                <ActivityIndicator color="#0A0F1D" />
              ) : (
                <View style={styles.buttonContent}>
                  <Text style={styles.loginButtonText}>BẮT ĐẦU CA TRỰC</Text>
                  <Ionicons name="arrow-forward" size={17} color="#0A0F1D" />
                </View>
              )}
            </TouchableOpacity>

            {/* Chọn nhanh tài khoản mẫu (mặc định thu gọn ở bản phát hành cho giao diện chuyên nghiệp) */}
            <View style={[styles.demoSection, !isDark && { borderTopColor: '#F1F5F9' }]}>
              <TouchableOpacity
                style={styles.demoToggleRow}
                onPress={() => {
                  Haptics.selectionAsync();
                  setShowDemoAccounts((v) => !v);
                }}
                activeOpacity={0.7}
              >
                <Text style={[styles.demoSectionTitle, { marginBottom: 0 }, !isDark && { color: '#64748B' }]}>
                  Tài khoản ca trực thử nghiệm (Demo)
                </Text>
                <Ionicons
                  name={showDemoAccounts ? 'chevron-up' : 'chevron-down'}
                  size={15}
                  color={isDark ? '#94A3B8' : '#64748B'}
                />
              </TouchableOpacity>
              {showDemoAccounts && (
                <View style={[styles.demoChipsContainer, { marginTop: 10 }]}>
                  {DEMO_ACCOUNTS.map((acc) => (
                    <TouchableOpacity
                      key={acc.username}
                      style={[
                        styles.demoChip,
                        !isDark && {
                          backgroundColor: username === acc.username ? 'rgba(245, 158, 11, 0.12)' : '#F8FAFC',
                          borderColor: username === acc.username ? '#F59E0B' : '#E2E8F0',
                        },
                        username === acc.username && isDark && styles.demoChipActive,
                      ]}
                      onPress={() => selectDemoAccount(acc)}
                      activeOpacity={0.7}
                    >
                      <Ionicons
                        name={acc.icon}
                        size={14}
                        color={username === acc.username ? '#F59E0B' : (isDark ? '#94A3B8' : '#64748B')}
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={[
                          styles.demoChipText,
                          !isDark && { color: username === acc.username ? '#D97706' : '#334155' },
                          username === acc.username && isDark && styles.demoChipTextActive,
                        ]}
                      >
                        {acc.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>

            <Text style={[styles.apiUrlNote, !isDark && { color: '#64748B' }]} numberOfLines={1}>
              Kết nối: {apiUrl}
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Modal Cấu hình IP Máy chủ */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={[styles.modalOverlay, !isDark && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}
        >
          <View style={[styles.modalContent, !isDark && { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', shadowColor: '#64748B' }]}>
            <View style={styles.modalHeader}>
              <Ionicons name="cloud-done-outline" size={24} color="#F59E0B" />
              <Text style={[styles.modalTitle, !isDark && { color: '#0F172A' }]}>Máy Chủ API Khách Sạn</Text>
            </View>
            <Text style={[styles.modalDesc, !isDark && { color: '#64748B' }]}>
              Nhập địa chỉ Backend (Railway Cloud hoặc IP máy chủ nội bộ):
            </Text>

            <TextInput
              style={[styles.modalInput, !isDark && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1', color: '#0F172A' }]}
              value={tempUrl}
              onChangeText={setTempUrl}
              placeholder={DEFAULT_API_URL}
              placeholderTextColor={isDark ? "#64748B" : "#94A3B8"}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.modalResetBtn}
                onPress={() => setTempUrl(DEFAULT_API_URL)}
                activeOpacity={0.7}
              >
                <Text style={styles.modalResetText}>Mặc định</Text>
              </TouchableOpacity>
              <View style={{ flex: 1 }} />
              <TouchableOpacity
                style={[styles.modalCancelBtn, !isDark && { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' }]}
                onPress={() => setModalVisible(false)}
                activeOpacity={0.7}
              >
                <Text style={[styles.modalCancelText, !isDark && { color: '#64748B' }]}>Đóng</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalSaveBtn}
                onPress={handleSaveUrl}
                activeOpacity={0.8}
              >
                <Text style={styles.modalSaveText}>Lưu & Kết Nối</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A0F1D', // Obsidian cao cấp sâu thẳm
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingBottom: 32,
    justifyContent: 'center',
  },
  topBar: {
    alignItems: 'flex-end',
    marginBottom: 8,
  },
  serverButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#111827',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  serverButtonText: {
    color: '#F59E0B',
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 6,
  },
  logoSection: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logoOuterGlow: {
    padding: 6,
    borderRadius: 50,
    backgroundColor: 'rgba(245, 158, 11, 0.08)',
    marginBottom: 14,
  },
  logoBadge: {
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: '#111827',
    borderWidth: 2,
    borderColor: '#F59E0B',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    shadowColor: '#F59E0B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  brandTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#F8FAFC',
    letterSpacing: 1.8,
    textAlign: 'center',
  },
  brandSubtitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#F59E0B',
    letterSpacing: 1.8,
    marginTop: 4,
  },
  brandDescription: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 6,
  },
  formCard: {
    backgroundColor: '#111827',
    borderRadius: 22,
    padding: 22,
    borderWidth: 1,
    borderColor: '#1F2937',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
  },
  formTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#F8FAFC',
    marginBottom: 18,
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#CBD5E1',
    marginBottom: 6,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A0F1D',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1F2937',
    paddingHorizontal: 14,
    height: 48,
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 14,
  },
  eyeButton: {
    padding: 6,
  },
  clearButton: {
    padding: 6,
    marginRight: 2,
  },
  loginButton: {
    backgroundColor: '#F59E0B',
    height: 50,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 6,
    shadowColor: '#F59E0B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
  },
  loginButtonDisabled: {
    opacity: 0.6,
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  loginButtonText: {
    color: '#0A0F1D',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 1,
    marginRight: 6,
  },
  demoSection: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
  },
  demoToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  demoSectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
    marginBottom: 10,
  },
  demoChipsContainer: {
    gap: 8,
  },
  demoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A0F1D',
    borderWidth: 1,
    borderColor: '#1F2937',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  demoChipActive: {
    borderColor: '#F59E0B',
    backgroundColor: 'rgba(245, 158, 11, 0.08)',
  },
  demoChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#94A3B8',
  },
  demoChipTextActive: {
    color: '#F59E0B',
  },
  apiUrlNote: {
    fontSize: 10,
    color: '#475569',
    textAlign: 'center',
    marginTop: 16,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 24,
  },
  modalContent: {
    backgroundColor: '#111827',
    borderRadius: 20,
    padding: 22,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#F8FAFC',
    marginLeft: 10,
  },
  modalDesc: {
    fontSize: 12,
    color: '#94A3B8',
    marginBottom: 14,
    lineHeight: 18,
  },
  modalInput: {
    backgroundColor: '#0A0F1D',
    borderWidth: 1,
    borderColor: '#1F2937',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 46,
    color: '#F8FAFC',
    fontSize: 13,
    marginBottom: 18,
  },
  modalButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalResetBtn: {
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 10,
  },
  modalResetText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
  },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  modalCancelText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '700',
  },
  modalSaveBtn: {
    backgroundColor: '#F59E0B',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  modalSaveText: {
    color: '#0A0F1D',
    fontSize: 13,
    fontWeight: '900',
  },
});
