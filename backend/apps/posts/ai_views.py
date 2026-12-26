"""API AI Biên tập & Soạn bài viết Tin tức / Khuyến mãi chuẩn SEO cho trang Quản lý Bài viết."""
import re
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from utils.gemini_client import call_gemini_json, get_gemini_api_key
from ..bookings.models import Promotion
from ..rooms.models import RoomCategory
from .models import Post, vietnamese_slugify
from .views import IsHotelStaffOrAdmin

CATEGORY_LABELS = dict(Post.CATEGORY_CHOICES)
TONE_LABELS = {
    'luxury': 'sang trọng, tinh tế, đẳng cấp nghỉ dưỡng ven biển',
    'friendly': 'ấm áp, gần gũi, truyền cảm hứng du lịch',
    'promotional': 'cuốn hút, nhấn mạnh ưu đãi và kêu gọi đặt phòng ngay',
    'editorial': 'chuyên nghiệp, giàu thông tin hữu ích dạng cẩm nang',
}
LENGTH_GUIDES = {
    'short': 'ngắn gọn khoảng 250-350 từ, 2 mục H2',
    'medium': 'cân đối khoảng 450-650 từ, 3 mục H2 kèm danh sách gạch đầu dòng',
    'long': 'chuyên sâu chuẩn SEO khoảng 750-1000 từ, 4 mục H2 kèm mẹo hữu ích và trích dẫn',
}


def _sanitize_article_html(html: str) -> str:
    """Loại bỏ script/iframe/event handler để đảm bảo an toàn khi chèn vào ReactQuill."""
    if not html:
        return ''
    cleaned = re.sub(r'<(script|style|iframe|object|embed)[^>]*>.*?</\1>', '', html, flags=re.IGNORECASE | re.DOTALL)
    cleaned = re.sub(r'\son\w+\s*=\s*(?:"[^"]*"|\'[^\']*\'|[^\s>]+)', '', cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r'javascript:', '', cleaned, flags=re.IGNORECASE)
    return cleaned.strip()


def _fallback_article(topic: str, category: str, hotel_rooms: list[str], active_promos: list[str]) -> dict:
    cat_label = CATEGORY_LABELS.get(category, 'Khách sạn')
    title = topic.strip()
    if len(title) < 25:
        title = f"{title} — Trải nghiệm nghỉ dưỡng đẳng cấp tại Khách Sạn TA Đà Nẵng"
    title = title[:160]
    slug = vietnamese_slugify(title) or 'bai-viet-khach-san-ta'
    summary = (
        f"Khám phá {topic.strip()} tại Khách Sạn TA Đà Nẵng — điểm dừng chân lý tưởng với không gian tinh tế, "
        f"dịch vụ tận tâm 24/7 và nhiều ưu đãi hấp dẫn dành riêng cho du khách."
    )

    rooms_html = ''.join(f'<li><strong>{r}</strong>: Thiết kế hiện đại, đầy đủ tiện nghi cao cấp.</li>' for r in hotel_rooms[:4])
    promos_html = (
        '<h2>Ưu đãi đang áp dụng</h2><ul>'
        + ''.join(f'<li>{p}</li>' for p in active_promos[:3])
        + '</ul>'
    ) if active_promos else ''

    content_html = (
        f"<p>Chào mừng Quý khách đến với chuyên mục <strong>{cat_label}</strong> của <strong>Khách Sạn TA Đà Nẵng</strong>. "
        f"Trong bài viết hôm nay, hãy cùng chúng tôi điểm qua những thông tin nổi bật xoay quanh chủ đề <em>{topic.strip()}</em>.</p>"
        f"<h2>Điểm nhấn nổi bật không thể bỏ lỡ</h2>"
        f"<p>Tại Khách Sạn TA Đà Nẵng, mọi chi tiết từ không gian nghỉ dưỡng, ẩm thực tinh tế đến dịch vụ đưa đón sân bay đều được chăm chút tỉ mỉ "
        f"nhằm mang lại hành trình trọn vẹn nhất cho cả du khách nghỉ dưỡng lẫn đoàn công tác.</p>"
        + (f"<h2>Các hạng phòng được yêu thích</h2><ul>{rooms_html}</ul>" if rooms_html else '')
        + promos_html
        + "<blockquote>“Mỗi kỳ nghỉ tại Khách Sạn TA Đà Nẵng là một kỷ niệm đáng nhớ với dịch vụ tận tâm 24/7.”</blockquote>"
        + "<h2>Liên hệ đặt phòng &amp; tư vấn ngay</h2>"
        + "<p>Quý khách có thể đặt phòng trực tiếp trên website để nhận giá tốt nhất, tích điểm thành viên TA Club hoặc liên hệ bộ phận Lễ tân 24/7 để được hỗ trợ lịch trình chi tiết.</p>"
    )

    return {
        'title': title,
        'slug': slug,
        'summary': summary,
        'content_html': content_html,
        'seo_keywords': ['Khách Sạn TA Đà Nẵng', cat_label, 'đặt phòng Đà Nẵng'],
    }


