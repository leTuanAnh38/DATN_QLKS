"""AI Đối chiếu Đồ thất lạc (Lost & Found) với lịch sử khách trả phòng, Chatbot AI và Hộp thư Liên hệ."""
from datetime import timedelta
import json
import re
from django.db.models import Q
from django.utils import timezone

from utils.gemini_client import call_gemini_json, get_gemini_api_key
from ...bookings.models import Booking, ChatbotInteractionLog
from ...contacts.models import ContactMessage
from ..models import Room

LOST_KEYWORDS = (
    'quên', 'bỏ quên', 'thất lạc', 'mất', 'rơi', 'tìm đồ', 'để quên',
    'lost', 'forgot', 'left behind', 'missing', 'charger', 'passport', 'wallet',
    'sạc', 'ví', 'điện thoại', 'tai nghe', 'hộ chiếu', 'cccd', 'đồng hồ', 'kính', 'túi',
)


def _extract_room_number_from_text(text: str) -> str:
    if not text:
        return ''
    m = re.search(r'(?:phòng|phong|room|p\.?)\s*([0-9]{2,4}[a-zA-Z]?)', str(text), re.IGNORECASE)
    return m.group(1).strip() if m else ''


def _tokenize_vi(text: str) -> set[str]:
    cleaned = re.sub(r'[^\w\s]', ' ', (text or '').lower())
    return {w for w in cleaned.split() if len(w) >= 2}


