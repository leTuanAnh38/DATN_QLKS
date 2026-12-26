import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Bell,
    CheckCheck,
    RefreshCw,
    Inbox,
    ChevronDown,
    Trash2,
    ArrowRight,
    Building2,
    Utensils,
    CreditCard,
    Volume2,
    VolumeX,
    Wrench
} from 'lucide-react';
import { useAuth } from '../../store/authStore';
import notificationService from '../../services/notificationService';
import { reviewService } from '../../services/reviewService';
import { formatDateTime, formatTimeAgo } from '../../utils/formatters';

// Helper loại bỏ các emoji Windows/Unicode thừa ở đầu tiêu đề thông báo, giữ giao diện thanh lịch chuẩn 5 sao
const cleanNotifTitle = (title) => {
    if (!title) return '';
    return title
        .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}]/gu, '')
        .replace(/^\s*[-•]\s*/, '')
        .trim();
};

export default function NotificationBell({ theme = 'light' }) {
    const { user, isAuthenticated } = useAuth();
    const navigate = useNavigate();
    const [isOpen, setIsOpen] = useState(false);
    const [notifications, setNotifications] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [totalCount, setTotalCount] = useState(0);
    const [allCount, setAllCount] = useState(0);
    const [page, setPage] = useState(1);
    const [hasNext, setHasNext] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [isClearingRead, setIsClearingRead] = useState(false);
    const [filter, setFilter] = useState('all'); // 'all' | 'unread' | 'payment' | 'booking' | 'service'
    const [isBellRinging, setIsBellRinging] = useState(false);
    const popoverRef = useRef(null);
    const prevUnreadRef = useRef(null);
    const bellTimerRef = useRef(null);

    const triggerBellChime = () => {
        if (bellTimerRef.current) clearTimeout(bellTimerRef.current);
        setIsBellRinging(false);
        requestAnimationFrame(() => {
            setIsBellRinging(true);
            bellTimerRef.current = setTimeout(() => setIsBellRinging(false), 800);
        });
    };

    useEffect(() => {
        return () => {
            if (bellTimerRef.current) clearTimeout(bellTimerRef.current);
        };
    }, []);

    const [soundEnabled, setSoundEnabled] = useState(() => {
        try {
            return localStorage.getItem('pms_notif_sound') !== 'false';
        } catch {
            return true;
        }
    });

    const toggleSound = () => {
        setSoundEnabled((prev) => {
            const next = !prev;
            try { localStorage.setItem('pms_notif_sound', String(next)); } catch { }
            return next;
        });
    };

    // Hàm phát âm thanh thông báo tinh tế bằng Web Audio API
    const playChime = () => {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(880, ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(1318.51, ctx.currentTime + 0.12);
            gain.gain.setValueAtTime(0.06, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.35);
        } catch { }
    };

    // Tải danh sách thông báo từ Backend API
    const fetchNotifications = async (isSilent = false, pageNum = 1, append = false, currentFilter = filter) => {
        if (!isAuthenticated) return;
        try {
            if (!isSilent && !append) setIsLoading(true);
            const params = {
                page: pageNum,
                page_size: 15,
            };
            if (currentFilter === 'unread') {
                params.unread_only = true;
            } else if (currentFilter === 'payment') {
                params.type = 'payment';
            } else if (currentFilter === 'booking') {
                params.type = 'booking';
            } else if (currentFilter === 'service') {
                params.type = 'service';
            }

            const res = await notificationService.getNotifications(params);
            if (res.success && Array.isArray(res.data)) {
                if (append) {
                    setNotifications((prev) => {
                        const existingIds = new Set(prev.map((n) => n.id));
                        const uniqueNew = res.data.filter((n) => !existingIds.has(n.id));
                        return [...prev, ...uniqueNew];
                    });
                } else {
                    setNotifications(res.data);
                }

                const nextUnread = (
                    res.unread_count !== undefined
                        ? res.unread_count
                        : res.data.filter((n) => !n.is_read).length
                );

                if (prevUnreadRef.current !== null && nextUnread > prevUnreadRef.current) {
                    if (soundEnabled) playChime();
                    triggerBellChime();
                    window.dispatchEvent(new CustomEvent('pms_room_updated'));
                    window.dispatchEvent(new CustomEvent('pms_booking_created'));
                } else if (prevUnreadRef.current === null && nextUnread > 0) {
                    triggerBellChime();
                }
                prevUnreadRef.current = nextUnread;

                setUnreadCount(nextUnread);
                setTotalCount(res.total_count !== undefined ? res.total_count : res.data.length);
                setAllCount(res.all_count !== undefined ? res.all_count : res.total_count || res.data.length);
                setHasNext(Boolean(res.has_next));
                setPage(pageNum);
            }
        } catch (error) {
            console.error('Lỗi khi tải thông báo:', error);
        } finally {
            if (!isSilent && !append) setIsLoading(false);
        }
    };

    // Hàm định dạng thời gian tương đối thân thiện (VD: "5 phút trước", "2 giờ trước")
    const formatNotifTime = (notif) => {
        if (notif?.created_at) {
            return formatTimeAgo(notif.created_at);
        }
        return notif?.created_at_display || 'Vừa xong';
    };

    // Logic Cập nhật (Polling): Tự động gọi API mỗi 12 giây / 1 lần & Lắng nghe sự kiện đồng bộ
    useEffect(() => {
        if (!isAuthenticated) return;

        // Fetch ngay khi mount
        fetchNotifications(false, 1, false, filter);

        // Đặt interval 12 giây: chỉ làm mới trang 1 ở chế độ silent
        const intervalId = setInterval(() => {
            fetchNotifications(true, 1, false, filter);
        }, 12000);

        // Lắng nghe sự kiện realtime khi có đơn phòng, dịch vụ hoặc thanh toán thay đổi trạng thái
        const handleSyncEvent = () => {
            fetchNotifications(true, 1, false, filter);
        };
        window.addEventListener('pms_booking_created', handleSyncEvent);
        window.addEventListener('pms_service_created', handleSyncEvent);
        window.addEventListener('pms_service_updated', handleSyncEvent);
        window.addEventListener('pms_payment_completed', handleSyncEvent);

        const handleStorage = (e) => {
            if (e.key === 'pms_last_booking_event' || e.key === 'pms_last_service_event' || e.key === 'pms_last_payment_event') {
                fetchNotifications(true, 1, false, filter);
            }
        };
        window.addEventListener('storage', handleStorage);

        return () => {
            clearInterval(intervalId);
            window.removeEventListener('pms_booking_created', handleSyncEvent);
            window.removeEventListener('pms_service_created', handleSyncEvent);
            window.removeEventListener('pms_service_updated', handleSyncEvent);
            window.removeEventListener('pms_payment_completed', handleSyncEvent);
            window.removeEventListener('storage', handleStorage);
        };
    }, [isAuthenticated, filter]);

    // Xử lý đóng popover khi click ra ngoài màn hình
    useEffect(() => {
        const handleClickOutside = (event) => {
            if (popoverRef.current && !popoverRef.current.contains(event.target)) {
                setIsOpen(false);
            }
        };

        if (isOpen) {
            document.addEventListener('mousedown', handleClickOutside);
            document.addEventListener('touchstart', handleClickOutside, { passive: true });
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('touchstart', handleClickOutside);
        };
    }, [isOpen]);

    // Khi bật mở popover
    const handleToggleOpen = () => {
        const nextOpen = !isOpen;
        setIsOpen(nextOpen);
        if (nextOpen) {
            fetchNotifications(false, 1, false, filter);
        }
    };

    // Chuyển đổi bộ lọc tab
    const handleFilterChange = (newFilter) => {
        if (newFilter === filter) return;
        setFilter(newFilter);
        setNotifications([]);
        fetchNotifications(false, 1, false, newFilter);
    };

    // Tải thêm thông báo (Load more)
    const handleLoadMore = async () => {
        if (isLoadingMore || !hasNext) return;
        setIsLoadingMore(true);
        try {
            await fetchNotifications(false, page + 1, true, filter);
        } finally {
            setIsLoadingMore(false);
        }
    };

    // Xác định đường dẫn điều hướng (hỗ trợ cả các thông báo cũ trong DB chưa có action_url)
    const resolveTargetUrl = (notif) => {
        const isStaff = user && ['admin', 'owner', 'manager', 'receptionist', 'cashier', 'housekeeper', 'service_staff', 'technician'].includes(user.role);
        const titleLower = (notif?.title || '').toLowerCase();
        const messageLower = (notif?.message || '').toLowerCase();
        const type = notif?.notification_type || '';

        if (
            isStaff &&
            (!notif?.action_url || notif.action_url === '/admin') &&
            (titleLower.includes('đánh giá') || messageLower.includes('gửi đánh giá'))
        ) {
            return '/admin?tab=reviews';
        }

        // Thông báo đồ thất lạc cũ lưu '/admin/rooms' -> mở thẳng trang Đồ thất lạc
        if (
            isStaff &&
            (!notif?.action_url || notif.action_url === '/admin/rooms') &&
            (titleLower.includes('thất lạc') || titleLower.includes('bỏ quên') || messageLower.includes('đồ thất lạc'))
        ) {
            return '/admin/lost-and-found';
        }

        // Thông báo dịch vụ / chuyến xe của khách hàng (kể cả thông báo cũ lưu '/booking-history') -> mở thẳng Lịch sử dịch vụ
        if (
            !isStaff &&
            (!notif?.action_url || notif.action_url === '/booking-history') &&
            (
                type === 'service' ||
                titleLower.includes('chuyến xe') ||
                titleLower.includes('đưa đón') ||
                titleLower.includes('dịch vụ') ||
                titleLower.includes('món ăn') ||
                titleLower.includes('spa') ||
                messageLower.includes('chuyến xe')
            )
        ) {
            return '/services?history=true';
        }

        if (notif?.action_url) return notif.action_url;

        // Nếu là khách hàng
        if (!isStaff) {
            if (
                type === 'service' || 
                titleLower.includes('dịch vụ') || 
                titleLower.includes('bếp') || 
                titleLower.includes('món') || 
                titleLower.includes('ẩm thực') || 
                titleLower.includes('spa') || 
                titleLower.includes('xe') || 
                messageLower.includes('srq-') ||
                messageLower.includes('món ăn')
            ) {
                return '/services?history=true';
            }
            if (type === 'promotion' || titleLower.includes('ưu đãi') || titleLower.includes('khuyến mãi') || titleLower.includes('voucher')) {
                return '/promotions';
            }
            return '/booking-history';
        }

        // Nếu là nhân sự / quản lý
        if (titleLower.includes('liên hệ') || titleLower.includes('gặp lễ tân') || titleLower.includes('chuyển tiếp') || messageLower.includes('hộp thư liên hệ')) {
            return '/admin/contacts';
        }
        if (titleLower.includes('đánh giá') || messageLower.includes('gửi đánh giá')) {
            return '/admin/reviews';
        }
        if (type === 'group_booking' || titleLower.includes('đoàn') || messageLower.includes('đoàn') || messageLower.includes('grp-')) {
            return '/admin/bookings';
        }
        if (type === 'service' || titleLower.includes('dịch vụ') || titleLower.includes('bếp') || titleLower.includes('món ăn') || titleLower.includes('xe') || titleLower.includes('spa')) {
            return '/admin/services';
        }
        if (type === 'payment' || titleLower.includes('thanh toán') || titleLower.includes('cọc') || titleLower.includes('hóa đơn') || titleLower.includes('master invoice')) {
            return '/admin/finance';
        }
        if (type === 'room' || titleLower.includes('dọn dẹp') || titleLower.includes('buồng phòng') || titleLower.includes('cleaning') || titleLower.includes('sẵn sàng')) {
            return '/admin/rooms';
        }
        if (type === 'booking' || titleLower.includes('check-in') || titleLower.includes('check-out') || titleLower.includes('đặt phòng') || messageLower.includes('bk-')) {
            return '/admin/bookings';
        }

        return '/admin';
    };

    // Đánh dấu 1 thông báo đã đọc khi click & Điều hướng đến trang tương ứng
    const handleNotificationClick = async (notif) => {
        if (!notif.is_read) {
            // Optimistic update: cập nhật state giao diện ngay lập tức
            setNotifications((prev) =>
                prev.map((item) => (item.id === notif.id ? { ...item, is_read: true } : item))
            );
            setUnreadCount((prev) => Math.max(0, prev - 1));

            // Gọi API lưu trạng thái backend
            notificationService.markAsRead(notif.id).catch(console.error);
        }

        // Tự động đóng popover và điều hướng
        let targetUrl = resolveTargetUrl(notif);

        // Hỗ trợ cả các thông báo "Khách sạn đã phản hồi đánh giá" cũ trong DB từng lưu '/booking-history'
        const isStaff = user && ['admin', 'owner', 'manager', 'receptionist', 'cashier', 'housekeeper', 'service_staff', 'technician'].includes(user.role);
        const titleLower = (notif?.title || '').toLowerCase();
        const messageLower = (notif?.message || '').toLowerCase();
        if (
            !isStaff &&
            (!notif?.action_url || notif.action_url === '/booking-history') &&
            (titleLower.includes('phản hồi đánh giá') || messageLower.includes('gửi phản hồi cho đánh giá'))
        ) {
            try {
                const res = await reviewService.getReviews({ page_size: 50 });
                const allReviews = res?.data || res?.results || [];
                const myReplied = allReviews.filter(
                    (r) => String(r.guest) === String(user?.id) && r.admin_reply && r.admin_reply.trim()
                );
                if (myReplied.length > 0) {
                    const snippetMatch = (notif?.message || '').match(/"([^"]{12,})"/);
                    const previewClean = snippetMatch ? snippetMatch[1].replace(/\.\.\.$/, '').trim().toLowerCase() : '';
                    const exactMatch = previewClean
                        ? myReplied.find((r) => (r.admin_reply || '').toLowerCase().includes(previewClean.slice(0, 45)))
                        : null;
                    const chosen = exactMatch || myReplied[0];
                    const catRef = chosen.room_category_slug || chosen.room_category;
                    if (catRef) {
                        targetUrl = `/rooms/${catRef}?highlight_review=${chosen.id}#danh-gia`;
                    }
                }
            } catch {
                // Giữ nguyên targetUrl mặc định nếu lỗi mạng
            }
        }

        if (targetUrl) {
            setIsOpen(false);
            navigate(targetUrl);
        }
    };

    // Helper sinh nhãn Badge trực quan theo loại thông báo
    const renderTypeBadge = (notif) => {
        const type = notif.notification_type;
        const title = notif.title || '';
        const titleLower = title.toLowerCase();

        if (type === 'group_booking' || titleLower.includes('đoàn')) {
            return (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-purple-100 text-purple-800 border border-purple-200 shrink-0">
                    <Building2 className="w-3 h-3 text-purple-600" />
                    Đặt Đoàn
                </span>
            );
        }
        if (type === 'payment' || titleLower.includes('thanh toán') || titleLower.includes('cọc') || titleLower.includes('hóa đơn')) {
            return (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200 shrink-0">
                    <CreditCard className="w-3 h-3 text-emerald-600" />
                    Thanh toán
                </span>
            );
        }
        if (type === 'service' || titleLower.includes('dịch vụ') || titleLower.includes('bếp') || titleLower.includes('món ăn')) {
            return (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                    <Utensils className="w-3 h-3 text-amber-600" />
                    Dịch vụ
                </span>
            );
        }
        if (title.includes('Check-in')) {
            return (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-teal-100 text-teal-800 border border-teal-200 shrink-0">
                    Check-in
                </span>
            );
        }
        if (title.includes('Check-out')) {
            return (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-indigo-100 text-indigo-800 border border-indigo-200 shrink-0">
                    Check-out
                </span>
            );
        }
        if (titleLower.includes('gia hạn')) {
            return (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-sky-100 text-sky-800 border border-sky-200 shrink-0">
                    Gia hạn
                </span>
            );
        }
        if (type === 'room' || titleLower.includes('dọn phòng') || titleLower.includes('bảo trì') || titleLower.includes('kiểm phòng') || titleLower.includes('sẵn sàng') || titleLower.includes('thất lạc')) {
            const isMaint = titleLower.includes('bảo trì') || titleLower.includes('hỏng') || titleLower.includes('sửa');
            return (
                <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 ${
                    isMaint
                        ? 'bg-rose-100 text-rose-800 border border-rose-200'
                        : 'bg-cyan-100 text-cyan-800 border border-cyan-200'
                }`}>
                    <Wrench className="w-3 h-3" />
                    {isMaint ? 'Bảo trì' : 'Buồng phòng'}
                </span>
            );
        }
        if (type === 'booking') {
            return (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-blue-100 text-blue-800 border border-blue-200 shrink-0">
                    Đặt phòng
                </span>
            );
        }
        return null;
    };

    // Đánh dấu tất cả thông báo đã đọc
    const handleMarkAllAsRead = async () => {
        if (unreadCount === 0) return;

        // Optimistic update
        setNotifications((prev) => prev.map((item) => ({ ...item, is_read: true })));
        setUnreadCount(0);

        // Gọi API backend
        await notificationService.markAllAsRead();
    };

    // Dọn dẹp tất cả thông báo đã xem
    const handleClearRead = async () => {
        if (isClearingRead) return;
        setIsClearingRead(true);
        try {
            await notificationService.clearRead();
            await fetchNotifications(false, 1, false, filter);
        } catch (error) {
            console.error('Lỗi khi dọn dẹp thông báo:', error);
        } finally {
            setIsClearingRead(false);
        }
    };

    const hasReadNotifications = allCount > unreadCount || notifications.some((n) => n.is_read);

    if (!isAuthenticated) {
        return null;
    }

    return (
        <div className="relative inline-block text-left" ref={popoverRef}>
            {/* Nút Chuông Icon */}
            <button
                type="button"
                onClick={handleToggleOpen}
                className={`group relative min-w-[40px] min-h-[40px] flex items-center justify-center p-2 rounded-xl transition-all duration-200 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-400 ${
                    theme === 'dark'
                        ? 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700/60'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-blue-600 border border-slate-200 shadow-xs'
                }`}
                title="Thông báo hệ thống"
                aria-label="Thông báo hệ thống"
            >
                <Bell className={`w-5 h-5 transition-transform duration-200 group-hover:rotate-12 ${isBellRinging ? 'animate-bell-chime' : ''}`} />

                {/* Badge số lượng thông báo chưa đọc (unreadCount) với vòng nhịp dịu */}
                {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex items-center justify-center min-w-4.5 h-4.5">
                        <span className="animate-ai-ripple absolute inset-0 rounded-full bg-rose-400/70 pointer-events-none" />
                        <span className="relative bg-red-500 text-white text-[10px] font-extrabold min-w-4.5 h-4.5 px-1 rounded-full flex items-center justify-center border-2 border-white shadow-md tabular-nums">
                            {unreadCount > 99 ? '99+' : unreadCount}
                        </span>
                    </span>
                )}
            </button>

            {/* Dropdown Menu / Popover hiển thị danh sách */}
            {isOpen && (
                <>
                    {/* Mobile backdrop để chạm ra ngoài tự đóng trên điện thoại */}
                    <div
                        className="fixed inset-0 z-[100] bg-black/25 backdrop-blur-2xs sm:hidden animate-fadeIn"
                        onClick={() => setIsOpen(false)}
                        aria-hidden="true"
                    />
                    <div
                        className="fixed inset-x-2 top-[68px] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[480px] md:w-[540px] max-w-[calc(100vw-1rem)] bg-white rounded-2xl shadow-2xl border border-slate-200 py-0 z-[100] overflow-hidden animate-popover max-h-[calc(100dvh-80px)] sm:max-h-[600px] flex flex-col"
                        style={{ transformOrigin: 'top right' }}
                    >
                    {/* Header Popover */}
                    <div className="p-2.5 sm:p-3.5 bg-gradient-to-r from-blue-50 to-sky-50 text-slate-900 border-b border-slate-200 flex items-center justify-between gap-1.5 sm:gap-2">
                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                            <span className="font-bold text-sm tracking-wide whitespace-nowrap">Thông Báo</span>
                            {unreadCount > 0 && (
                                <span className="bg-red-500/90 text-white text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
                                    {unreadCount > 99 ? '99+' : `${unreadCount} mới`}
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
                            {unreadCount > 0 && (
                                <button
                                    type="button"
                                    onClick={handleMarkAllAsRead}
                                    className="inline-flex items-center justify-center gap-1 text-[11px] text-blue-600 hover:text-blue-800 min-h-[32px] px-2 sm:min-h-0 sm:px-2.5 sm:py-1 rounded-lg hover:bg-blue-100/60 transition cursor-pointer font-medium whitespace-nowrap shrink-0"
                                    title="Đánh dấu tất cả đã đọc"
                                    aria-label="Đánh dấu tất cả đã đọc"
                                >
                                    <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                                    <span className="sm:hidden">Đọc hết</span>
                                    <span className="hidden sm:inline">Đã đọc hết</span>
                                </button>
                            )}
                            {hasReadNotifications && (
                                <button
                                    type="button"
                                    onClick={handleClearRead}
                                    disabled={isClearingRead}
                                    className="inline-flex items-center justify-center gap-1 text-[11px] text-slate-500 hover:text-red-600 w-8 h-8 sm:w-auto sm:h-auto p-1.5 sm:px-2 sm:py-1 rounded-lg hover:bg-slate-200/60 transition cursor-pointer disabled:opacity-50 shrink-0"
                                    title="Dọn dẹp các thông báo đã đọc"
                                    aria-label="Dọn dẹp các thông báo đã đọc"
                                >
                                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                    <span className="hidden sm:inline">{isClearingRead ? 'Đang dọn...' : 'Dọn đã xem'}</span>
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={toggleSound}
                                className={`w-8 h-8 sm:w-auto sm:h-auto p-1.5 flex items-center justify-center rounded-lg transition cursor-pointer shrink-0 ${
                                    soundEnabled ? 'text-blue-600 hover:bg-blue-100/60' : 'text-slate-400 hover:bg-slate-200/60'
                                }`}
                                title={soundEnabled ? 'Đang bật âm thanh thông báo (Click để tắt)' : 'Đang tắt âm thanh thông báo (Click để bật)'}
                                aria-label="Bật tắt âm thanh thông báo"
                            >
                                {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                            </button>
                            <button
                                type="button"
                                onClick={() => fetchNotifications(false, 1, false, filter)}
                                className="w-8 h-8 sm:w-auto sm:h-auto p-1.5 flex items-center justify-center hover:bg-white rounded-lg text-slate-500 hover:text-slate-800 transition cursor-pointer shrink-0"
                                title="Tải lại thông báo"
                                aria-label="Tải lại thông báo"
                            >
                                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                            </button>
                        </div>
                    </div>

                    {/* Filter Tabs */}
                    <div className="flex items-center gap-1.5 border-b border-slate-100 bg-slate-50/70 px-3 py-2 text-xs overflow-x-auto overflow-y-hidden no-scrollbar shrink-0 touch-pan-x select-none">
                        <button
                            type="button"
                            onClick={() => handleFilterChange('all')}
                            className={`px-3 py-1.5 min-h-[36px] sm:min-h-0 sm:py-1 rounded-lg font-medium transition cursor-pointer shrink-0 ${
                                filter === 'all'
                                    ? 'bg-blue-600 text-white shadow-xs font-semibold'
                                    : 'bg-white text-slate-600 hover:bg-slate-200/70 border border-slate-200'
                            }`}
                        >
                            Tất cả ({allCount > 0 ? allCount : totalCount})
                        </button>
                        <button
                            type="button"
                            onClick={() => handleFilterChange('unread')}
                            className={`px-3 py-1.5 min-h-[36px] sm:min-h-0 sm:py-1 rounded-lg font-medium transition cursor-pointer shrink-0 ${
                                filter === 'unread'
                                    ? 'bg-blue-600 text-white shadow-xs font-semibold'
                                    : 'bg-white text-slate-600 hover:bg-slate-200/70 border border-slate-200'
                            }`}
                        >
                            Chưa đọc {unreadCount > 0 ? `(${unreadCount})` : ''}
                        </button>
                        <button
                            type="button"
                            onClick={() => handleFilterChange('payment')}
                            className={`px-3 py-1.5 min-h-[36px] sm:min-h-0 sm:py-1 rounded-lg font-medium transition cursor-pointer shrink-0 inline-flex items-center gap-1 ${
                                filter === 'payment'
                                    ? 'bg-emerald-600 text-white shadow-xs font-semibold'
                                    : 'bg-white text-slate-600 hover:bg-slate-200/70 border border-slate-200'
                            }`}
                        >
                            <CreditCard className="w-3 h-3" />
                            Thanh toán
                        </button>
                        <button
                            type="button"
                            onClick={() => handleFilterChange('booking')}
                            className={`px-3 py-1.5 min-h-[36px] sm:min-h-0 sm:py-1 rounded-lg font-medium transition cursor-pointer shrink-0 inline-flex items-center gap-1 ${
                                filter === 'booking'
                                    ? 'bg-purple-600 text-white shadow-xs font-semibold'
                                    : 'bg-white text-slate-600 hover:bg-slate-200/70 border border-slate-200'
                            }`}
                        >
                            <Building2 className="w-3 h-3" />
                            Phòng & Đoàn
                        </button>
                        {!['owner', 'manager'].includes(user?.role) && (
                            <button
                                type="button"
                                onClick={() => handleFilterChange('service')}
                                className={`px-3 py-1.5 min-h-[36px] sm:min-h-0 sm:py-1 rounded-lg font-medium transition cursor-pointer shrink-0 inline-flex items-center gap-1 ${
                                    filter === 'service'
                                        ? 'bg-amber-600 text-white shadow-xs font-semibold'
                                        : 'bg-white text-slate-600 hover:bg-slate-200/70 border border-slate-200'
                                }`}
                            >
                                <Utensils className="w-3 h-3" />
                                Dịch vụ
                            </button>
                        )}
                    </div>

                    {/* Danh sách thông báo - tận dụng tối đa chiều cao popover trên mobile */}
                    <div className="flex-1 min-h-0 sm:max-h-[480px] md:max-h-[520px] overflow-y-auto divide-y divide-slate-100 divide-opacity-60">
                        {isLoading && notifications.length === 0 ? (
                            <div className="p-8 text-center text-slate-400 text-xs">
                                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-500" />
                                <span>Đang tải thông báo...</span>
                            </div>
                        ) : notifications.length === 0 ? (
                            <div className="p-8 text-center text-slate-400 text-xs space-y-2">
                                <Inbox className="w-8 h-8 mx-auto text-slate-300 stroke-1" />
                                <p className="font-medium text-slate-600">
                                    {filter === 'unread' ? 'Không có thông báo chưa đọc nào' : 'Bạn chưa có thông báo nào'}
                                </p>
                                <p className="text-[11px] text-slate-400">
                                    Hệ thống sẽ tự động cập nhật khi có đặt phòng hoặc dịch vụ mới.
                                </p>
                            </div>
                        ) : (
                            <>
                                {notifications.map((notif) => {
                                    const isUnread = !notif.is_read;
                                    const targetUrl = resolveTargetUrl(notif);
                                    const hasLink = Boolean(targetUrl);
                                    const isPriority = notif.priority === 'urgent' || notif.priority === 'high';

                                    return (
                                        <div
                                            key={notif.id}
                                            onClick={() => handleNotificationClick(notif)}
                                            className={`p-2.5 sm:p-3.5 transition-all duration-150 cursor-pointer relative group ${
                                                isUnread
                                                    ? 'bg-blue-50/70 hover:bg-blue-100/60 border-l-3 border-blue-500'
                                                    : 'bg-white hover:bg-slate-50/90 text-slate-700'
                                            }`}
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        {isUnread && (
                                                            <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0"></span>
                                                        )}
                                                        {renderTypeBadge(notif)}
                                                        {isPriority && (
                                                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-rose-100 text-rose-700 border border-rose-200 shrink-0">
                                                                Ưu tiên
                                                            </span>
                                                        )}
                                                        <h4
                                                            className={`basis-full sm:basis-auto sm:flex-1 min-w-0 text-xs leading-snug break-words mt-0.5 sm:mt-0 ${
                                                                isUnread
                                                                    ? 'font-bold text-slate-900'
                                                                    : 'font-semibold text-slate-700'
                                                            }`}
                                                        >
                                                            {cleanNotifTitle(notif.title)}
                                                        </h4>
                                                    </div>
                                                    <p
                                                        className={`text-xs mt-1.5 leading-relaxed break-words whitespace-pre-line ${
                                                            isUnread ? 'text-slate-800' : 'text-slate-600'
                                                        }`}
                                                    >
                                                        {notif.message}
                                                    </p>
                                                    <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
                                                        <span title={notif?.created_at ? formatDateTime(notif.created_at) : undefined}>
                                                            {formatNotifTime(notif)}
                                                        </span>
                                                        {hasLink ? (
                                                            <span className="inline-flex items-center gap-1 text-blue-600 font-bold group-hover:translate-x-0.5 transition-transform text-[11px]">
                                                                Xem chi tiết <ArrowRight className="w-3 h-3" />
                                                            </span>
                                                        ) : isUnread ? (
                                                            <span className="text-blue-600 font-semibold text-[10px]">
                                                                Nhấn để đọc
                                                            </span>
                                                        ) : (
                                                            <span className="text-slate-400 text-[10px]">Đã xem</span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}

                                {/* Nút Xem thêm khi còn trang sau */}
                                {hasNext && (
                                    <div className="p-3 text-center bg-slate-50/70 border-t border-slate-100">
                                        <button
                                            type="button"
                                            onClick={handleLoadMore}
                                            disabled={isLoadingMore}
                                            className="w-full py-2 px-3 bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-300 rounded-xl text-xs font-semibold text-blue-600 hover:text-blue-700 transition shadow-2xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                        >
                                            {isLoadingMore ? (
                                                <>
                                                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-600" />
                                                    <span>Đang tải thêm...</span>
                                                </>
                                            ) : (
                                                <>
                                                    <ChevronDown className="w-4 h-4 text-blue-600" />
                                                    <span>
                                                        Xem thêm thông báo {totalCount > notifications.length ? `(còn ${totalCount - notifications.length})` : ''}
                                                    </span>
                                                </>
                                            )}
                                        </button>
                                    </div>
                                )}

                                {/* Đã tải hết */}
                                {!hasNext && notifications.length > 0 && (
                                    <div className="py-2.5 text-center text-[10px] text-slate-400 bg-slate-50/40 inline-flex items-center justify-center gap-1.5 w-full">
                                        <CheckCheck className="w-3.5 h-3.5 text-slate-400" />
                                        <span>Đã hiển thị toàn bộ ({notifications.length}) thông báo</span>
                                    </div>
                                )}
                            </>
                        )}
                    </div>

                    {/* Footer Popover: Tình trạng kết nối & Polling */}
                    <div className="p-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                        <span className="flex items-center gap-1.5 text-[10px]">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                            Tự động đồng bộ mỗi 12s
                        </span>
                        <button
                            type="button"
                            onClick={() => setIsOpen(false)}
                            className="text-xs sm:text-[10px] font-semibold text-slate-600 hover:text-slate-900 min-h-[36px] sm:min-h-0 px-3 sm:px-2 py-1.5 sm:py-0.5 rounded-lg hover:bg-slate-200/60 transition cursor-pointer"
                        >
                            Đóng
                        </button>
                    </div>
                </div>
                </>
            )}
        </div>
    );
}
