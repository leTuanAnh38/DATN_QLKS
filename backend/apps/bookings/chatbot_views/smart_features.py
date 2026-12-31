"""Các tính năng AI Concierge nâng cao:
1. AI Room Matchmaker & So sánh hạng phòng theo ngân sách/nhu cầu (#3)
2. Lập lịch trình nghỉ dưỡng Đà Nẵng cá nhân hóa + Gợi ý dịch vụ thật của khách sạn (#4)
3. Xử lý ảnh hiện trường & phân tích Gemini Vision cho báo sự cố / đồ thất lạc (#5)
"""
import base64
import json
import logging
import re
import uuid
from datetime import datetime, timedelta
import requests
from django.core.files.base import ContentFile
from django.utils import timezone

from .constants import DEFAULT_ROOM_IMAGES
from .text_utils import format_currency, format_currency_multilingual

logger = logging.getLogger(__name__)

MAX_CHAT_IMAGE_BYTES = 4 * 1024 * 1024  # 4 MB
ALLOWED_IMAGE_MIMES = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
}


# =============================================================================
# TÍNH NĂNG #3: AI ROOM MATCHMAKER & SO SÁNH HẠNG PHÒNG
# =============================================================================

_TRAIT_RULES = [
    (
        'ocean_view',
        {'vi': 'View biển', 'en': 'Ocean view', 'ko': '오션뷰', 'zh': '海景'},
        ['view biển', 'hướng biển', 'nhìn ra biển', 'mặt biển', 'biển', 'ocean', 'sea view', '오션', '바다', '海景'],
        ['biển', 'ocean', 'sea', 'mỹ khê', 'beach'],
    ),
    (
        'balcony',
        {'vi': 'Có ban công', 'en': 'Private balcony', 'ko': '발코니', 'zh': '阳台'},
        ['ban công', 'balcony', 'sân hiên', '발코니', '阳台'],
        ['ban công', 'balcony', 'terrace', 'hiên'],
    ),
    (
        'bathtub',
        {'vi': 'Bồn tắm / Jacuzzi', 'en': 'Bathtub / Jacuzzi', 'ko': '욕조/자쿠지', 'zh': '浴缸/按摩浴缸'},
        ['bồn tắm', 'jacuzzi', 'tắm bồn', 'bathtub', 'tub', '욕조', '자쿠지', '浴缸'],
        ['bồn tắm', 'jacuzzi', 'bathtub', 'tub', 'spa'],
    ),
    (
        'family',
        {'vi': 'Phù hợp gia đình', 'en': 'Family-friendly', 'ko': '가족 여행', 'zh': '亲子/家庭'},
        ['gia đình', 'vợ chồng', 'trẻ em', 'con nhỏ', 'bé nhỏ', 'em bé', 'nhóm bạn', 'family', 'kids', 'children', '가족', '아이', '家庭', '亲子'],
        ['family', 'gia đình', 'suite', '2 giường', 'twin', 'queen', 'rộng', 'phòng khách'],
    ),
    (
        'couple',
        {'vi': 'Lãng mạn / Cặp đôi', 'en': 'Romantic / Couple', 'ko': '커플/허니문', 'zh': '情侣/蜜月'},
        ['cặp đôi', 'vợ chồng', 'trăng mật', 'honeymoon', 'lãng mạn', 'couple', 'romantic', '커플', '신혼', '情侣', '蜜月'],
        ['king', 'suite', 'deluxe', 'ocean', 'biển', 'bồn tắm', 'ban công'],
    ),
    (
        'spacious',
        {'vi': 'Không gian rộng rãi', 'en': 'Spacious layout', 'ko': '넓은 객실', 'zh': '宽敞空间'},
        ['phòng rộng', 'rộng rãi', 'diện tích lớn', 'spacious', 'large room', 'suite', '넓은', '宽敞'],
        ['suite', 'executive', 'penthouse', 'phòng khách'],
    ),
    (
        'budget_friendly',
        {'vi': 'Tiết kiệm chi phí', 'en': 'Best value', 'ko': '가성비', 'zh': '高性价比'},
        ['tiết kiệm', 'rẻ nhất', 'giá tốt', 'giá rẻ', 'bình dân', 'cheapest', 'affordable', 'value', '가성비', '저렴', '便宜', '实惠'],
        ['standard', 'superior', 'tiêu chuẩn', 'deluxe'],
    ),
    (
        'luxury',
        {'vi': 'Sang trọng / Cao cấp', 'en': 'Luxury tier', 'ko': '럭셔리', 'zh': '奢华尊享'},
        ['sang trọng', 'cao cấp', 'xịn nhất', 'đẹp nhất', 'vip', 'luxury', 'premium', 'best room', '럭셔리', '최고급', '奢华', '豪华'],
        ['suite', 'executive', 'presidential', 'vip', 'luxury', 'ocean', 'jacuzzi'],
    ),
]


