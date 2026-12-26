"""API AI Cố vấn Điều hành cho trang Báo cáo & Phân tích Doanh thu."""
import json
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from utils.gemini_client import call_gemini_json, get_gemini_api_key
from .views import IsHotelStaffOrManager, ReportsAnalyticsView


def _fmt_vnd(amount) -> str:
    try:
        return f"{int(round(float(amount or 0))):,}đ".replace(',', '.')
    except Exception:
        return '0đ'


def _build_compact_report_digest(report_data: dict) -> dict:
    summary = report_data.get('summary') or {}
    categories = report_data.get('revenue_by_category') or []
    room_status = report_data.get('room_status') or []
    promo = report_data.get('promotion_analytics') or {}
    promo_sum = promo.get('summary') or {}
    top_promos = promo.get('top_promotions') or []
    top_vip = report_data.get('top_vip_customers') or []
    top_corp = report_data.get('top_corporate_partners') or []
    chatbot_sum = (report_data.get('chatbot_analytics') or {}).get('summary') or {}

    return {
        'filter_label': report_data.get('filter_label', ''),
        'summary': {
            'total_revenue': summary.get('total_revenue', 0),
            'prev_revenue': summary.get('prev_revenue', 0),
            'growth_rate': summary.get('growth_rate', 0),
            'total_bookings': summary.get('total_bookings', 0),
            'occupancy_rate': summary.get('occupancy_rate', 0),
            'adr': summary.get('adr', 0),
            'revpar': summary.get('revpar', 0),
            'alos': summary.get('alos', 1.0),
            'sold_room_nights': summary.get('sold_room_nights', 0),
        },
        'room_status': [
            {'name': s.get('name'), 'count': s.get('count'), 'percentage': s.get('percentage')}
            for s in room_status
        ],
        'revenue_by_category': [
            {
                'name': c.get('name'),
                'revenue': c.get('revenue', 0),
                'booking_count': c.get('booking_count', 0),
                'percentage': c.get('percentage', 0),
            }
            for c in categories[:8]
        ],
        'promotion_summary': {
            'active_promotions': promo_sum.get('active_promotions', 0),
            'promo_bookings_count': promo_sum.get('promo_bookings_count', 0),
            'promo_booking_share': promo_sum.get('promo_booking_share', 0),
            'promo_revenue': promo_sum.get('promo_revenue', 0),
            'total_discount_given': promo_sum.get('total_discount_given', 0),
            'roi_ratio': promo_sum.get('roi_ratio', 0),
            'overall_redemption_rate': promo_sum.get('overall_redemption_rate', 0),
        },
        'top_promotions': [
            {
                'code': p.get('code'),
                'status': p.get('status_label'),
                'period_bookings': p.get('period_bookings', 0),
                'period_revenue': p.get('period_revenue', 0),
                'period_discount': p.get('period_discount', 0),
                'roi_ratio': p.get('roi_ratio', 0),
                'redemption_rate': p.get('redemption_rate', 0),
            }
            for p in top_promos[:6]
        ],
        'vip_count': len(top_vip),
        'corporate_count': len(top_corp),
        'chatbot': {
            'total_interactions': chatbot_sum.get('total_interactions', 0),
            'ai_success_rate': chatbot_sum.get('ai_success_rate', 0),
            'handoff_rate': chatbot_sum.get('handoff_rate', 0),
            'satisfaction_rate': chatbot_sum.get('satisfaction_rate'),
        },
    }


