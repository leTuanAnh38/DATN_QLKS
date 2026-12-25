import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  FlatList,
  ActivityIndicator,
  Image,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import apiClient from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { useAppTheme, resolveMobileMediaUrl } from '../contexts/ThemeContext';

export interface AssignableStaff {
  id: number;
  username: string;
  full_name?: string;
  first_name?: string;
  last_name?: string;
  role: string;
  avatar?: string | null;
  department?: string | null;
  position?: string | null;
  shift?: string | null;
  employee_code?: string | null;
  employee_profile?: {
    department?: string | null;
    position?: string | null;
    shift?: string | null;
    employee_code?: string | null;
  } | null;
}

export interface AssignStaffModalProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  recommendedRoles?: string[];
  recommendedLabel?: string;
  currentAssigneeId?: number | null;
  currentAssigneeName?: string | null;
  submitting?: boolean;
  onClose: () => void;
  onAssign: (staff: AssignableStaff) => Promise<void> | void;
}

const getRoleBadgeMeta = (role?: string) => {
  switch (role) {
    case 'owner':
      return { label: 'Chủ KS', color: '#F59E0B' };
    case 'admin':
      return { label: 'Admin', color: '#A855F7' };
    case 'manager':
      return { label: 'Quản lý', color: '#3B82F6' };
    case 'receptionist':
      return { label: 'Lễ tân', color: '#10B981' };
    case 'cashier':
      return { label: 'Thu ngân', color: '#06B6D4' };
    case 'housekeeper':
      return { label: 'Buồng phòng', color: '#F97316' };
    case 'service_staff':
      return { label: 'Phục vụ / Đội xe', color: '#EC4899' };
    case 'technician':
      return { label: 'Kỹ thuật', color: '#6366F1' };
    default:
      return { label: role || 'Nhân viên', color: '#64748B' };
  }
};

export const getStaffDisplayName = (staff: AssignableStaff): string => {
  const full =
    staff.full_name?.trim() ||
    `${staff.first_name || ''} ${staff.last_name || ''}`.trim();
  return full || staff.username;
};

// Chỉ cho phép phân công nhóm nhân sự thực thi hiện trường (loại bỏ Chủ KS, Admin, Quản lý, Thu ngân, Lễ tân)
const ASSIGNABLE_FIELD_ROLES = ['service_staff', 'housekeeper', 'technician'];

// Kiểm tra nhân viên có đang trong khung giờ ca trực thực tế không
const checkIsShiftActiveNow = (rawShift?: string | null, nowDate: Date = new Date()): boolean => {
  const clean = (rawShift || '').trim();
  if (!clean) return false;
  const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();

  const rangeRegex = /(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})/g;
  let match: RegExpExecArray | null;
  let foundRange = false;
  while ((match = rangeRegex.exec(clean)) !== null) {
    foundRange = true;
    const startMin = parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
    const endMin = parseInt(match[3], 10) * 60 + parseInt(match[4], 10);
    if (startMin <= endMin) {
      if (nowMin >= startMin && nowMin < endMin) return true;
    } else if (nowMin >= startMin || nowMin < endMin) {
      return true;
    }
  }
  if (foundRange) return false;

  const low = clean.toLowerCase();
  if (low.includes('sáng')) return nowMin >= 6 * 60 && nowMin < 14 * 60;
  if (low.includes('chiều')) return nowMin >= 14 * 60 && nowMin < 22 * 60;
  if (low.includes('đêm')) return nowMin >= 22 * 60 || nowMin < 6 * 60;
  if (low.includes('hành chính')) return nowMin >= 8 * 60 && nowMin < 17 * 60;
  return false;
};

const getWorkloadMeta = (count: number, isDark: boolean) => {
  if (count === 0) {
    return {
      label: 'Rảnh (0 việc)',
      bg: isDark ? 'rgba(16, 185, 129, 0.16)' : '#ECFDF5',
      border: isDark ? 'rgba(16, 185, 129, 0.4)' : '#A7F3D0',
      text: isDark ? '#34D399' : '#059669',
    };
  }
  if (count <= 2) {
    return {
      label: `Đang làm ${count} việc`,
      bg: isDark ? 'rgba(56, 189, 248, 0.14)' : '#F0F9FF',
      border: isDark ? 'rgba(56, 189, 248, 0.4)' : '#BAE6FD',
      text: isDark ? '#38BDF8' : '#0284C7',
    };
  }
  return {
    label: `Bận (${count} việc)`,
    bg: isDark ? 'rgba(239, 68, 68, 0.16)' : '#FEF2F2',
    border: isDark ? 'rgba(239, 68, 68, 0.45)' : '#FECACA',
    text: isDark ? '#FCA5A5' : '#DC2626',
  };
};