def _extract_budget_vnd(msg_low):
    """Tách ngân sách theo đêm (VNĐ) từ câu hỏi tự nhiên."""
    # Dạng USD: "$100", "100 usd"
    m_usd = re.search(r'(?:\$\s*(\d{2,4})|(\d{2,4})\s*usd\b)', msg_low)
    if m_usd:
        val = int(m_usd.group(1) or m_usd.group(2))
        if 20 <= val <= 5000:
            return val * 25400

    # Dạng triệu: "dưới 2 triệu", "tầm 2.5tr", "khoảng 1,8 triệu", "2tr5"
    m_tr_combo = re.search(r'(\d{1,2})\s*(?:triệu|trieu|tr)\s*(\d)\b', msg_low)
    if m_tr_combo:
        val = int(m_tr_combo.group(1)) * 1_000_000 + int(m_tr_combo.group(2)) * 100_000
        if 300_000 <= val <= 50_000_000:
            return val

    m_tr = re.search(r'(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:triệu|trieu|tr\b|million)', msg_low)
    if m_tr:
        raw_num = m_tr.group(1).replace(',', '.')
        try:
            val = int(round(float(raw_num) * 1_000_000))
            if 300_000 <= val <= 50_000_000:
                return val
        except ValueError:
            pass

    # Dạng nghìn / k: "1500k", "2000k"
    m_k = re.search(r'\b(\d{3,5})\s*k\b', msg_low)
    if m_k:
        val = int(m_k.group(1)) * 1000
        if 300_000 <= val <= 50_000_000:
            return val

    # Dạng số VNĐ đầy đủ có dấu chấm/phẩy: "2.000.000" hoặc "1,500,000"
    m_vnd = re.search(r'\b(\d{1,2}[.,]\d{3}[.,]\d{3})\b', msg_low)
    if m_vnd:
        digits = re.sub(r'[^\d]', '', m_vnd.group(1))
        val = int(digits)
        if 300_000 <= val <= 50_000_000:
            return val

    return None


def _extract_effective_guests(msg_low, default_guests=None):
    """Ước lượng tổng số khách (kể cả cách nói '2 vợ chồng + 1 bé', 'cặp đôi', 'gia đình')."""
    if default_guests:
        base = int(default_guests)
    else:
        base = None

    # Nhận diện thêm trẻ em: "2 vợ chồng 1 bé", "2 người lớn 1 trẻ em"
    m_couple_kids = re.search(r'(?:2\s*vợ\s*chồng|vợ\s*chồng|cặp\s*đôi).*?(\d)\s*(?:bé|con|trẻ\s*em|em\s*bé|kid|child)', msg_low)
    if m_couple_kids:
        return 2 + int(m_couple_kids.group(1))

    m_adults_kids = re.search(r'(\d{1,2})\s*(?:người\s*lớn|adults?).*?(\d{1,2})\s*(?:bé|trẻ\s*em|con|kids?|children)', msg_low)
    if m_adults_kids:
        return int(m_adults_kids.group(1)) + int(m_adults_kids.group(2))

    if base:
        return base
    if any(k in msg_low for k in ['vợ chồng', 'cặp đôi', 'trăng mật', 'couple', 'honeymoon', '커플', '情侣']):
        return 2
    if any(k in msg_low for k in ['gia đình', 'family', '가족', '家庭']):
        return 3
    return None


