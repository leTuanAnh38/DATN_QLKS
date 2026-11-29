"""Tiện ích chuẩn hóa & lưu trữ thông tin chuyến xe đưa đón (không cần sửa schema DB)."""
import json
import re

_TRANSPORT_PATTERN = re.compile(r'\[TRANSPORT_JSON\](.*?)\[/TRANSPORT_JSON\]', re.DOTALL)

TRIP_TYPE_LABELS = {
    'pickup': 'Đón Sân bay / Ga → Khách sạn',
    'dropoff': 'Tiễn Khách sạn → Sân bay / Ga',
    'round_trip': 'Khứ hồi (Đón & Tiễn)',
}


def is_transport_service_item(service_item):
    """Kiểm tra một ServiceItem có thuộc nhóm dịch vụ vận chuyển / xe đưa đón hay không."""
    if not service_item:
        return False
    try:
        from ..notifications.signals import get_service_category_type
        s_name = getattr(service_item, 'name', '') or ''
        c_name = service_item.category.name if getattr(service_item, 'category', None) else ''
        return get_service_category_type(s_name, c_name) == 'transport'
    except Exception:
        text = (getattr(service_item, 'name', '') or '').lower()
        return any(k in text for k in ['sân bay', 'xe', 'đưa đón', 'transfer', 'airport', 'shuttle', 'đón tiễn'])


def strip_transport_tag(raw_note):
    """Loại bỏ thẻ JSON chuyến xe khỏi ghi chú hiển thị cho người dùng."""
    if not raw_note:
        return ''
    return _TRANSPORT_PATTERN.sub('', str(raw_note)).strip()


def parse_transport_info(raw_note):
    """Đọc thông tin chuyến xe đưa đón (lịch trình + tài xế/biển số) từ ServiceRequest.note."""
    if not raw_note:
        return None
    match = _TRANSPORT_PATTERN.search(str(raw_note))
    if not match:
        return None
    try:
        data = json.loads(match.group(1).strip())
        if not isinstance(data, dict):
            return None
        trip_type = str(data.get('trip_type') or '').strip().lower()
        if trip_type not in TRIP_TYPE_LABELS:
            trip_type = ''
        flight_code = str(data.get('flight_code') or '').strip().upper()
        pickup_location = str(data.get('pickup_location') or '').strip()
        passengers_raw = data.get('passengers')
        try:
            passengers = int(passengers_raw) if passengers_raw not in (None, '') else None
            if passengers is not None and passengers <= 0:
                passengers = None
        except (ValueError, TypeError):
            passengers = None
        luggage = str(data.get('luggage') or '').strip()
        driver_name = str(data.get('driver_name') or '').strip()
        driver_phone = str(data.get('driver_phone') or '').strip()
        vehicle_plate = str(data.get('vehicle_plate') or '').strip().upper()
        vehicle_type = str(data.get('vehicle_type') or '').strip()

        has_any = any([
            trip_type, flight_code, pickup_location, passengers, luggage,
            driver_name, driver_phone, vehicle_plate, vehicle_type
        ])
        if not has_any:
            return None

        return {
            'trip_type': trip_type,
            'trip_type_display': TRIP_TYPE_LABELS.get(trip_type, ''),
            'flight_code': flight_code,
            'pickup_location': pickup_location,
            'passengers': passengers,
            'luggage': luggage,
            'driver_name': driver_name,
            'driver_phone': driver_phone,
            'vehicle_plate': vehicle_plate,
            'vehicle_type': vehicle_type,
        }
    except Exception:
        return None


def extract_transport_payload(data):
    """Trích xuất dữ liệu chuyến xe từ request.data (hỗ trợ cả object transport_info lẫn key phẳng)."""
    if not isinstance(data, dict):
        return {}
    nested = data.get('transport_info')
    source = nested if isinstance(nested, dict) else {}

    def _pick(key):
        if key in source:
            return source.get(key)
        if key in data:
            return data.get(key)
        return None

    out = {}
    for key in [
        'trip_type', 'flight_code', 'pickup_location', 'passengers', 'luggage',
        'driver_name', 'driver_phone', 'vehicle_plate', 'vehicle_type'
    ]:
        val = _pick(key)
        if val is not None:
            out[key] = val
    return out


