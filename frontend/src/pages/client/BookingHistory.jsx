import React, { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useScrollAfterPageChange } from '../../utils/scrollUtils';
import { getBookingReviewMeta, REVIEW_WINDOW_DAYS } from '../../utils/reviewUtils';
import {
    Calendar,
    Clock,
    Moon,
    MapPin,
    Building2,
    User,
    Phone,
    CreditCard,
    Copy,
    Check,
    Star,
    RefreshCw,
    XCircle,
    AlertCircle,
    ChevronRight,
    ArrowRight,
    ShieldCheck,
    Tag,
    Search,
    Eye,
    QrCode,
    FileText,
    CheckCircle2,
    ChevronDown,
    BedDouble,
    Info,
    LogIn,
    Lock,
    ExternalLink,
    SlidersHorizontal,
    Hotel,
    BadgeCheck,
    Receipt,
    X,
    CalendarPlus,
    Layers,
    MessageSquareQuote,
    ArrowUpDown,
    Banknote,
    Landmark
} from 'lucide-react';
import Navbar from '../../components/layout/Navbar';
import Footer from '../../components/layout/Footer';
import { bookingService } from '../../services/bookingService';
import { reviewService } from '../../services/reviewService';
import { useAuth } from '../../store/authStore';
import { useHotelSettings } from '../../store/hotelSettingStore';
import PaymentModal from '../../components/common/PaymentModal';
import Pagination from '../../components/common/Pagination';
import { getNextDayString } from '../../utils/formatters';
import {
    CancelBookingModal,
    ReviewModal,
    ViewReviewModal,
    ExtendStayModal
} from '../../components/client/booking-history';
import HotelInvoiceModal from '../../components/admin/modals/shared/HotelInvoiceModal';

