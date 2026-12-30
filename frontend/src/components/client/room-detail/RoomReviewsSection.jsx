import React, { useState, useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import {
    Star,
    CheckCircle2,
    AlertCircle,
    X,
    ChevronLeft,
    ChevronRight,
    ChevronDown,
    ArrowUpDown,
    Sparkles,
    ThumbsUp
} from 'lucide-react';
import UserAvatar from '../../common/UserAvatar';
import { reviewService } from '../../../services/reviewService';
import { resolveMediaUrl } from '../../../utils/mediaUrl';
import { useScrollAfterPageChange } from '../../../utils/scrollUtils';
import { getBookingReviewMeta, REVIEW_WINDOW_DAYS } from '../../../utils/reviewUtils';

const REVIEWS_PER_PAGE = 4;

export default function RoomReviewsSection({
    room,
    settings = {},
    reviews = [],
    isLoadingReviews = false,
    reviewStats = {
        total: 0,
        average: '5.0',
        cleanliness: '5.0',
        service: '5.0',
        location: '5.0',
        value: '5.0'
    },
    bookingToReview = null,
    setBookingToReview = () => {},
    eligibleBooking = null,
    setEligibleBooking = () => {},
    reviewToast = null,
    setReviewToast = () => {},
    onReviewSubmitted = () => {}
}) {
    // State cục bộ cho Form viết đánh giá
    const [cleanlinessScore, setCleanlinessScore] = useState(5);
    const [serviceScore, setServiceScore] = useState(5);
    const [locationScore, setLocationScore] = useState(5);
    const [valueScore, setValueScore] = useState(5);
    const [reviewComment, setReviewComment] = useState('');
    const [isSubmittingReview, setIsSubmittingReview] = useState(false);

    // State phân trang, bộ lọc số sao & sắp xếp
    const location = useLocation();
    const highlightReviewId = useMemo(() => {
        const params = new URLSearchParams(location.search || '');
        const val = params.get('highlight_review');
        return val ? String(val).trim() : '';
    }, [location.search]);

    const [currentPage, setCurrentPage] = useState(1);
    const [reviewFilter, setReviewFilter] = useState('all'); // 'all' | 'with_comment'
    const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'rating_desc' | 'rating_asc'

    // Số lượng đánh giá có kèm bình luận chữ (tránh hiển thị AI Tóm tắt khi chưa có bình luận thực tế)
    const commentedReviewsCount = useMemo(
        () => (Array.isArray(reviews) ? reviews.filter((r) => Boolean(r?.comment && r.comment.trim())).length : 0),
        [reviews]
    );
    const canShowAiSummary = reviews.length >= 2 && commentedReviewsCount >= 1;

    // State AI tóm tắt đánh giá khách đã ở cho hạng phòng này
    const [aiRoomSummary, setAiRoomSummary] = useState(null);
    const [isLoadingAiRoomSummary, setIsLoadingAiRoomSummary] = useState(false);
    const [isAiSummaryExpanded, setIsAiSummaryExpanded] = useState(false);
    const [hotelLogoError, setHotelLogoError] = useState(false);
    const hotelLogoUrl = settings?.logo_url ? resolveMediaUrl(settings.logo_url) : '';

    useEffect(() => {
        let cancelled = false;
        const catId = room?.id;
        if (!catId || !canShowAiSummary) {
            setAiRoomSummary(null);
            setIsLoadingAiRoomSummary(false);
            return () => { cancelled = true; };
        }
        setIsLoadingAiRoomSummary(true);
        setIsAiSummaryExpanded(false);
        reviewService.getAiSummary({ room_category: catId }).then((res) => {
            if (!cancelled && res?.success && res.total_reviews > 0) {
                setAiRoomSummary(res);
            }
        }).finally(() => {
            if (!cancelled) setIsLoadingAiRoomSummary(false);
        });
        return () => { cancelled = true; };
    }, [room?.id, canShowAiSummary]);

    // Lọc & sắp xếp danh sách đánh giá
    const filteredReviews = useMemo(() => {
        if (!reviews || !Array.isArray(reviews)) return [];
        const list = reviewFilter === 'with_comment'
            ? reviews.filter((rev) => Boolean(rev?.comment && rev.comment.trim()))
            : [...reviews];

        const getTime = (rev) => new Date(rev.created_at || 0).getTime();
        const getRating = (rev) => parseFloat(rev.overall_rating) || 0;

        return list.sort((a, b) => {
            if (sortBy === 'rating_desc') {
                const diff = getRating(b) - getRating(a);
                return diff !== 0 ? diff : getTime(b) - getTime(a);
            }
            if (sortBy === 'rating_asc') {
                const diff = getRating(a) - getRating(b);
                return diff !== 0 ? diff : getTime(b) - getTime(a);
            }
            return getTime(b) - getTime(a);
        });
    }, [reviews, reviewFilter, sortBy]);

    // Reset về trang 1 khi danh sách, bộ lọc hoặc cách sắp xếp thay đổi (trừ khi đang nhảy tới đánh giá highlight)
    useEffect(() => {
        if (!highlightReviewId) {
            setCurrentPage(1);
        }
    }, [reviewFilter, sortBy, reviews.length, highlightReviewId]);

    // Tự động chuyển đúng trang và cuộn thẳng tới đánh giá / phản hồi từ thông báo (?highlight_review=ID)
    useEffect(() => {
        if (!highlightReviewId || isLoadingReviews || !reviews || reviews.length === 0) return;

        if (reviewFilter !== 'all') {
            setReviewFilter('all');
            return;
        }

        const idx = filteredReviews.findIndex((r) => String(r.id) === highlightReviewId);
        if (idx === -1) return;

        const targetPage = Math.floor(idx / REVIEWS_PER_PAGE) + 1;
        if (currentPage !== targetPage) {
            setCurrentPage(targetPage);
            return;
        }

        const timer = setTimeout(() => {
            const cardEl = document.getElementById(`review-card-${highlightReviewId}`);
            const targetEl = cardEl || document.getElementById('danh-gia');
            if (targetEl) {
                targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        }, 300);

        return () => clearTimeout(timer);
    }, [highlightReviewId, isLoadingReviews, reviews, filteredReviews, currentPage, reviewFilter]);

    const totalPages = Math.ceil(filteredReviews.length / REVIEWS_PER_PAGE) || 1;

    // Danh sách đánh giá được cắt cho trang hiện tại
    const paginatedReviews = useMemo(() => {
        const start = (currentPage - 1) * REVIEWS_PER_PAGE;
        return filteredReviews.slice(start, start + REVIEWS_PER_PAGE);
    }, [filteredReviews, currentPage]);

    const requestPageScroll = useScrollAfterPageChange(currentPage, 'danh-gia', {
        offset: 88,
        fallbackTop: 0,
    });

    const handlePageChange = (newPage) => {
        if (newPage < 1 || newPage > totalPages || newPage === currentPage) return;
        requestPageScroll();
        setCurrentPage(newPage);
    };

    const getPageNumbers = () => {
        if (totalPages <= 5) {
            return Array.from({ length: totalPages }, (_, i) => i + 1);
        }
        if (currentPage <= 3) {
            return [1, 2, 3, 4, '...', totalPages];
        }
        if (currentPage >= totalPages - 2) {
            return [1, '...', totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
        }
        return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
    };

    const showReviewToast = (type, text) => {
        setReviewToast({ type, text });
        setTimeout(() => {
            setReviewToast(null);
        }, 5000);
    };

    const handleSubmitReview = async (e) => {
        if (e) e.preventDefault();
        if (!bookingToReview?.id) {
            showReviewToast('error', 'Không tìm thấy thông tin đơn đặt phòng để đánh giá.');
            return;
        }
        const avgScore = Number(((cleanlinessScore + serviceScore + locationScore + valueScore) / 4).toFixed(1));
        if (avgScore <= 3.0 && !reviewComment.trim()) {
            showReviewToast(
                'error',
                'Với đánh giá từ 3.0 sao trở xuống, vui lòng nhập nội dung góp ý để khách sạn kịp thời khắc phục.'
            );
            return;
        }

        try {
            setIsSubmittingReview(true);
            const payload = {
                booking_id: bookingToReview.id,
                cleanliness_score: cleanlinessScore,
                service_score: serviceScore,
                location_score: locationScore,
                value_score: valueScore,
                comment: reviewComment.trim()
            };

            const res = await reviewService.createReview(payload);
            if (res && res.success) {
                showReviewToast('success', 'Cảm ơn quý khách đã gửi đánh giá trải nghiệm nghỉ dưỡng!');
                setReviewComment('');
                setBookingToReview(null);
                setEligibleBooking(null);
                if (onReviewSubmitted) {
                    await onReviewSubmitted();
                }
            } else {
                showReviewToast('error', res?.message || 'Không thể gửi đánh giá. Vui lòng thử lại sau.');
            }
        } catch (err) {
            console.error('Lỗi khi gửi đánh giá:', err);
            showReviewToast(
                'error',
                err?.response?.data?.message || err?.message || 'Đã xảy ra lỗi khi gửi đánh giá.'
            );
        } finally {
            setIsSubmittingReview(false);
        }
    };

    return (
        <div
            id="danh-gia"
            className="bg-white p-4 sm:p-8 rounded-3xl border border-slate-200 shadow-xs space-y-6 sm:space-y-8 scroll-mt-24"
            style={{ overflowAnchor: 'none' }}
        >
            {/* 1. TIÊU ĐỀ & ĐIỂM TỔNG QUAN */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 sm:pb-6 border-b border-slate-100">
                <div>
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span className="text-xs uppercase font-bold tracking-wider sm:tracking-widest text-amber-600">
                            Trải nghiệm khách hàng
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/70 text-emerald-700 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0">
                            ✓ Đã xác thực
                        </span>
                    </div>
                    <h3 className="font-serif text-2xl font-bold text-slate-900 mt-1">
                        Đánh giá & Trải nghiệm thực tế
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                        Được đóng góp bởi những du khách đã hoàn tất kỳ nghỉ tại {room?.name}
                    </p>
                </div>

                <div className="flex items-center justify-between sm:justify-start gap-4 bg-gradient-to-r from-amber-500/10 via-amber-50/50 to-white border border-amber-200/80 p-3.5 sm:px-5 sm:py-3 rounded-2xl shadow-xs w-full sm:w-auto">
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="text-xs text-amber-950 font-black uppercase tracking-wider">
                                {parseFloat(reviewStats.average) >= 4.8
                                    ? 'Tuyệt hảo'
                                    : parseFloat(reviewStats.average) >= 4.0
                                    ? 'Rất tốt'
                                    : 'Hài lòng'}
                            </span>
                            <div className="flex items-center gap-0.5">
                                {[1, 2, 3, 4, 5].map((s) => (
                                    <Star key={s} className="w-3 h-3 fill-amber-400 text-amber-400" />
                                ))}
                            </div>
                        </div>
                        <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                            {reviewStats.total > 0 ? `${reviewStats.total} lượt đánh giá thực tế` : 'Đang cập nhật đánh giá'}
                        </div>
                    </div>
                    <div className="border-l border-amber-300/70 pl-4 flex items-baseline gap-1 shrink-0">
                        <span className="font-black text-3xl text-slate-900">
                            {reviewStats.average}
                        </span>
                        <span className="text-xs font-semibold text-slate-400">/5.0</span>
                    </div>
                </div>
            </div>

            {/* 2. THỐNG KÊ 4 TIÊU CHÍ ĐÁNH GIÁ (SẠCH SẼ, DỊCH VỤ, VỊ TRÍ, GIÁ TRỊ) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 bg-slate-50/80 p-3 sm:p-4 rounded-2xl border border-slate-100">
                <div className="space-y-1.5 p-2.5 sm:p-3 bg-white rounded-xl border border-slate-200/70 shadow-2xs">
                    <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">Sạch sẽ</span>
                        <span className="font-bold text-slate-900">{reviewStats.cleanliness}</span>
                    </div>
                    <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div
                            className="bg-amber-500 h-full rounded-full transition-all duration-500"
                            style={{
                                width: `${(parseFloat(reviewStats.cleanliness) / 5) * 100}%`
                            }}
                        />
                    </div>
                </div>

                <div className="space-y-1.5 p-2.5 sm:p-3 bg-white rounded-xl border border-slate-200/70 shadow-2xs">
                    <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">Dịch vụ</span>
                        <span className="font-bold text-slate-900">{reviewStats.service}</span>
                    </div>
                    <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div
                            className="bg-amber-500 h-full rounded-full transition-all duration-500"
                            style={{
                                width: `${(parseFloat(reviewStats.service) / 5) * 100}%`
                            }}
                        />
                    </div>
                </div>

                <div className="space-y-1.5 p-2.5 sm:p-3 bg-white rounded-xl border border-slate-200/70 shadow-2xs">
                    <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">Vị trí</span>
                        <span className="font-bold text-slate-900">{reviewStats.location}</span>
                    </div>
                    <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div
                            className="bg-amber-500 h-full rounded-full transition-all duration-500"
                            style={{
                                width: `${(parseFloat(reviewStats.location) / 5) * 100}%`
                            }}
                        />
                    </div>
                </div>

                <div className="space-y-1.5 p-2.5 sm:p-3 bg-white rounded-xl border border-slate-200/70 shadow-2xs">
                    <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">Giá trị</span>
                        <span className="font-bold text-slate-900">{reviewStats.value}</span>
                    </div>
                    <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div
                            className="bg-amber-500 h-full rounded-full transition-all duration-500"
                            style={{
                                width: `${(parseFloat(reviewStats.value) / 5) * 100}%`
                            }}
                        />
                    </div>
                </div>
            </div>

            {/* 2B. AI TÓM TẮT TRẢI NGHIỆM KHÁCH ĐÃ Ở (CHỈ HIỆN KHI CÓ >= 2 ĐÁNH GIÁ VÀ ÍT NHẤT 1 BÌNH LUẬN CHỮ) */}
            {(isLoadingAiRoomSummary || aiRoomSummary) && canShowAiSummary && (
                <div className="rounded-2xl border border-sky-200/80 bg-gradient-to-br from-sky-50/70 via-white to-amber-50/40 p-3.5 sm:p-5 space-y-3">
                    <div className="flex items-start sm:items-center justify-between gap-2.5">
                        <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-2xs mt-0.5 sm:mt-0">
                                <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            </span>
                            <div className="min-w-0 flex-1">
                                <div className="text-[13px] sm:text-sm font-bold text-slate-900 leading-snug">
                                    AI Tóm tắt đánh giá khách đã lưu trú
                                </div>
                                <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
                                    Tổng hợp tự động từ {aiRoomSummary?.total_reviews || reviews.length} đánh giá đã xác thực
                                </div>
                            </div>
                        </div>
                        {aiRoomSummary?.sentiment_label && (
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap shrink-0 self-start sm:self-center">
                                {aiRoomSummary.sentiment_label}
                            </span>
                        )}
                    </div>

                    {isLoadingAiRoomSummary && !aiRoomSummary ? (
                        <div className="h-12 rounded-xl bg-slate-100/80 animate-pulse" />
                    ) : aiRoomSummary ? (
                        <div className="space-y-2.5">
                            <div className="space-y-1.5">
                                <p
                                    className={`text-[13px] text-slate-700 leading-relaxed ${
                                        !isAiSummaryExpanded ? 'line-clamp-3 sm:line-clamp-none' : ''
                                    }`}
                                >
                                    {aiRoomSummary.summary}
                                </p>
                                {aiRoomSummary.summary && aiRoomSummary.summary.length > 150 && (
                                    <button
                                        type="button"
                                        onClick={() => setIsAiSummaryExpanded((prev) => !prev)}
                                        className="sm:hidden inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-800 cursor-pointer"
                                    >
                                        <span>{isAiSummaryExpanded ? 'Thu gọn' : 'Xem thêm'}</span>
                                        <ChevronDown
                                            className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                                isAiSummaryExpanded ? 'rotate-180' : ''
                                            }`}
                                        />
                                    </button>
                                )}
                            </div>
                            {aiRoomSummary.highlights?.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 sm:gap-2 pt-0.5">
                                    {aiRoomSummary.highlights.map((hl, idx) => (
                                        <span
                                            key={idx}
                                            className="inline-flex items-start sm:items-center gap-1.5 px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-full bg-white border border-emerald-200/80 text-emerald-800 text-[11.5px] sm:text-[11px] font-semibold shadow-2xs max-w-full leading-snug"
                                        >
                                            <ThumbsUp className="w-3 h-3 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
                                            <span className="break-words">{hl}</span>
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>
                    ) : null}
                </div>
            )}

            {/* 3. TOAST THÔNG BÁO GỬI ĐÁNH GIÁ */}
            {reviewToast && (
                <div
                    className={`p-4 rounded-2xl flex items-center justify-between gap-3 text-xs font-semibold animate-in fade-in duration-300 ${
                        reviewToast.type === 'success'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-300'
                            : 'bg-rose-50 text-rose-800 border border-rose-300'
                    }`}
                >
                    <div className="flex items-center gap-2">
                        {reviewToast.type === 'success' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        )}
                        <span>{reviewToast.text}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setReviewToast(null)}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            {/* 4. FORM VIẾT ĐÁNH GIÁ (KHI CÓ BOOKING CẦN ĐÁNH GIÁ) */}
            {bookingToReview && (
                <div className="p-4 sm:p-6 bg-white rounded-3xl border border-slate-200 shadow-sm space-y-5 sm:space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                        <div className="flex items-start sm:items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center text-lg shadow-xs shrink-0">
                                <Star className="w-5 h-5 fill-white text-white" />
                            </div>
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                    <span className="font-bold text-slate-900 text-sm sm:text-base leading-snug">
                                        Đánh giá kỳ nghỉ của quý khách
                                    </span>
                                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 font-mono text-[11px] font-bold whitespace-nowrap shrink-0">
                                        #{bookingToReview.booking_code}
                                    </span>
                                </div>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    {bookingToReview.room_name || room?.name}
                                    {bookingToReview.room_number
                                        ? ` • Phòng ${bookingToReview.room_number}`
                                        : ''}
                                </p>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={() => setBookingToReview(null)}
                            className="self-end sm:self-auto text-xs text-slate-400 hover:text-slate-600 px-3 py-1.5 rounded-lg hover:bg-slate-100 cursor-pointer transition flex items-center gap-1.5"
                        >
                            <X className="w-3.5 h-3.5" />
                            <span>Thu gọn</span>
                        </button>
                    </div>

                    {/* Điểm tổng quan dự kiến */}
                    <div className="flex items-center justify-between bg-slate-50 p-4 rounded-2xl border border-slate-200 shadow-2xs">
                        <div>
                            <span className="text-xs font-semibold text-slate-500 block">
                                Điểm đánh giá trung bình:
                            </span>
                            <span className="font-serif text-xl font-bold text-slate-900">
                                {(
                                    (cleanlinessScore +
                                        serviceScore +
                                        locationScore +
                                        valueScore) /
                                    4
                                ).toFixed(1)}{' '}
                                / 5.0
                            </span>
                        </div>
                        <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((s) => (
                                <svg
                                    key={s}
                                    className={`w-5 h-5 ${
                                        s <=
                                        Math.round(
                                            (cleanlinessScore +
                                                serviceScore +
                                                locationScore +
                                                valueScore) /
                                                4
                                        )
                                            ? 'text-amber-400 fill-amber-400'
                                            : 'text-slate-200 fill-slate-200'
                                    }`}
                                    viewBox="0 0 20 20"
                                >
                                    <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                                </svg>
                            ))}
                        </div>
                    </div>

                    {/* 4 Tiêu chí đánh giá sao */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* Tiêu chí 1: Sạch sẽ */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-white rounded-xl border border-slate-200">
                            <div>
                                <span className="text-xs font-semibold text-slate-700">Mức độ sạch sẽ</span>
                            </div>
                            <div className="flex items-center gap-1">
                                {[1, 2, 3, 4, 5].map((star) => (
                                    <button
                                        key={star}
                                        type="button"
                                        onClick={() => setCleanlinessScore(star)}
                                        className="p-1.5 sm:p-1 hover:scale-125 transition-transform cursor-pointer active:scale-95"
                                        title={`${star} sao`}
                                    >
                                        <svg
                                            className={`w-6 h-6 ${
                                                star <= cleanlinessScore
                                                    ? 'text-amber-400 fill-amber-400'
                                                    : 'text-slate-200 fill-slate-200'
                                            } transition-colors`}
                                            viewBox="0 0 20 20"
                                        >
                                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                                        </svg>
                                    </button>
                                ))}
                                <span className="text-xs font-bold text-slate-800 ml-1.5 w-6 text-right">
                                    {cleanlinessScore}.0
                                </span>
                            </div>
                        </div>

                        {/* Tiêu chí 2: Dịch vụ */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-white rounded-xl border border-slate-200">
                            <div>
                                <span className="text-xs font-semibold text-slate-700">Chất lượng phục vụ</span>
                            </div>
                            <div className="flex items-center gap-1">
                                {[1, 2, 3, 4, 5].map((star) => (
                                    <button
                                        key={star}
                                        type="button"
                                        onClick={() => setServiceScore(star)}
                                        className="p-1.5 sm:p-1 hover:scale-125 transition-transform cursor-pointer active:scale-95"
                                        title={`${star} sao`}
                                    >
                                        <svg
                                            className={`w-6 h-6 ${
                                                star <= serviceScore
                                                    ? 'text-amber-400 fill-amber-400'
                                                    : 'text-slate-200 fill-slate-200'
                                            } transition-colors`}
                                            viewBox="0 0 20 20"
                                        >
                                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                                        </svg>
                                    </button>
                                ))}
                                <span className="text-xs font-bold text-slate-800 ml-1.5 w-6 text-right">
                                    {serviceScore}.0
                                </span>
                            </div>
                        </div>

                        {/* Tiêu chí 3: Vị trí */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-white rounded-xl border border-slate-200">
                            <div>
                                <span className="text-xs font-semibold text-slate-700">Vị trí & Cảnh quan</span>
                            </div>
                            <div className="flex items-center gap-1">
                                {[1, 2, 3, 4, 5].map((star) => (
                                    <button
                                        key={star}
                                        type="button"
                                        onClick={() => setLocationScore(star)}
                                        className="p-1.5 sm:p-1 hover:scale-125 transition-transform cursor-pointer active:scale-95"
                                        title={`${star} sao`}
                                    >
                                        <svg
                                            className={`w-6 h-6 ${
                                                star <= locationScore
                                                    ? 'text-amber-400 fill-amber-400'
                                                    : 'text-slate-200 fill-slate-200'
                                            } transition-colors`}
                                            viewBox="0 0 20 20"
                                        >
                                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                                        </svg>
                                    </button>
                                ))}
                                <span className="text-xs font-bold text-slate-800 ml-1.5 w-6 text-right">
                                    {locationScore}.0
                                </span>
                            </div>
                        </div>

                        {/* Tiêu chí 4: Giá trị */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-white rounded-xl border border-slate-200">
                            <div>
                                <span className="text-xs font-semibold text-slate-700">
                                    Giá trị tương xứng chi phí
                                </span>
                            </div>
                            <div className="flex items-center gap-1">
                                {[1, 2, 3, 4, 5].map((star) => (
                                    <button
                                        key={star}
                                        type="button"
                                        onClick={() => setValueScore(star)}
                                        className="p-1.5 sm:p-1 hover:scale-125 transition-transform cursor-pointer active:scale-95"
                                        title={`${star} sao`}
                                    >
                                        <svg
                                            className={`w-6 h-6 ${
                                                star <= valueScore
                                                    ? 'text-amber-400 fill-amber-400'
                                                    : 'text-slate-200 fill-slate-200'
                                            } transition-colors`}
                                            viewBox="0 0 20 20"
                                        >
                                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                                        </svg>
                                    </button>
                                ))}
                                <span className="text-xs font-bold text-slate-800 ml-1.5 w-6 text-right">
                                    {valueScore}.0
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Nhận xét cảm nhận */}
                    {(() => {
                        const avgScore = Number(((cleanlinessScore + serviceScore + locationScore + valueScore) / 4).toFixed(1));
                        const requiresComment = avgScore <= 3.0;
                        return (
                            <div className="space-y-2">
                                <label className="block text-xs font-bold text-slate-700">
                                    {requiresComment ? (
                                        <>
                                            Góp ý chi tiết để khách sạn cải thiện <span className="text-rose-500">*</span>
                                        </>
                                    ) : (
                                        <>
                                            Chia sẻ chi tiết cảm nhận của quý khách{' '}
                                            <span className="font-medium text-slate-400">(Tùy chọn)</span>
                                        </>
                                    )}
                                </label>
                                <textarea
                                    rows={4}
                                    value={reviewComment}
                                    onChange={(e) => setReviewComment(e.target.value)}
                                    placeholder={
                                        requiresComment
                                            ? 'Vui lòng cho biết điểm chưa hài lòng (phòng nghỉ, vệ sinh, phục vụ...) để khách sạn kịp thời khắc phục...'
                                            : 'Bạn có thể bỏ trống để gửi điểm sao nhanh, hoặc chia sẻ thêm về phòng nghỉ, dịch vụ và sự chu đáo của nhân viên...'
                                    }
                                    className={`w-full p-4 rounded-2xl border focus:ring-2 text-base sm:text-sm text-slate-800 outline-none transition bg-white ${
                                        requiresComment && !reviewComment.trim()
                                            ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/20'
                                            : 'border-slate-200 focus:border-amber-500 focus:ring-amber-500/20'
                                    }`}
                                />
                                <p className={`text-[11px] ${requiresComment ? 'text-rose-600 font-medium' : 'text-slate-400'}`}>
                                    {requiresComment
                                        ? 'Đánh giá từ 3.0 sao trở xuống cần nhập góp ý ngắn gọn để Ban quản lý nắm rõ và hỗ trợ khắc phục.'
                                        : 'Đánh giá trên 3.0 sao có thể gửi ngay chỉ với điểm sao hoặc kèm lời nhận xét.'}
                                </p>
                            </div>
                        );
                    })()}

                    {/* Nút gửi */}
                    <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-2">
                        <button
                            type="button"
                            onClick={() => setBookingToReview(null)}
                            className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold text-xs transition cursor-pointer"
                        >
                            Hủy bỏ
                        </button>
                        <button
                            type="button"
                            onClick={handleSubmitReview}
                            disabled={isSubmittingReview}
                            className="w-full sm:w-auto justify-center min-h-[44px] sm:min-h-0 px-6 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 text-white font-bold text-xs transition shadow-md shadow-sky-900/20 cursor-pointer disabled:opacity-50 flex items-center gap-2"
                        >
                            {isSubmittingReview ? (
                                <>
                                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                                    <span>Đang gửi đánh giá...</span>
                                </>
                            ) : (
                                <>
                                    <Star className="w-4 h-4 fill-white" />
                                    <span>Gửi Đánh Giá Của Bạn</span>
                                </>
                            )}
                        </button>
                    </div>
                </div>
            )}

            {/* 5. GỢI Ý ĐÁNH GIÁ NẾU KHÁCH CÓ ĐƠN COMPLETED TRONG VÒNG 30 NGÀY CHƯA REVIEW */}
            {!bookingToReview && eligibleBooking && (() => {
                const reviewMeta = getBookingReviewMeta(eligibleBooking);
                if (!reviewMeta.canReview) return null;
                return (
                    <div className="p-4 sm:px-5 sm:py-4 bg-gradient-to-r from-amber-50/70 via-slate-50 to-orange-50/40 rounded-2xl border border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
                        <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-orange-500 to-amber-500 text-white flex items-center justify-center text-lg shrink-0 shadow-xs">
                                <Star className="w-5 h-5 text-white fill-white" />
                            </div>
                            <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                    <strong className="text-xs sm:text-sm text-slate-900 font-bold leading-snug">
                                        Quý khách vừa hoàn tất kỳ nghỉ tại phòng này!
                                    </strong>
                                    {eligibleBooking.booking_code && (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-100/80 text-amber-900 border border-amber-200/80 font-mono text-xs font-semibold whitespace-nowrap shrink-0">
                                            #{eligibleBooking.booking_code}
                                        </span>
                                    )}
                                </div>
                                <p className="text-[11.5px] text-slate-600 mt-1 leading-relaxed line-clamp-2">
                                    Chia sẻ cảm nhận kỳ nghỉ để giúp cộng đồng du khách và hỗ trợ khách sạn hoàn thiện hơn.
                                    {reviewMeta.deadlineStr && (
                                        <span className="text-amber-800 font-semibold">
                                            {' '}• Mở đến {reviewMeta.deadlineStr} ({REVIEW_WINDOW_DAYS} ngày sau trả phòng).
                                        </span>
                                    )}
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => setBookingToReview(eligibleBooking)}
                            className="w-full sm:w-auto px-5 py-3 sm:py-2.5 bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 text-white font-black text-xs rounded-xl shadow-md shadow-sky-900/15 hover:shadow-lg transition shrink-0 cursor-pointer flex items-center justify-center gap-2 active:scale-95 whitespace-nowrap"
                        >
                            <Star className="w-4 h-4 fill-white" />
                            <span>Viết Đánh Giá Ngay</span>
                        </button>
                    </div>
                );
            })()}

            {/* 6. DANH SÁCH ĐÁNH GIÁ THỰC TẾ TỪ CƠ SỞ DỮ LIỆU */}
            <div className="space-y-4">
                {/* THANH TIÊU ĐỀ, LỌC NHANH & SẮP XẾP ĐÁNH GIÁ (HIỆN KHI CÓ >= 1 ĐÁNH GIÁ) */}
                {reviews.length >= 1 && (
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <h4 className="text-xs sm:text-sm font-bold text-slate-800 whitespace-nowrap">
                                Nhận xét từ khách hàng ({reviews.length})
                            </h4>
                            <div className="flex items-center gap-1.5">
                                {[
                                    { id: 'all', label: 'Tất cả' },
                                    { id: 'with_comment', label: `Có bình luận (${commentedReviewsCount})` },
                                ].map((tab) => (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setReviewFilter(tab.id)}
                                        className={`px-3 py-1 rounded-full text-xs font-semibold transition whitespace-nowrap cursor-pointer border ${
                                            reviewFilter === tab.id
                                                ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                                        }`}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 min-h-[34px] shrink-0">
                            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <select
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value)}
                                aria-label="Sắp xếp đánh giá phòng"
                                className="bg-transparent text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer"
                            >
                                <option value="newest">Mới nhất</option>
                                <option value="rating_desc">Điểm cao nhất</option>
                                <option value="rating_asc">Điểm thấp nhất</option>
                            </select>
                        </div>
                    </div>
                )}

                {isLoadingReviews ? (
                    <div className="py-12 text-center space-y-3">
                        <div className="w-8 h-8 border-3 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
                        <p className="text-xs text-slate-500">Đang tải danh sách đánh giá thực tế...</p>
                    </div>
                ) : reviews.length === 0 ? (
                    <div className="py-12 px-4 bg-slate-50 rounded-2xl border border-slate-200/80 text-center space-y-3">
                        <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center text-xl mx-auto">
                            <Star className="w-6 h-6 fill-amber-500 text-amber-500" />
                        </div>
                        <h4 className="font-serif text-base font-bold text-slate-800">
                            Chưa có đánh giá nào cho hạng phòng này
                        </h4>
                        <p className="text-xs text-slate-500 max-w-md mx-auto">
                            Hãy là một trong những vị khách đầu tiên trải nghiệm không gian nghỉ dưỡng tuyệt hảo này và để lại cảm nhận của bạn!
                        </p>
                    </div>
                ) : filteredReviews.length === 0 ? (
                    <div className="py-10 px-4 bg-slate-50 rounded-2xl border border-slate-200/80 text-center space-y-2">
                        <p className="text-xs text-slate-500 font-medium">Chưa có đánh giá nào kèm bình luận chữ.</p>
                        <button
                            type="button"
                            onClick={() => setReviewFilter('all')}
                            className="text-xs font-bold text-sky-700 hover:underline cursor-pointer"
                        >
                            Xem tất cả {reviews.length} đánh giá
                        </button>
                    </div>
                ) : (
                    paginatedReviews.map((rev) => {
                        const guestFullName =
                            rev.guest_name ||
                            rev.guest_full_name ||
                            rev.guest?.username ||
                            'Du khách lưu trú';
                        const reviewDateStr = rev.created_at
                            ? new Date(rev.created_at).toLocaleDateString('vi-VN', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  year: 'numeric'
                              })
                            : '';
                        const isHighlighted = highlightReviewId && String(rev.id) === highlightReviewId;
                        return (
                            <div
                                key={rev.id}
                                id={`review-card-${rev.id}`}
                                className={`p-5 sm:p-6 rounded-2xl border transition space-y-3 scroll-mt-28 ${
                                    isHighlighted
                                        ? 'bg-amber-50/60 border-amber-400 ring-2 ring-amber-300/80 shadow-md'
                                        : 'bg-slate-50/80 hover:bg-slate-50 border-slate-200/80'
                                }`}
                            >
                                {isHighlighted && (
                                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold">
                                        <Sparkles className="w-3 h-3 text-amber-600" />
                                        <span>{rev.admin_reply ? 'Phản hồi mới từ Khách sạn cho đánh giá của bạn' : 'Đánh giá của bạn'}</span>
                                    </div>
                                )}
                                {/* Header đánh giá */}
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div className="flex items-center gap-3">
                                        <UserAvatar
                                            avatar={rev.guest_avatar}
                                            name={guestFullName}
                                            size="md"
                                            role="guest"
                                        />
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <strong className="text-xs sm:text-sm text-slate-900 block font-bold">
                                                    {guestFullName}
                                                </strong>
                                                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/60 text-[10px] font-bold shrink-0">
                                                    ✓ Đã lưu trú
                                                </span>
                                            </div>
                                            <span className="block text-[10.5px] sm:text-[11px] text-slate-400 truncate mt-0.5">
                                                {reviewDateStr
                                                    ? `Đánh giá ngày ${reviewDateStr}`
                                                    : 'Đánh giá đã xác thực'}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-0.5 self-start sm:self-auto">
                                        {[1, 2, 3, 4, 5].map((s) => (
                                            <svg
                                                key={s}
                                                className={`w-3.5 h-3.5 ${
                                                    s <=
                                                    Math.round(
                                                        parseFloat(rev.overall_rating) || 5
                                                    )
                                                        ? 'text-amber-400 fill-amber-400'
                                                        : 'text-slate-200 fill-slate-200'
                                                }`}
                                                viewBox="0 0 20 20"
                                            >
                                                <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                                            </svg>
                                        ))}
                                    </div>
                                </div>

                                {/* Điểm 4 tiêu chí mini tags */}
                                <div className="flex flex-nowrap items-center gap-1 sm:gap-2 overflow-x-auto no-scrollbar text-[9.5px] sm:text-[10px] text-slate-500 pt-1">
                                    <span className="px-1.5 sm:px-2 py-0.5 rounded-md bg-white border border-slate-200 whitespace-nowrap shrink-0">
                                        Sạch sẽ:{' '}
                                        <strong className="text-slate-800">
                                            {rev.cleanliness_score || 5}/5
                                        </strong>
                                    </span>
                                    <span className="px-1.5 sm:px-2 py-0.5 rounded-md bg-white border border-slate-200 whitespace-nowrap shrink-0">
                                        Dịch vụ:{' '}
                                        <strong className="text-slate-800">
                                            {rev.service_score || 5}/5
                                        </strong>
                                    </span>
                                    <span className="px-1.5 sm:px-2 py-0.5 rounded-md bg-white border border-slate-200 whitespace-nowrap shrink-0">
                                        Vị trí:{' '}
                                        <strong className="text-slate-800">
                                            {rev.location_score || 5}/5
                                        </strong>
                                    </span>
                                    <span className="px-1.5 sm:px-2 py-0.5 rounded-md bg-white border border-slate-200 whitespace-nowrap shrink-0">
                                        Giá trị:{' '}
                                        <strong className="text-slate-800">
                                            {rev.value_score || 5}/5
                                        </strong>
                                    </span>
                                </div>

                                {/* Nội dung đánh giá */}
                                {rev.comment && rev.comment.trim() ? (
                                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed font-normal pt-1">
                                        "{rev.comment}"
                                    </p>
                                ) : (
                                    <p className="text-xs text-slate-400 italic pt-1">
                                        Khách hàng đã chấm điểm sao (không kèm bình luận)
                                    </p>
                                )}

                                {/* Phản hồi từ Ban quản lý khách sạn nếu có */}
                                {rev.admin_reply && (() => {
                                    const repliedDateStr = rev.replied_at
                                        ? new Date(rev.replied_at).toLocaleDateString('vi-VN', {
                                              day: '2-digit',
                                              month: '2-digit',
                                              year: 'numeric'
                                          })
                                        : '';
                                    return (
                                        <div className="mt-3 ml-3 sm:ml-4 md:ml-10 mr-0 w-auto bg-slate-50/90 border border-slate-200/70 border-l-[3px] border-l-[#C59D5F] rounded-r-xl rounded-l-sm px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                                            <div className="flex items-start sm:items-center justify-between gap-2.5">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    {hotelLogoUrl && !hotelLogoError ? (
                                                        <img
                                                            src={hotelLogoUrl}
                                                            alt={settings?.hotel_name || 'Khách Sạn TA Đà Nẵng'}
                                                            onError={() => setHotelLogoError(true)}
                                                            className="w-7 h-7 rounded-full object-contain border border-slate-200 bg-white p-0.5 shrink-0"
                                                        />
                                                    ) : (
                                                        <div className="w-7 h-7 rounded-full bg-slate-900 text-[#C59D5F] border border-[#C59D5F]/40 flex items-center justify-center text-[11px] font-serif font-bold shrink-0">
                                                            TA
                                                        </div>
                                                    )}
                                                    <span className="text-xs sm:text-sm font-semibold text-slate-800 leading-snug">
                                                        Phản hồi từ Ban Quản Lý{' '}
                                                        {settings?.hotel_name || 'Khách Sạn TA Đà Nẵng'}
                                                    </span>
                                                </div>
                                                {repliedDateStr && (
                                                    <span className="text-xs text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                                                        {repliedDateStr}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="mt-2 not-italic text-xs sm:text-sm text-slate-600 leading-relaxed sm:pl-9 whitespace-pre-line">
                                                {rev.admin_reply}
                                            </p>
                                        </div>
                                    );
                                })()}
                            </div>
                        );
                    })
                )}

                {/* 7. PHÂN TRANG DANH SÁCH ĐÁNH GIÁ (PAGINATION) */}
                {totalPages > 1 && (
                    <div className="pt-5 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                        <span className="text-slate-500 text-[11px] order-2 sm:order-1 font-medium">
                            Hiển thị <strong>{(currentPage - 1) * REVIEWS_PER_PAGE + 1} - {Math.min(currentPage * REVIEWS_PER_PAGE, filteredReviews.length)}</strong> trên tổng số <strong>{filteredReviews.length}</strong> đánh giá
                        </span>

                        <div className="flex flex-wrap items-center justify-center gap-1 sm:gap-1.5 order-1 sm:order-2">
                            <button
                                type="button"
                                onClick={() => handlePageChange(currentPage - 1)}
                                disabled={currentPage === 1}
                                className="w-8 h-8 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 disabled:pointer-events-none transition cursor-pointer flex items-center justify-center shrink-0"
                                aria-label="Trang trước"
                                title="Trang trước"
                            >
                                <ChevronLeft className="w-4 h-4" />
                            </button>

                            {getPageNumbers().map((pageNum, idx) => (
                                pageNum === '...' ? (
                                    <span key={`dots-${idx}`} className="px-1 text-slate-400 select-none">
                                        ...
                                    </span>
                                ) : (
                                    <button
                                        key={pageNum}
                                        type="button"
                                        onClick={() => handlePageChange(pageNum)}
                                        className={`min-w-[32px] h-8 px-2 rounded-xl font-bold text-xs transition cursor-pointer flex items-center justify-center shrink-0 ${
                                            currentPage === pageNum
                                                ? 'bg-gradient-to-r from-sky-600 to-blue-700 text-white shadow-md shadow-sky-900/20'
                                                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                                        }`}
                                    >
                                        {pageNum}
                                    </button>
                                )
                            ))}

                            <button
                                type="button"
                                onClick={() => handlePageChange(currentPage + 1)}
                                disabled={currentPage === totalPages}
                                className="w-8 h-8 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 disabled:pointer-events-none transition cursor-pointer flex items-center justify-center shrink-0"
                                aria-label="Trang sau"
                                title="Trang sau"
                            >
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

