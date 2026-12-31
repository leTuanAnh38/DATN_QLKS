export interface BookingManagementModalProps {
  visible: boolean;
  onClose: () => void;
  onSelectGuest?: (guestId: number) => void;
}

export interface BookingListViewProps {
  bookings: any[];
  loading: boolean;
  isDark: boolean;
  onSelectGuest?: (guestId: number) => void;
}

export interface BookingTimelineViewProps {
  isDark: boolean;
  refreshKey?: number;
  onSelectGuest?: (guestId: number) => void;
}

export const formatBookingDate = (dateStr?: string | null): string => {
  if (!dateStr) return '—';
  const raw = String(dateStr).split('T')[0];
  const parts = raw.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return raw;
};

export type BookingStatusBucket =
  | 'checked_in'
  | 'confirmed'
  | 'pending'
  | 'completed'
  | 'cancelled'
  | 'other';

export const getBookingStatusBucket = (status?: string | null): BookingStatusBucket => {
  const s = String(status || '').toLowerCase();
  if (s === 'checked_in') return 'checked_in';
  if (s === 'confirmed' || s === 'paid') return 'confirmed';
  if (s === 'pending') return 'pending';
  if (s === 'completed' || s === 'checked_out') return 'completed';
  if (s === 'cancelled' || s === 'no_show') return 'cancelled';
  return 'other';
};

export const getStatusBadge = (status: string, isDark: boolean = true) => {
  const bucket = getBookingStatusBucket(status);
  switch (bucket) {
    case 'checked_in':
      return {
        label: 'Đang ở',
        bg: isDark ? 'rgba(16, 185, 129, 0.15)' : '#ECFDF5',
        text: isDark ? '#34D399' : '#059669',
        border: isDark ? 'rgba(16, 185, 129, 0.4)' : '#A7F3D0',
      };
    case 'confirmed':
      return {
        label: 'Sắp nhận',
        bg: isDark ? 'rgba(245, 158, 11, 0.15)' : '#FFFBEB',
        text: isDark ? '#F59E0B' : '#B45309',
        border: isDark ? 'rgba(245, 158, 11, 0.4)' : '#FDE68A',
      };
    case 'pending':
      return {
        label: 'Chờ xác nhận',
        bg: isDark ? 'rgba(56, 189, 248, 0.15)' : '#F0F9FF',
        text: isDark ? '#38BDF8' : '#0284C7',
        border: isDark ? 'rgba(56, 189, 248, 0.4)' : '#BAE6FD',
      };
    case 'completed':
      return {
        label: 'Hoàn tất',
        bg: isDark ? 'rgba(148, 163, 184, 0.15)' : '#F1F5F9',
        text: isDark ? '#94A3B8' : '#475569',
        border: isDark ? 'rgba(148, 163, 184, 0.3)' : '#CBD5E1',
      };
    case 'cancelled':
      return {
        label: 'Đã hủy',
        bg: isDark ? 'rgba(239, 68, 68, 0.15)' : '#FEF2F2',
        text: isDark ? '#F87171' : '#DC2626',
        border: isDark ? 'rgba(239, 68, 68, 0.4)' : '#FECACA',
      };
    default:
      return {
        label: 'Khác',
        bg: isDark ? 'rgba(255, 255, 255, 0.08)' : '#F1F5F9',
        text: isDark ? '#CBD5E1' : '#475569',
        border: isDark ? 'rgba(255, 255, 255, 0.15)' : '#CBD5E1',
      };
  }
};