def _collect_lost_found_candidates(item):
    """Thu thập 3 nguồn dữ liệu thực tế: Booking phòng/toàn KS, Chatbot hỏi tìm đồ và Liên hệ."""
    found_dt = item.found_date or timezone.now()
    found_local = timezone.localtime(found_dt)

    target_room = item.room
    if not target_room:
        parsed_num = _extract_room_number_from_text(item.location_found or '')
        if parsed_num:
            target_room = Room.objects.filter(room_number__iexact=parsed_num).first()

    # 1. Lịch sử đặt phòng (ưu tiên đúng phòng phát hiện, sau đó mở rộng sang toàn KS trong 72h)
    booking_candidates = []
    seen_booking_ids = set()

    def _serialize_booking(bk, same_room: bool):
        guest_name = ''
        guest_phone = ''
        guest_email = ''
        if bk.guest:
            guest_name = (bk.guest.get_full_name() or bk.guest.username or '').strip()
            guest_phone = (bk.guest.phone_number or '').strip()
            guest_email = (bk.guest.email or '').strip()

        checkout_dt = bk.actual_check_out
        if checkout_dt:
            checkout_str = timezone.localtime(checkout_dt).strftime('%H:%M %d/%m/%Y')
            hours_since = round((found_dt - checkout_dt).total_seconds() / 3600, 1)
        else:
            checkout_str = bk.check_out_date.strftime('%d/%m/%Y') if bk.check_out_date else ''
            hours_since = 0.0 if bk.status == 'checked_in' else None

        return {
            'candidate_key': f'bk_{bk.id}',
            'source': 'room_history',
            'booking_id': bk.id,
            'booking_code': bk.booking_code,
            'room_number': bk.room.room_number if bk.room else '',
            'category_name': bk.category.name if bk.category else '',
            'same_room': same_room,
            'status': bk.status,
            'guest_name': guest_name or 'Khách lưu trú',
            'guest_phone': guest_phone,
            'guest_email': guest_email,
            'check_in_date': bk.check_in_date.strftime('%d/%m/%Y') if bk.check_in_date else '',
            'check_out_info': checkout_str,
            'hours_since_checkout': hours_since,
        }

    if item.booking_id:
        bk_linked = Booking.objects.select_related('guest', 'room', 'category').filter(pk=item.booking_id).first()
        if bk_linked:
            seen_booking_ids.add(bk_linked.id)
            booking_candidates.append(_serialize_booking(bk_linked, same_room=True))

    if target_room:
        window_start = found_local.date() - timedelta(days=14)
        window_end = found_local.date() + timedelta(days=2)
        room_bks = (
            Booking.objects.select_related('guest', 'room', 'category')
            .filter(
                room=target_room,
                status__in=['checked_in', 'completed'],
                check_out_date__gte=window_start,
                check_in_date__lte=window_end,
            )
            .order_by('-actual_check_out', '-check_out_date', '-id')[:6]
        )
        for bk in room_bks:
            if bk.id not in seen_booking_ids:
                seen_booking_ids.add(bk.id)
                booking_candidates.append(_serialize_booking(bk, same_room=True))

    if not target_room or len(booking_candidates) < 2:
        recent_start = found_local.date() - timedelta(days=3)
        recent_end = found_local.date() + timedelta(days=1)
        hotel_bks = (
            Booking.objects.select_related('guest', 'room', 'category')
            .filter(
                status__in=['checked_in', 'completed'],
                check_out_date__gte=recent_start,
                check_in_date__lte=recent_end,
            )
            .order_by('-actual_check_out', '-updated_at', '-id')[:10]
        )
        for bk in hotel_bks:
            if bk.id not in seen_booking_ids:
                seen_booking_ids.add(bk.id)
                booking_candidates.append(
                    _serialize_booking(bk, same_room=bool(target_room and bk.room_id == target_room.id))
                )

    # 2. Tin nhắn khách hỏi tìm đồ qua Chatbot AI trong 30 ngày gần nhất
    since_30d = timezone.now() - timedelta(days=30)
    chat_q = Q(intent_category='lost_and_found')
    for kw in ('quên', 'thất lạc', 'tìm đồ', 'bỏ quên', 'lost', 'forgot'):
        chat_q |= Q(user_message__icontains=kw)

    chatbot_inquiries = []
    chat_logs = (
        ChatbotInteractionLog.objects.select_related('user')
        .filter(created_at__gte=since_30d)
        .filter(chat_q)
        .order_by('-created_at')[:10]
    )
    for log in chat_logs:
        user_name = ''
        user_phone = ''
        user_email = ''
        if log.user:
            user_name = (log.user.get_full_name() or log.user.username or '').strip()
            user_phone = (log.user.phone_number or '').strip()
            user_email = (log.user.email or '').strip()
        chatbot_inquiries.append({
            'candidate_key': f'chat_{log.id}',
            'source': 'chatbot_inquiry',
            'guest_name': user_name or 'Khách hỏi qua Chatbot AI',
            'guest_phone': user_phone,
            'guest_email': user_email,
            'message': (log.user_message or '')[:260],
            'created_at': timezone.localtime(log.created_at).strftime('%H:%M %d/%m/%Y'),
        })

    # 3. Tin nhắn từ Hộp thư Liên hệ trong 30 ngày gần nhất
    contact_q = Q()
    for kw in ('quên', 'thất lạc', 'mất đồ', 'bỏ quên', 'tìm đồ', 'lost', 'forgot', 'sạc', 'ví', 'hộ chiếu'):
        contact_q |= Q(subject__icontains=kw) | Q(message__icontains=kw)

    contact_inquiries = []
    contacts = ContactMessage.objects.filter(created_at__gte=since_30d).filter(contact_q).order_by('-created_at')[:8]
    for c in contacts:
        contact_inquiries.append({
            'candidate_key': f'contact_{c.id}',
            'source': 'contact_message',
            'guest_name': (c.name or '').strip() or 'Khách gửi liên hệ',
            'guest_phone': '',
            'guest_email': (c.email or '').strip(),
            'subject': (c.subject or '')[:160],
            'message': (c.message or '')[:260],
            'created_at': timezone.localtime(c.created_at).strftime('%H:%M %d/%m/%Y'),
        })

    return {
        'target_room_number': target_room.room_number if target_room else '',
        'bookings': booking_candidates[:10],
        'chatbot_inquiries': chatbot_inquiries,
        'contact_inquiries': contact_inquiries,
    }