def build_room_matchmaker(message, hotel_context, lang='vi', history=None):
    """
    Phân tích ngân sách, số khách & nhu cầu (view biển, ban công, bồn tắm, gia đình, so sánh...)
    để chấm điểm độ phù hợp (%) từng hạng phòng thật trong DB và xuất thẻ so sánh top 2 hạng phòng.
    """
    msg_low = f" {(message or '').strip().lower()} "
    if not msg_low.strip():
        return None

    # Không kích hoạt cho các câu hỏi dịch vụ / hóa đơn / M.I.C.E / hủy phòng / sự cố
    if any(k in msg_low for k in [
        'hóa đơn tạm tính', 'minibar', 'folio', 'dọn phòng', 'bị hỏng', 'bỏ quên', 'thất lạc',
        'lịch trình', 'itinerary', 'm.i.c.e', 'mice', 'hủy phòng', 'gặp lễ tân'
    ]):
        return None

    rooms = hotel_context.get('rooms') or []
    if len(rooms) < 1:
        return None

    budget_vnd = _extract_budget_vnd(msg_low)
    guest_count = _extract_effective_guests(msg_low, hotel_context.get('guest_count'))

    requested_traits = []
    for code, labels, user_kws, room_kws in _TRAIT_RULES:
        if any(k in msg_low for k in user_kws):
            requested_traits.append((code, labels, room_kws))

    asks_compare_or_match = any(k in msg_low for k in [
        'so sánh', 'khác nhau', 'nên chọn phòng nào', 'chọn phòng nào', 'tư vấn phòng', 'tư vấn chọn phòng',
        'gợi ý phòng', 'phòng nào phù hợp', 'phòng nào hợp', 'ngân sách', 'tầm giá', 'dưới ',
        'compare', 'which room', 'recommend a room', 'best room for', 'budget',
        '객실 비교', '객실 추천', '예산', '对比', '推荐房型', '预算', '哪个房型'
    ])

    has_room_word = any(k in msg_low for k in [
        'phòng', 'hạng', 'suite', 'deluxe', 'standard', 'room', 'stay', 'ở', 'nghỉ', '객실', '방', '房'
    ])

    # Chỉ kích hoạt khi có tín hiệu rõ: hỏi so sánh/tư vấn, có ngân sách, hoặc có nhu cầu/tiện nghi kèm ngữ cảnh phòng
    should_trigger = (
        asks_compare_or_match
        or (budget_vnd is not None and has_room_word)
        or (len(requested_traits) >= 1 and (has_room_word or guest_count is not None))
    )
    if not should_trigger:
        return None

    d_info = hotel_context.get('queried_dates') or {}
    max_size = max((float(r.get('size') or 0) for r in rooms), default=40.0) or 40.0
    min_price = min((int(r.get('effective_price') or r.get('base_price') or 0) for r in rooms), default=1)
    max_price = max((int(r.get('effective_price') or r.get('base_price') or 0) for r in rooms), default=1)

    scored_rooms = []
    for idx, r in enumerate(rooms):
        price = int(r.get('effective_price') or r.get('base_price') or 0)
        cap = int(r.get('capacity') or 2)
        size = float(r.get('size') or 0)
        avail = int(r.get('available_count') or 0)
        raw_amenities = r.get('all_amenities') or r.get('amenities') or []
        if isinstance(raw_amenities, str):
            amenities_list = [a.strip() for a in raw_amenities.split(',') if a.strip()]
        elif isinstance(raw_amenities, (list, tuple)):
            amenities_list = [str(a).strip() for a in raw_amenities if str(a).strip()]
        else:
            amenities_list = []
        searchable = " ".join([
            str(r.get('name') or ''),
            str(r.get('bed_type') or ''),
            str(r.get('description') or ''),
            " ".join(amenities_list),
        ]).lower()

        score = 55.0
        reasons = []

        # 1. Trạng thái còn phòng
        if avail > 0:
            score += 12.0
            reasons.append(
                f"Còn {avail} phòng trống" if lang == 'vi'
                else (f"{avail} room(s) available" if lang == 'en'
                      else (f"{avail}개 객실 예약 가능" if lang == 'ko' else f"剩余 {avail} 间空房"))
            )
        else:
            score -= 22.0

        # 2. Độ khớp ngân sách
        if budget_vnd:
            if price <= budget_vnd:
                # Càng tận dụng tốt ngân sách càng khớp sát (không quá thấp nếu khách cần hạng tốt)
                ratio = price / max(budget_vnd, 1)
                score += 20.0 + (4.0 if ratio >= 0.65 else 0.0)
                reasons.append(
                    f"Nằm trong ngân sách ({format_currency_multilingual(price, lang)}/đêm)" if lang == 'vi'
                    else f"Within budget ({format_currency_multilingual(price, lang)}/night)"
                )
            elif price <= budget_vnd * 1.15:
                score += 6.0
                reasons.append(
                    f"Chỉ nhỉnh nhẹ ngân sách ({format_currency_multilingual(price, lang)}/đêm)" if lang == 'vi'
                    else f"Slightly above budget ({format_currency_multilingual(price, lang)}/night)"
                )
            else:
                over_pct = min(30.0, ((price - budget_vnd) / max(budget_vnd, 1)) * 25.0)
                score -= over_pct

        # 3. Độ khớp số lượng khách
        if guest_count:
            if cap >= guest_count:
                score += 15.0 if (cap - guest_count) <= 2 else 11.0
                reasons.append(
                    f"Thoải mái cho {guest_count} khách (sức chứa {cap})" if lang == 'vi'
                    else f"Fits {guest_count} guests (max {cap})"
                )
            else:
                score -= 24.0

        # 4. Độ khớp nhu cầu / tiện nghi
        matched_trait_labels = []
        for t_code, t_labels, room_kws in requested_traits:
            lbl = t_labels.get(lang) or t_labels['vi']
            if t_code == 'budget_friendly':
                if price <= min_price * 1.15:
                    score += 14.0
                    matched_trait_labels.append(lbl)
            elif t_code == 'luxury':
                if price >= max_price * 0.85 or size >= max_size * 0.85:
                    score += 14.0
                    matched_trait_labels.append(lbl)
            elif t_code == 'spacious':
                if size >= max_size * 0.8 or size >= 40:
                    score += 12.0
                    matched_trait_labels.append(f"{lbl} ({int(size)}m²)")
            else:
                if any(kw in searchable for kw in room_kws):
                    score += 12.0
                    matched_trait_labels.append(lbl)

        if matched_trait_labels:
            reasons.insert(0, " • ".join(matched_trait_labels[:3]))

        if not reasons:
            reasons.append(f"{int(size)}m² • {r.get('bed_type') or 'Giường tiêu chuẩn'}")

        final_score = int(max(45, min(99, round(score))))
        img_url = r.get('image_url') or DEFAULT_ROOM_IMAGES[idx % len(DEFAULT_ROOM_IMAGES)]

        scored_rooms.append({
            'id': r.get('id'),
            'name': r.get('name'),
            'match_score': final_score,
            'reasons': reasons[:3],
            'effective_price': price,
            'price_formatted': r.get('effective_price_multilingual') or format_currency_multilingual(price, lang),
            'size': size,
            'bed_type': r.get('bed_type') or '',
            'capacity': cap,
            'available_count': avail,
            'amenities': amenities_list[:4],
            'image_url': img_url,
        })

    scored_rooms.sort(key=lambda x: (x['match_score'], x['available_count'] > 0, -x['effective_price']), reverse=True)
    comparison = scored_rooms[:2]

    criteria_parts = []
    if guest_count:
        criteria_parts.append(f"{guest_count} khách" if lang == 'vi' else f"{guest_count} guests")
    if budget_vnd:
        criteria_parts.append(
            f"≤ {format_currency_multilingual(budget_vnd, lang)}/đêm"
            if lang == 'vi'
            else f"≤ {format_currency_multilingual(budget_vnd, lang)}/night"
        )
    for _, labels, _ in requested_traits[:3]:
        criteria_parts.append(labels.get(lang) or labels['vi'])

    return {
        'criteria_summary': " • ".join(criteria_parts) if criteria_parts else (
            "So sánh hạng phòng nổi bật" if lang == 'vi' else "Top Room Comparison"
        ),
        'budget_vnd': budget_vnd,
        'guest_count': guest_count,
        'check_in': d_info.get('check_in_str'),
        'check_out': d_info.get('check_out_str'),
        'nights': d_info.get('nights', 1),
        'top_pick': comparison[0],
        'comparison': comparison,
    }


