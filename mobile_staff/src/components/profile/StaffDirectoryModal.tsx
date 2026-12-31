import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  FlatList,
  ScrollView,
  ActivityIndicator,
  Image,
  StyleSheet,
  Alert,
  RefreshControl,
  Animated,
  PanResponder,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import apiClient from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import { useAppTheme, resolveMobileMediaUrl } from '../../contexts/ThemeContext';
import { safeOpenUrl } from '../../utils/linking';

export interface StaffDirectoryModalProps {
  visible: boolean;
  onClose: () => void;
}

const ROLE_FILTERS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'housekeeper', label: 'Buồng phòng' },
  { key: 'service_staff', label: 'Phục vụ' },
  { key: 'technician', label: 'Kỹ thuật' },
  { key: 'receptionist', label: 'Lễ tân' },
  { key: 'cashier', label: 'Thu ngân' },
  { key: 'manager', label: 'Quản lý' },
];

const EXTRA_SHIFT_FILTERS = [
  { key: 'all', label: 'Tất cả ca' },
  { key: 'hành chính', label: 'Hành chính' },
  { key: 'gãy', label: 'Ca Gãy' },
  { key: 'xoay', label: 'Ca Xoay' },
];

const getRoleMeta = (role?: string) => {
  switch (role) {
    case 'owner':
      return { label: 'Chủ KS', color: '#F59E0B' };
    case 'admin':
      return { label: 'Quản trị', color: '#A855F7' };
    case 'manager':
      return { label: 'Quản lý', color: '#3B82F6' };
    case 'receptionist':
      return { label: 'Lễ tân', color: '#10B981' };
    case 'cashier':
      return { label: 'Thu ngân', color: '#06B6D4' };
    case 'housekeeper':
      return { label: 'Buồng phòng', color: '#F97316' };
    case 'service_staff':
      return { label: 'Phục vụ', color: '#EC4899' };
    case 'technician':
      return { label: 'Kỹ thuật', color: '#6366F1' };
    default:
      return { label: role || 'Nhân sự', color: '#64748B' };
  }
};

// Loại bỏ cụm tiếng Anh thừa trong ngoặc ở chức danh / vai trò (VD: "Nhân Viên Lễ Tân (Receptionist)" -> "Nhân Viên Lễ Tân")
const stripEnglishParens = (raw?: string | null): string => {
  const s = String(raw || '').trim();
  if (!s) return '';
  return s.replace(/\s*\(\s*[A-Za-z][A-Za-z\s/&.-]*\s*\)\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
};

// Phân loại ca làm việc khớp với chuẩn 0007_normalize_employee_shifts_and_positions
const parseShiftInfo = (rawShift?: string) => {
  const clean = (rawShift || '').trim();
  if (!clean) {
    return {
      bucket: 'other' as const,
      title: 'Chưa xếp ca',
      hours: '',
      color: '#64748B',
      icon: 'time-outline' as const,
    };
  }

  const low = clean.toLowerCase();
  const parenMatch = clean.match(/^(.+?)\s*\((.+)\)$/);
  const title = parenMatch ? parenMatch[1].trim() : clean;
  const hours = parenMatch ? parenMatch[2].trim() : '';

  if (low.includes('gãy')) {
    return { bucket: 'other' as const, title, hours, color: '#EC4899', icon: 'git-compare-outline' as const };
  }
  if (low.includes('xoay')) {
    return { bucket: 'other' as const, title, hours, color: '#8B5CF6', icon: 'repeat-outline' as const };
  }
  if (low.includes('hành chính')) {
    return { bucket: 'other' as const, title, hours, color: '#10B981', icon: 'briefcase-outline' as const };
  }
  if (low.includes('đêm')) {
    return { bucket: 'night' as const, title, hours, color: '#6366F1', icon: 'moon-outline' as const };
  }
  if (low.includes('chiều')) {
    return { bucket: 'afternoon' as const, title, hours, color: '#F97316', icon: 'partly-sunny-outline' as const };
  }
  if (low.includes('sáng')) {
    return { bucket: 'morning' as const, title, hours, color: '#F59E0B', icon: 'sunny-outline' as const };
  }

  return { bucket: 'other' as const, title, hours, color: '#38BDF8', icon: 'time-outline' as const };
};

// Kiểm tra ca làm việc có đang trong khung giờ trực thực tế hiện tại hay không
const checkIsShiftActiveNow = (rawShift?: string, nowDate: Date = new Date()): boolean => {
  const clean = (rawShift || '').trim();
  if (!clean) return false;
  const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();

  // 1. Ưu tiên parse các khoảng giờ thực tế dạng "HH:MM - HH:MM" (hỗ trợ cả ca qua đêm & ca gãy nhiều khung giờ)
  const rangeRegex = /(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})/g;
  let match: RegExpExecArray | null;
  let foundRange = false;
  while ((match = rangeRegex.exec(clean)) !== null) {
    foundRange = true;
    const startMin = parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
    const endMin = parseInt(match[3], 10) * 60 + parseInt(match[4], 10);
    if (startMin <= endMin) {
      if (nowMin >= startMin && nowMin < endMin) return true;
    } else {
      // Ca qua đêm (vd: 22:00 - 06:00)
      if (nowMin >= startMin || nowMin < endMin) return true;
    }
  }
  if (foundRange) return false;

  // 2. Fallback theo tên ca nếu chưa ghi giờ cụ thể
  const low = clean.toLowerCase();
  if (low.includes('sáng')) return nowMin >= 6 * 60 && nowMin < 14 * 60;
  if (low.includes('chiều')) return nowMin >= 14 * 60 && nowMin < 22 * 60;
  if (low.includes('đêm')) return nowMin >= 22 * 60 || nowMin < 6 * 60;
  if (low.includes('hành chính')) return nowMin >= 8 * 60 && nowMin < 17 * 60;
  return false;
};

