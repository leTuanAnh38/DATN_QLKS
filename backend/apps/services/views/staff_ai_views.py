"""API trợ lý AI hiện trường cho nhân viên khách sạn:
1. StaffAiPhotoAnalyzeView: Phân tích ảnh chụp bằng Gemini Vision để tự điền phiếu Bảo trì hoặc Đồ thất lạc.
2. StaffAiTranslateView: Dịch nhanh câu giao tiếp nghiệp vụ khách sạn sang Anh / Hàn / Trung / Nhật chuẩn lễ tân.
"""
import base64
import json
import logging
import os
import re
import requests
from django.conf import settings
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

logger = logging.getLogger(__name__)

ALLOWED_STAFF_ROLES = {
    'admin', 'owner', 'manager', 'receptionist', 'cashier',
    'housekeeper', 'service_staff', 'technician',
}
ALLOWED_IMAGE_MIMES = {'image/jpeg', 'image/jpg', 'image/png', 'image/webp'}
MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5MB
ALLOWED_AUDIO_MIMES = {
    'audio/m4a', 'audio/x-m4a', 'audio/mp4', 'audio/aac',
    'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav',
    'audio/webm', 'audio/ogg', 'audio/3gpp',
}
MAX_AUDIO_BYTES = 8 * 1024 * 1024  # 8MB

VALID_ISSUE_TYPES = {'ac', 'plumbing', 'electric', 'electronics', 'furniture', 'other'}
VALID_PRIORITIES = {'urgent', 'high', 'normal'}
VALID_LF_CATEGORIES = {'electronics', 'valuable', 'documents', 'clothing', 'accessories', 'other'}
SUPPORTED_LANGS = {
    'en': ('English', 'tiếng Anh lịch sự chuẩn khách sạn'),
    'ko': ('한국어 (Korean)', 'tiếng Hàn có kính ngữ chuẩn khách sạn (존댓말 - 합쇼체/해요체)'),
    'zh': ('中文 (Chinese)', 'tiếng Trung giản thể lịch sự dùng kính ngữ 您'),
    'ja': ('日本語 (Japanese)', 'tiếng Nhật có kính ngữ lịch sự chuẩn khách sạn (丁寧語/敬語)'),
    'vi': ('Tiếng Việt', 'tiếng Việt lịch sự chuẩn lễ tân khách sạn'),
}

GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash']


def _is_hotel_staff(user):
    if not user or not user.is_authenticated:
        return False
    if getattr(user, 'is_superuser', False) or getattr(user, 'is_staff', False):
        return True
    return (getattr(user, 'role', '') or '').lower() in ALLOWED_STAFF_ROLES


def _get_gemini_api_key():
    key = (getattr(settings, 'GEMINI_API_KEY', None) or os.environ.get('GEMINI_API_KEY') or '').strip()
    if not key or 'your_gemini_api_key' in key.lower() or 'your_api_key' in key.lower():
        return ''
    return key


def _call_gemini_json(parts, api_key, max_tokens=400, timeout=14):
    """Gọi Gemini REST API với fallback model tự động và tách JSON an toàn."""
    payload = {
        'contents': [{'role': 'user', 'parts': parts}],
        'generationConfig': {
            'temperature': 0.2,
            'maxOutputTokens': max_tokens,
            'responseMimeType': 'application/json',
            'thinkingConfig': {'thinkingBudget': 0},
        },
    }
    last_err = None
    for model_name in GEMINI_MODELS:
        url = f'https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={api_key}'
        try:
            resp = requests.post(url, json=payload, headers={'Content-Type': 'application/json'}, timeout=timeout)
            if resp.status_code != 200:
                last_err = f'HTTP {resp.status_code}'
                # Fallback nếu responseMimeType/thinkingConfig không tương thích trên model cũ
                if resp.status_code == 400 and model_name != GEMINI_MODELS[0]:
                    fallback_payload = {
                        'contents': payload['contents'],
                        'generationConfig': {'temperature': 0.2, 'maxOutputTokens': max_tokens},
                    }
                    resp = requests.post(
                        url, json=fallback_payload, headers={'Content-Type': 'application/json'}, timeout=timeout
                    )
                if resp.status_code != 200:
                    continue
            data = resp.json()
            candidates = data.get('candidates') or []
            if not candidates:
                continue
            text = (candidates[0].get('content', {}).get('parts') or [{}])[0].get('text', '').strip()
            if not text:
                continue
            cleaned = re.sub(r'^```(?:json)?\s*|\s*```$', '', text, flags=re.IGNORECASE).strip()
            parsed = json.loads(cleaned)
            if isinstance(parsed, dict):
                return parsed, model_name
        except Exception as exc:
            last_err = str(exc)
            logger.warning('Staff AI Gemini call failed (%s): %s', model_name, exc)
    return None, last_err