export default function AssignStaffModal({
  visible,
  title = 'Phân Công Nhân Viên',
  subtitle,
  recommendedRoles = [],
  recommendedLabel = 'Đúng bộ phận',
  currentAssigneeId,
  currentAssigneeName,
  submitting = false,
  onClose,
  onAssign,
}: AssignStaffModalProps) {
  const { apiUrl, user } = useAuth();
  const { isDark } = useAppTheme();
  const insets = useSafeAreaInsets();

  const [employees, setEmployees] = useState<AssignableStaff[]>([]);
  const [workloadMap, setWorkloadMap] = useState<Record<number, number>>({});
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyRecommended, setOnlyRecommended] = useState(true);
  const [assigningId, setAssigningId] = useState<number | null>(null);

  const recommendedKey = recommendedRoles.join(',');

  const fetchEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const [empRes, svcRes, maintRes] = await Promise.all([
        apiClient.get('/auth/admin/employees/?is_active=true&no_page=true'),
        apiClient.get('/services/requests/?no_page=true').catch(() => null),
        apiClient.get('/rooms/maintenance-tickets/').catch(() => null),
      ]);
      const list = empRes.data?.employees || empRes.data?.results || empRes.data?.data || empRes.data || [];
      const activeFieldStaff = (Array.isArray(list) ? list : []).filter(
        (emp: any) =>
          emp &&
          emp.id &&
          emp.is_active !== false &&
          emp.id !== user?.id &&
          ASSIGNABLE_FIELD_ROLES.includes(emp.role)
      );
      setEmployees(activeFieldStaff);

      // Tính tải công việc hiện trường đang hoạt động của từng nhân viên
      const counts: Record<number, number> = {};
      const svcList = svcRes?.data?.results || svcRes?.data?.requests || svcRes?.data?.data || [];
      if (Array.isArray(svcList)) {
        svcList.forEach((o: any) => {
          if (o?.assigned_staff && ['pending', 'in_progress', 'delivering'].includes(o.status)) {
            const sid = Number(o.assigned_staff);
            counts[sid] = (counts[sid] || 0) + 1;
          }
        });
      }
      const maintList = maintRes?.data?.results || maintRes?.data?.tickets || maintRes?.data?.data || maintRes?.data || [];
      if (Array.isArray(maintList)) {
        maintList.forEach((t: any) => {
          if (t?.technician && t.status === 'fixing') {
            const tid = Number(t.technician);
            counts[tid] = (counts[tid] || 0) + 1;
          }
        });
      }
      setWorkloadMap(counts);
    } catch (err) {
      console.warn('Lỗi tải danh sách nhân viên phân công:', err);
      setEmployees([]);
      setWorkloadMap({});
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (visible) {
      setSearchQuery('');
      setAssigningId(null);
      setOnlyRecommended(recommendedRoles.length > 0);
      fetchEmployees();
    }
  }, [visible, recommendedKey, fetchEmployees]);

  const recommendedCount = useMemo(() => {
    if (recommendedRoles.length === 0) return 0;
    return employees.filter((e) => recommendedRoles.includes(e.role)).length;
  }, [employees, recommendedKey]);

  const filteredStaff = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const useRecommendedFilter = onlyRecommended && recommendedRoles.length > 0 && recommendedCount > 0;

    return employees
      .filter((emp) => {
        if (useRecommendedFilter && !recommendedRoles.includes(emp.role)) {
          return false;
        }
        if (!q) return true;
        const name = getStaffDisplayName(emp).toLowerCase();
        const username = (emp.username || '').toLowerCase();
        const code = (emp.employee_profile?.employee_code || emp.employee_code || '').toLowerCase();
        const dept = (emp.employee_profile?.department || emp.department || '').toLowerCase();
        const shift = (emp.employee_profile?.shift || emp.shift || '').toLowerCase();
        const roleLabel = getRoleBadgeMeta(emp.role).label.toLowerCase();
        return (
          name.includes(q) ||
          username.includes(q) ||
          code.includes(q) ||
          dept.includes(q) ||
          shift.includes(q) ||
          roleLabel.includes(q)
        );
      })
      .sort((a, b) => {
        const aRec = recommendedRoles.includes(a.role) ? 0 : 1;
        const bRec = recommendedRoles.includes(b.role) ? 0 : 1;
        if (aRec !== bRec) return aRec - bRec;

        const aOnDuty = checkIsShiftActiveNow(a.employee_profile?.shift || a.shift) ? 0 : 1;
        const bOnDuty = checkIsShiftActiveNow(b.employee_profile?.shift || b.shift) ? 0 : 1;
        if (aOnDuty !== bOnDuty) return aOnDuty - bOnDuty;

        const aLoad = workloadMap[a.id] || 0;
        const bLoad = workloadMap[b.id] || 0;
        if (aLoad !== bLoad) return aLoad - bLoad;

        if (a.id === currentAssigneeId) return -1;
        if (b.id === currentAssigneeId) return 1;
        return getStaffDisplayName(a).localeCompare(getStaffDisplayName(b), 'vi');
      });
  }, [employees, workloadMap, searchQuery, onlyRecommended, recommendedKey, recommendedCount, currentAssigneeId]);

  // Ứng viên tối ưu nhất: đúng bộ phận (nếu có), đang trong ca, ít việc nhất, chưa phải người hiện tại
  const bestCandidate = useMemo(() => {
    const pool = filteredStaff.filter((emp) => emp.id !== currentAssigneeId);
    return pool.length > 0 ? pool[0] : null;
  }, [filteredStaff, currentAssigneeId]);

  const handleSelectStaff = async (staff: AssignableStaff) => {
    if (submitting || assigningId !== null) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setAssigningId(staff.id);
    try {
      await onAssign(staff);
    } finally {
      setAssigningId(null);
    }
  };

  const renderStaffItem = ({ item }: { item: AssignableStaff }) => {
    const displayName = getStaffDisplayName(item);
    const roleMeta = getRoleBadgeMeta(item.role);
    const dept = item.employee_profile?.department || item.department || '';
    const shift = item.employee_profile?.shift || item.shift || '';
    const empCode = item.employee_profile?.employee_code || item.employee_code || '';
    const avatarUri = resolveMobileMediaUrl(item.avatar, apiUrl);
    const isCurrent = Boolean(currentAssigneeId && item.id === currentAssigneeId);
    const isBusy = assigningId === item.id;
    const isOnDuty = checkIsShiftActiveNow(shift);
    const activeCount = workloadMap[item.id] || 0;
    const loadMeta = getWorkloadMeta(activeCount, isDark);
    const isBest = Boolean(bestCandidate && bestCandidate.id === item.id);

    return (
      <TouchableOpacity
        style={[
          styles.staffCard,
          !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
          isBest && !isCurrent && {
            borderColor: isDark ? 'rgba(16, 185, 129, 0.5)' : '#6EE7B7',
          },
          isCurrent && {
            borderColor: '#F59E0B',
            backgroundColor: isDark ? 'rgba(245, 158, 11, 0.1)' : '#FFFBEB',
          },
        ]}
        onPress={() => handleSelectStaff(item)}
        disabled={submitting || assigningId !== null}
        activeOpacity={0.75}
      >
        <View style={{ position: 'relative' }}>
          <View style={[styles.avatarBox, { borderColor: `${roleMeta.color}66` }]}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
            ) : (
              <Text style={[styles.avatarInitial, { color: roleMeta.color }]}>
                {displayName.charAt(0).toUpperCase()}
              </Text>
            )}
          </View>
          <View
            style={[
              styles.dutyDot,
              {
                backgroundColor: isOnDuty ? '#10B981' : '#94A3B8',
                borderColor: isDark ? '#0A0F1D' : '#F8FAFC',
              },
            ]}
          />
        </View>

        <View style={{ flex: 1, marginLeft: 11, marginRight: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 }}>
            <Text
              style={[styles.staffName, !isDark && { color: '#0F172A' }]}
              numberOfLines={1}
            >
              {displayName}
            </Text>
            <View
              style={[
                styles.roleBadge,
                { backgroundColor: `${roleMeta.color}20`, borderColor: `${roleMeta.color}55` },
              ]}
            >
              <Text style={[styles.roleBadgeText, { color: roleMeta.color }]}>{roleMeta.label}</Text>
            </View>
          </View>

          <View style={styles.workloadRow}>
            <View
              style={[
                styles.loadPill,
                {
                  backgroundColor: isOnDuty
                    ? (isDark ? 'rgba(16, 185, 129, 0.14)' : '#ECFDF5')
                    : (isDark ? 'rgba(148, 163, 184, 0.14)' : '#F1F5F9'),
                  borderColor: isOnDuty
                    ? (isDark ? 'rgba(16, 185, 129, 0.35)' : '#A7F3D0')
                    : (isDark ? '#334155' : '#CBD5E1'),
                },
              ]}
            >
              <Text
                style={[
                  styles.loadPillText,
                  { color: isOnDuty ? (isDark ? '#34D399' : '#059669') : (isDark ? '#94A3B8' : '#64748B') },
                ]}
              >
                {isOnDuty ? 'Đang trực' : 'Ngoài ca'}
              </Text>
            </View>

            <View
              style={[
                styles.loadPill,
                { backgroundColor: loadMeta.bg, borderColor: loadMeta.border },
              ]}
            >
              <Text style={[styles.loadPillText, { color: loadMeta.text }]}>
                {loadMeta.label}
              </Text>
            </View>

            {isBest && !isCurrent ? (
              <View style={styles.bestTag}>
                <Text style={styles.bestTagText}>Gợi ý</Text>
              </View>
            ) : null}
          </View>

          <Text style={[styles.staffMeta, !isDark && { color: '#64748B' }]} numberOfLines={1}>
            {[empCode, dept, shift].filter(Boolean).join(' • ') || `@${item.username}`}
          </Text>
        </View>

        {isBusy ? (
          <ActivityIndicator size="small" color="#F59E0B" />
        ) : isCurrent ? (
          <View style={styles.currentBadge}>
            <Ionicons name="checkmark-circle" size={14} color="#F59E0B" style={{ marginRight: 3 }} />
            <Text style={styles.currentBadgeText}>Đang nhận</Text>
          </View>
        ) : (
          <View
            style={[
              styles.assignPill,
              !isDark && { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' },
            ]}
          >
            <Ionicons name="person-add-outline" size={13} color={isDark ? '#FBBF24' : '#B45309'} style={{ marginRight: 4 }} />
            <Text style={[styles.assignPillText, !isDark && { color: '#B45309' }]}>Giao việc</Text>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.overlay}
      >
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 14) },
            !isDark && { backgroundColor: '#FFFFFF', borderTopColor: '#E2E8F0' },
          ]}
        >
          {/* Drag indicator */}
          <View style={{ alignItems: 'center', paddingBottom: 8 }}>
            <View
              style={{
                width: 38,
                height: 4,
                borderRadius: 2,
                backgroundColor: isDark ? '#334155' : '#CBD5E1',
              }}
            />
          </View>

          {/* Header */}
          <View style={[styles.headerRow, !isDark && { borderBottomColor: '#F1F5F9' }]}>
            <View style={{ flex: 1, marginRight: 10 }}>
              <Text style={[styles.title, !isDark && { color: '#0F172A' }]} numberOfLines={1}>
                {title}
              </Text>
              {subtitle ? (
                <Text style={[styles.subtitle, !isDark && { color: '#64748B' }]} numberOfLines={2}>
                  {subtitle}
                </Text>
              ) : null}
              {currentAssigneeName ? (
                <Text style={styles.currentHint} numberOfLines={1}>
                  Hiện phụ trách: {currentAssigneeName}
                </Text>
              ) : null}
            </View>
            <TouchableOpacity
              style={[styles.closeBtn, !isDark && { backgroundColor: '#F1F5F9' }]}
              onPress={onClose}
              activeOpacity={0.7}
            >
              <Ionicons name="close" size={20} color={isDark ? '#94A3B8' : '#475569'} />
            </TouchableOpacity>
          </View>

          {/* Bộ lọc bộ phận gợi ý */}
          {recommendedRoles.length > 0 && recommendedCount > 0 && employees.length > recommendedCount && (
            <View style={styles.filterRow}>
              <TouchableOpacity
                style={[
                  styles.filterChip,
                  !isDark && !onlyRecommended && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
                  onlyRecommended && styles.filterChipActive,
                ]}
                onPress={() => {
                  setOnlyRecommended(true);
                  Haptics.selectionAsync();
                }}
                activeOpacity={0.75}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    !isDark && !onlyRecommended && { color: '#475569' },
                    onlyRecommended && styles.filterChipTextActive,
                  ]}
                >
                  {recommendedLabel} ({recommendedCount})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.filterChip,
                  !isDark && onlyRecommended && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
                  !onlyRecommended && styles.filterChipActive,
                ]}
                onPress={() => {
                  setOnlyRecommended(false);
                  Haptics.selectionAsync();
                }}
                activeOpacity={0.75}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    !isDark && onlyRecommended && { color: '#475569' },
                    !onlyRecommended && styles.filterChipTextActive,
                  ]}
                >
                  Hỗ trợ hiện trường ({employees.length})
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Ô tìm kiếm */}
          <View
            style={[
              styles.searchBox,
              !isDark && { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1' },
            ]}
          >
            <Ionicons name="search-outline" size={16} color={isDark ? '#64748B' : '#94A3B8'} />
            <TextInput
              style={[styles.searchInput, !isDark && { color: '#0F172A' }]}
              placeholder="Tìm tên nhân viên, mã NV, ca trực..."
              placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery ? (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={16} color="#94A3B8" />
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Gợi ý phân công tối ưu 1 chạm */}
          {!loading && bestCandidate && !searchQuery.trim() && (
            <TouchableOpacity
              style={[
                styles.smartBanner,
                !isDark && { backgroundColor: '#ECFDF5', borderColor: '#6EE7B7' },
              ]}
              onPress={() => handleSelectStaff(bestCandidate)}
              disabled={submitting || assigningId !== null}
              activeOpacity={0.82}
            >
              <View style={styles.smartIconWrap}>
                <Ionicons name="flash" size={14} color="#0A0F1D" />
              </View>
              <View style={{ flex: 1, marginHorizontal: 9 }}>
                <Text style={[styles.smartTitle, !isDark && { color: '#065F46' }]} numberOfLines={1}>
                  Gợi ý tối ưu: {getStaffDisplayName(bestCandidate)}
                </Text>
                <Text style={[styles.smartSub, !isDark && { color: '#047857' }]} numberOfLines={1}>
                  {checkIsShiftActiveNow(bestCandidate.employee_profile?.shift || bestCandidate.shift)
                    ? 'Đang trong ca'
                    : 'Sẵn sàng hỗ trợ'} • {getWorkloadMeta(workloadMap[bestCandidate.id] || 0, isDark).label}
                </Text>
              </View>
              <View style={styles.smartCta}>
                <Text style={styles.smartCtaText}>Giao nhanh</Text>
              </View>
            </TouchableOpacity>
          )}

          {/* Danh sách nhân viên */}
          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color="#F59E0B" />
              <Text style={[styles.emptyText, !isDark && { color: '#64748B' }]}>
                Đang tải danh sách nhân sự...
              </Text>
            </View>
          ) : filteredStaff.length === 0 ? (
            <View style={styles.centerBox}>
              <Ionicons name="people-outline" size={44} color={isDark ? '#475569' : '#CBD5E1'} />
              <Text style={[styles.emptyText, !isDark && { color: '#64748B' }]}>
                Không tìm thấy nhân viên phù hợp
              </Text>
            </View>
          ) : (
            <FlatList
              data={filteredStaff}
              keyExtractor={(item) => String(item.id)}
              renderItem={renderStaffItem}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 12 }}
            />
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#111827',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '85%',
    minHeight: '52%',
    paddingHorizontal: 18,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
    marginBottom: 12,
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
  currentHint: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#F59E0B',
    marginTop: 4,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  filterChip: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#0A0F1D',
    borderWidth: 1,
    borderColor: '#1F2937',
    alignItems: 'center',
  },
  filterChipActive: {
    backgroundColor: '#F59E0B',
    borderColor: '#F59E0B',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#94A3B8',
  },
  filterChipTextActive: {
    color: '#0A0F1D',
    fontWeight: '800',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A0F1D',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
    paddingHorizontal: 12,
    height: 40,
    marginBottom: 12,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#F8FAFC',
  },
  centerBox: {
    paddingVertical: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    marginTop: 10,
    fontSize: 13,
    color: '#94A3B8',
  },
  staffCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A0F1D',
    borderRadius: 14,
    padding: 11,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  avatarBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#1E293B',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarInitial: {
    fontSize: 16,
    fontWeight: '900',
  },
  staffName: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  roleBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  roleBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  staffMeta: {
    fontSize: 11.5,
    color: '#94A3B8',
    marginTop: 3,
  },
  currentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.45)',
    borderRadius: 9,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  currentBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#F59E0B',
  },
  assignPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  assignPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FBBF24',
  },
  dutyDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 2,
  },
  workloadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 4,
  },
  loadPill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    borderWidth: 1,
  },
  loadPillText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  bestTag: {
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
  },
  bestTagText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#F59E0B',
  },
  smartBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.45)',
    borderRadius: 13,
    paddingHorizontal: 10,
    paddingVertical: 9,
    marginBottom: 10,
  },
  smartIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  smartTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#6EE7B7',
  },
  smartSub: {
    fontSize: 11,
    fontWeight: '600',
    color: '#A7F3D0',
    marginTop: 1,
  },
  smartCta: {
    backgroundColor: '#10B981',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  smartCtaText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#0A0F1D',
  },
});