def format_room_matchmaker_reply(match_data, hotel_context, lang='vi'):
    """Tạo câu trả lời tư vấn ngắn gọn đi kèm Thẻ AI Room Matchmaker & So sánh."""
    top = match_data['top_pick']
    comp = match_data['comparison']
    criteria = match_data.get('criteria_summary', '')

    if lang == 'en':
        lines = [
            f"Based on your preferences (**{criteria}**), my top recommendation is **{top['name']}** (**{top['match_score']}% match** at **{top['price_formatted']}/night**):\n",
        ]
        for r in top['reasons']:
            lines.append(f"• {r}")
        if len(comp) >= 2:
            lines.append(f"\nI also placed **{comp[1]['name']}** (**{comp[1]['match_score']}% match**) side-by-side below so you can compare space, beds, amenities, and book in 1 tap!")
        return "\n".join(lines)

    if lang == 'ko':
        lines = [
            f"고객님 조건(**{criteria}**)에 가장 잘 맞는 추천 객실은 **{top['name']}** (**적합도 {top['match_score']}%**, 1박 **{top['price_formatted']}**)입니다:\n"
        ]
        for r in top['reasons']:
            lines.append(f"• {r}")
        if len(comp) >= 2:
            lines.append(f"\n아래 비교 카드에서 **{comp[1]['name']}** 객실과 면적·침대·편의시설을 한눈에 비교하고 바로 예약하실 수 있습니다!")
        return "\n".join(lines)

    if lang == 'zh':
        lines = [
            f"根据您的需求（**{criteria}**），为您精选最匹配房型：**{top['name']}**（**匹配度 {top['match_score']}%**，每晚 **{top['price_formatted']}**）：\n"
        ]
        for r in top['reasons']:
            lines.append(f"• {r}")
        if len(comp) >= 2:
            lines.append(f"\n下方已为您并排对比 **{comp[1]['name']}**，可直观对比面积、床型与设施并一键预订！")
        return "\n".join(lines)

    lines = [
        f"Dạ dựa theo tiêu chí của Quý khách (**{criteria}**), em đề xuất phù hợp nhất là hạng **{top['name']}** (**khớp {top['match_score']}%**, giá **{top['price_formatted']}/đêm**):\n"
    ]
    for r in top['reasons']:
        lines.append(f"• {r}")
    if len(comp) >= 2:
        lines.append(
            f"\nEm đã đặt cạnh hạng **{comp[1]['name']}** (**khớp {comp[1]['match_score']}%**) trong **Thẻ so sánh nhanh** bên dưới để Quý khách dễ cân nhắc diện tích, tiện nghi và chốt đặt phòng trong 1 chạm ạ!"
        )
    return "\n".join(lines)


# =============================================================================
# TÍNH NĂNG #4: LẬP LỊCH TRÌNH ĐÀ NẴNG CÁ NHÂN HÓA + UPSELL DỊCH VỤ THẬT
# =============================================================================

_WEEKDAY_LABELS = {
    'vi': ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ Nhật'],
    'en': ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    'ko': ['월', '화', '수', '목', '금', '토', '일'],
    'zh': ['周一', '周二', '周三', '周四', '周五', '周六', '周日'],
}


def _pick_service_by_kind(services, kind):
    """Chọn 1 dịch vụ thật đang hoạt động trong DB theo nhóm (transport / spa / dining)."""
    keywords_map = {
        'transport': ['limousine', 'sân bay', 'đưa đón', 'xe ', 'airport', 'shuttle', 'transfer', 'tham quan'],
        'spa': ['spa', 'massage', 'xông hơi', 'thư giãn', 'facial', 'trị liệu'],
        'dining': ['phở', 'bữa tối', 'bbq', 'hải sản', 'set ', 'cơm', 'mì', 'ẩm thực', 'dining', 'dinner', 'wine'],
    }
    kws = keywords_map.get(kind, [])
    for s in services:
        hay = f"{s.get('name', '')} {s.get('category', '')}".lower()
        if any(k in hay for k in kws):
            return {
                'id': s.get('id'),
                'name': s.get('name'),
                'category': s.get('category') or '',
                'price_formatted': s.get('price_multilingual') or s.get('price_formatted') or '',
                'kind': kind,
            }
    return None