const formatDateVi = (raw?: string | null): string => {
  if (!raw) return 'Chưa cập nhật';
  const d = new Date(raw);
  if (isNaN(d.getTime())) return String(raw);
  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mo}/${yyyy}`;
};

const formatDateTimeVi = (raw?: string | null): string | null => {
  if (!raw) return null;
  const d = new Date(raw);
  if (isNaN(d.getTime())) return null;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${hh}:${mm} • ${dd}/${mo}/${yyyy}`;
};

export default function StaffDirectoryModal({ visible, onClose }: StaffDirectoryModalProps) {
  const { apiUrl, user } = useAuth();
  const { colors, isDark, hotelName } = useAppTheme();
  const insets = useSafeAreaInsets();

  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [shiftTab, setShiftTab] = useState<'all' | 'morning' | 'afternoon' | 'night' | 'other'>('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [extraShiftFilter, setExtraShiftFilter] = useState('all');
  const [onlyOnDuty, setOnlyOnDuty] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<any | null>(null);

  const translateY = useRef(new Animated.Value(0)).current;
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) => gs.dy > 4,
      onPanResponderMove: (_, gs) => {
        if (gs.dy > 0) translateY.setValue(gs.dy);
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dy > 90 || gs.vy > 0.8) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          Animated.timing(translateY, {
            toValue: 600,
            duration: 180,
            useNativeDriver: true,
          }).start(() => onCloseRef.current());
        } else {
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: true,
            bounciness: 6,
          }).start();
        }
      },
    })
  ).current;

  const fetchEmployees = useCallback(async (isPull = false) => {
    if (isPull) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await apiClient.get('/auth/admin/employees/?no_page=true');
      const list = res.data?.employees || res.data?.results || res.data?.data || res.data || [];
      setEmployees(Array.isArray(list) ? list : []);
    } catch (err: any) {
      console.warn('Lỗi tải danh bạ nhân sự:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      translateY.setValue(0);
      fetchEmployees(false);
    } else {
      setSelectedEmployee(null);
    }
  }, [visible, fetchEmployees, translateY]);

  const isCurrentUser = useCallback(
    (emp: any) => {
      if (!emp || !user) return false;
      if (user.id && emp.id && Number(emp.id) === Number(user.id)) return true;
      if (
        user.username &&
        emp.username &&
        String(emp.username).trim().toLowerCase() === String(user.username).trim().toLowerCase()
      ) {
        return true;
      }
      return false;
    },
    [user]
  );

  // Tách hồ sơ của bản thân (chỉ hiển thị tóm tắt ca trực riêng) và danh sách đồng nghiệp cần liên hệ
  const { myEmployee, colleagues } = useMemo(() => {
    let me: any | null = null;
    const others: any[] = [];
    employees.forEach((emp) => {
      if (!me && isCurrentUser(emp)) {
        me = emp;
      } else {
        others.push(emp);
      }
    });
    return { myEmployee: me, colleagues: others };
  }, [employees, isCurrentUser]);

  // Đếm quân số theo ca trực dựa trên đúng tập đồng nghiệp hiển thị (khớp 100% với dòng tiêu đề phụ & danh sách lọc)
  const shiftStats = useMemo(() => {
    let morning = 0;
    let afternoon = 0;
    let night = 0;
    let other = 0;
    colleagues.forEach((emp) => {
      const info = parseShiftInfo(emp.employee_profile?.shift || emp.shift);
      if (info.bucket === 'morning') morning += 1;
      else if (info.bucket === 'afternoon') afternoon += 1;
      else if (info.bucket === 'night') night += 1;
      else other += 1;
    });
    const onDutyColleagues = colleagues.filter(
      (emp) =>
        emp.is_active !== false && checkIsShiftActiveNow(emp.employee_profile?.shift || emp.shift)
    ).length;
    return { total: colleagues.length, morning, afternoon, night, other, onDutyColleagues };
  }, [colleagues]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = colleagues.filter((emp) => {
      const rawShift = String(emp.employee_profile?.shift || emp.shift || '');
      const shiftInfo = parseShiftInfo(rawShift);
      const isActive = emp.is_active !== false;

      if (onlyOnDuty && (!isActive || !checkIsShiftActiveNow(rawShift))) {
        return false;
      }

      if (shiftTab !== 'all' && shiftInfo.bucket !== shiftTab) {
        return false;
      }

      if (extraShiftFilter !== 'all' && !rawShift.toLowerCase().includes(extraShiftFilter)) {
        return false;
      }

      if (roleFilter !== 'all') {
        if (roleFilter === 'manager') {
          if (!['manager', 'owner', 'admin'].includes(emp.role)) return false;
        } else if (emp.role !== roleFilter) {
          return false;
        }
      }

      if (q) {
        const fullName = String(
          emp.full_name || `${emp.first_name || ''} ${emp.last_name || ''}` || emp.username || ''
        ).toLowerCase();
        const phone = String(emp.phone_number || '').toLowerCase();
        const email = String(emp.email || '').toLowerCase();
        const code = String(emp.employee_profile?.employee_code || emp.employee_code || '').toLowerCase();
        const dept = String(emp.employee_profile?.department || emp.department || '').toLowerCase();
        const pos = String(emp.employee_profile?.position || emp.position || '').toLowerCase();
        if (
          !fullName.includes(q) &&
          !phone.includes(q) &&
          !email.includes(q) &&
          !code.includes(q) &&
          !dept.includes(q) &&
          !pos.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });

    // Ưu tiên nhân sự đang trong ca trực và đang hoạt động lên trước
    return matched.slice().sort((a, b) => {
      const activeA = a.is_active !== false;
      const activeB = b.is_active !== false;
      if (activeA !== activeB) return activeA ? -1 : 1;
      const onDutyA = activeA && checkIsShiftActiveNow(a.employee_profile?.shift || a.shift);
      const onDutyB = activeB && checkIsShiftActiveNow(b.employee_profile?.shift || b.shift);
      if (onDutyA !== onDutyB) return onDutyA ? -1 : 1;
      return 0;
    });
  }, [colleagues, onlyOnDuty, shiftTab, extraShiftFilter, roleFilter, searchQuery]);

  const activeAdvancedFilterCount =
    (roleFilter !== 'all' ? 1 : 0) +
    (extraShiftFilter !== 'all' ? 1 : 0) +
    (onlyOnDuty ? 1 : 0);

  const resetAllFilters = () => {
    Haptics.selectionAsync();
    setShiftTab('all');
    setRoleFilter('all');
    setExtraShiftFilter('all');
    setOnlyOnDuty(false);
    setSearchQuery('');
  };

  const emailStaff = (email?: string, name?: string) => {
    if (!email) {
      Alert.alert('Chưa có Email', `${name || 'Nhân viên này'} chưa cập nhật địa chỉ email.`);
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    safeOpenUrl(`mailto:${email}`, 'Thiết bị không hỗ trợ gửi email.');
  };

  const callStaff = (phone?: string, name?: string) => {
    if (!phone) {
      Alert.alert('Chưa có SĐT', `${name || 'Nhân viên này'} chưa cập nhật số điện thoại.`);
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    safeOpenUrl(`tel:${phone}`, 'Thiết bị không hỗ trợ thực hiện cuộc gọi.');
  };

  const smsStaff = (phone?: string, name?: string) => {
    if (!phone) {
      Alert.alert('Chưa có SĐT', `${name || 'Nhân viên này'} chưa cập nhật số điện thoại.`);
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const body = encodeURIComponent(`[${hotelName || 'TA Luxury'}] Chào ${name || 'bạn'}, `);
    safeOpenUrl(`sms:${phone}?body=${body}`, 'Thiết bị không hỗ trợ nhắn tin SMS.');
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (selectedEmployee) {
          setSelectedEmployee(null);
        } else {
          onClose();
        }
      }}
    >
      <View style={styles.overlay}>
        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: isDark ? '#0A0F1D' : '#F8FAFC',
              borderTopColor: colors.border,
              paddingBottom: Math.max(insets.bottom, 8),
              transform: [{ translateY }],
            },
          ]}
        >
          {/* Drag indicator (vuốt xuống để đóng) */}
          <View style={styles.dragHandleWrap} {...panResponder.panHandlers}>
            <View style={[styles.dragHandle, { backgroundColor: isDark ? '#334155' : '#CBD5E1' }]} />
          </View>

          {/* 1. Header */}
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <View style={{ flex: 1, marginRight: 10 }}>
              <Text style={styles.brandSub}>
                ĐỒNG NGHIỆP • {filteredEmployees.length}/{colleagues.length} NGƯỜI ({shiftStats.onDutyColleagues} ĐANG TRỰC)
              </Text>
              <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>
                Danh Bạ & Ca Trực
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.iconBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                fetchEmployees(true);
              }}
              activeOpacity={0.7}
            >
              <Ionicons name="refresh" size={17} color="#F59E0B" />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.iconBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={onClose}
              activeOpacity={0.7}
            >
              <Ionicons name="close" size={19} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {/* 2. Dải KPI Quân Số Theo Ca (5 cột cân đối, chạm để lọc nhanh) */}
          <View style={styles.kpiBar}>
            {[
              { key: 'all' as const, label: 'Tất cả', count: shiftStats.total, color: isDark ? '#F8FAFC' : '#0F172A' },
              { key: 'morning' as const, label: 'Sáng', count: shiftStats.morning, color: '#F59E0B' },
              { key: 'afternoon' as const, label: 'Chiều', count: shiftStats.afternoon, color: '#F97316' },
              { key: 'night' as const, label: 'Đêm', count: shiftStats.night, color: '#6366F1' },
              { key: 'other' as const, label: 'HC/Khác', count: shiftStats.other, color: isDark ? '#34D399' : '#059669' },
            ].map((item) => {
              const selected = shiftTab === item.key;
              return (
                <TouchableOpacity
                  key={item.key}
                  style={[
                    styles.kpiCard,
                    {
                      backgroundColor: selected
                        ? isDark
                          ? 'rgba(245, 158, 11, 0.14)'
                          : 'rgba(245, 158, 11, 0.12)'
                        : colors.card,
                      borderColor: selected ? '#F59E0B' : colors.border,
                    },
                  ]}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setShiftTab(item.key);
                    if (item.key !== 'all' && item.key !== 'other') {
                      setExtraShiftFilter('all');
                    }
                  }}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.kpiNumber, { color: selected ? '#F59E0B' : item.color }]}>
                    {item.count}
                  </Text>
                  <Text
                    style={[
                      styles.kpiLabel,
                      { color: selected ? (isDark ? '#FBBF24' : '#B45309') : colors.textMuted },
                    ]}
                    numberOfLines={1}
                  >
                    {item.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* 2b. Dải tóm tắt ca trực của chính tài khoản đang đăng nhập (không hiện lẫn trong list đồng nghiệp) */}
          {myEmployee && (() => {
            const myRawShift = myEmployee.employee_profile?.shift || myEmployee.shift;
            const myShift = parseShiftInfo(myRawShift);
            const myOnDuty = myEmployee.is_active !== false && checkIsShiftActiveNow(myRawShift);
            return (
              <View
                style={[
                  styles.myShiftBanner,
                  {
                    backgroundColor: isDark ? 'rgba(245, 158, 11, 0.1)' : '#FFFBEB',
                    borderColor: isDark ? 'rgba(245, 158, 11, 0.32)' : '#FDE68A',
                  },
                ]}
              >
                <Ionicons name="person-circle-outline" size={16} color="#F59E0B" style={{ marginRight: 6 }} />
                <Text
                  style={{ flex: 1, fontSize: 11.5, fontWeight: '700', color: isDark ? '#FDE68A' : '#92400E' }}
                  numberOfLines={1}
                >
                  Ca của bạn: <Text style={{ fontWeight: '800' }}>{myShift.title}</Text>
                  {myShift.hours ? ` (${myShift.hours})` : ''}
                </Text>
                {myOnDuty ? (
                  <View style={styles.onDutyPill}>
                    <View style={styles.onDutyDot} />
                    <Text style={styles.onDutyPillText}>Đang trực</Text>
                  </View>
                ) : null}
              </View>
            );
          })()}

          {/* 3. Ô Tìm Kiếm + Nút [Lọc ▾] Gọn Trên 1 Dòng */}
          <View style={styles.searchRow}>
            <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Ionicons name="search-outline" size={16} color={colors.textSubtle} style={{ marginRight: 8 }} />
              <TextInput
                style={[styles.searchInput, { color: colors.text }]}
                placeholder="Tìm tên, mã NV, SĐT, chức danh..."
                placeholderTextColor={colors.textSubtle}
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {searchQuery ? (
                <TouchableOpacity onPress={() => setSearchQuery('')} style={{ padding: 4 }}>
                  <Ionicons name="close-circle" size={16} color={colors.textSubtle} />
                </TouchableOpacity>
              ) : null}
            </View>

            <TouchableOpacity
              style={[
                styles.filterToggleBtn,
                {
                  backgroundColor:
                    showFilters || activeAdvancedFilterCount > 0
                      ? 'rgba(245, 158, 11, 0.16)'
                      : colors.card,
                  borderColor:
                    showFilters || activeAdvancedFilterCount > 0 ? '#F59E0B' : colors.border,
                },
              ]}
              onPress={() => {
                Haptics.selectionAsync();
                setShowFilters((prev) => !prev);
              }}
              activeOpacity={0.75}
            >
              <Ionicons
                name={showFilters ? 'options' : 'options-outline'}
                size={15}
                color={showFilters || activeAdvancedFilterCount > 0 ? '#F59E0B' : colors.textMuted}
                style={{ marginRight: 5 }}
              />
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '800',
                  color:
                    showFilters || activeAdvancedFilterCount > 0
                      ? isDark
                        ? '#FBBF24'
                        : '#B45309'
                      : colors.textMuted,
                }}
              >
                Lọc{activeAdvancedFilterCount > 0 ? ` (${activeAdvancedFilterCount})` : ''}
              </Text>
              <Ionicons
                name={showFilters ? 'chevron-up' : 'chevron-down'}
                size={12}
                color={showFilters || activeAdvancedFilterCount > 0 ? '#F59E0B' : colors.textSubtle}
                style={{ marginLeft: 3 }}
              />
            </TouchableOpacity>
          </View>

          {/* 3b. Thanh tóm tắt bộ lọc khi đang thu gọn */}
          {!showFilters && activeAdvancedFilterCount > 0 && (
            <View
              style={[
                styles.activeSummaryBar,
                {
                  backgroundColor: isDark ? 'rgba(245, 158, 11, 0.1)' : '#FFFBEB',
                  borderColor: isDark ? 'rgba(245, 158, 11, 0.3)' : '#FDE68A',
                },
              ]}
            >
              <Text
                style={{
                  flex: 1,
                  fontSize: 11.5,
                  fontWeight: '700',
                  color: isDark ? '#FBBF24' : '#B45309',
                }}
                numberOfLines={1}
              >
                Đang lọc:{' '}
                {[
                  onlyOnDuty ? 'Đang trực' : null,
                  roleFilter !== 'all' ? ROLE_FILTERS.find((r) => r.key === roleFilter)?.label : null,
                  extraShiftFilter !== 'all'
                    ? EXTRA_SHIFT_FILTERS.find((s) => s.key === extraShiftFilter)?.label
                    : null,
                ]
                  .filter(Boolean)
                  .join(' • ')}
              </Text>
              <TouchableOpacity onPress={resetAllFilters} activeOpacity={0.7}>
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#EF4444' }}>Xóa lọc</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* 3c. Panel Lọc Mở Rộng (Bộ phận & Ca đặc biệt) */}
          {showFilters && (
            <View
              style={[
                styles.filterPanel,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.filterSectionLabel, { color: colors.textMuted }]}>
                Trạng thái ca trực
              </Text>
              <View style={{ flexDirection: 'row', marginBottom: 8 }}>
                <TouchableOpacity
                  style={[
                    styles.chip,
                    {
                      flexDirection: 'row',
                      alignItems: 'center',
                      backgroundColor: onlyOnDuty
                        ? 'rgba(16, 185, 129, 0.18)'
                        : isDark
                          ? '#0F172A'
                          : '#F8FAFC',
                      borderColor: onlyOnDuty ? '#10B981' : colors.border,
                    },
                  ]}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setOnlyOnDuty((prev) => !prev);
                  }}
                  activeOpacity={0.75}
                >
                  <View
                    style={[
                      styles.onDutyDot,
                      { backgroundColor: onlyOnDuty ? '#10B981' : '#64748B', marginRight: 6 },
                    ]}
                  />
                  <Text
                    style={[
                      styles.chipText,
                      { color: onlyOnDuty ? (isDark ? '#34D399' : '#047857') : colors.textMuted },
                    ]}
                  >
                    Chỉ hiện đang trực ({shiftStats.onDutyColleagues})
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={[styles.filterSectionLabel, { color: colors.textMuted }]}>Bộ phận / Vai trò</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, paddingBottom: 8 }}
              >
                {ROLE_FILTERS.map((r) => {
                  const active = roleFilter === r.key;
                  return (
                    <TouchableOpacity
                      key={r.key}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? '#F59E0B' : isDark ? '#0F172A' : '#F8FAFC',
                          borderColor: active ? '#F59E0B' : colors.border,
                        },
                      ]}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setRoleFilter(r.key);
                      }}
                      activeOpacity={0.75}
                    >
                      <Text style={[styles.chipText, { color: active ? '#0A0F1D' : colors.textMuted }]}>
                        {r.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <Text style={[styles.filterSectionLabel, { color: colors.textMuted }]}>
                Ca Hành chính / Ca linh hoạt
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {EXTRA_SHIFT_FILTERS.map((s) => {
                  const active = extraShiftFilter === s.key;
                  return (
                    <TouchableOpacity
                      key={s.key}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active
                            ? 'rgba(56, 189, 248, 0.18)'
                            : isDark
                              ? '#0F172A'
                              : '#F8FAFC',
                          borderColor: active ? '#38BDF8' : colors.border,
                        },
                      ]}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setExtraShiftFilter(s.key);
                        if (s.key !== 'all') setShiftTab('all');
                      }}
                      activeOpacity={0.75}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: active ? (isDark ? '#7DD3FC' : '#0284C7') : colors.textMuted },
                        ]}
                      >
                        {s.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* 4. Danh Sách Thẻ Nhân Viên (Bố cục 3 tầng thoáng, không cắt chữ) */}
          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color="#F59E0B" />
              <Text style={[styles.loadingText, { color: colors.textMuted }]}>
                Đang tải danh sách nhân sự...
              </Text>
            </View>
          ) : filteredEmployees.length === 0 ? (
            <View style={styles.centerBox}>
              <Ionicons name="people-outline" size={48} color={isDark ? '#334155' : '#CBD5E1'} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                Không tìm thấy nhân sự phù hợp
              </Text>
              <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                Thử chọn ca khác hoặc xóa bộ lọc đang áp dụng.
              </Text>
              {(shiftTab !== 'all' || activeAdvancedFilterCount > 0 || searchQuery.trim()) && (
                <TouchableOpacity style={styles.resetEmptyBtn} onPress={resetAllFilters} activeOpacity={0.8}>
                  <Text style={styles.resetEmptyBtnText}>Hiển thị tất cả nhân sự</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <FlatList
              data={filteredEmployees}
              keyExtractor={(item) => String(item.id)}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 24, paddingTop: 2 }}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => fetchEmployees(true)}
                  tintColor="#F59E0B"
                  colors={['#F59E0B']}
                  progressBackgroundColor={isDark ? '#1E293B' : '#FFFFFF'}
                />
              }
              renderItem={({ item }) => {
                const fullName =
                  item.full_name ||
                  [item.first_name, item.last_name].filter(Boolean).join(' ') ||
                  item.username;
                const roleMeta = getRoleMeta(item.role);
                const profile = item.employee_profile || {};
                const empCode = profile.employee_code || `NV-${item.id}`;
                const department = profile.department || 'Vận hành';
                const position = stripEnglishParens(profile.position || '');
                const rawShift = profile.shift || item.shift;
                const shiftInfo = parseShiftInfo(rawShift);
                const avatarUri = resolveMobileMediaUrl(item.avatar, apiUrl);
                const isActive = item.is_active !== false;
                const isOnDuty = isActive && checkIsShiftActiveNow(rawShift);

                return (
                  <TouchableOpacity
                    style={[
                      styles.empCard,
                      { backgroundColor: colors.card, borderColor: colors.border },
                      !isActive && { opacity: 0.62 },
                    ]}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setSelectedEmployee(item);
                    }}
                    activeOpacity={0.82}
                  >
                    {/* Tầng 1: Avatar + Tên đầy đủ + Vai trò + Chức danh/Mã NV */}
                    <View style={styles.cardHeaderRow}>
                      <View style={[styles.avatarBox, { borderColor: `${roleMeta.color}77` }]}>
                        {avatarUri ? (
                          <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
                        ) : (
                          <Text style={[styles.avatarInitial, { color: roleMeta.color }]}>
                            {(fullName || 'N').trim().charAt(0).toUpperCase()}
                          </Text>
                        )}
                        <View
                          style={[
                            styles.statusDot,
                            {
                              backgroundColor: isOnDuty ? '#10B981' : isActive ? '#38BDF8' : '#94A3B8',
                              borderColor: colors.card,
                            },
                          ]}
                        />
                      </View>

                      <View style={{ flex: 1, marginLeft: 11 }}>
                        <View style={styles.nameRoleRow}>
                          <Text style={[styles.empName, { color: colors.text }]} numberOfLines={1}>
                            {fullName}
                          </Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                            <View
                              style={[
                                styles.rolePill,
                                { backgroundColor: `${roleMeta.color}1C`, borderColor: `${roleMeta.color}44` },
                              ]}
                            >
                              <Text style={[styles.rolePillText, { color: roleMeta.color }]}>
                                {roleMeta.label}
                              </Text>
                            </View>
                            <Ionicons name="chevron-forward" size={14} color={colors.textSubtle} />
                          </View>
                        </View>

                        <Text style={[styles.empPosition, { color: colors.textMuted }]} numberOfLines={1}>
                          {empCode} • {position || department}
                        </Text>
                      </View>
                    </View>

                    {/* Tầng 2: Thanh Ca Trực đầy đủ giờ giấc + Trạng thái Đang trực */}
                    <View
                      style={[
                        styles.shiftStrip,
                        {
                          backgroundColor: isDark ? 'rgba(15, 23, 42, 0.75)' : '#F8FAFC',
                          borderColor: isOnDuty ? 'rgba(16, 185, 129, 0.45)' : `${shiftInfo.color}38`,
                        },
                      ]}
                    >
                      <Ionicons
                        name={shiftInfo.icon}
                        size={14}
                        color={shiftInfo.color}
                        style={{ marginRight: 6 }}
                      />
                      <Text style={[styles.shiftTitleText, { color: shiftInfo.color }]} numberOfLines={1}>
                        {shiftInfo.title}
                      </Text>
                      {shiftInfo.hours ? (
                        <Text style={[styles.shiftHoursText, { color: colors.textMuted }]} numberOfLines={1}>
                          • {shiftInfo.hours}
                        </Text>
                      ) : (
                        <View style={{ flex: 1 }} />
                      )}
                      {isOnDuty ? (
                        <View style={styles.onDutyPill}>
                          <View style={styles.onDutyDot} />
                          <Text style={styles.onDutyPillText}>Đang trực</Text>
                        </View>
                      ) : null}
                    </View>

                    {/* Tầng 3: SĐT + Nút Nhắn tin / Gọi điều phối rõ ràng */}
                    <View style={[styles.cardFooterRow, { borderTopColor: colors.border }]}>
                      <View style={styles.phoneInfoWrap}>
                        <Ionicons
                          name={item.phone_number ? 'call-outline' : 'alert-circle-outline'}
                          size={13}
                          color={item.phone_number ? colors.textSubtle : '#94A3B8'}
                          style={{ marginRight: 5 }}
                        />
                        <Text
                          style={[
                            styles.phoneNumberText,
                            { color: item.phone_number ? colors.text : colors.textSubtle },
                          ]}
                          numberOfLines={1}
                        >
                          {item.phone_number || 'Chưa có SĐT'}
                        </Text>
                      </View>

                      <View style={styles.footerActions}>
                        <TouchableOpacity
                          style={[
                            styles.smsActionPill,
                            !isDark && { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
                            !item.phone_number && { opacity: 0.35 },
                          ]}
                          onPress={() => smsStaff(item.phone_number, fullName)}
                          activeOpacity={0.75}
                        >
                          <Ionicons name="chatbubble-ellipses-outline" size={13} color="#D97706" style={{ marginRight: 4 }} />
                          <Text style={[styles.smsActionText, !isDark && { color: '#B45309' }]}>Nhắn tin</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[
                            styles.callActionPill,
                            !item.phone_number && { opacity: 0.35 },
                          ]}
                          onPress={() => callStaff(item.phone_number, fullName)}
                          activeOpacity={0.8}
                        >
                          <Ionicons name="call" size={13} color="#FFFFFF" style={{ marginRight: 4 }} />
                          <Text style={styles.callActionText}>Gọi ngay</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          )}
        </Animated.View>

        {/* Sheet Chi Tiết Nhân Viên (render trực tiếp trong Modal để tránh lỗi nested Modal trên iOS) */}
        {selectedEmployee && (() => {
          const detailName =
            selectedEmployee.full_name ||
            [selectedEmployee.first_name, selectedEmployee.last_name].filter(Boolean).join(' ') ||
            selectedEmployee.username;
          const detailRole = getRoleMeta(selectedEmployee.role);
          const detailProfile = selectedEmployee.employee_profile || {};
          const detailRawShift = detailProfile.shift || selectedEmployee.shift || '';
          const detailShift = parseShiftInfo(detailRawShift);
          const detailAvatar = resolveMobileMediaUrl(selectedEmployee.avatar, apiUrl);
          const detailActive = selectedEmployee.is_active !== false;
          const detailOnDuty = detailActive && checkIsShiftActiveNow(detailRawShift);
          const detailEmpCode = detailProfile.employee_code || `NV-${selectedEmployee.id}`;
          const detailDept = detailProfile.department || 'Vận hành khách sạn';
          const detailPos =
            stripEnglishParens(detailProfile.position || selectedEmployee.role_display) || detailRole.label;
          const detailLastLogin = formatDateTimeVi(selectedEmployee.last_login);

          return (
            <View style={styles.detailBackdrop}>
              <TouchableOpacity
                style={StyleSheet.absoluteFill}
                activeOpacity={1}
                onPress={() => setSelectedEmployee(null)}
              />
              <View
                style={[
                  styles.detailSheet,
                  {
                    backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                    borderTopColor: colors.border,
                    paddingBottom: Math.max(insets.bottom, 16),
                  },
                ]}
              >
                <View style={styles.dragHandleWrap}>
                  <View style={[styles.dragHandle, { backgroundColor: isDark ? '#334155' : '#CBD5E1' }]} />
                </View>

                <View style={[styles.detailHeader, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.detailHeaderTitle, { color: colors.text }]}>
                    Hồ Sơ Nhân Viên
                  </Text>
                  <TouchableOpacity
                    style={[styles.iconBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                    onPress={() => setSelectedEmployee(null)}
                    activeOpacity={0.75}
                  >
                    <Ionicons name="close" size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>

                <ScrollView
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16 }}
                >
                  {/* Profile Hero */}
                  <View style={styles.detailHero}>
                    <View style={[styles.detailAvatarBox, { borderColor: `${detailRole.color}88` }]}>
                      {detailAvatar ? (
                        <Image source={{ uri: detailAvatar }} style={styles.detailAvatarImg} />
                      ) : (
                        <Text style={[styles.detailAvatarInitial, { color: detailRole.color }]}>
                          {(detailName || 'N').trim().charAt(0).toUpperCase()}
                        </Text>
                      )}
                    </View>
                    <View style={{ flex: 1, marginLeft: 13 }}>
                      <Text style={[styles.detailName, { color: colors.text }]} numberOfLines={2}>
                        {detailName}
                      </Text>
                      <Text style={{ fontSize: 12, color: colors.textMuted, fontWeight: '600', marginTop: 2 }}>
                        {detailEmpCode} • @{selectedEmployee.username}
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 7 }}>
                        <View
                          style={[
                            styles.rolePill,
                            { backgroundColor: `${detailRole.color}1C`, borderColor: `${detailRole.color}44` },
                          ]}
                        >
                          <Text style={[styles.rolePillText, { color: detailRole.color }]}>
                            {detailRole.label}
                          </Text>
                        </View>
                        {!detailActive ? (
                          <View
                            style={[
                              styles.rolePill,
                              {
                                backgroundColor: 'rgba(239, 68, 68, 0.14)',
                                borderColor: 'rgba(239, 68, 68, 0.4)',
                              },
                            ]}
                          >
                            <Text style={[styles.rolePillText, { color: '#EF4444' }]}>
                              Tạm ngưng
                            </Text>
                          </View>
                        ) : null}
                        {detailOnDuty ? (
                          <View style={[styles.onDutyPill, { marginLeft: 0 }]}>
                            <View style={styles.onDutyDot} />
                            <Text style={styles.onDutyPillText}>Đang trực</Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  </View>

                  {/* Khối 1: Công việc & Ca trực */}
                  <View
                    style={[
                      styles.detailCard,
                      {
                        backgroundColor: isDark ? '#1E293B' : '#F8FAFC',
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.detailSectionTitle, { color: colors.textMuted }]}>
                      CÔNG VIỆC & CA TRỰC
                    </Text>
                    <View style={styles.detailRow}>
                      <Ionicons name="business-outline" size={15} color="#F59E0B" style={styles.detailRowIcon} />
                      <Text style={[styles.detailRowLabel, { color: colors.textMuted }]}>Bộ phận</Text>
                      <Text style={[styles.detailRowVal, { color: colors.text }]}>{detailDept}</Text>
                    </View>
                    <View style={[styles.detailRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
                      <Ionicons name="briefcase-outline" size={15} color="#38BDF8" style={styles.detailRowIcon} />
                      <Text style={[styles.detailRowLabel, { color: colors.textMuted }]}>Chức danh</Text>
                      <Text style={[styles.detailRowVal, { color: colors.text }]}>{detailPos}</Text>
                    </View>
                    <View style={[styles.detailRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
                      <Ionicons name="time-outline" size={15} color={detailShift.color} style={styles.detailRowIcon} />
                      <Text style={[styles.detailRowLabel, { color: colors.textMuted }]}>Ca trực</Text>
                      <Text style={[styles.detailRowVal, { color: detailShift.color }]}>
                        {detailRawShift || 'Chưa xếp ca'}
                      </Text>
                    </View>
                  </View>

                  {/* Khối 2: Liên hệ */}
                  <View
                    style={[
                      styles.detailCard,
                      {
                        backgroundColor: isDark ? '#1E293B' : '#F8FAFC',
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.detailSectionTitle, { color: colors.textMuted }]}>
                      THÔNG TIN LIÊN HỆ
                    </Text>
                    <View style={styles.detailRow}>
                      <Ionicons name="call-outline" size={15} color="#10B981" style={styles.detailRowIcon} />
                      <Text style={[styles.detailRowLabel, { color: colors.textMuted }]}>Điện thoại</Text>
                      <Text style={[styles.detailRowVal, { color: colors.text }]}>
                        {selectedEmployee.phone_number || 'Chưa cập nhật'}
                      </Text>
                    </View>
                    <View style={[styles.detailRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
                      <Ionicons name="mail-outline" size={15} color="#3B82F6" style={styles.detailRowIcon} />
                      <Text style={[styles.detailRowLabel, { color: colors.textMuted }]}>Email</Text>
                      <Text style={[styles.detailRowVal, { color: colors.text }]} numberOfLines={2}>
                        {selectedEmployee.email || 'Chưa cập nhật'}
                      </Text>
                    </View>
                    {selectedEmployee.address ? (
                      <View style={[styles.detailRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
                        <Ionicons name="location-outline" size={15} color="#EC4899" style={styles.detailRowIcon} />
                        <Text style={[styles.detailRowLabel, { color: colors.textMuted }]}>Địa chỉ</Text>
                        <Text style={[styles.detailRowVal, { color: colors.text }]} numberOfLines={2}>
                          {selectedEmployee.address}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {/* Khối 3: Hồ sơ hoạt động */}
                  <View
                    style={[
                      styles.detailCard,
                      {
                        backgroundColor: isDark ? '#1E293B' : '#F8FAFC',
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.detailSectionTitle, { color: colors.textMuted }]}>
                      HỒ SƠ HOẠT ĐỘNG
                    </Text>
                    <View style={styles.detailRow}>
                      <Ionicons name="calendar-outline" size={15} color="#A855F7" style={styles.detailRowIcon} />
                      <Text style={[styles.detailRowLabel, { color: colors.textMuted }]}>Ngày vào làm</Text>
                      <Text style={[styles.detailRowVal, { color: colors.text }]}>
                        {formatDateVi(detailProfile.hire_date || selectedEmployee.date_joined)}
                      </Text>
                    </View>
                    {detailLastLogin ? (
                      <View style={[styles.detailRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
                        <Ionicons name="time-outline" size={15} color="#64748B" style={styles.detailRowIcon} />
                        <Text style={[styles.detailRowLabel, { color: colors.textMuted }]}>Đăng nhập cuối</Text>
                        <Text style={[styles.detailRowVal, { color: colors.text }]}>
                          {detailLastLogin}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </ScrollView>

                {/* Hành động liên hệ nhanh */}
                <View style={[styles.detailFooter, { borderTopColor: colors.border }]}>
                  <TouchableOpacity
                    style={[
                      styles.detailActionBtn,
                      { backgroundColor: '#10B981' },
                      !selectedEmployee.phone_number && { opacity: 0.38 },
                    ]}
                    onPress={() => callStaff(selectedEmployee.phone_number, detailName)}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="call" size={15} color="#FFFFFF" style={{ marginRight: 5 }} />
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#FFFFFF' }}>Gọi ngay</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.detailActionBtn,
                      {
                        backgroundColor: isDark ? 'rgba(245, 158, 11, 0.16)' : '#FFFBEB',
                        borderWidth: 1,
                        borderColor: isDark ? 'rgba(245, 158, 11, 0.4)' : '#FDE68A',
                      },
                      !selectedEmployee.phone_number && { opacity: 0.38 },
                    ]}
                    onPress={() => smsStaff(selectedEmployee.phone_number, detailName)}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="chatbubble-ellipses-outline" size={15} color="#D97706" style={{ marginRight: 5 }} />
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: isDark ? '#FBBF24' : '#B45309' }}>
                      Nhắn tin
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.detailActionBtn,
                      {
                        backgroundColor: isDark ? 'rgba(56, 189, 248, 0.16)' : '#EFF6FF',
                        borderWidth: 1,
                        borderColor: isDark ? 'rgba(56, 189, 248, 0.4)' : '#BFDBFE',
                      },
                      !selectedEmployee.email && { opacity: 0.38 },
                    ]}
                    onPress={() => emailStaff(selectedEmployee.email, detailName)}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="mail-outline" size={15} color={isDark ? '#38BDF8' : '#0284C7'} style={{ marginRight: 5 }} />
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: isDark ? '#38BDF8' : '#0284C7' }}>
                      Email
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          );
        })()}
      </View>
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
    height: '90%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    overflow: 'hidden',
  },
  dragHandleWrap: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 2,
  },
  dragHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 11,
    borderBottomWidth: 1,
    gap: 8,
  },
  brandSub: {
    fontSize: 10,
    fontWeight: '800',
    color: '#F59E0B',
    letterSpacing: 0.5,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 2,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiBar: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 6,
  },
  kpiCard: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 7,
    alignItems: 'center',
    borderWidth: 1.2,
  },
  kpiNumber: {
    fontSize: 15,
    fontWeight: '900',
  },
  kpiLabel: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 1,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginBottom: 8,
    gap: 8,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
  },
  filterToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  activeSummaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    gap: 8,
  },
  filterPanel: {
    marginHorizontal: 14,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  filterSectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 13,
    fontWeight: '600',
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 12,
  },
  emptySub: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
  },
  resetEmptyBtn: {
    marginTop: 14,
    backgroundColor: '#F59E0B',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 12,
  },
  resetEmptyBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#0A0F1D',
  },
  empCard: {
    borderRadius: 16,
    padding: 13,
    marginBottom: 10,
    borderWidth: 1,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    backgroundColor: 'rgba(148, 163, 184, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  avatarImg: {
    width: 41,
    height: 41,
    borderRadius: 21,
  },
  avatarInitial: {
    fontSize: 17,
    fontWeight: '900',
  },
  statusDot: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    position: 'absolute',
    bottom: -1,
    right: -1,
    borderWidth: 2,
  },
  nameRoleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  empName: {
    fontSize: 14.5,
    fontWeight: '800',
    flex: 1,
  },
  rolePill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 8,
    borderWidth: 1,
  },
  rolePillText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  empPosition: {
    fontSize: 11.5,
    marginTop: 3,
    fontWeight: '600',
  },
  shiftStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  shiftTitleText: {
    fontSize: 12,
    fontWeight: '800',
  },
  shiftHoursText: {
    fontSize: 11.5,
    fontWeight: '600',
    marginLeft: 5,
    flex: 1,
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  phoneInfoWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  phoneNumberText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  footerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  smsActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  smsActionText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#FBBF24',
  },
  callActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#10B981',
  },
  callActionText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  myShiftBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 11,
    borderWidth: 1,
    gap: 6,
  },
  onDutyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 8,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.4)',
    marginLeft: 6,
  },
  onDutyDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
    marginRight: 4,
  },
  onDutyPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#10B981',
  },
  detailBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
    justifyContent: 'flex-end',
  },
  detailSheet: {
    maxHeight: '84%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    overflow: 'hidden',
  },
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 11,
    borderBottomWidth: 1,
  },
  detailHeaderTitle: {
    fontSize: 16.5,
    fontWeight: '800',
  },
  detailHero: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  detailAvatarBox: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2,
    backgroundColor: 'rgba(148, 163, 184, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailAvatarImg: {
    width: 56,
    height: 56,
    borderRadius: 28,
  },
  detailAvatarInitial: {
    fontSize: 23,
    fontWeight: '900',
  },
  detailName: {
    fontSize: 17,
    fontWeight: '800',
  },
  detailCard: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingTop: 10,
    paddingBottom: 4,
    marginBottom: 11,
  },
  detailSectionTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
  },
  detailRowIcon: {
    marginRight: 8,
  },
  detailRowLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    width: 100,
  },
  detailRowVal: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    textAlign: 'right',
  },
  detailFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  detailActionBtn: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
