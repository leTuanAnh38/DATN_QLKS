export const REVIEW_WINDOW_DAYS = 30;

const parseLocalDateOnly = (value) => {
    if (!value) return null;
    const str = String(value).trim();
    const dateOnlyMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnlyMatch) {
        return new Date(
            Number(dateOnlyMatch[1]),
            Number(dateOnlyMatch[2]) - 1,
            Number(dateOnlyMatch[3])
        );
    }
    const parsed = new Date(str);
    if (Number.isNaN(parsed.getTime())) return null;
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
};

export const formatDateVN = (value) => {
    const d = parseLocalDateOnly(value);
    if (!d) return '';
    return d.toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });
};

/**
 * Xác định trạng thái mở/hết hạn đánh giá (giới hạn 30 ngày sau check-out).
 * Ưu tiên dữ liệu từ backend (can_review, review_expired, review_deadline, review_days_remaining)
 * và có fallback phía client nếu cần.
 */
export function getBookingReviewMeta(booking) {
    if (!booking || booking.status !== 'completed' || booking.review) {
        return {
            canReview: false,
            isExpired: false,
            deadlineStr: '',
            daysRemaining: null,
        };
    }

    if (typeof booking.can_review === 'boolean' || typeof booking.review_expired === 'boolean') {
        const isExpired = Boolean(booking.review_expired);
        const canReview = typeof booking.can_review === 'boolean' ? booking.can_review : !isExpired;
        return {
            canReview,
            isExpired,
            deadlineStr: formatDateVN(booking.review_deadline),
            daysRemaining:
                typeof booking.review_days_remaining === 'number'
                    ? booking.review_days_remaining
                    : null,
        };
    }

    const checkoutDate = parseLocalDateOnly(booking.actual_check_out || booking.check_out_date);
    if (!checkoutDate) {
        return {
            canReview: true,
            isExpired: false,
            deadlineStr: '',
            daysRemaining: null,
        };
    }

    const deadline = new Date(checkoutDate.getTime());
    deadline.setDate(deadline.getDate() + REVIEW_WINDOW_DAYS);

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((deadline.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    const isExpired = diffDays < 0;

    return {
        canReview: !isExpired,
        isExpired,
        deadlineStr: formatDateVN(deadline),
        daysRemaining: isExpired ? 0 : diffDays,
    };
}

/**
 * Tạo nhãn thông tin kỳ nghỉ hiển thị trên thẻ đánh giá
 * (VD: "Kỳ nghỉ tháng 11/2026 • 2 đêm") để phân biệt rõ nhiều lần lưu trú của cùng một khách.
 */
export function formatReviewStayLabel(review) {
    if (!review) return '';
    const checkIn = parseLocalDateOnly(review.stay_check_in);
    const nights = Number(review.stay_nights);
    const parts = [];

    if (checkIn) {
        const month = String(checkIn.getMonth() + 1).padStart(2, '0');
        const year = checkIn.getFullYear();
        parts.push(`Kỳ nghỉ tháng ${month}/${year}`);
    }
    if (Number.isFinite(nights) && nights > 0) {
        parts.push(`${nights} đêm`);
    }

    return parts.join(' • ');
}

