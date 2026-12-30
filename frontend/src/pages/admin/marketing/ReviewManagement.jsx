import React, { useState, useEffect, useMemo } from 'react';
import {
    RotateCw,
    MessageSquare,
    Star,
    Reply,
    Eye,
    EyeOff,
    Trash2,
    Search,
    X,
    CheckCircle2,
    AlertTriangle,
    Loader2,
    Building2,
    Inbox,
    ArrowUpDown,
    Sparkles,
    ThumbsUp,
    Wrench,
    Pencil
} from 'lucide-react';
import { reviewService } from '../../../services/reviewService';
import { useHotelSettings } from '../../../store/hotelSettingStore';
import { resolveMediaUrl } from '../../../utils/mediaUrl';
import UserAvatar from '../../../components/common/UserAvatar';
import Pagination from '../../../components/common/Pagination';
import { AdminRefreshButton } from '../../../components/admin/AdminActionButtons';

// Tiện ích format ngày giờ chi tiết
const formatDateTimeDisplay = (isoStr) => {
    if (!isoStr) return '—';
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

export default function ReviewManagement() {
    const [reviews, setReviews] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'visible' | 'hidden'
    const [ratingFilter, setRatingFilter] = useState('all'); // 'all' | '5' | '4' | '3' | 'under3'
    const [roomCategoryFilter, setRoomCategoryFilter] = useState('all');
    const [sortBy, setSortBy] = useState('unreplied_first'); // 'unreplied_first' | 'newest' | 'rating_asc' | 'rating_desc'

    // Phân trang
    const [currentPage, setCurrentPage] = useState(1);
    const pageSize = 10;

    // Reset về trang 1 khi thay đổi điều kiện lọc hoặc tìm kiếm
    useEffect(() => {
        setCurrentPage(1);
    }, [statusFilter, ratingFilter, roomCategoryFilter, searchTerm, sortBy]);

    // State Toast Alert
    const [alertMessage, setAlertMessage] = useState(null);

    // State Xóa Review (Confirm Dialog)
    const [deleteConfirmReview, setDeleteConfirmReview] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);

    // State Phản hồi đánh giá (Inline reply trong Cột 4)
    const [replyingReviewId, setReplyingReviewId] = useState(null);
    const [replyDraft, setReplyDraft] = useState('');
    const [isSubmittingReply, setIsSubmittingReply] = useState(false);
    const [expandedReplies, setExpandedReplies] = useState({});

    // Logo thương hiệu khách sạn cho hộp Phản hồi (đồng bộ Sidebar & Trang Chi Tiết Phòng)
    const { settings } = useHotelSettings();
    const [hotelLogoError, setHotelLogoError] = useState(false);
    const hotelLogoUrl = settings?.logo_url ? resolveMediaUrl(settings.logo_url) : '';

    const toggleReplyExpand = (reviewId) => {
        setExpandedReplies((prev) => ({
            ...prev,
            [reviewId]: !prev[reviewId],
        }));
    };

    // State AI Soạn phản hồi & AI Tổng hợp đánh giá
    const [aiReplyTone, setAiReplyTone] = useState('professional');
    const [isGeneratingAiReply, setIsGeneratingAiReply] = useState(false);
    const [aiSummary, setAiSummary] = useState(null);
    const [aiSummaryError, setAiSummaryError] = useState('');
    const [isLoadingAiSummary, setIsLoadingAiSummary] = useState(false);
    const [showAiSummaryPanel, setShowAiSummaryPanel] = useState(false);

    // Đóng Drawer AI Tổng hợp Đánh giá khi nhấn phím Escape
    useEffect(() => {
        if (!showAiSummaryPanel) return;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') setShowAiSummaryPanel(false);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [showAiSummaryPanel]);

    const showAlert = (type, text) => {
        setAlertMessage({ type, text });
        setTimeout(() => setAlertMessage(null), 3500);
    };

    // Tải danh sách đánh giá từ API GET /api/reviews/
    const fetchReviews = async () => {
        try {
            setIsLoading(true);
            const res = await reviewService.getReviews();
            if (res.success) {
                setReviews(res.data || []);
            } else {
                showAlert('error', res.message || 'Không thể tải danh sách đánh giá.');
            }
        } catch (err) {
            showAlert('error', err.message || 'Lỗi kết nối khi tải đánh giá.');
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchReviews();
    }, []);

    // Danh sách các hạng phòng độc nhất để làm filter
    const roomCategoriesList = useMemo(() => {
        const set = new Set();
        reviews.forEach((r) => {
            if (r.room_category_name) set.add(r.room_category_name);
        });
        return Array.from(set);
    }, [reviews]);

    // Thống kê nhanh KPI
    const stats = useMemo(() => {
        const total = reviews.length;
        if (total === 0) return { total: 0, avgRating: 5.0, repliedCount: 0, visibleCount: 0 };

        const totalScore = reviews.reduce((sum, r) => sum + (Number(r.overall_rating) || 5), 0);
        const avg = (totalScore / total).toFixed(1);
        const replied = reviews.filter((r) => r.admin_reply && r.admin_reply.trim()).length;
        const visible = reviews.filter((r) => r.is_visible).length;

        return {
            total,
            avgRating: avg,
            repliedCount: replied,
            visibleCount: visible,
        };
    }, [reviews]);

    // Bộ lọc & sắp xếp danh sách
    const filteredReviews = useMemo(() => {
        const filtered = reviews.filter((r) => {
            // Lọc theo trạng thái hiển thị
            if (statusFilter === 'visible' && !r.is_visible) return false;
            if (statusFilter === 'hidden' && r.is_visible) return false;

            // Lọc theo hạng phòng
            if (roomCategoryFilter !== 'all' && r.room_category_name !== roomCategoryFilter) return false;

            // Lọc theo số sao
            if (ratingFilter !== 'all') {
                const roundedScore = Math.round(Number(r.overall_rating) || 0);
                if (ratingFilter === '5' && roundedScore !== 5) return false;
                if (ratingFilter === '4' && roundedScore !== 4) return false;
                if (ratingFilter === '3' && roundedScore !== 3) return false;
                if (ratingFilter === 'under3' && roundedScore >= 3) return false;
            }

            // Tìm kiếm theo từ khóa (Khách, Email, Hạng phòng, Nội dung, Mã booking)
            if (searchTerm.trim()) {
                const q = searchTerm.trim().toLowerCase();
                const matchName = r.guest_name?.toLowerCase().includes(q);
                const matchEmail = r.guest_email?.toLowerCase().includes(q);
                const matchComment = r.comment?.toLowerCase().includes(q);
                const matchRoom = r.room_category_name?.toLowerCase().includes(q);
                const matchCode = r.booking_code?.toLowerCase().includes(q);
                const matchReply = r.admin_reply?.toLowerCase().includes(q);
                return matchName || matchEmail || matchComment || matchRoom || matchCode || matchReply;
            }

            return true;
        });

        const getTime = (item) => new Date(item.created_at || 0).getTime();
        const getRating = (item) => Number(item.overall_rating) || 0;
        const isReplied = (item) => Boolean(item.admin_reply && item.admin_reply.trim());

        return filtered.sort((a, b) => {
            if (sortBy === 'unreplied_first') {
                const repA = isReplied(a) ? 1 : 0;
                const repB = isReplied(b) ? 1 : 0;
                if (repA !== repB) return repA - repB;
                return getTime(b) - getTime(a);
            }
            if (sortBy === 'rating_asc') {
                const diff = getRating(a) - getRating(b);
                return diff !== 0 ? diff : getTime(b) - getTime(a);
            }
            if (sortBy === 'rating_desc') {
                const diff = getRating(b) - getRating(a);
                return diff !== 0 ? diff : getTime(b) - getTime(a);
            }
            return getTime(b) - getTime(a);
        });
    }, [reviews, statusFilter, ratingFilter, roomCategoryFilter, searchTerm, sortBy]);

    // Phân trang danh sách đánh giá sau khi đã lọc & tìm kiếm
    const totalPages = Math.ceil(filteredReviews.length / pageSize) || 1;
    const paginatedReviews = useMemo(() => {
        const start = (currentPage - 1) * pageSize;
        return filteredReviews.slice(start, start + pageSize);
    }, [filteredReviews, currentPage, pageSize]);

    // Bắt đầu viết phản hồi
    const handleStartReply = (review) => {
        setReplyingReviewId(review.id);
        setReplyDraft(review.admin_reply || '');
    };

    // Hủy viết phản hồi
    const handleCancelReply = () => {
        setReplyingReviewId(null);
        setReplyDraft('');
    };

    // Gọi AI soạn sẵn phản hồi cho 1 đánh giá (đúng ngôn ngữ khách viết)
    const handleAiDraftReply = async (review, toneOverride = null) => {
        const chosenTone = toneOverride || (Number(review.overall_rating || 5) <= 3 ? 'apologetic' : aiReplyTone);
        setReplyingReviewId(review.id);
        setAiReplyTone(chosenTone);
        setIsGeneratingAiReply(true);
        try {
            const res = await reviewService.aiSuggestReply(review.id, chosenTone);
            if (res?.success && res.suggested_reply) {
                setReplyDraft(res.suggested_reply);
                const langTag = res.detected_lang && res.detected_lang !== 'vi' ? ` (${res.detected_lang.toUpperCase()})` : '';
                showAlert('success', `AI đã soạn xong gợi ý phản hồi${langTag} — bạn có thể chỉnh sửa trước khi lưu.`);
            } else {
                showAlert('error', res?.message || 'Không thể tạo gợi ý phản hồi bằng AI.');
            }
        } finally {
            setIsGeneratingAiReply(false);
        }
    };

    // Gọi AI tổng hợp điểm khen / điểm cần cải thiện toàn hệ thống
    const handleLoadAiSummary = async (forceRefresh = false) => {
        setShowAiSummaryPanel(true);
        setIsLoadingAiSummary(true);
        setAiSummaryError('');
        try {
            const res = await reviewService.getAiSummary(forceRefresh ? { refresh: 1 } : {});
            if (res?.success) {
                setAiSummary(res);
            } else {
                const msg = res?.message || 'Không thể tải phân tích AI cho đánh giá.';
                setAiSummaryError(msg);
                showAlert('error', msg);
            }
        } catch (err) {
            const msg = err?.message || 'Lỗi kết nối khi gọi phân tích AI.';
            setAiSummaryError(msg);
            showAlert('error', msg);
        } finally {
            setIsLoadingAiSummary(false);
        }
    };

    // Bật/tắt khung AI tổng hợp đánh giá từ nút trên Header
    const handleToggleAiSummary = () => {
        if (showAiSummaryPanel) {
            setShowAiSummaryPanel(false);
            return;
        }
        if (aiSummary) {
            setShowAiSummaryPanel(true);
        } else {
            handleLoadAiSummary(false);
        }
    };

    // Nhãn mức độ hài lòng thuần nghĩa theo điểm trung bình
    const avgRatingMeta = useMemo(() => {
        if (stats.total === 0) {
            return { label: 'Chưa có đánh giá', className: 'text-slate-400 font-medium' };
        }
        const score = Number(stats.avgRating) || 0;
        if (score >= 4.5) {
            return { label: 'Đánh giá xuất sắc', className: 'text-emerald-600 font-semibold' };
        }
        if (score >= 4.0) {
            return { label: 'Đánh giá tốt', className: 'text-blue-600 font-semibold' };
        }
        return { label: 'Cần cải thiện', className: 'text-amber-600 font-semibold' };
    }, [stats.total, stats.avgRating]);

    // Lưu phản hồi (PATCH /api/reviews/{id}/reply/)
    const handleSaveReply = async (reviewId) => {
        if (!replyDraft.trim()) {
            showAlert('error', 'Vui lòng nhập nội dung phản hồi.');
            return;
        }

        try {
            setIsSubmittingReply(true);
            const res = await reviewService.replyReview(reviewId, replyDraft.trim());

            if (res.success || res.admin_reply) {
                showAlert('success', 'Đã lưu phản hồi khách hàng thành công.');
                setReviews((prev) =>
                    prev.map((r) =>
                        r.id === reviewId ? { ...r, admin_reply: replyDraft.trim() } : r
                    )
                );
                handleCancelReply();
            } else {
                showAlert('error', res.message || 'Không thể lưu phản hồi.');
            }
        } catch (err) {
            showAlert('error', err.message || 'Lỗi khi lưu phản hồi.');
        } finally {
            setIsSubmittingReply(false);
        }
    };

    // Chuyển đổi Ẩn/Hiện (PATCH /api/reviews/{id}/toggle-visibility/)
    const handleToggleVisibility = async (review) => {
        try {
            const nextVisibility = !review.is_visible;
            const res = await reviewService.toggleVisibility(review.id, nextVisibility);

            if (res.success || typeof res.is_visible === 'boolean') {
                const stateText = nextVisibility ? 'Hiển thị' : 'Đã ẩn';
                showAlert('success', `Đã chuyển đánh giá #${review.id} sang trạng thái "${stateText}".`);
                setReviews((prev) =>
                    prev.map((r) =>
                        r.id === review.id ? { ...r, is_visible: nextVisibility } : r
                    )
                );
            } else {
                showAlert('error', res.message || 'Không thể thay đổi trạng thái.');
            }
        } catch (err) {
            showAlert('error', err.message || 'Lỗi khi thay đổi trạng thái.');
        }
    };

    // Xóa đánh giá (DELETE /api/reviews/{id}/)
    const handleConfirmDelete = async () => {
        if (!deleteConfirmReview) return;

        try {
            setIsDeleting(true);
            const res = await reviewService.deleteReview(deleteConfirmReview.id);
            setDeleteConfirmReview(null);

            if (res.success || !res.message?.includes('error')) {
                showAlert('success', `Đã xóa đánh giá của "${deleteConfirmReview.guest_name}" thành công.`);
                setReviews((prev) => prev.filter((r) => r.id !== deleteConfirmReview.id));
            } else {
                showAlert('error', res.message || 'Không thể xóa đánh giá.');
            }
        } catch (err) {
            setDeleteConfirmReview(null);
            showAlert('error', err.message || 'Lỗi khi xóa đánh giá.');
        } finally {
            setIsDeleting(false);
        }
    };

    // Render hộp Phản hồi từ Khách sạn đồng bộ với Trang Chi Tiết Phòng
    const renderHotelReplyBox = (review) => {
        const replyText = (review.admin_reply || '').trim();
        if (!replyText) return null;
        const isLongReply = replyText.length > 160;
        const isExpanded = Boolean(expandedReplies[review.id]);
        const repliedDateStr = review.replied_at
            ? new Date(review.replied_at).toLocaleDateString('vi-VN', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
              })
            : '';

        return (
            <div className="mt-2 px-3 py-2.5 bg-slate-50 border border-slate-200/80 border-l-[3px] border-l-[#C59D5F] rounded-r-lg rounded-l-sm space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                        {hotelLogoUrl && !hotelLogoError ? (
                            <img
                                src={hotelLogoUrl}
                                alt={settings?.hotel_name || 'Khách Sạn TA Đà Nẵng'}
                                onError={() => setHotelLogoError(true)}
                                className="w-5 h-5 rounded-full object-contain border border-slate-200 bg-white p-0.5 shrink-0"
                            />
                        ) : (
                            <div className="w-5 h-5 rounded-full bg-slate-900 text-[#C59D5F] border border-[#C59D5F]/40 flex items-center justify-center text-[9px] font-serif font-bold shrink-0">
                                TA
                            </div>
                        )}
                        <span className="text-xs font-semibold text-slate-800 truncate">
                            Phản hồi từ Khách sạn
                        </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                        {repliedDateStr && (
                            <span className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                                {repliedDateStr}
                            </span>
                        )}
                        <button
                            type="button"
                            onClick={() => handleStartReply(review)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
                            title="Chỉnh sửa câu trả lời"
                        >
                            <Pencil className="w-3 h-3 shrink-0" />
                            <span>Sửa</span>
                        </button>
                    </div>
                </div>

                <div>
                    <p
                        className={`text-xs text-slate-600 leading-relaxed whitespace-pre-line ${
                            isLongReply && !isExpanded ? 'line-clamp-3' : ''
                        }`}
                    >
                        {replyText}
                    </p>
                    {isLongReply && (
                        <button
                            type="button"
                            onClick={() => toggleReplyExpand(review.id)}
                            className="text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline mt-1 cursor-pointer inline-block"
                        >
                            {isExpanded ? 'Thu gọn' : 'Xem thêm'}
                        </button>
                    )}
                </div>
            </div>
        );
    };

    // Render Ngôi sao vàng dựa trên điểm overall_rating
    const renderStarIcons = (rating) => {
        const rounded = Math.round(Number(rating) || 0);
        return (
            <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                        key={star}
                        className={`w-3.5 h-3.5 ${
                            star <= rounded
                                ? 'text-amber-400 fill-amber-400'
                                : 'text-slate-200 fill-slate-100'
                        }`}
                    />
                ))}
                <span className="font-bold text-xs text-slate-800 ml-1.5 font-mono">
                    {Number(rating).toFixed(1)}
                </span>
            </div>
        );
    };

    return (
        <div className="space-y-4">
            {/* ALERT NOTIFICATION - Luôn hiển thị trên cùng (z-[99999]) */}
            {alertMessage && (
                <div
                    className={`fixed top-5 right-5 z-[99999] max-w-md p-3.5 rounded-xl text-xs font-semibold flex items-center justify-between shadow-2xl border animate-in fade-in duration-300 ${
                        alertMessage.type === 'success'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
                    }`}
                >
                    <div className="flex items-center gap-2">
                        {alertMessage.type === 'success' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                        )}
                        <span>{alertMessage.text}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setAlertMessage(null)}
                        className="text-xs text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded-lg hover:bg-black/5 ml-3"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            {/* HEADER */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white px-4 py-3.5 sm:px-5 sm:py-4 rounded-2xl border border-slate-200/80 shadow-xs">
                <div className="min-w-0">
                    <h2 className="text-lg sm:text-xl font-sans font-bold text-slate-900 tracking-tight">
                        Quản lý Đánh giá & Phản hồi Khách hàng
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Theo dõi mức độ hài lòng, quản lý hiển thị và phản hồi trực tiếp với du khách.
                    </p>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                    <AdminRefreshButton
                        onClick={fetchReviews}
                        isLoading={isLoading}
                        title="Làm mới danh sách đánh giá"
                    />

                    <button
                        type="button"
                        onClick={handleToggleAiSummary}
                        disabled={isLoadingAiSummary || reviews.length === 0}
                        aria-pressed={showAiSummaryPanel}
                        className={`h-9 inline-flex items-center justify-center gap-1.5 px-3.5 font-bold text-xs rounded-xl shadow-2xs transition cursor-pointer active:scale-95 disabled:opacity-50 whitespace-nowrap border ${
                            showAiSummaryPanel
                                ? 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600'
                                : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200/90'
                        }`}
                        title={
                            showAiSummaryPanel
                                ? 'Đóng ngăn phân tích cảm xúc AI'
                                : 'AI tổng hợp điểm khen & góp ý cần khắc phục từ tất cả đánh giá'
                        }
                    >
                        {isLoadingAiSummary ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                            <Sparkles
                                className={`w-3.5 h-3.5 ${
                                    showAiSummaryPanel ? 'text-white' : 'text-indigo-600'
                                }`}
                            />
                        )}
                        <span>
                            {isLoadingAiSummary
                                ? 'AI đang phân tích...'
                                : showAiSummaryPanel
                                    ? 'Ẩn phân tích AI'
                                    : 'AI Tổng hợp Đánh giá'}
                        </span>
                    </button>
                </div>
            </div>

            {/* 4 THẺ CHỈ SỐ KPI COMPACT (CỐ ĐỊNH NGAY DƯỚI HEADER) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs flex items-center justify-between">
                    <div>
                        <span className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wider block">Tổng đánh giá</span>
                        <div className="text-xl font-black text-slate-900 tabular-nums mt-0.5">{stats.total}</div>
                        <span className="text-[11px] text-slate-400">Từ đơn hoàn tất</span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shrink-0">
                        <MessageSquare className="w-4 h-4" />
                    </div>
                </div>

                <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs flex items-center justify-between">
                    <div>
                        <span className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wider block">Điểm trung bình</span>
                        <div className="text-xl font-black text-amber-500 flex items-baseline gap-1 tabular-nums mt-0.5">
                            <span>{stats.avgRating}</span>
                            <span className="text-xs text-slate-400 font-normal">/ 5.0</span>
                        </div>
                        <span className={`text-[11px] ${avgRatingMeta.className}`}>
                            {avgRatingMeta.label}
                        </span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 border border-amber-100 flex items-center justify-center shrink-0">
                        <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
                    </div>
                </div>

                <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs flex items-center justify-between">
                    <div>
                        <span className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wider block">Đã phản hồi</span>
                        <div className="text-xl font-black text-purple-600 tabular-nums mt-0.5">
                            {stats.repliedCount} <span className="text-xs text-slate-400 font-normal">/ {stats.total}</span>
                        </div>
                        <span className="text-[11px] text-slate-400">
                            Tỷ lệ {stats.total > 0 ? Math.round((stats.repliedCount / stats.total) * 100) : 0}%
                        </span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 border border-purple-100 flex items-center justify-center shrink-0">
                        <Reply className="w-4 h-4" />
                    </div>
                </div>

                <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs flex items-center justify-between">
                    <div>
                        <span className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wider block">Đang hiển thị</span>
                        <div className="text-xl font-black text-emerald-600 tabular-nums mt-0.5">
                            {stats.visibleCount} <span className="text-xs text-slate-400 font-normal">/ {stats.total}</span>
                        </div>
                        <span className="text-[11px] text-slate-400">Công khai trên web</span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center shrink-0">
                        <Eye className="w-4 h-4" />
                    </div>
                </div>
            </div>

            {/* DRAWER AI TỔNG HỢP ĐÁNH GIÁ TRƯỢT TỪ CẠNH PHẢI (ĐỒNG BỘ VỚI AI CỐ VẤN BÁO CÁO) */}
            {showAiSummaryPanel && (
                <div
                    className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex justify-end print:hidden animate-in fade-in duration-150"
                    onClick={() => setShowAiSummaryPanel(false)}
                >
                    <div
                        className="w-full max-w-[760px] sm:w-[92vw] h-full bg-white shadow-2xl border-l border-slate-200 flex flex-col animate-in slide-in-from-right duration-200"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Drawer Header cố định */}
                        <div className="px-5 py-4 border-b border-slate-200 bg-gradient-to-r from-indigo-50/70 via-white to-violet-50/50 flex items-start justify-between gap-3 shrink-0">
                            <div className="flex items-start gap-3 min-w-0">
                                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shrink-0 shadow-sm mt-0.5">
                                    <Sparkles className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <h2 className="text-sm sm:text-base font-bold text-slate-900">
                                            AI Phân tích Cảm xúc &amp; Trải nghiệm Khách hàng
                                        </h2>
                                        {aiSummary?.engine && (
                                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white text-violet-700 border border-violet-200">
                                                {aiSummary.engine === 'gemini' ? 'Gemini AI' : 'Phân tích nhanh'}
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        {aiSummary?.headline || 'Tổng hợp tự động điểm khen nổi bật và góp ý cần cải thiện từ toàn bộ đánh giá khách hàng'}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => handleLoadAiSummary(true)}
                                    disabled={isLoadingAiSummary}
                                    className="h-8 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                                    title="Chạy lại phân tích AI mới nhất"
                                >
                                    <RotateCw className={`w-3.5 h-3.5 ${isLoadingAiSummary ? 'animate-spin' : ''}`} />
                                    <span>Phân tích lại</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setShowAiSummaryPanel(false)}
                                    className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer transition"
                                    title="Đóng"
                                    aria-label="Đóng AI Tổng hợp Đánh giá"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>

                        {/* Drawer Body cuộn độc lập */}
                        <div className="flex-1 overflow-y-auto p-5 space-y-4">
                            {isLoadingAiSummary ? (
                                <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs font-semibold text-indigo-700 text-center">
                                    <Loader2 className="w-6 h-6 animate-spin" />
                                    <span>AI đang đọc và tổng hợp điểm mạnh / điểm cần cải thiện từ toàn bộ đánh giá...</span>
                                </div>
                            ) : aiSummaryError ? (
                                <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-semibold flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <AlertTriangle className="w-4 h-4 shrink-0" />
                                        <span>{aiSummaryError}</span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleLoadAiSummary(true)}
                                        className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold hover:bg-rose-700 cursor-pointer shrink-0"
                                    >
                                        Thử lại
                                    </button>
                                </div>
                            ) : aiSummary ? (
                                <>
                                    {/* Dải chỉ số cảm xúc tổng quan */}
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        {aiSummary.sentiment_label && (
                                            <div className="px-3 py-1.5 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-800 border-emerald-200 tabular-nums">
                                                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                                                <span>{aiSummary.sentiment_label}</span>
                                                <span className="font-semibold opacity-80">• {aiSummary.average_rating}/5.0</span>
                                            </div>
                                        )}
                                        <div className="text-[11px] text-slate-500 font-medium tabular-nums">
                                            Tổng hợp từ <strong className="text-slate-700">{stats.total}</strong> đánh giá • Đã phản hồi{' '}
                                            <strong className="text-slate-700">
                                                {stats.total > 0 ? Math.round((stats.repliedCount / stats.total) * 100) : 0}%
                                            </strong>
                                        </div>
                                    </div>

                                    {/* Tóm tắt tổng quan từ AI */}
                                    <p className="text-xs sm:text-[13px] text-slate-800 leading-relaxed bg-indigo-50/40 p-3.5 rounded-xl border border-indigo-100">
                                        {aiSummary.summary}
                                    </p>

                                    {/* 2 cột: Điểm khách khen nổi bật & Điểm cần cải thiện */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div className="bg-emerald-50/40 rounded-xl border border-emerald-200/80 p-3.5 space-y-2">
                                            <div className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                                                <ThumbsUp className="w-4 h-4 text-emerald-600 shrink-0" />
                                                <span>Điểm khách khen nổi bật</span>
                                            </div>
                                            {aiSummary.highlights?.length > 0 ? (
                                                <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                                                    {aiSummary.highlights.map((item, idx) => (
                                                        <li key={idx} className="flex items-start gap-2">
                                                            <span className="text-emerald-600 font-black mt-0.5">•</span>
                                                            <span>{item}</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            ) : (
                                                <p className="text-xs text-slate-500 italic">Chưa đủ dữ liệu nhận xét.</p>
                                            )}
                                        </div>

                                        <div className="bg-amber-50/40 rounded-xl border border-amber-200/80 p-3.5 space-y-2">
                                            <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                                                <Wrench className="w-4 h-4 text-amber-600 shrink-0" />
                                                <span>Điểm cần cải thiện / Lưu ý</span>
                                            </div>
                                            {aiSummary.improvements?.length > 0 ? (
                                                <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                                                    {aiSummary.improvements.map((item, idx) => (
                                                        <li key={idx} className="flex items-start gap-2">
                                                            <span className="text-amber-600 font-black mt-0.5">•</span>
                                                            <span>{item}</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            ) : (
                                                <p className="text-xs text-emerald-700 font-medium leading-relaxed">
                                                    Chưa ghi nhận điểm phàn nàn nổi bật nào — tiếp tục duy trì phong độ!
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                </>
                            ) : null}
                        </div>
                    </div>
                </div>
            )}

            {/* BỘ LỌC & TÌM KIẾM (Ô TÌM KIẾM BÊN TRÁI — BỘ LỌC BÊN PHẢI) */}
            <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-2.5">
                <div className="relative flex-1 min-w-[230px] max-w-[320px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                        type="text"
                        placeholder="Tìm khách, email, nội dung..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full h-9 pl-8 pr-7 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white transition"
                    />
                    {searchTerm && (
                        <button
                            type="button"
                            onClick={() => setSearchTerm('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
                            title="Xóa từ khóa tìm kiếm"
                        >
                            <X className="w-3.5 h-3.5" />
                        </button>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div className="h-9 flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs overflow-x-auto max-w-full scrollbar-none">
                        {[
                            { key: 'all', label: 'Tất cả' },
                            { key: 'visible', label: 'Hiển thị' },
                            { key: 'hidden', label: 'Đã ẩn' },
                        ].map((tab) => (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() => setStatusFilter(tab.key)}
                                className={`h-full px-2.5 rounded-md font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                                    statusFilter === tab.key
                                        ? 'bg-white text-blue-600 shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    <select
                        value={ratingFilter}
                        onChange={(e) => setRatingFilter(e.target.value)}
                        className="h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20 cursor-pointer"
                    >
                        <option value="all">Tất cả số sao</option>
                        <option value="5">5 sao (Xuất sắc)</option>
                        <option value="4">4 sao (Rất tốt)</option>
                        <option value="3">3 sao (Hài lòng)</option>
                        <option value="under3">Dưới 3 sao</option>
                    </select>

                    {roomCategoriesList.length > 0 && (
                        <select
                            value={roomCategoryFilter}
                            onChange={(e) => setRoomCategoryFilter(e.target.value)}
                            className="h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20 max-w-[175px] cursor-pointer"
                        >
                            <option value="all">Tất cả hạng phòng</option>
                            {roomCategoriesList.map((catName) => (
                                <option key={catName} value={catName}>
                                    {catName}
                                </option>
                            ))}
                        </select>
                    )}

                    <div className="h-9 flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5">
                        <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <select
                            value={sortBy}
                            onChange={(e) => setSortBy(e.target.value)}
                            aria-label="Sắp xếp đánh giá"
                            className="bg-transparent text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer"
                        >
                            <option value="unreplied_first">Ưu tiên chưa phản hồi</option>
                            <option value="newest">Mới nhất trước</option>
                            <option value="rating_asc">Sao thấp → cao</option>
                            <option value="rating_desc">Sao cao → thấp</option>
                        </select>
                    </div>
                </div>
            </div>

            {/* BẢNG DỮ LIỆU COMPACT 6 CỘT (KHÔNG TRÀN NGANG) */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
                <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                <th className="py-2.5 px-3 w-[23%] min-w-[230px]">Khách hàng & Phòng</th>
                                <th className="py-2.5 px-3 w-[14%] whitespace-nowrap">Điểm số</th>
                                <th className="py-2.5 px-3 w-[39%] min-w-[360px]">Nội dung & Phản hồi</th>
                                <th className="py-2.5 px-3 w-[11%] whitespace-nowrap">Ngày gửi</th>
                                <th className="py-2.5 px-3 w-[8%] whitespace-nowrap">Trạng thái</th>
                                <th className="py-2.5 px-3 w-[5%] text-right whitespace-nowrap">Thao tác</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                            {isLoading && (
                                <tr>
                                    <td colSpan="6" className="py-10 text-center text-slate-400">
                                        <Loader2 className="w-6 h-6 text-blue-600 animate-spin mx-auto mb-2" />
                                        <div className="text-xs font-medium text-slate-600">Đang tải dữ liệu đánh giá...</div>
                                    </td>
                                </tr>
                            )}

                            {!isLoading && filteredReviews.length === 0 && (
                                <tr>
                                    <td colSpan="6" className="py-10 text-center text-slate-400">
                                        <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-center text-slate-400 mx-auto mb-2">
                                            <Inbox className="w-6 h-6" />
                                        </div>
                                        <div className="font-bold text-slate-700">Chưa có đánh giá nào phù hợp</div>
                                        <p className="text-xs text-slate-400 mt-1">
                                            {searchTerm || statusFilter !== 'all' || ratingFilter !== 'all'
                                                ? 'Hãy thử thay đổi điều kiện tìm kiếm hoặc bộ lọc.'
                                                : 'Khi khách trả phòng và gửi đánh giá, nội dung sẽ lập tức xuất hiện tại đây.'}
                                        </p>
                                    </td>
                                </tr>
                            )}

                            {!isLoading &&
                                paginatedReviews.map((review) => {
                                    const isReplying = replyingReviewId === review.id;

                                    return (
                                        <tr
                                            key={review.id}
                                            className="group hover:bg-slate-50/60 transition-colors duration-150 align-top"
                                        >
                                            {/* CỘT 1: KHÁCH HÀNG + LOẠI PHÒNG (CỐ ĐỊNH 3 DÒNG ĐỒNG ĐỀU) */}
                                            <td className="py-3 px-3 w-[23%] min-w-[230px] max-w-[260px]">
                                                <div className="flex items-start gap-2.5 min-w-0">
                                                    <UserAvatar
                                                        avatar={review.guest_avatar}
                                                        name={review.guest_name}
                                                        size="sm"
                                                    />
                                                    <div className="min-w-0 flex-1">
                                                        <strong
                                                            className="block font-semibold text-slate-900 text-[13px] leading-snug truncate"
                                                            title={review.guest_name}
                                                        >
                                                            {review.guest_name}
                                                        </strong>
                                                        <span
                                                            className="block text-xs text-slate-600 font-medium leading-snug truncate mt-0.5"
                                                            title={review.room_category_name || 'Hạng phòng tiêu chuẩn'}
                                                        >
                                                            {review.room_category_name || 'Hạng phòng tiêu chuẩn'}
                                                        </span>
                                                        <div className="flex items-center gap-1.5 min-w-0 mt-1 flex-nowrap">
                                                            {review.booking_code && (
                                                                <span className="shrink-0 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-mono font-semibold leading-none">
                                                                    #{review.booking_code}
                                                                </span>
                                                            )}
                                                            {review.guest_email ? (
                                                                <span
                                                                    className="min-w-0 flex-1 text-slate-400 text-[11px] font-mono truncate"
                                                                    title={review.guest_email}
                                                                >
                                                                    {review.guest_email}
                                                                </span>
                                                            ) : !review.booking_code ? (
                                                                <span className="text-slate-400 text-[11px] italic truncate">
                                                                    Chưa có email
                                                                </span>
                                                            ) : null}
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* CỘT 2: ĐIỂM SỐ COMPACT */}
                                            <td className="py-3 px-3 whitespace-nowrap">
                                                <div className="space-y-1">
                                                    <div>{renderStarIcons(review.overall_rating)}</div>
                                                    <div className="text-[10.5px] text-slate-500 bg-slate-50 px-2 py-1 rounded-lg border border-slate-100 leading-tight tabular-nums">
                                                        <div>Sạch <strong className="text-slate-700">{review.cleanliness_score}</strong> • DV <strong className="text-slate-700">{review.service_score}</strong></div>
                                                        <div>Vị trí <strong className="text-slate-700">{review.location_score}</strong> • GT <strong className="text-slate-700">{review.value_score}</strong></div>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* CỘT 3: NỘI DUNG & PHẢN HỒI */}
                                            <td className="py-3 px-3 w-[39%] min-w-[360px]">
                                                <div className="space-y-1.5">
                                                    <p className="text-[12.5px] text-slate-800 leading-relaxed font-normal">
                                                        {review.comment && review.comment.trim() ? (
                                                            `"${review.comment}"`
                                                        ) : (
                                                            <span className="text-slate-400 italic">Khách chỉ chấm điểm sao (không kèm bình luận)</span>
                                                        )}
                                                    </p>

                                                    {review.admin_reply && !isReplying && renderHotelReplyBox(review)}

                                                    {!review.admin_reply && !isReplying && (
                                                        <div className="flex items-center gap-3 flex-wrap">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleStartReply(review)}
                                                                className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-700 hover:underline transition cursor-pointer"
                                                            >
                                                                <Reply className="w-3 h-3" />
                                                                <span>Viết phản hồi</span>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleAiDraftReply(review)}
                                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold transition cursor-pointer"
                                                                title="AI tự soạn câu trả lời chuẩn lễ tân theo đúng ngôn ngữ khách viết"
                                                            >
                                                                <Sparkles className="w-3 h-3" />
                                                                <span>AI soạn nhanh</span>
                                                            </button>
                                                        </div>
                                                    )}

                                                    {isReplying && (
                                                        <div className="p-2.5 bg-blue-50/50 rounded-xl border border-blue-200 space-y-2 animate-in fade-in duration-200">
                                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                                                <label className="block text-[11px] font-bold text-blue-900">
                                                                    Nhập câu trả lời của Khách Sạn:
                                                                </label>
                                                                <div className="flex items-center gap-1">
                                                                    {[
                                                                        { id: 'professional', label: 'Chuyên nghiệp' },
                                                                        { id: 'warm', label: 'Ấm áp' },
                                                                        { id: 'apologetic', label: 'Xin lỗi' },
                                                                    ].map((t) => (
                                                                        <button
                                                                            key={t.id}
                                                                            type="button"
                                                                            disabled={isGeneratingAiReply}
                                                                            onClick={() => handleAiDraftReply(review, t.id)}
                                                                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer disabled:opacity-50 ${
                                                                                aiReplyTone === t.id
                                                                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                                                                    : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                                                                            }`}
                                                                            title={`AI soạn phản hồi giọng ${t.label.toLowerCase()}`}
                                                                        >
                                                                            <Sparkles className="w-2.5 h-2.5 inline mr-0.5" />
                                                                            {t.label}
                                                                        </button>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                            <textarea
                                                                rows={3}
                                                                value={replyDraft}
                                                                disabled={isGeneratingAiReply}
                                                                onChange={(e) => setReplyDraft(e.target.value)}
                                                                placeholder={
                                                                    isGeneratingAiReply
                                                                        ? 'AI đang soạn gợi ý phản hồi...'
                                                                        : 'Kính chào quý khách, khách sạn chân thành cảm ơn quý khách...'
                                                                }
                                                                className="w-full p-2 bg-white border border-blue-300 focus:border-blue-600 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-100 transition leading-relaxed disabled:opacity-60"
                                                            />
                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                <button
                                                                    type="button"
                                                                    disabled={isSubmittingReply || isGeneratingAiReply}
                                                                    onClick={() => handleSaveReply(review.id)}
                                                                    className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs rounded-lg shadow-xs transition flex items-center gap-1 cursor-pointer"
                                                                >
                                                                    {isSubmittingReply ? (
                                                                        <>
                                                                            <Loader2 className="w-3 h-3 animate-spin" />
                                                                            <span>Lưu...</span>
                                                                        </>
                                                                    ) : (
                                                                        <span>Lưu</span>
                                                                    )}
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    disabled={isGeneratingAiReply || isSubmittingReply}
                                                                    onClick={() => handleAiDraftReply(review, aiReplyTone)}
                                                                    className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 disabled:opacity-50 font-bold text-xs rounded-lg transition flex items-center gap-1 cursor-pointer"
                                                                >
                                                                    {isGeneratingAiReply ? (
                                                                        <Loader2 className="w-3 h-3 animate-spin" />
                                                                    ) : (
                                                                        <Sparkles className="w-3 h-3" />
                                                                    )}
                                                                    <span>{isGeneratingAiReply ? 'Đang soạn...' : 'AI soạn lại'}</span>
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    disabled={isSubmittingReply || isGeneratingAiReply}
                                                                    onClick={handleCancelReply}
                                                                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-xs rounded-lg transition cursor-pointer"
                                                                >
                                                                    Hủy
                                                                </button>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            </td>

                                            {/* CỘT 4: NGÀY GỬI */}
                                            <td className="py-3 px-3 whitespace-nowrap text-slate-500 font-mono text-[11px] tabular-nums">
                                                {formatDateTimeDisplay(review.created_at)}
                                            </td>

                                            {/* CỘT 5: TRẠNG THÁI */}
                                            <td className="py-3 px-3 whitespace-nowrap">
                                                {review.is_visible ? (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                                        <span>Hiển thị</span>
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                                                        <span>Đã ẩn</span>
                                                    </span>
                                                )}
                                            </td>

                                            {/* CỘT 6: THAO TÁC */}
                                            <td className="py-3 px-3 text-right whitespace-nowrap">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleToggleVisibility(review)}
                                                        className={`w-8 h-8 rounded-lg bg-white text-slate-400 border border-slate-200 transition inline-flex items-center justify-center cursor-pointer ${
                                                            review.is_visible
                                                                ? 'hover:text-amber-600 hover:bg-amber-50 hover:border-amber-200'
                                                                : 'hover:text-emerald-600 hover:bg-emerald-50 hover:border-emerald-200'
                                                        }`}
                                                        title={review.is_visible ? 'Ẩn đánh giá khỏi trang khách' : 'Hiển thị công khai'}
                                                    >
                                                        {review.is_visible ? (
                                                            <EyeOff className="w-3.5 h-3.5" />
                                                        ) : (
                                                            <Eye className="w-3.5 h-3.5" />
                                                        )}
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={() => setDeleteConfirmReview(review)}
                                                        className="w-8 h-8 rounded-lg bg-white text-slate-400 border border-slate-200 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition inline-flex items-center justify-center cursor-pointer"
                                                        title="Xóa đánh giá này"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                        </tbody>
                    </table>
                </div>

                {/* GIAO DIỆN MOBILE CARDS (Hiển thị mượt mà trên điện thoại, ẩn trên tablet/desktop) */}
                <div className="block md:hidden divide-y divide-slate-100">
                    {isLoading && (
                        <div className="py-12 text-center text-slate-400">
                            <Loader2 className="w-6 h-6 text-blue-600 animate-spin mx-auto mb-2" />
                            <div className="text-xs font-medium text-slate-600">Đang tải dữ liệu đánh giá...</div>
                        </div>
                    )}

                    {!isLoading && filteredReviews.length === 0 && (
                        <div className="py-12 px-4 text-center text-slate-400">
                            <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-center text-slate-400 mx-auto mb-2">
                                <Inbox className="w-6 h-6" />
                            </div>
                            <div className="font-bold text-slate-700 text-sm">Chưa có đánh giá nào phù hợp</div>
                            <p className="text-xs text-slate-400 mt-1">
                                {searchTerm || statusFilter !== 'all' || ratingFilter !== 'all'
                                    ? 'Hãy thử thay đổi điều kiện tìm kiếm hoặc bộ lọc.'
                                    : 'Khi khách trả phòng và gửi đánh giá, nội dung sẽ lập tức xuất hiện tại đây.'}
                            </p>
                        </div>
                    )}

                    {!isLoading &&
                        paginatedReviews.map((review) => {
                            const isReplying = replyingReviewId === review.id;

                            return (
                                <div key={review.id} className="p-4 space-y-3 hover:bg-slate-50/60 transition-colors">
                                    {/* Hàng trên: Khách hàng + Badge trạng thái */}
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-start gap-2.5 min-w-0">
                                            <UserAvatar
                                                avatar={review.guest_avatar}
                                                name={review.guest_name}
                                                size="sm"
                                            />
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <span className="font-bold text-slate-900 text-sm truncate">
                                                        {review.guest_name}
                                                    </span>
                                                    {review.booking_code && (
                                                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-mono font-medium">
                                                            #{review.booking_code}
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-slate-400 text-[11px] font-mono truncate">
                                                    {review.guest_email || 'Chưa cung cấp email'}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="shrink-0">
                                            {review.is_visible ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                                    <span>Hiển thị</span>
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                                                    <span>Đã ẩn</span>
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    {/* Hạng phòng & Ngày gửi */}
                                    <div className="flex items-center justify-between text-xs text-slate-500 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-100">
                                        <span className="font-semibold text-slate-800 truncate flex items-center gap-1.5">
                                            <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                            <span>{review.room_category_name || 'Hạng phòng tiêu chuẩn'}</span>
                                        </span>
                                        <span className="text-[11px] font-mono shrink-0 text-slate-400">
                                            {formatDateTimeDisplay(review.created_at)}
                                        </span>
                                    </div>

                                    {/* Điểm số & Đánh giá chi tiết */}
                                    <div className="space-y-1.5">
                                        <div className="flex items-center gap-2">
                                            <div>{renderStarIcons(review.overall_rating)}</div>
                                            <span className="text-xs font-bold text-slate-800">
                                                {review.overall_rating}/5
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-600 bg-slate-50/80 p-2 rounded-xl border border-slate-100">
                                            <div>Sạch sẽ: <strong className="text-slate-800">{review.cleanliness_score}/5</strong></div>
                                            <div>Dịch vụ: <strong className="text-slate-800">{review.service_score}/5</strong></div>
                                            <div>Vị trí: <strong className="text-slate-800">{review.location_score}/5</strong></div>
                                            <div>Giá trị: <strong className="text-slate-800">{review.value_score}/5</strong></div>
                                        </div>
                                    </div>

                                    {/* Lời nhận xét của khách */}
                                    <div className="text-xs text-slate-800 leading-relaxed bg-white p-3 rounded-xl border border-slate-200 italic">
                                        {review.comment && review.comment.trim() ? (
                                            `"${review.comment}"`
                                        ) : (
                                            <span className="text-slate-400">Khách chỉ chấm điểm sao (không kèm bình luận)</span>
                                        )}
                                    </div>

                                    {/* Phản hồi từ khách sạn */}
                                    {review.admin_reply && !isReplying && renderHotelReplyBox(review)}

                                    {!review.admin_reply && !isReplying && (
                                        <div className="flex items-center gap-2.5 flex-wrap">
                                            <button
                                                type="button"
                                                onClick={() => handleStartReply(review)}
                                                className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 hover:underline transition cursor-pointer"
                                            >
                                                <Reply className="w-3.5 h-3.5" />
                                                <span>Viết phản hồi cho khách</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleAiDraftReply(review)}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold transition cursor-pointer"
                                            >
                                                <Sparkles className="w-3 h-3" />
                                                <span>AI soạn nhanh</span>
                                            </button>
                                        </div>
                                    )}

                                    {isReplying && (
                                        <div className="p-3 bg-blue-50/50 rounded-2xl border border-blue-200 space-y-2.5 animate-in fade-in duration-200">
                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                                <label className="block text-[11px] font-bold text-blue-900">
                                                    Nhập câu trả lời của Khách Sạn:
                                                </label>
                                                <button
                                                    type="button"
                                                    disabled={isGeneratingAiReply}
                                                    onClick={() => handleAiDraftReply(review, aiReplyTone)}
                                                    className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                                >
                                                    {isGeneratingAiReply ? (
                                                        <Loader2 className="w-3 h-3 animate-spin" />
                                                    ) : (
                                                        <Sparkles className="w-3 h-3" />
                                                    )}
                                                    <span>{isGeneratingAiReply ? 'AI đang soạn...' : 'AI soạn phản hồi'}</span>
                                                </button>
                                            </div>
                                            <textarea
                                                rows={3}
                                                value={replyDraft}
                                                disabled={isGeneratingAiReply}
                                                onChange={(e) => setReplyDraft(e.target.value)}
                                                placeholder="Kính chào quý khách, khách sạn chân thành cảm ơn quý khách..."
                                                className="w-full p-2.5 bg-white border border-blue-300 focus:border-blue-600 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-100 transition leading-relaxed disabled:opacity-60"
                                            />
                                            <div className="flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    disabled={isSubmittingReply}
                                                    onClick={() => handleSaveReply(review.id)}
                                                    className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
                                                >
                                                    {isSubmittingReply ? (
                                                        <>
                                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                            <span>Đang lưu...</span>
                                                        </>
                                                    ) : (
                                                        <span>Lưu phản hồi</span>
                                                    )}
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={isSubmittingReply}
                                                    onClick={handleCancelReply}
                                                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-xs rounded-xl transition cursor-pointer"
                                                >
                                                    Hủy
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    {/* Action buttons (Ẩn/Hiện & Xóa) */}
                                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                                        <button
                                            type="button"
                                            onClick={() => handleToggleVisibility(review)}
                                            className={`flex-1 py-2 px-3 rounded-xl bg-white text-slate-600 border border-slate-200 text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs ${
                                                review.is_visible
                                                    ? 'hover:text-amber-700 hover:bg-amber-50 hover:border-amber-200'
                                                    : 'hover:text-emerald-700 hover:bg-emerald-50 hover:border-emerald-200'
                                            }`}
                                        >
                                            {review.is_visible ? (
                                                <>
                                                    <EyeOff className="w-3.5 h-3.5" />
                                                    <span>Ẩn khỏi web</span>
                                                </>
                                            ) : (
                                                <>
                                                    <Eye className="w-3.5 h-3.5" />
                                                    <span>Hiện công khai</span>
                                                </>
                                            )}
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => setDeleteConfirmReview(review)}
                                            className="py-2 px-3.5 rounded-xl bg-white text-slate-500 border border-slate-200 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-2xs"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                            <span>Xóa</span>
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                </div>

                {/* Phân trang (Table Footer) */}
                <Pagination
                    currentPage={currentPage}
                    totalPages={totalPages}
                    totalCount={filteredReviews.length}
                    pageSize={pageSize}
                    onPageChange={(page) => setCurrentPage(page)}
                />
            </div>

            {/* CONFIRM DIALOG XÓA ĐÁNH GIÁ (Cột 7) */}
            {deleteConfirmReview && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
                    onClick={(e) => { if (e.target === e.currentTarget) setDeleteConfirmReview(null); }}
                >
                    <div className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4">
                        <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center shadow-inner">
                            <Trash2 className="w-6 h-6" />
                        </div>

                        <div>
                            <h3 className="text-base font-bold text-slate-900">
                                Xác nhận xóa đánh giá?
                            </h3>
                            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                                Bạn có chắc chắn muốn xóa vĩnh viễn đánh giá của du khách{' '}
                                <strong className="text-slate-900">{deleteConfirmReview.guest_name}</strong>{' '}
                                cho hạng phòng{' '}
                                <strong className="text-slate-900">{deleteConfirmReview.room_category_name}</strong>?
                            </p>
                        </div>

                        <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 text-xs text-slate-600 italic">
                            {deleteConfirmReview.comment && deleteConfirmReview.comment.trim()
                                ? `"${deleteConfirmReview.comment}"`
                                : 'Đánh giá sao nhanh (không kèm bình luận)'}
                        </div>

                        <div className="flex items-center gap-3 pt-2">
                            <button
                                type="button"
                                disabled={isDeleting}
                                onClick={handleConfirmDelete}
                                className="w-1/2 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md shadow-rose-600/20 transition flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                                {isDeleting ? (
                                    <>
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        <span>Đang xóa...</span>
                                    </>
                                ) : (
                                    <span>Xác nhận Xóa</span>
                                )}
                            </button>

                            <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setDeleteConfirmReview(null)}
                                className="w-1/2 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition text-center cursor-pointer"
                            >
                                Hủy bỏ
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