class PostAiGenerateView(APIView):
    """
    POST /api/posts/ai-generate/
    Nhận ý tưởng ngắn gọn + chuyên mục + giọng văn -> AI sinh Tiêu đề, Slug SEO, Tóm tắt và Nội dung HTML đẹp cho Quill.
    """
    permission_classes = [IsHotelStaffOrAdmin]

    def post(self, request):
        topic = (request.data.get('topic') or '').strip()
        if len(topic) < 4:
            return Response(
                {'success': False, 'message': 'Vui lòng nhập chủ đề hoặc vài ý chính (tối thiểu 4 ký tự) để AI viết bài.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        category = (request.data.get('category') or 'du_lich').strip()
        if category not in CATEGORY_LABELS:
            category = 'du_lich'

        tone = (request.data.get('tone') or 'luxury').strip().lower()
        if tone not in TONE_LABELS:
            tone = 'luxury'

        length = (request.data.get('length') or 'medium').strip().lower()
        if length not in LENGTH_GUIDES:
            length = 'medium'

        # Lấy ngữ cảnh thật từ DB (hạng phòng + mã KM đang chạy) để bài viết chân thực
        hotel_rooms = list(RoomCategory.objects.values_list('name', flat=True)[:6])
        now = timezone.now()
        active_promos = [
            f"Mã {p.code} ({p.name})"
            for p in Promotion.objects.filter(is_active=True, valid_from__lte=now, valid_to__gte=now)[:4]
        ]

        api_key = get_gemini_api_key()
        if api_key:
            context_lines = [
                'Thương hiệu: Khách Sạn TA Đà Nẵng (3 sao chuẩn nghỉ dưỡng ven biển, có Ocean Spa, Nhà hàng Ẩm thực, Xe đưa đón sân bay, Dịch vụ đặt đoàn M.I.C.E).',
            ]
            if hotel_rooms:
                context_lines.append('Các hạng phòng hiện có: ' + ', '.join(hotel_rooms))
            if active_promos and category in ('khuyen_mai', 'su_kien', 'khach_san'):
                context_lines.append('Ưu đãi đang hoạt động: ' + '; '.join(active_promos))

            prompt = (
                'Bạn là Biên tập viên Marketing & SEO chuyên nghiệp cho ngành khách sạn.\n'
                + '\n'.join(context_lines)
                + f'\n\nHãy viết một bài đăng website tiếng Việt chuẩn SEO cho chuyên mục "{CATEGORY_LABELS[category]}" dựa trên yêu cầu:\n'
                f'- Ý tưởng / Chủ đề: "{topic[:600]}"\n'
                f'- Giọng văn: {TONE_LABELS[tone]}\n'
                f'- Độ dài: {LENGTH_GUIDES[length]}\n\n'
                'Quy tắc HTML cho trường content_html (tương thích hoàn toàn với trình soạn thảo Quill):\n'
                '- Chỉ sử dụng các thẻ HTML sạch: <h2>, <h3>, <p>, <strong>, <em>, <ul>, <ol>, <li>, <blockquote>.\n'
                '- KHÔNG dùng <html>, <body>, <style>, <script>, markdown ``` hay thuộc tính style inline phức tạp.\n'
                '- Kết bài có lời kêu gọi đặt phòng / liên hệ tinh tế.\n'
                'Trả về DUY NHẤT JSON hợp lệ:\n'
                '{"title": "Tiêu đề hấp dẫn chuẩn SEO (50-90 ký tự)", "summary": "Đoạn tóm tắt cuốn hút 2 câu (140-220 ký tự)", "content_html": "<h2>...</h2><p>...</p>", "seo_keywords": ["từ khóa 1", "từ khóa 2", "từ khóa 3", "từ khóa 4"]}'
            )
            parsed, model_or_err = call_gemini_json([{'text': prompt}], api_key=api_key, max_tokens=2800, temperature=0.65, timeout=28)
            if parsed and (parsed.get('title') or '').strip() and (parsed.get('content_html') or '').strip():
                title = str(parsed['title']).strip()[:240]
                return Response(
                    {
                        'success': True,
                        'engine': 'gemini',
                        'model': model_or_err,
                        'title': title,
                        'slug': vietnamese_slugify(title) or 'bai-viet-khach-san-ta',
                        'summary': str(parsed.get('summary') or '').strip()[:500],
                        'content_html': _sanitize_article_html(str(parsed['content_html'])),
                        'seo_keywords': [str(k).strip()[:50] for k in (parsed.get('seo_keywords') or []) if str(k).strip()][:6],
                    },
                    status=status.HTTP_200_OK,
                )

        fb = _fallback_article(topic, category, hotel_rooms, active_promos)
        return Response(
            {
                'success': True,
                'engine': 'heuristic',
                'model': '',
                **fb,
            },
            status=status.HTTP_200_OK,
        )