def _build_draft_message(item, guest_name: str, room_number: str = '') -> str:
    loc_text = f"tại Phòng {room_number}" if room_number else f"tại {item.location_found}"
    return (
        f"Kính chào Quý khách {guest_name}, Khách Sạn TA Đà Nẵng xin thông báo bộ phận Buồng phòng vừa tìm thấy "
        f"vật phẩm \"{item.item_name}\" (Mã #{item.tracking_code}) {loc_text} và đang bảo quản an toàn tại {item.storage_location}. "
        f"Quý khách vui lòng phản hồi hoặc liên hệ Quầy Lễ tân 24/7 để xác nhận nhận lại hoặc hỗ trợ gửi chuyển phát về tận nhà ạ!"
    )


def _heuristic_match_lost_item(item, candidates: dict) -> dict:
    """Bộ chấm điểm đối chiếu thông minh khi không có/bận Gemini."""
    item_tokens = _tokenize_vi(f"{item.item_name} {item.description} {item.location_found}")
    matches = []

    # Ghép điểm từ Booking
    for bk in candidates.get('bookings', []):
        score = 35
        reasons = []
        if bk['same_room']:
            score += 42
            if bk['status'] == 'checked_in':
                score += 13
                reasons.append(f"Khách đang lưu trú tại đúng Phòng {bk['room_number']}")
            else:
                hrs = bk.get('hours_since_checkout')
                if hrs is not None and -6 <= hrs <= 24:
                    score += 15
                    reasons.append(f"Vừa trả phòng {bk['room_number']} cách thời điểm nhặt đồ khoảng {max(0, round(hrs))} giờ")
                elif hrs is not None and hrs <= 72:
                    score += 8
                    reasons.append(f"Đã trả phòng {bk['room_number']} gần đây ({bk['check_out_info']})")
                else:
                    reasons.append(f"Từng lưu trú tại Phòng {bk['room_number']} ({bk['check_in_date']} - {bk['check_out_info']})")
        else:
            if bk['status'] == 'checked_in':
                score += 12
                reasons.append(f"Đang lưu trú trong khách sạn (Phòng {bk['room_number']})")
            else:
                score += 10
                reasons.append(f"Vừa trả phòng {bk['room_number']} trong vòng 72 giờ gần thời điểm nhặt đồ")

        # Kiểm tra xem có tin nhắn Chatbot / Contact trùng tên hoặc trùng từ khóa món đồ không
        source = 'room_history'
        for chat in candidates.get('chatbot_inquiries', []):
            chat_tokens = _tokenize_vi(chat.get('message', ''))
            overlap = item_tokens & chat_tokens
            same_guest = (
                (bk['guest_phone'] and bk['guest_phone'] == chat.get('guest_phone'))
                or (bk['guest_email'] and bk['guest_email'].lower() == (chat.get('guest_email') or '').lower())
            )
            if same_guest or (len(overlap) >= 2 and bk['same_room']):
                score = min(98, score + 14)
                source = 'combined'
                reasons.append(f"Có tin nhắn Chatbot hỏi tìm đồ lúc {chat['created_at']}: \"{chat['message'][:90]}\"")
                break

        score = max(25, min(97, score))
        level = 'high' if score >= 80 else ('medium' if score >= 55 else 'low')
        matches.append({
            'booking_id': bk['booking_id'],
            'booking_code': bk['booking_code'],
            'room_number': bk['room_number'],
            'guest_name': bk['guest_name'],
            'guest_phone': bk['guest_phone'],
            'guest_email': bk['guest_email'],
            'confidence': score,
            'match_level': level,
            'source': source,
            'reason': '; '.join(reasons),
            'draft_message': _build_draft_message(item, bk['guest_name'], bk['room_number']),
        })

    # Kiểm tra các yêu cầu tìm đồ độc lập từ Chatbot / Contact khớp từ khóa món đồ
    for chat in candidates.get('chatbot_inquiries', []):
        overlap = item_tokens & _tokenize_vi(chat.get('message', ''))
        if len(overlap) >= 1:
            if any(m['guest_name'] == chat['guest_name'] and m['guest_phone'] == chat['guest_phone'] for m in matches):
                continue
            score = min(86, 52 + len(overlap) * 12)
            matches.append({
                'booking_id': None,
                'booking_code': '',
                'room_number': '',
                'guest_name': chat['guest_name'],
                'guest_phone': chat['guest_phone'],
                'guest_email': chat['guest_email'],
                'confidence': score,
                'match_level': 'high' if score >= 80 else 'medium',
                'source': 'chatbot_inquiry',
                'reason': f"Khách vừa nhắn Chatbot AI hỏi tìm đồ ({chat['created_at']}): \"{chat['message'][:110]}\"",
                'draft_message': _build_draft_message(item, chat['guest_name']),
            })

    for c in candidates.get('contact_inquiries', []):
        overlap = item_tokens & _tokenize_vi(f"{c.get('subject', '')} {c.get('message', '')}")
        if len(overlap) >= 1:
            score = min(84, 50 + len(overlap) * 12)
            matches.append({
                'booking_id': None,
                'booking_code': '',
                'room_number': '',
                'guest_name': c['guest_name'],
                'guest_phone': '',
                'guest_email': c['guest_email'],
                'confidence': score,
                'match_level': 'high' if score >= 80 else 'medium',
                'source': 'contact_message',
                'reason': f"Khách gửi yêu cầu liên hệ \"{c['subject']}\" ({c['created_at']})",
                'draft_message': _build_draft_message(item, c['guest_name']),
            })

    matches.sort(key=lambda x: x['confidence'], reverse=True)
    top_matches = matches[:3]

    if top_matches:
        best = top_matches[0]
        summary = (
            f"Đã đối chiếu {len(candidates['bookings'])} lượt lưu trú gần nhất, {len(candidates['chatbot_inquiries'])} tin nhắn Chatbot "
            f"và {len(candidates['contact_inquiries'])} thư Liên hệ. Ứng viên khớp nhất là {best['guest_name']} ({best['confidence']}%)."
        )
    else:
        summary = (
            "Chưa tìm thấy hồ sơ lưu trú hoặc yêu cầu tìm đồ nào khớp trực tiếp trong khung thời gian gần đây. "
            "Lễ tân vui lòng tiếp tục lưu kho và theo dõi thêm khi khách liên hệ."
        )

    return {
        'summary': summary,
        'matches': top_matches,
    }