def embed_transport_info(raw_note, new_fields, merge_existing=True):
    """
    Ghi hoặc gộp thông tin chuyến xe vào ServiceRequest.note mà vẫn giữ nguyên ghi chú thường.
    """
    existing = parse_transport_info(raw_note) if merge_existing else None
    merged = {}
    if existing:
        for k in [
            'trip_type', 'flight_code', 'pickup_location', 'passengers', 'luggage',
            'driver_name', 'driver_phone', 'vehicle_plate', 'vehicle_type'
        ]:
            if existing.get(k) not in (None, ''):
                merged[k] = existing[k]

    if isinstance(new_fields, dict):
        for k, v in new_fields.items():
            if k not in [
                'trip_type', 'flight_code', 'pickup_location', 'passengers', 'luggage',
                'driver_name', 'driver_phone', 'vehicle_plate', 'vehicle_type'
            ]:
                continue
            if v is None:
                continue
            if isinstance(v, str):
                cleaned_v = v.strip()
                if k in ('flight_code', 'vehicle_plate'):
                    cleaned_v = cleaned_v.upper()
                elif k == 'trip_type':
                    cleaned_v = cleaned_v.lower()
                if cleaned_v:
                    merged[k] = cleaned_v
                else:
                    merged.pop(k, None)
            else:
                merged[k] = v

    cleaned_note = strip_transport_tag(raw_note)
    if not merged:
        return cleaned_note

    tag = f"[TRANSPORT_JSON]{json.dumps(merged, ensure_ascii=False)}[/TRANSPORT_JSON]"
    return f"{cleaned_note}\n{tag}".strip() if cleaned_note else tag


def format_transport_summary(info):
    """Tạo chuỗi tóm tắt ngắn gọn lịch trình chuyến xe cho thông báo."""
    if not info:
        return ''
    parts = []
    if info.get('trip_type_display'):
        parts.append(info['trip_type_display'])
    if info.get('flight_code'):
        parts.append(f"Chuyến {info['flight_code']}")
    if info.get('pickup_location'):
        parts.append(f"Điểm đón: {info['pickup_location']}")
    if info.get('passengers'):
        parts.append(f"{info['passengers']} khách")
    return ' • '.join(parts)


def format_driver_summary(info):
    """Tạo chuỗi tóm tắt thông tin tài xế & xe đón để báo về cho khách hàng."""
    if not info:
        return ''
    parts = []
    if info.get('driver_name'):
        phone = f" (SĐT: {info['driver_phone']})" if info.get('driver_phone') else ''
        parts.append(f"Tài xế: {info['driver_name']}{phone}")
    elif info.get('driver_phone'):
        parts.append(f"SĐT tài xế: {info['driver_phone']}")
    if info.get('vehicle_plate'):
        vtype = f" - {info['vehicle_type']}" if info.get('vehicle_type') else ''
        parts.append(f"Biển số: {info['vehicle_plate']}{vtype}")
    elif info.get('vehicle_type'):
        parts.append(f"Xe: {info['vehicle_type']}")
    return ' | '.join(parts)


