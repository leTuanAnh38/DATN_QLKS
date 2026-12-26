"""API AI hỗ trợ Đánh giá khách hàng:
1. ReviewAiReplySuggestView: Admin bấm 1 nút để AI soạn phản hồi lịch sự (đúng ngôn ngữ khách viết).
2. ReviewAiSummaryView: AI tổng hợp điểm khen / điểm cần cải thiện cho Admin và box tóm tắt trên trang chi tiết phòng khách hàng.
"""
import re
from django.core.cache import cache
from django.db.models import Avg
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from utils.gemini_client import call_gemini_json, get_gemini_api_key
from .models import Review
from .views import IsStaffOrAdminUser


def _detect_review_lang(text: str) -> str:
    s = (text or '').strip()
    if not s:
        return 'vi'
    if re.search(r'[\uac00-\ud7af]', s):
        return 'ko'
    if re.search(r'[\u3040-\u30ff]', s):
        return 'ja'
    if re.search(r'[\u4e00-\u9fff]', s):
        return 'zh'
    vi_chars = re.search(r'[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]', s.lower())
    if vi_chars:
        return 'vi'
    if re.search(r'\b(the|room|hotel|clean|staff|great|good|bad|stay|breakfast|view|service|nice)\b', s.lower()):
        return 'en'
    return 'vi'


def _fallback_reply(review: Review, tone: str = 'professional') -> tuple[str, str]:
    lang = _detect_review_lang(review.comment or '')
    guest_name = (review.guest.get_full_name().strip() or review.guest.username) if review.guest else 'Quý khách'
    room_name = review.room_category.name if review.room_category else 'khách sạn'
    rating = float(review.overall_rating or 5.0)

    scores = {
        'vệ sinh phòng': review.cleanliness_score,
        'chất lượng dịch vụ': review.service_score,
        'vị trí': review.location_score,
        'giá trị trải nghiệm': review.value_score,
    }
    lowest_area = min(scores, key=scores.get)
    highest_area = max(scores, key=scores.get)

    if lang == 'en':
        if rating >= 4.0:
            reply = (
                f"Dear {guest_name}, thank you sincerely for your wonderful {rating:g}/5 review of your stay in our {room_name} at TA Da Nang Hotel. "
                f"We are delighted that you enjoyed your experience and truly look forward to welcoming you back soon!"
            )
        else:
            reply = (
                f"Dear {guest_name}, thank you for sharing your candid feedback regarding your stay in our {room_name}. "
                f"We sincerely apologize for not fully meeting your expectations. Our management team has noted your comments to improve immediately, "
                f"and we hope to have the opportunity to serve you better on your next visit to Da Nang."
            )
        return reply, 'en'

    if rating >= 4.0:
        opening = (
            f"Kính chào {guest_name}, Khách Sạn TA Đà Nẵng vô cùng vui mừng và chân thành cảm ơn Quý khách đã dành thời gian chia sẻ đánh giá {rating:g}/5 sao cho hạng phòng {room_name}."
            if tone != 'warm'
            else f"Chào anh/chị {guest_name}, Khách Sạn TA Đà Nẵng cảm ơn anh/chị rất nhiều vì đã gửi tặng đánh giá {rating:g}/5 sao cho kỳ nghỉ tại phòng {room_name}!"
        )
        return (
            f"{opening} Sự hài lòng của Quý khách về {highest_area} là nguồn động lực to lớn cho đội ngũ nhân viên. "
            f"Rất mong được tiếp tục chào đón Quý khách quay trở lại Đà Nẵng trong thời gian gần nhất!"
        ), 'vi'

    return (
        f"Kính chào {guest_name}, Khách Sạn TA Đà Nẵng chân thành cảm ơn Quý khách đã đóng góp ý kiến thẳng thắn về kỳ nghỉ tại hạng phòng {room_name}. "
        f"Chúng tôi thành thật xin lỗi vì trải nghiệm liên quan đến {lowest_area} chưa trọn vẹn như mong đợi. "
        f"Ban Quản lý đã tiếp nhận và trực tiếp làm việc với bộ phận liên quan để khắc phục ngay lập tức. Rất mong có cơ hội phục vụ Quý khách chu đáo hơn trong lần ghé thăm tới."
    ), 'vi'