def build_travel_itinerary(message, hotel_context, lang='vi', history=None):
    """
    Sinh lịch trình nghỉ dưỡng Đà Nẵng cá nhân hóa theo số ngày lưu trú (hoặc đơn đặt phòng thật của khách):
    - Tự kiểm tra ngày Thứ 7 / Chủ Nhật thực tế để tự động ghép sự kiện Cầu Rồng phun lửa 21:00.
    - Lồng ghép trực tiếp các dịch vụ thật của khách sạn (Xe Limousine, Ocean Spa, Ẩm thực tại phòng) kèm nút đặt nhanh.
    """
    msg_low = f" {(message or '').strip().lower()} "
    if not msg_low.strip():
        return None

    itinerary_kws = [
        'lịch trình', 'kế hoạch du lịch', 'đi đâu chơi', 'chơi gì ở đà nẵng', 'gợi ý du lịch',
        'tham quan đà nẵng', 'du lịch đà nẵng', '3 ngày 2 đêm', '2 ngày 1 đêm', '4 ngày 3 đêm',
        'itinerary', 'travel plan', 'sightseeing', 'things to do', 'da nang guide',
        '여행 일정', '관광 코스', '여행 코스', '行程', '旅游攻略', '游玩路线'
    ]
    if not any(k in msg_low for k in itinerary_kws):
        return None

    now_date = timezone.localtime(timezone.now()).date() if timezone.is_aware(timezone.now()) else timezone.now().date()
    d_info = hotel_context.get('queried_dates') or {}
    user_ctx = hotel_context.get('user_context') or {}

    # 1. Xác định ngày bắt đầu & số ngày lịch trình
    is_from_booking = False
    start_d = None
    num_days = None

    m_days = re.search(r'(\d)\s*(?:ngày|days?|일|天)', msg_low)
    m_nights = re.search(r'(\d)\s*(?:đêm|nights?|박|晚)', msg_low)
    if m_days:
        num_days = max(1, min(4, int(m_days.group(1))))
    elif m_nights:
        num_days = max(2, min(4, int(m_nights.group(1)) + 1))

    # Nếu khách đang có đơn lưu trú / sắp nhận phòng và không tự nhập ngày khác -> lấy đúng ngày booking thật!
    if not d_info.get('is_custom_date') and user_ctx.get('recent_bookings'):
        active_or_upcoming = next(
            (b for b in user_ctx['recent_bookings'] if str(b.get('status_raw', '')).lower() in ('checked_in', 'confirmed', 'paid')),
            None
        )
        if active_or_upcoming and active_or_upcoming.get('check_in') and active_or_upcoming.get('check_out'):
            try:
                bk_in = datetime.strptime(active_or_upcoming['check_in'], '%d/%m/%Y').date()
                bk_out = datetime.strptime(active_or_upcoming['check_out'], '%d/%m/%Y').date()
                if bk_out >= now_date:
                    start_d = max(bk_in, now_date)
                    is_from_booking = True
                    if not num_days:
                        num_days = max(2, min(4, (bk_out - start_d).days + 1))
            except ValueError:
                pass

    if not start_d:
        try:
            start_d = datetime.strptime(d_info.get('check_in_str', ''), '%Y-%m-%d').date()
        except ValueError:
            start_d = now_date + timedelta(days=1)

    if not num_days:
        if d_info.get('is_custom_date') and int(d_info.get('nights') or 1) >= 1:
            num_days = max(2, min(4, int(d_info['nights']) + 1))
        else:
            num_days = 3  # Mặc định 3 ngày 2 đêm

    services = hotel_context.get('services') or []
    svc_transport = _pick_service_by_kind(services, 'transport')
    svc_spa = _pick_service_by_kind(services, 'spa')
    svc_dining = _pick_service_by_kind(services, 'dining')

    weekday_names = _WEEKDAY_LABELS.get(lang, _WEEKDAY_LABELS['vi'])
    has_weekend_dragon = False
    days_payload = []

    for i in range(num_days):
        cur_d = start_d + timedelta(days=i)
        wd = cur_d.weekday()  # 5=Sat, 6=Sun
        is_weekend = wd in (5, 6)
        wd_lbl = weekday_names[wd]
        date_disp = cur_d.strftime('%d/%m')

        if i == 0:
            theme = (
                'Đón sân bay • Biển Mỹ Khê & Chùa Linh Ứng' if lang == 'vi'
                else ('Arrival • My Khe Beach & Lady Buddha' if lang == 'en'
                      else ('도착 • 미케 비치 & 영흥사' if lang == 'ko' else '抵达 • 美溪海滩与灵应寺'))
            )
            evening_slot = (
                {
                    'time': '20:30 – 21:30',
                    'title': 'Cầu Rồng phun lửa & phun nước (21:00)' if lang == 'vi' else 'Dragon Bridge Fire & Water Show (21:00)',
                    'detail': 'Cách khách sạn chỉ 5 phút đi xe — đúng dịp cuối tuần!' if lang == 'vi' else 'Just 5 mins away — special weekend show!',
                    'highlight_badge': 'Cuối tuần đặc biệt' if lang == 'vi' else 'Weekend Special',
                }
                if is_weekend
                else {
                    'time': '19:00 – 21:00',
                    'title': 'Dạo phố sông Hàn & Thưởng thức ẩm thực' if lang == 'vi' else 'Han River Promenade & Dinner',
                    'detail': 'Thưởng thức bữa tối tinh hoa tại khách sạn hoặc dọc bờ sông Hàn.' if lang == 'vi' else 'Enjoy fine dining in-room or by the Han River.',
                    **({'upsell_service': svc_dining} if svc_dining else {}),
                }
            )
            if is_weekend:
                has_weekend_dragon = True

            slots = [
                {
                    'time': '13:30 – 14:30',
                    'title': 'Đón sân bay & Nhận phòng nghỉ ngơi' if lang == 'vi' else 'Airport Pickup & Check-in',
                    'detail': 'Check-in nhanh từ 14:00, thưởng thức đồ uống chào mừng.' if lang == 'vi' else 'Seamless check-in from 14:00 with welcome drink.',
                    **({'upsell_service': svc_transport} if svc_transport else {}),
                },
                {
                    'time': '16:00 – 18:00',
                    'title': 'Tắm biển Mỹ Khê & Bán đảo Sơn Trà' if lang == 'vi' else 'My Khe Beach & Son Tra Peninsula',
                    'detail': 'Biển Mỹ Khê ngay trước sảnh (1 phút đi bộ), thăm Chùa Linh Ứng ngắm hoàng hôn.' if lang == 'vi' else '1-min walk to My Khe Beach & sunset at Lady Buddha.',
                },
                evening_slot,
            ]
        elif i == 1:
            theme = (
                'Bà Nà Hills – Cầu Vàng • Phố cổ Hội An' if lang == 'vi'
                else ('Ba Na Hills Golden Bridge • Hoi An Ancient Town' if lang == 'en'
                      else ('바나힐 골든브릿지 • 호이안 올드타운' if lang == 'ko' else '巴拿山金桥 • 会安古镇'))
            )
            evening_title = (
                'Cầu Rồng phun lửa (21:00) hoặc Phố đèn lồng Hội An' if (is_weekend and lang == 'vi')
                else ('Phố cổ Hội An & Thả hoa đăng sông Hoài' if lang == 'vi' else 'Hoi An Lantern Night & Riverside Dining')
            )
            if is_weekend:
                has_weekend_dragon = True
            slots = [
                {
                    'time': '07:30 – 14:30',
                    'title': 'Khám phá Sun World Bà Nà Hills & Cầu Vàng' if lang == 'vi' else 'Sun World Ba Na Hills & Golden Bridge',
                    'detail': 'Cách khách sạn ~45 phút đi xe riêng; trải nghiệm khí hậu 4 mùa & Làng Pháp.' if lang == 'vi' else '45-min scenic drive; iconic Golden Bridge & French Village.',
                    **({'upsell_service': svc_transport} if svc_transport else {}),
                },
                {
                    'time': '15:30 – 17:00',
                    'title': 'Thư giãn phục hồi năng lượng tại khách sạn' if lang == 'vi' else 'Afternoon Wellness & Spa Recovery',
                    'detail': 'Tận hưởng liệu trình massage thư giãn sau chuyến đi dài.' if lang == 'vi' else 'Unwind with a rejuvenating spa treatment back at the hotel.',
                    **({'upsell_service': svc_spa} if svc_spa else {}),
                },
                {
                    'time': '18:00 – 21:30',
                    'title': evening_title,
                    'detail': 'Thưởng thức Cao lầu, Cơm gà Hội An hoặc ngắm Cầu Rồng rực rỡ cuối tuần.' if lang == 'vi' else 'Explore glowing lantern streets or catch the weekend Dragon Bridge show.',
                    **({'highlight_badge': 'Có Cầu Rồng 21:00' if lang == 'vi' else 'Dragon Bridge 21:00'} if is_weekend else {}),
                },
            ]
        elif i == num_days - 1:
            theme = (
                'Bình minh Mỹ Khê • Ngũ Hành Sơn & Trả phòng' if lang == 'vi'
                else ('My Khe Sunrise • Marble Mountains & Departure' if lang == 'en'
                      else ('미케 일출 • 오행산 & 체크아웃' if lang == 'ko' else '美溪日出 • 五行山与退房'))
            )
            slots = [
                {
                    'time': '06:00 – 08:30',
                    'title': 'Ngắm bình minh biển Mỹ Khê & Điểm tâm sáng' if lang == 'vi' else 'My Khe Sunrise & Breakfast',
                    'detail': 'Khoảnh khắc bình minh đẹp nhất từ 05:30–06:30 ngay trước khách sạn.' if lang == 'vi' else 'Catch the iconic sunrise right across from the lobby.',
                    **({'upsell_service': svc_dining} if svc_dining else {}),
                },
                {
                    'time': '09:00 – 11:00',
                    'title': 'Ngũ Hành Sơn & Mua đặc sản Chợ Hàn' if lang == 'vi' else 'Marble Mountains & Han Market Souvenirs',
                    'detail': 'Cách khách sạn chỉ 10 phút đi xe, mua quà lưu niệm Đà Nẵng.' if lang == 'vi' else '10 mins away; visit Huyền Không Cave and shop local specialties.',
                },
                {
                    'time': '11:30 – 12:00',
                    'title': 'Trả phòng & Xe tiễn sân bay Đà Nẵng' if lang == 'vi' else 'Check-out & Airport Drop-off',
                    'detail': 'Giờ check-out tiêu chuẩn trước 12:00 (hỗ trợ gửi hành lý miễn phí tại sảnh).' if lang == 'vi' else 'Standard check-out by 12:00 with complimentary luggage storage.',
                    **({'upsell_service': svc_transport} if svc_transport else {}),
                },
            ]
        else:
            theme = (
                'Nghỉ dưỡng trọn vẹn • Spa & Khám phá ẩm thực địa phương' if lang == 'vi'
                else ('Leisure Day • Ocean Spa & Local Food Tour' if lang == 'en'
                      else ('여유로운 휴식 • 스파 & 로컬 미식' if lang == 'ko' else '悠闲度假 • 水疗与地道美食'))
            )
            if is_weekend:
                has_weekend_dragon = True
            slots = [
                {
                    'time': '08:30 – 11:30',
                    'title': 'Bơi thư giãn & Cà phê ngắm biển' if lang == 'vi' else 'Poolside Relaxation & Coastal Coffee',
                    'detail': 'Tận hưởng không gian nghỉ dưỡng và tiện ích tại khách sạn.' if lang == 'vi' else 'Slow morning enjoying hotel pool and beachfront breeze.',
                },
                {
                    'time': '14:30 – 16:30',
                    'title': 'Trải nghiệm Spa & Chăm sóc sức khỏe' if lang == 'vi' else 'Signature Spa & Wellness',
                    'detail': 'Liệu trình thư giãn chuyên sâu giúp tái tạo năng lượng.' if lang == 'vi' else 'Rejuvenating wellness session right inside the hotel.',
                    **({'upsell_service': svc_spa} if svc_spa else {}),
                },
                {
                    'time': '19:00 – 21:30',
                    'title': 'Cầu Rồng phun lửa (21:00) & Chợ đêm Sơn Trà' if (is_weekend and lang == 'vi') else ('Chợ đêm Sơn Trà & Ẩm thực hải sản' if lang == 'vi' else 'Son Tra Night Market & Seafood'),
                    'detail': 'Thưởng thức hải sản tươi sống và không khí đêm sôi động bên bờ sông Hàn.' if lang == 'vi' else 'Fresh coastal seafood and lively night market by the river.',
                    **({'highlight_badge': 'Cuối tuần đặc biệt' if lang == 'vi' else 'Weekend Special'} if is_weekend else {}),
                },
            ]

        days_payload.append({
            'day_number': i + 1,
            'date_display': date_disp,
            'weekday_label': wd_lbl,
            'is_weekend': is_weekend,
            'theme': theme,
            'slots': slots,
        })

    end_d = start_d + timedelta(days=num_days - 1)
    nights_lbl = max(1, num_days - 1)
    if lang == 'en':
        title = f"Da Nang {num_days}D{nights_lbl}N Itinerary ({start_d.strftime('%d/%m')} – {end_d.strftime('%d/%m')})"
    elif lang == 'ko':
        title = f"다낭 {nights_lbl}박 {num_days}일 맞춤 일정 ({start_d.strftime('%d/%m')} – {end_d.strftime('%d/%m')})"
    elif lang == 'zh':
        title = f"岘港 {num_days}天{nights_lbl}晚专属行程 ({start_d.strftime('%d/%m')} – {end_d.strftime('%d/%m')})"
    else:
        title = f"Lịch trình Đà Nẵng {num_days} Ngày {nights_lbl} Đêm ({start_d.strftime('%d/%m')} – {end_d.strftime('%d/%m')})"

    return {
        'title': title,
        'num_days': num_days,
        'is_from_booking': is_from_booking,
        'has_weekend_dragon_bridge': has_weekend_dragon,
        'days': days_payload,
    }


