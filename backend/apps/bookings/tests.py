from datetime import timedelta
from decimal import Decimal
from unittest.mock import MagicMock, patch
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APITestCase

from .models import Booking, Promotion
from ..contacts.models import ContactMessage
from ..payments.models import Invoice
from ..rooms.models import LostAndFoundItem, MaintenanceTicket, Room, RoomCategory

User = get_user_model()


# Kiểm thử bảo mật và nghiệp vụ đặt phòng cá nhân
class BookingSecurityAndLogicTests(APITestCase):
    def setUp(self):
        self.guest_a = User.objects.create_user(
            username='guest_a',
            email='guesta@example.com',
            password='Password123!',
            role='guest',
        )
        self.guest_b = User.objects.create_user(
            username='guest_b',
            email='guestb@example.com',
            password='Password123!',
            role='guest',
        )
        self.receptionist = User.objects.create_user(
            username='receptionist1',
            email='rec@example.com',
            password='Password123!',
            role='receptionist',
        )
        self.cat_std = RoomCategory.objects.create(
            name='Standard',
            slug='standard',
            size=30.0,
            bed_type='1 Giường Đôi',
            capacity=2,
            base_price=Decimal('1000000'),
        )
        self.cat_dlx = RoomCategory.objects.create(
            name='Deluxe',
            slug='deluxe',
            size=45.0,
            bed_type='1 Giường King',
            capacity=2,
            base_price=Decimal('2000000'),
        )
        self.room_101 = Room.objects.create(
            room_number='101',
            category=self.cat_std,
            status='available',
            floor=1,
        )
        self.room_201 = Room.objects.create(
            room_number='201',
            category=self.cat_dlx,
            status='available',
            floor=2,
        )
        self.today = timezone.localdate()

    # Kiểm tra tìm kiếm theo mã đặt phòng không làm lộ đơn của khách khác (chống IDOR)
    def test_search_query_does_not_bypass_guest_idor(self):
        bk_b = Booking.objects.create(
            guest=self.guest_b,
            category=self.cat_std,
            room=self.room_101,
            check_in_date=self.today + timedelta(days=2),
            check_out_date=self.today + timedelta(days=4),
            total_amount=Decimal('2000000'),
            status='confirmed',
        )
        self.client.force_authenticate(user=self.guest_a)
        res = self.client.get(f'/api/bookings/?search={bk_b.booking_code}')
        self.assertEqual(res.status_code, 200)
        results = res.data.get('results', res.data) if isinstance(res.data, dict) else res.data
        self.assertEqual(len(results), 0)

        self.client.force_authenticate(user=self.receptionist)
        res_staff = self.client.get(f'/api/bookings/?search={bk_b.booking_code}')
        self.assertEqual(res_staff.status_code, 200)
        staff_results = res_staff.data.get('results', res_staff.data) if isinstance(res_staff.data, dict) else res_staff.data
        self.assertEqual(len(staff_results), 1)

    # Kiểm tra đơn đã thanh toán quá 15 phút vẫn giữ phòng để chống đặt trùng (overbooking)
    def test_paid_booking_older_than_15_minutes_still_blocks_overbooking(self):
        c_in = self.today + timedelta(days=5)
        c_out = self.today + timedelta(days=7)
        old_paid = Booking.objects.create(
            guest=self.guest_b,
            category=self.cat_std,
            room=self.room_101,
            check_in_date=c_in,
            check_out_date=c_out,
            total_amount=Decimal('2000000'),
            status='paid',
        )
        Booking.objects.filter(pk=old_paid.pk).update(
            created_at=timezone.now() - timedelta(hours=2)
        )

        self.client.force_authenticate(user=self.guest_a)
        res = self.client.post('/api/bookings/', {
            'category_id': self.cat_std.id,
            'check_in_date': c_in.isoformat(),
            'check_out_date': c_out.isoformat(),
            'guest_name': 'Nguyen Van A',
            'guest_phone': '0901234567',
            'guest_email': 'guesta@example.com',
            'identity_card': '012345678901',
        }, format='json')
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data.get('code'), 'ROOM_SOLD_OUT')

    # Kiểm tra khách vãng lai chưa đăng nhập đặt phòng không bị gán nhầm vào tài khoản khách có sẵn
    def test_unauthenticated_guest_not_assigned_to_existing_guest_a(self):
        c_in = self.today + timedelta(days=10)
        c_out = self.today + timedelta(days=11)
        res = self.client.post('/api/bookings/', {
            'category_id': self.cat_std.id,
            'check_in_date': c_in.isoformat(),
            'check_out_date': c_out.isoformat(),
            'guest_name': 'Khach Vang Lai',
            'guest_phone': '0987654321',
            'guest_email': 'brandnew_walkin@example.com',
            'identity_card': '098765432109',
        }, format='json')
        self.assertEqual(res.status_code, 201)
        created_bk = Booking.objects.get(id=res.data['booking']['id'])
        self.assertNotEqual(created_bk.guest_id, self.guest_a.id)
        self.assertFalse(created_bk.guest.is_active)

    # Kiểm tra đổi phòng khẩn cấp giữ nguyên tiền phòng gốc trong hóa đơn (không tính phụ thu hạng phòng mới)
    def test_change_room_locks_original_room_charge_in_invoice(self):
        bk = Booking.objects.create(
            guest=self.guest_a,
            category=self.cat_std,
            room=self.room_101,
            check_in_date=self.today,
            check_out_date=self.today + timedelta(days=2),
            total_amount=Decimal('2000000'),
            status='checked_in',
        )
        self.room_101.status = 'occupied'
        self.room_101.save(update_fields=['status'])

        self.client.force_authenticate(user=self.receptionist)
        res = self.client.post(f'/api/bookings/{bk.id}/change-room/', {
            'new_room_id': self.room_201.id,
            'reason': 'Hỏng điều hòa',
            'old_room_status': 'maintenance',
        }, format='json')
        self.assertEqual(res.status_code, 200)
        bk.refresh_from_db()
        self.assertEqual(bk.category_id, self.cat_dlx.id)
        inv = Invoice.objects.get(booking=bk)
        self.assertEqual(inv.room_charge, Decimal('2000000'))


from django.test import override_settings
from .models import BookingExtraService, ChatbotInteractionLog, GroupBooking
from .chatbot_views import (
    build_active_stay_details,
    build_hotel_context,
    detect_language,
    extract_guest_count,
)
from ..notifications.models import Notification
from ..services.models import ServiceCategory, ServiceItem, ServiceRequest
from ..users.models import MembershipTier