def _fallback_summary(reviews_qs, room_category_name: str = '') -> dict:
    reviews_list = list(reviews_qs[:50])
    total = len(reviews_list)
    if total == 0:
        return {
            'total_reviews': 0,
            'average_rating': 0.0,
            'sentiment_label': 'Chưa có dữ liệu',
            'headline': 'Chưa có đánh giá nào để tổng hợp',
            'summary': 'Khi khách hàng trả phòng và gửi đánh giá, hệ thống AI sẽ tự động phân tích điểm mạnh và góp ý nổi bật tại đây.',
            'highlights': [],
            'improvements': [],
            'sub_scores': {'cleanliness': 0, 'service': 0, 'location': 0, 'value': 0},
        }

    avg_overall = round(sum(float(r.overall_rating or 0) for r in reviews_list) / total, 1)
    sub = {
        'cleanliness': round(sum(int(r.cleanliness_score or 0) for r in reviews_list) / total, 1),
        'service': round(sum(int(r.service_score or 0) for r in reviews_list) / total, 1),
        'location': round(sum(int(r.location_score or 0) for r in reviews_list) / total, 1),
        'value': round(sum(int(r.value_score or 0) for r in reviews_list) / total, 1),
    }

    labels = {
        'cleanliness': 'Vệ sinh phòng ốc sạch sẽ, gọn gàng',
        'service': 'Thái độ phục vụ và hỗ trợ của nhân viên nhiệt tình',
        'location': 'Vị trí thuận tiện di chuyển tham quan Đà Nẵng',
        'value': 'Chất lượng xứng đáng với mức giá lưu trú',
    }
    improve_labels = {
        'cleanliness': 'Kiểm tra kỹ hơn khâu vệ sinh buồng phòng trước khi giao phòng',
        'service': 'Rút ngắn thời gian phản hồi và nâng cao tốc độ hỗ trợ khách',
        'location': 'Cung cấp thêm hướng dẫn di chuyển & dịch vụ đưa đón thuận tiện hơn',
        'value': 'Bổ sung thêm tiện ích đi kèm hoặc gói ưu đãi để tăng giá trị trải nghiệm',
    }

    sorted_dims = sorted(sub.items(), key=lambda kv: kv[1], reverse=True)
    highlights = [f"{labels[k]} ({v}/5)" for k, v in sorted_dims if v >= 4.0][:3]
    improvements = [f"{improve_labels[k]} ({v}/5)" for k, v in reversed(sorted_dims) if v < 4.5][:2]
    low_count = sum(1 for r in reviews_list if float(r.overall_rating or 5) <= 3.0)
    if low_count > 0 and not improvements:
        improvements.append(f"Có {low_count} đánh giá từ 3 sao trở xuống cần lễ tân rà soát và chăm sóc lại")

    if avg_overall >= 4.5:
        sentiment = 'Rất tích cực'
    elif avg_overall >= 4.0:
        sentiment = 'Tích cực'
    elif avg_overall >= 3.0:
        sentiment = 'Trung bình'
    else:
        sentiment = 'Cần cải thiện gấp'

    scope_text = f"hạng phòng {room_category_name}" if room_category_name else "toàn khách sạn"
    top_dim_label = labels[sorted_dims[0][0]]
    return {
        'total_reviews': total,
        'average_rating': avg_overall,
        'sentiment_label': sentiment,
        'headline': f"{sentiment} ({avg_overall}/5 từ {total} đánh giá) — Nổi bật ở {sorted_dims[0][1]}/5 điểm",
        'summary': (
            f"Tổng hợp từ {total} đánh giá thực tế của {scope_text}, mức độ hài lòng đạt {avg_overall}/5 sao. "
            f"Điểm được khách khen nhiều nhất là {top_dim_label.lower()}."
        ),
        'highlights': highlights,
        'improvements': improvements,
        'sub_scores': sub,
    }