def format_travel_itinerary_reply(itin_data, hotel_context, lang='vi'):
    """Tạo lời dẫn gọn đẹp đi kèm Thẻ Lịch trình nghỉ dưỡng tương tác."""
    h_name = hotel_context.get('hotel_info', {}).get('name', 'Khách Sạn TA Đà Nẵng')
    booking_note_vi = " *(đã đồng bộ đúng theo ngày đặt phòng của Quý khách)*" if itin_data.get('is_from_booking') else ""
    dragon_note_vi = "\n• **Điểm nhấn cuối tuần:** Kỳ nghỉ có rơi vào **Thứ 7 / Chủ Nhật**, em đã ghép sẵn lịch xem **Cầu Rồng phun lửa lúc 21:00**!" if itin_data.get('has_weekend_dragon_bridge') else ""

    if lang == 'en':
        b_note = " *(synced with your reservation dates)*" if itin_data.get('is_from_booking') else ""
        d_note = "\n• **Weekend Highlight:** Your stay includes **Sat/Sun**, so I scheduled the **Dragon Bridge Fire Show (21:00)**!" if itin_data.get('has_weekend_dragon_bridge') else ""
        return (
            f"Here is your personalized **{itin_data['title']}**{b_note} starting from **{h_name}**:{d_note}\n\n"
            "Switch tabs by day below — you can tap **Book Service** right inside each time slot for airport Limousine, Spa, or in-room dining!"
        )
    if lang == 'ko':
        return (
            f"**{h_name}** 출발 기준 맞춤 **{itin_data['title']}**을 준비해 드렸습니다.\n\n"
            "아래 날짜별 탭을 눌러 일정을 확인하시고, 일정에 포함된 공항 리무진·스파·다이닝을 바로 예약해 보세요!"
        )
    if lang == 'zh':
        return (
            f"已为您定制从 **{h_name}** 出发的 **{itin_data['title']}**！\n\n"
            "点击下方每日标签即可查看详细安排，并可一键预订行程中的机场接送、水疗 SPA 与客房餐饮服务！"
        )

    return (
        f"Dạ em đã thiết kế riêng **{itin_data['title']}**{booking_note_vi} xuất phát từ **{h_name}**:{dragon_note_vi}\n\n"
        "Quý khách bấm chọn từng **Ngày** ở thẻ bên dưới để xem chi tiết khung giờ và đặt nhanh xe Limousine, Ocean Spa hoặc ẩm thực ngay trong lịch trình nhé ạ!"
    )