def _heuristic_executive_insights(digest: dict) -> dict:
    s = digest.get('summary') or {}
    rev = float(s.get('total_revenue') or 0)
    growth = float(s.get('growth_rate') or 0)
    occ = float(s.get('occupancy_rate') or 0)
    adr = float(s.get('adr') or 0)
    bookings = int(s.get('total_bookings') or 0)
    cats = digest.get('revenue_by_category') or []
    promo = digest.get('promotion_summary') or {}
    chatbot = digest.get('chatbot') or {}

    score = 65
    if growth >= 15:
        score += 15
    elif growth > 0:
        score += 8
    elif growth < -15:
        score -= 15
    elif growth < 0:
        score -= 6

    if occ >= 70:
        score += 12
    elif occ >= 45:
        score += 5
    elif occ < 30:
        score -= 10

    if float(promo.get('roi_ratio') or 0) >= 4:
        score += 5
    score = max(30, min(98, score))

    health_label = (
        'Tăng trưởng mạnh' if score >= 80
        else 'Hoạt động ổn định' if score >= 65
        else 'Cần tối ưu công suất' if score >= 50
        else 'Cần kích cầu gấp'
    )

    findings = [
        f"Doanh thu kỳ {digest.get('filter_label') or 'hiện tại'} đạt {_fmt_vnd(rev)} ({'+' if growth >= 0 else ''}{growth:g}% so với kỳ trước) từ {bookings} lượt đặt phòng.",
        f"Công suất lấp đầy hiện ở mức {occ:g}%, giá phòng bình quân (ADR) đạt {_fmt_vnd(adr)}/đêm.",
    ]
    if cats:
        top_cat = max(cats, key=lambda c: float(c.get('revenue') or 0))
        findings.append(
            f"Hạng phòng đóng góp doanh thu cao nhất là {top_cat.get('name')} ({_fmt_vnd(top_cat.get('revenue'))}, chiếm {top_cat.get('percentage')}%)."
        )

    risks = []
    if occ < 45:
        risks.append(f"Công suất phòng đang ở mức thấp ({occ:g}%), nhiều quỹ phòng trống chưa được khai thác.")
    if growth < 0:
        risks.append(f"Doanh thu giảm {abs(growth):g}% so với kỳ trước — cần rà soát nguồn khách và giá bán.")
    if cats and len(cats) >= 2:
        low_cat = min(cats, key=lambda c: float(c.get('revenue') or 0))
        if float(low_cat.get('percentage') or 0) < 15:
            risks.append(f"Hạng phòng {low_cat.get('name')} mới chiếm {low_cat.get('percentage')}% doanh thu — bán chậm hơn các hạng khác.")
    if int(promo.get('active_promotions') or 0) > 0 and int(promo.get('promo_bookings_count') or 0) == 0:
        risks.append("Đang có mã khuyến mãi kích hoạt nhưng chưa phát sinh đơn áp dụng trong kỳ.")
    if not risks:
        risks.append("Chưa phát hiện rủi ro vận hành nghiêm trọng; tiếp tục duy trì chất lượng phục vụ và theo dõi công suất cuối tuần.")

    recs = []
    if occ < 60:
        low_cat_name = min(cats, key=lambda c: float(c.get('revenue') or 0)).get('name') if cats else 'các hạng phòng trống'
        recs.append({
            'title': f'Tung gói ưu đãi kích cầu giữa tuần cho {low_cat_name}',
            'priority': 'high',
            'category': 'promotion',
            'detail': 'Tạo mã giảm 10–15% có giới hạn lượt dùng hoặc combo phòng + đưa đón sân bay cho ngày Thứ 2–Thứ 5 nhằm nâng tỷ lệ lấp đầy.',
            'expected_impact': 'Kỳ vọng tăng 10–18% công suất phòng trống',
        })
    else:
        recs.append({
            'title': 'Tối ưu giá bán linh hoạt (Yield Management) vào cuối tuần',
            'priority': 'medium',
            'category': 'pricing',
            'detail': 'Với công suất khả quan, có thể giữ nguyên hoặc điều chỉnh tăng nhẹ 5–10% giá bán cuối tuần cho hạng phòng bán chạy nhất để nâng ADR.',
            'expected_impact': 'Tăng biên lợi nhuận và RevPAR mà không ảnh hưởng công suất',
        })

    recs.append({
        'title': 'Chăm sóc & Upsell nhóm khách VIP và Doanh nghiệp B2B',
        'priority': 'medium',
        'category': 'crm',
        'detail': 'Gửi ưu đãi gia hạn lưu trú hoặc gói M.I.C.E kèm dịch vụ Spa/Ẩm thực cho top khách hàng quay lại nhiều lần.',
        'expected_impact': 'Tăng giá trị đơn trung bình (AOV) thêm 12–20%',
    })

    if float(chatbot.get('handoff_rate') or 0) > 20:
        recs.append({
            'title': 'Tối ưu kịch bản trả lời Chatbot AI Concierge',
            'priority': 'low',
            'category': 'operations',
            'detail': f"Tỷ lệ chuyển tiếp lễ tân đang là {chatbot.get('handoff_rate')}% — nên bổ sung câu hỏi thường gặp vào chính sách khách sạn.",
            'expected_impact': 'Giảm tải lễ tân trực chat 24/7',
        })
    else:
        recs.append({
            'title': 'Theo dõi hiệu suất ROI từng mã khuyến mãi định kỳ',
            'priority': 'low',
            'category': 'promotion',
            'detail': 'Tắt sớm các mã giảm giá có tỷ lệ quy đổi thấp và tập trung ngân sách cho các mã đạt ROI trên 5x.',
            'expected_impact': 'Tiết kiệm chi phí chiết khấu không hiệu quả',
        })

    return {
        'health_score': score,
        'health_label': health_label,
        'executive_summary': (
            f"Trong kỳ {digest.get('filter_label') or 'báo cáo'}, khách sạn đạt doanh thu {_fmt_vnd(rev)} "
            f"({'tăng' if growth >= 0 else 'giảm'} {abs(growth):g}% so với kỳ trước) với công suất {occ:g}% và ADR {_fmt_vnd(adr)}/đêm. "
            f"Trọng tâm điều hành tiếp theo là tối ưu tỷ lệ lấp đầy theo từng hạng phòng và gia tăng doanh thu dịch vụ phụ trợ."
        ),
        'key_findings': findings,
        'risks': risks[:3],
        'action_recommendations': recs[:3],
    }


