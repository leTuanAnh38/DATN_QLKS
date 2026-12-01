export interface BookingManagementModalProps {
  visible: boolean;
  onClose: () => void;
  onSelectGuest?: (guestId: number) => void;
}

export interface BookingListViewProps {
  bookings: any[];
  loading: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  isDark: boolean;
  onSelectGuest?: (guestId: number) => void;
}

export interface BookingTimelineViewProps {
  isDark: boolean;
  onSelectGuest?: (guestId: number) => void;
}

export const getLocalIsoDate = (date: Date = new Date()): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const formatBookingDateShort = (dateStr?: string | null, withYear = false): string => {
  if (!dateStr) return '—';
  const raw = String(dateStr).slice(0, 10);
  const parts = raw.split('-');
  if (parts.length !== 3) return raw;
  return withYear ? `${parts[2]}/${parts[1]}/${parts[0]}` : `${parts[2]}/${parts[1]}`;
};

export const calcBookingNights = (checkIn?: string | null, checkOut?: string | null): number | null => {
  if (!checkIn || !checkOut) return null;
  const ci = new Date(String(checkIn).slice(0, 10)).getTime();
  const co = new Date(String(checkOut).slice(0, 10)).getTime();
  if (!Number.isFinite(ci) || !Number.isFinite(co)) return null;
  const diff = Math.round((co - ci) / 86400000);
  return diff > 0 ? diff : null;
};

export const getStatusBadge = (status: string) => {
  switch (status) {
    case 'checked_in':
      return { label: 'Đang ở', bg: 'rgba(16, 185, 129, 0.15)', text: '#34D399', border: 'rgba(16, 185, 129, 0.4)' };
    case 'confirmed':
      return { label: 'Sắp nhận', bg: 'rgba(245, 158, 11, 0.15)', text: '#F59E0B', border: 'rgba(245, 158, 11, 0.4)' };
    case 'completed':
    case 'checked_out':
      return { label: 'Đã trả phòng', bg: 'rgba(148, 163, 184, 0.15)', text: '#94A3B8', border: 'rgba(148, 163, 184, 0.3)' };
    case 'cancelled':
      return { label: 'Đã hủy', bg: 'rgba(239, 68, 68, 0.15)', text: '#F87171', border: 'rgba(239, 68, 68, 0.4)' };
    default:
      return { label: status || 'Khác', bg: 'rgba(255, 255, 255, 0.08)', text: '#CBD5E1', border: 'rgba(255, 255, 255, 0.15)' };
  }
};

