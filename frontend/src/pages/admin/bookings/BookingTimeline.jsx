import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    RotateCw,
    Search,
    SlidersHorizontal,
    Layers,
    BedDouble,
    Moon,
    Calendar,
    CheckCircle2,
    Clock,
    Key,
    ShieldCheck,
    Users,
    User,
    Phone,
    CreditCard,
    Building2,
    Sparkles,
    X,
    AlertTriangle,
    DoorClosed,
    Check,
    FileText,
    Info,
    ArrowRight,
    Plus
} from 'lucide-react';
import { bookingService } from '../../../services/bookingService';
import roomService from '../../../services/roomService';
import { useHasPermission } from '../../../utils/permission';
import WalkInBookingModal from '../../../components/admin/modals/booking/WalkInBookingModal';
import { AdminRefreshButton } from '../../../components/admin/AdminActionButtons';

// Parse chuỗi YYYY-MM-DD theo múi giờ local (tránh lệch ngày do UTC)
const parseLocalDate = (dateStr) => {
    if (!dateStr) return null;
    const parts = String(dateStr).split('T')[0].split('-');
    if (parts.length !== 3) return null;
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
};

// Format Date local -> YYYY-MM-DD
const toLocalDateStr = (dateObj) => {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
};

// Cộng/trừ ngày theo lịch local
const addCalendarDays = (dateObj, deltaDays) => {
    return new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate() + deltaDays);
};

// Tính hiệu số ngày giữa 2 mốc lịch local (d2 - d1)
const diffCalendarDays = (d1, d2) => {
    const t1 = new Date(d1.getFullYear(), d1.getMonth(), d1.getDate()).getTime();
    const t2 = new Date(d2.getFullYear(), d2.getMonth(), d2.getDate()).getTime();
    return Math.round((t2 - t1) / 86400000);
};

// Format ngày tháng DD/MM/YYYY
const formatDateDisplay = (dateStr) => {
    if (!dateStr) return '—';
    try {
        const parts = String(dateStr).split('T')[0].split('-');
        if (parts.length === 3) {
            return `${parts[2]}/${parts[1]}/${parts[0]}`;
        }
    } catch {
        return dateStr;
    }
    return dateStr;
};

// Cấu hình màu sắc theo trạng thái với hiệu ứng Gradient sang trọng
const STATUS_CONFIG = {
    pending: {
        label: 'Chờ xác nhận',
        bg: 'bg-gradient-to-r from-amber-500 to-amber-600',
        hoverBg: 'hover:from-amber-600 hover:to-amber-700',
        border: 'border-amber-600/80',
        text: 'text-white',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-300'
    },
    paid: {
        label: 'Chờ duyệt (Đã TT QR)',
        bg: 'bg-gradient-to-r from-amber-500 to-amber-600',
        hoverBg: 'hover:from-amber-600 hover:to-amber-700',
        border: 'border-amber-600/80',
        text: 'text-white',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-300'
    },
    PAID: {
        label: 'Chờ duyệt (Đã TT QR)',
        bg: 'bg-gradient-to-r from-amber-500 to-amber-600',
        hoverBg: 'hover:from-amber-600 hover:to-amber-700',
        border: 'border-amber-600/80',
        text: 'text-white',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-300'
    },
    confirmed: {
        label: 'Đã xác nhận',
        bg: 'bg-gradient-to-r from-blue-600 to-indigo-600',
        hoverBg: 'hover:from-blue-700 hover:to-indigo-700',
        border: 'border-blue-700/80',
        text: 'text-white',
        badgeClass: 'bg-blue-50 text-blue-800 border-blue-300'
    },
    checked_in: {
        label: 'Đang lưu trú',
        bg: 'bg-gradient-to-r from-emerald-600 to-teal-600',
        hoverBg: 'hover:from-emerald-700 hover:to-teal-700',
        border: 'border-emerald-700/80',
        text: 'text-white',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300'
    },
    checked_out: {
        label: 'Đã trả phòng',
        bg: 'bg-gradient-to-r from-slate-500 to-slate-600',
        hoverBg: 'hover:from-slate-600 hover:to-slate-700',
        border: 'border-slate-600/80',
        text: 'text-white',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-300'
    },
    completed: {
        label: 'Đã hoàn tất',
        bg: 'bg-gradient-to-r from-slate-500 to-slate-600',
        hoverBg: 'hover:from-slate-600 hover:to-slate-700',
        border: 'border-slate-600/80',
        text: 'text-white',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-300'
    }
};