// Tiện ích format ngày tiếng Việt (VD: 05/10/2026)
const formatDateDisplay = (dateStr) => {
    if (!dateStr) return '';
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

// Tiện ích format thời gian chi tiết (VD: 14:30 29/09/2026)
const formatDateTimeDisplay = (isoStr) => {
    if (!isoStr) return '';
    try {
        const d = new Date(isoStr);
        if (isNaN(d.getTime())) return isoStr;
        const time = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
        const date = d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
        return `${time} • ${date}`;
    } catch {
        return isoStr;
    }
};

// Tiện ích trích xuất & chuẩn hóa thông tin Đặt phòng theo đoàn (Group Booking / B2B)
export const getGroupBookingInfo = (booking) => {
    if (!booking) return { isGroup: false };

    // Phải có liên kết group_booking thực tế hoặc mã đoàn / ghi chú đoàn hợp lệ
    // LƯU Ý: Tuyệt đối không dùng is_master_billed vì model Booking có default=True cho mọi đơn khách lẻ!
    const hasGroupFk = Boolean(booking.group_booking || booking.group_booking_id);
    const hasGroupCode = Boolean(booking.group_booking_code && String(booking.group_booking_code).trim());
    const hasGroupName = Boolean(booking.group_booking_name && String(booking.group_booking_name).trim());
    const hasGroupNote = Boolean(
        booking.note && (
            booking.note.includes('Đoàn thuộc Đoàn #') ||
            /#GRP-[A-Za-z0-9]+/i.test(booking.note)
        )
    );

    const isGroup = hasGroupFk || hasGroupCode || hasGroupName || hasGroupNote;

    if (!isGroup) {
        return { isGroup: false };
    }

    let code = (booking.group_booking_code || '').trim();
    let name = (booking.group_booking_name || '').trim();

    // Fallback trích xuất từ booking.note nếu API chỉ có note: "[Đoàn thuộc Đoàn #GRP-483411 - Đoàn du lịch LTA Đà Nẵng]"
    if (!code && booking.note) {
        const match = booking.note.match(/#?(GRP-[A-Za-z0-9]+)/i);
        if (match) code = match[1].toUpperCase();
    }
    if (!name && booking.note && booking.note.includes(' - ')) {
        const afterDash = booking.note.split(' - ')[1];
        if (afterDash) {
            name = afterDash.replace(/[\]]/g, '').trim();
        }
    }
    if (!name && booking.company_name) {
        name = booking.company_name;
    }

    // Nếu không có mã đoàn hoặc FK đoàn thực tế thì không phải là đơn đoàn
    if (!code && !hasGroupFk) {
        return { isGroup: false };
    }

    const groupId = booking.group_booking_id || (typeof booking.group_booking === 'object' ? booking.group_booking?.id : booking.group_booking);

    return {
        isGroup: true,
        groupId: groupId || code,
        groupCode: code || 'GRP-B2B',
        groupName: name || 'Khách đoàn',
        isMasterBilled: booking.is_master_billed !== false
    };
};

export default function BookingHistory() {
    const navigate = useNavigate();
    const location = useLocation();
    const { user, isAuthenticated } = useAuth();
    const { settings } = useHotelSettings();

    const hotelName = settings?.hotel_name || 'Khách Sạn TA Đà Nẵng';
    const hotline = settings?.hotline || '1900 8899';

    // 1. Quản lý State danh sách đơn đặt phòng
    const [bookings, setBookings] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [errorMessage, setErrorMessage] = useState('');
    const [toastMessage, setToastMessage] = useState(null); // { type: 'success' | 'error' | 'info', text: '' }

    // 2. State Lọc, Tìm kiếm & Sắp xếp
    const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'confirmed' | 'checked_in' | 'completed' | 'cancelled'
    const [bookingTypeFilter, setBookingTypeFilter] = useState('all'); // 'all' | 'individual' | 'group'
    const [searchKeyword, setSearchKeyword] = useState('');
    const [sortBy, setSortBy] = useState('upcoming_first'); // 'upcoming_first' | 'newest' | 'check_in_asc'

    // Phân trang danh sách đơn đặt phòng
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(5);

    // 3. State Modal Hủy phòng / Yêu cầu hủy đoàn
    const [cancelModalBooking, setCancelModalBooking] = useState(null);
    const [cancelScope, setCancelScope] = useState('single'); // 'single' | 'group'
    const [cancelReason, setCancelReason] = useState('Thay đổi lịch trình chuyến đi');
    const [customReason, setCustomReason] = useState('');
    const [refundBankName, setRefundBankName] = useState('');
    const [refundAccountNumber, setRefundAccountNumber] = useState('');
    const [refundAccountHolder, setRefundAccountHolder] = useState('');
    const [refundBankError, setRefundBankError] = useState('');
    const [isCancelling, setIsCancelling] = useState(false);

    // 4. State sao chép mã & thu gọn/mở rộng danh sách dịch vụ phát sinh
    const [copiedCode, setCopiedCode] = useState(null);
    const [expandedServicesMap, setExpandedServicesMap] = useState({});

    const toggleServicesExpanded = (bookingKey) => {
        setExpandedServicesMap((prev) => ({
            ...prev,
            [bookingKey]: !prev[bookingKey],
        }));
    };

    // 5. State Modal Đánh giá (Review)
    const [reviewModalBooking, setReviewModalBooking] = useState(null);
    const [cleanlinessScore, setCleanlinessScore] = useState(5);
    const [serviceScore, setServiceScore] = useState(5);
    const [locationScore, setLocationScore] = useState(5);
    const [valueScore, setValueScore] = useState(5);
    const [reviewComment, setReviewComment] = useState('');
    const [isSubmittingReview, setIsSubmittingReview] = useState(false);

    // 6. State Modal Xem Đánh Giá Của Tôi
    const [viewReviewModalBooking, setViewReviewModalBooking] = useState(null);

    // 7. State Modal Gia Hạn Thời Gian Lưu Trú (Extend Stay)
    const [extendModalBooking, setExtendModalBooking] = useState(null);
    const [newCheckOutDate, setNewCheckOutDate] = useState('');
    const [isSubmittingExtend, setIsSubmittingExtend] = useState(false);
    const [extendConflictError, setExtendConflictError] = useState(null);
    const [selectedPaymentBooking, setSelectedPaymentBooking] = useState(null);
    const [invoiceModalBooking, setInvoiceModalBooking] = useState(null);

    const handleOpenExtendModal = (booking) => {
        setExtendModalBooking(booking);
        setExtendConflictError(null);
        setNewCheckOutDate(getNextDayString(booking?.check_out_date));
    };

    // Ngày tối thiểu cho phép chọn (ngày sau check_out_date hiện tại)
    const extendMinDate = useMemo(() => {
        if (!extendModalBooking?.check_out_date) return '';
        return getNextDayString(extendModalBooking.check_out_date);
    }, [extendModalBooking]);

    // Tính toán số đêm & chi phí phát sinh
    const extendCalculation = useMemo(() => {
        if (!extendModalBooking || !newCheckOutDate) {
            return { extraNights: 0, nightlyRate: 0, extraAmount: 0, isValid: false };
        }
        try {
            const oldDate = new Date(extendModalBooking.check_out_date);
            const newDate = new Date(newCheckOutDate);
            const diffTime = newDate.getTime() - oldDate.getTime();
            const extraNights = Math.round(diffTime / (1000 * 3600 * 24));
            if (extraNights <= 0) {
                return { extraNights: 0, nightlyRate: 0, extraAmount: 0, isValid: false };
            }
            const dailyRate = Number(extendModalBooking.daily_rate) ||
                (extendModalBooking.nights > 0 ? Number(extendModalBooking.total_amount) / extendModalBooking.nights : 0);
            const extraAmount = extraNights * dailyRate;
            return { extraNights, nightlyRate: dailyRate, extraAmount, isValid: true };
        } catch {
            return { extraNights: 0, nightlyRate: 0, extraAmount: 0, isValid: false };
        }
    }, [extendModalBooking, newCheckOutDate]);

    // Gửi yêu cầu gia hạn lưu trú
    const handleConfirmExtendStay = async () => {
        if (!extendModalBooking || !newCheckOutDate) return;
        if (!extendCalculation.isValid) {
            showToast('error', 'Ngày trả phòng mới phải sau ngày trả phòng hiện tại.');
            return;
        }

        try {
            setIsSubmittingExtend(true);
            setExtendConflictError(null);
            const res = await bookingService.extendStay(extendModalBooking.id, newCheckOutDate);
            if (res.success) {
                showToast('success', res.message || 'Gia hạn thời gian lưu trú thành công!');
                setExtendModalBooking(null);
                fetchBookings(); // Tải lại danh sách
            } else {
                setExtendConflictError(res.message || 'Không thể gia hạn phòng.');
                showToast('error', res.message || 'Không thể gia hạn phòng.');
            }
        } catch (err) {
            const msg = err.message || 'Lỗi kết nối khi gửi yêu cầu gia hạn.';
            setExtendConflictError(msg);
            showToast('error', msg);
        } finally {
            setIsSubmittingExtend(false);
        }
    };

    // Mở modal Đánh giá
    const handleOpenReviewModal = (booking) => {
        setReviewModalBooking(booking);
        setCleanlinessScore(5);
        setServiceScore(5);
        setLocationScore(5);
        setValueScore(5);
        setReviewComment('');
    };

    // Mở modal Xem đánh giá
    const handleOpenViewReviewModal = (booking) => {
        setViewReviewModalBooking(booking);
    };

    // Gửi đánh giá
    const handleSubmitReview = async () => {
        if (!reviewModalBooking) return;
        const avgScore = Number(((cleanlinessScore + serviceScore + locationScore + valueScore) / 4).toFixed(1));
        if (avgScore <= 3.0 && !reviewComment.trim()) {
            showToast('error', 'Với đánh giá từ 3.0 sao trở xuống, vui lòng nhập nội dung góp ý để khách sạn kịp thời khắc phục.');
            return;
        }

        try {
            setIsSubmittingReview(true);
            const res = await reviewService.createReview({
                booking_id: reviewModalBooking.id,
                cleanliness_score: cleanlinessScore,
                service_score: serviceScore,
                location_score: locationScore,
                value_score: valueScore,
                comment: reviewComment.trim(),
            });

            if (res && (res.success || res.id || res.data?.id)) {
                const createdReview = res.data || res;
                showToast('success', 'Cảm ơn quý khách đã gửi đánh giá trải nghiệm kỳ nghỉ!');
                // Đồng bộ state để đổi nút Đánh giá -> Xem đánh giá của tôi ngay lập tức
                setBookings((prev) =>
                    prev.map((b) =>
                        b.id === reviewModalBooking.id
                            ? { ...b, review: createdReview }
                            : b
                    )
                );
                setReviewModalBooking(null);
            } else {
                showToast('error', res?.message || 'Không thể gửi đánh giá. Vui lòng thử lại.');
            }
        } catch (err) {
            showToast('error', err.message || 'Lỗi khi gửi đánh giá.');
        } finally {
            setIsSubmittingReview(false);
        }
    };

    // Hiển thị Toast tự tắt sau 3.5 giây
    const showToast = (type, text) => {
        setToastMessage({ type, text });
        setTimeout(() => setToastMessage(null), 3500);
    };

    // Lắng nghe toast được truyền từ điều hướng (ví dụ hủy hoặc thanh toán từ Checkout)
    useEffect(() => {
        if (location.state?.toast) {
            const { type, text } = location.state.toast;
            showToast(type || 'info', text);
            window.history.replaceState({}, document.title);
        }
    }, [location.state]);

    // Tải danh sách đơn đặt phòng của chính người dùng
    const fetchBookings = async (isSilent = false) => {
        if (!isAuthenticated) {
            if (!isSilent) setIsLoading(false);
            return;
        }

        try {
            if (!isSilent) {
                setIsLoading(true);
                setErrorMessage('');
            }
            const res = await bookingService.getMyBookings();

            if (res && res.success) {
                setBookings(res.data || []);
            } else if (Array.isArray(res)) {
                setBookings(res);
            } else if (!isSilent) {
                setErrorMessage(res?.message || 'Không thể tải danh sách đơn đặt phòng.');
            }
        } catch (err) {
            if (!isSilent) setErrorMessage(err.message || 'Lỗi khi kết nối tới máy chủ.');
        } finally {
            if (!isSilent) setIsLoading(false);
        }
    };

    useEffect(() => {
        if (!isAuthenticated) {
            setBookings([]);
            setIsLoading(false);
            return;
        }

        fetchBookings();

        const handleFocus = () => fetchBookings(true);
        const handleStorage = (e) => {
            if (e.key === 'pms_last_booking_event') {
                fetchBookings(true);
            }
        };
        const handleCustomBooking = () => fetchBookings(true);

        window.addEventListener('focus', handleFocus);
        window.addEventListener('storage', handleStorage);
        window.addEventListener('pms_booking_created', handleCustomBooking);

        // Chu kỳ polling kiểm tra cập nhật trạng thái đơn (10 giây)
        const interval = setInterval(() => {
            fetchBookings(true);
        }, 10000);

        return () => {
            window.removeEventListener('focus', handleFocus);
            window.removeEventListener('storage', handleStorage);
            window.removeEventListener('pms_booking_created', handleCustomBooking);
            clearInterval(interval);
        };
    }, [isAuthenticated]);

    const handleOpenCancelModal = (booking) => {
        const groupInfo = getGroupBookingInfo(booking);
        const isGroupDeposited = Boolean(
            groupInfo.isGroup && (booking.is_group_deposit_paid || booking.group_status === 'confirmed')
        );
        const isSinglePaid = Boolean(
            !groupInfo.isGroup && (
                ['paid', 'PAID'].includes(booking.status) ||
                booking.is_paid ||
                Number(booking.paid_amount || 0) > 0
            )
        );
        const existingReq = booking.group_cancel_request;
        setCancelModalBooking(booking);
        setCancelScope(isGroupDeposited ? 'group' : 'single');
        setRefundBankError('');
        if (isGroupDeposited && existingReq && existingReq.status === 'pending') {
            const presetReasons = [
                'Thay đổi lịch trình chuyến đi',
                'Đặt nhầm ngày hoặc thông tin phòng',
                'Tìm thấy mức giá hoặc nơi ở khác phù hợp hơn'
            ];
            if (existingReq.reason && presetReasons.includes(existingReq.reason)) {
                setCancelReason(existingReq.reason);
                setCustomReason('');
            } else if (existingReq.reason) {
                setCancelReason('Khác');
                setCustomReason(existingReq.reason);
            }
            setRefundBankName(existingReq.refund_bank_name || '');
            setRefundAccountNumber(existingReq.refund_account_number || '');
            setRefundAccountHolder(existingReq.refund_account_holder || '');
        } else {
            setCancelReason('Thay đổi lịch trình chuyến đi');
            setCustomReason('');
            setRefundBankName('');
            setRefundAccountNumber('');
            setRefundAccountHolder(isSinglePaid ? (booking.guest_name || user?.full_name || '').toUpperCase() : '');
        }
    };

    // Xử lý Hủy đặt phòng (Khách lẻ, Hủy đoàn chưa cọc, hoặc Gửi YC hủy đoàn đã cọc)
    const handleConfirmCancel = async () => {
        if (!cancelModalBooking) return;

        const finalReason = cancelReason === 'Khác' ? customReason.trim() || 'Lý do cá nhân' : cancelReason;
        const groupInfo = getGroupBookingInfo(cancelModalBooking);
        const isGroupDeposited = Boolean(
            groupInfo.isGroup && (cancelModalBooking.is_group_deposit_paid || cancelModalBooking.group_status === 'confirmed')
        );

        try {
            setIsCancelling(true);
            if (isGroupDeposited) {
                const targetGroupId = groupInfo.groupId || groupInfo.groupCode;
                const res = await bookingService.requestCancelGroupBooking(targetGroupId, {
                    reason: finalReason,
                    refund_bank_name: refundBankName.trim(),
                    refund_account_number: refundAccountNumber.trim(),
                    refund_account_holder: refundAccountHolder.trim()
                });
                if (res && res.success) {
                    showToast('success', res.message || `Đã gửi yêu cầu hủy đoàn #${groupInfo.groupCode}.`);
                    setBookings((prev) =>
                        prev.map((b) => {
                            const bGroup = getGroupBookingInfo(b);
                            if (bGroup.isGroup && bGroup.groupCode === groupInfo.groupCode) {
                                return {
                                    ...b,
                                    group_cancel_request: res.cancel_request || b.group_cancel_request,
                                    group_cancel_policy: res.cancel_policy || b.group_cancel_policy
                                };
                            }
                            return b;
                        })
                    );
                    setCancelModalBooking(null);
                    setCustomReason('');
                    setRefundBankName('');
                    setRefundAccountNumber('');
                    setRefundAccountHolder('');
                    setCancelScope('single');
                } else {
                    showToast('error', res?.message || 'Không thể gửi yêu cầu hủy đoàn. Vui lòng thử lại sau.');
                }
            } else if (cancelScope === 'group' && groupInfo.isGroup) {
                // Hủy toàn bộ các phòng trong đoàn (đoàn chưa cọc)
                const targetGroupId = groupInfo.groupId || groupInfo.groupCode;
                const res = await bookingService.cancelGroupBooking(targetGroupId, finalReason);
                if (res && res.success) {
                    showToast('success', `Đã hủy toàn bộ đoàn #${groupInfo.groupCode} thành công.`);
                    // Đồng bộ trạng thái tất cả phòng trong đoàn thành 'cancelled'
                    setBookings((prev) =>
                        prev.map((b) => {
                            const bGroup = getGroupBookingInfo(b);
                            if (bGroup.isGroup && bGroup.groupCode === groupInfo.groupCode) {
                                return { ...b, status: 'cancelled', status_display: 'Đã Hủy' };
                            }
                            return b;
                        })
                    );
                    setCancelModalBooking(null);
                    setCustomReason('');
                    setCancelScope('single');
                } else {
                    showToast('error', res?.message || 'Không thể hủy đơn đoàn. Vui lòng thử lại sau.');
                }
            } else {
                // Hủy riêng phòng này
                const isSinglePaid = Boolean(
                    !groupInfo.isGroup && (
                        ['paid', 'PAID'].includes(cancelModalBooking.status) ||
                        cancelModalBooking.is_paid ||
                        Number(cancelModalBooking.paid_amount || 0) > 0
                    )
                );
                let refundBankPayload = null;
                if (isSinglePaid) {
                    const bankNameTrim = refundBankName.trim();
                    const accNoTrim = refundAccountNumber.trim();
                    const accHolderTrim = refundAccountHolder.trim();
                    if (!bankNameTrim || !accNoTrim || !accHolderTrim) {
                        setRefundBankError('Vui lòng nhập đầy đủ Tên ngân hàng, Số tài khoản và Tên chủ tài khoản để nhận hoàn tiền.');
                        setIsCancelling(false);
                        return;
                    }
                    refundBankPayload = {
                        refund_bank_name: bankNameTrim,
                        refund_account_number: accNoTrim,
                        refund_account_holder: accHolderTrim.toUpperCase()
                    };
                }

                const res = await bookingService.cancelBooking(cancelModalBooking.id, finalReason, refundBankPayload);
                if (res && (res.success || res.status === 'cancelled')) {
                    showToast(
                        'success',
                        isSinglePaid
                            ? `Đã hủy đơn ${cancelModalBooking.booking_code} và gửi thông tin tài khoản nhận hoàn tiền tới Thu ngân.`
                            : `Đã hủy đơn ${cancelModalBooking.booking_code} thành công.`
                    );
                    setBookings((prev) =>
                        prev.map((b) =>
                            b.id === cancelModalBooking.id
                                ? {
                                    ...b,
                                    status: 'cancelled',
                                    status_display: 'Đã Hủy',
                                    refund_bank_info: res.refund_bank_info || b.refund_bank_info
                                }
                                : b
                        )
                    );
                    setCancelModalBooking(null);
                    setCustomReason('');
                    setRefundBankName('');
                    setRefundAccountNumber('');
                    setRefundAccountHolder('');
                    setRefundBankError('');
                    setCancelScope('single');
                } else {
                    showToast('error', res?.message || 'Không thể hủy đơn đặt phòng. Vui lòng thử lại sau.');
                }
            }
        } catch (err) {
            showToast('error', err.message || 'Lỗi xử lý khi hủy đơn.');
        } finally {
            setIsCancelling(false);
        }
    };

    // Sao chép mã booking vào clipboard
    const handleCopyCode = (code) => {
        if (navigator.clipboard) {
            navigator.clipboard.writeText(code);
            setCopiedCode(code);
            setTimeout(() => setCopiedCode(null), 2000);
        }
    };

    // Thống kê nhanh số lượng đơn
    const stats = useMemo(() => {
        const total = bookings.length;
        const pending = bookings.filter((b) => b.status === 'pending').length;
        const confirmed = bookings.filter((b) => ['confirmed', 'paid', 'PAID'].includes(b.status)).length;
        const checkedIn = bookings.filter((b) => b.status === 'checked_in').length;
        const completed = bookings.filter((b) => b.status === 'completed' || b.status === 'checked_out').length;
        const cancelled = bookings.filter((b) => b.status === 'cancelled').length;
        const groupCount = bookings.filter((b) => getGroupBookingInfo(b).isGroup).length;
        const individualCount = total - groupCount;
        return { total, pending, confirmed, checkedIn, completed, cancelled, groupCount, individualCount };
    }, [bookings]);

    // Lọc & sắp xếp danh sách theo Tab trạng thái, loại đơn, từ khóa và chế độ sắp xếp
    const filteredBookings = useMemo(() => {
        const filtered = bookings.filter((item) => {
            const groupInfo = getGroupBookingInfo(item);

            // Lọc theo loại đơn: Tất cả | Khách lẻ | Đoàn B2B
            if (bookingTypeFilter === 'individual' && groupInfo.isGroup) return false;
            if (bookingTypeFilter === 'group' && !groupInfo.isGroup) return false;

            // Lọc trạng thái
            if (statusFilter !== 'all') {
                if (statusFilter === 'completed') {
                    if (item.status !== 'completed' && item.status !== 'checked_out') return false;
                } else if (statusFilter === 'pending') {
                    if (item.status !== 'pending') return false;
                } else if (statusFilter === 'confirmed') {
                    if (!['confirmed', 'paid', 'PAID'].includes(item.status)) return false;
                } else if (item.status !== statusFilter) {
                    return false;
                }
            }
            // Lọc từ khóa tìm kiếm (mã booking, tên phòng, số cccd, mã đoàn, tên đoàn)
            if (searchKeyword.trim()) {
                const q = searchKeyword.trim().toLowerCase();
                const matchCode = item.booking_code?.toLowerCase().includes(q);
                const matchRoom = item.room_name?.toLowerCase().includes(q);
                const matchCccd = item.identity_card?.toLowerCase().includes(q);
                const matchGuest = item.guest_name?.toLowerCase().includes(q);
                const matchGroupCode = groupInfo.isGroup && groupInfo.groupCode?.toLowerCase().includes(q);
                const matchGroupName = groupInfo.isGroup && groupInfo.groupName?.toLowerCase().includes(q);
                return matchCode || matchRoom || matchCccd || matchGuest || matchGroupCode || matchGroupName;
            }
            return true;
        });

        const getPriority = (status) => {
            if (status === 'checked_in') return 1;
            if (status === 'pending') return 2;
            if (['confirmed', 'paid', 'PAID'].includes(status)) return 3;
            if (status === 'checked_out' || status === 'completed') return 4;
            return 5;
        };
        const getDateMs = (str, fallback = Number.MAX_SAFE_INTEGER) => {
            if (!str) return fallback;
            const t = new Date(str).getTime();
            return Number.isNaN(t) ? fallback : t;
        };

        return filtered.sort((a, b) => {
            if (sortBy === 'newest') {
                return getDateMs(b.created_at, 0) - getDateMs(a.created_at, 0);
            }
            if (sortBy === 'check_in_asc') {
                const diff = getDateMs(a.check_in_date) - getDateMs(b.check_in_date);
                return diff !== 0 ? diff : getDateMs(b.created_at, 0) - getDateMs(a.created_at, 0);
            }

            // Mặc định: ưu tiên chuyến đang ở -> chờ duyệt -> sắp nhận phòng (check-in gần nhất) -> hoàn thành -> đã hủy
            const pA = getPriority(a.status);
            const pB = getPriority(b.status);
            if (pA !== pB) return pA - pB;

            if (pA === 3) {
                const ciDiff = getDateMs(a.check_in_date) - getDateMs(b.check_in_date);
                if (ciDiff !== 0) return ciDiff;
            }
            return getDateMs(b.created_at, 0) - getDateMs(a.created_at, 0);
        });
    }, [bookings, statusFilter, bookingTypeFilter, searchKeyword, sortBy]);

    // Reset về trang 1 khi đổi bộ lọc, sắp xếp hoặc số đơn trên mỗi trang
    useEffect(() => {
        setCurrentPage(1);
    }, [statusFilter, bookingTypeFilter, searchKeyword, pageSize, sortBy]);

    // Tính toán phân trang
    const totalPages = Math.ceil(filteredBookings.length / pageSize) || 1;
    const paginatedBookings = useMemo(() => {
        const start = (currentPage - 1) * pageSize;
        return filteredBookings.slice(start, start + pageSize);
    }, [filteredBookings, currentPage, pageSize]);

    const requestPageScroll = useScrollAfterPageChange(currentPage, 'booking-history-list', {
        offset: 88,
        fallbackTop: 300,
    });

    const handlePageChange = (newPage) => {
        if (newPage < 1 || newPage > totalPages || newPage === currentPage) return;
        requestPageScroll();
        setCurrentPage(newPage);
    };

    // Cấu hình Badge Trạng thái chuẩn Luxury (gọn trên Mobile, đầy đủ trên Desktop)
    const renderStatusBadge = (status) => {
        switch (status) {
            case 'pending':
                return (
                    <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-0.5 sm:py-1 rounded-full text-[10.5px] sm:text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200/80 shadow-2xs whitespace-nowrap shrink-0">
                        <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-600 animate-pulse shrink-0" />
                        <span>Chờ duyệt</span>
                    </span>
                );
            case 'paid':
            case 'PAID':
                return (
                    <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-0.5 sm:py-1 rounded-full text-[10.5px] sm:text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200/80 shadow-2xs whitespace-nowrap shrink-0">
                        <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-600 shrink-0" />
                        <span>Đã thanh toán</span>
                    </span>
                );
            case 'confirmed':
                return (
                    <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-0.5 sm:py-1 rounded-full text-[10.5px] sm:text-xs font-bold bg-sky-50 text-sky-800 border border-sky-200/80 shadow-2xs whitespace-nowrap shrink-0">
                        <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-sky-600 shrink-0" />
                        <span>Đã xác nhận</span>
                    </span>
                );
            case 'checked_in':
                return (
                    <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-0.5 sm:py-1 rounded-full text-[10.5px] sm:text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 shadow-2xs whitespace-nowrap shrink-0">
                        <Hotel className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-600 shrink-0" />
                        <span>Đang lưu trú</span>
                    </span>
                );
            case 'completed':
            case 'checked_out':
                return (
                    <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-0.5 sm:py-1 rounded-full text-[10.5px] sm:text-xs font-bold bg-slate-100 text-slate-800 border border-slate-200 shadow-2xs whitespace-nowrap shrink-0">
                        <BadgeCheck className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-600 shrink-0" />
                        <span>Hoàn thành</span>
                    </span>
                );
            case 'no_show':
                return (
                    <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-0.5 sm:py-1 rounded-full text-[10.5px] sm:text-xs font-bold bg-slate-100 text-slate-600 border border-slate-300 shadow-2xs whitespace-nowrap shrink-0">
                        <XCircle className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-500 shrink-0" />
                        <span>Không đến (No-show)</span>
                    </span>
                );
            case 'cancelled':
                return (
                    <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-0.5 sm:py-1 rounded-full text-[10.5px] sm:text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 shadow-2xs whitespace-nowrap shrink-0">
                        <XCircle className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-rose-500 shrink-0" />
                        <span>Đã hủy</span>
                    </span>
                );
            default:
                return (
                    <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-0.5 sm:py-1 rounded-full text-[10.5px] sm:text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200 shadow-2xs whitespace-nowrap shrink-0">
                        {status || 'Đang xử lý'}
                    </span>
                );
        }
    };

    return (
        <div className="min-h-screen bg-slate-50 text-slate-800 font-sans antialiased selection:bg-sky-600 selection:text-white flex flex-col">
            <Navbar />

            {/* BREADCRUMB */}
            <div className="bg-white/80 backdrop-blur-md border-b border-slate-100 py-3">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <nav className="flex items-center space-x-2 text-xs text-slate-500 whitespace-nowrap overflow-x-auto no-scrollbar">
                        <Link to="/" className="hover:text-sky-600 transition font-medium shrink-0">Trang chủ</Link>
                        <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                        <Link to="/profile" className="hover:text-sky-600 transition font-medium shrink-0">Hồ sơ cá nhân</Link>
                        <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="text-slate-900 font-semibold truncate min-w-0">Lịch sử đặt phòng</span>
                    </nav>
                </div>
            </div>

            {/* HEADER TIÊU ĐỀ NỀN TRẮNG TINH TẾ */}
            <header className="bg-white border-b border-slate-200/80 py-7 sm:py-8">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div>
                        <h1 className="font-serif text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                            Lịch sử & Đơn đặt phòng của tôi
                        </h1>
                        <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-2xl leading-relaxed">
                            Theo dõi chi tiết các kỳ nghỉ, tình trạng duyệt đơn và thông tin nhận phòng tại {hotelName}.
                        </p>
                    </div>
                </div>
            </header>

            {/* MAIN CONTENT */}
            <main
                className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1 w-full"
                style={{ overflowAnchor: 'none' }}
            >
                {/* TOAST THÔNG BÁO NỔI (Căn chỉnh an toàn trên màn hình điện thoại) */}
                {toastMessage && (
                    <div
                        className={`fixed top-20 left-4 right-4 sm:left-auto sm:right-6 z-[150] max-w-md px-4 sm:px-5 py-3.5 rounded-2xl shadow-2xl border flex items-start gap-2.5 text-xs font-bold transition transform animate-in slide-in-from-top duration-300 ${toastMessage.type === 'success'
                                ? 'bg-emerald-600 text-white border-emerald-500 shadow-emerald-500/20'
                                : toastMessage.type === 'error'
                                    ? 'bg-rose-600 text-white border-rose-500 shadow-rose-500/20'
                                    : 'bg-slate-900 text-white border-amber-500/30 shadow-amber-500/20'
                            }`}
                    >
                        {toastMessage.type === 'success' ? (
                            <Check className="w-4 h-4 text-white shrink-0 mt-0.5" />
                        ) : toastMessage.type === 'error' ? (
                            <AlertCircle className="w-4 h-4 text-white shrink-0 mt-0.5" />
                        ) : (
                            <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        )}
                        <span className="leading-snug">{toastMessage.text}</span>
                    </div>
                )}

                {/* TRƯỜNG HỢP CHƯA ĐĂNG NHẬP */}
                {!isAuthenticated && (
                    <div className="bg-white rounded-3xl border border-slate-200 p-10 sm:p-14 text-center max-w-xl mx-auto shadow-sm my-6">
                        <div className="w-20 h-20 mx-auto rounded-3xl bg-sky-50 border border-sky-200 text-sky-600 flex items-center justify-center mb-5 shadow-xs">
                            <Lock className="w-9 h-9 text-sky-600" />
                        </div>
                        <h2 className="font-serif text-2xl font-bold text-slate-900 mb-2">
                            Vui lòng đăng nhập tài khoản
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-500 mb-6 leading-relaxed">
                            Để bảo mật thông tin và xem lịch sử các đơn đặt phòng của chính quý khách, vui lòng đăng nhập vào hệ thống hội viên {hotelName}.
                        </p>
                        <Link
                            to="/login"
                            className="px-6 py-3.5 bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 text-white font-bold text-xs rounded-xl shadow-lg shadow-sky-900/20 transition inline-flex items-center gap-2 cursor-pointer"
                        >
                            <LogIn className="w-4 h-4" />
                            <span>Đăng nhập ngay</span>
                        </Link>
                    </div>
                )}

                {/* KHI ĐÃ ĐĂNG NHẬP */}
                {isAuthenticated && (
                    <div className="space-y-6">
                        {/* THANH CÔNG CỤ: TABS LỌC THEO TRẠNG THÁI, PHÂN LOẠI LOẠI ĐƠN & Ô TÌM KIẾM */}
                        <div className="bg-white rounded-3xl border border-slate-200 p-3 sm:p-5 shadow-xs space-y-2.5 sm:space-y-4">
                            {/* Hàng 1: Phân loại Đơn + [Tìm kiếm | Sắp xếp] (Mobile gọn 2 hàng + Hàng tabs trạng thái = 3 hàng) */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 pb-2.5 sm:pb-3 border-b border-slate-100">
                                <div className="flex items-center gap-2 w-full sm:w-auto">
                                    <span className="text-xs font-bold text-slate-400 uppercase tracking-wider hidden sm:inline">
                                        Phân loại:
                                    </span>
                                    <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto p-1 bg-slate-100 rounded-2xl border border-slate-200/70 gap-1 sm:gap-0">
                                        <button
                                            type="button"
                                            onClick={() => setBookingTypeFilter('all')}
                                            className={`min-h-[36px] sm:min-h-0 px-2 sm:px-3.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition cursor-pointer whitespace-nowrap flex items-center justify-center ${bookingTypeFilter === 'all'
                                                    ? 'bg-white text-slate-900 shadow-xs'
                                                    : 'text-slate-600 hover:text-slate-900'
                                                }`}
                                        >
                                            Tất cả ({stats.total})
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setBookingTypeFilter('individual')}
                                            className={`min-h-[36px] sm:min-h-0 px-2 sm:px-3.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap ${bookingTypeFilter === 'individual'
                                                    ? 'bg-white text-slate-900 shadow-xs'
                                                    : 'text-slate-600 hover:text-slate-900'
                                                }`}
                                        >
                                            <User className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-500 shrink-0 hidden xs:inline-block" />
                                            <span>Khách lẻ</span>
                                            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-slate-200/80 text-slate-700">
                                                {stats.individualCount}
                                            </span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setBookingTypeFilter('group')}
                                            className={`min-h-[36px] sm:min-h-0 px-2 sm:px-3.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap ${bookingTypeFilter === 'group'
                                                    ? 'bg-indigo-600 text-white shadow-xs'
                                                    : 'text-indigo-700 hover:bg-indigo-50/60'
                                                }`}
                                        >
                                            <Building2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 hidden xs:inline-block" />
                                            <span className="sm:hidden">Đoàn</span>
                                            <span className="hidden sm:inline">Theo đoàn B2B</span>
                                            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${bookingTypeFilter === 'group'
                                                    ? 'bg-indigo-800 text-white'
                                                    : 'bg-indigo-100 text-indigo-700'
                                                }`}>
                                                {stats.groupCount}
                                            </span>
                                        </button>
                                    </div>
                                </div>

                                {/* Ô tìm kiếm nhanh & Bộ chọn sắp xếp nằm chung 1 hàng duy nhất */}
                                <div className="flex items-center gap-2 w-full sm:w-auto min-w-0">
                                    <div className="relative flex-1 min-w-0 sm:w-72 sm:order-2">
                                        <input
                                            type="text"
                                            placeholder="Tìm mã đơn, phòng..."
                                            value={searchKeyword}
                                            onChange={(e) => setSearchKeyword(e.target.value)}
                                            className="w-full pl-9 pr-8 py-2 bg-slate-50 hover:bg-slate-100 focus:bg-white border border-slate-200 rounded-xl text-base sm:text-xs font-medium text-slate-900 placeholder:text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                        />
                                        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                                        {searchKeyword && (
                                            <button
                                                type="button"
                                                onClick={() => setSearchKeyword('')}
                                                className="absolute right-0.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer rounded-lg"
                                                title="Xóa từ khóa"
                                            >
                                                <X className="w-3.5 h-3.5" />
                                            </button>
                                        )}
                                    </div>

                                    <div className="w-[152px] sm:w-auto flex items-center gap-1 sm:gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2 sm:px-2.5 py-2 shrink-0 sm:order-1">
                                        <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0 hidden sm:block" />
                                        <select
                                            value={sortBy}
                                            onChange={(e) => setSortBy(e.target.value)}
                                            aria-label="Sắp xếp đơn đặt phòng"
                                            className="bg-transparent text-base sm:text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer w-full sm:w-auto truncate"
                                        >
                                            <option value="upcoming_first">Sắp tới nhất</option>
                                            <option value="newest">Mới đặt nhất</option>
                                            <option value="check_in_asc">Nhận sớm nhất</option>
                                        </select>
                                    </div>
                                </div>
                            </div>

                            {/* Hàng 2: Tabs lọc theo trạng thái đơn */}
                            <div className="flex items-center gap-1.5 overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0 pb-0.5 md:pb-0 no-scrollbar">
                                {[
                                    { key: 'all', label: 'Tất cả', fullLabel: 'Tất cả trạng thái', count: stats.total },
                                    { key: 'pending', label: 'Chờ duyệt', fullLabel: 'Chờ duyệt', count: stats.pending },
                                    { key: 'confirmed', label: 'Đã xác nhận', fullLabel: 'Đã xác nhận', count: stats.confirmed },
                                    { key: 'checked_in', label: 'Đang ở', fullLabel: 'Đang lưu trú', count: stats.checkedIn },
                                    { key: 'completed', label: 'Hoàn thành', fullLabel: 'Hoàn thành', count: stats.completed },
                                    { key: 'cancelled', label: 'Đã hủy', fullLabel: 'Đã hủy', count: stats.cancelled }
                                ].map((tab) => (
                                    <button
                                        key={tab.key}
                                        type="button"
                                        onClick={() => setStatusFilter(tab.key)}
                                        className={`min-h-[36px] sm:min-h-0 px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 sm:gap-2 whitespace-nowrap cursor-pointer shrink-0 ${statusFilter === tab.key
                                                ? 'bg-gradient-to-r from-sky-600 to-blue-700 text-white shadow-md shadow-sky-900/20'
                                                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                                            }`}
                                    >
                                        <span className="sm:hidden">{tab.label}</span>
                                        <span className="hidden sm:inline">{tab.fullLabel}</span>
                                        <span
                                            className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${statusFilter === tab.key
                                                    ? 'bg-black/20 text-white'
                                                    : 'bg-slate-200/80 text-slate-600'
                                                }`}
                                        >
                                            {tab.count}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* HIỂN THỊ LỖI NẾU CÓ */}
                        {errorMessage && (
                            <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-700 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                                    <span>{errorMessage}</span>
                                </div>
                                <button
                                    onClick={fetchBookings}
                                    className="text-xs font-bold text-rose-800 underline cursor-pointer"
                                >
                                    Thử lại
                                </button>
                            </div>
                        )}

                        {/* LOADING SKELETON */}
                        {isLoading && (
                            <div className="space-y-4 animate-pulse">
                                {[1, 2, 3].map((n) => (
                                    <div
                                        key={n}
                                        className="bg-white rounded-3xl border border-slate-200 p-6 flex flex-col md:flex-row gap-6 items-center"
                                    >
                                        <div className="w-full md:w-44 h-32 bg-slate-200 rounded-2xl"></div>
                                        <div className="flex-1 space-y-3 w-full">
                                            <div className="h-5 bg-slate-200 rounded w-1/3"></div>
                                            <div className="h-4 bg-slate-100 rounded w-1/2"></div>
                                            <div className="h-4 bg-slate-100 rounded w-1/4"></div>
                                        </div>
                                        <div className="w-full md:w-40 h-10 bg-slate-200 rounded-xl"></div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {/* TRẠNG THÁI RỖNG (EMPTY STATE) */}
                        {!isLoading && filteredBookings.length === 0 && (
                            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center max-w-lg mx-auto shadow-xs my-8">
                                <div className="w-16 h-16 mx-auto rounded-3xl bg-sky-50 border border-sky-100 text-sky-600 flex items-center justify-center mb-4">
                                    <Hotel className="w-8 h-8 text-sky-600" />
                                </div>
                                <h3 className="font-serif text-lg font-bold text-slate-900 mb-1">
                                    {statusFilter === 'all' && bookingTypeFilter === 'all' && !searchKeyword
                                        ? 'Quý khách chưa có đơn đặt phòng nào'
                                        : 'Không tìm thấy đơn đặt phòng phù hợp'}
                                </h3>
                                <p className="text-xs text-slate-500 mb-6 leading-relaxed">
                                    {searchKeyword || statusFilter !== 'all' || bookingTypeFilter !== 'all'
                                        ? 'Không có đơn đặt phòng nào khớp với bộ lọc hoặc từ khóa bạn đang chọn.'
                                        : `Hãy lên kế hoạch cho kỳ nghỉ tuyệt vời cùng gia đình và người thân tại ${hotelName} ngay hôm nay.`}
                                </p>
                                <div className="flex flex-wrap items-center justify-center gap-2.5">
                                    {(searchKeyword || statusFilter !== 'all' || bookingTypeFilter !== 'all') && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setStatusFilter('all');
                                                setBookingTypeFilter('all');
                                                setSearchKeyword('');
                                            }}
                                            className="px-5 py-2.5 bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 text-white font-bold text-xs rounded-xl shadow-md shadow-sky-900/20 transition inline-flex items-center gap-2 cursor-pointer"
                                        >
                                            <RefreshCw className="w-3.5 h-3.5" />
                                            <span>Xem tất cả đơn của tôi</span>
                                        </button>
                                    )}
                                    <Link
                                        to="/rooms"
                                        className={`px-5 py-2.5 font-bold text-xs rounded-xl transition inline-flex items-center gap-2 cursor-pointer ${searchKeyword || statusFilter !== 'all' || bookingTypeFilter !== 'all'
                                                ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                                : 'bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 text-white shadow-md shadow-sky-900/20'
                                            }`}
                                    >
                                        <BedDouble className="w-4 h-4" />
                                        <span>Khám phá phòng nghỉ ngay</span>
                                    </Link>
                                </div>
                            </div>
                        )}

                        {/* DANH SÁCH CÁC ĐƠN DẠNG THẺ (CARD LAYOUT) XẾP THEO CHIỀU DỌC */}
                        {!isLoading && filteredBookings.length > 0 && (
                            <div id="booking-history-list" className="space-y-5 scroll-mt-24 min-h-[55vh]">
                                {paginatedBookings.map((booking) => {
                                    // Xác định ảnh thumbnail phòng
                                    const roomThumbnail =
                                        booking.room_image ||
                                        'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80';

                                    const isCancelled = ['cancelled', 'no_show'].includes(booking.status);
                                    const isPending = booking.status === 'pending';
                                    const canCancel = ['pending', 'confirmed', 'paid', 'PAID'].includes(booking.status);
                                    const isPaid = !isCancelled && Boolean(
                                        booking.payment_status === 'COMPLETED' ||
                                        booking.is_paid ||
                                        ['paid', 'PAID', 'completed', 'checked_out'].includes(booking.status) ||
                                        (booking.payments && Array.isArray(booking.payments) && booking.payments.some(p => p.payment_status === 'COMPLETED')) ||
                                        (booking.note && (
                                            booking.note.toLowerCase().includes('vietqr: đã thanh toán') ||
                                            booking.note.toLowerCase().includes('đã thanh toán thành công')
                                        ))
                                    );

                                    // Xác định phương thức thanh toán thực tế của đơn
                                    const getMethodCode = () => {
                                        // 1. Kiểm tra danh sách các giao dịch thanh toán thành công
                                        if (booking.payments && Array.isArray(booking.payments)) {
                                            const completed = booking.payments.filter(p => p.payment_status === 'COMPLETED');
                                            if (completed.length > 0) {
                                                const normMethods = new Set();
                                                completed.forEach(p => {
                                                    const m = String(p.payment_method || '').trim().toLowerCase();
                                                    if (['cash', 'tiền mặt', 'tien_mat', 'reception'].includes(m)) {
                                                        normMethods.add('CASH');
                                                    } else if (['transfer', 'vietqr', 'bank_transfer', 'chuyen_khoan', 'chuyển khoản', 'qr'].includes(m)) {
                                                        normMethods.add('TRANSFER');
                                                    } else if (['credit_card', 'card', 'pos', 'the_tin_dung'].includes(m)) {
                                                        normMethods.add('CREDIT_CARD');
                                                    } else if (m) {
                                                        normMethods.add(m.toUpperCase());
                                                    }
                                                });
                                                if (normMethods.size > 1) {
                                                    return 'MIXED';
                                                }
                                                if (normMethods.size === 1) {
                                                    return Array.from(normMethods)[0];
                                                }
                                            }
                                        }

                                        const raw = (
                                            booking.payment_method ||
                                            booking.invoice?.payment_method ||
                                            ''
                                        );
                                        const rawLower = String(raw).trim().toLowerCase();
                                        if (rawLower === 'mixed' || rawLower.includes('hỗn hợp') || rawLower.includes('hon_hop')) {
                                            return 'MIXED';
                                        }
                                        if (['cash', 'tiền mặt', 'tien_mat', 'reception', 'tai_quay', 'tại quầy', 'tại lễ tân'].includes(rawLower)) {
                                            return 'CASH';
                                        }
                                        if (['transfer', 'vietqr', 'bank_transfer', 'chuyen_khoan', 'chuyển khoản', 'qr'].includes(rawLower)) {
                                            return 'TRANSFER';
                                        }
                                        if (['credit_card', 'card', 'pos', 'the_tin_dung', 'thẻ tín dụng', 'quẹt thẻ pos'].includes(rawLower)) {
                                            return 'CREDIT_CARD';
                                        }

                                        const noteLower = (booking.note || '').toLowerCase();
                                        const hasQrNote = noteLower.includes('vietqr') || noteLower.includes('chuyển khoản') || noteLower.includes('transfer');
                                        const hasCashNote = noteLower.includes('tiền mặt') || noteLower.includes('tại quầy') || noteLower.includes('reception') || noteLower.includes('cash');
                                        const hasPosNote = noteLower.includes('quẹt thẻ') || noteLower.includes('pos') || noteLower.includes('credit_card');
                                        if ([hasQrNote, hasCashNote, hasPosNote].filter(Boolean).length > 1) {
                                            return 'MIXED';
                                        }
                                        if (hasPosNote) {
                                            return 'CREDIT_CARD';
                                        }
                                        if (hasQrNote) {
                                            return 'TRANSFER';
                                        }
                                        if (hasCashNote || noteLower.includes('tại lễ tân')) {
                                            return 'CASH';
                                        }
                                        if (['completed', 'checked_out'].includes(booking.status)) {
                                            return 'CASH';
                                        }
                                        return 'CASH';
                                    };

                                    const methodCode = getMethodCode();
                                    const isMixed = methodCode === 'MIXED';
                                    const isCash = methodCode === 'CASH';
                                    const isTransfer = methodCode === 'TRANSFER';
                                    const isCard = methodCode === 'CREDIT_CARD';
                                    const mixedMethodLabel = (booking.payment_method_display && String(booking.payment_method_display).includes('Hỗn hợp'))
                                        ? booking.payment_method_display
                                        : 'Thanh toán hỗn hợp';
                                    const grandTotalNum = Number(booking.grand_total_amount ?? booking.total_amount) || 0;
                                    const roomAmountNum = Number(booking.room_amount ?? booking.total_amount) || 0;
                                    const paidAmountNum = Number(booking.paid_amount || 0);
                                    const remainingBalanceNum = Number(
                                        booking.remaining_balance != null
                                            ? booking.remaining_balance
                                            : (booking.remaining_amount != null
                                                ? booking.remaining_amount
                                                : Math.max(0, grandTotalNum - paidAmountNum))
                                    );
                                    const isNotCheckedOut = !['completed', 'checked_out', 'cancelled', 'no_show'].includes(booking.status);
                                    const hasRemainingPayment = isNotCheckedOut && remainingBalanceNum > 0;
                                    const extraServices = (Array.isArray(booking.extra_services) && booking.extra_services.length > 0)
                                        ? booking.extra_services
                                        : (Array.isArray(booking.selected_services) && booking.selected_services.length > 0)
                                            ? booking.selected_services
                                            : (Array.isArray(booking.service_requests) ? booking.service_requests : []);
                                    const extraServicesTotal = Number(booking.extra_services_total) ||
                                        extraServices.reduce((sum, s) => sum + Number(s.total_price || (s.price * (s.quantity || 1)) || 0), 0);
                                    const hasExtraServices = extraServices.length > 0;
                                    const groupInfo = getGroupBookingInfo(booking);
                                    const isGroupDeposited = Boolean(
                                        groupInfo.isGroup && (booking.is_group_deposit_paid || booking.group_status === 'confirmed')
                                    );
                                    const groupCancelReq = booking.group_cancel_request;
                                    const hasPendingGroupCancelRequest = Boolean(
                                        groupInfo.isGroup && groupCancelReq && groupCancelReq.status === 'pending'
                                    );

                                    return (
                                        <div
                                            key={booking.id}
                                            className={`bg-white rounded-3xl border transition-all duration-300 overflow-hidden shadow-xs hover:shadow-md ${groupInfo.isGroup
                                                    ? 'border-indigo-200/90 hover:border-indigo-300'
                                                    : 'border-slate-200 hover:border-sky-300/80'
                                                }`}
                                        >
                                            {/* 1. HEADER CỦA THẺ: MÃ ĐƠN, NGÀY ĐẶT, HUY HIỆU ĐOÀN B2B & BADGE TRẠNG THÁI (Gọn 2 hàng trên Mobile) */}
                                            <div className={`px-3.5 sm:px-7 py-2.5 sm:py-3.5 border-b flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 sm:gap-3 ${groupInfo.isGroup
                                                    ? 'bg-gradient-to-r from-indigo-50/80 via-purple-50/30 to-slate-50/70 border-indigo-100'
                                                    : 'bg-slate-50/80 border-slate-100'
                                                }`}>
                                                <div className="flex items-center justify-between sm:justify-start gap-2 sm:gap-3 w-full sm:w-auto min-w-0">
                                                    <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                                                        <span className="text-[10.5px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider shrink-0">
                                                            Mã đơn:
                                                        </span>
                                                        <span className="font-mono text-[13px] sm:text-sm font-black text-slate-900 tracking-wider truncate">
                                                            {booking.booking_code}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleCopyCode(booking.booking_code)}
                                                            className="w-7 h-7 sm:w-auto sm:h-auto p-1 flex items-center justify-center text-slate-400 hover:text-sky-600 transition rounded-lg hover:bg-slate-200/60 text-xs cursor-pointer shrink-0"
                                                            title="Sao chép mã đơn"
                                                        >
                                                            {copiedCode === booking.booking_code ? (
                                                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                                            ) : (
                                                                <Copy className="w-3.5 h-3.5" />
                                                            )}
                                                        </button>
                                                    </div>

                                                    {/* HUY HIỆU PHÂN BIỆT: ĐƠN THEO ĐOÀN VS KHÁCH LẺ */}
                                                    {groupInfo.isGroup ? (
                                                        <span
                                                            className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-0.5 sm:py-1 rounded-full text-[10.5px] sm:text-xs font-bold bg-white text-indigo-700 border border-indigo-200 shadow-2xs whitespace-nowrap shrink-0"
                                                            title={`Phòng thuộc Hợp đồng đoàn #${groupInfo.groupCode} - ${groupInfo.groupName}`}
                                                        >
                                                            <Building2 className="w-3 h-3 text-indigo-600 shrink-0" />
                                                            <span className="font-extrabold text-indigo-800">ĐOÀN: #{groupInfo.groupCode}</span>
                                                            {groupInfo.groupName && (
                                                                <span className="hidden sm:inline font-medium text-slate-600 max-w-[220px] truncate">
                                                                    • {groupInfo.groupName}
                                                                </span>
                                                            )}
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-0.5 rounded-full text-[10.5px] sm:text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap shrink-0">
                                                            <User className="w-3 h-3 text-slate-500 shrink-0" />
                                                            <span>Khách lẻ</span>
                                                        </span>
                                                    )}

                                                    <span className="hidden sm:inline text-slate-300">•</span>

                                                    <span className="text-xs text-slate-400 hidden sm:inline-flex items-center gap-1 whitespace-nowrap">
                                                        <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                                                        <span>Đặt lúc: {formatDateTimeDisplay(booking.created_at)}</span>
                                                    </span>
                                                </div>

                                                {/* BADGE TRẠNG THÁI PHÒNG & TRẠNG THÁI THANH TOÁN (Luôn nằm gọn trên 1 hàng ở Mobile) */}
                                                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 max-w-full">
                                                    {renderStatusBadge(booking.status)}

                                                    {/* Badge Trạng thái thanh toán (KHÔNG HIỆN nếu đơn đã hủy) */}
                                                    {!isCancelled && (
                                                        groupInfo.isGroup && groupInfo.isMasterBilled ? (
                                                            <span
                                                                className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-0.5 sm:py-1 rounded-full text-[10.5px] sm:text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 shadow-2xs min-w-0"
                                                                title={`Tiền phòng được công ty/trưởng đoàn bảo lãnh quyết toán tập trung qua Hợp đồng đoàn #${groupInfo.groupCode}. Khách lưu trú không phải trả tiền phòng.`}
                                                            >
                                                                <Building2 className="w-3 h-3 text-indigo-600 shrink-0" />
                                                                <span className="truncate">Quyết toán qua HĐ Đoàn</span>
                                                            </span>
                                                        ) : (hasRemainingPayment && paidAmountNum > 0) ? (
                                                            <span
                                                                className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-0.5 sm:py-1 rounded-full text-[10.5px] sm:text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 shadow-2xs min-w-0"
                                                                title={`Đã thanh toán trước ${paidAmountNum.toLocaleString('vi-VN')} đ. Còn phải thanh toán thêm ${remainingBalanceNum.toLocaleString('vi-VN')} đ khi trả phòng.`}
                                                            >
                                                                <CreditCard className="w-3 h-3 text-amber-600 shrink-0" />
                                                                <span className="truncate">{isMixed ? 'Hỗn hợp (Còn thanh toán)' : (isCash ? 'Tiền mặt (Còn thanh toán)' : (isTransfer ? 'VietQR (Còn thanh toán)' : (isCard ? 'Quẹt thẻ POS (Còn thanh toán)' : 'Đã TT một phần')))}</span>
                                                            </span>
                                                        ) : (hasRemainingPayment && paidAmountNum === 0) ? (
                                                            <span
                                                                className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[10.5px] sm:text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200 min-w-0"
                                                                title="Chưa thanh toán tiền phòng"
                                                            >
                                                                <CreditCard className="w-3 h-3 text-slate-500 shrink-0" />
                                                                <span className="truncate">Chưa thanh toán</span>
                                                            </span>
                                                        ) : (booking.payment_status === 'COMPLETED' || isPaid) ? (
                                                            <span
                                                                className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-0.5 sm:py-1 rounded-full text-[10.5px] sm:text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs min-w-0"
                                                                title={isMixed ? mixedMethodLabel : (isCash ? "Đã thanh toán bằng tiền mặt tại quầy lễ tân" : (isTransfer ? "Đã thanh toán thành công qua VietQR" : (isCard ? "Đã thanh toán qua máy quẹt thẻ POS" : "Đã thanh toán")))}
                                                            >
                                                                <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                                                                <span className="truncate">{isMixed ? mixedMethodLabel : (isCash ? 'Tiền mặt (Đã TT)' : (isTransfer ? 'VietQR (Đã TT)' : (isCard ? 'Quẹt thẻ POS (Đã TT)' : 'Đã thanh toán')))}</span>
                                                            </span>
                                                        ) : (
                                                            <span
                                                                className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[10.5px] sm:text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200 min-w-0"
                                                                title="Chưa thanh toán tiền phòng"
                                                            >
                                                                <CreditCard className="w-3 h-3 text-slate-500 shrink-0" />
                                                                <span className="truncate">Chưa thanh toán</span>
                                                            </span>
                                                        )
                                                    )}
                                                </div>
                                            </div>

                                            {/* 2. BODY CỦA THẺ: ẢNH THUMBNAIL, TÊN PHÒNG, NGÀY THÁNG, TỔNG TIỀN */}
                                            <div className="p-3.5 sm:p-7">
                                                <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3.5 sm:gap-6">
                                                    {/* Phần bên trái: Ảnh thumbnail + Chi tiết phòng */}
                                                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-5 flex-1 w-full min-w-0">
                                                        {/* Thumbnail phòng */}
                                                        <div className="relative w-full sm:w-44 h-28 sm:h-32 shrink-0 rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 shadow-xs">
                                                            <img
                                                                src={roomThumbnail}
                                                                alt={booking.room_name}
                                                                loading="lazy"
                                                                decoding="async"
                                                                className="w-full h-full object-cover transition-transform duration-500 hover:scale-105"
                                                                onError={(e) => {
                                                                    e.target.src =
                                                                        'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80';
                                                                }}
                                                            />
                                                            {booking.room_number && (
                                                                <span className="absolute bottom-2 left-2 px-2.5 py-0.5 rounded-lg bg-black/75 backdrop-blur-xs text-white text-[10px] font-bold flex items-center gap-1">
                                                                    <Hotel className="w-3 h-3 text-amber-400" />
                                                                    <span>Phòng {booking.room_number}</span>
                                                                </span>
                                                            )}
                                                        </div>

                                                        {/* Thông tin phòng & thời gian lưu trú */}
                                                        <div className="space-y-1.5 sm:space-y-2 flex-1 w-full min-w-0">
                                                            <div>
                                                                {booking.category_id ? (
                                                                    <Link
                                                                        to={`/rooms/${booking.category_id}`}
                                                                        className="font-serif text-lg sm:text-xl font-bold text-slate-900 hover:text-sky-700 transition tracking-tight flex items-center gap-1.5"
                                                                    >
                                                                        <span>{booking.room_name}</span>
                                                                        <ExternalLink className="w-3.5 h-3.5 text-slate-400 opacity-60 shrink-0" />
                                                                    </Link>
                                                                ) : (
                                                                    <h3 className="font-serif text-lg sm:text-xl font-bold text-slate-900">
                                                                        {booking.room_name}
                                                                    </h3>
                                                                )}
                                                            </div>

                                                            {/* Lịch Check-in -> Check-out */}
                                                            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-slate-600">
                                                                <div className="inline-flex items-center gap-1 sm:gap-1.5 font-semibold text-slate-800 bg-slate-100/80 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-xl">
                                                                    <Calendar className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-sky-600 shrink-0" />
                                                                    <span>{formatDateDisplay(booking.check_in_date)}</span>
                                                                    <span className="text-slate-400">→</span>
                                                                    <span>{formatDateDisplay(booking.check_out_date)}</span>
                                                                </div>

                                                                <span className="px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-xl bg-sky-50 text-sky-800 font-bold text-[10.5px] sm:text-[11px] border border-sky-200/70 flex items-center gap-1">
                                                                    <Moon className="w-3 h-3 text-sky-600 shrink-0" />
                                                                    <span>{booking.nights || 1} đêm<span className="hidden sm:inline"> lưu trú</span></span>
                                                                </span>
                                                            </div>

                                                            {/* CCCD và Người nhận phòng */}
                                                            <div className="flex flex-wrap items-center gap-x-2.5 sm:gap-x-4 gap-y-1 text-[11.5px] sm:text-xs text-slate-500 pt-0.5 sm:pt-1">
                                                                <span className="flex items-center gap-1.5 w-full sm:w-auto">
                                                                    <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                                    <span className="truncate">Khách: <strong className="text-slate-700">{booking.guest_name}</strong></span>
                                                                </span>
                                                                {booking.identity_card && (
                                                                    <span className="font-mono flex items-center gap-1 text-slate-700 bg-slate-50 px-2 py-0.5 rounded border border-slate-200 text-[10.5px] sm:text-[11px]">
                                                                        <BadgeCheck className="w-3 h-3 text-slate-400 shrink-0" />
                                                                        <span>{booking.identity_card}</span>
                                                                    </span>
                                                                )}
                                                                {booking.guest_phone && (
                                                                    <span className="flex items-center gap-1 text-[11px] sm:text-xs">
                                                                        <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                                                                        <span>{booking.guest_phone}</span>
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {/* Phần bên phải: Tổng tiền & Nút thao tác */}
                                                    <div className="w-full lg:w-auto flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between lg:justify-center gap-3 sm:gap-4 pt-3 sm:pt-4 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                                                        {groupInfo.isGroup && groupInfo.isMasterBilled ? (
                                                            /* HIỂN THỊ TÀI CHÍNH CHO PHÒNG THUỘC ĐOÀN B2B (MASTER-BILLING) */
                                                            (() => {
                                                                const isGroupAllInclusive = Boolean(
                                                                    booking.is_all_inclusive ||
                                                                    booking.is_company_all_inclusive ||
                                                                    booking.billing_type === 'ALL_INCLUSIVE' ||
                                                                    booking.group_billing_type === 'ALL_INCLUSIVE' ||
                                                                    booking.group_booking_billing_type === 'ALL_INCLUSIVE'
                                                                );
                                                                const guestRemainingBalance = Number(
                                                                    booking.remaining_balance != null
                                                                        ? booking.remaining_balance
                                                                        : (booking.remaining_amount != null ? booking.remaining_amount : 0)
                                                                );

                                                                const isFullyCoveredByCompany = isGroupAllInclusive || guestRemainingBalance === 0;
                                                                const personalExtraServices = extraServices.filter((s) => !(
                                                                    s.is_group_contract_item ||
                                                                    String(s.service_name || '').toLowerCase().includes('[đặt kèm đoàn]') ||
                                                                    String(s.note || '').toLowerCase().includes('đặt kèm đoàn') ||
                                                                    String(s.note || '').toLowerCase().includes('xe đưa đón sân bay cho đoàn')
                                                                ));
                                                                const personalExtraTotal = personalExtraServices.reduce(
                                                                    (sum, s) => sum + Number(s.total_price != null ? s.total_price : (Number(s.price || 0) * Number(s.quantity || 1))),
                                                                    0
                                                                );

                                                                return (
                                                                    <div className="text-left lg:text-right">
                                                                        <span className="text-[11px] font-bold uppercase tracking-wider block text-slate-400">
                                                                            Chi phí khách thanh toán
                                                                        </span>

                                                                        {isFullyCoveredByCompany ? (
                                                                            <>
                                                                                <div className="text-xl sm:text-2xl font-black mt-0.5 text-indigo-700">
                                                                                    0 <span className="text-xs font-bold text-slate-500">VND</span>
                                                                                </div>
                                                                                <div className="mt-1 flex flex-col items-start lg:items-end gap-1 text-[11px]">
                                                                                    <span className="text-slate-400">
                                                                                        Tiền phòng: <strong>{roomAmountNum.toLocaleString('vi-VN')} đ</strong> (Công ty chi trả)
                                                                                    </span>
                                                                                </div>
                                                                            </>
                                                                        ) : (
                                                                            <>
                                                                                <div className="text-xl sm:text-2xl font-black mt-0.5 text-amber-600">
                                                                                    +{guestRemainingBalance > 0 ? guestRemainingBalance.toLocaleString('vi-VN') : personalExtraTotal.toLocaleString('vi-VN')} VND
                                                                                </div>
                                                                                <div className="mt-1 flex flex-col items-start lg:items-end gap-1 text-[11px]">
                                                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200/80 font-bold shadow-2xs">
                                                                                        <span>Dịch vụ phát sinh riêng ({personalExtraServices.length}):</span>
                                                                                        <strong>+{personalExtraTotal.toLocaleString('vi-VN')} đ</strong>
                                                                                    </span>
                                                                                    <span className="text-slate-400">
                                                                                        Tiền phòng: <strong>{roomAmountNum.toLocaleString('vi-VN')} đ</strong> (Công ty chi trả)
                                                                                    </span>
                                                                                    <span className="text-amber-700 font-medium">
                                                                                        (Thu khi khách trả phòng)
                                                                                    </span>
                                                                                </div>
                                                                            </>
                                                                        )}
                                                                    </div>
                                                                );
                                                            })()
                                                        ) : (
                                                            /* HIỂN THỊ TÀI CHÍNH CHO ĐƠN KHÁCH LẺ */
                                                            <div className="text-left lg:text-right">
                                                                {isCancelled ? (
                                                                    <>
                                                                        <span className="text-[11px] font-bold uppercase tracking-wider block text-rose-500">
                                                                            Đơn đã hủy
                                                                        </span>
                                                                        <div className="text-xl sm:text-2xl font-black mt-0.5 text-slate-400 line-through">
                                                                            {grandTotalNum.toLocaleString('vi-VN')} <span className="text-xs font-bold text-slate-500">VND</span>
                                                                        </div>
                                                                    </>
                                                                ) : hasRemainingPayment ? (
                                                                    <>
                                                                        <span className={`text-[11px] font-bold uppercase tracking-wider block ${paidAmountNum > 0 ? 'text-slate-500' : 'text-rose-500'}`}>
                                                                            {paidAmountNum > 0 ? 'Tổng giá trị đơn' : 'Tổng tiền cần thanh toán'}
                                                                        </span>
                                                                        <div className={`text-xl sm:text-2xl font-black mt-0.5 ${paidAmountNum > 0 ? 'text-slate-900' : 'text-rose-600'}`}>
                                                                            {grandTotalNum.toLocaleString('vi-VN')} <span className="text-xs font-bold text-slate-500">VND</span>
                                                                        </div>
                                                                        <div className="mt-1 flex flex-col items-start lg:items-end gap-1 text-[11px]">
                                                                            {hasExtraServices ? (
                                                                                <span className="text-slate-500">
                                                                                    Tiền phòng: <strong className="text-slate-700">{roomAmountNum.toLocaleString('vi-VN')} đ</strong>
                                                                                </span>
                                                                            ) : (
                                                                                <span className="text-[10px] text-slate-400 block">
                                                                                    (Đã bao gồm thuế & phí phục vụ)
                                                                                </span>
                                                                            )}
                                                                            {paidAmountNum > 0 && (
                                                                                <span className="text-emerald-700 font-medium">
                                                                                    Đã thanh toán trước: <strong>{paidAmountNum.toLocaleString('vi-VN')} đ</strong>
                                                                                </span>
                                                                            )}
                                                                            {(paidAmountNum > 0 || booking.status === 'checked_in') && (
                                                                                <div className="mt-1 flex flex-wrap items-center justify-between lg:justify-end gap-1.5 text-xs font-bold">
                                                                                    <span className="text-amber-800">
                                                                                        {booking.status === 'checked_in' ? 'Cần thanh toán khi Check-out:' : 'Cần thanh toán:'}
                                                                                    </span>
                                                                                    <span className="font-black text-amber-600 whitespace-nowrap shrink-0 tabular-nums">
                                                                                        +{remainingBalanceNum.toLocaleString('vi-VN')} VND
                                                                                    </span>
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        <span className="text-[11px] font-bold uppercase tracking-wider block text-emerald-700">
                                                                            Tổng thanh toán
                                                                        </span>
                                                                        <div className="text-xl sm:text-2xl font-black mt-0.5 text-emerald-600">
                                                                            {grandTotalNum.toLocaleString('vi-VN')} <span className="text-xs font-bold text-slate-500">VND</span>
                                                                        </div>
                                                                        {hasExtraServices ? (
                                                                            <div className="mt-1 flex flex-col items-start lg:items-end gap-1 text-[11px]">
                                                                                <span className="text-slate-500">
                                                                                    Tiền phòng: <strong className="text-slate-700">{roomAmountNum.toLocaleString('vi-VN')} đ</strong>
                                                                                </span>
                                                                            </div>
                                                                        ) : (
                                                                            <span className="text-[10px] text-slate-400 block">
                                                                                (Đã bao gồm thuế & phí phục vụ)
                                                                            </span>
                                                                        )}
                                                                    </>
                                                                )}
                                                            </div>
                                                        )}

                                                        {/* NÚT THAO TÁC (Trên mobile: CTA chính full-width lên đầu, nút phụ xếp lưới 2 cột gọn) */}
                                                        <div className="grid grid-cols-2 sm:flex sm:flex-row sm:flex-wrap lg:justify-end items-center gap-2 w-full sm:w-auto">
                                                            {/* Nút xem Hóa đơn */}
                                                            <button
                                                                type="button"
                                                                onClick={() => setInvoiceModalBooking(booking)}
                                                                className="order-2 last:odd:col-span-2 sm:last:odd:col-span-1 sm:order-none min-h-[42px] sm:min-h-0 w-full sm:w-auto px-3 sm:px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-sky-50/60 hover:border-sky-300 text-slate-700 hover:text-sky-800 font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs active:scale-95"
                                                                title="Xem bảng kê chi tiết hóa đơn"
                                                            >
                                                                <Receipt className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                                                <span>Hóa đơn</span>
                                                            </button>

                                                            {/* Nút Hủy đặt phòng / Yêu cầu hủy đoàn & Hoàn cọc */}
                                                            {canCancel && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleOpenCancelModal(booking)}
                                                                    className={`order-2 last:odd:col-span-2 sm:last:odd:col-span-1 sm:order-none min-h-[42px] sm:min-h-0 w-full sm:w-auto px-2.5 sm:px-3.5 py-2.5 rounded-xl border font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs active:scale-95 ${isGroupDeposited
                                                                            ? 'border-amber-300 bg-amber-50/70 text-amber-800 hover:bg-amber-100'
                                                                            : 'border-rose-200 text-rose-600 hover:bg-rose-50 hover:border-rose-300'
                                                                        }`}
                                                                >
                                                                    <XCircle className={`w-3.5 h-3.5 shrink-0 ${isGroupDeposited ? 'text-amber-600' : 'text-rose-500'}`} />
                                                                    <span className="truncate">
                                                                        {hasPendingGroupCancelRequest
                                                                            ? 'YC hủy đoàn'
                                                                            : isGroupDeposited
                                                                                ? 'Hủy & hoàn cọc'
                                                                                : groupInfo.isGroup
                                                                                    ? 'Hủy phòng'
                                                                                    : 'Hủy đặt phòng'}
                                                                    </span>
                                                                </button>
                                                            )}

                                                            {/* NÚT GIA HẠN PHÒNG CHO KHÁCH ĐANG Ở (checked_in) */}
                                                            {booking.status === 'checked_in' && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleOpenExtendModal(booking)}
                                                                    className="order-2 last:odd:col-span-2 sm:last:odd:col-span-1 sm:order-none min-h-[42px] sm:min-h-0 w-full sm:w-auto px-3 sm:px-4 py-2.5 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
                                                                >
                                                                    <CalendarPlus className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                                                    <span>Gia hạn phòng</span>
                                                                </button>
                                                            )}

                                                            {/* ĐƠN HOÀN TẤT (COMPLETED): ĐÃ ĐÁNH GIÁ -> XEM ĐÁNH GIÁ */}
                                                            {booking.status === 'completed' && booking.review && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleOpenViewReviewModal(booking)}
                                                                    className="order-2 last:odd:col-span-2 sm:last:odd:col-span-1 sm:order-none min-h-[42px] sm:min-h-0 w-full sm:w-auto px-3 sm:px-4 py-2.5 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs active:scale-95"
                                                                >
                                                                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400 shrink-0" />
                                                                    <span>Xem đánh giá</span>
                                                                </button>
                                                            )}

                                                            {/* NÚT ĐẶT LẠI: Chỉ hiển thị khi đơn đặt phòng đã hoàn thành (completed) */}
                                                            {booking.status === 'completed' && (booking.category_id || booking.room_category?.id || booking.category) && (
                                                                <Link
                                                                    to={`/checkout/${booking.category_id || booking.room_category?.id || booking.category}`}
                                                                    className="order-2 last:odd:col-span-2 sm:last:odd:col-span-1 sm:order-none min-h-[42px] sm:min-h-0 w-full sm:w-auto px-3 sm:px-4 py-2.5 rounded-xl border border-slate-200 hover:border-sky-300 bg-slate-50 hover:bg-sky-50/60 text-slate-800 hover:text-sky-800 font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
                                                                >
                                                                    <RefreshCw className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                                                    <span>Đặt lại</span>
                                                                </Link>
                                                            )}

                                                            {/* ĐƠN HOÀN TẤT (CHƯA ĐÁNH GIÁ): Chỉ hiển thị nút trong vòng 30 ngày sau check-out, quá hạn thì ẩn hẳn */}
                                                            {booking.status === 'completed' && !booking.review && (() => {
                                                                const reviewMeta = getBookingReviewMeta(booking);
                                                                if (!reviewMeta.canReview) {
                                                                    return null;
                                                                }

                                                                return (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            const catId = booking.category_id || booking.room_category?.id || booking.category;
                                                                            if (catId) {
                                                                                navigate(`/rooms/${catId}?review_booking_id=${booking.id}#danh-gia`, {
                                                                                    state: { bookingToReview: booking }
                                                                                });
                                                                            } else {
                                                                                handleOpenReviewModal(booking);
                                                                            }
                                                                        }}
                                                                        title={
                                                                            reviewMeta.deadlineStr
                                                                                ? `Mở đánh giá đến ${reviewMeta.deadlineStr} (trong vòng ${REVIEW_WINDOW_DAYS} ngày sau trả phòng)`
                                                                                : `Gửi đánh giá kỳ nghỉ (trong vòng ${REVIEW_WINDOW_DAYS} ngày sau trả phòng)`
                                                                        }
                                                                        className="order-1 col-span-2 sm:order-none min-h-[44px] sm:min-h-0 w-full sm:w-auto px-4 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 text-white font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer shadow-sm shadow-sky-900/20 active:scale-95"
                                                                    >
                                                                        <Star className="w-3.5 h-3.5 fill-amber-200 text-amber-200 shrink-0" />
                                                                        <span>Đánh giá</span>
                                                                        {typeof reviewMeta.daysRemaining === 'number' && reviewMeta.daysRemaining <= 7 && (
                                                                            <span className="ml-0.5 px-1.5 py-0.5 rounded-md bg-white/20 text-[10px] font-bold">
                                                                                {reviewMeta.daysRemaining === 0 ? 'Hôm nay' : `Còn ${reviewMeta.daysRemaining} ngày`}
                                                                            </span>
                                                                        )}
                                                                    </button>
                                                                );
                                                            })()}

                                                            {/* Nút Thanh toán ngay (VietQR): CTA CHÍNH LÊN ĐẦU TRÊN MOBILE */}
                                                            {booking.status === 'pending' && !isPaid && (!groupInfo.isGroup || !groupInfo.isMasterBilled) && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setSelectedPaymentBooking(booking)}
                                                                    className="order-1 col-span-2 sm:order-none min-h-[44px] sm:min-h-0 w-full sm:w-auto px-4 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 text-white font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-sky-900/20 active:scale-95"
                                                                    title="Mở mã QR quét thanh toán chuyển khoản"
                                                                >
                                                                    <QrCode className="w-3.5 h-3.5 shrink-0" />
                                                                    <span>Thanh toán ngay (VietQR)</span>
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* CHI TIẾT CÁC DỊCH VỤ PHÁT SINH TẠI PHÒNG (THU GỌN MẶC ĐỊNH KIỂU ACCORDION) */}
                                            {hasExtraServices && (() => {
                                                const isGroupAllInclusive = Boolean(
                                                    booking.is_all_inclusive ||
                                                    booking.is_company_all_inclusive ||
                                                    booking.billing_type === 'ALL_INCLUSIVE' ||
                                                    booking.group_billing_type === 'ALL_INCLUSIVE' ||
                                                    booking.group_booking_billing_type === 'ALL_INCLUSIVE'
                                                );
                                                const guestRemainingBalance = Number(
                                                    booking.remaining_balance != null
                                                        ? booking.remaining_balance
                                                        : (booking.remaining_amount != null ? booking.remaining_amount : 0)
                                                );
                                                const isFullyCoveredByCompany = groupInfo.isGroup && groupInfo.isMasterBilled && (isGroupAllInclusive || guestRemainingBalance === 0);
                                                const hasDamageItem = extraServices.some((s) => (s.service_name || '').toLowerCase().includes('bồi thường'));
                                                const bookingServiceKey = String(booking.id ?? booking.booking_code ?? '');
                                                const isServicesExpanded = Boolean(expandedServicesMap[bookingServiceKey]);

                                                return (
                                                    <div className="bg-white border-t border-slate-100">
                                                        <button
                                                            type="button"
                                                            onClick={() => toggleServicesExpanded(bookingServiceKey)}
                                                            aria-expanded={isServicesExpanded}
                                                            className="w-full px-3.5 sm:px-7 py-2.5 sm:py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50/90 transition-colors cursor-pointer group"
                                                        >
                                                            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-wrap">
                                                                <span className={`px-2 sm:px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 whitespace-nowrap shrink-0 ${isFullyCoveredByCompany
                                                                        ? 'bg-indigo-50 text-indigo-700 border border-indigo-200/70'
                                                                        : (hasDamageItem ? 'bg-rose-50 text-rose-700 border border-rose-200/70' : 'bg-slate-100 text-slate-700 border border-slate-200/80')
                                                                    }`}>
                                                                    <Receipt className="w-3 h-3 shrink-0" />
                                                                    <span>{isFullyCoveredByCompany ? 'Dịch vụ đoàn' : (hasDamageItem ? 'Dịch vụ & Phụ phí' : 'Dịch vụ & Tiện ích')}</span>
                                                                    <span className="sm:hidden">({extraServices.length})</span>
                                                                </span>
                                                                <span className="hidden sm:inline text-xs font-semibold text-slate-500 whitespace-nowrap">
                                                                    {extraServices.length} mục
                                                                </span>
                                                                {hasDamageItem && (
                                                                    <span className="hidden xs:inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100/90 text-rose-700 border border-rose-200 whitespace-nowrap shrink-0">
                                                                        <AlertCircle className="w-3 h-3 text-rose-600 shrink-0" />
                                                                        <span>Có bồi thường</span>
                                                                    </span>
                                                                )}
                                                            </div>

                                                            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                                                                <span className={`text-[11px] sm:text-xs font-bold whitespace-nowrap ${isFullyCoveredByCompany ? 'text-indigo-700' : 'text-slate-800'}`}>
                                                                    {isFullyCoveredByCompany
                                                                        ? (extraServicesTotal > 0 ? <><span className="hidden sm:inline">Đoàn chi trả: </span>{extraServicesTotal.toLocaleString('vi-VN')} VND</> : 'Miễn phí')
                                                                        : (extraServicesTotal > 0 ? <><span className="hidden sm:inline">Phụ thu: </span>+{extraServicesTotal.toLocaleString('vi-VN')} VND</> : 'Miễn phí')
                                                                    }
                                                                </span>
                                                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 group-hover:bg-sky-50 text-slate-600 group-hover:text-sky-700 border border-slate-200/80 group-hover:border-sky-200 text-[11px] font-semibold transition-colors">
                                                                    <span className="hidden sm:inline">{isServicesExpanded ? 'Thu gọn' : 'Xem chi tiết'}</span>
                                                                    <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isServicesExpanded ? 'rotate-180' : ''}`} />
                                                                </span>
                                                            </div>
                                                        </button>

                                                        {isServicesExpanded && (
                                                            <div className="px-3.5 sm:px-7 pb-3 sm:pb-4 pt-1 border-t border-slate-100/90 bg-slate-50/40">
                                                                <div className={`divide-y divide-slate-100 text-xs ${extraServices.length > 6 ? 'max-h-64 overflow-y-auto pr-1' : ''}`}>
                                                                    {extraServices.map((srv, idx) => {
                                                                        const cleanName = (srv.service_name || '')
                                                                            .replace(/\[Yêu cầu #\d+\]/gi, '')
                                                                            .replace(/\(x\d+\)/gi, '')
                                                                            .trim();
                                                                        const isDamage = cleanName.toLowerCase().includes('bồi thường');
                                                                        const srvTotal = Number(srv.total_price != null ? srv.total_price : (srv.price * (srv.quantity || 1)));
                                                                        const isSrvPaid = Boolean(srv.is_paid);
                                                                        const isGroupContractSrv = Boolean(
                                                                            groupInfo.isGroup && (
                                                                                srv.is_group_contract_item ||
                                                                                String(srv.service_name || '').toLowerCase().includes('[đặt kèm đoàn]') ||
                                                                                String(srv.note || '').toLowerCase().includes('đặt kèm đoàn') ||
                                                                                String(srv.note || '').toLowerCase().includes('xe đưa đón sân bay cho đoàn')
                                                                            )
                                                                        );
                                                                        const isCoveredByGroup = isFullyCoveredByCompany || isGroupContractSrv;
                                                                        return (
                                                                            <div key={srv.id || idx} className={`py-2 flex items-start justify-between gap-2.5 ${isDamage ? 'text-rose-900 font-medium' : 'text-slate-700'}`}>
                                                                                <div className="flex items-start gap-2 min-w-0 flex-1">
                                                                                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 mt-1.5 ${isDamage ? 'bg-rose-500' : (isCoveredByGroup ? 'bg-indigo-500' : (isSrvPaid ? 'bg-emerald-500' : 'bg-amber-500'))}`}></span>
                                                                                    <div className="min-w-0 flex-1 leading-snug">
                                                                                        {isDamage && (
                                                                                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200 inline-flex items-center gap-1 mr-1.5 align-middle">
                                                                                                <AlertCircle className="w-3 h-3 text-rose-600" />
                                                                                                <span>Bồi thường</span>
                                                                                            </span>
                                                                                        )}
                                                                                        <span className={`font-semibold ${isDamage ? 'text-rose-900' : 'text-slate-900'}`}>{cleanName}</span>
                                                                                        <span className="text-slate-400 text-[11px] ml-1 whitespace-nowrap">(x{srv.quantity || 1})</span>
                                                                                        {isCoveredByGroup && srvTotal > 0 ? (
                                                                                            <span className="text-[10px] font-medium text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200 inline-flex items-center gap-1 ml-1.5 align-middle">
                                                                                                <Check className="w-2.5 h-2.5 text-indigo-600" />
                                                                                                <span>{isFullyCoveredByCompany ? 'Công ty chi trả' : 'Gộp HĐ đoàn'}</span>
                                                                                            </span>
                                                                                        ) : !isCoveredByGroup && isSrvPaid && srvTotal > 0 && hasRemainingPayment ? (
                                                                                            <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/80 inline-flex items-center gap-1 ml-1.5 align-middle">
                                                                                                <Check className="w-2.5 h-2.5 text-emerald-600" />
                                                                                                <span>Đã TT</span>
                                                                                            </span>
                                                                                        ) : null}
                                                                                    </div>
                                                                                </div>
                                                                                <span className={`font-bold whitespace-nowrap shrink-0 ${isDamage ? 'text-rose-700' : (srvTotal > 0 ? (isCoveredByGroup ? 'text-indigo-800' : 'text-slate-800') : 'text-emerald-700')}`}>
                                                                                    {srvTotal > 0 ? `${srvTotal.toLocaleString('vi-VN')} VND` : 'Miễn phí'}
                                                                                </span>
                                                                            </div>
                                                                        );
                                                                    })}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })()}

                                            {/* BANNER THÔNG TIN HỢP ĐỒNG ĐOÀN CHO PHÒNG THUỘC ĐOÀN B2B */}
                                            {groupInfo.isGroup && (
                                                <div className="bg-gradient-to-r from-indigo-50/90 via-purple-50/60 to-indigo-50/90 px-4 sm:px-7 py-3 border-t border-indigo-100/90 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 text-xs">
                                                    <div className="text-[11px] text-indigo-800 font-medium flex items-start gap-1.5">
                                                        <Info className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                                                        <span className="leading-snug">
                                                            {groupInfo.isMasterBilled
                                                                ? 'Tiền phòng thanh toán tập trung theo HĐ đoàn. Khách chỉ thanh toán dịch vụ riêng khi trả phòng.'
                                                                : 'Phòng thuộc danh sách phân bổ của đoàn.'}
                                                        </span>
                                                    </div>
                                                    {hasPendingGroupCancelRequest && (
                                                        <span className="inline-flex items-start sm:items-center gap-1.5 px-2.5 py-1 rounded-xl sm:rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                                                            <Clock className="w-3 h-3 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
                                                            <span className="sm:hidden">Đã gửi YC hủy đoàn • Chờ xử lý</span>
                                                            <span className="hidden sm:inline">Đã gửi YC hủy đoàn &amp; hoàn cọc — Chờ Lễ tân xử lý</span>
                                                        </span>
                                                    )}
                                                </div>
                                            )}

                                            {/* BANNER TRẠNG THÁI HOÀN TIỀN CHO ĐƠN LẺ ĐÃ HỦY CÓ THANH TOÁN */}
                                            {isCancelled && !groupInfo.isGroup && paidAmountNum > 0 && (() => {
                                                const refundedVal = Number(booking.refunded_amount || 0);
                                                const remainingRefund = Math.max(0, paidAmountNum - refundedVal);
                                                const isFullyRefunded = refundedVal > 0 && remainingRefund <= 1000;
                                                const bankSummary = booking.refund_bank_info?.summary;
                                                return (
                                                    <div className={`px-4 sm:px-7 py-3 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                                                        isFullyRefunded
                                                            ? 'bg-emerald-50/90 border-emerald-200/80 text-emerald-900'
                                                            : 'bg-amber-50/90 border-amber-200/80 text-amber-950'
                                                    }`}>
                                                        <div className="flex items-start gap-2 min-w-0">
                                                            {isFullyRefunded ? (
                                                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                                            ) : (
                                                                <Banknote className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                                            )}
                                                            <div className="min-w-0">
                                                                <div className="font-bold leading-snug">
                                                                    {isFullyRefunded
                                                                        ? `Đã hoàn tiền ${refundedVal.toLocaleString('vi-VN')} VND`
                                                                        : refundedVal > 0
                                                                        ? `Đã hoàn ${refundedVal.toLocaleString('vi-VN')} VND • Đang chờ hoàn tiếp ${remainingRefund.toLocaleString('vi-VN')} VND`
                                                                        : `Đang chờ Thu ngân hoàn tiền ${paidAmountNum.toLocaleString('vi-VN')} VND`}
                                                                </div>
                                                                {bankSummary && (
                                                                    <div className="text-[11px] opacity-85 mt-0.5 flex items-start gap-1">
                                                                        <Landmark className="w-3 h-3 shrink-0 mt-0.5" />
                                                                        <span className="font-mono break-words leading-snug">TK nhận: {bankSummary}</span>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                        <span className={`self-start sm:self-center ml-6 sm:ml-0 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border whitespace-nowrap shrink-0 ${
                                                            isFullyRefunded
                                                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                                                : 'bg-amber-100 text-amber-900 border-amber-300'
                                                        }`}>
                                                            {isFullyRefunded ? 'Hoàn tiền thành công' : 'Đang xử lý hoàn tiền'}
                                                        </span>
                                                    </div>
                                                );
                                            })()}

                                            {/* BANNER TRẠNG THÁI HOÀN CỌC CHO ĐƠN ĐOÀN ĐÃ HỦY CÓ CỌC */}
                                            {isCancelled && groupInfo.isGroup && booking.is_group_deposit_paid && Number(booking.group_deposit_amount || 0) > 0 && (() => {
                                                const grpDeposited = Number(booking.group_deposit_amount || 0);
                                                const grpRefunded = Number(booking.group_refunded_amount || 0);
                                                const grpRemaining = Math.max(0, grpDeposited - grpRefunded);
                                                const isGrpFullyRefunded = grpRefunded > 0 && grpRemaining <= 1000;
                                                const grpBankInfo = booking.group_cancel_request?.refund_info;
                                                return (
                                                    <div className={`px-4 sm:px-7 py-3 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                                                        isGrpFullyRefunded
                                                            ? 'bg-emerald-50/90 border-emerald-200/80 text-emerald-900'
                                                            : 'bg-amber-50/90 border-amber-200/80 text-amber-950'
                                                    }`}>
                                                        <div className="flex items-start gap-2 min-w-0">
                                                            {isGrpFullyRefunded ? (
                                                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                                            ) : (
                                                                <Banknote className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                                            )}
                                                            <div className="min-w-0">
                                                                <div className="font-bold leading-snug">
                                                                    {isGrpFullyRefunded
                                                                        ? `Đã hoàn cọc đoàn ${grpRefunded.toLocaleString('vi-VN')} VND`
                                                                        : grpRefunded > 0
                                                                        ? `Đã hoàn cọc đoàn ${grpRefunded.toLocaleString('vi-VN')} / ${grpDeposited.toLocaleString('vi-VN')} VND`
                                                                        : `Đoàn đã hủy — Đang đối soát hoàn cọc ${grpDeposited.toLocaleString('vi-VN')} VND`}
                                                                </div>
                                                                {grpBankInfo && (
                                                                    <div className="text-[11px] opacity-85 mt-0.5 flex items-start gap-1">
                                                                        <Landmark className="w-3 h-3 shrink-0 mt-0.5" />
                                                                        <span className="font-mono break-words leading-snug">TK nhận: {grpBankInfo}</span>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                        <span className={`self-start sm:self-center ml-6 sm:ml-0 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border whitespace-nowrap shrink-0 ${
                                                            isGrpFullyRefunded
                                                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                                                : 'bg-amber-100 text-amber-900 border-amber-300'
                                                        }`}>
                                                            {isGrpFullyRefunded ? 'Đã hoàn cọc' : 'Đang đối soát cọc'}
                                                        </span>
                                                    </div>
                                                );
                                            })()}

                                            {/* Ghi chú đính kèm nếu có (Ẩn tiền tố đoàn trùng lặp & tag kỹ thuật Thanh toán: reception) */}
                                            {booking.note && !booking.note.includes('Đoàn thuộc Đoàn #') && (() => {
                                                const cleanedNote = String(booking.note)
                                                    .replace(/\s*Thanh toán:[^|]+(\|\s*)?/gi, ' ')
                                                    .replace(/\s*\|\s*$/, '')
                                                    .replace(/\s{2,}/g, ' ')
                                                    .trim();
                                                if (!cleanedNote) return null;
                                                return (
                                                    <div className="bg-slate-50/50 px-5 sm:px-7 py-2.5 border-t border-slate-100 text-[11px] text-slate-500 flex items-start gap-2">
                                                        <span className="font-bold text-slate-400 shrink-0">Ghi chú:</span>
                                                        <span className="line-clamp-2 break-words">{cleanedNote}</span>
                                                    </div>
                                                );
                                            })()}
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {/* PHÂN TRANG DANH SÁCH ĐƠN ĐẶT PHÒNG (Gọn 1 thanh thống nhất trên Mobile & Desktop) */}
                        {!isLoading && filteredBookings.length > 0 && (
                            <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs mt-5 sm:mt-6">
                                <Pagination
                                    currentPage={currentPage}
                                    totalPages={totalPages}
                                    onPageChange={handlePageChange}
                                    totalCount={filteredBookings.length}
                                    pageSize={pageSize}
                                    onPageSizeChange={(size) => {
                                        setPageSize(size);
                                        setCurrentPage(1);
                                    }}
                                    pageSizeOptions={[5, 10, 20]}
                                />
                            </div>
                        )}
                    </div>
                )}
            </main>

            {/* 1. Modal xác nhận hủy phòng / yêu cầu hủy đoàn */}
            <CancelBookingModal
                booking={cancelModalBooking}
                onClose={() => setCancelModalBooking(null)}
                onConfirm={handleConfirmCancel}
                isCancelling={isCancelling}
                cancelReason={cancelReason}
                setCancelReason={setCancelReason}
                customReason={customReason}
                setCustomReason={setCustomReason}
                cancelScope={cancelScope}
                setCancelScope={setCancelScope}
                refundBankName={refundBankName}
                setRefundBankName={setRefundBankName}
                refundAccountNumber={refundAccountNumber}
                setRefundAccountNumber={setRefundAccountNumber}
                refundAccountHolder={refundAccountHolder}
                setRefundAccountHolder={setRefundAccountHolder}
                refundBankError={refundBankError}
                setRefundBankError={setRefundBankError}
                cancellationFreeHours={settings?.cancellation_free_hours || 48}
                getGroupBookingInfo={getGroupBookingInfo}
                formatDateDisplay={formatDateDisplay}
            />

            {/* 2. Modal gửi đánh giá & chấm điểm */}
            <ReviewModal
                booking={reviewModalBooking}
                onClose={() => setReviewModalBooking(null)}
                onSubmit={handleSubmitReview}
                isSubmittingReview={isSubmittingReview}
                cleanlinessScore={cleanlinessScore}
                setCleanlinessScore={setCleanlinessScore}
                serviceScore={serviceScore}
                setServiceScore={setServiceScore}
                locationScore={locationScore}
                setLocationScore={setLocationScore}
                valueScore={valueScore}
                setValueScore={setValueScore}
                reviewComment={reviewComment}
                setReviewComment={setReviewComment}
            />

            {/* 3. Modal xem đánh giá của tôi & phản hồi */}
            <ViewReviewModal
                booking={viewReviewModalBooking}
                onClose={() => setViewReviewModalBooking(null)}
                hotelName={hotelName}
                formatDateTimeDisplay={formatDateTimeDisplay}
            />

            {/* 4. Modal gia hạn thời gian lưu trú */}
            <ExtendStayModal
                booking={extendModalBooking}
                onClose={() => setExtendModalBooking(null)}
                onConfirm={handleConfirmExtendStay}
                isSubmittingExtend={isSubmittingExtend}
                newCheckOutDate={newCheckOutDate}
                setNewCheckOutDate={setNewCheckOutDate}
                extendMinDate={extendMinDate}
                extendConflictError={extendConflictError}
                setExtendConflictError={setExtendConflictError}
                extendCalculation={extendCalculation}
                settings={settings}
                formatDateDisplay={formatDateDisplay}
            />

            {/* 5. Modal xem Hóa đơn chi tiết (dùng chung mẫu chuẩn A4 với phía Quản lý) */}
            {invoiceModalBooking && (
                <HotelInvoiceModal
                    booking={invoiceModalBooking}
                    onClose={() => setInvoiceModalBooking(null)}
                />
            )}

            {/* Modal Thanh toán VietQR động khi khách bấm "Thanh toán ngay" */}
            {selectedPaymentBooking && (
                <PaymentModal
                    isOpen={true}
                    booking={{
                        id: selectedPaymentBooking.id,
                        total_amount: Number(selectedPaymentBooking.grand_total_amount ?? selectedPaymentBooking.total_amount) || 0,
                        booking_code: selectedPaymentBooking.booking_code,
                        customer_name: user?.full_name || selectedPaymentBooking.guest_name || 'Quý khách'
                    }}
                    onSuccess={() => {
                        showToast('success', `Đã xác nhận thanh toán cho đơn ${selectedPaymentBooking.booking_code} thành công!`);
                        setSelectedPaymentBooking(null);
                        fetchBookings(true);
                    }}
                    onCancelBooking={(code) => {
                        showToast('info', `Đã hủy đơn đặt phòng ${code || selectedPaymentBooking.booking_code} thành công.`);
                        setSelectedPaymentBooking(null);
                        fetchBookings(true);
                    }}
                    onClose={() => setSelectedPaymentBooking(null)}
                />
            )}

            <Footer />
        </div>
    );
}