# Kiểm thử bảo mật, nghiệp vụ và thống kê của Trợ lý AI (Chatbot)
@override_settings(GEMINI_API_KEY='')
class ChatbotSecurityAndLogicTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.tier_gold = MembershipTier.objects.create(
            name='Vàng (Gold)',
            code='GOLD',
            min_points=5000,
            discount_percent=Decimal('12.00'),
            order=2,
        )
        self.guest_a = User.objects.create_user(
            username='cb_guest_a',
            email='cb_a@example.com',
            password='Password123!',
            role='guest',
            phone_number='0901112222',
            current_tier=self.tier_gold,
        )
        self.guest_b = User.objects.create_user(
            username='cb_guest_b',
            email='cb_b@example.com',
            password='Password123!',
            role='guest',
            phone_number='0909998888',
        )
        self.cat_std = RoomCategory.objects.create(
            name='Standard Ocean',
            slug='standard-ocean',
            size=32.0,
            bed_type='1 Giường Đôi',
            capacity=2,
            base_price=Decimal('1000000'),
        )
        self.cat_fam = RoomCategory.objects.create(
            name='Family Suite',
            slug='family-suite',
            size=65.0,
            bed_type='2 Giường King',
            capacity=4,
            base_price=Decimal('2500000'),
        )
        self.room_101 = Room.objects.create(
            room_number='101',
            category=self.cat_std,
            status='occupied',
            floor=1,
        )
        self.today = timezone.localdate()
        self.bk_b = Booking.objects.create(
            guest=self.guest_b,
            category=self.cat_std,
            room=self.room_101,
            check_in_date=self.today,
            check_out_date=self.today + timedelta(days=2),
            total_amount=Decimal('2000000'),
            status='checked_in',
            booking_code='BK-TEST99',
        )

    # Kiểm tra tra cứu đơn trên Chatbot yêu cầu xác thực 2 yếu tố (mã đơn + SĐT), không lộ PII khách khác
    def test_unauthenticated_phone_or_code_alone_does_not_leak_booking_pii(self):
        res_phone = self.client.post('/api/chatbot/ask/', {'message': '0909998888'}, format='json')
        self.assertEqual(res_phone.status_code, 200)
        self.assertEqual(res_phone.data['tracked_bookings'], [])
        self.assertTrue(res_phone.data['lookup_verification_required'])
        self.assertNotIn('cb_guest_b', res_phone.data['reply'])

        res_code = self.client.post('/api/chatbot/ask/', {'message': 'Kiểm tra đơn BK-TEST99'}, format='json')
        self.assertEqual(res_code.status_code, 200)
        self.assertEqual(res_code.data['tracked_bookings'], [])
        self.assertTrue(res_code.data['lookup_verification_required'])

        # Cross-guest IDOR check when logged in as guest_a
        self.client.force_authenticate(user=self.guest_a)
        res_idor = self.client.post('/api/chatbot/ask/', {'message': 'Xem đơn BK-TEST99'}, format='json')
        self.assertEqual(res_idor.status_code, 200)
        self.assertEqual(res_idor.data['tracked_bookings'], [])
        self.assertTrue(res_idor.data['lookup_verification_required'])

        # 2-factor verification (code + phone) succeeds for unauthenticated user
        self.client.force_authenticate(user=None)
        res_2fa = self.client.post('/api/chatbot/ask/', {
            'message': 'Tra cứu BK-TEST99 0909998888'
        }, format='json')
        self.assertEqual(res_2fa.status_code, 200)
        self.assertEqual(len(res_2fa.data['tracked_bookings']), 1)
        self.assertEqual(res_2fa.data['tracked_bookings'][0]['booking_code'], 'BK-TEST99')

    # Kiểm tra tra cứu đơn đặt đoàn (GRP) trên Chatbot hoạt động đúng với xác thực 2 yếu tố
    def test_group_booking_lookup_with_2fa_works(self):
        grp = GroupBooking.objects.create(
            group_code='GRP-889900',
            group_name='Tech Retreat',
            leader_name='Tran Leader',
            leader_phone='0912345678',
            check_in_date=self.today + timedelta(days=3),
            check_out_date=self.today + timedelta(days=5),
            total_amount=Decimal('15000000'),
            status='confirmed',
        )
        res_no_phone = self.client.post('/api/chatbot/ask/', {'message': f'Tra đơn {grp.group_code}'}, format='json')
        self.assertEqual(res_no_phone.data['tracked_bookings'], [])
        self.assertTrue(res_no_phone.data['lookup_verification_required'])

        res_ok = self.client.post('/api/chatbot/ask/', {'message': f'Tra đơn {grp.group_code} 0912345678'}, format='json')
        self.assertEqual(len(res_ok.data['tracked_bookings']), 1)
        self.assertTrue(res_ok.data['tracked_bookings'][0]['is_group'])
        self.assertEqual(res_ok.data['tracked_bookings'][0]['booking_code'], 'GRP-889900')

    # Kiểm tra chặn khách ẩn danh yêu cầu dọn phòng theo số phòng; chỉ chủ đơn đã check-in mới được yêu cầu
    def test_unauthenticated_housekeeping_by_room_number_is_blocked(self):
        before_room_notifs = Notification.objects.filter(notification_type='room').count()
        res_anon = self.client.post('/api/chatbot/ask/', {'message': 'Dọn phòng 101 giúp tôi'}, format='json')
        self.assertEqual(res_anon.status_code, 200)
        self.assertFalse(res_anon.data['housekeeping_triggered'])
        self.room_101.refresh_from_db()
        self.assertFalse(self.room_101.is_cleaning_requested)
        self.assertEqual(Notification.objects.filter(notification_type='room').count(), before_room_notifs)

        # Authenticated owner of checked-in booking CAN trigger housekeeping
        self.client.force_authenticate(user=self.guest_b)
        res_auth = self.client.post('/api/chatbot/ask/', {'message': 'Dọn phòng giúp tôi'}, format='json')
        self.assertEqual(res_auth.status_code, 200)
        self.assertTrue(res_auth.data['housekeeping_triggered'])
        self.room_101.refresh_from_db()
        self.assertTrue(self.room_101.is_cleaning_requested)

    # Kiểm tra hóa đơn tạm tính không cộng trùng dịch vụ đã đồng bộ từ ServiceRequest sang BookingExtraService
    def test_active_stay_folio_does_not_double_count_synced_service_requests(self):
        svc_cat = ServiceCategory.objects.create(name='Dining')
        svc = ServiceItem.objects.create(category=svc_cat, name='Wagyu Steak', price=Decimal('500000'))
        sr = ServiceRequest.objects.create(
            booking=self.bk_b,
            service=svc,
            quantity=1,
            unit_price=Decimal('500000'),
            total_price=Decimal('500000'),
            status='completed',
            is_paid=False,
        )
        # Simulated sync entry created when ServiceRequest completes
        BookingExtraService.objects.create(
            booking=self.bk_b,
            service_name=f'Wagyu Steak [Yêu cầu #{sr.id}]',
            quantity=1,
            price=Decimal('500000'),
            is_paid=False,
        )
        # Additional manual extra service (Minibar)
        BookingExtraService.objects.create(
            booking=self.bk_b,
            service_name='[Minibar] Nước suối',
            quantity=2,
            price=Decimal('50000'),
            is_paid=False,
        )

        stay = build_active_stay_details(self.bk_b, lang='vi')
        self.assertEqual(stay['room_total'], 2000000)
        self.assertEqual(stay['service_total'], 500000)
        self.assertEqual(stay['extra_total'], 100000)
        self.assertEqual(stay['grand_total'], 2600000)

    # Kiểm tra nhận diện hạng thành viên, số lượng khách, ngôn ngữ và gợi ý đúng hạng phòng phù hợp
    def test_dynamic_tier_guest_count_and_language_detection(self):
        self.client.force_authenticate(user=self.guest_a)
        ctx = build_hotel_context(
            type('Req', (), {'user': self.guest_a, 'build_absolute_uri': lambda self, u: u})(),
            guest_count=4,
        )
        self.assertEqual(ctx['user_context']['discount_rate'], '12%')
        self.assertTrue(any(t['code'] == 'GOLD' and t['discount'] == '12%' for t in ctx['membership_tiers']))

        self.assertEqual(extract_guest_count('Tìm phòng cho 4 người lớn cuối tuần'), 4)
        self.assertEqual(detect_language('Yes, please help me'), 'en')
        self.assertEqual(detect_language('BK-TEST99', preferred_lang='en'), 'en')

        res = self.client.post('/api/chatbot/ask/', {'message': 'Phòng cho 4 người ngày mai'}, format='json')
        self.assertEqual(res.status_code, 200)
        self.assertGreaterEqual(len(res.data['suggested_rooms']), 1)
        self.assertEqual(res.data['suggested_rooms'][0]['id'], self.cat_fam.id)

    # Kiểm tra Chatbot kiểm định mã khuyến mãi (còn hạn, hết hạn và mã mặc định WELCOME10)
    def test_promo_code_context_validation_handles_active_expired_and_default(self):
        now = timezone.now()
        Promotion.objects.create(
            code='EXP2025',
            name='Old Promo',
            discount_type='percentage',
            discount_value=Decimal('20'),
            valid_from=now - timedelta(days=30),
            valid_to=now - timedelta(days=1),
            is_active=True,
        )
        Promotion.objects.create(
            code='VIP500K',
            name='VIP Fixed',
            discount_type='fixed',
            discount_value=Decimal('500000'),
            valid_from=now - timedelta(days=1),
            valid_to=now + timedelta(days=10),
            is_active=True,
        )

        res_exp = self.client.post('/api/chatbot/ask/', {'message': 'Mã EXP2025 còn dùng được không?'}, format='json')
        self.assertEqual(res_exp.status_code, 200)
        self.assertIn('EXP2025', res_exp.data['reply'])
        self.assertIn('hết hạn', res_exp.data['reply'])

        res_valid = self.client.post('/api/chatbot/ask/', {'message': 'Kiểm tra mã VIP500K giúp tôi'}, format='json')
        self.assertEqual(res_valid.status_code, 200)
        self.assertIn('VIP500K', res_valid.data['reply'])
        self.assertIn('HỢP LỆ', res_valid.data['reply'])

        res_default = self.client.post('/api/chatbot/ask/', {'message': 'Check promo WELCOME10'}, format='json')
        self.assertEqual(res_default.status_code, 200)
        self.assertIn('WELCOME10', res_default.data['reply'])
        self.assertIn('VALID', res_default.data['reply'])

    # Kiểm tra báo hỏng thiết bị qua Chatbot yêu cầu đăng nhập và tạo phiếu bảo trì kèm thông báo cho kỹ thuật viên
    def test_maintenance_reporting_requires_auth_and_creates_ticket_when_verified(self):
        tech = User.objects.create_user(username='tech1', email='tech1@example.com', password='Password123!', role='technician')
        res_anon = self.client.post('/api/chatbot/ask/', {'message': 'Điều hòa phòng 101 bị hỏng không lạnh'}, format='json')
        self.assertEqual(res_anon.status_code, 200)
        self.assertIsNone(res_anon.data['maintenance_ticket'])
        self.assertEqual(MaintenanceTicket.objects.count(), 0)

        self.client.force_authenticate(user=self.guest_b)
        res_auth = self.client.post('/api/chatbot/ask/', {'message': 'Điều hòa phòng tôi bị hỏng không lạnh'}, format='json')
        self.assertEqual(res_auth.status_code, 200)
        self.assertIsNotNone(res_auth.data['maintenance_ticket'])
        self.assertEqual(MaintenanceTicket.objects.count(), 1)
        ticket = MaintenanceTicket.objects.first()
        self.assertEqual(ticket.issue_type, 'ac')
        self.assertEqual(ticket.room_id, self.room_101.id)
        self.assertEqual(ticket.booking_id, self.bk_b.id)
        self.assertTrue(Notification.objects.filter(recipient=tech, notification_type='room').exists())

    # Kiểm tra đặt dịch vụ 2 bước xác nhận (chống IDOR) và chuyển tiếp yêu cầu gặp lễ tân qua Chatbot
    def test_two_tap_service_order_and_human_handoff_confirm_endpoints(self):
        svc_cat = ServiceCategory.objects.create(name='Dining')
        svc = ServiceItem.objects.create(category=svc_cat, name='Cà Phê Sữa Đá', price=Decimal('80000'), is_active=True)

        self.client.force_authenticate(user=self.guest_b)
        res_ask = self.client.post('/api/chatbot/ask/', {'message': 'Đặt 2 Cà Phê Sữa Đá lên phòng giúp tôi'}, format='json')
        self.assertEqual(res_ask.status_code, 200)
        pending = res_ask.data.get('pending_action')
        self.assertIsNotNone(pending)
        self.assertEqual(pending['type'], 'create_service_request')
        self.assertEqual(pending['quantity'], 2)
        self.assertEqual(ServiceRequest.objects.count(), 0)  # Must wait for user tap

        # Guest A cannot confirm Guest B's booking action
        self.client.force_authenticate(user=self.guest_a)
        res_idor = self.client.post('/api/chatbot/confirm-action/', {
            'action_type': 'create_service_request',
            'booking_id': pending['booking_id'],
            'service_id': pending['service_id'],
            'quantity': 2,
        }, format='json')
        self.assertEqual(res_idor.status_code, 403)

        # Guest B confirms -> creates ServiceRequest
        self.client.force_authenticate(user=self.guest_b)
        res_ok = self.client.post('/api/chatbot/confirm-action/', {
            'action_type': 'create_service_request',
            'booking_id': pending['booking_id'],
            'service_id': pending['service_id'],
            'quantity': 2,
            'note': 'Ít đường',
        }, format='json')
        self.assertEqual(res_ok.status_code, 201)
        self.assertEqual(ServiceRequest.objects.count(), 1)
        self.assertEqual(ServiceRequest.objects.first().total_price, Decimal('160000'))

        # Human handoff intent & confirmation
        res_handoff = self.client.post('/api/chatbot/ask/', {'message': 'Tôi muốn gặp nhân viên lễ tân'}, format='json')
        self.assertEqual(res_handoff.status_code, 200)
        self.assertEqual(res_handoff.data['pending_action']['type'], 'human_handoff')

        res_contact = self.client.post('/api/chatbot/confirm-action/', {
            'action_type': 'human_handoff',
            'message': 'Cần hỗ trợ check-in đoàn sớm',
        }, format='json')
        self.assertEqual(res_contact.status_code, 201)
        self.assertEqual(ContactMessage.objects.count(), 1)

    # Kiểm tra phản hồi ngoại tuyến tiếng Hàn/Trung và cơ chế fallback sang model Gemini dự phòng khi lỗi 404
    def test_korean_and_chinese_offline_fallback_and_gemini_http_mock(self):
        res_ko = self.client.post('/api/chatbot/ask/', {'message': '취소 및 환불 규정 알려주세요', 'lang': 'ko'}, format='json')
        self.assertEqual(res_ko.status_code, 200)
        self.assertIn('무료 취소', res_ko.data['reply'])

        res_zh = self.client.post('/api/chatbot/ask/', {'message': '有哪些优惠码和折扣', 'lang': 'zh'}, format='json')
        self.assertEqual(res_zh.status_code, 200)
        self.assertIn('会员', res_zh.data['reply'])

        mock_404 = MagicMock(status_code=404, text='Not found')
        mock_200 = MagicMock(status_code=200)
        mock_200.json.return_value = {'candidates': [{'content': {'parts': [{'text': 'Hello from Gemini 2.0 fallback!'}]}}]}

        with override_settings(GEMINI_API_KEY='fake-key-for-unit-test'):
            with patch('apps.bookings.chatbot_views.views.requests.post', side_effect=[mock_404, mock_200]) as mocked_post:
                res_ai = self.client.post('/api/chatbot/ask/', {'message': 'Xin chào'}, format='json')
                self.assertEqual(res_ai.status_code, 200)
                self.assertEqual(res_ai.data['source'], 'gemini_ai_fallback_model')
                self.assertEqual(res_ai.data['reply'], 'Hello from Gemini 2.0 fallback!')
                self.assertEqual(mocked_post.call_count, 2)

    # Kiểm tra giới hạn tần suất (rate limit) cho khách ẩn danh trên Chatbot trả về mã 429
    def test_chatbot_anon_rate_limit_returns_429(self):
        self.client.force_authenticate(user=None)
        cache.clear()
        with patch('apps.bookings.chatbot_views.views.ChatbotAnonThrottle.get_rate', return_value='2/minute'):
            r1 = self.client.post('/api/chatbot/ask/', {'message': 'Xin chào 1'}, format='json')
            r2 = self.client.post('/api/chatbot/ask/', {'message': 'Xin chào 2'}, format='json')
            r3 = self.client.post('/api/chatbot/ask/', {'message': 'Xin chào 3'}, format='json')
            self.assertEqual(r1.status_code, 200)
            self.assertEqual(r2.status_code, 200)
            self.assertEqual(r3.status_code, 429)

    # Kiểm tra câu hỏi tham khảo thông tin (hỏi giá, giờ dọn, liên hệ) không tự ý ghi thay đổi vào CSDL
    def test_informational_questions_do_not_trigger_inhouse_db_mutations(self):
        svc_cat = ServiceCategory.objects.create(name='Drinks')
        ServiceItem.objects.create(category=svc_cat, name='Cà Phê Sữa Đá', price=Decimal('80000'), is_active=True)

        self.client.force_authenticate(user=self.guest_b)
        res_maint = self.client.post('/api/chatbot/ask/', {
            'message': 'Nếu điều hòa phòng bị hỏng thì liên hệ ai?'
        }, format='json')
        self.assertEqual(res_maint.status_code, 200)
        self.assertIsNone(res_maint.data['maintenance_ticket'])
        self.assertEqual(MaintenanceTicket.objects.count(), 0)

        res_clean = self.client.post('/api/chatbot/ask/', {
            'message': 'Mấy giờ nhân viên dọn phòng và có mất phí không?'
        }, format='json')
        self.assertEqual(res_clean.status_code, 200)
        self.assertFalse(res_clean.data['housekeeping_triggered'])
        self.room_101.refresh_from_db()
        self.assertFalse(self.room_101.is_cleaning_requested)

        res_price = self.client.post('/api/chatbot/ask/', {
            'message': 'Đặt Cà Phê Sữa Đá giá bao nhiêu?'
        }, format='json')
        self.assertEqual(res_price.status_code, 200)
        self.assertIsNone(res_price.data['pending_action'])

    # Kiểm tra ghi nhớ xác thực 2FA nhiều lượt hội thoại, chuẩn hóa SĐT +84 và đính kèm trích đoạn hội thoại khi gặp lễ tân
    def test_guest_2fa_multi_turn_memory_intl_phone_and_handoff_excerpt(self):
        svc_cat = ServiceCategory.objects.create(name='Drinks')
        ServiceItem.objects.create(category=svc_cat, name='Cà Phê Sữa Đá', price=Decimal('80000'), is_active=True)

        self.client.force_authenticate(user=None)
        # +84 phone format in turn 1
        res_1 = self.client.post('/api/chatbot/ask/', {
            'message': 'Tra cứu BK-TEST99 +84 909 998 888'
        }, format='json')
        self.assertEqual(res_1.status_code, 200)
        self.assertEqual(len(res_1.data['tracked_bookings']), 1)
        self.assertIsNotNone(res_1.data['active_stay'])

        history = [
            {'role': 'user', 'text': 'Tra cứu BK-TEST99 +84 909 998 888'},
            {'role': 'model', 'text': res_1.data['reply']},
        ]

        # Turn 2 follow-up bill query without repeating code/phone
        res_2 = self.client.post('/api/chatbot/ask/', {
            'message': 'Hóa đơn tạm tính của phòng tôi?',
            'history': history,
        }, format='json')
        self.assertEqual(res_2.status_code, 200)
        self.assertEqual(len(res_2.data['tracked_bookings']), 1)
        self.assertIn('2.000.000', res_2.data['reply'])

        # Turn 3 service order & 2FA confirm using verified_phone
        res_3 = self.client.post('/api/chatbot/ask/', {
            'message': 'Đặt 2 Cà Phê Sữa Đá lên phòng 101',
            'history': history,
        }, format='json')
        self.assertEqual(res_3.status_code, 200)
        pending = res_3.data['pending_action']
        self.assertIsNotNone(pending)
        self.assertEqual(pending['quantity'], 2)
        self.assertTrue(pending.get('verified_phone'))

        res_confirm = self.client.post('/api/chatbot/confirm-action/', {
            'action_type': 'create_service_request',
            'booking_id': pending['booking_id'],
            'booking_code': pending['booking_code'],
            'phone_number': pending['verified_phone'],
            'service_id': pending['service_id'],
            'quantity': pending['quantity'],
        }, format='json')
        self.assertEqual(res_confirm.status_code, 201)
        self.assertEqual(ServiceRequest.objects.count(), 1)

        # Handoff with conversation_excerpt
        res_handoff = self.client.post('/api/chatbot/confirm-action/', {
            'action_type': 'human_handoff',
            'name': 'Guest B',
            'email': 'guestb@example.com',
            'message': 'Cần gặp lễ tân',
            'conversation_excerpt': history,
        }, format='json')
        self.assertEqual(res_handoff.status_code, 201)
        cm = ContactMessage.objects.latest('id')
        self.assertIn('Ngữ cảnh hội thoại AI trước đó', cm.message)
        self.assertIn('BK-TEST99', cm.message)

    # Kiểm tra tra cứu đồ thất lạc qua Chatbot chống dò tìm ẩn danh và gửi cảnh báo cho buồng phòng khi chính chủ hỏi
    def test_lost_and_found_lookup_and_alert_security(self):
        hk = User.objects.create_user(username='hk1', email='hk1@example.com', password='Password123!', role='housekeeper')
        lf_item = LostAndFoundItem.objects.create(
            room=self.room_101,
            booking=self.bk_b,
            location_found='Phòng 101',
            item_name='Sạc dự phòng Anker',
            category='electronics',
            storage_location='Két an toàn Lễ tân',
            status='stored',
        )

        # Anonymous user cannot probe room 101 lost items
        self.client.force_authenticate(user=None)
        res_anon = self.client.post('/api/chatbot/ask/', {
            'message': 'Tôi để quên sạc dự phòng ở phòng 101'
        }, format='json')
        self.assertEqual(res_anon.status_code, 200)
        self.assertIsNone(res_anon.data['lost_found_info'])
        self.assertFalse(Notification.objects.filter(recipient=hk, action_url='/admin/lost-and-found').exists())

        # Authenticated booking owner gets item tracking code & notifies housekeeping
        self.client.force_authenticate(user=self.guest_b)
        res_auth = self.client.post('/api/chatbot/ask/', {
            'message': 'Tôi để quên sạc dự phòng ở phòng'
        }, format='json')
        self.assertEqual(res_auth.status_code, 200)
        lf_info = res_auth.data['lost_found_info']
        self.assertIsNotNone(lf_info)
        self.assertEqual(len(lf_info['matched_items']), 1)
        self.assertEqual(lf_info['matched_items'][0]['tracking_code'], lf_item.tracking_code)
        self.assertIn(lf_item.tracking_code, res_auth.data['reply'])
        self.assertTrue(Notification.objects.filter(recipient=hk, action_url='/admin/lost-and-found').exists())

    # Kiểm tra tính điều kiện hủy phòng thời gian thực (miễn phí >48h, sát giờ <48h, và chặn hủy khi đã check-in)
    def test_real_time_booking_cancellation_eligibility(self):
        # Free cancel (> 48h before check-in)
        bk_far = Booking.objects.create(
            guest=self.guest_a,
            category=self.cat_fam,
            check_in_date=self.today + timedelta(days=5),
            check_out_date=self.today + timedelta(days=7),
            total_amount=Decimal('5000000'),
            status='confirmed',
            booking_code='BK-FAR999',
        )
        self.client.force_authenticate(user=self.guest_a)
        res_far = self.client.post('/api/chatbot/ask/', {
            'message': f'Đơn {bk_far.booking_code} hủy bây giờ có mất phí không?'
        }, format='json')
        self.assertEqual(res_far.status_code, 200)
        ce_far = res_far.data['cancel_eligibility']
        self.assertIsNotNone(ce_far)
        self.assertTrue(ce_far['can_cancel'])
        self.assertTrue(ce_far['is_free_cancel_eligible'])
        self.assertIn('MIỄN PHÍ', res_far.data['reply'])

        # Late cancel (< 48h before check-in)
        bk_near = Booking.objects.create(
            guest=self.guest_a,
            category=self.cat_std,
            check_in_date=self.today + timedelta(days=1),
            check_out_date=self.today + timedelta(days=2),
            total_amount=Decimal('1000000'),
            status='confirmed',
            booking_code='BK-NEAR11',
        )
        res_near = self.client.post('/api/chatbot/ask/', {
            'message': f'Hủy đơn {bk_near.booking_code} có được hoàn tiền không?'
        }, format='json')
        self.assertEqual(res_near.status_code, 200)
        ce_near = res_near.data['cancel_eligibility']
        self.assertTrue(ce_near['can_cancel'])
        self.assertFalse(ce_near['is_free_cancel_eligible'])

        # Checked-in booking cannot cancel online
        self.client.force_authenticate(user=self.guest_b)
        res_in = self.client.post('/api/chatbot/ask/', {
            'message': f'Tôi muốn hủy đơn {self.bk_b.booking_code}'
        }, format='json')
        self.assertEqual(res_in.status_code, 200)
        self.assertFalse(res_in.data['cancel_eligibility']['can_cancel'])
        self.assertEqual(res_in.data['cancel_eligibility']['reason'], 'already_checked_in')

    # Kiểm tra ước tính giá phòng tự động áp dụng đồng thời ưu đãi hạng thành viên và mã giảm giá
    def test_booking_price_estimator_with_tier_and_promo(self):
        now = timezone.now()
        Promotion.objects.create(
            code='VIP500K',
            name='VIP Fixed',
            discount_type='fixed',
            discount_value=Decimal('500000'),
            valid_from=now - timedelta(days=1),
            valid_to=now + timedelta(days=10),
            is_active=True,
        )
        # guest_a has Gold tier (12%)
        self.client.force_authenticate(user=self.guest_a)
        res = self.client.post('/api/chatbot/ask/', {
            'message': 'Tính tiền phòng Family Suite 2 đêm ngày mai áp mã VIP500K hết bao nhiêu?'
        }, format='json')
        self.assertEqual(res.status_code, 200)
        pe = res.data['price_estimate']
        self.assertIsNotNone(pe)
        self.assertEqual(pe['nights'], 2)
        self.assertEqual(pe['subtotal'], 5000000)
        self.assertEqual(pe['membership_discount'], 600000)
        self.assertEqual(pe['promo_discount'], 500000)
        self.assertEqual(pe['final_total'], 3900000)
        self.assertIn('3.900.000', res.data['reply'])

    # Kiểm tra ghi nhật ký tương tác Chatbot (che SĐT) và đồng bộ thống kê vào API báo cáo cho Admin
    def test_chatbot_interaction_logging_and_reports_analytics(self):
        self.client.force_authenticate(user=None)
        self.client.post('/api/chatbot/ask/', {
            'message': 'Tra cứu BK-TEST99 0909998888'
        }, format='json')
        self.client.post('/api/chatbot/ask/', {
            'message': 'What rooms are available tomorrow?'
        }, format='json')
        self.client.force_authenticate(user=self.guest_b)
        self.client.post('/api/chatbot/ask/', {
            'message': 'Dọn phòng giúp tôi'
        }, format='json')

        self.assertEqual(ChatbotInteractionLog.objects.count(), 3)
        masked_log = ChatbotInteractionLog.objects.filter(intent_category='booking_lookup').first()
        self.assertIsNotNone(masked_log)
        self.assertNotIn('0909998888', masked_log.user_message)
        self.assertIn('[SĐT]', masked_log.user_message)

        # Guest cannot view /api/reports/
        res_guest = self.client.get('/api/reports/?filter=month')
        self.assertEqual(res_guest.status_code, 403)

        # Admin gets chatbot_analytics summary, intents, languages, and recent_logs
        admin_user = User.objects.create_user(
            username='cb_admin',
            email='cb_admin@example.com',
            password='Password123!',
            role='admin',
            is_superuser=True,
        )
        self.client.force_authenticate(user=admin_user)
        res_rep = self.client.get('/api/reports/?filter=month')
        self.assertEqual(res_rep.status_code, 200)
        cb = res_rep.data.get('chatbot_analytics')
        self.assertIsNotNone(cb)
        self.assertEqual(cb['summary']['total_interactions'], 3)
        self.assertEqual(cb['summary']['inhouse_actions_count'], 1)
        self.assertTrue(any(l['code'] == 'en' for l in cb['language_breakdown']))
        self.assertEqual(len(cb['recent_logs']), 3)

    # Kiểm tra đồng bộ thành phần/thời lượng dịch vụ, API trạng thái lưu trú, xác nhận đa ngôn ngữ và đánh giá hữu ích Chatbot
    def test_service_ingredients_duration_status_feedback_and_multilingual_confirm(self):
        # 1. ServiceItem ingredients & duration synced into context & offline detail response
        svc_cat = ServiceCategory.objects.create(name='Ocean Spa & Wellness')
        svc_item = ServiceItem.objects.create(
            category=svc_cat,
            name='Massage Đá Nóng Thảo Mộc',
            description='Liệu trình thư giãn toàn thân chuyên sâu',
            duration='60 phút',
            ingredients='Tinh dầu sả chanh, đá nóng bazan, trà thảo mộc',
            price=Decimal('650000'),
            is_active=True,
        )

        self.client.force_authenticate(user=None)
        res_svc = self.client.post('/api/chatbot/ask/', {
            'message': f'{svc_item.name} có thành phần gì và làm trong bao lâu?'
        }, format='json')
        self.assertEqual(res_svc.status_code, 200)
        self.assertIsNotNone(res_svc.data.get('interaction_id'))
        self.assertIn('60 phút', res_svc.data['reply'])
        self.assertIn('Tinh dầu sả chanh', res_svc.data['reply'])

        # 2. GET /api/chatbot/status/ returns active_stay immediately for checked-in user
        res_anon_status = self.client.get('/api/chatbot/status/')
        self.assertEqual(res_anon_status.status_code, 200)
        self.assertIsNone(res_anon_status.data.get('active_stay'))

        self.client.force_authenticate(user=self.guest_b)
        res_auth_status = self.client.get('/api/chatbot/status/?lang=en')
        self.assertEqual(res_auth_status.status_code, 200)
        self.assertIsNotNone(res_auth_status.data.get('active_stay'))
        self.assertEqual(res_auth_status.data['active_stay']['room_number'], self.room_101.room_number)

        # 3. Multilingual confirm-action (EN) with custom qty & note
        res_confirm_en = self.client.post('/api/chatbot/confirm-action/', {
            'action_type': 'create_service_request',
            'lang': 'en',
            'booking_id': self.bk_b.id,
            'service_id': svc_item.id,
            'quantity': 3,
            'note': 'Deliver at 19:00 please',
        }, format='json')
        self.assertEqual(res_confirm_en.status_code, 201)
        self.assertEqual(res_confirm_en.data['quantity'], 3)
        self.assertEqual(res_confirm_en.data['detected_lang'], 'en')
        self.assertIn('Confirmed 3x', res_confirm_en.data['message'])

        # 4. Feedback endpoint (👍 / 👎) with ownership check + Reports analytics
        res_ask_auth = self.client.post('/api/chatbot/ask/', {
            'message': 'What is my current provisional bill?'
        }, format='json')
        auth_log_id = res_ask_auth.data['interaction_id']
        self.assertIsNotNone(auth_log_id)

        # Other user cannot rate guest_b's log
        self.client.force_authenticate(user=self.guest_a)
        res_fb_forbidden = self.client.post('/api/chatbot/feedback/', {
            'interaction_id': auth_log_id,
            'feedback': 'unhelpful',
        }, format='json')
        self.assertEqual(res_fb_forbidden.status_code, 403)

        # Owner rates helpful
        self.client.force_authenticate(user=self.guest_b)
        res_fb_ok = self.client.post('/api/chatbot/feedback/', {
            'interaction_id': auth_log_id,
            'feedback': 'helpful',
        }, format='json')
        self.assertEqual(res_fb_ok.status_code, 200)
        self.assertEqual(res_fb_ok.data['feedback'], 'helpful')

        # Anonymous guest rates anonymous interaction unhelpful
        self.client.force_authenticate(user=None)
        res_fb_anon = self.client.post('/api/chatbot/feedback/', {
            'interaction_id': res_svc.data['interaction_id'],
            'feedback': 'unhelpful',
        }, format='json')
        self.assertEqual(res_fb_anon.status_code, 200)

        # Admin Analytics reflects 50% satisfaction (1 helpful / 2 total)
        admin_user = User.objects.create_user(
            username='cb_admin_fb',
            email='cb_admin_fb@example.com',
            password='Password123!',
            role='admin',
            is_superuser=True,
        )
        self.client.force_authenticate(user=admin_user)
        res_rep = self.client.get('/api/reports/?filter=month')
        self.assertEqual(res_rep.status_code, 200)
        cb_sum = res_rep.data['chatbot_analytics']['summary']
        self.assertEqual(cb_sum['helpful_count'], 1)
        self.assertEqual(cb_sum['unhelpful_count'], 1)
        self.assertEqual(cb_sum['feedback_total'], 2)
        self.assertEqual(cb_sum['satisfaction_rate'], 50.0)