export default function BookingTimeline({ onNavigateToBookings }) {
    const canCreateBookings = useHasPermission('bookings', 'create');

    // 1. Quản lý Thời Gian & Chế Độ Xem ('14days' | 'month')
    const today = useMemo(() => {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    }, []);
    const todayDateStr = useMemo(() => toLocalDateStr(today), [today]);

    const [viewMode, setViewMode] = useState('14days'); // Mặc định 14 ngày để đọc rõ tên khách trên đơn 1 đêm
    const [windowStartDate, setWindowStartDate] = useState(() => addCalendarDays(today, -3));
    const [currentMonth, setCurrentMonth] = useState(today.getMonth() + 1);
    const [currentYear, setCurrentYear] = useState(today.getFullYear());

    // 2. State Dữ liệu Sơ đồ
    const [rooms, setRooms] = useState([]);
    const [unassignedBookings, setUnassignedBookings] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState(null);
    const [toast, setToast] = useState(null);

    const showToast = (type, message) => {
        setToast({ type, message });
        setTimeout(() => setToast(null), 4000);
    };

    // 3. State Bộ lọc & Tìm kiếm
    const [searchRoom, setSearchRoom] = useState('');
    const [filterCategory, setFilterCategory] = useState('all');
    const [filterFloor, setFilterFloor] = useState('all');

    // 4. State Tooltip Nổi khi Hover (tự động đảo hướng chống tràn Header/Viewport)
    const [hoveredBooking, setHoveredBooking] = useState(null);
    const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0, placement: 'bottom' });

    // 5. State Modal Chi tiết Booking & Tạo đơn nhanh từ ô trống
    const [selectedBookingModal, setSelectedBookingModal] = useState(null);
    const [quickCreatePreset, setQuickCreatePreset] = useState(null);

    // Ref cho vùng scroll để tự động cuộn đến ngày hôm nay nếu ở chế độ Tháng
    const gridScrollRef = useRef(null);

    // Chiều rộng tối thiểu mỗi cột ngày (px): 14 ngày rộng thoáng ~66-80px+, Tháng giữ 44px cuộn ngang mượt
    const MIN_CELL_WIDTH = viewMode === '14days' ? 66 : 44;

    // Tính toán số ngày trong tháng được chọn
    const daysInMonth = useMemo(() => {
        return new Date(currentYear, currentMonth, 0).getDate();
    }, [currentYear, currentMonth]);

    // Danh sách ngày đang hiển thị trên lưới (14 ngày hoặc cả tháng)
    const daysArray = useMemo(() => {
        const days = [];
        const dayNames = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

        if (viewMode === '14days') {
            for (let i = 0; i < 14; i++) {
                const dateObj = addCalendarDays(windowStartDate, i);
                const d = dateObj.getDate();
                const m = dateObj.getMonth() + 1;
                const y = dateObj.getFullYear();
                const dayOfWeek = dateObj.getDay();
                const dateStr = toLocalDateStr(dateObj);
                days.push({
                    day: d,
                    month: m,
                    year: y,
                    dateObj,
                    dateStr,
                    dayOfWeek,
                    dayName: dayNames[dayOfWeek],
                    isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
                    isToday: dateStr === todayDateStr,
                    isMonthBoundary: i === 0 || d === 1
                });
            }
            return days;
        }

        for (let d = 1; d <= daysInMonth; d++) {
            const dateObj = new Date(currentYear, currentMonth - 1, d);
            const dayOfWeek = dateObj.getDay(); // 0: CN, 6: T7
            const dateStr = toLocalDateStr(dateObj);
            days.push({
                day: d,
                month: currentMonth,
                year: currentYear,
                dateObj,
                dateStr,
                dayOfWeek,
                dayName: dayNames[dayOfWeek],
                isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
                isToday: dateStr === todayDateStr,
                isMonthBoundary: false
            });
        }
        return days;
    }, [viewMode, windowStartDate, currentYear, currentMonth, daysInMonth, todayDateStr]);

    // Danh sách các cặp {month, year} cần gọi API (1 tháng, hoặc 2 tháng nếu cửa sổ 14 ngày vắt qua cuối tháng)
    const activeMonthKeys = useMemo(() => {
        const seen = new Set();
        const list = [];
        daysArray.forEach((d) => {
            const key = `${d.year}-${d.month}`;
            if (!seen.has(key)) {
                seen.add(key);
                list.push({ month: d.month, year: d.year, key });
            }
        });
        return list;
    }, [daysArray]);

    const activeMonthSignature = activeMonthKeys.map((k) => k.key).join(',');

    // Nhãn khoảng thời gian hiển thị trên cụm điều hướng
    const periodLabel = useMemo(() => {
        if (viewMode === 'month') {
            return `Tháng ${currentMonth} / ${currentYear}`;
        }
        const first = daysArray[0];
        const last = daysArray[daysArray.length - 1];
        if (!first || !last) return `Tháng ${currentMonth} / ${currentYear}`;
        const pad = (n) => String(n).padStart(2, '0');
        if (first.year === last.year) {
            return `${pad(first.day)}/${pad(first.month)} – ${pad(last.day)}/${pad(last.month)}/${last.year}`;
        }
        return `${pad(first.day)}/${pad(first.month)}/${String(first.year).slice(-2)} – ${pad(last.day)}/${pad(last.month)}/${String(last.year).slice(-2)}`;
    }, [viewMode, currentMonth, currentYear, daysArray]);

    // Gọi API lấy dữ liệu Timeline (tự gộp dữ liệu nếu cửa sổ 14 ngày vắt qua 2 tháng liên tiếp)
    const fetchTimelineData = async () => {
        try {
            setIsLoading(true);
            setErrorMsg(null);

            const responses = await Promise.all(
                activeMonthKeys.map(({ month, year }) => bookingService.getTimeline({ month, year }))
            );

            const firstFailed = responses.find((r) => !r || !r.success);
            if (firstFailed) {
                setErrorMsg(firstFailed?.message || 'Không thể tải dữ liệu sơ đồ đặt phòng.');
                return;
            }

            if (responses.length === 1) {
                setRooms(responses[0].rooms || []);
                setUnassignedBookings(responses[0].unassigned_bookings || []);
            } else {
                // Gộp danh sách phòng & booking không trùng lặp theo id khi 14 ngày vắt qua 2 tháng
                const roomMap = new Map();
                const roomOrder = [];
                responses.forEach((res) => {
                    (res.rooms || []).forEach((room) => {
                        if (!roomMap.has(room.id)) {
                            roomMap.set(room.id, {
                                ...room,
                                bookings: [...(room.bookings || [])]
                            });
                            roomOrder.push(room.id);
                        } else {
                            const existing = roomMap.get(room.id);
                            const existingIds = new Set(existing.bookings.map((b) => b.id));
                            (room.bookings || []).forEach((b) => {
                                if (!existingIds.has(b.id)) {
                                    existing.bookings.push(b);
                                    existingIds.add(b.id);
                                }
                            });
                        }
                    });
                });
                setRooms(roomOrder.map((id) => roomMap.get(id)));

                const unassignedMap = new Map();
                responses.forEach((res) => {
                    (res.unassigned_bookings || []).forEach((b) => {
                        if (!unassignedMap.has(b.id)) unassignedMap.set(b.id, b);
                    });
                });
                setUnassignedBookings(Array.from(unassignedMap.values()));
            }
        } catch (err) {
            console.error('Lỗi khi fetch sơ đồ timeline:', err);
            setErrorMsg(err.message || 'Lỗi kết nối máy chủ.');
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchTimelineData();
    }, [activeMonthSignature]);

    // Chuyển đổi chế độ xem 14 ngày / Tháng
    const handleViewModeChange = (nextMode) => {
        if (nextMode === viewMode) return;
        setHoveredBooking(null);
        if (nextMode === '14days') {
            const isCurrentMonth =
                currentMonth === today.getMonth() + 1 && currentYear === today.getFullYear();
            setWindowStartDate(
                isCurrentMonth ? addCalendarDays(today, -3) : new Date(currentYear, currentMonth - 1, 1)
            );
        } else {
            const midDay = addCalendarDays(windowStartDate, 6);
            setCurrentMonth(midDay.getMonth() + 1);
            setCurrentYear(midDay.getFullYear());
        }
        setViewMode(nextMode);
    };

    // Điều hướng lùi (14 ngày hoặc 1 tháng)
    const handlePrevPeriod = () => {
        setHoveredBooking(null);
        if (viewMode === '14days') {
            const nextStart = addCalendarDays(windowStartDate, -14);
            setWindowStartDate(nextStart);
            const mid = addCalendarDays(nextStart, 6);
            setCurrentMonth(mid.getMonth() + 1);
            setCurrentYear(mid.getFullYear());
            return;
        }
        if (currentMonth === 1) {
            setCurrentMonth(12);
            setCurrentYear((prev) => prev - 1);
        } else {
            setCurrentMonth((prev) => prev - 1);
        }
    };

    // Điều hướng tiến (14 ngày hoặc 1 tháng)
    const handleNextPeriod = () => {
        setHoveredBooking(null);
        if (viewMode === '14days') {
            const nextStart = addCalendarDays(windowStartDate, 14);
            setWindowStartDate(nextStart);
            const mid = addCalendarDays(nextStart, 6);
            setCurrentMonth(mid.getMonth() + 1);
            setCurrentYear(mid.getFullYear());
            return;
        }
        if (currentMonth === 12) {
            setCurrentMonth(1);
            setCurrentYear((prev) => prev + 1);
        } else {
            setCurrentMonth((prev) => prev + 1);
        }
    };

    // Nút quay về Hôm nay
    const handleJumpToToday = () => {
        setHoveredBooking(null);
        const now = new Date();
        const localToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        setCurrentMonth(localToday.getMonth() + 1);
        setCurrentYear(localToday.getFullYear());
        setWindowStartDate(addCalendarDays(localToday, -3));
        if (viewMode === 'month' && gridScrollRef.current) {
            const targetScrollLeft = Math.max(0, (localToday.getDate() - 3) * 44);
            gridScrollRef.current.scrollTo({
                left: targetScrollLeft,
                behavior: 'smooth'
            });
        }
    };

    // Cuộn đến ngày hôm nay khi ở chế độ Tháng hiện tại
    useEffect(() => {
        if (
            viewMode === 'month' &&
            gridScrollRef.current &&
            currentMonth === today.getMonth() + 1 &&
            currentYear === today.getFullYear()
        ) {
            const todayDay = today.getDate();
            const targetScrollLeft = Math.max(0, (todayDay - 3) * 44);
            gridScrollRef.current.scrollTo({
                left: targetScrollLeft,
                behavior: 'smooth'
            });
        } else if (viewMode === '14days' && gridScrollRef.current) {
            gridScrollRef.current.scrollTo({ left: 0, behavior: 'auto' });
        }
    }, [viewMode, currentMonth, currentYear, isLoading, today]);

    // Danh sách các Hạng phòng độc nhất để lọc
    const categoryOptions = useMemo(() => {
        const cats = new Map();
        rooms.forEach((r) => {
            if (r.category && r.category.id) {
                cats.set(r.category.id, r.category.name);
            }
        });
        return Array.from(cats.entries()).map(([id, name]) => ({ id, name }));
    }, [rooms]);

    // Danh sách các Tầng để lọc
    const floorOptions = useMemo(() => {
        const floors = new Set();
        rooms.forEach((r) => {
            if (r.floor !== undefined && r.floor !== null) {
                floors.add(r.floor);
            }
        });
        return Array.from(floors).sort((a, b) => a - b);
    }, [rooms]);

    // Danh sách phòng sau khi áp dụng bộ lọc (Tầng, Hạng phòng, Số phòng)
    const filteredRooms = useMemo(() => {
        return rooms.filter((r) => {
            if (searchRoom.trim()) {
                const q = searchRoom.trim().toLowerCase();
                const matchNum = String(r.room_number || '').toLowerCase().includes(q);
                const matchCat = String(r.category_name || '').toLowerCase().includes(q);
                if (!matchNum && !matchCat) return false;
            }
            if (filterCategory !== 'all') {
                if (String(r.category?.id) !== String(filterCategory)) return false;
            }
            if (filterFloor !== 'all') {
                if (String(r.floor) !== String(filterFloor)) return false;
            }
            return true;
        });
    }, [rooms, searchRoom, filterCategory, filterFloor]);

    // Thống kê nhanh trong tháng
    const stats = useMemo(() => {
        let totalMonthBookings = 0;
        let pendingCount = 0;
        let confirmedCount = 0;
        let checkedInCount = 0;
        let completedCount = 0;

        rooms.forEach((r) => {
            (r.bookings || []).forEach((b) => {
                totalMonthBookings++;
                if (['pending', 'paid', 'PAID'].includes(b.status)) pendingCount++;
                else if (b.status === 'confirmed') confirmedCount++;
                else if (b.status === 'checked_in') checkedInCount++;
                else if (['checked_out', 'completed'].includes(b.status)) completedCount++;
            });
        });

        return {
            totalRooms: rooms.length,
            totalBookings: totalMonthBookings + unassignedBookings.length,
            pending: pendingCount,
            confirmed: confirmedCount,
            checkedIn: checkedInCount,
            completed: completedCount
        };
    }, [rooms, unassignedBookings]);

    // Xử lý vị trí và tự động đảo hướng Tooltip (Auto-flip) chống tràn Header/Topbar & mép màn hình
    const handleCardMouseEnter = (e, booking, room, rowIndex = 0) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const tooltipWidth = 304;
        const estimatedHeight = 290;
        const margin = 12;

        const scrollContainerTop = gridScrollRef.current?.getBoundingClientRect().top ?? 0;
        const safeTopBoundary = Math.max(margin, scrollContainerTop + 44);
        const spaceAbove = rect.top - safeTopBoundary;
        const spaceBelow = window.innerHeight - rect.bottom - margin;

        // Ưu tiên đặt bên dưới cho 4 hàng đầu tiên hoặc khi phía trên không đủ chỗ (chống đè Header/Topbar)
        let placement = 'top';
        if (rowIndex < 4 || spaceAbove < estimatedHeight) {
            placement = spaceBelow >= estimatedHeight || spaceBelow >= spaceAbove ? 'bottom' : 'top';
        }

        const clampedX = Math.min(
            window.innerWidth - tooltipWidth - margin,
            Math.max(margin, rect.left + rect.width / 2 - tooltipWidth / 2)
        );

        let y;
        if (placement === 'bottom') {
            y = Math.min(rect.bottom + 10, window.innerHeight - estimatedHeight - margin);
            y = Math.max(margin, y);
        } else {
            y = Math.max(rect.top - 10, estimatedHeight + margin);
        }

        setTooltipPos({ x: clampedX, y, placement });
        setHoveredBooking({ ...booking, roomInfo: room });
    };

    const handleCardMouseLeave = () => {
        setHoveredBooking(null);
    };

    // Kiểm tra một ô (Phòng + Ngày) đã có đơn chiếm chỗ hay chưa
    const isCellOccupied = (room, dateStr) => {
        return (room.bookings || []).some((b) => {
            const ci = String(b.check_in_date || '').split('T')[0];
            const co = String(b.check_out_date || '').split('T')[0];
            if (!ci || !co) return false;
            return ci === dateStr || (ci <= dateStr && dateStr < co);
        });
    };

    // Bấm vào ô ngày trống trên Timeline để mở Modal tạo đơn đặt phòng điền sẵn Phòng & Ngày
    const handleEmptyCellClick = (room, dayObj) => {
        if (!canCreateBookings) return;
        if (dayObj.dateStr < todayDateStr) {
            showToast('error', 'Chỉ có thể tạo đơn đặt phòng từ ngày hôm nay trở đi.');
            return;
        }
        const nextDate = addCalendarDays(dayObj.dateObj, 1);
        const nextDateStr = toLocalDateStr(nextDate);
        const isToday = dayObj.dateStr === todayDateStr;
        const canWalkInNow = isToday && room.status === 'available';

        setQuickCreatePreset({
            tab: canWalkInNow ? 'walk_in' : 'advance',
            roomId: room.id,
            roomNumber: room.room_number,
            categoryId: room.category?.id || room.category_id || '',
            checkInDate: dayObj.dateStr,
            checkOutDate: nextDateStr,
            internalNote: !canWalkInNow
                ? `Giữ phòng P.${room.room_number} (chọn từ Lịch biểu Timeline ngày ${dayObj.day}/${dayObj.month}/${dayObj.year})`
                : ''
        });
    };

    // Tính vị trí phần trăm (%) cho thanh đặt phòng theo cửa sổ hiển thị hiện tại (14 ngày hoặc Tháng)
    const calculateBookingBlock = (booking) => {
        if (!daysArray.length) return null;

        const windowStart = daysArray[0].dateObj;
        const totalDays = daysArray.length;
        const windowEndExclusive = addCalendarDays(windowStart, totalDays);

        const checkIn = parseLocalDate(booking.check_in_date);
        const rawCheckOut = parseLocalDate(booking.check_out_date);
        if (!checkIn) return null;

        const checkOut = rawCheckOut && rawCheckOut > checkIn ? rawCheckOut : addCalendarDays(checkIn, 1);

        // Bỏ qua đơn nằm hoàn toàn ngoài cửa sổ hiển thị
        if (checkOut <= windowStart || checkIn >= windowEndExclusive) {
            return null;
        }

        const startsBeforeWindow = checkIn < windowStart;
        const endsAfterWindow = checkOut > windowEndExclusive;

        const startIndex = Math.max(0, diffCalendarDays(windowStart, checkIn));
        const endIndexExclusive = Math.min(totalDays, diffCalendarDays(windowStart, checkOut));
        const spanDays = Math.max(1, endIndexExclusive - startIndex);

        const leftPct = (startIndex / totalDays) * 100;
        const widthPct = (spanDays / totalDays) * 100;
        const padLeft = startsBeforeWindow ? 0 : 3;
        const padRight = endsAfterWindow ? 0 : 3;

        return {
            leftStyle: `calc(${leftPct}% + ${padLeft}px)`,
            widthStyle: `calc(${widthPct}% - ${padLeft + padRight}px)`,
            startsBeforeWindow,
            endsAfterWindow,
            spanDays,
            approxWidthPx: spanDays * MIN_CELL_WIDTH - (padLeft + padRight)
        };
    };

    return (
        <div className="space-y-3 animate-in fade-in duration-200">
            {/* TOAST THÔNG BÁO NỔI */}
            {toast && (
                <div
                    className={`fixed top-5 right-5 z-[99999] max-w-md px-4 py-3 rounded-xl shadow-2xl border flex items-center gap-2 text-xs font-bold transition animate-in slide-in-from-top duration-300 ${
                        toast.type === 'success'
                            ? 'bg-emerald-600 text-white border-emerald-500 shadow-emerald-600/30'
                            : 'bg-rose-600 text-white border-rose-500 shadow-rose-600/30'
                    }`}
                >
                    {toast.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 text-white shrink-0" />
                    ) : (
                        <AlertTriangle className="w-4 h-4 text-white shrink-0" />
                    )}
                    <span>{toast.message}</span>
                </div>
            )}

            {/* 1. HEADER & THANH ĐIỀU HƯỚNG THỜI GIAN COMPACT */}
            <div className="bg-white px-4 py-3 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2.5">
                    <div>
                        <h2 className="text-lg sm:text-xl font-sans font-bold text-slate-900 tracking-tight">
                            Lịch Đặt Phòng (Tape Chart)
                        </h2>
                    </div>

                    {/* KPI Pills gọn ngay trên Header */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold tabular-nums">
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                            {stats.totalRooms} phòng
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                            {stats.checkedIn} đang ở
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200">
                            {stats.confirmed} xác nhận
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
                            {stats.pending} chờ duyệt
                        </span>
                    </div>
                </div>

                {/* KHỐI CHUYỂN CHẾ ĐỘ (14 NGÀY | THÁNG) & ĐIỀU HƯỚNG THỜI GIAN */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {/* Segmented Control: 14 ngày | Tháng */}
                    <div className="inline-flex items-center p-0.5 bg-slate-100/90 border border-slate-200/80 rounded-xl h-9">
                        <button
                            type="button"
                            onClick={() => handleViewModeChange('14days')}
                            className={`h-full px-2.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                                viewMode === '14days'
                                    ? 'bg-blue-600 text-white shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                            title="Hiển thị 14 ngày rộng thoáng để đọc rõ tên khách trên đơn 1 đêm"
                        >
                            14 ngày
                        </button>
                        <button
                            type="button"
                            onClick={() => handleViewModeChange('month')}
                            className={`h-full px-2.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                                viewMode === 'month'
                                    ? 'bg-blue-600 text-white shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                            title="Hiển thị toàn bộ các ngày trong tháng"
                        >
                            Tháng
                        </button>
                    </div>

                    <div className="inline-flex items-center bg-white text-slate-800 border border-slate-200/90 rounded-xl p-0.5 shadow-2xs h-9">
                        <button
                            type="button"
                            onClick={handlePrevPeriod}
                            className="p-1.5 rounded-lg text-slate-600 hover:text-blue-700 hover:bg-blue-50 transition cursor-pointer flex items-center text-xs font-bold"
                            title={viewMode === '14days' ? 'Lùi 14 ngày trước' : 'Chuyển về tháng trước'}
                        >
                            <ChevronLeft className="w-4 h-4" />
                        </button>

                        <div className="px-2.5 py-0.5 text-center min-w-[126px] border-x border-slate-100 bg-slate-50/70 rounded mx-0.5 tabular-nums">
                            <span className="text-xs font-bold text-slate-900 tracking-tight whitespace-nowrap">
                                {periodLabel}
                            </span>
                        </div>

                        <button
                            type="button"
                            onClick={handleNextPeriod}
                            className="p-1.5 rounded-lg text-slate-600 hover:text-blue-700 hover:bg-blue-50 transition cursor-pointer flex items-center text-xs font-bold"
                            title={viewMode === '14days' ? 'Tiến 14 ngày sau' : 'Chuyển sang tháng tiếp theo'}
                        >
                            <ChevronRight className="w-4 h-4" />
                        </button>
                    </div>

                    <button
                        type="button"
                        onClick={handleJumpToToday}
                        className="h-9 px-3 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs rounded-xl border border-blue-200/80 transition inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                        title="Quay về ngày hôm nay"
                    >
                        <CalendarDays className="w-3.5 h-3.5 shrink-0 text-blue-600" />
                        <span>Hôm nay</span>
                    </button>

                    <AdminRefreshButton
                        onClick={fetchTimelineData}
                        isLoading={isLoading}
                        title="Làm mới dữ liệu lịch phòng"
                    />
                </div>
            </div>

            {/* 2. THANH BỘ LỌC + GỢI Ý NHẸ + CHÚ THÍCH MÀU */}
            <div className="bg-white px-3.5 py-2.5 rounded-xl border border-slate-200/90 shadow-2xs flex flex-wrap items-center justify-between gap-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                    <div className="relative w-44 sm:w-52">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute inset-y-0 left-2.5 my-auto pointer-events-none" />
                        <input
                            type="text"
                            value={searchRoom}
                            onChange={(e) => setSearchRoom(e.target.value)}
                            placeholder="Tìm số phòng (101, 202)..."
                            className="w-full h-8 pl-8 pr-2.5 bg-slate-50 hover:bg-white focus:bg-white rounded-lg border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition text-xs font-medium"
                        />
                    </div>

                    <select
                        value={filterCategory}
                        onChange={(e) => setFilterCategory(e.target.value)}
                        className="h-8 px-2.5 bg-slate-50 hover:bg-white rounded-lg border border-slate-200 text-slate-700 font-medium text-xs cursor-pointer max-w-[160px]"
                    >
                        <option value="all">Tất cả Hạng phòng</option>
                        {categoryOptions.map((c) => (
                            <option key={c.id} value={c.id}>
                                {c.name}
                            </option>
                        ))}
                    </select>

                    <select
                        value={filterFloor}
                        onChange={(e) => setFilterFloor(e.target.value)}
                        className="h-8 px-2.5 bg-slate-50 hover:bg-white rounded-lg border border-slate-200 text-slate-700 font-medium text-xs cursor-pointer"
                    >
                        <option value="all">Tất cả Tầng</option>
                        {floorOptions.map((f) => (
                            <option key={f} value={f}>
                                Tầng {f}
                            </option>
                        ))}
                    </select>

                    <span className="text-slate-400 text-[11px] font-medium whitespace-nowrap">
                        <strong className="text-slate-800">{filteredRooms.length}</strong>/{rooms.length} phòng
                    </span>

                    {canCreateBookings && (
                        <span className="hidden xl:inline-flex items-center gap-1 text-xs text-slate-500 italic pl-1">
                            <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>Bấm ô ngày trống để đặt nhanh</span>
                        </span>
                    )}
                </div>

                {/* Chú thích màu gọn */}
                <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-semibold">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200/80 text-amber-800">
                        <span className="w-2 h-2 rounded-full bg-amber-500"></span>Chờ duyệt
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 border border-blue-200/80 text-blue-800">
                        <span className="w-2 h-2 rounded-full bg-blue-600"></span>Xác nhận
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200/80 text-emerald-800">
                        <span className="w-2 h-2 rounded-full bg-emerald-600"></span>Đang ở
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600">
                        <span className="w-2 h-2 rounded-full bg-slate-500"></span>Đã trả
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 border border-rose-200/80 text-rose-700">
                        <span className="w-2 h-2 rounded-full bg-rose-400"></span>T7/CN
                    </span>
                </div>
            </div>

            {/* 4. SƠ ĐỒ TRỰC QUAN GANTT TIMELINE (GRID BẢNG TÍNH) */}
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden relative">
                {isLoading && (
                    <div className="absolute inset-0 bg-white/70 backdrop-blur-2xs z-40 flex flex-col items-center justify-center gap-3">
                        <div className="w-9 h-9 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                        <span className="text-xs font-bold text-slate-700">Đang tải sơ đồ phòng ({periodLabel})...</span>
                    </div>
                )}

                {errorMsg ? (
                    <div className="p-10 text-center">
                        <div className="w-11 h-11 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-2.5">
                            <AlertTriangle className="w-5 h-5 text-rose-600" />
                        </div>
                        <h4 className="text-sm font-bold text-slate-900 mb-1">Không thể tải dữ liệu sơ đồ</h4>
                        <p className="text-xs text-slate-500 mb-3">{errorMsg}</p>
                        <button
                            type="button"
                            onClick={fetchTimelineData}
                            className="px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                        >
                            Thử lại
                        </button>
                    </div>
                ) : (
                    <div
                        ref={gridScrollRef}
                        onScroll={() => hoveredBooking && setHoveredBooking(null)}
                        className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-225px)] min-h-[380px] relative scrollbar-thin scrollbar-thumb-slate-300"
                    >
                        <div
                            style={{ minWidth: `${168 + daysArray.length * MIN_CELL_WIDTH}px` }}
                            className="w-full relative select-none"
                        >
                            {/* HÀNG TIÊU ĐỀ: DANH SÁCH NGÀY (STICKY TOP) */}
                            <div className="sticky top-0 z-30 flex bg-slate-900 text-white border-b border-slate-800 shadow-xs">
                                <div className="w-[168px] min-w-[168px] px-3 py-2 sticky left-0 z-40 bg-slate-950 flex flex-col justify-center border-r border-slate-800 shrink-0">
                                    <span className="text-[11px] font-black text-white tracking-wide uppercase">
                                        Phòng / Ngày
                                    </span>
                                    <span className="text-[10px] text-slate-400 font-medium truncate">
                                        {viewMode === '14days' ? 'Chế độ 14 ngày' : `Tháng ${currentMonth}/${currentYear}`}
                                    </span>
                                </div>

                                <div className="flex flex-1">
                                    {daysArray.map((d) => (
                                        <div
                                            key={d.dateStr}
                                            style={{ minWidth: `${MIN_CELL_WIDTH}px` }}
                                            className={`flex-1 py-1.5 px-0.5 text-center border-r border-slate-800 flex flex-col items-center justify-center transition ${
                                                d.isToday
                                                    ? 'bg-blue-600 text-white font-black ring-1 ring-inset ring-blue-400/50'
                                                    : d.isWeekend
                                                    ? 'bg-slate-950/90 text-rose-300'
                                                    : 'text-slate-300'
                                            }`}
                                            title={`${d.dayName}, ngày ${d.day}/${d.month}/${d.year}${d.isToday ? ' (Hôm nay)' : ''}`}
                                        >
                                            <span className="text-[9.5px] font-bold opacity-85 block leading-none">
                                                {d.dayName}
                                                {viewMode === '14days' && d.isMonthBoundary ? ` • T${d.month}` : ''}
                                            </span>
                                            <span
                                                className={`text-[11px] font-black rounded-full w-5 h-5 flex items-center justify-center mt-0.5 tabular-nums ${
                                                    d.isToday ? 'bg-white text-blue-700 shadow-xs' : ''
                                                }`}
                                            >
                                                {d.day}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* BODY: DANH SÁCH TỪNG PHÒNG VÀ CÁC THẺ ĐẶT PHÒNG */}
                            <div className="divide-y divide-slate-200/80">
                                {filteredRooms.length === 0 ? (
                                    <div className="p-12 text-center text-slate-400 text-xs">
                                        Không tìm thấy phòng nào phù hợp với bộ lọc hiện tại.
                                    </div>
                                ) : (
                                    filteredRooms.map((room, rowIndex) => {
                                        const roomStatusDot =
                                            room.status === 'occupied'
                                                ? 'bg-rose-500'
                                                : room.status === 'cleaning'
                                                ? 'bg-amber-500'
                                                : room.status === 'maintenance'
                                                ? 'bg-slate-400'
                                                : 'bg-emerald-500';

                                        return (
                                            <div
                                                key={room.id}
                                                className="flex h-11 hover:bg-slate-50/60 transition group relative"
                                            >
                                                <div className="w-[168px] min-w-[168px] px-2.5 py-1 sticky left-0 z-20 bg-white group-hover:bg-slate-50 border-r border-slate-200 flex flex-col justify-center shadow-xs shrink-0">
                                                    <div className="flex items-center justify-between">
                                                        <div className="flex items-center gap-1.5">
                                                            <span
                                                                className={`w-2 h-2 rounded-full ${roomStatusDot} shrink-0`}
                                                                title={`Trạng thái: ${room.status_display}`}
                                                            ></span>
                                                            <span className="font-mono font-black text-slate-900 text-xs tracking-tight">
                                                                P.{room.room_number}
                                                            </span>
                                                        </div>
                                                        <span className="text-[9.5px] text-slate-500 font-bold bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200/60">
                                                            T.{room.floor}
                                                        </span>
                                                    </div>
                                                    <span
                                                        className="text-[10.5px] text-slate-500 truncate block leading-tight"
                                                        title={room.category_name}
                                                    >
                                                        {room.category_name || 'Hạng tiêu chuẩn'}
                                                    </span>
                                                </div>

                                                {/* VÙNG LƯỚI NGANG (CÁC Ô NGÀY & CÁC THẺ CARD ĐẶT PHÒNG) */}
                                                <div className="flex-1 relative flex">
                                                    {/* Lớp nền các ô ngày: rõ đường kẻ lưới + dải nhấn dọc Hôm nay + hover mờ dấu + */}
                                                    {daysArray.map((d) => {
                                                        const occupied = isCellOccupied(room, d.dateStr);
                                                        const canBookCell =
                                                            canCreateBookings &&
                                                            !occupied &&
                                                            d.dateStr >= todayDateStr;
                                                        return (
                                                            <div
                                                                key={d.dateStr}
                                                                onClick={
                                                                    canBookCell
                                                                        ? () => handleEmptyCellClick(room, d)
                                                                        : undefined
                                                                }
                                                                title={
                                                                    canBookCell
                                                                        ? `Bấm để đặt phòng nhanh cho P.${room.room_number} ngày ${d.day}/${d.month}/${d.year}`
                                                                        : undefined
                                                                }
                                                                style={{ minWidth: `${MIN_CELL_WIDTH}px` }}
                                                                className={`flex-1 h-full relative ${
                                                                    d.isToday
                                                                        ? 'bg-blue-50/45 border-x border-blue-200/70 z-[1]'
                                                                        : d.isWeekend
                                                                        ? 'bg-rose-50/40 border-r border-slate-200/80'
                                                                        : 'bg-transparent border-r border-slate-200/80'
                                                                } ${
                                                                    canBookCell
                                                                        ? 'cursor-pointer hover:bg-blue-50/80 transition-colors group/cell'
                                                                        : ''
                                                                }`}
                                                            >
                                                                {canBookCell && (
                                                                    <span className="opacity-0 group-hover/cell:opacity-100 transition-opacity absolute inset-0 flex items-center justify-center pointer-events-none">
                                                                        <Plus className="w-3.5 h-3.5 text-blue-500/80 stroke-[2.25]" />
                                                                    </span>
                                                                )}
                                                            </div>
                                                        );
                                                    })}

                                                    {/* Lớp hiển thị các Thẻ Đặt Phòng (Booking Cards) Thông Minh */}
                                                    {(room.bookings || []).map((booking) => {
                                                        const block = calculateBookingBlock(booking);
                                                        if (!block) return null;

                                                        const {
                                                            leftStyle,
                                                            widthStyle,
                                                            startsBeforeWindow,
                                                            endsAfterWindow,
                                                            spanDays,
                                                            approxWidthPx
                                                        } = block;

                                                        const cfg =
                                                            STATUS_CONFIG[booking.status] || STATUS_CONFIG.pending;

                                                        // Phân loại độ rộng hiển thị thông minh: ở chế độ 14 ngày (~66px+/ô), đơn 1 đêm vẫn đọc rõ tên khách
                                                        const isVeryNarrow = approxWidthPx < 56; // 1 đêm chế độ Tháng (~38px)
                                                        const isCompactSingle = approxWidthPx >= 56 && approxWidthPx < 105; // 1 đêm chế độ 14 ngày (~60-90px) hoặc 2 đêm chế độ Tháng
                                                        const isMedium = approxWidthPx >= 105 && approxWidthPx < 165;

                                                        return (
                                                            <div
                                                                key={booking.id}
                                                                onClick={() => setSelectedBookingModal({ ...booking, roomInfo: room })}
                                                                onMouseEnter={(e) => handleCardMouseEnter(e, booking, room, rowIndex)}
                                                                onMouseLeave={handleCardMouseLeave}
                                                                style={{
                                                                    left: leftStyle,
                                                                    width: widthStyle
                                                                }}
                                                                className={`absolute top-1 h-9 rounded-lg ${cfg.bg} ${cfg.hoverBg} ${cfg.border} ${cfg.text} border shadow-xs px-1.5 flex items-center justify-between cursor-pointer transition-all hover:brightness-105 hover:shadow-md hover:z-20 overflow-hidden active:scale-[0.99] ring-1 ring-white/20 z-10`}
                                                            >
                                                                {/* Mũi tên chỉ báo đơn bắt đầu trước cửa sổ hiển thị */}
                                                                {startsBeforeWindow && (
                                                                    <span className="text-[10px] font-bold opacity-80 mr-1 shrink-0">
                                                                        ◄
                                                                    </span>
                                                                )}

                                                                {/* NỘI DUNG THẺ THÔNG MINH THEO ĐỘ DÀI */}
                                                                {isVeryNarrow ? (
                                                                    // 1 đêm ở chế độ Tháng (hẹp ~38px): tên gọi ngắn gọn
                                                                    <div className="flex-1 min-w-0 flex items-center justify-center">
                                                                        <span className="text-[10px] font-bold truncate text-center block w-full leading-tight">
                                                                            {booking.guest_name ? booking.guest_name.split(' ').pop() : `#${booking.booking_code?.slice(-4)}`}
                                                                        </span>
                                                                    </div>
                                                                ) : isCompactSingle ? (
                                                                    // 1 đêm ở chế độ 14 ngày (~66-90px): hiện đầy đủ họ tên gọn trên 2 dòng mềm mại
                                                                    <div className="flex-1 min-w-0 px-0.5">
                                                                        <span className="text-[10.5px] font-bold leading-[1.15] line-clamp-2 break-words">
                                                                            {booking.guest_name || `#${booking.booking_code}`}
                                                                        </span>
                                                                    </div>
                                                                ) : isMedium ? (
                                                                    // 2 đêm: Tên đầy đủ + Mã đơn
                                                                    <div className="flex-1 min-w-0 px-0.5">
                                                                        <span className="text-[11.5px] font-bold truncate block leading-tight">
                                                                            {booking.guest_name}
                                                                        </span>
                                                                        <span className="text-[9.5px] opacity-85 truncate block font-mono leading-tight mt-0.5">
                                                                            #{booking.booking_code}
                                                                        </span>
                                                                    </div>
                                                                ) : (
                                                                    // Rộng từ 3 đêm trở lên: Icon + Tên + Badge đêm + Mã đơn
                                                                    <div className="flex-1 min-w-0 px-0.5 flex items-center gap-1.5">
                                                                        {booking.group_name ? (
                                                                            <Building2 className="w-3.5 h-3.5 shrink-0 opacity-90" />
                                                                        ) : (
                                                                            <User className="w-3.5 h-3.5 shrink-0 opacity-90" />
                                                                        )}
                                                                        <div className="min-w-0 flex-1">
                                                                            <div className="flex items-center gap-1.5">
                                                                                <span className="text-xs font-bold truncate block leading-tight">
                                                                                    {booking.guest_name}
                                                                                </span>
                                                                                <span className="text-[9px] opacity-90 shrink-0 font-bold bg-black/20 px-1 rounded">
                                                                                    {booking.nights || spanDays}đ
                                                                                </span>
                                                                            </div>
                                                                            <span className="text-[10px] opacity-85 truncate block font-mono">
                                                                                #{booking.booking_code}
                                                                            </span>
                                                                        </div>
                                                                    </div>
                                                                )}

                                                                {/* Mũi tên chỉ báo đơn kéo dài sau cửa sổ hiển thị */}
                                                                {endsAfterWindow && (
                                                                    <span className="text-[10px] font-bold opacity-80 ml-1 shrink-0">
                                                                        ►
                                                                    </span>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* 5. PHẦN ĐƠN CHỜ GÁN PHÒNG (UNASSIGNED BOOKINGS NẾU CÓ TRONG THÁNG) */}
            {unassignedBookings.length > 0 && (
                <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-5 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                            <div>
                                <h4 className="text-sm font-bold text-amber-900">
                                    Có {unassignedBookings.length} đơn đặt phòng trong tháng chưa được gán số phòng cụ thể
                                </h4>
                                <p className="text-[11px] text-amber-700">
                                    Khách đã đặt theo Hạng phòng. Lễ tân cần gán số phòng trống trước hoặc trong khi khách làm thủ tục Check-in.
                                </p>
                            </div>
                        </div>
                        {onNavigateToBookings && (
                            <button
                                type="button"
                                onClick={onNavigateToBookings}
                                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition shadow-xs"
                            >
                                Đi đến Quản lý Đặt phòng →
                            </button>
                        )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 pt-2">
                        {unassignedBookings.map((b) => (
                            <div
                                key={b.id}
                                onClick={() => setSelectedBookingModal(b)}
                                className="p-3 bg-white rounded-2xl border border-amber-200/80 shadow-2xs hover:shadow-xs cursor-pointer transition flex flex-col justify-between"
                            >
                                <div>
                                    <div className="flex items-center justify-between mb-1">
                                        <span className="font-bold text-xs text-slate-900 truncate">
                                            {b.guest_name}
                                        </span>
                                        <span className="text-[10px] font-mono text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded font-bold">
                                            #{b.booking_code}
                                        </span>
                                    </div>
                                    <span className="text-[11px] text-slate-500 block truncate">
                                        {b.category_name || 'Hạng phòng'}
                                    </span>
                                </div>
                                <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-600">
                                    <span>{formatDateDisplay(b.check_in_date)} → {formatDateDisplay(b.check_out_date)}</span>
                                    <span className="font-bold text-blue-600">({b.nights} đêm)</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* ========================================================================= */}
            {/* 6. TOOLTIP THÔNG TIN CHI TIẾT KHI HOVER VÀO THẺ (AUTO-FLIP CHỐNG TRÀN) */}
            {/* ========================================================================= */}
            {hoveredBooking && (
                <div
                    style={{
                        position: 'fixed',
                        left: `${tooltipPos.x}px`,
                        top: tooltipPos.placement === 'top' ? 'auto' : `${tooltipPos.y}px`,
                        bottom: tooltipPos.placement === 'top' ? `${window.innerHeight - tooltipPos.y}px` : 'auto',
                        width: '304px',
                        zIndex: 9999
                    }}
                    className="pointer-events-none bg-slate-900/95 text-white p-4 rounded-2xl shadow-2xl border border-slate-700/80 text-xs backdrop-blur-md transition-all duration-150 animate-in fade-in zoom-in-95"
                >
                    {/* Header Tooltip: Tên khách & Mã đơn + Badge 1 dòng duy nhất */}
                    <div className="flex items-start justify-between gap-2.5 pb-2.5 border-b border-slate-800">
                        <div className="min-w-0 flex-1">
                            <span className="font-extrabold text-white text-sm block truncate">
                                {hoveredBooking.guest_name}
                            </span>
                            <span className="text-[10px] text-blue-400 font-mono font-bold">
                                #{hoveredBooking.booking_code}
                            </span>
                            {hoveredBooking.group_name && (
                                <span className="text-[10px] text-amber-300 flex items-center gap-1 font-bold mt-1 truncate">
                                    <Building2 className="w-3 h-3 text-amber-400 shrink-0" />
                                    <span className="truncate">Đoàn: {hoveredBooking.group_name}</span>
                                </span>
                            )}
                        </div>
                        <span
                            className={`px-2 py-0.5 rounded-md text-[9.5px] font-black uppercase tracking-wider whitespace-nowrap shrink-0 ${
                                STATUS_CONFIG[hoveredBooking.status]?.badgeClass || 'bg-slate-800 text-slate-300'
                            }`}
                        >
                            {hoveredBooking.status_display || STATUS_CONFIG[hoveredBooking.status]?.label}
                        </span>
                    </div>

                    {/* Nội dung ngày đến - ngày đi, phòng, số đêm */}
                    <div className="space-y-2 pt-2.5 text-[11px]">
                        <div className="flex items-center justify-between text-slate-300">
                            <span className="text-slate-400 flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                                Ngày lưu trú:
                            </span>
                            <span className="font-bold text-white tabular-nums">
                                {formatDateDisplay(hoveredBooking.check_in_date)} → {formatDateDisplay(hoveredBooking.check_out_date)}
                            </span>
                        </div>

                        <div className="flex items-center justify-between text-slate-300">
                            <span className="text-slate-400 flex items-center gap-1.5">
                                <Moon className="w-3.5 h-3.5 text-amber-400" />
                                Thời gian:
                            </span>
                            <span className="font-extrabold text-amber-400 tabular-nums">
                                {hoveredBooking.nights || 1} đêm
                            </span>
                        </div>

                        <div className="flex items-center justify-between text-slate-300">
                            <span className="text-slate-400 flex items-center gap-1.5">
                                <DoorClosed className="w-3.5 h-3.5 text-emerald-400" />
                                Số phòng:
                            </span>
                            <span className="font-black text-emerald-400 font-mono">
                                {hoveredBooking.room_number ? `P.${hoveredBooking.room_number}` : 'Chưa gán số'}
                            </span>
                        </div>

                        <div className="flex items-center justify-between text-slate-300">
                            <span className="text-slate-400 flex items-center gap-1.5">
                                <BedDouble className="w-3.5 h-3.5 text-slate-400" />
                                Hạng phòng:
                            </span>
                            <span className="font-medium text-slate-200 truncate max-w-[160px]">
                                {hoveredBooking.category_name || 'Tiêu chuẩn'}
                            </span>
                        </div>

                        {hoveredBooking.guest_phone && (
                            <div className="flex items-center justify-between text-slate-300">
                                <span className="text-slate-400 flex items-center gap-1.5">
                                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                                    Điện thoại:
                                </span>
                                <span className="font-mono text-slate-200 font-bold">{hoveredBooking.guest_phone}</span>
                            </div>
                        )}

                        {hoveredBooking.service_amount > 0 && (
                            <div className="flex items-center justify-between text-slate-300 text-[11px]">
                                <span className="text-slate-400 flex items-center gap-1.5">
                                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                                    Tiền dịch vụ:
                                </span>
                                <span className="font-bold text-amber-400 tabular-nums">
                                    +{Number(hoveredBooking.service_amount).toLocaleString('vi-VN')} VND
                                </span>
                            </div>
                        )}

                        <div className="flex items-center justify-between text-slate-300 pt-2 border-t border-slate-800">
                            <span className="text-slate-400 flex items-center gap-1.5">
                                <CreditCard className="w-3.5 h-3.5 text-emerald-400" />
                                Tổng tiền:
                            </span>
                            <span className="font-bold text-emerald-400 text-xs tabular-nums">
                                {Number(hoveredBooking.grand_total_amount || hoveredBooking.total_amount || 0).toLocaleString('vi-VN')} VND
                            </span>
                        </div>
                    </div>
                </div>
            )}

            {/* ========================================================================= */}
            {/* 7. MODAL XEM CHI TIẾT NHANH KHI CLICK VÀO THẺ ĐẶT PHÒNG */}
            {/* ========================================================================= */}
            {selectedBookingModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs">
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                        <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-xl bg-slate-800 flex items-center justify-center text-blue-400 shrink-0">
                                    <FileText className="w-4.5 h-4.5" />
                                </div>
                                <div>
                                    <h3 className="font-sans font-bold text-base text-white">
                                        Đơn Đặt Phòng <span className="font-mono">#{selectedBookingModal.booking_code}</span>
                                    </h3>
                                    <span className="text-[11px] text-slate-400">
                                        Chi tiết đơn lưu trú trên sơ đồ PMS
                                    </span>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedBookingModal(null)}
                                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="p-5 space-y-3.5 text-xs overflow-y-auto flex-1">
                            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between">
                                <div>
                                    <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                                        Khách đại diện phòng
                                    </span>
                                    <strong className="text-sm font-extrabold text-slate-900 block mt-0.5">
                                        {selectedBookingModal.guest_name}
                                    </strong>
                                    {selectedBookingModal.group_name && (
                                        <span className="text-xs text-amber-700 font-bold flex items-center gap-1.5 mt-1">
                                            <Building2 className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                            <span>Thuộc đoàn: {selectedBookingModal.group_name} {selectedBookingModal.booker_name ? `(Trưởng đoàn: ${selectedBookingModal.booker_name})` : ''}</span>
                                        </span>
                                    )}
                                    {selectedBookingModal.occupants && selectedBookingModal.occupants.length > 1 && (
                                        <span className="text-[11px] text-slate-600 flex items-center gap-1 mt-1">
                                            <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                            <span>Khách cùng phòng: {selectedBookingModal.occupants.join(', ')}</span>
                                        </span>
                                    )}
                                    <span className="text-[11px] text-slate-500 block mt-0.5 font-medium">
                                        {selectedBookingModal.guest_phone || selectedBookingModal.guest_email || '—'}
                                    </span>
                                </div>
                                <span
                                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold border uppercase tracking-wider ${
                                        STATUS_CONFIG[selectedBookingModal.status]?.badgeClass || 'bg-slate-100 text-slate-700'
                                    }`}
                                >
                                    {selectedBookingModal.status_display || selectedBookingModal.status}
                                </span>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Số phòng</span>
                                    <strong className="text-sm text-emerald-700 block mt-0.5 font-mono font-black">
                                        {selectedBookingModal.room_number ? `P.${selectedBookingModal.room_number}` : 'Chưa gán số'}
                                    </strong>
                                </div>
                                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Hạng phòng</span>
                                    <strong className="text-xs text-slate-800 block mt-0.5 truncate font-bold">
                                        {selectedBookingModal.category_name || 'Tiêu chuẩn'}
                                    </strong>
                                </div>
                                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Check-in (Đến)</span>
                                    <strong className="text-xs text-slate-900 block mt-0.5 font-bold">
                                        {formatDateDisplay(selectedBookingModal.check_in_date)}
                                    </strong>
                                </div>
                                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Check-out (Đi)</span>
                                    <strong className="text-xs text-slate-900 block mt-0.5 font-bold">
                                        {formatDateDisplay(selectedBookingModal.check_out_date)}
                                    </strong>
                                </div>
                            </div>

                            {selectedBookingModal.service_amount > 0 && (
                                <div className="p-3 bg-amber-50/60 rounded-xl border border-amber-100 flex items-center justify-between">
                                    <span className="text-slate-600 font-medium flex items-center gap-1.5">
                                        <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                                        Phụ phí & Dịch vụ phòng:
                                    </span>
                                    <strong className="text-xs text-amber-700 font-black">
                                        +{Number(selectedBookingModal.service_amount).toLocaleString('vi-VN')} VND
                                    </strong>
                                </div>
                            )}

                            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between">
                                <span className="font-bold text-slate-600">Tổng tiền thanh toán:</span>
                                <strong className="text-base text-slate-900 font-bold tabular-nums">
                                    {Number(selectedBookingModal.grand_total_amount || selectedBookingModal.total_amount || 0).toLocaleString('vi-VN')} VND
                                </strong>
                            </div>

                            {selectedBookingModal.note && (
                                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase block mb-1">Ghi chú của khách:</span>
                                    <p className="text-slate-700 italic">{selectedBookingModal.note}</p>
                                </div>
                            )}

                            {selectedBookingModal.internal_note && (
                                <div className="p-3 bg-amber-50/60 rounded-xl border border-amber-200">
                                    <span className="text-[10px] font-bold text-amber-700 uppercase block mb-1">Ghi chú nội bộ lễ tân:</span>
                                    <p className="text-amber-900 whitespace-pre-line">{selectedBookingModal.internal_note}</p>
                                </div>
                            )}
                        </div>

                        <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
                            <button
                                type="button"
                                onClick={() => setSelectedBookingModal(null)}
                                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl font-bold text-xs transition cursor-pointer"
                            >
                                Đóng
                            </button>
                            {onNavigateToBookings && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        const codeToFilter = selectedBookingModal.booking_code || '';
                                        setSelectedBookingModal(null);
                                        onNavigateToBookings(codeToFilter);
                                    }}
                                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs shadow-md transition flex items-center gap-1.5 cursor-pointer active:scale-95"
                                >
                                    <span>Quản lý chi tiết & Xử lý đơn</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* 8. MODAL TẠO ĐƠN ĐẶT PHÒNG NHANH KHI BẤM Ô TRỐNG TRÊN TIMELINE */}
            <WalkInBookingModal
                isOpen={Boolean(quickCreatePreset)}
                initialTab={quickCreatePreset?.tab || 'walk_in'}
                initialPreset={quickCreatePreset}
                canCreateBookings={canCreateBookings}
                onClose={() => setQuickCreatePreset(null)}
                onSuccess={() => {
                    fetchTimelineData();
                }}
                showToast={showToast}
            />
        </div>
    );
}
