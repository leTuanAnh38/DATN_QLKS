"""Endpoint chatbot và xác nhận hành động 2 bước."""
import os
import re
import time
import logging
from datetime import timedelta
import requests
from django.conf import settings
from django.db.models import Q
from django.utils import timezone
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle
from rest_framework import status


logger = logging.getLogger(__name__)
from ..models import Booking, ChatbotInteractionLog
from ...services.models import ServiceItem, ServiceRequest
from ...contacts.models import ContactMessage
from ...notifications.models import Notification
from ...users.models import User
from .context_builder import build_hotel_context, build_active_stay_details, estimate_booking_price
from .text_utils import detect_language, phones_match
from .response_parsers import extract_booking_tracker, extract_suggestions, evaluate_booking_cancel_context
from .nlp_parser import extract_dates_from_conversation, extract_guest_count
from .prompt_builder import generate_system_prompt
from .inhouse_requests import (
    INHOUSE_BOOKING_ROLES,
    handle_inhouse_housekeeping_request,
    handle_inhouse_maintenance_request,
    detect_inhouse_pending_action,
    handle_lost_and_found_inquiry,
)
from .fallback_rules import local_smart_fallback
from .smart_features import (
    build_room_matchmaker,
    build_travel_itinerary,
    parse_uploaded_chat_image,
    analyze_image_with_gemini_vision,
)


MAX_MESSAGE_LENGTH = 1500
MAX_HISTORY_TURNS = 8
MAX_HISTORY_TEXT_LENGTH = 1000


def _mask_pii_for_log(text):
    """Che số điện thoại trước khi lưu nhật ký chatbot cho Admin xem."""
    if not text:
        return ''
    masked = re.sub(r'(?<!\d)(?:\+?84|0)[\s.\-]?[35789](?:[\s.\-]?\d){8}(?!\d)', '[SĐT]', str(text))
    return masked.strip()[:480]


def _classify_chatbot_intent(
    message,
    hotel_context,
    maintenance_action=None,
    housekeeping_action=None,
    lost_found_action=None,
    pending_action=None,
    cancel_eligibility=None,
    price_estimate=None,
    tracked_bookings=None,
    suggested_rooms=None,
    suggested_services=None,
):
    """Phân loại chủ đề câu hỏi & hành động tự động để thống kê trên Admin Analytics."""
    msg_low = (message or '').strip().lower()

    if maintenance_action:
        act = 'maintenance_auth_required' if maintenance_action.get('requires_auth') else 'maintenance'
        return 'maintenance', act
    if housekeeping_action:
        act = 'housekeeping_auth_required' if housekeeping_action.get('requires_auth') else 'housekeeping'
        return 'housekeeping', act
    if lost_found_action:
        act = 'lost_found_auth_required' if lost_found_action.get('requires_auth') else 'lost_found'
        return 'lost_and_found', act
    if pending_action:
        p_type = pending_action.get('type')
        if p_type == 'human_handoff':
            return 'human_handoff', 'handoff_prompt'
        if p_type in ('create_service_request', 'create_service_request_auth_required'):
            return 'service_order', 'service_order_prompt'
    if cancel_eligibility:
        return 'cancel_policy', 'cancel_check'
    if price_estimate:
        return 'price_estimate', 'price_estimate'
    if tracked_bookings or hotel_context.get('lookup_verification_hint'):
        return 'booking_lookup', 'booking_lookup' if tracked_bookings else ''
    if hotel_context.get('queried_promo'):
        return 'promo_check', 'promo_check'
    if any(k in msg_low for k in ['hóa đơn tạm tính', 'tạm tính', 'minibar', 'folio', 'my bill', 'đơn đồ ăn', '정산서', '账单']):
        return 'inhouse_folio', ''
    if any(k in msg_low for k in ['chính sách hủy', 'hủy phòng', 'hoàn tiền', 'check-in sớm', 'trả phòng muộn', 'cancellation', '취소', '取消']):
        return 'cancel_policy', ''
    if any(k in msg_low for k in ['khuyến mãi', 'voucher', 'ưu đãi', 'giảm giá', 'thành viên', 'vip', 'promo', '할인', '优惠']):
        return 'promo_check', ''
    if any(k in msg_low for k in ['du lịch', 'cầu rồng', 'bà nà', 'hội an', 'sơn trà', 'ngũ hành sơn', 'tour', 'travel']):
        return 'travel_guide', ''
    if suggested_rooms:
        return 'room_inquiry', ''
    if suggested_services:
        return 'service_inquiry', ''
    return 'general', ''


def _record_chatbot_log(
    request,
    detected_lang,
    intent_category,
    response_source,
    action_triggered,
    user_message,
    bot_reply='',
    latency_ms=0,
):
    """Ghi log tương tác vào DB một cách an toàn (không làm gián đoạn luồng chat nếu lỗi)."""
    try:
        user = getattr(request, 'user', None)
        is_auth = bool(user and user.is_authenticated)
        return ChatbotInteractionLog.objects.create(
            user=user if is_auth else None,
            detected_lang=str(detected_lang or 'vi')[:10],
            intent_category=str(intent_category or 'general')[:40],
            response_source=str(response_source or 'local_smart_fallback')[:40],
            action_triggered=str(action_triggered or '')[:50],
            user_message=_mask_pii_for_log(user_message),
            bot_reply_preview=_mask_pii_for_log(bot_reply),
            latency_ms=max(0, int(latency_ms or 0)),
            is_authenticated_user=is_auth,
        )
    except Exception as e:
        logger.warning(f"Lỗi ghi ChatbotInteractionLog: {e}")
        return None


