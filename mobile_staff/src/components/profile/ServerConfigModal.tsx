import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
  Alert,
} from 'react-native';
import { useAppTheme } from '../../contexts/ThemeContext';
import { DEFAULT_API_URL } from '../../api/config';

interface ServerConfigModalProps {
  visible: boolean;
  onClose: () => void;
  apiUrl: string;
  onSaveUrl: (url: string) => Promise<void>;
}

const VALID_URL_REGEX = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;

export default function ServerConfigModal({
  visible,
  onClose,
  apiUrl,
  onSaveUrl,
}: ServerConfigModalProps) {
  const { colors, isDark } = useAppTheme();
  const [tempUrl, setTempUrl] = useState(apiUrl);

  useEffect(() => {
    if (visible) {
      setTempUrl(apiUrl);
    }
  }, [visible, apiUrl]);

  const handleSave = async () => {
    const clean = tempUrl.trim().replace(/\/+$/, '');
    if (!clean) {
      Alert.alert('Lỗi', 'URL máy chủ không được để trống.');
      return;
    }
    if (!VALID_URL_REGEX.test(clean)) {
      Alert.alert('URL không hợp lệ', 'Vui lòng nhập đường dẫn bắt đầu bằng https:// hoặc http://');
      return;
    }
    await onSaveUrl(clean);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[
          styles.modalOverlay,
          { backgroundColor: isDark ? 'rgba(0,0,0,0.75)' : 'rgba(15, 23, 42, 0.45)' },
        ]}
      >
        <ScrollView
          contentContainerStyle={styles.scrollCenter}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.modalContent, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Cấu Hình Máy Chủ API</Text>
            <Text style={[styles.modalDesc, { color: colors.textMuted }]}>
              Nhập đường dẫn API backend (Railway Cloud URL hoặc IP mạng LAN):
            </Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.text }]}
              value={tempUrl}
              onChangeText={setTempUrl}
              placeholder={DEFAULT_API_URL}
              placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={styles.modalResetBtn}
                onPress={() => setTempUrl(DEFAULT_API_URL)}
                activeOpacity={0.7}
              >
                <Text style={[styles.modalResetText, { color: colors.sky }]}>Mặc định</Text>
              </TouchableOpacity>
              <View style={{ flex: 1 }} />
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={onClose}
                activeOpacity={0.7}
              >
                <Text style={[styles.modalCancelText, { color: colors.textMuted }]}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSaveBtn, { backgroundColor: colors.gold }]}
                onPress={handleSave}
                activeOpacity={0.8}
              >
                <Text style={styles.modalSaveText}>Lưu Cài Đặt</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    padding: 20,
  },
  scrollCenter: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    borderRadius: 20,
    padding: 20,
    width: '100%',
    maxWidth: 420,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 10,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 4,
  },
  modalDesc: {
    fontSize: 12,
    marginBottom: 12,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 44,
    fontSize: 13,
    marginBottom: 12,
  },
  modalBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  modalResetBtn: {
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 10,
  },
  modalResetText: {
    fontSize: 12,
    fontWeight: '700',
  },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  modalCancelText: {
    fontSize: 13,
    fontWeight: '600',
  },
  modalSaveBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveText: {
    color: '#0A0F1D',
    fontSize: 13,
    fontWeight: '800',
  },
});

