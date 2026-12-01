import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as SecureStore from 'expo-secure-store';
import { useAppTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';

export function getHandoverStorageKey(userId?: number | null): string {
  return userId ? `staff_shift_handover_note_${userId}` : 'staff_shift_handover_note';
}

interface HandoverNoteModalProps {
  visible: boolean;
  onClose: () => void;
  userId?: number | null;
  handoverNote: string;
  onSaveSuccess: (savedNote: string) => void;
}

export default function HandoverNoteModal({
  visible,
  onClose,
  userId,
  handoverNote,
  onSaveSuccess,
}: HandoverNoteModalProps) {
  const { colors, isDark } = useAppTheme();
  const { showToast } = useToast();
  const [tempHandoverNote, setTempHandoverNote] = useState(handoverNote);
  const [savingHandover, setSavingHandover] = useState(false);

  useEffect(() => {
    if (visible) {
      setTempHandoverNote(handoverNote);
    }
  }, [visible, handoverNote]);

  const handleSaveHandover = async () => {
    try {
      setSavingHandover(true);
      const storageKey = getHandoverStorageKey(userId);
      const trimmed = tempHandoverNote.trim();
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(storageKey, trimmed);
        }
      } else {
        await SecureStore.setItemAsync(storageKey, trimmed);
      }
      onSaveSuccess(trimmed);
      onClose();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(trimmed ? 'Đã lưu ghi chú ca trực cá nhân' : 'Đã xóa ghi chú ca trực', 'success');
    } catch {
      Alert.alert('Lỗi', 'Không thể lưu ghi chú.');
    } finally {
      setSavingHandover(false);
    }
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
            <View style={styles.modalHeaderRow}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Ghi Chú Ca Trực Cá Nhân</Text>
              <TouchableOpacity
                onPress={onClose}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={22} color={isDark ? '#94A3B8' : '#64748B'} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.modalDesc, { color: colors.textMuted }]}>
              Ghi chú riêng theo tài khoản của bạn trên thiết bị này để theo dõi trong ca làm việc:
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                styles.handoverModalInput,
                { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.text },
              ]}
              value={tempHandoverNote}
              onChangeText={setTempHandoverNote}
              placeholder="VD: Phòng 402 khách VIP yêu cầu thêm 2 gối lông vũ lúc 15h. Máy lạnh 502 đã bảo trì xong nhưng cần theo dõi..."
              placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
              multiline
              numberOfLines={4}
              maxLength={600}
              textAlignVertical="top"
            />
            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={onClose}
                activeOpacity={0.7}
              >
                <Text style={[styles.modalCancelText, { color: colors.textMuted }]}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSaveBtn, { backgroundColor: colors.gold }]}
                onPress={handleSaveHandover}
                disabled={savingHandover}
                activeOpacity={0.8}
              >
                {savingHandover ? (
                  <ActivityIndicator color="#0A0F1D" size="small" />
                ) : (
                  <Text style={styles.modalSaveText}>Lưu Ghi Chú</Text>
                )}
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
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  modalDesc: {
    fontSize: 12,
    marginBottom: 10,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 13,
    marginBottom: 12,
  },
  handoverModalInput: {
    height: 110,
    paddingTop: 12,
  },
  modalBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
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
    minWidth: 100,
  },
  modalSaveText: {
    color: '#0A0F1D',
    fontSize: 13,
    fontWeight: '800',
  },
});