def cancel_booking_service_requests(booking_ids, reason_label='Đơn đặt phòng đã bị hủy'):
    """
    Hủy đồng bộ toàn bộ ServiceRequest đang hoạt động (pending / in_progress / delivering)
    khi Booking hoặc GroupBooking chuyển sang cancelled / no_show, đồng thời gửi cảnh báo
    khẩn tới tài xế/nhân viên đã nhận việc (và đội điều vận với chuyến xe đang chạy/đang chuẩn bị).
    """
    if not booking_ids:
        return 0
    if isinstance(booking_ids, int):
        id_list = [booking_ids]
    else:
        id_list = [bid for bid in booking_ids if bid]
    if not id_list:
        return 0

    from django.utils import timezone
    from .models import ServiceRequest
    from ..notifications.models import Notification
    from ..notifications.signals import get_staff_and_admin_users

    active_reqs = list(
        ServiceRequest.objects.select_related(
            'booking', 'booking__room', 'booking__guest',
            'service', 'service__category', 'assigned_staff',
        ).filter(
            booking_id__in=id_list,
            status__in=['pending', 'in_progress', 'delivering'],
        )
    )
    if not active_reqs:
        return 0

    now = timezone.now()
    reason_clean = str(reason_label or 'Đơn đặt phòng đã bị hủy').strip()
    notifs_to_create = []
    transport_dispatch_users = None

    for req in active_reqs:
        prev_status = req.status
        is_transport = is_transport_service_item(req.service)
        t_info = parse_transport_info(req.note) if is_transport else None

        # Bảo toàn thẻ [TRANSPORT_JSON] khi gắn lý do hủy vào note
        plain_note = strip_transport_tag(req.note)
        plain_note = re.sub(r'\[ĐÃ HỦY:.*?\]\s*', '', plain_note).strip()
        cancel_prefix = f"[ĐÃ HỦY: {reason_clean}]"
        updated_plain = f"{cancel_prefix} {plain_note}".strip() if plain_note else cancel_prefix
        if t_info:
            req.note = embed_transport_info(updated_plain, t_info, merge_existing=False)
        else:
            req.note = updated_plain
        req.status = 'cancelled'
        req.updated_at = now

        # Gửi cảnh báo khẩn cho tài xế / nhân viên đã nhận việc hoặc đội xe khi chuyến đang chuẩn bị/đang đón
        svc_name = req.service.name if req.service else 'Dịch vụ'
        bk_code = req.booking.booking_code if req.booking else ''
        room_str = f"Phòng {req.booking.room.room_number}" if (req.booking and req.booking.room) else f"Đơn #{bk_code}"
        trip_extra = ''
        if is_transport:
            t_sum = format_transport_summary(t_info)
            if t_sum:
                trip_extra = f" ({t_sum})"

        notified_ids = set()
        if req.assigned_staff_id and req.assigned_staff and req.assigned_staff.is_active:
            notified_ids.add(req.assigned_staff_id)
            title = (
                f"[KHẨN] Hủy chuyến xe do khách hủy phòng (#{bk_code})"
                if is_transport
                else f"Hủy yêu cầu dịch vụ do hủy phòng (#{bk_code})"
            )
            action_note = (
                "Vui lòng dừng di chuyển / không đón khách chuyến này."
                if is_transport and prev_status in ('in_progress', 'delivering')
                else "Yêu cầu đã được hệ thống tự động hủy."
            )
            notifs_to_create.append(
                Notification(
                    recipient=req.assigned_staff,
                    title=title,
                    message=(
                        f"{reason_clean} ({room_str}). Yêu cầu #{req.id} \"{svc_name}\"{trip_extra} đã bị hủy. "
                        f"{action_note}"
                    ),
                    notification_type='service',
                    action_url='/admin/services',
                    priority='high',
                )
            )

        if is_transport and prev_status in ('in_progress', 'delivering'):
            if transport_dispatch_users is None:
                try:
                    transport_dispatch_users = list(get_staff_and_admin_users(category_type='transport'))
                except Exception:
                    transport_dispatch_users = []
            for staff in transport_dispatch_users:
                if staff.id in notified_ids:
                    continue
                notified_ids.add(staff.id)
                prev_label = 'Đang đón/chở khách' if prev_status == 'delivering' else 'Đang chuẩn bị xe'
                notifs_to_create.append(
                    Notification(
                        recipient=staff,
                        title=f"[KHẨN] Hủy chuyến xe đang điều phối (#{bk_code})",
                        message=(
                            f"{reason_clean} ({room_str}). Chuyến xe #{req.id} \"{svc_name}\"{trip_extra} "
                            f"đang ở trạng thái \"{prev_label}\" đã bị hủy tự động. "
                            f"Vui lòng thông báo ngay cho đội xe dừng phục vụ!"
                        ),
                        notification_type='service',
                        action_url='/admin/services',
                        priority='high',
                    )
                )

    ServiceRequest.objects.bulk_update(active_reqs, ['status', 'note', 'updated_at'])

    if notifs_to_create:
        try:
            Notification.objects.bulk_create(notifs_to_create)
        except Exception:
            pass

    return len(active_reqs)


