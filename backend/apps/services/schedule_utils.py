"""Tiện ích kiểm tra thời gian hẹn phục vụ / đón xe cho ServiceRequest."""
from datetime import timedelta
from django.utils import timezone
from django.utils.dateparse import parse_datetime


def parse_and_validate_request_time(
    raw_value,
    booking=None,
    check_out_date=None,
    booking_code=None,
    grace_minutes=2,
):
    """
    Parse chuỗi thời gian hẹn `request_time` và kiểm tra tính hợp lệ:
    - Định dạng ISO datetime hợp lệ.
    - Không được nằm trong quá khứ (cho phép sai số `grace_minutes` phút cho độ trễ thao tác / đồng hồ).
    - Không được vượt quá ngày trả phòng (`check_out_date`) của đơn đặt phòng.

    Trả về tuple `(parsed_aware_dt, error_message)`.
    Nếu `raw_value` rỗng -> `(None, None)`.
    """
    if raw_value is None:
        return None, None

    raw_str = str(raw_value).strip()
    if not raw_str:
        return None, None

    parsed_dt = parse_datetime(raw_str)
    if not parsed_dt:
        return None, 'Định dạng thời gian hẹn phục vụ / đón xe không hợp lệ.'

    if timezone.is_naive(parsed_dt):
        parsed_dt = timezone.make_aware(parsed_dt, timezone.get_current_timezone())

    now = timezone.now()
    if parsed_dt < now - timedelta(minutes=grace_minutes):
        return None, (
            'Thời gian hẹn phục vụ / đón xe không thể nằm trong quá khứ. '
            'Vui lòng chọn thời điểm từ hiện tại trở đi.'
        )

    effective_checkout = check_out_date or (getattr(booking, 'check_out_date', None) if booking is not None else None)
    if effective_checkout is not None:
        local_date = timezone.localtime(parsed_dt).date()
        if local_date > effective_checkout:
            code_label = booking_code or (getattr(booking, 'booking_code', '') if booking is not None else '')
            booking_ref = f' của đơn #{code_label}' if code_label else ''
            return None, (
                f"Thời gian hẹn ({local_date.strftime('%d/%m/%Y')}) vượt quá ngày trả phòng "
                f"({effective_checkout.strftime('%d/%m/%Y')}){booking_ref}. "
                'Vui lòng chọn thời gian trong kỳ lưu trú.'
            )

    return parsed_dt, None