# =============================================================================
# TÍNH NĂNG #5: MULTIMODAL PHOTO UPLOAD & GEMINI VISION ANALYSIS
# =============================================================================

def parse_uploaded_chat_image(image_base64, image_mime=None):
    """
    Giải mã và kiểm tra an toàn ảnh đính kèm từ khung chat (JPEG / PNG / WEBP, <= 4MB).
    Trả về dict `{bytes, base64, mime, ext, content_file}` hoặc `(None, error_msg)`.
    """
    if not image_base64:
        return None, None

    raw = str(image_base64).strip()
    mime = (str(image_mime or '').strip().lower())

    # Hỗ trợ data URL: data:image/jpeg;base64,...
    if raw.startswith('data:'):
        match = re.match(r'^data:(image/[a-zA-Z0-9.+-]+);base64,(.+)$', raw, re.DOTALL)
        if not match:
            return None, 'Định dạng ảnh đính kèm không hợp lệ.'
        mime = match.group(1).lower()
        raw = match.group(2).strip()

    if not mime:
        mime = 'image/jpeg'

    if mime not in ALLOWED_IMAGE_MIMES:
        return None, 'Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WEBP.'

    try:
        decoded = base64.b64decode(raw, validate=True)
    except Exception:
        return None, 'Không thể giải mã dữ liệu hình ảnh.'

    if len(decoded) == 0:
        return None, 'Tệp hình ảnh rỗng.'
    if len(decoded) > MAX_CHAT_IMAGE_BYTES:
        return None, 'Ảnh đính kèm tối đa 4MB. Vui lòng chọn ảnh nhỏ hơn.'

    ext = ALLOWED_IMAGE_MIMES[mime]
    filename = f"ai_chat_{uuid.uuid4().hex[:10]}.{ext}"
    return {
        'bytes': decoded,
        'base64': raw,
        'mime': 'image/jpeg' if mime == 'image/jpg' else mime,
        'ext': ext,
        'filename': filename,
        'content_file': ContentFile(decoded, name=filename),
    }, None


