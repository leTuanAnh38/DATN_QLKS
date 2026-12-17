/**
 * Tiện ích kiểm tra & định dạng thời gian hẹn phục vụ / đón xe ở Frontend.
 */

export const formatLocalDateTimeInput = (date) => {
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const getLocalDateKey = (date) => {
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const getDefaultTransportPickupTime = (checkInDate) => {
    const now = Date.now();
    if (checkInDate) {
        const cleanDate = String(checkInDate).split('T')[0];
        const candidate = new Date(`${cleanDate}T13:00`);
        if (!Number.isNaN(candidate.getTime()) && candidate.getTime() >= now + 10 * 60 * 1000) {
            return `${cleanDate}T13:00`;
        }
    }
    return formatLocalDateTimeInput(new Date(now + 60 * 60 * 1000));
};

export const validateScheduledDateTime = (
    dateTimeStr,
    { checkOutDate = null, isTransport = false, graceMinutes = 2 } = {}
) => {
    if (!dateTimeStr || !String(dateTimeStr).trim()) {
        return isTransport
            ? 'Vui lòng chọn ngày và giờ đón xe dự kiến.'
            : 'Vui lòng chọn ngày và giờ hẹn giao món / dịch vụ.';
    }

    const parsed = new Date(dateTimeStr);
    if (Number.isNaN(parsed.getTime())) {
        return 'Thời gian hẹn không hợp lệ. Vui lòng chọn lại.';
    }

    const minAllowedMs = Date.now() - graceMinutes * 60 * 1000;
    if (parsed.getTime() < minAllowedMs) {
        return isTransport
            ? 'Giờ đón xe không thể nằm trong quá khứ. Vui lòng chọn thời điểm từ hiện tại trở đi.'
            : 'Thời gian hẹn phục vụ không thể nằm trong quá khứ. Vui lòng chọn thời điểm từ hiện tại trở đi.';
    }

    if (checkOutDate) {
        const coDateStr = String(checkOutDate).split('T')[0];
        const pickedDateStr = getLocalDateKey(parsed);
        if (coDateStr && pickedDateStr && pickedDateStr > coDateStr) {
            const [y, m, d] = coDateStr.split('-');
            const displayCo = y && m && d ? `${d}/${m}/${y}` : coDateStr;
            return `Thời gian hẹn vượt quá ngày trả phòng (${displayCo}). Vui lòng chọn trong kỳ lưu trú.`;
        }
    }

    return null;
};