def _extract_image_payload(request):
    """Nhận ảnh từ `image_base64` (JSON) hoặc `image` (multipart file)."""
    uploaded = request.FILES.get('image')
    if uploaded:
        raw_bytes = uploaded.read()
        if not raw_bytes:
            return None, 'Tệp hình ảnh rỗng.'
        if len(raw_bytes) > MAX_IMAGE_BYTES:
            return None, 'Ảnh tối đa 5MB. Vui lòng chọn ảnh nhẹ hơn.'
        mime = (getattr(uploaded, 'content_type', '') or 'image/jpeg').lower()
        if mime not in ALLOWED_IMAGE_MIMES:
            mime = 'image/jpeg'
        return {
            'mime': 'image/jpeg' if mime == 'image/jpg' else mime,
            'base64': base64.b64encode(raw_bytes).decode('utf-8'),
        }, None

    raw_b64 = str(request.data.get('image_base64') or '').strip()
    mime = str(request.data.get('image_mime') or '').strip().lower()
    if not raw_b64:
        return None, 'Vui lòng chụp hoặc chọn 1 tấm ảnh để AI phân tích.'

    if raw_b64.startswith('data:'):
        match = re.match(r'^data:(image/[a-zA-Z0-9.+-]+);base64,(.+)$', raw_b64, re.DOTALL)
        if not match:
            return None, 'Định dạng dữ liệu ảnh không hợp lệ.'
        mime = match.group(1).lower()
        raw_b64 = match.group(2).strip()

    if not mime:
        mime = 'image/jpeg'
    if mime not in ALLOWED_IMAGE_MIMES:
        return None, 'Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WEBP.'

    try:
        decoded = base64.b64decode(raw_b64, validate=True)
    except Exception:
        return None, 'Không thể giải mã dữ liệu ảnh base64.'

    if not decoded:
        return None, 'Dữ liệu ảnh rỗng.'
    if len(decoded) > MAX_IMAGE_BYTES:
        return None, 'Ảnh tối đa 5MB. Vui lòng chọn ảnh nhẹ hơn.'

    return {
        'mime': 'image/jpeg' if mime == 'image/jpg' else mime,
        'base64': raw_b64,
    }, None