def run_ai_lost_found_match(item) -> dict:
    """Thực thi đối chiếu đồ thất lạc bằng Gemini AI (kèm fallback thông minh)."""
    candidates = _collect_lost_found_candidates(item)
    fallback = _heuristic_match_lost_item(item, candidates)

    stats = {
        'bookings_scanned': len(candidates['bookings']),
        'chatbot_scanned': len(candidates['chatbot_inquiries']),
        'contacts_scanned': len(candidates['contact_inquiries']),
    }

    if (
        stats['bookings_scanned'] == 0
        and stats['chatbot_scanned'] == 0
        and stats['contacts_scanned'] == 0
    ):
        return {
            'success': True,
            'engine': 'heuristic',
            'model': '',
            'stats': stats,
            **fallback,
        }

    api_key = get_gemini_api_key()
    if api_key:
        item_payload = {
            'tracking_code': item.tracking_code,
            'item_name': item.item_name,
            'category': item.get_category_display(),
            'description': item.description or '',
            'location_found': item.location_found,
            'room_number': candidates['target_room_number'],
            'storage_location': item.storage_location,
            'found_date': timezone.localtime(item.found_date).strftime('%H:%M %d/%m/%Y') if item.found_date else '',
            'current_linked_guest': item.guest_name or '',
        }
        prompt = (
            'Bạn là Trợ lý Lễ tân Khách Sạn TA Đà Nẵng chuyên đối chiếu Đồ thất lạc (Lost & Found).\n'
            'Hãy đối chiếu món đồ nhặt được sau đây với danh sách ứng viên từ Lịch sử lưu trú, Tin nhắn Chatbot AI và Hộp thư Liên hệ để tìm ra TỐI ĐA 3 chủ nhân khả nghi nhất.\n'
            f'Món đồ nhặt được:\n{json.dumps(item_payload, ensure_ascii=False)}\n\n'
            f'Dữ liệu ứng viên thực tế trong hệ thống:\n{json.dumps(candidates, ensure_ascii=False)}\n\n'
            'Quy tắc:\n'
            '1. CHỈ chọn ứng viên có thật trong danh sách dữ liệu trên, tuyệt đối KHÔNG bịa tên/SĐT/mã booking.\n'
            '2. Ưu tiên cao nhất cho khách vừa ở đúng phòng đó (same_room=true) ngay trước/trong thời điểm nhặt đồ, hoặc khách có tin nhắn Chatbot/Liên hệ mô tả đúng món đồ.\n'
            '3. Với mỗi ứng viên, soạn 1 tin nhắn mẫu lịch sự, ngắn gọn (2-3 câu) để lễ tân gửi qua Zalo/SMS/Email thông báo nhận lại đồ.\n'
            '4. Trả về DUY NHẤT JSON theo schema:\n'
            '{\n'
            '  "summary": "1-2 câu tóm tắt kết quả đối chiếu",\n'
            '  "matches": [\n'
            '    {\n'
            '      "booking_id": 123 hoặc null,\n'
            '      "booking_code": "BK-..." hoặc "",\n'
            '      "room_number": "305" hoặc "",\n'
            '      "guest_name": "Tên khách",\n'
            '      "guest_phone": "SĐT hoặc rỗng",\n'
            '      "guest_email": "Email hoặc rỗng",\n'
            '      "confidence": 0-100,\n'
            '      "match_level": "high|medium|low",\n'
            '      "source": "room_history|chatbot_inquiry|contact_message|combined",\n'
            '      "reason": "Lý do khớp ngắn gọn, cụ thể",\n'
            '      "draft_message": "Tin nhắn thông báo mẫu gửi khách"\n'
            '    }\n'
            '  ]\n'
            '}'
        )
        parsed, model_or_err = call_gemini_json([{'text': prompt}], api_key=api_key, max_tokens=1400, temperature=0.2, timeout=22)
        if parsed and isinstance(parsed.get('matches'), list):
            valid_booking_ids = {b['booking_id'] for b in candidates['bookings']}
            clean_matches = []
            for m in parsed.get('matches', [])[:3]:
                if not isinstance(m, dict) or not (m.get('guest_name') or '').strip():
                    continue
                bk_id = m.get('booking_id')
                if bk_id not in valid_booking_ids:
                    bk_id = None
                try:
                    conf = max(1, min(99, int(round(float(m.get('confidence', 60))))))
                except (TypeError, ValueError):
                    conf = 60
                level = str(m.get('match_level') or '').lower()
                if level not in ('high', 'medium', 'low'):
                    level = 'high' if conf >= 80 else ('medium' if conf >= 55 else 'low')
                src = str(m.get('source') or 'room_history').lower()
                if src not in ('room_history', 'chatbot_inquiry', 'contact_message', 'combined'):
                    src = 'room_history'
                guest_name = str(m.get('guest_name')).strip()[:150]
                room_num = str(m.get('room_number') or '').strip()[:20]
                clean_matches.append({
                    'booking_id': bk_id,
                    'booking_code': str(m.get('booking_code') or '').strip()[:40],
                    'room_number': room_num,
                    'guest_name': guest_name,
                    'guest_phone': str(m.get('guest_phone') or '').strip()[:30],
                    'guest_email': str(m.get('guest_email') or '').strip()[:120],
                    'confidence': conf,
                    'match_level': level,
                    'source': src,
                    'reason': str(m.get('reason') or '').strip()[:300],
                    'draft_message': str(m.get('draft_message') or '').strip()[:600] or _build_draft_message(item, guest_name, room_num),
                })

            return {
                'success': True,
                'engine': 'gemini',
                'model': model_or_err or '',
                'stats': stats,
                'summary': str(parsed.get('summary') or fallback['summary']).strip()[:400],
                'matches': clean_matches,
            }

    return {
        'success': True,
        'engine': 'heuristic',
        'model': '',
        'stats': stats,
        **fallback,
    }