# Kiểm thử nghiệp vụ hủy đơn đặt đoàn (Group Booking) và yêu cầu hoàn cọc
class GroupBookingCancellationTests(APITestCase):
    def setUp(self):
        self.leader = User.objects.create_user(
            username='group_leader',
            email='leader@example.com',
            password='Password123!',
            phone_number='0905556666',
            role='guest',
        )
        self.other_guest = User.objects.create_user(
            username='other_guest',
            email='other@example.com',
            password='Password123!',
            phone_number='0907778888',
            role='guest',
        )
        self.receptionist = User.objects.create_user(
            username='grp_rec',
            email='grprec@example.com',
            password='Password123!',
            role='receptionist',
        )
        self.cat_std = RoomCategory.objects.create(
            name='Standard Group',
            slug='standard-group',
            size=30.0,
            bed_type='1 Giường Đôi',
            capacity=2,
            base_price=Decimal('1000000'),
        )
        self.today = timezone.localdate()

    def _create_group_with_subs(self, *, is_deposit_paid=False, status='tentative', days_until=5, count=2):
        c_in = self.today + timedelta(days=days_until)
        c_out = c_in + timedelta(days=2)
        group = GroupBooking.objects.create(
            group_name='Đoàn Test',
            leader_name='Nguyen Leader',
            leader_phone='0905556666',
            leader_email='leader@example.com',
            check_in_date=c_in,
            check_out_date=c_out,
            total_amount=Decimal('4000000'),
            deposit_amount=Decimal('2000000'),
            is_deposit_paid=is_deposit_paid,
            status=status,
        )
        sub_status = 'confirmed' if is_deposit_paid else 'pending'
        subs = []
        for _ in range(count):
            subs.append(
                Booking.objects.create(
                    guest=self.leader,
                    category=self.cat_std,
                    group_booking=group,
                    is_master_billed=True,
                    check_in_date=c_in,
                    check_out_date=c_out,
                    total_amount=Decimal('2000000'),
                    status=sub_status,
                )
            )
        return group, subs

    # Kiểm tra trưởng đoàn được hủy trực tiếp đơn đoàn chưa đặt cọc (tentative) và hủy toàn bộ phòng con
    def test_tentative_group_can_be_cancelled_directly_by_leader(self):
        group, subs = self._create_group_with_subs(is_deposit_paid=False, status='tentative', days_until=5)
        self.client.force_authenticate(user=self.leader)
        res = self.client.post(f'/api/bookings/groups/{group.id}/cancel/', {'reason': 'Đổi lịch'}, format='json')
        self.assertEqual(res.status_code, 200)
        group.refresh_from_db()
        self.assertEqual(group.status, 'cancelled')
        for s in subs:
            s.refresh_from_db()
            self.assertEqual(s.status, 'cancelled')

    # Kiểm tra đơn đoàn đã cọc chặn hủy thẳng/lách phòng con, cho gửi yêu cầu hoàn cọc và chờ nhân viên duyệt
    def test_deposited_group_blocks_direct_and_single_subbooking_bypass_but_allows_request_cancel(self):
        group, subs = self._create_group_with_subs(is_deposit_paid=True, status='confirmed', days_until=5)

        # Other guest cannot request cancel (IDOR protection)
        self.client.force_authenticate(user=self.other_guest)
        res_idor = self.client.post(f'/api/bookings/groups/{group.id}/request-cancel/', {'reason': 'Test'}, format='json')
        self.assertEqual(res_idor.status_code, 403)

        # Leader cannot bypass via direct group cancel, cancel-booking, or PATCH
        self.client.force_authenticate(user=self.leader)
        res_direct = self.client.post(f'/api/bookings/groups/{group.id}/cancel/', {'reason': 'Hủy thẳng'}, format='json')
        self.assertEqual(res_direct.status_code, 403)

        res_single = self.client.post('/api/bookings/cancel-booking/', {'booking_id': subs[0].id, 'reason': 'Lách'}, format='json')
        self.assertEqual(res_single.status_code, 403)

        res_patch = self.client.patch(f'/api/bookings/{subs[0].id}/', {'status': 'cancelled'}, format='json')
        self.assertEqual(res_patch.status_code, 403)

        # Leader CAN submit a cancellation & refund request (>= 48h -> eligible)
        res_req = self.client.post(
            f'/api/bookings/groups/{group.id}/request-cancel/',
            {
                'reason': 'Hoãn chuyến công tác',
                'refund_bank_name': 'MB Bank',
                'refund_account_number': '0123456789',
                'refund_account_holder': 'NGUYEN LEADER',
            },
            format='json',
        )
        self.assertEqual(res_req.status_code, 200)
        self.assertTrue(res_req.data['success'])
        self.assertEqual(res_req.data['cancel_request']['status'], 'pending')
        self.assertTrue(res_req.data['cancel_request']['is_free_cancel_eligible'])

        # Group remains confirmed (rooms still held) until staff approves
        group.refresh_from_db()
        self.assertEqual(group.status, 'confirmed')

        # Notifications created for both leader and receptionist
        self.assertTrue(Notification.objects.filter(recipient=self.receptionist, notification_type='group_booking').exists())
        self.assertTrue(Notification.objects.filter(recipient=self.leader, notification_type='group_booking').exists())

        # Booking list API exposes group_cancel_request & group_cancel_policy
        res_list = self.client.get('/api/bookings/')
        self.assertEqual(res_list.status_code, 200)
        items = res_list.data.get('results', res_list.data)
        self.assertEqual(items[0]['group_cancel_request']['status'], 'pending')
        self.assertTrue(items[0]['group_cancel_policy']['is_free_cancel_eligible'])

        # Staff approves cancellation -> group & subs become cancelled, request marked approved
        self.client.force_authenticate(user=self.receptionist)
        res_approve = self.client.post(f'/api/bookings/groups/{group.id}/cancel/', {'reason': 'Duyệt hoàn cọc'}, format='json')
        self.assertEqual(res_approve.status_code, 200)
        self.assertEqual(res_approve.data['group_booking']['status'], 'cancelled')
        self.assertEqual(res_approve.data['group_booking']['cancel_request']['status'], 'approved')

    # Kiểm tra đơn đoàn đã cọc hủy sát giờ nhận phòng (<48h) bị đánh dấu không đủ điều kiện hoàn miễn phí
    def test_deposited_group_near_checkin_marks_not_free_cancel_eligible(self):
        group, _ = self._create_group_with_subs(is_deposit_paid=True, status='confirmed', days_until=1)
        self.client.force_authenticate(user=self.leader)
        res_req = self.client.post(
            f'/api/bookings/groups/{group.id}/request-cancel/',
            {'reason': 'Hủy sát giờ'},
            format='json',
        )
        self.assertEqual(res_req.status_code, 200)
        self.assertFalse(res_req.data['cancel_request']['is_free_cancel_eligible'])

    # Kiểm tra hủy lẻ 2/3 phòng đoàn CHƯA cọc còn 1 phòng cuối -> tự tính lại tổng tiền, tiền cọc 50% và Master Invoice
    def test_tentative_3room_group_partial_cancel_down_to_1_syncs_deposit_and_invoice(self):
        from ..payments.models import Invoice
    # Kiểm tra hủy lẻ 2/3 phòng đoàn CHƯA cọc còn 1 phòng cuối -> tự tính lại tổng tiền, tiền cọc 50% và Master Invoice
    def test_tentative_3room_group_partial_cancel_down_to_1_syncs_deposit_and_invoice(self):
        from ..payments.models import Invoice

        group, subs = self._create_group_with_subs(is_deposit_paid=False, status='tentative', days_until=5, count=3)
        group.total_amount = Decimal('6000000')
        group.deposit_amount = Decimal('3000000')
        group.save(update_fields=['total_amount', 'deposit_amount'])
        master_inv = Invoice.objects.create(
            group_booking=group,
            room_charge=Decimal('6000000'),
            service_charge=Decimal('0'),
            total_amount=Decimal('6000000'),
            status='pending',
        )

        self.client.force_authenticate(user=self.leader)
        res1 = self.client.post('/api/bookings/cancel-booking/', {'booking_id': subs[0].id, 'reason': 'Giảm phòng 1'}, format='json')
        res2 = self.client.post('/api/bookings/cancel-booking/', {'booking_id': subs[1].id, 'reason': 'Giảm phòng 2'}, format='json')
        self.assertEqual(res1.status_code, 200)
        self.assertEqual(res2.status_code, 200)

        group.refresh_from_db()
        master_inv.refresh_from_db()
        self.assertEqual(group.status, 'tentative')
        self.assertEqual(group.total_amount, Decimal('2000000'))
        self.assertEqual(group.deposit_amount, Decimal('1000000'))
        self.assertEqual(master_inv.room_charge, Decimal('2000000'))
        self.assertEqual(master_inv.total_amount, Decimal('2000000'))

    # Kiểm tra lễ tân hủy lẻ 2/3 phòng đoàn ĐÃ cọc 50% còn 1 phòng cuối -> giữ cọc đã thu, đồng bộ Master Invoice và báo dư cọc cần hoàn
    def test_deposited_3room_group_staff_partial_cancel_down_to_1_flags_overpaid_deposit(self):
        from ..payments.models import Invoice, CashOutVoucher

        group, subs = self._create_group_with_subs(is_deposit_paid=True, status='confirmed', days_until=5, count=3)
        group.total_amount = Decimal('6000000')
        group.deposit_amount = Decimal('3000000')
        group.save(update_fields=['total_amount', 'deposit_amount'])
        master_inv = Invoice.objects.create(
            group_booking=group,
            room_charge=Decimal('6000000'),
            service_charge=Decimal('0'),
            total_amount=Decimal('6000000'),
            status='pending',
        )

        self.client.force_authenticate(user=self.receptionist)
        res1 = self.client.post('/api/bookings/cancel-booking/', {'booking_id': subs[0].id, 'reason': 'Giảm phòng 1'}, format='json')
        res2 = self.client.post('/api/bookings/cancel-booking/', {'booking_id': subs[1].id, 'reason': 'Giảm phòng 2'}, format='json')
        self.assertEqual(res1.status_code, 200)
        self.assertEqual(res2.status_code, 200)
        self.assertEqual(res2.data['group_overpaid_amount'], 1000000.0)
        self.assertTrue(res2.data['refund_pending'])

        group.refresh_from_db()
        master_inv.refresh_from_db()
        self.assertEqual(group.status, 'confirmed')
        self.assertEqual(group.total_amount, Decimal('2000000'))
        self.assertEqual(group.deposit_amount, Decimal('3000000'))
        self.assertEqual(master_inv.room_charge, Decimal('2000000'))
        self.assertEqual(master_inv.total_amount, Decimal('2000000'))

        # Group detail API reports overpaid_amount = 1,000,000 and remaining_balance = 0
        res_grp = self.client.get(f'/api/bookings/groups/{group.id}/')
        self.assertEqual(res_grp.status_code, 200)
        self.assertEqual(res_grp.data['active_rooms_count'], 1)
        self.assertEqual(res_grp.data['remaining_balance'], 0.0)
        self.assertEqual(res_grp.data['overpaid_amount'], 1000000.0)
        self.assertEqual(res_grp.data['deposit_status'], 'Dư cọc cần hoàn')

        # After cashier creates refund voucher of 1,000,000 -> overpaid_amount drops to 0
        CashOutVoucher.objects.create(
            voucher_type='REFUND_DEPOSIT',
            payment_method='TRANSFER',
            amount=Decimal('1000000'),
            group_booking=group,
            recipient_name='Nguyen Leader',
            reason='Hoàn cọc dư do giảm 2 phòng đoàn',
            user=self.receptionist,
        )
        res_grp_after = self.client.get(f'/api/bookings/groups/{group.id}/')
        self.assertEqual(res_grp_after.status_code, 200)
        self.assertEqual(res_grp_after.data['overpaid_amount'], 0.0)

    # Kiểm tra đoàn ALL_INCLUSIVE có dịch vụ phát sinh sau khi quyết toán không bị báo nhầm dư cọc cần hoàn
    def test_all_inclusive_group_checkout_with_incidentals_does_not_flag_false_overpaid_deposit(self):
        from ..bookings.models import BookingExtraService
        from ..payments.models import Payment

        group, subs = self._create_group_with_subs(is_deposit_paid=True, status='checked_in', days_until=0, count=3)
        group.billing_type = 'ALL_INCLUSIVE'
        group.total_amount = Decimal('4650000')
        group.deposit_amount = Decimal('2325000')
        group.save(update_fields=['billing_type', 'total_amount', 'deposit_amount'])

        Payment.objects.create(
            group_booking=group,
            amount=Decimal('2325000'),
            payment_method='TRANSFER',
            payment_status='COMPLETED',
            transaction_id='TXN-DEP-ALLINC-1',
        )

        # Phát sinh dịch vụ 180.000đ trên phòng 1 (chưa thanh toán, sẽ gom vào Master Invoice đoàn)
        BookingExtraService.objects.create(
            booking=subs[0],
            service_name='Phở Bò Bắp Hoa Thố Đá Hoàng Gia',
            quantity=1,
            price=Decimal('180000'),
            is_paid=False,
        )

        self.client.force_authenticate(user=self.receptionist)
        res_co = self.client.post(
            f'/api/bookings/groups/{group.id}/check-out/',
            {'payment_method': 'transfer', 'confirm_settle': True},
            format='json',
        )
        self.assertEqual(res_co.status_code, 200)
        self.assertEqual(res_co.data['overpaid_amount'], 0.0)

        grp_data = res_co.data['group_booking']
        self.assertEqual(grp_data['status'], 'completed')
        self.assertEqual(grp_data['overpaid_amount'], 0.0)
        self.assertEqual(grp_data['remaining_balance'], 0.0)
        self.assertEqual(grp_data['grand_total_amount'], 4830000.0)
        self.assertEqual(grp_data['incidentals_total'], 180000.0)
        self.assertEqual(grp_data['deposit_status'], 'Đã thanh toán 100%')

    # Kiểm tra đặt đoàn kèm xe đưa đón sân bay cấp đoàn (group_transport): lưu transport_info, cộng Master Invoice và chặn giờ quá khứ
    def test_group_booking_with_group_level_transport_stores_info_and_blocks_past_time(self):
        from ..services.models import ServiceCategory, ServiceItem, ServiceRequest
        from ..services.transport_utils import parse_transport_info
        from ..rooms.models import Room

        for num in ['401', '402']:
            Room.objects.create(room_number=num, category=self.cat_std, floor=4, status='available')

        cat_transport = ServiceCategory.objects.create(name='Đưa đón & Vận chuyển')
        shuttle = ServiceItem.objects.create(
            category=cat_transport,
            name='Xe Maybach Đưa Đón Sân Bay',
            price=Decimal('500000'),
            is_active=True,
        )

        c_in = self.today + timedelta(days=3)
        c_out = c_in + timedelta(days=2)
        base_payload = {
            'group_name': 'Đoàn Công ty MICE Test',
            'leader_name': 'Nguyễn Văn Trưởng Đoàn',
            'leader_phone': '0905111222',
            'leader_email': 'leader_mice@example.com',
            'check_in_date': c_in.strftime('%Y-%m-%d'),
            'check_out_date': c_out.strftime('%Y-%m-%d'),
            'rooms': [{'category_id': self.cat_std.id, 'quantity': 2}],
            'payment_option': 'DEPOSIT_50',
        }

        self.client.force_authenticate(user=self.leader)

        # 1. Giờ đón xe trong quá khứ -> bị chặn 400
        past_payload = {
            **base_payload,
            'group_transport': {
                'service_id': shuttle.id,
                'quantity': 1,
                'request_time': (timezone.now() - timedelta(hours=2)).isoformat(),
                'transport_info': {
                    'trip_type': 'pickup',
                    'flight_code': 'vn789',
                    'pickup_location': 'Sân bay Quốc tế Đà Nẵng',
                    'passengers': 4,
                },
            },
        }
        res_past = self.client.post('/api/bookings/groups/', past_payload, format='json')
        self.assertEqual(res_past.status_code, 400)

        # 2. Giờ đón xe hợp lệ (2 chuyến x 500k = 1,000,000đ) -> tạo thành công 201 và lưu đủ transport_info
        valid_pickup = timezone.now() + timedelta(days=3)
        valid_payload = {
            **base_payload,
            'group_transport': {
                'service_id': shuttle.id,
                'quantity': 2,
                'request_time': valid_pickup.isoformat(),
                'transport_info': {
                    'trip_type': 'pickup',
                    'flight_code': 'vn789',
                    'pickup_location': 'Cổng đến Quốc nội - Sân bay Đà Nẵng',
                    'passengers': 4,
                    'luggage': '4 vali lớn',
                },
            },
        }
        res_ok = self.client.post('/api/bookings/groups/', valid_payload, format='json')
        self.assertEqual(res_ok.status_code, 201)
        group_id = res_ok.data['group_booking']['id']
        group = GroupBooking.objects.get(pk=group_id)

        # 2 phòng x 2 đêm x 1,000,000 = 4,000,000 + 2 chuyến xe x 500,000 = 5,000,000
        self.assertEqual(group.total_amount, Decimal('5000000'))
        self.assertEqual(group.master_invoice.service_charge, Decimal('1000000'))
        self.assertEqual(group.master_invoice.total_amount, Decimal('5000000'))

        sr = ServiceRequest.objects.filter(booking__group_booking=group, service=shuttle).first()
        self.assertIsNotNone(sr)
        self.assertEqual(sr.quantity, 2)
        self.assertTrue(sr.is_scheduled)
        t_info = parse_transport_info(sr.note)
        self.assertEqual(t_info['flight_code'], 'VN789')
        self.assertEqual(t_info['trip_type'], 'pickup')
        self.assertEqual(t_info['passengers'], 4)

    # Kiểm tra đơn đoàn chưa cọc quá hạn HotelSetting.auto_cancel_minutes sẽ tự hủy & nhả phòng, còn đoàn đã cọc không bị ảnh hưởng
    def test_overdue_tentative_group_auto_cancels_by_hotel_setting_and_releases_rooms(self):
        from ..bookings.models import HotelSetting
        from ..payments.models import Invoice
        from ..rooms.models import Room

        setting = HotelSetting.get_settings()
        setting.auto_cancel_minutes = 20
        setting.save(update_fields=['auto_cancel_minutes'])

        # Tạo 3 phòng vật lý trong hạng self.cat_std
        for num in ['301', '302', '303']:
            Room.objects.create(room_number=num, category=self.cat_std, floor=3, status='available')

        unpaid_group, unpaid_subs = self._create_group_with_subs(is_deposit_paid=False, status='tentative', days_until=6, count=2)
        unpaid_inv = Invoice.objects.create(
            group_booking=unpaid_group,
            room_charge=Decimal('4000000'),
            service_charge=Decimal('0'),
            total_amount=Decimal('4000000'),
            status='pending',
        )
        paid_group, paid_subs = self._create_group_with_subs(is_deposit_paid=True, status='confirmed', days_until=6, count=1)

        c_in = unpaid_group.check_in_date.strftime('%Y-%m-%d')
        c_out = unpaid_group.check_out_date.strftime('%Y-%m-%d')

        # 1. Khi còn trong hạn 20 phút -> 2 phòng unpaid + 1 phòng paid = 3 phòng bận -> còn 0 phòng trống
        res_before = self.client.get(f'/api/bookings/check-availability/?check_in_date={c_in}&check_out_date={c_out}&category_id={self.cat_std.id}')
        self.assertEqual(res_before.status_code, 200)
        self.assertEqual(res_before.data['available_rooms'], 0)

        # 2. Quá hạn 25 phút (> 20 phút) cho cả 2 đoàn -> chỉ đoàn chưa cọc tự hủy và nhả 2 phòng
        overdue_ts = timezone.now() - timedelta(minutes=25)
        GroupBooking.objects.filter(pk__in=[unpaid_group.id, paid_group.id]).update(created_at=overdue_ts)
        Booking.objects.filter(pk__in=[s.id for s in unpaid_subs + paid_subs]).update(created_at=overdue_ts)

        res_after = self.client.get(f'/api/bookings/check-availability/?check_in_date={c_in}&check_out_date={c_out}&category_id={self.cat_std.id}')
        self.assertEqual(res_after.status_code, 200)
        self.assertEqual(res_after.data['available_rooms'], 2)

        unpaid_group.refresh_from_db()
        unpaid_inv.refresh_from_db()
        paid_group.refresh_from_db()
        self.assertEqual(unpaid_group.status, 'cancelled')
        self.assertIn('Tự động hủy', unpaid_group.note)
        self.assertEqual(unpaid_inv.status, 'cancelled')
        for s in unpaid_subs:
            s.refresh_from_db()
            self.assertEqual(s.status, 'cancelled')
        # Đoàn đã cọc giữ nguyên confirmed
        self.assertEqual(paid_group.status, 'confirmed')
        paid_subs[0].refresh_from_db()
        self.assertEqual(paid_subs[0].status, 'confirmed')

    # Kiểm tra hủy đơn lẻ đã thanh toán VietQR báo cho Thu ngân/Quản lý và khi lập phiếu chi hoàn tiền sẽ báo về tài khoản khách
    def test_paid_single_booking_cancel_notifies_cashier_and_cashout_notifies_guest(self):
        from ..payments.models import Invoice, Payment, CashOutVoucher

        cashier = User.objects.create_user(
            username='cashier_refund_test',
            email='cashier_refund@example.com',
            password='Password123!',
            role='cashier',
            is_staff=True,
        )
        c_in = self.today + timedelta(days=5)
        c_out = c_in + timedelta(days=2)
        bk = Booking.objects.create(
            guest=self.leader,
            category=self.cat_std,
            check_in_date=c_in,
            check_out_date=c_out,
            total_amount=Decimal('2500000'),
            status='paid',
        )
        Invoice.objects.create(booking=bk, room_charge=Decimal('2500000'), total_amount=Decimal('2500000'), status='paid')
        Payment.objects.create(booking=bk, amount=Decimal('2500000'), payment_method='TRANSFER', payment_status='COMPLETED')

        # 1. Khách hủy đơn đã thanh toán (trước >= 48h) kèm STK nhận hoàn tiền -> Thu ngân nhận thông báo [CẦN HOÀN TIỀN] có STK & Khách nhận thông báo chờ hoàn
        self.client.force_authenticate(user=self.leader)
        res_cancel = self.client.post(
            '/api/bookings/cancel-booking/',
            {
                'booking_id': bk.id,
                'reason': 'Đổi kế hoạch',
                'refund_bank_name': 'MB Bank',
                'refund_account_number': '0987654321',
                'refund_account_holder': 'NGUYEN LEADER',
            },
            format='json',
        )
        self.assertEqual(res_cancel.status_code, 200)
        self.assertTrue(res_cancel.data['refund_pending'])
        self.assertEqual(res_cancel.data['refund_bank_info']['bank_name'], 'MB Bank')
        self.assertEqual(res_cancel.data['refund_bank_info']['account_number'], '0987654321')
        self.assertTrue(
            Notification.objects.filter(
                recipient=cashier,
                title__icontains='CẦN HOÀN TIỀN',
                message__icontains='0987654321',
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(recipient=self.leader, title__icontains='chờ hoàn tiền', message__icontains=bk.booking_code).exists()
        )

        # 1b. Khi nhân viên cập nhật internal_note, thông tin STK nhận hoàn tiền vẫn được bảo toàn & không lộ raw JSON tag
        manager = User.objects.create_user(
            username='manager_refund_test',
            email='manager_refund@example.com',
            password='Password123!',
            role='admin',
            is_staff=True,
            is_superuser=True,
        )
        self.client.force_authenticate(user=manager)
        res_patch_note = self.client.patch(
            f'/api/bookings/{bk.id}/',
            {'internal_note': 'Đã gọi xác nhận STK với khách'},
            format='json',
        )
        self.assertEqual(res_patch_note.status_code, 200)
        self.assertEqual(res_patch_note.data['internal_note'], 'Đã gọi xác nhận STK với khách')
        self.assertEqual(res_patch_note.data['refund_bank_info']['account_number'], '0987654321')

        # 2. Thu ngân lập phiếu chi hoàn tiền kèm thông tin STK ngân hàng -> API trả trường ngân hàng sạch, ẩn raw tag & báo về tài khoản khách
        self.client.force_authenticate(user=cashier)
        res_co = self.client.post(
            '/api/payments/cash-outs/',
            {
                'voucher_type': 'REFUND_CANCEL',
                'payment_method': 'TRANSFER',
                'amount': 2500000,
                'recipient_name': 'Nguyen Leader',
                'recipient_bank_name': 'MB Bank',
                'recipient_account_number': '0987654321',
                'recipient_account_holder': 'NGUYEN LEADER',
                'reason': f'Hoàn tiền hủy đơn #{bk.booking_code}',
                'booking_id': bk.id,
            },
            format='json',
        )
        self.assertEqual(res_co.status_code, 201)
        voucher_data = res_co.data['data']
        self.assertEqual(voucher_data['recipient_bank_name'], 'MB Bank')
        self.assertEqual(voucher_data['recipient_account_number'], '0987654321')
        self.assertEqual(voucher_data['recipient_account_holder'], 'NGUYEN LEADER')
        self.assertEqual(voucher_data['reason'], f'Hoàn tiền hủy đơn #{bk.booking_code}')
        self.assertTrue(
            Notification.objects.filter(recipient=self.leader, title__icontains='Đã hoàn tiền', message__icontains=bk.booking_code).exists()
        )

        res_detail = self.client.get(f'/api/bookings/{bk.id}/')
        self.assertEqual(res_detail.status_code, 200)
        self.assertEqual(res_detail.data['refunded_amount'], 2500000.0)
        self.assertEqual(res_detail.data['refund_bank_info']['summary'], 'MB Bank - 0987654321 - NGUYEN LEADER')

    # Kiểm tra Walk-in và Đặt trước (Phone/Zalo) lưu đầy đủ transport_info + request_time và chặn giờ đón trong quá khứ
    def test_walk_in_and_advance_reservation_support_transport_info_and_block_past_time(self):
        from ..services.transport_utils import parse_transport_info

        admin = User.objects.create_user(
            username='admin_walkin_transport',
            email='admin_walkin_transport@example.com',
            password='Password123!',
            role='admin',
            is_staff=True,
            is_superuser=True,
        )
        room = Room.objects.create(room_number='801', floor=8, category=self.cat_std, status='available')
        transport_cat = ServiceCategory.objects.create(
            name='Đưa đón & Vận chuyển',
            icon='car',
        )
        car_svc = ServiceItem.objects.create(
            category=transport_cat,
            name='Đưa Đón Sân Bay Bằng Xe Maybach',
            price=Decimal('500000'),
            is_active=True,
        )

        self.client.force_authenticate(user=admin)
        tomorrow = self.today + timedelta(days=1)
        future_rt = (timezone.now() + timedelta(hours=3)).isoformat()
        past_rt = (timezone.now() - timedelta(hours=2)).isoformat()

        # 1. Walk-in với giờ đón ở quá khứ -> 400 (và không tạo booking rác)
        res_bad = self.client.post(
            '/api/bookings/walk-in/',
            {
                'guest_name': 'Khách Walkin Quá Khứ',
                'guest_phone': '0911000111',
                'identity_card': '048099001111',
                'room_id': room.id,
                'check_out_date': tomorrow.isoformat(),
                'services': [{
                    'service_id': car_svc.id,
                    'quantity': 1,
                    'request_time': past_rt,
                    'transport_info': {'trip_type': 'dropoff', 'flight_code': 'VN111'},
                }],
            },
            format='json',
        )
        self.assertEqual(res_bad.status_code, 400)
        self.assertEqual(Booking.objects.filter(identity_card='048099001111').count(), 0)

        # 2. Walk-in hợp lệ với xe tiễn sân bay -> lưu transport_info + is_scheduled=True + cộng tiền vào Invoice
        res_walkin = self.client.post(
            '/api/bookings/walk-in/',
            {
                'guest_name': 'Khách Walkin Hợp Lệ',
                'guest_phone': '0911000222',
                'identity_card': '048099002222',
                'room_id': room.id,
                'check_out_date': tomorrow.isoformat(),
                'services': [{
                    'service_id': car_svc.id,
                    'quantity': 1,
                    'request_time': future_rt,
                    'note': 'Tiễn ra sân bay',
                    'transport_info': {
                        'trip_type': 'dropoff',
                        'flight_code': 'VN156',
                        'pickup_location': 'Sảnh chính Khách sạn TA Đà Nẵng',
                        'passengers': 2,
                        'luggage': '3 kiện',
                    },
                }],
            },
            format='json',
        )
        self.assertEqual(res_walkin.status_code, 201)
        walkin_bk_id = res_walkin.data['booking']['id']
        walkin_sr = ServiceRequest.objects.get(booking_id=walkin_bk_id, service=car_svc)
        self.assertTrue(walkin_sr.is_scheduled)
        t_info = parse_transport_info(walkin_sr.note)
        self.assertEqual(t_info['trip_type'], 'dropoff')
        self.assertEqual(t_info['flight_code'], 'VN156')
        self.assertEqual(t_info['passengers'], 2)

        # 3. Advance reservation hợp lệ với xe đón sân bay
        adv_in = self.today + timedelta(days=3)
        adv_out = adv_in + timedelta(days=2)
        adv_rt = (timezone.now() + timedelta(days=3)).isoformat()
        res_adv = self.client.post(
            '/api/bookings/advance-reservation/',
            {
                'guest_name': 'Khách Đặt Trước Zalo',
                'guest_phone': '0911000333',
                'identity_card': '048099003333',
                'category_id': self.cat_std.id,
                'check_in_date': adv_in.isoformat(),
                'check_out_date': adv_out.isoformat(),
                'services': [{
                    'service_id': car_svc.id,
                    'quantity': 2,
                    'request_time': adv_rt,
                    'note': 'Đón sân bay 2 chuyến',
                    'transport_info': {
                        'trip_type': 'pickup',
                        'flight_code': 'VJ628',
                        'pickup_location': 'Sân bay Quốc tế Đà Nẵng (DAD)',
                        'passengers': 4,
                        'luggage': '4 kiện',
                    },
                }],
            },
            format='json',
        )
        self.assertEqual(res_adv.status_code, 201)
        adv_bk_id = res_adv.data['booking']['id']
        adv_sr = ServiceRequest.objects.get(booking_id=adv_bk_id, service=car_svc)
        self.assertTrue(adv_sr.is_scheduled)
        adv_t_info = parse_transport_info(adv_sr.note)
        self.assertEqual(adv_t_info['trip_type'], 'pickup')
        self.assertEqual(adv_t_info['flight_code'], 'VJ628')
        self.assertEqual(adv_sr.total_price, Decimal('1000000'))

        # 4. Lễ tân thêm dịch vụ đưa đón vào đơn hiện có qua add-extra-service -> lưu đầy đủ transport_info
        res_extra = self.client.post(
            f'/api/bookings/{walkin_bk_id}/add-extra-service/',
            {
                'service_id': car_svc.id,
                'quantity': 1,
                'service_status': 'pending',
                'is_scheduled': True,
                'request_time': future_rt,
                'note': 'Khách gọi lễ tân đặt thêm xe tiễn',
                'transport_info': {
                    'trip_type': 'dropoff',
                    'flight_code': 'QH102',
                    'pickup_location': 'Sảnh chính Khách sạn TA Đà Nẵng',
                    'passengers': 2,
                    'luggage': '2 kiện',
                },
            },
            format='json',
        )
        self.assertEqual(res_extra.status_code, 201)
        extra_sr = ServiceRequest.objects.filter(booking_id=walkin_bk_id, service=car_svc).order_by('-id').first()
        self.assertIsNotNone(extra_sr)
        self.assertTrue(extra_sr.is_scheduled)
        extra_t_info = parse_transport_info(extra_sr.note)
        self.assertEqual(extra_t_info['trip_type'], 'dropoff')
        self.assertEqual(extra_t_info['flight_code'], 'QH102')

    def test_invoice_folio_does_not_double_count_prepaid_addon_or_skew_promo_discount(self):
        """
        Tái hiện đúng kịch bản #BK-15D7BB:
        - 2 đêm x 2.850.000 = 5.700.000đ
        - Hạng thành viên giảm 570.000đ + KM WELCOME10 giảm 10% (570.000đ) => Tiền phòng thuần = 4.560.000đ
        - Dịch vụ đặt kèm xe đưa đón 2.000đ thanh toán GỘP trong 1 giao dịch Quẹt thẻ POS 4.562.000đ
        - Phát sinh thêm 2 món tại phòng chưa thanh toán: 180.000đ + 2.000đ = 182.000đ
        => promotion_discount PHẢI là 570.000đ (không bị lệch thành 568.000đ)
        => paid_amount PHẢI là 4.562.000đ (không bị cộng trùng 2.000đ thành 4.564.000đ)
        => remaining_balance PHẢI là 182.000đ (cả serializer lẫn /summary/)
        => Nếu sau đó khách trả tiền mặt 180.000đ tại phòng (không có Payment SVC-), paid_amount = 4.742.000đ & remaining = 2.000đ.
        """
        from ..payments.models import Payment
        from ..services.models import ServiceCategory, ServiceItem, ServiceRequest

        guest_invoice = User.objects.create_user(
            username='guest_invoice_bk15d7bb',
            email='guest_invoice_bk15d7bb@example.com',
            password='Password123!',
            role='guest',
        )
        receptionist_invoice = User.objects.create_user(
            username='rec_invoice_bk15d7bb',
            email='rec_invoice_bk15d7bb@example.com',
            password='Password123!',
            role='receptionist',
            is_staff=True,
        )
        cat_suite = RoomCategory.objects.create(
            name='Premier Oceanfront Suite',
            slug='premier-oceanfront-suite-test',
            size=65.0,
            bed_type='1 Giường King',
            capacity=2,
            base_price=Decimal('2850000'),
        )
        room_305 = Room.objects.create(
            room_number='305',
            category=cat_suite,
            status='occupied',
            floor=3,
        )
        promo = Promotion.objects.create(
            code='WELCOME10TEST',
            name='Giảm 10%',
            discount_type='percentage',
            discount_value=Decimal('10'),
            valid_from=timezone.now() - timedelta(days=1),
            valid_to=timezone.now() + timedelta(days=30),
            is_active=True,
        )
        svc_cat = ServiceCategory.objects.create(name='Dịch vụ test')
        car_svc = ServiceItem.objects.create(category=svc_cat, name='Đưa Đón Sân Bay', price=Decimal('2000'), is_active=True)
        pho_svc = ServiceItem.objects.create(category=svc_cat, name='Phở Bò', price=Decimal('180000'), is_active=True)
        juice_svc = ServiceItem.objects.create(category=svc_cat, name='Nước Ép', price=Decimal('2000'), is_active=True)

        bk = Booking.objects.create(
            guest=guest_invoice,
            category=cat_suite,
            room=room_305,
            check_in_date=self.today,
            check_out_date=self.today + timedelta(days=2),
            status='checked_in',
            total_amount=Decimal('4562000'),  # 4.560.000 phòng + 2.000 xe đặt kèm
            membership_discount=Decimal('570000'),
            applied_promotion=promo,
            note='Phòng tầng cao. Quẹt thẻ POS: Đã thanh toán (4,562,000 VND)',
        )
        Invoice.objects.create(
            booking=bk,
            room_charge=Decimal('4560000'),
            service_charge=Decimal('2000'),
            total_amount=Decimal('4562000'),
            payment_method='credit_card',
            status='paid',
        )
        Payment.objects.create(
            booking=bk,
            transaction_id=f'TXN-{bk.booking_code}',
            amount=Decimal('4562000'),
            payment_method='CREDIT_CARD',
            payment_status='COMPLETED',
        )
        # 1 dịch vụ add-on đã thanh toán gộp trong POS 4.562.000đ
        ServiceRequest.objects.create(
            booking=bk, service=car_svc, quantity=1,
            unit_price=Decimal('2000'), total_price=Decimal('2000'),
            status='completed', is_paid=True,
        )
        # 2 dịch vụ gọi thêm tại phòng chưa thanh toán
        sr_pho = ServiceRequest.objects.create(
            booking=bk, service=pho_svc, quantity=1,
            unit_price=Decimal('180000'), total_price=Decimal('180000'),
            status='completed', is_paid=False,
        )
        ServiceRequest.objects.create(
            booking=bk, service=juice_svc, quantity=1,
            unit_price=Decimal('2000'), total_price=Decimal('2000'),
            status='completed', is_paid=False,
        )

        self.client.force_authenticate(user=receptionist_invoice)

        # Kiểm tra BookingSerializer (GET /api/bookings/{id}/)
        res_detail = self.client.get(f'/api/bookings/{bk.id}/')
        self.assertEqual(res_detail.status_code, 200)
        self.assertEqual(float(res_detail.data['room_charge']), 4560000.0)
        self.assertEqual(float(res_detail.data['promotion_discount']), 570000.0)
        self.assertEqual(float(res_detail.data['membership_discount']), 570000.0)
        self.assertEqual(float(res_detail.data['service_charge']), 184000.0)
        self.assertEqual(float(res_detail.data['grand_total_amount']), 4744000.0)
        self.assertEqual(float(res_detail.data['paid_amount']), 4562000.0)
        self.assertEqual(float(res_detail.data['remaining_balance']), 182000.0)
        self.assertEqual(res_detail.data['payment_method'], 'CREDIT_CARD')

        # Kiểm tra API /summary/ (dùng cho CheckOutModal)
        res_summary = self.client.get(f'/api/bookings/{bk.id}/summary/')
        self.assertEqual(res_summary.status_code, 200)
        self.assertEqual(float(res_summary.data['room_charge']), 4560000.0)
        self.assertEqual(float(res_summary.data['promotion_discount']), 570000.0)
        self.assertEqual(float(res_summary.data['grand_total']), 4744000.0)
        self.assertEqual(float(res_summary.data['paid_amount']), 4562000.0)
        self.assertEqual(float(res_summary.data['remaining_amount']), 182000.0)

        # Kịch bản mở rộng: Khách trả thêm tiền mặt 180.000đ cho Phở bò tại phòng (không có bản ghi Payment SVC-)
        sr_pho.is_paid = True
        sr_pho.save(update_fields=['is_paid'])

        res_detail_2 = self.client.get(f'/api/bookings/{bk.id}/')
        self.assertEqual(float(res_detail_2.data['paid_amount']), 4742000.0)
        self.assertEqual(float(res_detail_2.data['remaining_balance']), 2000.0)

        res_summary_2 = self.client.get(f'/api/bookings/{bk.id}/summary/')
        self.assertEqual(float(res_summary_2.data['paid_amount']), 4742000.0)
        self.assertEqual(float(res_summary_2.data['remaining_amount']), 2000.0)

    def test_room_only_group_transport_belongs_to_master_contract_not_sub_room_debt(self):
        """
        Đoàn ROOM_ONLY có đặt kèm xe đưa đón sân bay cấp đoàn (2.000đ) và yêu cầu cọc 50%:
        - Tổng HĐ đoàn = tiền phòng + 2.000đ xe, cọc 50% tính trên Tổng HĐ.
        - Phòng đại diện (#1) KHÔNG bị báo nợ 2.000đ tiền xe (cả trước khi đóng cọc lẫn sau khi đóng cọc).
        - Mục xe trong extra_services có cờ is_group_contract_item=True để Hóa đơn tổng đoàn hiển thị đúng.
        - Khi khách phòng #1 gọi thêm món cá nhân 180.000đ -> chỉ nợ đúng 180.000đ.
        """
        from ..services.models import ServiceCategory, ServiceItem, ServiceRequest

        admin = User.objects.create_user(
            username='admin_grp_transport_billing',
            email='admin_grp_transport_billing@example.com',
            password='Password123!',
            role='admin',
            is_staff=True,
            is_superuser=True,
        )
        Room.objects.create(room_number='901', floor=9, category=self.cat_std, status='available')
        Room.objects.create(room_number='902', floor=9, category=self.cat_std, status='available')
        transport_cat = ServiceCategory.objects.create(name='Đưa đón & Vận chuyển', icon='car')
        food_cat = ServiceCategory.objects.create(name='Ẩm thực tại phòng', icon='utensils')
        shuttle = ServiceItem.objects.create(category=transport_cat, name='Xe Maybach Sân Bay', price=Decimal('2000'), is_active=True)
        pho = ServiceItem.objects.create(category=food_cat, name='Phở Bò', price=Decimal('180000'), is_active=True)

        self.client.force_authenticate(user=admin)
        check_in = self.today + timedelta(days=1)
        check_out = check_in + timedelta(days=1)
        pickup_dt = timezone.now() + timedelta(days=1, hours=2)

        res = self.client.post(
            '/api/bookings/groups/',
            {
                'group_name': 'Đoàn Công Ty ROOM_ONLY',
                'leader_name': 'Trưởng Đoàn Test',
                'leader_phone': '0909888777',
                'leader_email': 'leader_room_only@example.com',
                'check_in_date': check_in.isoformat(),
                'check_out_date': check_out.isoformat(),
                'billing_type': 'ROOM_ONLY',
                'payment_option': 'DEPOSIT_50',
                'is_deposit_paid': False,
                'rooms': [{'category_id': self.cat_std.id, 'quantity': 2}],
                'group_transport': {
                    'service_id': shuttle.id,
                    'quantity': 1,
                    'request_time': pickup_dt.isoformat(),
                    'transport_info': {
                        'trip_type': 'pickup',
                        'flight_code': 'VN1234',
                        'pickup_location': 'Sân bay Quốc tế Đà Nẵng',
                        'passengers': 2,
                    },
                },
            },
            format='json',
        )
        self.assertEqual(res.status_code, 201)
        grp_data = res.data['group_booking']
        # 2 phòng x 1.000.000 + 2.000 xe = 2.002.000 -> cọc 50% = 1.001.000
        self.assertEqual(float(grp_data['total_amount']), 2002000.0)
        self.assertEqual(float(grp_data['deposit_amount']), 1001000.0)

        lead_sub = grp_data['sub_bookings'][0]
        lead_id = lead_sub['id']

        # Trước khi đóng cọc: phòng đại diện KHÔNG bị báo nợ 2.000đ tiền xe của đoàn
        res_lead_before = self.client.get(f'/api/bookings/{lead_id}/')
        self.assertEqual(res_lead_before.status_code, 200)
        self.assertEqual(float(res_lead_before.data['remaining_balance']), 0.0)
        self.assertTrue(any(s.get('is_group_contract_item') for s in res_lead_before.data['extra_services']))

        res_sum_before = self.client.get(f'/api/bookings/{lead_id}/summary/')
        self.assertEqual(res_sum_before.status_code, 200)
        self.assertEqual(float(res_sum_before.data['remaining_amount']), 0.0)

        # Khách phòng #1 gọi thêm 1 bát Phở Bò cá nhân 180.000đ -> chỉ nợ đúng 180.000đ
        ServiceRequest.objects.create(
            booking_id=lead_id,
            service=pho,
            quantity=1,
            unit_price=Decimal('180000'),
            total_price=Decimal('180000'),
            status='completed',
            is_paid=False,
        )
        res_lead_after = self.client.get(f'/api/bookings/{lead_id}/')
        self.assertEqual(float(res_lead_after.data['remaining_balance']), 180000.0)

        res_sum_after = self.client.get(f'/api/bookings/{lead_id}/summary/')
        self.assertEqual(float(res_sum_after.data['remaining_amount']), 180000.0)

    def test_group_cash_deposit_binds_to_open_cashier_shift_and_legacy_txn_grp_counts(self):
        """
        Kiểm tra thu cọc tiền mặt đơn đoàn (cả tạo mới thu ngay lẫn confirm-deposit)
        và giao dịch TXN-GRP-* chưa gắn shift trong khung giờ ca mở đều cộng đúng vào cash_in của ca trực.
        """
        from ..payments.models import CashierShift, Payment

        admin = User.objects.create_user(
            username='admin_grp_shift',
            email='admin_grp_shift@example.com',
            password='Password123!',
            role='admin',
            is_staff=True,
            is_superuser=True,
        )
        cashier = User.objects.create_user(
            username='cashier_grp_shift',
            email='cashier_grp_shift@example.com',
            password='Password123!',
            role='cashier',
            is_staff=True,
        )
        Room.objects.create(room_number='911', floor=9, category=self.cat_std, status='available')
        Room.objects.create(room_number='912', floor=9, category=self.cat_std, status='available')

        shift = CashierShift.objects.create(
            user=cashier,
            shift_type='MORNING',
            opening_cash=Decimal('3000000'),
            status='OPEN',
        )

        self.client.force_authenticate(user=admin)
        check_in = self.today + timedelta(days=2)
        check_out = check_in + timedelta(days=1)

        # 1. Admin tạo đoàn và tích "Đã nhận tiền cọc ngay" bằng CASH -> tự gắn vào ca đang mở của quầy
        res = self.client.post(
            '/api/bookings/groups/',
            {
                'group_name': 'Đoàn FPT Cash Deposit',
                'leader_name': 'Lê Tuấn Anh',
                'leader_phone': '0378214569',
                'check_in_date': check_in.isoformat(),
                'check_out_date': check_out.isoformat(),
                'billing_type': 'ROOM_ONLY',
                'payment_option': 'DEPOSIT_50',
                'deposit_payment_method': 'CASH',
                'is_deposit_paid': True,
                'rooms': [{'category_id': self.cat_std.id, 'quantity': 2}],
            },
            format='json',
        )
        self.assertEqual(res.status_code, 201)
        grp_id = res.data['group_booking']['id']
        pay = Payment.objects.get(group_booking_id=grp_id)
        self.assertEqual(pay.shift_id, shift.id)
        self.assertEqual(pay.payment_method, 'CASH')

        summary = shift.calculate_current_summary()
        self.assertEqual(summary['cash_in'], 1000000.0)
        self.assertEqual(summary['expected_cash'], 4000000.0)

        # 2. Giả lập giao dịch TXN-GRP-* cũ hơn chưa gắn shift (shift=None) phát sinh trong ca đang mở -> vẫn cộng đủ
        Payment.objects.filter(pk=pay.pk).update(shift=None)
        summary_fallback = shift.calculate_current_summary()
        self.assertEqual(summary_fallback['cash_in'], 1000000.0)
        self.assertEqual(summary_fallback['expected_cash'], 4000000.0)

    def test_room_only_group_checkout_blocks_unpaid_room_incidentals_until_settled(self):
        """
        Đoàn ROOM_ONLY (Khách tự trả phát sinh) có 2 phòng đang ở + xe đặt kèm đoàn 2.000đ:
        - Nếu Phòng #1 gọi thêm Phở Bò 180.000đ chưa thanh toán -> Check-out toàn đoàn PHẢI BỊ CHẶN (400 UNSETTLED_ROOM_INCIDENTALS),
          báo đúng 1 phòng nợ 180.000đ (không tính nhầm 2.000đ xe đặt kèm đoàn).
        - Sau khi Phòng #1 đã thanh toán xong 180.000đ -> Check-out toàn đoàn THÀNH CÔNG (200).
        """
        from ..payments.models import Payment
        from ..services.models import ServiceCategory, ServiceItem, ServiceRequest

        admin = User.objects.create_user(
            username='admin_grp_co_guard',
            email='admin_grp_co_guard@example.com',
            password='Password123!',
            role='admin',
            is_staff=True,
            is_superuser=True,
        )
        Room.objects.create(room_number='921', floor=9, category=self.cat_std, status='available')
        Room.objects.create(room_number='922', floor=9, category=self.cat_std, status='available')
        transport_cat = ServiceCategory.objects.create(name='Đưa đón & Vận chuyển', icon='car')
        food_cat = ServiceCategory.objects.create(name='Ẩm thực tại phòng', icon='utensils')
        shuttle = ServiceItem.objects.create(category=transport_cat, name='Xe Maybach Sân Bay', price=Decimal('2000'), is_active=True)
        pho = ServiceItem.objects.create(category=food_cat, name='Phở Bò', price=Decimal('180000'), is_active=True)

        self.client.force_authenticate(user=admin)
        check_in = self.today
        check_out = self.today + timedelta(days=1)
        pickup_dt = timezone.now() + timedelta(hours=2)

        res_create = self.client.post(
            '/api/bookings/groups/',
            {
                'group_name': 'Đoàn Guardrail ROOM_ONLY',
                'leader_name': 'Trưởng Đoàn Guard',
                'leader_phone': '0909111222',
                'check_in_date': check_in.isoformat(),
                'check_out_date': check_out.isoformat(),
                'billing_type': 'ROOM_ONLY',
                'payment_option': 'DEPOSIT_50',
                'deposit_payment_method': 'TRANSFER',
                'is_deposit_paid': True,
                'rooms': [{'category_id': self.cat_std.id, 'quantity': 2}],
                'group_transport': {
                    'service_id': shuttle.id,
                    'quantity': 1,
                    'request_time': pickup_dt.isoformat(),
                    'transport_info': {
                        'trip_type': 'pickup',
                        'flight_code': 'VN777',
                        'pickup_location': 'Sân bay Quốc tế Đà Nẵng',
                        'passengers': 2,
                    },
                },
            },
            format='json',
        )
        self.assertEqual(res_create.status_code, 201)
        grp_id = res_create.data['group_booking']['id']
        subs = res_create.data['group_booking']['sub_bookings']
        lead_id = subs[0]['id']

        # Check-in toàn đoàn
        res_ci = self.client.post(f'/api/bookings/groups/{grp_id}/check-in/')
        self.assertEqual(res_ci.status_code, 200)

        # Phòng #1 phát sinh 180.000đ Phở Bò chưa thanh toán
        sr_pho = ServiceRequest.objects.create(
            booking_id=lead_id,
            service=pho,
            quantity=1,
            unit_price=Decimal('180000'),
            total_price=Decimal('180000'),
            status='completed',
            is_paid=False,
        )

        # 1. Thử Check-out toàn đoàn ngay -> PHẢI bị chặn (400 UNSETTLED_ROOM_INCIDENTALS)
        res_co_blocked = self.client.post(
            f'/api/bookings/groups/{grp_id}/check-out/',
            {'confirm_settle': True, 'payment_method': 'transfer'},
            format='json',
        )
        self.assertEqual(res_co_blocked.status_code, 400)
        self.assertEqual(res_co_blocked.data.get('code'), 'UNSETTLED_ROOM_INCIDENTALS')
        self.assertEqual(len(res_co_blocked.data.get('unpaid_rooms', [])), 1)
        self.assertEqual(float(res_co_blocked.data['unpaid_rooms'][0]['unpaid_amount']), 180000.0)
        self.assertEqual(float(res_co_blocked.data['total_unpaid_incidentals']), 180000.0)

        # 2. Khách phòng #1 thanh toán xong 180.000đ tiền Phở Bò
        sr_pho.is_paid = True
        sr_pho.save(update_fields=['is_paid'])
        Payment.objects.create(
            booking_id=lead_id,
            amount=Decimal('180000'),
            payment_method='CASH',
            payment_status='COMPLETED',
            transaction_id=f'SVC-REQ-{sr_pho.id}',
        )

        # 3. Check-out toàn đoàn lại -> THÀNH CÔNG (200)
        res_co_ok = self.client.post(
            f'/api/bookings/groups/{grp_id}/check-out/',
            {'confirm_settle': True, 'payment_method': 'transfer'},
            format='json',
        )
        self.assertEqual(res_co_ok.status_code, 200)
        self.assertEqual(res_co_ok.data['group_booking']['status'], 'completed')

    def test_room_only_sub_room_confirm_payment_marks_personal_services_paid_and_prevents_double_charge(self):
        """
        Tái hiện đúng luồng người dùng:
        - Đoàn ROOM_ONLY 2 phòng (đã cọc 50%, đã check-in) + xe đưa đón đoàn 2.000đ.
        - Phòng #1 phát sinh 180.000đ Phở Bò chưa thanh toán.
        - Lễ tân bấm thu tiền dịch vụ (POST /api/payments/confirm/) NHƯNG CHƯA bấm Hoàn tất Check-out:
          1) ServiceRequest Phở Bò lập tức chuyển sang is_paid=True (không bị kẹt False vì grand_total gộp tiền phòng).
          2) Mở lại Check-out (GET /api/bookings/{id}/summary/) báo remaining_amount = 0đ và paid_amount = 180.000đ.
          3) Gọi lại POST /api/payments/confirm/ không tạo giao dịch trùng.
          4) Bấm Check-out đơn lẻ sau đó KHÔNG tạo thêm Payment TXN-CHECKOUT trùng (tổng Payment phòng #1 giữ nguyên 180.000đ).
          5) Ngay cả khi dữ liệu cũ có Payment COMPLETED 180.000đ mà is_paid còn False, /summary/ vẫn trả remaining_amount = 0đ.
        """
        from ..payments.models import Payment
        from ..services.models import ServiceCategory, ServiceItem, ServiceRequest

        admin = User.objects.create_user(
            username='admin_sub_pay_sync',
            email='admin_sub_pay_sync@example.com',
            password='Password123!',
            role='admin',
            is_staff=True,
            is_superuser=True,
        )
        Room.objects.create(room_number='931', floor=9, category=self.cat_std, status='available')
        Room.objects.create(room_number='932', floor=9, category=self.cat_std, status='available')
        transport_cat = ServiceCategory.objects.create(name='Đưa đón & Vận chuyển', icon='car')
        food_cat = ServiceCategory.objects.create(name='Ẩm thực tại phòng', icon='utensils')
        shuttle = ServiceItem.objects.create(category=transport_cat, name='Xe Maybach Sân Bay', price=Decimal('2000'), is_active=True)
        pho = ServiceItem.objects.create(category=food_cat, name='Phở Bò', price=Decimal('180000'), is_active=True)

        self.client.force_authenticate(user=admin)
        check_in = self.today
        check_out = self.today + timedelta(days=1)
        pickup_dt = timezone.now() + timedelta(hours=2)

        res_create = self.client.post(
            '/api/bookings/groups/',
            {
                'group_name': 'Đoàn Sync Sub Payment',
                'leader_name': 'Trưởng Đoàn Sync',
                'leader_phone': '0909333444',
                'check_in_date': check_in.isoformat(),
                'check_out_date': check_out.isoformat(),
                'billing_type': 'ROOM_ONLY',
                'payment_option': 'DEPOSIT_50',
                'deposit_payment_method': 'TRANSFER',
                'is_deposit_paid': True,
                'rooms': [{'category_id': self.cat_std.id, 'quantity': 2}],
                'group_transport': {
                    'service_id': shuttle.id,
                    'quantity': 1,
                    'request_time': pickup_dt.isoformat(),
                    'transport_info': {
                        'trip_type': 'pickup',
                        'flight_code': 'VN888',
                        'pickup_location': 'Sân bay Quốc tế Đà Nẵng',
                        'passengers': 2,
                    },
                },
            },
            format='json',
        )
        self.assertEqual(res_create.status_code, 201)
        grp_id = res_create.data['group_booking']['id']
        subs = res_create.data['group_booking']['sub_bookings']
        lead_id = subs[0]['id']

        self.assertEqual(self.client.post(f'/api/bookings/groups/{grp_id}/check-in/').status_code, 200)

        sr_pho = ServiceRequest.objects.create(
            booking_id=lead_id,
            service=pho,
            quantity=1,
            unit_price=Decimal('180000'),
            total_price=Decimal('180000'),
            status='completed',
            is_paid=False,
        )

        # 1. Thu tiền dịch vụ qua /api/payments/confirm/ (chưa bấm check-out)
        res_pay = self.client.post(
            '/api/payments/confirm/',
            {'booking_id': lead_id, 'amount': 180000, 'payment_method': 'CASH'},
            format='json',
        )
        self.assertEqual(res_pay.status_code, 200)
        sr_pho.refresh_from_db()
        self.assertTrue(sr_pho.is_paid)

        # 2. Mở lại Check-out (/summary/) -> remaining_amount = 0đ
        res_sum = self.client.get(f'/api/bookings/{lead_id}/summary/')
        self.assertEqual(res_sum.status_code, 200)
        self.assertEqual(float(res_sum.data['remaining_amount']), 0.0)
        self.assertEqual(float(res_sum.data['paid_amount']), 180000.0)

        # 3. Gọi /api/payments/confirm/ lần 2 -> idempotent, KHÔNG tạo Payment trùng
        res_pay_dup = self.client.post(
            '/api/payments/confirm/',
            {'booking_id': lead_id, 'amount': 180000, 'payment_method': 'CASH'},
            format='json',
        )
        self.assertEqual(res_pay_dup.status_code, 200)
        self.assertEqual(Payment.objects.filter(booking_id=lead_id, payment_status='COMPLETED').count(), 1)

        # 4. Giả lập dữ liệu cũ bị kẹt is_paid=False dù đã có Payment COMPLETED 180.000đ
        ServiceRequest.objects.filter(pk=sr_pho.pk).update(is_paid=False)
        res_sum_legacy = self.client.get(f'/api/bookings/{lead_id}/summary/')
        self.assertEqual(res_sum_legacy.status_code, 200)
        self.assertEqual(float(res_sum_legacy.data['remaining_amount']), 0.0)
        pho_item = next(i for i in res_sum_legacy.data['extra_services'] if i['service_name'] == 'Phở Bò')
        self.assertTrue(pho_item['is_paid'])

        # 5. Bấm Check-out đơn lẻ -> thành công (200) và KHÔNG tạo thêm Payment trùng
        res_co_sub = self.client.post(
            f'/api/bookings/{lead_id}/check-out/',
            {'payment_method': 'cash'},
            format='json',
        )
        self.assertEqual(res_co_sub.status_code, 200)
        self.assertEqual(Payment.objects.filter(booking_id=lead_id, payment_status='COMPLETED').count(), 1)
        total_paid_sub = sum(
            float(p.amount) for p in Payment.objects.filter(booking_id=lead_id, payment_status='COMPLETED')
        )
        self.assertEqual(total_paid_sub, 180000.0)


class ChatbotRegressionFixesTests(APITestCase):
    """Kiểm thử hồi quy cho 4 lỗi đã khắc phục của Trợ lý AI Concierge."""

    def setUp(self):
        self.today = timezone.localdate()
        self.now = timezone.now()
        self.guest = User.objects.create_user(
            username='cb_fix_guest',
            email='cbfix@example.com',
            password='Password123!',
            phone_number='0905112233',
            role='guest',
        )
        self.cat_deluxe = RoomCategory.objects.create(
            name='Deluxe Ocean View',
            slug='cb-deluxe-ocean',
            base_price=Decimal('1500000'),
            capacity=2,
            size=35,
        )
        Room.objects.create(room_number='701', floor=7, category=self.cat_deluxe, status='available')
        self.promo = Promotion.objects.create(
            code='DANANG20',
            name='Ưu đãi Đà Nẵng 20%',
            discount_type='percentage',
            discount_value=Decimal('20'),
            valid_from=self.now - timedelta(days=1),
            valid_to=self.now + timedelta(days=30),
            usage_limit=50,
            used_count=1,
            min_order_value=Decimal('1000000'),
            max_discount_amount=Decimal('500000'),
            is_active=True,
        )

    @override_settings(GEMINI_API_KEY='')
    def test_promo_chip_does_not_treat_word_voucher_as_code(self):
        resp = self.client.post(
            '/api/chatbot/ask/',
            {
                'message': 'Khách sạn đang có những mã giảm giá Voucher và ưu đãi thẻ thành viên VIP nào?',
                'lang': 'vi',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, 200)
        reply = resp.json().get('reply', '')
        self.assertNotIn('không tồn tại', reply)
        self.assertIn('DANANG20', reply)

    @override_settings(GEMINI_API_KEY='')
    def test_mice_vat_chip_returns_corporate_policy(self):
        resp = self.client.post(
            '/api/chatbot/ask/',
            {
                'message': 'Cho tôi hỏi chính sách đặt phòng đoàn M.I.C.E, chiết khấu công ty và xuất hóa đơn VAT',
                'lang': 'vi',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, 200)
        reply = resp.json().get('reply', '')
        self.assertIn('M.I.C.E', reply)
        self.assertIn('VAT', reply)

    @override_settings(GEMINI_API_KEY='')
    def test_price_estimate_respects_explicit_nights_without_date(self):
        resp = self.client.post(
            '/api/chatbot/ask/',
            {
                'message': 'Ước tính giá phòng Deluxe Ocean View 2 đêm áp mã DANANG20',
                'lang': 'vi',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, 200)
        pe = resp.json().get('price_estimate')
        self.assertIsNotNone(pe)
        self.assertEqual(pe['nights'], 2)
        self.assertEqual(pe['subtotal'], 3000000)
        self.assertEqual(pe['promo_discount'], 500000)

    def test_pre_checkin_transport_confirm_message_has_no_duplicate_room_prefix(self):
        from ..services.models import ServiceCategory, ServiceItem

        car_cat = ServiceCategory.objects.create(name='Xe Đưa Đón Sân Bay & Tham Quan')
        car_svc = ServiceItem.objects.create(
            category=car_cat,
            name='Xe Limousine Đón Sân Bay',
            price=Decimal('450000'),
            is_active=True,
        )
        bk = Booking.objects.create(
            guest=self.guest,
            category=self.cat_deluxe,
            identity_card='048200009999',
            check_in_date=self.today + timedelta(days=3),
            check_out_date=self.today + timedelta(days=5),
            total_amount=Decimal('3000000'),
            status='confirmed',
        )
        self.client.force_authenticate(user=self.guest)
        resp = self.client.post(
            '/api/chatbot/confirm-action/',
            {
                'action_type': 'create_service_request',
                'lang': 'vi',
                'booking_id': bk.id,
                'booking_code': bk.booking_code,
                'service_id': car_svc.id,
                'quantity': 1,
                'note': 'Đón chuyến VN123',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, 201)
        msg = resp.json().get('message', '')
        self.assertNotIn('Phòng Đơn', msg)
        self.assertIn(f'cho đơn #{bk.booking_code}', msg)

    @override_settings(GEMINI_API_KEY='')
    def test_ai_room_matchmaker_and_comparison_card(self):
        from ..rooms.models import Amenity

        am_sea = Amenity.objects.create(name='View biển Mỹ Khê')
        am_bal = Amenity.objects.create(name='Ban công riêng')
        self.cat_deluxe.amenities.add(am_sea, am_bal)

        cat_suite = RoomCategory.objects.create(
            name='Executive Suite',
            slug='cb-exec-suite',
            base_price=Decimal('3500000'),
            capacity=4,
            size=65,
        )
        Room.objects.create(room_number='801', floor=8, category=cat_suite, status='available')

        resp = self.client.post(
            '/api/chatbot/ask/',
            {
                'message': 'Tư vấn & so sánh phòng view biển dưới 2 triệu cho 2 người',
                'lang': 'vi',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        mm = data.get('room_matchmaker')
        self.assertIsNotNone(mm)
        self.assertEqual(mm['top_pick']['name'], 'Deluxe Ocean View')
        self.assertEqual(len(mm['comparison']), 2)
        self.assertGreaterEqual(mm['top_pick']['match_score'], mm['comparison'][1]['match_score'])

    @override_settings(GEMINI_API_KEY='')
    def test_personalized_travel_itinerary_with_service_upsell(self):
        from ..services.models import ServiceCategory, ServiceItem

        spa_cat = ServiceCategory.objects.create(name='Ocean Spa & Thư giãn')
        car_cat = ServiceCategory.objects.create(name='Xe Đưa Đón Sân Bay')
        ServiceItem.objects.create(category=spa_cat, name='Massage Toàn Thân 60 phút', price=Decimal('550000'), is_active=True)
        ServiceItem.objects.create(category=car_cat, name='Xe Limousine Đón Sân Bay', price=Decimal('450000'), is_active=True)

        resp = self.client.post(
            '/api/chatbot/ask/',
            {
                'message': 'Lập lịch trình du lịch Đà Nẵng 3 ngày 2 đêm giúp tôi',
                'lang': 'vi',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, 200)
        itin = resp.json().get('travel_itinerary')
        self.assertIsNotNone(itin)
        self.assertEqual(itin['num_days'], 3)
        self.assertEqual(len(itin['days']), 3)
        all_upsells = [
            slot['upsell_service']['name']
            for day in itin['days']
            for slot in day['slots']
            if slot.get('upsell_service')
        ]
        self.assertIn('Xe Limousine Đón Sân Bay', all_upsells)
        self.assertIn('Massage Toàn Thân 60 phút', all_upsells)

    @override_settings(GEMINI_API_KEY='')
    def test_multimodal_photo_upload_attaches_to_maintenance_ticket(self):
        import base64
        from ..rooms.models import MaintenanceTicket

        room_702 = Room.objects.create(room_number='702', floor=7, category=self.cat_deluxe, status='occupied')
        Booking.objects.create(
            guest=self.guest,
            category=self.cat_deluxe,
            room=room_702,
            identity_card='048200008888',
            check_in_date=self.today,
            check_out_date=self.today + timedelta(days=2),
            total_amount=Decimal('3000000'),
            status='checked_in',
        )
        # 1x1 pixel valid PNG
        tiny_png = base64.b64encode(
            b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde'
            b'\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0\x00\x00\x00\x00IEND\xaeB`\x82'
        ).decode('ascii')

        self.client.force_authenticate(user=self.guest)
        resp = self.client.post(
            '/api/chatbot/ask/',
            {
                'message': 'Điều hòa phòng tôi bị rò nước, gửi kèm ảnh nhờ kỹ thuật kiểm tra',
                'lang': 'vi',
                'image_base64': f'data:image/png;base64,{tiny_png}',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, 200)
        mt_data = resp.json().get('maintenance_ticket')
        self.assertIsNotNone(mt_data)
        self.assertTrue(mt_data['has_photo'])
        self.assertTrue(bool(mt_data.get('image_url')))
        ticket = MaintenanceTicket.objects.get(ticket_code=mt_data['ticket_code'])
        self.assertTrue(bool(ticket.image_before))
        # Dọn file ảnh test tạm sau khi kiểm chứng
        ticket.image_before.delete(save=False)


from rest_framework.test import APISimpleTestCase


class GroupGuestListAiParseTests(APISimpleTestCase):
    """Kiểm thử API AI trích xuất danh sách khách đoàn từ Excel (.xlsx), CSV, ảnh và văn bản."""

    def _build_sample_xlsx(self):
        import io
        import zipfile

        shared_strings = [
            'DANH SÁCH ĐOÀN CÔNG TY FPT',
            'STT',
            'Phòng ban',
            'Ngày sinh',
            'Giới tính',
            'Số CCCD / Hộ chiếu',
            'Họ và tên',
            'Kỹ thuật',
            'Nam',
            '048095001234',
            'Nguyễn Văn An',
            'Kinh doanh',
            'Nữ',
            '048198005678',
            'Trần Thị Bình',
            'B9876543',
            'John Smith',
            'Tổng cộng: 3 khách',
        ]
        ss_items = ''.join(f'<si><t>{s}</t></si>' for s in shared_strings)
        shared_strings_xml = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            f'<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">{ss_items}</sst>'
        )
        styles_xml = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            '<cellXfs count="2">'
            '<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>'
            '<xf numFmtId="14" fontId="0" fillId="0" borderId="0"/>'
            '</cellXfs>'
            '</styleSheet>'
        )
        # Excel serial 34839 -> 20/05/1995; 35996 -> 20/07/1998
        sheet_xml = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
            '<row r="1"><c r="A1" t="s"><v>0</v></c></row>'
            '<row r="2">'
            '<c r="A2" t="s"><v>1</v></c>'
            '<c r="B2" t="s"><v>2</v></c>'
            '<c r="C2" t="s"><v>3</v></c>'
            '<c r="D2" t="s"><v>4</v></c>'
            '<c r="E2" t="s"><v>5</v></c>'
            '<c r="F2" t="s"><v>6</v></c>'
            '</row>'
            '<row r="3">'
            '<c r="A3"><v>1</v></c>'
            '<c r="B3" t="s"><v>7</v></c>'
            '<c r="C3" s="1"><v>34839</v></c>'
            '<c r="D3" t="s"><v>8</v></c>'
            '<c r="E3" t="s"><v>9</v></c>'
            '<c r="F3" t="s"><v>10</v></c>'
            '</row>'
            '<row r="4">'
            '<c r="A4"><v>2</v></c>'
            '<c r="B4" t="s"><v>11</v></c>'
            '<c r="C4" s="1"><v>35996</v></c>'
            '<c r="D4" t="s"><v>12</v></c>'
            '<c r="E4" t="s"><v>13</v></c>'
            '<c r="F4" t="s"><v>14</v></c>'
            '</row>'
            '<row r="5">'
            '<c r="A5"><v>3</v></c>'
            '<c r="B5" t="s"><v>7</v></c>'
            '<c r="C5" t="inlineStr"><is><t>15/08/1990</t></is></c>'
            '<c r="D5" t="s"><v>8</v></c>'
            '<c r="E5" t="s"><v>15</v></c>'
            '<c r="F5" t="s"><v>16</v></c>'
            '</row>'
            '<row r="6"><c r="F6" t="s"><v>17</v></c></row>'
            '</sheetData></worksheet>'
        )
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zf:
            zf.writestr('xl/sharedStrings.xml', shared_strings_xml)
            zf.writestr('xl/styles.xml', styles_xml)
            zf.writestr('xl/worksheets/sheet1.xml', sheet_xml)
        return buf.getvalue()

    @override_settings(GEMINI_API_KEY='')
    def test_parse_xlsx_with_swapped_columns_and_excel_serial_dates_fallback(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        xlsx_bytes = self._build_sample_xlsx()
        upload = SimpleUploadedFile(
            'danh_sach_doan.xlsx',
            xlsx_bytes,
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        )
        resp = self.client.post('/api/bookings/groups/ai-parse-guest-list/', {'file': upload}, format='multipart')
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(data['success'])
        self.assertEqual(data['engine'], 'heuristic')
        self.assertEqual(data['summary']['total_guests'], 3)
        self.assertEqual(data['summary']['male_count'], 2)
        self.assertEqual(data['summary']['female_count'], 1)

        guests = data['guests']
        self.assertEqual(guests[0]['full_name'], 'Nguyễn Văn An')
        self.assertEqual(guests[0]['id_number'], '048095001234')
        self.assertEqual(guests[0]['id_type'], 'CCCD')
        self.assertEqual(guests[0]['date_of_birth'], '1995-05-20')

        self.assertEqual(guests[1]['full_name'], 'Trần Thị Bình')
        self.assertEqual(guests[1]['gender'], 'Nữ')
        self.assertEqual(guests[1]['date_of_birth'], '1998-07-20')

        self.assertEqual(guests[2]['full_name'], 'John Smith')
        self.assertEqual(guests[2]['id_type'], 'PASSPORT')
        self.assertEqual(guests[2]['id_number'], 'B9876543')

    @override_settings(GEMINI_API_KEY='fake-gemini-key')
    @patch('apps.bookings.group_views.ai_guest_parser.requests.post')
    def test_parse_xlsx_with_mocked_gemini_and_duplicate_id_warning(self, mock_post):
        import json
        from django.core.files.uploadedfile import SimpleUploadedFile

        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            'candidates': [{
                'content': {
                    'parts': [{
                        'text': json.dumps({
                            'guests': [
                                {
                                    'full_name': 'Lê Văn Hùng',
                                    'id_type': 'CCCD',
                                    'id_number': '048091009999',
                                    'gender': 'Nam',
                                    'date_of_birth': '1991-03-14',
                                    'nationality': 'Việt Nam',
                                },
                                {
                                    'full_name': 'Phạm Thu Hà',
                                    'id_type': 'CCCD',
                                    'id_number': '048091009999',
                                    'gender': 'Nữ',
                                    'date_of_birth': '1993-11-02',
                                    'nationality': 'Việt Nam',
                                },
                            ]
                        })
                    }]
                }
            }]
        }
        mock_post.return_value = mock_resp

        csv_upload = SimpleUploadedFile(
            'doan.csv',
            'STT,Tên,CCCD\n1,Lê Văn Hùng,048091009999\n2,Phạm Thu Hà,048091009999\n'.encode('utf-8-sig'),
            content_type='text/csv',
        )
        resp = self.client.post('/api/bookings/groups/ai-parse-guest-list/', {'file': csv_upload}, format='multipart')
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data['engine'], 'gemini')
        self.assertEqual(data['summary']['total_guests'], 2)
        self.assertEqual(data['summary']['duplicate_id_numbers'], ['048091009999'])
        self.assertTrue(len(data['warnings']) >= 1)
        self.assertIn('Lê Văn Hùng\t048091009999\tNam\t14/03/1991', data['formatted_text'])

    @override_settings(GEMINI_API_KEY='')
    def test_reject_legacy_binary_xls_with_helpful_message(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        upload = SimpleUploadedFile(
            'old.xls',
            b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1dummy-ole2-content',
            content_type='application/vnd.ms-excel',
        )
        resp = self.client.post('/api/bookings/groups/ai-parse-guest-list/', {'file': upload}, format='multipart')
        self.assertEqual(resp.status_code, 400)
        self.assertIn('.xlsx', resp.json().get('message', ''))