class StaffAiPhotoAnalyzeView(APIView):
    """Phân tích ảnh hiện trường cho nhân viên (Báo hỏng Kỹ thuật / Khai báo Đồ thất lạc)."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not _is_hotel_staff(request.user):
            return Response(
                {'success': False, 'message': 'Chỉ nhân viên khách sạn mới có quyền sử dụng công cụ này.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        mode = str(request.data.get('mode') or '').strip().lower()
        if mode not in ('maintenance', 'lost_found'):
            return Response(
                {'success': False, 'message': 'Chế độ phân tích phải là "maintenance" hoặc "lost_found".'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        image_info, err = _extract_image_payload(request)
        if err:
            return Response({'success': False, 'message': err}, status=status.HTTP_400_BAD_REQUEST)

        api_key = _get_gemini_api_key()
        if not api_key:
            return Response(
                {
                    'success': False,
                    'message': 'Hệ thống chưa cấu hình GEMINI_API_KEY để phân tích ảnh.',
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        hint = str(request.data.get('hint') or '').strip()[:200]
        if mode == 'maintenance':
            prompt = (
                'Bạn là kỹ sư trưởng bảo trì khách sạn 4 sao tại Việt Nam. '
                'Hãy quan sát ảnh hiện trường sự cố phòng khách sạn'
                + (f' (ghi chú thêm: "{hint}")' if hint else '')
                + ' và CHỈ trả về JSON thuần đúng cấu trúc sau:\n'
                '{'
                '"issue_type":"ac|plumbing|electric|electronics|furniture|other",'
                '"equipment_name":"Tên thiết bị ngắn gọn bằng tiếng Việt (vd: Điều hòa treo tường, Vòi sen tắm đứng, Khóa thẻ từ)",'
                '"priority":"urgent|high|normal",'
                '"description":"Mô tả hiện tượng hư hỏng cụ thể, rõ ràng bằng tiếng Việt trong 1-2 câu để kỹ thuật viên mang đúng dụng cụ lên sửa",'
                '"parts_replaced":"Gợi ý ngắn gọn các phụ tùng, vật tư hoặc dụng cụ kỹ thuật viên cần mang theo lên phòng (vd: Gioăng cao su, keo non, mỏ lết; hoặc 4 pin AA, tua vít)"'
                '}\n'
                'Quy tắc: rò rỉ nước/chập điện/khóa cửa không mở được/máy lạnh chảy nước nặng => priority="urgent"; '
                'hỏng TV/đèn/vòi nhỏ => priority="high"; trầy xước/bong sơn/lỗi nhẹ => priority="normal".'
            )
        else:
            prompt = (
                'Bạn là nhân viên quản lý kho Đồ Thất Lạc (Lost & Found) khách sạn 4 sao tại Việt Nam. '
                'Hãy quan sát ảnh vật phẩm khách bỏ quên'
                + (f' (ghi chú thêm: "{hint}")' if hint else '')
                + ' và CHỈ trả về JSON thuần đúng cấu trúc sau:\n'
                '{'
                '"category":"electronics|valuable|documents|clothing|accessories|other",'
                '"item_name":"Tên vật phẩm cụ thể ngắn gọn bằng tiếng Việt (vd: Tai nghe không dây AirPods, Ví da nam màu nâu, Sạc laptop USB-C)",'
                '"description":"Mô tả đặc điểm nhận dạng chi tiết bằng tiếng Việt (màu sắc, chất liệu, nhãn hiệu nếu thấy, phụ kiện/ốp đi kèm, tình trạng) trong 1-2 câu để Lễ tân đối chiếu xác minh chính chủ"'
                '}\n'
                'Quy tắc category: điện thoại/laptop/tai nghe/sạc/máy ảnh => electronics; '
                'ví/tiền/đồng hồ/trang sức => valuable; CCCD/hộ chiếu/thẻ ngân hàng/hồ sơ => documents; '
                'quần áo/giày dép/túi xách/balo => clothing; kính mắt/mũ/mỹ phẩm/ô dù => accessories; còn lại => other.'
            )

        parts = [
            {'text': prompt},
            {'inline_data': {'mime_type': image_info['mime'], 'data': image_info['base64']}},
        ]
        parsed, model_or_err = _call_gemini_json(parts, api_key, max_tokens=360, timeout=15)
        if not parsed:
            return Response(
                {
                    'success': False,
                    'message': 'AI tạm thời chưa phân tích được ảnh này. Bạn vui lòng nhập tay giúp nhé!',
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )

        if mode == 'maintenance':
            raw_type = str(parsed.get('issue_type') or 'other').strip().lower()
            raw_prio = str(parsed.get('priority') or 'normal').strip().lower()
            result = {
                'issue_type': raw_type if raw_type in VALID_ISSUE_TYPES else 'other',
                'equipment_name': str(parsed.get('equipment_name') or 'Thiết bị buồng phòng').strip()[:120],
                'priority': raw_prio if raw_prio in VALID_PRIORITIES else 'normal',
                'description': str(parsed.get('description') or '').strip()[:500],
                'parts_replaced': str(parsed.get('parts_replaced') or '').strip()[:250],
            }
        else:
            raw_cat = str(parsed.get('category') or 'other').strip().lower()
            result = {
                'category': raw_cat if raw_cat in VALID_LF_CATEGORIES else 'other',
                'item_name': str(parsed.get('item_name') or 'Vật phẩm khách bỏ quên').strip()[:120],
                'description': str(parsed.get('description') or '').strip()[:500],
            }

        return Response(
            {'success': True, 'mode': mode, 'model': model_or_err, 'data': result},
            status=status.HTTP_200_OK,
        )


class StaffAiTranslateView(APIView):
    """Dịch nhanh câu giao tiếp nghiệp vụ khách sạn sang Anh / Hàn / Trung / Nhật chuẩn lễ tân."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not _is_hotel_staff(request.user):
            return Response(
                {'success': False, 'message': 'Chỉ nhân viên khách sạn mới có quyền sử dụng công cụ này.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        text = str(request.data.get('text') or '').strip()
        if not text:
            return Response(
                {'success': False, 'message': 'Vui lòng nhập nội dung cần dịch.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(text) > 600:
            return Response(
                {'success': False, 'message': 'Nội dung dịch tối đa 600 ký tự.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        target_lang = str(request.data.get('target_lang') or 'en').strip().lower()
        if target_lang not in SUPPORTED_LANGS:
            return Response(
                {'success': False, 'message': 'Ngôn ngữ đích phải thuộc: en, ko, zh, ja, vi.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        context = str(request.data.get('context') or 'general').strip().lower()
        context_map = {
            'housekeeping': 'nhân viên Buồng phòng giao tiếp tại cửa phòng khách',
            'transport': 'tài xế Đội xe đón/tiễn khách tại sân bay hoặc sảnh khách sạn',
            'maintenance': 'kỹ thuật viên sửa chữa thiết bị trong phòng khách',
            'service': 'nhân viên Phục vụ phòng / Nhà hàng / Spa',
            'general': 'nhân viên khách sạn 3-5 sao giao tiếp lịch sự với khách lưu trú',
        }
        ctx_desc = context_map.get(context, context_map['general'])
        lang_name, lang_style = SUPPORTED_LANGS[target_lang]

        api_key = _get_gemini_api_key()
        if not api_key:
            return Response(
                {'success': False, 'message': 'Hệ thống chưa cấu hình GEMINI_API_KEY để dịch AI.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        prompt = (
            f'Bạn là phiên dịch viên chuyên nghiệp ngành khách sạn cao cấp (TA Hotel Đà Nẵng). '
            f'Bối cảnh: {ctx_desc}. '
            f'Hãy dịch câu sau sang {lang_name} theo phong cách {lang_style}, tự nhiên, ngắn gọn, dễ hiểu khi đưa màn hình cho khách đọc:\n'
            f'"{text}"\n\n'
            'CHỈ trả về JSON thuần theo cấu trúc:\n'
            '{'
            '"translated_text":"Bản dịch hoàn chỉnh sang ngôn ngữ đích",'
            '"pronunciation_hint":"Phiên âm dễ đọc bằng chữ Latin (romanization/pinyin) nếu là tiếng Hàn/Trung/Nhật; để chuỗi rỗng nếu là tiếng Anh hoặc Việt",'
            '"back_translation_vi":"Dịch ngược nghĩa tiếng Việt ngắn gọn để nhân viên yên tâm đúng ý"'
            '}'
        )

        parsed, model_or_err = _call_gemini_json([{'text': prompt}], api_key, max_tokens=360, timeout=12)
        if not parsed or not str(parsed.get('translated_text') or '').strip():
            return Response(
                {'success': False, 'message': 'Không thể dịch lúc này, bạn vui lòng thử lại hoặc dùng mẫu câu có sẵn.'},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response(
            {
                'success': True,
                'model': model_or_err,
                'target_lang': target_lang,
                'data': {
                    'translated_text': str(parsed.get('translated_text') or '').strip(),
                    'pronunciation_hint': str(parsed.get('pronunciation_hint') or '').strip(),
                    'back_translation_vi': str(parsed.get('back_translation_vi') or text).strip(),
                },
            },
            status=status.HTTP_200_OK,
        )


def _normalize_audio_mime(raw_mime, filename=''):
    mime = (raw_mime or '').split(';')[0].strip().lower()
    if mime in ('audio/x-m4a', 'audio/m4a'):
        return 'audio/mp4'
    if mime == 'audio/x-wav':
        return 'audio/wav'
    if mime in ALLOWED_AUDIO_MIMES:
        return mime
    ext = (filename.rsplit('.', 1)[-1] if '.' in filename else '').lower()
    ext_map = {
        'm4a': 'audio/mp4',
        'mp4': 'audio/mp4',
        'aac': 'audio/aac',
        'mp3': 'audio/mpeg',
        'wav': 'audio/wav',
        'webm': 'audio/webm',
        'ogg': 'audio/ogg',
        '3gp': 'audio/3gpp',
    }
    return ext_map.get(ext, 'audio/mp4')


class StaffAiVoiceTranslateView(APIView):
    """Nhận file ghi âm giọng nói nhân viên -> Gemini nghe, chép lời & dịch lịch sự sang ngôn ngữ khách."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not _is_hotel_staff(request.user):
            return Response(
                {'success': False, 'message': 'Chỉ nhân viên khách sạn mới có quyền sử dụng công cụ này.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        uploaded = request.FILES.get('audio')
        if not uploaded:
            return Response(
                {'success': False, 'message': 'Không tìm thấy tệp ghi âm. Vui lòng thử ghi âm lại.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        raw_bytes = uploaded.read()
        if not raw_bytes or len(raw_bytes) < 512:
            return Response(
                {'success': False, 'message': 'Đoạn ghi âm quá ngắn hoặc không có tiếng. Vui lòng nói rõ hơn.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(raw_bytes) > MAX_AUDIO_BYTES:
            return Response(
                {'success': False, 'message': 'Đoạn ghi âm quá dài (tối đa 8MB). Vui lòng nói ngắn gọn hơn.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        target_lang = str(request.data.get('target_lang') or 'en').strip().lower()
        if target_lang not in SUPPORTED_LANGS:
            return Response(
                {'success': False, 'message': 'Ngôn ngữ đích phải thuộc: en, ko, zh, ja, vi.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        context = str(request.data.get('context') or 'general').strip().lower()
        context_map = {
            'housekeeping': 'nhân viên Buồng phòng giao tiếp tại cửa phòng khách',
            'transport': 'tài xế Đội xe đón/tiễn khách tại sân bay hoặc sảnh khách sạn',
            'maintenance': 'kỹ thuật viên sửa chữa thiết bị trong phòng khách',
            'service': 'nhân viên Phục vụ phòng / Nhà hàng / Spa',
            'general': 'nhân viên khách sạn giao tiếp lịch sự với khách lưu trú',
        }
        ctx_desc = context_map.get(context, context_map['general'])
        lang_name, lang_style = SUPPORTED_LANGS[target_lang]

        api_key = _get_gemini_api_key()
        if not api_key:
            return Response(
                {'success': False, 'message': 'Hệ thống chưa cấu hình GEMINI_API_KEY để dịch giọng nói.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        audio_mime = _normalize_audio_mime(getattr(uploaded, 'content_type', ''), getattr(uploaded, 'name', ''))
        audio_b64 = base64.b64encode(raw_bytes).decode('utf-8')

        prompt = (
            f'Bạn là phiên dịch viên trực tiếp cho nhân viên Khách sạn TA Đà Nẵng. '
            f'Bối cảnh: {ctx_desc}. '
            f'Hãy NGHE kỹ đoạn ghi âm giọng nói của nhân viên (thường nói tiếng Việt) và:\n'
            f'1. Chép lại chính xác lời nhân viên đã nói (spoken_text).\n'
            f'2. Dịch câu đó sang {lang_name} theo phong cách {lang_style}, tự nhiên, ngắn gọn, dễ nghe khi phát loa cho khách.\n'
            'Nếu đoạn ghi âm hoàn toàn im lặng hoặc không nghe rõ lời nói nào, hãy trả về spoken_text="" và translated_text="".\n'
            'CHỈ trả về JSON thuần theo đúng cấu trúc:\n'
            '{'
            '"spoken_text":"Lời nhân viên vừa nói",'
            '"translated_text":"Bản dịch hoàn chỉnh sang ngôn ngữ đích",'
            '"pronunciation_hint":"Phiên âm dễ đọc bằng chữ Latin (romanization/pinyin) nếu là tiếng Hàn/Trung/Nhật; để rỗng nếu là tiếng Anh hoặc Việt",'
            '"back_translation_vi":"Nghĩa tiếng Việt lịch sự của bản dịch"'
            '}'
        )

        parts = [
            {'text': prompt},
            {'inline_data': {'mime_type': audio_mime, 'data': audio_b64}},
        ]
        parsed, model_or_err = _call_gemini_json(parts, api_key, max_tokens=420, timeout=20)
        if not parsed:
            return Response(
                {'success': False, 'message': 'AI tạm thời chưa xử lý được đoạn ghi âm. Vui lòng thử nói lại.'},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        spoken_text = str(parsed.get('spoken_text') or '').strip()
        translated_text = str(parsed.get('translated_text') or '').strip()
        if not spoken_text or not translated_text:
            return Response(
                {'success': False, 'message': 'Chưa nghe rõ giọng nói trong đoạn ghi âm. Bạn vui lòng nói gần micro hơn nhé!'},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )

        return Response(
            {
                'success': True,
                'model': model_or_err,
                'target_lang': target_lang,
                'data': {
                    'spoken_text': spoken_text,
                    'translated_text': translated_text,
                    'pronunciation_hint': str(parsed.get('pronunciation_hint') or '').strip(),
                    'back_translation_vi': str(parsed.get('back_translation_vi') or spoken_text).strip(),
                },
            },
            status=status.HTTP_200_OK,
        )

