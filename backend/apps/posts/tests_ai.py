"""Kiểm thử nhanh các API AI mới: Đánh giá (#2), Cố vấn Báo cáo (#3), Viết bài SEO (#4)."""
import json
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from django.test import override_settings
from rest_framework.test import APISimpleTestCase

from ..posts.ai_views import _sanitize_article_html
from ..reports.ai_views import _heuristic_executive_insights
from ..reviews.ai_views import _detect_review_lang


class AiAssistantModulesTests(APISimpleTestCase):
    """Kiểm tra định tuyến, phân quyền, fallback và phản hồi Gemini mock cho 3 tính năng AI."""

    def _make_user(self, role='admin', is_superuser=False):
        return SimpleNamespace(
            id=1,
            pk=1,
            username=f'test_{role}',
            role=role,
            is_authenticated=True,
            is_active=True,
            is_superuser=is_superuser,
            get_full_name=lambda: f'Test {role.title()}',
        )

    def test_sanitize_article_html_removes_scripts_and_events(self):
        dirty = '<h2>Ưu đãi</h2><p onclick="alert(1)">Nội dung</p><script>evil()</script><a href="javascript:alert(2)">Link</a>'
        clean = _sanitize_article_html(dirty)
        self.assertNotIn('<script', clean.lower())
        self.assertNotIn('onclick=', clean.lower())
        self.assertNotIn('javascript:', clean.lower())
        self.assertIn('<h2>Ưu đãi</h2>', clean)

    def test_detect_review_lang(self):
        self.assertEqual(_detect_review_lang('Phòng sạch đẹp, nhân viên nhiệt tình'), 'vi')
        self.assertEqual(_detect_review_lang('Great hotel, very clean room and nice staff!'), 'en')
        self.assertEqual(_detect_review_lang('방이 정말 깨끗하고 직원들이 친절해요'), 'ko')
        self.assertEqual(_detect_review_lang('房间很干净，服务很好'), 'zh')

    def test_permissions_block_guest_on_admin_ai_endpoints(self):
        guest = self._make_user(role='guest')
        self.client.force_authenticate(user=guest)

        r1 = self.client.post('/api/reviews/1/ai-suggest-reply/', {'tone': 'professional'}, format='json')
        self.assertEqual(r1.status_code, 403)

        r2 = self.client.post('/api/reports/ai-insights/', {'filter': 'month'}, format='json')
        self.assertEqual(r2.status_code, 403)

        r3 = self.client.post('/api/posts/ai-generate/', {'topic': 'Ưu đãi mùa hè 30/4'}, format='json')
        self.assertEqual(r3.status_code, 403)

    @override_settings(GEMINI_API_KEY='fake-key')
    @patch('apps.posts.ai_views.Promotion.objects.filter')
    @patch('apps.posts.ai_views.RoomCategory.objects.values_list')
    @patch('utils.gemini_client.requests.post')
    def test_post_ai_generate_with_mocked_gemini(self, mock_post, mock_rooms, mock_promos):
        mock_rooms.return_value = ['Deluxe Ocean View', 'Executive Suite']
        mock_promos.return_value = []

        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            'candidates': [{
                'content': {
                    'parts': [{
                        'text': json.dumps({
                            'title': 'Ưu Đãi Hè 30/4 Giảm 20% Phòng Hướng Biển Tại TA Đà Nẵng',
                            'summary': 'Đặt phòng hướng biển dịp lễ 30/4 để nhận ưu đãi 20% cùng xe đưa đón sân bay.',
                            'content_html': '<h2>Trải nghiệm kỳ nghỉ lễ 30/4 trọn vẹn</h2><p>Giảm ngay 20% hạng phòng Deluxe Ocean View.</p><script>alert(1)</script>',
                            'seo_keywords': ['ưu đãi 30/4', 'khách sạn đà nẵng', 'phòng hướng biển'],
                        })
                    }]
                }
            }]
        }
        mock_post.return_value = mock_resp

        admin = self._make_user(role='admin', is_superuser=True)
        self.client.force_authenticate(user=admin)
        resp = self.client.post(
            '/api/posts/ai-generate/',
            {'topic': 'Ưu đãi lễ 30/4 giảm 20% phòng hướng biển', 'category': 'khuyen_mai', 'tone': 'promotional'},
            format='json',
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(data['success'])
        self.assertEqual(data['engine'], 'gemini')
        self.assertIn('uu-dai-he-304', data['slug'])
        self.assertNotIn('<script', data['content_html'].lower())
        self.assertEqual(len(data['seo_keywords']), 3)

    @override_settings(GEMINI_API_KEY='')
    @patch('apps.reports.ai_views.ReportsAnalyticsView.get')
    def test_reports_ai_insights_heuristic_fallback(self, mock_analytics_get):
        from rest_framework.response import Response

        mock_analytics_get.return_value = Response({
            'filter_label': 'Tháng này (30 ngày)',
            'summary': {
                'total_revenue': 85000000,
                'prev_revenue': 70000000,
                'growth_rate': 21.4,
                'total_bookings': 42,
                'occupancy_rate': 38.5,
                'adr': 1850000,
                'revpar': 712250,
                'alos': 2.1,
                'sold_room_nights': 46,
            },
            'revenue_by_category': [
                {'name': 'Deluxe Ocean View', 'revenue': 55000000, 'booking_count': 28, 'percentage': 64.7},
                {'name': 'Standard City', 'revenue': 10000000, 'booking_count': 6, 'percentage': 11.8},
            ],
            'room_status': [],
            'promotion_analytics': {
                'summary': {'active_promotions': 2, 'promo_bookings_count': 0, 'roi_ratio': 0},
                'top_promotions': [],
            },
            'top_vip_customers': [],
            'top_corporate_partners': [],
            'chatbot_analytics': {'summary': {'total_interactions': 30, 'ai_success_rate': 90, 'handoff_rate': 10}},
        })

        manager = self._make_user(role='manager')
        self.client.force_authenticate(user=manager)
        resp = self.client.post('/api/reports/ai-insights/', {'filter': 'month'}, format='json')
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(data['success'])
        self.assertEqual(data['engine'], 'heuristic')
        self.assertGreaterEqual(data['health_score'], 30)
        self.assertTrue(len(data['key_findings']) >= 3)
        self.assertTrue(len(data['action_recommendations']) >= 2)
        self.assertIn('Standard City', json.dumps(data, ensure_ascii=False))

    def test_heuristic_insights_helper_handles_empty_digest(self):
        res = _heuristic_executive_insights({'filter_label': 'Hôm nay', 'summary': {}})
        self.assertIn('executive_summary', res)
        self.assertTrue(len(res['action_recommendations']) >= 2)

    @override_settings(GEMINI_API_KEY='')
    @patch('apps.rooms.views.lost_found_ai._collect_lost_found_candidates')
    def test_lost_found_ai_match_owner_heuristic_and_permissions(self, mock_collect):
        from ..rooms.views.lost_found_ai import run_ai_lost_found_match

        guest = self._make_user(role='guest')
        self.client.force_authenticate(user=guest)
        r_forbidden = self.client.post('/api/rooms/lost-and-found/1/ai-match-owner/', {}, format='json')
        self.assertEqual(r_forbidden.status_code, 403)

        mock_collect.return_value = {
            'target_room_number': '305',
            'bookings': [
                {
                    'candidate_key': 'bk_42',
                    'source': 'room_history',
                    'booking_id': 42,
                    'booking_code': 'BK-305ABC',
                    'room_number': '305',
                    'category_name': 'Deluxe Ocean',
                    'same_room': True,
                    'status': 'completed',
                    'guest_name': 'Nguyễn Văn A',
                    'guest_phone': '0905123456',
                    'guest_email': 'a@example.com',
                    'check_in_date': '24/12/2026',
                    'check_out_info': '11:00 26/12/2026',
                    'hours_since_checkout': 3.5,
                },
            ],
            'chatbot_inquiries': [
                {
                    'candidate_key': 'chat_9',
                    'source': 'chatbot_inquiry',
                    'guest_name': 'Nguyễn Văn A',
                    'guest_phone': '0905123456',
                    'guest_email': 'a@example.com',
                    'message': 'Tôi quên cục sạc MacBook trắng ở phòng 305',
                    'created_at': '14:00 26/12/2026',
                },
            ],
            'contact_inquiries': [],
        }

        fake_item = SimpleNamespace(
            tracking_code='LF-2026001',
            item_name='Sạc MacBook màu trắng',
            description='Dây sạc Type-C Apple để trên bàn làm việc',
            location_found='Phòng 305',
            storage_location='Két an toàn Lễ tân',
            found_date=None,
            guest_name='',
            get_category_display=lambda: 'Thiết bị điện tử',
        )
        res = run_ai_lost_found_match(fake_item)
        self.assertTrue(res['success'])
        self.assertEqual(res['engine'], 'heuristic')
        self.assertEqual(len(res['matches']), 1)
        top = res['matches'][0]
        self.assertEqual(top['guest_name'], 'Nguyễn Văn A')
        self.assertEqual(top['source'], 'combined')
        self.assertGreaterEqual(top['confidence'], 90)
        self.assertIn('Sạc MacBook màu trắng', top['draft_message'])


    @override_settings(GEMINI_API_KEY='')
    @patch('apps.rooms.views.lost_found_ai._collect_lost_found_candidates')
    def test_lost_found_ai_match_owner_heuristic_and_permissions(self, mock_collect):
        from ..rooms.views.lost_found_ai import run_ai_lost_found_match

        guest = self._make_user(role='guest')
        self.client.force_authenticate(user=guest)
        r_forbidden = self.client.post('/api/rooms/lost-and-found/1/ai-match-owner/', {}, format='json')
        self.assertEqual(r_forbidden.status_code, 403)

        mock_collect.return_value = {
            'target_room_number': '305',
            'bookings': [
                {
                    'candidate_key': 'bk_42',
                    'source': 'room_history',
                    'booking_id': 42,
                    'booking_code': 'BK-305ABC',
                    'room_number': '305',
                    'category_name': 'Deluxe Ocean',
                    'same_room': True,
                    'status': 'completed',
                    'guest_name': 'Nguyễn Văn A',
                    'guest_phone': '0905123456',
                    'guest_email': 'a@example.com',
                    'check_in_date': '24/12/2026',
                    'check_out_info': '11:00 26/12/2026',
                    'hours_since_checkout': 3.5,
                },
            ],
            'chatbot_inquiries': [
                {
                    'candidate_key': 'chat_9',
                    'source': 'chatbot_inquiry',
                    'guest_name': 'Nguyễn Văn A',
                    'guest_phone': '0905123456',
                    'guest_email': 'a@example.com',
                    'message': 'Tôi quên cục sạc MacBook trắng ở phòng 305',
                    'created_at': '14:00 26/12/2026',
                },
            ],
            'contact_inquiries': [],
        }

        fake_item = SimpleNamespace(
            tracking_code='LF-2026001',
            item_name='Sạc MacBook màu trắng',
            description='Dây sạc Type-C Apple để trên bàn làm việc',
            location_found='Phòng 305',
            storage_location='Két an toàn Lễ tân',
            found_date=None,
            guest_name='',
            get_category_display=lambda: 'Thiết bị điện tử',
        )
        res = run_ai_lost_found_match(fake_item)
        self.assertTrue(res['success'])
        self.assertEqual(res['engine'], 'heuristic')
        self.assertEqual(len(res['matches']), 1)
        top = res['matches'][0]
        self.assertEqual(top['guest_name'], 'Nguyễn Văn A')
        self.assertEqual(top['source'], 'combined')
        self.assertGreaterEqual(top['confidence'], 90)
        self.assertIn('Sạc MacBook màu trắng', top['draft_message'])