class ReviewAiReplySuggestView(APIView):
    """
    POST /api/reviews/<pk>/ai-suggest-reply/
    Soạn sẵn câu phản hồi đánh giá cho nhân viên/quản lý bằng Gemini AI.
    """
    permission_classes = [IsStaffOrAdminUser]

    def post(self, request, pk):
        review = Review.objects.select_related('guest', 'room_category', 'booking').filter(pk=pk).first()
        if not review:
            return Response(
                {'success': False, 'message': 'Không tìm thấy đánh giá cần soạn phản hồi.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        tone = (request.data.get('tone') or 'professional').strip().lower()
        if tone not in ('professional', 'warm', 'apologetic'):
            tone = 'professional'

        tone_desc = {
            'professional': 'lịch sự, chuyên nghiệp, chuẩn khách sạn 3-5 sao',
            'warm': 'ấm áp, gần gũi, thân thiện nhưng vẫn trang trọng',
            'apologetic': 'chân thành xin lỗi, cầu thị, cam kết khắc phục cụ thể và mời khách quay lại',
        }[tone]

        guest_name = (review.guest.get_full_name().strip() or review.guest.username) if review.guest else 'Quý khách'
        room_name = review.room_category.name if review.room_category else 'Khách Sạn TA Đà Nẵng'
        detected_lang = _detect_review_lang(review.comment or '')

        api_key = get_gemini_api_key()
        if api_key:
            prompt = (
                'Bạn là Quản lý Chăm sóc Khách hàng của Khách Sạn TA Đà Nẵng.\n'
                'Hãy viết MỘT câu phản hồi (khoảng 2-4 câu, súc tích, không sáo rỗng, không dùng markdown hay dấu ngoặc kép thừa) '
                'cho đánh giá sau của khách hàng:\n'
                f'- Tên khách: {guest_name}\n'
                f'- Hạng phòng: {room_name}\n'
                f'- Điểm tổng: {review.overall_rating}/5 (Vệ sinh: {review.cleanliness_score}, Dịch vụ: {review.service_score}, Vị trí: {review.location_score}, Giá trị: {review.value_score})\n'
                f'- Bình luận khách viết: "{review.comment or "(Khách chỉ chấm sao, không viết chữ)"}"\n'
                f'- Giọng điệu yêu cầu: {tone_desc}\n'
                'Quy tắc:\n'
                '1. Phản hồi BẰNG ĐÚNG NGÔN NGỮ mà khách đã viết bình luận (nếu khách viết tiếng Anh/Hàn/Trung/Nhật thì trả lời bằng ngôn ngữ đó; nếu bình luận trống hoặc tiếng Việt thì trả lời tiếng Việt).\n'
                '2. Nếu khách khen, cảm ơn đúng ý khách nhắc tới. Nếu khách góp ý/chê, xin lỗi chân thành đúng vấn đề khách nêu và cam kết cải thiện.\n'
                '3. Trả về DUY NHẤT JSON: {"detected_lang": "vi|en|ko|zh|ja", "suggested_reply": "..."}'
            )
            parsed, model_or_err = call_gemini_json([{'text': prompt}], api_key=api_key, max_tokens=500, temperature=0.45, timeout=18)
            if parsed and (parsed.get('suggested_reply') or '').strip():
                return Response(
                    {
                        'success': True,
                        'engine': 'gemini',
                        'model': model_or_err,
                        'detected_lang': (parsed.get('detected_lang') or detected_lang).strip()[:10],
                        'suggested_reply': str(parsed['suggested_reply']).strip(),
                    },
                    status=status.HTTP_200_OK,
                )

        fallback_text, lang_code = _fallback_reply(review, tone=tone)
        return Response(
            {
                'success': True,
                'engine': 'heuristic',
                'model': '',
                'detected_lang': lang_code,
                'suggested_reply': fallback_text,
            },
            status=status.HTTP_200_OK,
        )


class ReviewAiSummaryView(APIView):
    """
    GET /api/reviews/ai-summary/?room_category=<id_or_slug>&refresh=1
    AI tổng hợp điểm khen, điểm cần cải thiện và tóm tắt đánh giá cho Admin & trang chi tiết phòng khách hàng.
    """
    permission_classes = [AllowAny]

    def get(self, request):
        category_param = (request.query_params.get('room_category') or request.query_params.get('category') or '').strip()
        force_refresh = str(request.query_params.get('refresh', '')).lower() in ('1', 'true', 'yes')

        qs = Review.objects.select_related('room_category').filter(is_visible=True).order_by('-created_at')
        room_category_name = ''
        if category_param:
            if category_param.isdigit():
                qs = qs.filter(room_category_id=int(category_param))
            else:
                qs = qs.filter(room_category__slug=category_param)

        total_count = qs.count()
        latest_rev = qs.first()
        if latest_rev and category_param and latest_rev.room_category:
            room_category_name = latest_rev.room_category.name

        if total_count == 0:
            data = _fallback_summary(qs, room_category_name=room_category_name)
            return Response({'success': True, 'engine': 'heuristic', 'cached': False, **data}, status=status.HTTP_200_OK)

        latest_ts = int(latest_rev.updated_at.timestamp()) if latest_rev and latest_rev.updated_at else 0
        cache_key = f"review_ai_summary:{category_param or 'all'}:{total_count}:{latest_ts}"

        is_staff = bool(
            request.user and request.user.is_authenticated and (
                request.user.is_superuser or getattr(request.user, 'role', '') in ['admin', 'owner', 'manager', 'receptionist']
            )
        )
        if not (force_refresh and is_staff):
            cached_payload = cache.get(cache_key)
            if cached_payload:
                return Response({**cached_payload, 'cached': True}, status=status.HTTP_200_OK)

        fallback_data = _fallback_summary(qs, room_category_name=room_category_name)
        api_key = get_gemini_api_key()
        engine = 'heuristic'
        model_used = ''
        result_data = fallback_data

        if api_key:
            sample_reviews = list(qs[:35])
            lines = []
            for idx, r in enumerate(sample_reviews, start=1):
                cat = r.room_category.name if r.room_category else ''
                cmt = (r.comment or '').strip().replace('\n', ' ')[:240]
                lines.append(
                    f"{idx}. [{r.overall_rating}/5 | Vệ sinh:{r.cleanliness_score}, DV:{r.service_score}, Vị trí:{r.location_score}, Giá trị:{r.value_score} | {cat}] {cmt or '(chỉ chấm sao)'}"
                )

            scope_label = f"hạng phòng {room_category_name}" if room_category_name else "Khách Sạn TA Đà Nẵng"
            prompt = (
                f"Bạn là chuyên gia phân tích trải nghiệm khách hàng khách sạn. Hãy phân tích danh sách {len(sample_reviews)} đánh giá thực tế sau của {scope_label} "
                f"(điểm TB {fallback_data['average_rating']}/5 trên tổng {total_count} đánh giá):\n"
                + "\n".join(lines)
                + "\n\nTrả về DUY NHẤT JSON tiếng Việt chuẩn xác, trung thực theo dữ liệu (không bịa chi tiết khách không nhắc tới):\n"
                '{"sentiment_label": "Rất tích cực|Tích cực|Trung bình|Cần cải thiện", '
                '"headline": "1 câu tiêu đề tóm tắt ngắn gọn tối đa 18 từ", '
                '"summary": "2-3 câu tóm tắt khách quan tổng thể trải nghiệm khách đã ở", '
                '"highlights": ["tối đa 3 điểm khách khen nổi bật nhất, mỗi ý ngắn gọn"], '
                '"improvements": ["tối đa 2 điểm khách góp ý hoặc có thể nâng cấp tốt hơn; nếu mọi đánh giá đều khen tuyệt đối thì để mảng rỗng []"]}'
            )
            parsed, model_or_err = call_gemini_json([{'text': prompt}], api_key=api_key, max_tokens=700, temperature=0.25, timeout=20)
            if parsed and (parsed.get('summary') or '').strip():
                engine = 'gemini'
                model_used = model_or_err or ''
                result_data = {
                    'total_reviews': total_count,
                    'average_rating': fallback_data['average_rating'],
                    'sentiment_label': str(parsed.get('sentiment_label') or fallback_data['sentiment_label']).strip()[:40],
                    'headline': str(parsed.get('headline') or fallback_data['headline']).strip()[:180],
                    'summary': str(parsed.get('summary') or fallback_data['summary']).strip()[:600],
                    'highlights': [str(x).strip()[:140] for x in (parsed.get('highlights') or []) if str(x).strip()][:4],
                    'improvements': [str(x).strip()[:140] for x in (parsed.get('improvements') or []) if str(x).strip()][:3],
                    'sub_scores': fallback_data['sub_scores'],
                }

        payload = {
            'success': True,
            'engine': engine,
            'model': model_used,
            'cached': False,
            **result_data,
        }
        cache.set(cache_key, payload, timeout=600)
        return Response(payload, status=status.HTTP_200_OK)