class ChatbotAnonThrottle(AnonRateThrottle):
    """Giới hạn tần suất gọi chatbot cho khách vãng lai theo IP."""
    scope = 'chatbot_anon'


class ChatbotUserThrottle(UserRateThrottle):
    """Giới hạn tần suất gọi chatbot cho tài khoản đã đăng nhập."""
    scope = 'chatbot_user'

    def get_cache_key(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return None
        return super().get_cache_key(request, view)


class ChatbotAskView(APIView):
    """
    API POST /api/chatbot/ask/
    - Nhận message, history và lang (tùy chọn) từ khách hàng.
    - Bóc tách ngày nhận/trả phòng và số lượng khách từ câu hỏi tự nhiên (Date-Aware Availability).
    - Hỗ trợ đầy đủ nghiệp vụ In-House Concierge cho khách đang lưu trú (CHECKED_IN) có xác thực.
    - Gọi Google Gemini REST API với timeout tối ưu (6s) và tự động chuyển sang Smart Fallback đa ngôn ngữ khi lỗi.
    """
    permission_classes = [AllowAny]
    throttle_classes = [ChatbotAnonThrottle, ChatbotUserThrottle]

    def post(self, request, *args, **kwargs):
        start_ts = time.perf_counter()
        message = str(request.data.get('message') or '').strip()
        history = request.data.get('history', [])
        preferred_lang = request.data.get('lang')
        preferred_booking_id = request.data.get('booking_id')
        image_base64 = request.data.get('image_base64')
        image_mime = request.data.get('image_mime')

        image_info, image_err = parse_uploaded_chat_image(image_base64, image_mime=image_mime)
        if image_err:
            return Response({'error': image_err}, status=status.HTTP_400_BAD_REQUEST)

        if not message and image_info:
            default_img_msg = {
                'en': 'Please check the photo I just attached',
                'ko': '방금 첨부한 현장 사진을 확인해 주세요',
                'zh': '请帮我查看刚刚上传的现场照片',
                'vi': 'Nhờ kiểm tra hình ảnh hiện trường tôi vừa gửi giúp tôi',
            }
            pref_code = str(preferred_lang or 'vi').strip().lower()
            message = default_img_msg.get(pref_code, default_img_msg['vi'])

        if not message:
            return Response(
                {'error': 'Vui lòng cung cấp nội dung tin nhắn (message).'},
                status=status.HTTP_400_BAD_REQUEST
            )

        if len(message) > MAX_MESSAGE_LENGTH:
            return Response(
                {'error': f'Nội dung tin nhắn tối đa {MAX_MESSAGE_LENGTH} ký tự.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        sanitized_history = []
        if isinstance(history, list):
            for item in history[-MAX_HISTORY_TURNS:]:
                if not isinstance(item, dict):
                    continue
                role = item.get('role', 'user')
                text_content = str(item.get('text') or item.get('content') or '').strip()
                if text_content:
                    sanitized_history.append({
                        'role': role,
                        'text': text_content[:MAX_HISTORY_TEXT_LENGTH]
                    })

        # 0. Tự động nhận diện ngôn ngữ, khoảng ngày & số lượng khách
        detected_lang = detect_language(message, preferred_lang=preferred_lang)
        date_info = extract_dates_from_conversation(message, history=sanitized_history)
        guest_count = extract_guest_count(message, history=sanitized_history)

        # 0b. Kiểm tra Gemini API Key sớm để dùng Gemini Vision khi khách đính kèm ảnh
        if hasattr(settings, 'GEMINI_API_KEY'):
            gemini_api_key = str(getattr(settings, 'GEMINI_API_KEY', '') or '').strip()
        else:
            gemini_api_key = os.getenv('GEMINI_API_KEY', '').strip()

        is_key_valid = bool(
            gemini_api_key
            and 'your_gemini_api_key' not in gemini_api_key.lower()
            and 'your_api_key' not in gemini_api_key.lower()
        )
        vision_result = analyze_image_with_gemini_vision(image_info, message, gemini_api_key) if (image_info and is_key_valid) else None

        # 1. Thu thập ngữ cảnh Database thời gian thực theo đúng ngày, số khách & phòng đang chọn
        hotel_context = build_hotel_context(
            request,
            date_info=date_info,
            lang=detected_lang,
            guest_count=guest_count,
            message=message,
            preferred_booking_id=preferred_booking_id,
        )
        maintenance_action = handle_inhouse_maintenance_request(
            message, request, history=sanitized_history, image_info=image_info, vision_result=vision_result
        )
        housekeeping_action = None if maintenance_action else handle_inhouse_housekeeping_request(
            message, request, hotel_context, history=sanitized_history
        )
        lost_found_action = None if (maintenance_action or housekeeping_action) else handle_lost_and_found_inquiry(
            message, request, history=sanitized_history
        )
        pending_action = None if (maintenance_action or housekeeping_action or lost_found_action) else detect_inhouse_pending_action(
            message, request, hotel_context, lang=detected_lang, history=sanitized_history
        )
        suggested_rooms, suggested_services = extract_suggestions(
            message, hotel_context, lang=detected_lang, history=sanitized_history
        )
        tracked_bookings = extract_booking_tracker(
            message, request, hotel_context, lang=detected_lang, history=sanitized_history
        )
        cancel_eligibility = evaluate_booking_cancel_context(
            message, request, tracked_bookings=tracked_bookings
        )
        price_estimate = estimate_booking_price(
            message, hotel_context, lang=detected_lang, history=sanitized_history
        )
        has_special_action = bool(
            maintenance_action or housekeeping_action or lost_found_action
            or pending_action or cancel_eligibility or price_estimate
        )
        room_matchmaker = None if has_special_action else build_room_matchmaker(
            message, hotel_context, lang=detected_lang, history=sanitized_history
        )
        travel_itinerary = None if (has_special_action or room_matchmaker) else build_travel_itinerary(
            message, hotel_context, lang=detected_lang, history=sanitized_history
        )
        system_prompt = generate_system_prompt(
            hotel_context,
            housekeeping_action=housekeeping_action,
            maintenance_action=maintenance_action,
            pending_action=pending_action,
            lost_found_action=lost_found_action,
            cancel_eligibility=cancel_eligibility,
            price_estimate=price_estimate,
            room_matchmaker=room_matchmaker,
            travel_itinerary=travel_itinerary,
            vision_result=vision_result,
        )

        active_stay_summary = None
        active_stays_list = []
        if hotel_context.get('user_context'):
            active_stays_list = hotel_context['user_context'].get('active_stays') or []
            if hotel_context['user_context'].get('active_stay'):
                st = hotel_context['user_context']['active_stay']
                active_stay_summary = {
                    'booking_id': st['booking_id'],
                    'booking_code': st['booking_code'],
                    'room_number': st['room_number'],
                    'category_name': st['category_name'],
                    'is_checked_in': st['is_checked_in'],
                    'grand_total_formatted': st['grand_total_formatted']
                }

        # Nếu tìm thấy đơn đặt phòng/đoàn đã xác thực, bổ sung vào system prompt cho AI
        if tracked_bookings:
            bk = tracked_bookings[0]
            system_prompt += (
                f"\n\n[DỮ LIỆU ĐƠN ĐẶT PHÒNG KHÁCH VỪA TRA CỨU ĐÃ XÁC THỰC]:\n"
                f"- Mã đơn: #{bk['booking_code']} | Khách hàng/Trưởng đoàn: {bk['guest_name']} (SĐT: {bk['guest_phone']})\n"
                f"- Phòng/Đoàn: {bk['room_category']} ({bk['room_name']}) | Lưu trú: {bk['check_in_date']} đến {bk['check_out_date']}\n"
                f"- Tổng tiền: {bk['total_amount']} | Trạng thái: {bk['status_label']} (Bước {bk['step_index']}/4)\n"
                f"Hãy phản hồi đầy đủ thông tin này một cách ân cần, sang trọng."
            )
            if not active_stay_summary and not bk.get('is_group') and str(bk.get('status', '')).lower() == 'checked_in':
                bk_obj = (
                    Booking.objects.filter(id=bk['id'])
                    .select_related('category', 'room', 'invoice', 'group_booking', 'applied_promotion')
                    .prefetch_related('extra_services', 'service_requests__service', 'service_requests__assigned_staff', 'payments')
                    .first()
                )
                if bk_obj:
                    st = build_active_stay_details(bk_obj, lang=detected_lang)
                    if st:
                        active_stay_summary = {
                            'booking_id': st['booking_id'],
                            'booking_code': st['booking_code'],
                            'room_number': st['room_number'],
                            'category_name': st['category_name'],
                            'is_checked_in': st['is_checked_in'],
                            'grand_total_formatted': st['grand_total_formatted']
                        }
                        system_prompt += (
                            f"\n- Hóa đơn tạm tính thời gian thực (Provisional Folio): "
                            f"Tiền phòng {st['room_total_formatted']} | Phụ phí/Minibar {st['extra_total_formatted']} | "
                            f"Dịch vụ gọi thêm {st['service_total_formatted']} | Tổng cộng {st['grand_total_formatted']} | "
                            f"Đã thanh toán {st.get('paid_total_formatted', '0 đ')} | Còn lại {st['unpaid_additional_formatted']}."
                        )

        msg_low_for_cards = message.lower()
        is_folio_query = any(k in msg_low_for_cards for k in [
            'hóa đơn tạm tính', 'tạm tính', 'minibar', 'folio', 'my bill', 'current bill', 'đơn đồ ăn', '정산서', '账单'
        ])
        suppress_room_cards = bool(
            room_matchmaker
            or has_special_action
            or tracked_bookings
            or hotel_context.get('lookup_verification_hint')
            or is_folio_query
        )
        suppress_service_cards = bool(
            maintenance_action
            or housekeeping_action
            or lost_found_action
            or cancel_eligibility
            or (pending_action and pending_action.get('type') == 'create_service_request')
        )

        base_meta = {
            'detected_lang': detected_lang,
            'queried_dates': {
                'check_in': date_info['check_in_str'],
                'check_out': date_info['check_out_str'],
                'check_in_display': date_info['check_in_display'],
                'check_out_display': date_info['check_out_display'],
                'nights': date_info['nights'],
                'is_custom_date': date_info['is_custom_date']
            },
            'active_stay': active_stay_summary,
            'active_stays': active_stays_list,
            'housekeeping_triggered': bool(housekeeping_action and not housekeeping_action.get('requires_auth')),
            'maintenance_ticket': (
                {
                    'ticket_code': maintenance_action.get('ticket_code'),
                    'equipment_name': maintenance_action.get('equipment_name'),
                    'room_number': maintenance_action.get('room_number'),
                    'priority': maintenance_action.get('priority'),
                    'has_photo': bool(maintenance_action.get('has_photo')),
                    'updated_existing': bool(maintenance_action.get('updated_existing')),
                    'image_url': maintenance_action.get('image_url'),
                    'vision_summary': maintenance_action.get('vision_summary') or '',
                }
                if maintenance_action and not maintenance_action.get('requires_auth')
                else None
            ),
            'pending_action': (
                pending_action
                if pending_action and pending_action.get('type') in ('create_service_request', 'human_handoff')
                else None
            ),
            'lost_found_info': (
                {
                    'booking_code': lost_found_action.get('booking_code'),
                    'room_number': lost_found_action.get('room_number'),
                    'matched_items': lost_found_action.get('matched_items', []),
                    'staff_notified': lost_found_action.get('staff_notified', False),
                }
                if lost_found_action and not lost_found_action.get('requires_auth')
                else None
            ),
            'cancel_eligibility': cancel_eligibility,
            'price_estimate': price_estimate,
            'room_matchmaker': room_matchmaker,
            'travel_itinerary': travel_itinerary,
            'lookup_verification_required': bool(hotel_context.get('lookup_verification_hint')),
            'suggested_rooms': [] if suppress_room_cards else suggested_rooms,
            'suggested_services': [] if suppress_service_cards else suggested_services,
            'tracked_bookings': tracked_bookings
        }

        fallback_kwargs = {
            'tracked_bookings': tracked_bookings,
            'lang': detected_lang,
            'history': sanitized_history,
            'housekeeping_action': housekeeping_action,
            'maintenance_action': maintenance_action,
            'pending_action': pending_action,
            'lost_found_action': lost_found_action,
            'cancel_eligibility': cancel_eligibility,
            'price_estimate': price_estimate,
            'room_matchmaker': room_matchmaker,
            'travel_itinerary': travel_itinerary,
            'vision_result': vision_result,
        }

        intent_category, action_triggered = _classify_chatbot_intent(
            message,
            hotel_context,
            maintenance_action=maintenance_action,
            housekeeping_action=housekeeping_action,
            lost_found_action=lost_found_action,
            pending_action=pending_action,
            cancel_eligibility=cancel_eligibility,
            price_estimate=price_estimate,
            tracked_bookings=tracked_bookings,
            suggested_rooms=suggested_rooms,
            suggested_services=suggested_services,
        )

        def _build_logged_response(reply_text, source):
            elapsed_ms = int((time.perf_counter() - start_ts) * 1000)
            log_obj = _record_chatbot_log(
                request,
                detected_lang=detected_lang,
                intent_category=intent_category,
                response_source=source,
                action_triggered=action_triggered,
                user_message=message,
                bot_reply=reply_text,
                latency_ms=elapsed_ms,
            )
            return Response({
                'success': True,
                'interaction_id': log_obj.id if log_obj else None,
                'reply': reply_text,
                'source': source,
                **base_meta,
            })

        # 2. Nếu không có Gemini API Key hợp lệ -> dùng Local Smart Fallback ngay
        if not is_key_valid:
            fallback_reply = local_smart_fallback(
                message, request.user, hotel_context, **fallback_kwargs
            )
            return _build_logged_response(fallback_reply, 'local_smart_fallback')

        # 3. Chuẩn bị nội dung gửi Gemini REST API (hỗ trợ Multimodal Vision nếu có ảnh đính kèm)
        gemini_url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={gemini_api_key}"

        contents = []
        for item in sanitized_history:
            gemini_role = 'model' if item['role'] in ['model', 'assistant', 'bot'] else 'user'
            contents.append({
                'role': gemini_role,
                'parts': [{'text': item['text']}]
            })

        user_parts = [{'text': message}]
        if image_info:
            user_parts.append({
                'inline_data': {
                    'mime_type': image_info['mime'],
                    'data': image_info['base64'],
                }
            })

        contents.append({
            'role': 'user',
            'parts': user_parts
        })

        payload = {
            'system_instruction': {
                'parts': [{'text': system_prompt}]
            },
            'contents': contents,
            'generationConfig': {
                'temperature': 0.65,
                'maxOutputTokens': 1500,
                'thinkingConfig': {'thinkingBudget': 0},
            }
        }

        try:
            headers = {'Content-Type': 'application/json'}
            response = requests.post(
                gemini_url,
                json=payload,
                headers=headers,
                timeout=12
            )

            if response.status_code == 200:
                res_data = response.json()
                candidates = res_data.get('candidates', [])
                if candidates and 'content' in candidates[0]:
                    parts = candidates[0]['content'].get('parts', [])
                    if parts and 'text' in parts[0]:
                        reply_text = parts[0]['text'].strip()
                        return _build_logged_response(reply_text, 'gemini_ai')

            logger.warning(f"Gemini API phản hồi mã lỗi {response.status_code}: {response.text[:200]}")
            if response.status_code in [404, 400, 503]:
                alt_url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={gemini_api_key}"
                alt_payload = {
                    'system_instruction': payload['system_instruction'],
                    'contents': contents,
                    'generationConfig': {
                        'temperature': 0.65,
                        'maxOutputTokens': 1500,
                    }
                }
                alt_resp = requests.post(alt_url, json=alt_payload, headers=headers, timeout=8)
                if alt_resp.status_code == 200:
                    alt_data = alt_resp.json()
                    alt_cand = alt_data.get('candidates', [])
                    if alt_cand and 'content' in alt_cand[0]:
                        alt_parts = alt_cand[0]['content'].get('parts', [])
                        if alt_parts and 'text' in alt_parts[0]:
                            return _build_logged_response(alt_parts[0]['text'].strip(), 'gemini_ai_fallback_model')

        except Exception as ex:
            logger.error(f"Lỗi kết nối Gemini API: {ex}")

        # 4. Khi gặp sự cố, tự động kích hoạt Local Smart Fallback (có Multi-turn Memory)
        fallback_reply = local_smart_fallback(
            message, request.user, hotel_context, **fallback_kwargs
        )
        return _build_logged_response(fallback_reply, 'local_smart_fallback')


def _confirm_msg(lang, key, **kwargs):
    """Chuỗi phản hồi đa ngôn ngữ cho endpoint /api/chatbot/confirm-action/."""
    messages = {
        'vi': {
            'invalid_action': 'Hành động xác nhận không hợp lệ.',
            'invalid_qty': 'Số lượng dịch vụ phải từ 1 đến 20.',
            'booking_not_found': 'Không tìm thấy đơn đặt phòng.',
            'unauthorized': 'Quý khách cần đăng nhập hoặc xác thực đúng Mã đơn + SĐT để đặt dịch vụ phòng.',
            'not_checked_in': 'Chỉ có thể đặt dịch vụ tại phòng khi đơn đang ở trạng thái Đang lưu trú (Checked-in).',
            'service_not_found': 'Dịch vụ không tồn tại hoặc đã ngừng phục vụ.',
            'service_confirmed': 'Đã xác nhận đặt {quantity}x {service_name} cho Phòng {room_number} thành công! Nhân viên sẽ chuẩn bị và phục vụ Quý khách ngay ạ.',
            'service_confirmed_booking': 'Đã xác nhận đặt {quantity}x {service_name} cho đơn #{booking_code} thành công! Nhân viên sẽ chuẩn bị và phục vụ Quý khách ngay ạ.',
            'handoff_missing_fields': 'Vui lòng cung cấp đầy đủ Họ tên, Email và Nội dung cần hỗ trợ.',
            'handoff_confirmed': 'Đã chuyển yêu cầu của Quý khách tới Lễ tân & Quản lý trực ca. Nhân viên sẽ phản hồi trong ít phút!',
        },
        'en': {
            'invalid_action': 'Invalid confirmation action.',
            'invalid_qty': 'Service quantity must be between 1 and 20.',
            'booking_not_found': 'Reservation not found.',
            'unauthorized': 'Please sign in or verify your Booking Code + Phone Number to order room service.',
            'not_checked_in': 'In-room services can only be ordered for an active Checked-In stay.',
            'service_not_found': 'This service is unavailable or no longer active.',
            'service_confirmed': 'Confirmed {quantity}x {service_name} for Room {room_number}! Our team is preparing your request now.',
            'service_confirmed_booking': 'Confirmed {quantity}x {service_name} for reservation #{booking_code}! Our team is preparing your request now.',
            'handoff_missing_fields': 'Please provide your Full Name, Email, and Message so our staff can reach you.',
            'handoff_confirmed': 'Your request has been forwarded to our Front Desk & Duty Manager. A staff member will respond shortly!',
        },
        'ko': {
            'invalid_action': '유효하지 않은 확인 요청입니다.',
            'invalid_qty': '수량은 1개에서 20개 사이여야 합니다.',
            'booking_not_found': '예약 내역을 찾을 수 없습니다.',
            'unauthorized': '객실 서비스를 주문하려면 로그인하거나 예약 번호와 전화번호를 인증해 주세요.',
            'not_checked_in': '체크인 완료(투숙 중) 상태의 예약만 객실 서비스를 주문할 수 있습니다.',
            'service_not_found': '해당 서비스는 존재하지 않거나 현재 이용할 수 없습니다.',
            'service_confirmed': '{room_number}호 객실로 {service_name} {quantity}개 주문이 확정되었습니다! 직원이 신속히 준비하겠습니다.',
            'service_confirmed_booking': '예약 #{booking_code}에 대해 {service_name} {quantity}개 주문이 확정되었습니다! 직원이 신속히 준비하겠습니다.',
            'handoff_missing_fields': '성함, 이메일, 문의 내용을 모두 입력해 주세요.',
            'handoff_confirmed': '프런트 데스크 및 당직 매니저에게 요청이 전달되었습니다. 곧 직원이 답변드리겠습니다!',
        },
        'zh': {
            'invalid_action': '无效的确认操作。',
            'invalid_qty': '服务数量必须在 1 到 20 之间。',
            'booking_not_found': '未找到该预订订单。',
            'unauthorized': '请先登录或验证预订编号和手机号后再下单客房服务。',
            'not_checked_in': '仅限在住（已入住）状态的订单可在线下单客房服务。',
            'service_not_found': '该服务不存在或已停止供应。',
            'service_confirmed': '已为 {room_number} 号房成功确认 {quantity} 份 {service_name}！工作人员将尽快为您安排。',
            'service_confirmed_booking': '已为订单 #{booking_code} 成功确认 {quantity} 份 {service_name}！工作人员将尽快为您安排。',
            'handoff_missing_fields': '请完整填写您的姓名、电子邮箱和需要协助的内容。',
            'handoff_confirmed': '您的请求已转交至酒店前台与值班经理，工作人员将在几分钟内与您联系！',
        },
    }
    lang_code = lang if lang in messages else 'vi'
    template = messages[lang_code].get(key) or messages['vi'][key]
    return template.format(**kwargs)


class ChatbotActionConfirmView(APIView):
    """
    API POST /api/chatbot/confirm-action/
    Xác nhận thực thi hành động 2 bước từ AI Concierge:
    - `create_service_request`: Tạo ServiceRequest cho phòng đang lưu trú (`checked_in`) có kiểm tra quyền sở hữu.
    - `human_handoff`: Tạo ContactMessage + Notification gửi Lễ tân & Quản lý.
    """
    permission_classes = [AllowAny]
    throttle_classes = [ChatbotAnonThrottle, ChatbotUserThrottle]

    def post(self, request, *args, **kwargs):
        data = request.data or {}
        action_type = str(data.get('action_type') or data.get('type') or '').strip()
        raw_lang = str(data.get('lang') or '').strip().lower()
        lang = raw_lang if raw_lang in ('vi', 'en', 'ko', 'zh') else None

        if action_type == 'create_service_request':
            return self._confirm_service_request(request, data, preferred_lang=lang)
        if action_type == 'human_handoff':
            return self._confirm_human_handoff(request, data, preferred_lang=lang)
        return Response(
            {'success': False, 'message': _confirm_msg(lang or 'vi', 'invalid_action')},
            status=status.HTTP_400_BAD_REQUEST
        )

    def _confirm_service_request(self, request, data, preferred_lang=None):
        booking_id = data.get('booking_id')
        booking_code = str(data.get('booking_code') or '').strip().upper()
        phone_number = str(data.get('phone_number') or '').strip()
        service_id = data.get('service_id')
        note = str(data.get('note') or '').strip()[:200]
        lang = preferred_lang or detect_language(note, preferred_lang='vi')

        try:
            quantity = int(data.get('quantity', 1))
        except (TypeError, ValueError):
            quantity = 1
        if quantity < 1 or quantity > 20:
            return Response(
                {'success': False, 'message': _confirm_msg(lang, 'invalid_qty')},
                status=status.HTTP_400_BAD_REQUEST
            )

        booking = None
        if booking_id and str(booking_id).isdigit():
            booking = Booking.objects.filter(pk=int(booking_id)).select_related('room', 'guest').first()
        if not booking and booking_code:
            booking = Booking.objects.filter(booking_code=booking_code).select_related('room', 'guest').first()
        if not booking:
            return Response({'success': False, 'message': _confirm_msg(lang, 'booking_not_found')}, status=status.HTTP_404_NOT_FOUND)

        user = request.user
        is_authorized = False
        if user and user.is_authenticated:
            is_staff = user.is_superuser or getattr(user, 'role', '') in INHOUSE_BOOKING_ROLES
            user_email = (user.email or '').strip()
            is_owner = (booking.guest_id == user.id) or (user_email and booking.guest and booking.guest.email == user_email)
            is_authorized = bool(is_staff or is_owner)
        elif booking_code and phone_number and booking.guest:
            is_authorized = (
                booking.booking_code.upper() == booking_code
                and phones_match(getattr(booking.guest, 'phone_number', ''), phone_number)
            )

        if not is_authorized:
            return Response(
                {'success': False, 'message': _confirm_msg(lang, 'unauthorized')},
                status=status.HTTP_403_FORBIDDEN
            )

        service_item = ServiceItem.objects.select_related('category').filter(pk=service_id, is_active=True).first()
        if not service_item:
            return Response({'success': False, 'message': _confirm_msg(lang, 'service_not_found')}, status=status.HTTP_404_NOT_FOUND)

        from ...services.transport_utils import (
            is_transport_service_item,
            extract_transport_payload,
            embed_transport_info,
        )
        is_transport = is_transport_service_item(service_item)

        if is_transport:
            if booking.status not in ('checked_in', 'confirmed', 'paid', 'PAID'):
                return Response(
                    {'success': False, 'message': _confirm_msg(lang, 'not_checked_in')},
                    status=status.HTTP_400_BAD_REQUEST
                )
        else:
            if booking.status != 'checked_in' or not booking.room:
                return Response(
                    {'success': False, 'message': _confirm_msg(lang, 'not_checked_in')},
                    status=status.HTTP_400_BAD_REQUEST
                )

        base_note = f"[AI Concierge] {note}" if note else "[AI Concierge] Đặt qua trợ lý ảo"
        if is_transport:
            t_payload = extract_transport_payload(data)
            if t_payload:
                base_note = embed_transport_info(base_note, t_payload, merge_existing=False)

        req_time = timezone.now()
        is_scheduled = False
        if data.get('request_time') is not None and str(data.get('request_time')).strip() != '':
            from ...services.schedule_utils import parse_and_validate_request_time
            parsed_rt, time_err = parse_and_validate_request_time(data.get('request_time'), booking=booking)
            if time_err:
                return Response({'success': False, 'message': time_err}, status=status.HTTP_400_BAD_REQUEST)
            if parsed_rt:
                req_time = parsed_rt
                is_scheduled = True

        sr = ServiceRequest.objects.create(
            booking=booking,
            service=service_item,
            quantity=quantity,
            unit_price=service_item.price,
            total_price=service_item.price * quantity,
            status='pending',
            note=base_note,
            is_scheduled=is_scheduled,
            request_time=req_time,
        )
        room_display = booking.room.room_number if booking.room else f"Đơn #{booking.booking_code}"
        _record_chatbot_log(
            request,
            detected_lang=lang,
            intent_category='service_order',
            response_source='confirm_action',
            action_triggered='service_order_confirmed',
            user_message=f"[Xác nhận dịch vụ] {quantity}x {service_item.name} (#{booking.booking_code})",
            bot_reply=f"Đã tạo ServiceRequest #{sr.id}",
        )
        confirm_key = 'service_confirmed' if booking.room else 'service_confirmed_booking'
        return Response({
            'success': True,
            'request_id': sr.id,
            'service_name': service_item.name,
            'quantity': quantity,
            'total_price': int(sr.total_price),
            'room_number': room_display,
            'booking_code': booking.booking_code,
            'detected_lang': lang,
            'message': _confirm_msg(
                lang,
                confirm_key,
                quantity=quantity,
                service_name=service_item.name,
                room_number=room_display,
                booking_code=booking.booking_code,
            )
        }, status=status.HTTP_201_CREATED)

    def _confirm_human_handoff(self, request, data, preferred_lang=None):
        user = request.user
        is_auth = bool(user and user.is_authenticated)
        name = str(data.get('name') or (user.get_full_name() or user.username if is_auth else '')).strip()[:120]
        email = str(data.get('email') or (getattr(user, 'email', '') if is_auth else '')).strip()[:120]
        subject = str(data.get('subject') or '[AI Concierge Handoff] Yêu cầu hỗ trợ trực tiếp').strip()[:200]
        msg_body = str(data.get('message') or '').strip()[:1500]
        excerpt_raw = data.get('conversation_excerpt')
        lang = preferred_lang or detect_language(msg_body, preferred_lang='vi')

        if not name or not email or '@' not in email or not msg_body:
            return Response(
                {'success': False, 'message': _confirm_msg(lang, 'handoff_missing_fields')},
                status=status.HTTP_400_BAD_REQUEST
            )

        excerpt_str = ''
        if isinstance(excerpt_raw, list):
            lines = []
            for turn in excerpt_raw[-6:]:
                if not isinstance(turn, dict):
                    continue
                who = 'Khách' if turn.get('role') == 'user' else 'AI'
                txt = str(turn.get('text') or '').strip().replace('\n', ' ')[:180]
                if txt:
                    lines.append(f"- {who}: {txt}")
            if lines:
                excerpt_str = "\n".join(lines)[:1000]
        elif isinstance(excerpt_raw, str) and excerpt_raw.strip():
            excerpt_str = excerpt_raw.strip()[:1000]

        full_contact_message = msg_body
        if excerpt_str:
            full_contact_message = f"{msg_body}\n\n--- Ngữ cảnh hội thoại AI trước đó ---\n{excerpt_str}"

        contact = ContactMessage.objects.create(
            name=name,
            email=email,
            subject=subject,
            message=full_contact_message,
        )
        _record_chatbot_log(
            request,
            detected_lang=lang,
            intent_category='human_handoff',
            response_source='confirm_action',
            action_triggered='handoff_confirmed',
            user_message=f"[Xác nhận Handoff] {msg_body[:300]}",
            bot_reply=f"Đã tạo ContactMessage #{contact.id}",
        )
        try:
            staff_users = User.objects.filter(
                Q(role__in=['receptionist', 'manager', 'admin']) | Q(is_superuser=True)
            ).distinct()
            Notification.objects.bulk_create([
                Notification(
                    recipient=u,
                    title=f"[AI Handoff] Yêu cầu hỗ trợ từ {name}",
                    message=f"{subject}: {msg_body[:250]}",
                    notification_type='system',
                    action_url='/admin/contacts',
                    priority='high'
                )
                for u in staff_users
            ])
        except Exception as e:
            logger.warning(f"Lỗi gửi notification handoff: {e}")

        return Response({
            'success': True,
            'contact_id': contact.id,
            'detected_lang': lang,
            'message': _confirm_msg(lang, 'handoff_confirmed')
        }, status=status.HTTP_201_CREATED)


class ChatbotStatusView(APIView):
    """
    API GET /api/chatbot/status/
    Trả về trạng thái lưu trú đang CHECKED_IN của khách đã đăng nhập để hiển thị ngay
    thanh In-House Concierge Bar khi mở khung chat (trước cả khi gửi tin nhắn đầu tiên).
    """
    permission_classes = [AllowAny]

    def get(self, request, *args, **kwargs):
        user = getattr(request, 'user', None)
        if not (user and user.is_authenticated):
            return Response({'success': True, 'active_stay': None, 'active_stays': []})

        lang = str(request.query_params.get('lang') or 'vi').strip().lower()
        if lang not in ('vi', 'en', 'ko', 'zh'):
            lang = 'vi'

        pref_bk_id = None
        raw_pref = request.query_params.get('booking_id')
        if raw_pref not in (None, ''):
            try:
                pref_bk_id = int(raw_pref)
            except (TypeError, ValueError):
                pref_bk_id = None

        checked_in_bks = list(
            Booking.objects.filter(guest=user, status='checked_in', room__isnull=False)
            .select_related('category', 'room', 'invoice', 'group_booking', 'applied_promotion')
            .prefetch_related('extra_services', 'service_requests__service', 'service_requests__assigned_staff', 'payments')
            .order_by('-created_at')
        )
        if not checked_in_bks:
            return Response({'success': True, 'active_stay': None, 'active_stays': []})

        active_stays = []
        selected_stay = None
        for bk in checked_in_bks:
            st = build_active_stay_details(bk, lang=lang)
            if not st:
                continue
            item = {
                'booking_id': st['booking_id'],
                'booking_code': st['booking_code'],
                'room_number': st['room_number'],
                'category_name': st['category_name'],
                'is_checked_in': st['is_checked_in'],
                'grand_total_formatted': st['grand_total_formatted'],
            }
            active_stays.append(item)
            if pref_bk_id and bk.id == pref_bk_id:
                selected_stay = item

        if not active_stays:
            return Response({'success': True, 'active_stay': None, 'active_stays': []})

        if not selected_stay:
            selected_stay = active_stays[0]

        return Response({
            'success': True,
            'active_stay': selected_stay,
            'active_stays': active_stays,
        })


class ChatbotFeedbackView(APIView):
    """
    API POST /api/chatbot/feedback/
    Lưu đánh giá Hữu ích / Chưa hài lòng (👍 / 👎) cho một lượt tương tác Chatbot.
    """
    permission_classes = [AllowAny]
    throttle_classes = [ChatbotAnonThrottle, ChatbotUserThrottle]

    def post(self, request, *args, **kwargs):
        data = request.data or {}
        interaction_id = data.get('interaction_id')
        feedback = str(data.get('feedback') or '').strip().lower()

        if feedback not in ('helpful', 'unhelpful', ''):
            return Response(
                {'success': False, 'message': 'Giá trị đánh giá không hợp lệ (helpful | unhelpful).'},
                status=status.HTTP_400_BAD_REQUEST
            )

        if not interaction_id or not str(interaction_id).isdigit():
            return Response(
                {'success': False, 'message': 'Thiếu mã tương tác hợp lệ (interaction_id).'},
                status=status.HTTP_400_BAD_REQUEST
            )

        log_obj = ChatbotInteractionLog.objects.filter(pk=int(interaction_id)).first()
        if not log_obj:
            return Response(
                {'success': False, 'message': 'Không tìm thấy lượt tương tác.'},
                status=status.HTTP_404_NOT_FOUND
            )

        user = getattr(request, 'user', None)
        is_auth = bool(user and user.is_authenticated)
        if log_obj.user_id:
            is_staff = is_auth and (user.is_superuser or getattr(user, 'role', '') in INHOUSE_BOOKING_ROLES)
            if not (is_auth and (user.id == log_obj.user_id or is_staff)):
                return Response(
                    {'success': False, 'message': 'Không có quyền đánh giá lượt tương tác này.'},
                    status=status.HTTP_403_FORBIDDEN
                )
        else:
            if log_obj.created_at and (timezone.now() - log_obj.created_at) > timedelta(hours=24):
                return Response(
                    {'success': False, 'message': 'Phiên đánh giá cho lượt tương tác này đã hết hạn.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

        log_obj.user_feedback = feedback
        log_obj.save(update_fields=['user_feedback'])
        return Response({
            'success': True,
            'interaction_id': log_obj.id,
            'feedback': log_obj.user_feedback,
        })