def analyze_image_with_gemini_vision(image_info, message, api_key):
    """
    Phân tích nhanh ảnh hiện trường bằng Gemini Vision để nhận diện:
    - category: 'maintenance' | 'lost_and_found' | 'general'
    - issue_type: 'ac' | 'plumbing' | 'electric' | 'electronics' | 'furniture' | 'other'
    - equipment_name: tên thiết bị / vật phẩm ngắn gọn
    - priority: 'urgent' | 'high' | 'normal'
    - summary: mô tả ngắn 1 câu tiếng Việt để ghi vào phiếu kỹ thuật
    Nếu không có API key hoặc lỗi mạng, trả về None an toàn để rơi về rule-based fallback.
    """
    if not image_info or not api_key:
        return None
    if 'your_gemini_api_key' in api_key.lower() or 'your_api_key' in api_key.lower():
        return None

    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}"
    prompt = (
        "Bạn là hệ thống phân loại ảnh hỗ trợ khách sạn. Hãy xem ảnh khách gửi kèm tin nhắn "
        f'"{(message or "")[:200]}" và CHỈ trả về JSON thuần (không markdown) theo đúng mẫu:\n'
        '{"category":"maintenance|lost_and_found|general",'
        '"issue_type":"ac|plumbing|electric|electronics|furniture|other",'
        '"equipment_name":"tên thiết bị hoặc vật phẩm tiếng Việt ngắn gọn",'
        '"priority":"urgent|high|normal",'
        '"summary":"mô tả hiện trạng trong ảnh bằng 1 câu ngắn tiếng Việt"}'
    )
    payload = {
        'contents': [{
            'role': 'user',
            'parts': [
                {'text': prompt},
                {
                    'inline_data': {
                        'mime_type': image_info['mime'],
                        'data': image_info['base64'],
                    }
                },
            ],
        }],
        'generationConfig': {
            'temperature': 0.2,
            'maxOutputTokens': 250,
            'thinkingConfig': {'thinkingBudget': 0},
        },
    }
    try:
        resp = requests.post(url, json=payload, headers={'Content-Type': 'application/json'}, timeout=8)
        if resp.status_code != 200:
            return None
        data = resp.json()
        text = data.get('candidates', [{}])[0].get('content', {}).get('parts', [{}])[0].get('text', '').strip()
        text = re.sub(r'^```(?:json)?\s*|\s*```$', '', text, flags=re.IGNORECASE).strip()
        parsed = json.loads(text)
        if isinstance(parsed, dict) and parsed.get('category') in ('maintenance', 'lost_and_found', 'general'):
            return parsed
    except Exception as ex:
        logger.warning(f"Gemini Vision triage fallback: {ex}")
    return None