class ReportsAiInsightsView(APIView):
    """
    POST /api/reports/ai-insights/
    Phân tích số liệu kinh doanh thật trong kỳ và đề xuất chiến lược điều hành bằng Gemini AI.
    """
    permission_classes = [IsHotelStaffOrManager]

    def post(self, request):
        raw_filter = (request.data.get('filter') or request.query_params.get('filter') or 'month').strip().lower()
        # Lấy trực tiếp dữ liệu thật từ ReportsAnalyticsView để đảm bảo chính xác 100%
        original_get = request._request.GET
        try:
            mut_get = original_get.copy()
            mut_get['filter'] = raw_filter
            request._request.GET = mut_get
            analytics_resp = ReportsAnalyticsView().get(request)
        finally:
            request._request.GET = original_get

        if analytics_resp.status_code != 200 or not isinstance(analytics_resp.data, dict):
            return Response(
                {'success': False, 'message': 'Không thể tổng hợp số liệu báo cáo để AI phân tích.'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        digest = _build_compact_report_digest(analytics_resp.data)
        fallback = _heuristic_executive_insights(digest)

        api_key = get_gemini_api_key()
        if api_key:
            prompt = (
                'Bạn là Giám đốc Doanh thu (Revenue Manager) & Cố vấn Điều hành của Khách Sạn TA Đà Nẵng.\n'
                'Dưới đây là số liệu kinh doanh THỰC TẾ trích từ hệ thống PMS (đơn vị tiền VNĐ):\n'
                f'{json.dumps(digest, ensure_ascii=False)}\n\n'
                'Hãy phân tích sắc bén, thực tế (dẫn đúng con số có trong dữ liệu, KHÔNG bịa số liệu) và trả về DUY NHẤT JSON theo schema:\n'
                '{\n'
                '  "health_score": 0-100,\n'
                '  "health_label": "Tăng trưởng mạnh|Hoạt động ổn định|Cần tối ưu công suất|Cần kích cầu gấp",\n'
                '  "executive_summary": "2-3 câu tóm tắt tình hình kinh doanh tổng thể cho Chủ khách sạn/Quản lý",\n'
                '  "key_findings": ["3-4 phát hiện nổi bật có dẫn số liệu cụ thể"],\n'
                '  "risks": ["1-3 điểm yếu hoặc rủi ro cần chú ý từ số liệu"],\n'
                '  "action_recommendations": [\n'
                '    {"title": "Tiêu đề hành động ngắn gọn", "priority": "high|medium|low", "category": "pricing|promotion|crm|operations", "detail": "Hướng dẫn thực hiện cụ thể 1-2 câu", "expected_impact": "Tác động kỳ vọng ngắn gọn"}\n'
                '  ]\n'
                '}'
            )
            parsed, model_or_err = call_gemini_json([{'text': prompt}], api_key=api_key, max_tokens=1400, temperature=0.3, timeout=24)
            if parsed and (parsed.get('executive_summary') or '').strip():
                raw_score = parsed.get('health_score', fallback['health_score'])
                try:
                    health_score = max(0, min(100, int(round(float(raw_score)))))
                except (TypeError, ValueError):
                    health_score = fallback['health_score']

                recs = []
                for item in (parsed.get('action_recommendations') or [])[:4]:
                    if not isinstance(item, dict) or not (item.get('title') or '').strip():
                        continue
                    prio = str(item.get('priority') or 'medium').lower()
                    if prio not in ('high', 'medium', 'low'):
                        prio = 'medium'
                    recs.append({
                        'title': str(item.get('title')).strip()[:140],
                        'priority': prio,
                        'category': str(item.get('category') or 'operations').strip().lower()[:30],
                        'detail': str(item.get('detail') or '').strip()[:360],
                        'expected_impact': str(item.get('expected_impact') or '').strip()[:160],
                    })

                return Response(
                    {
                        'success': True,
                        'engine': 'gemini',
                        'model': model_or_err,
                        'filter': raw_filter,
                        'filter_label': digest.get('filter_label', ''),
                        'health_score': health_score,
                        'health_label': str(parsed.get('health_label') or fallback['health_label']).strip()[:40],
                        'executive_summary': str(parsed.get('executive_summary')).strip()[:700],
                        'key_findings': [str(x).strip()[:240] for x in (parsed.get('key_findings') or []) if str(x).strip()][:4] or fallback['key_findings'],
                        'risks': [str(x).strip()[:240] for x in (parsed.get('risks') or []) if str(x).strip()][:3] or fallback['risks'],
                        'action_recommendations': recs or fallback['action_recommendations'],
                    },
                    status=status.HTTP_200_OK,
                )

        return Response(
            {
                'success': True,
                'engine': 'heuristic',
                'model': '',
                'filter': raw_filter,
                'filter_label': digest.get('filter_label', ''),
                **fallback,
            },
            status=status.HTTP_200_OK,
        )

