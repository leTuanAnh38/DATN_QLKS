from datetime import timedelta
from decimal import Decimal
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from .models import ServiceCategory, ServiceItem, ServiceRequest
from ..bookings.models import Booking
from ..rooms.models import Room, RoomCategory

User = get_user_model()


# Kiểm thử tạo và xử lý phiếu yêu cầu dịch vụ phòng
class ServiceRequestTests(APITestCase):
    def setUp(self):
        self.guest_a = User.objects.create_user(
            username='svc_guest_a',
            email='svc_a@example.com',
            password='Password123!',
            role='guest',
        )
        self.guest_b = User.objects.create_user(
            username='svc_guest_b',
            email='svc_b@example.com',
            password='Password123!',
            role='guest',
        )
        self.service_staff = User.objects.create_user(
            username='svc_staff',
            email='svc_staff@example.com',
            password='Password123!',
            role='service_staff',
        )
        room_cat = RoomCategory.objects.create(
            name='Svc Standard',
            slug='svc-standard',
            size=30.0,
            bed_type='Queen',
            capacity=2,
            base_price=Decimal('1000000'),
        )
        room = Room.objects.create(
            room_number='401',
            category=room_cat,
            status='occupied',
            floor=4,
        )
        today = timezone.localdate()
        self.booking = Booking.objects.create(
            guest=self.guest_a,
            category=room_cat,
            room=room,
            check_in_date=today,
            check_out_date=today + timedelta(days=2),
            total_amount=Decimal('2000000'),
            status='checked_in',
        )
        svc_cat = ServiceCategory.objects.create(name='Ẩm thực')
        self.service_item = ServiceItem.objects.create(
            category=svc_cat,
            name='Phở Bò',
            price=Decimal('120000'),
            is_active=True,
        )

    # Kiểm tra chỉ chủ đơn đặt phòng mới được gọi dịch vụ cho phòng mình, chặn khách khác đặt hộ (chống IDOR)
    def test_owner_can_create_service_request_and_other_guest_blocked(self):
        payload = {
            'booking': self.booking.id,
            'service': self.service_item.id,
            'quantity': 2,
        }
        self.client.force_authenticate(user=self.guest_b)
        res_b = self.client.post('/api/service-requests/', payload, format='json')
        self.assertIn(res_b.status_code, [400, 403])

        self.client.force_authenticate(user=self.guest_a)
        res_a = self.client.post('/api/service-requests/', payload, format='json')
        self.assertEqual(res_a.status_code, 201)
        self.assertEqual(ServiceRequest.objects.filter(booking=self.booking).count(), 1)

    # Kiểm tra nhân viên phục vụ cập nhật được trạng thái xử lý yêu cầu dịch vụ (pending -> in_progress)
    def test_service_staff_can_update_service_request_status(self):
        sr = ServiceRequest.objects.create(
            booking=self.booking,
            service=self.service_item,
            quantity=1,
            unit_price=Decimal('120000'),
            status='pending',
        )
        self.client.force_authenticate(user=self.service_staff)
        res = self.client.patch(
            f'/api/service-requests/{sr.id}/',
            {'status': 'in_progress'},
            format='json',
        )
        self.assertEqual(res.status_code, 200)
        sr.refresh_from_db()
        self.assertEqual(sr.status, 'in_progress')

    # Kiểm tra Lễ tân tạo đơn hộ khách không bị tự gán làm người nhận, và Phục vụ bấm Tiếp nhận (/claim/) thành công (kể cả đơn cũ pending lỡ gán Lễ tân)
    def test_receptionist_created_order_unassigned_and_service_staff_can_claim(self):
        receptionist = User.objects.create_user(
            username='svc_receptionist',
            email='svc_rec@example.com',
            password='Password123!',
            role='receptionist',
            is_staff=True,
        )
        other_service_staff = User.objects.create_user(
            username='svc_staff_2',
            email='svc_staff_2@example.com',
            password='Password123!',
            role='service_staff',
            is_staff=True,
        )

        # 1. Lễ tân tạo đơn dịch vụ hộ khách -> assigned_staff phải để trống (None)
        self.client.force_authenticate(user=receptionist)
        res_create = self.client.post('/api/services/requests/', {
            'booking': self.booking.id,
            'items': [{'service_id': self.service_item.id, 'quantity': 2, 'note': 'Ít hành'}],
        }, format='json')
        self.assertEqual(res_create.status_code, 201)
        created_id = res_create.data['requests'][0]['id']
        created_sr = ServiceRequest.objects.get(pk=created_id)
        self.assertIsNone(created_sr.assigned_staff)

        # 2. Phục vụ 1 bấm Tiếp nhận -> thành công và chuyển sang in_progress
        self.client.force_authenticate(user=self.service_staff)
        res_claim = self.client.post(f'/api/services/requests/{created_id}/claim/', {}, format='json')
        self.assertEqual(res_claim.status_code, 200)
        created_sr.refresh_from_db()
        self.assertEqual(created_sr.status, 'in_progress')
        self.assertEqual(created_sr.assigned_staff_id, self.service_staff.id)

        # 3. Phục vụ 2 bấm Tiếp nhận đè đơn đã có Phục vụ 1 nhận -> vẫn bị chặn 400
        self.client.force_authenticate(user=other_service_staff)
        res_dup = self.client.post(f'/api/services/requests/{created_id}/claim/', {}, format='json')
        self.assertEqual(res_dup.status_code, 400)

        # 4. Đơn cũ còn pending nhưng lỡ bị gán Lễ tân -> Phục vụ vẫn bấm Tiếp nhận bình thường
        legacy_sr = ServiceRequest.objects.create(
            booking=self.booking,
            service=self.service_item,
            quantity=1,
            unit_price=Decimal('120000'),
            status='pending',
            assigned_staff=receptionist,
        )
        self.client.force_authenticate(user=self.service_staff)
        res_legacy_claim = self.client.post(f'/api/services/requests/{legacy_sr.id}/claim/', {}, format='json')
        self.assertEqual(res_legacy_claim.status_code, 200)
        legacy_sr.refresh_from_db()
        self.assertEqual(legacy_sr.status, 'in_progress')
        self.assertEqual(legacy_sr.assigned_staff_id, self.service_staff.id)

    # Kiểm tra đơn dịch vụ đã hủy (cancelled) là trạng thái khóa vĩnh viễn: không thể khôi phục, tiếp nhận hay phân công lại
    def test_cancelled_service_request_cannot_be_restored_claimed_or_assigned(self):
        receptionist = User.objects.create_user(
            username='cancel_lock_receptionist',
            email='cancel_lock_rec@example.com',
            password='Password123!',
            role='receptionist',
            is_staff=True,
        )
        cancelled_sr = ServiceRequest.objects.create(
            booking=self.booking,
            service=self.service_item,
            quantity=1,
            unit_price=self.service_item.price,
            total_price=self.service_item.price,
            status='cancelled',
        )

        # 1. Admin / Lễ tân cố PATCH khôi phục về pending -> bị chặn 400
        self.client.force_authenticate(user=receptionist)
        res_restore = self.client.patch(
            f'/api/services/requests/{cancelled_sr.id}/',
            {'status': 'pending'},
            format='json',
        )
        self.assertEqual(res_restore.status_code, 400)
        cancelled_sr.refresh_from_db()
        self.assertEqual(cancelled_sr.status, 'cancelled')

        # 2. Lễ tân cố phân công nhân viên (/assign/) cho đơn đã hủy -> bị chặn 400
        res_assign = self.client.post(
            f'/api/services/requests/{cancelled_sr.id}/assign/',
            {'staff_id': self.service_staff.id},
            format='json',
        )
        self.assertEqual(res_assign.status_code, 400)
        cancelled_sr.refresh_from_db()
        self.assertEqual(cancelled_sr.status, 'cancelled')
        self.assertIsNone(cancelled_sr.assigned_staff_id)

        # 3. Nhân viên phục vụ cố tiếp nhận (/claim/) đơn đã hủy -> bị chặn 400
        self.client.force_authenticate(user=self.service_staff)
        res_claim = self.client.post(
            f'/api/services/requests/{cancelled_sr.id}/claim/',
            {},
            format='json',
        )
        self.assertEqual(res_claim.status_code, 400)
        cancelled_sr.refresh_from_db()
        self.assertEqual(cancelled_sr.status, 'cancelled')
        self.assertIsNone(cancelled_sr.assigned_staff_id)

    # Kiểm tra Lễ tân xem danh sách nhân sự hiện trường (/assignable-staff/) và giao việc (/assign/) có tôn trọng khóa Check-in
    def test_receptionist_can_list_assignable_staff_and_assign_service_respecting_lock(self):
        receptionist = User.objects.create_user(
            username='assign_rec_user',
            email='assign_rec@example.com',
            password='Password123!',
            role='receptionist',
            is_staff=True,
        )

        # 1. Nhân viên hiện trường không được gọi assignable-staff (403)
        self.client.force_authenticate(user=self.service_staff)
        res_forbid = self.client.get('/api/services/requests/assignable-staff/')
        self.assertEqual(res_forbid.status_code, 403)

        # 2. Lễ tân gọi assignable-staff -> nhận được nhân viên phục vụ kèm active_tasks_count
        self.client.force_authenticate(user=receptionist)
        res_staff = self.client.get('/api/services/requests/assignable-staff/')
        self.assertEqual(res_staff.status_code, 200)
        staff_ids = [s['id'] for s in res_staff.data['staff']]
        self.assertIn(self.service_staff.id, staff_ids)
        self.assertNotIn(receptionist.id, staff_ids)

        # 3. Đơn đang checked_in -> Lễ tân giao việc thành công, chuyển in_progress & trả assigned_staff_name
        active_sr = ServiceRequest.objects.create(
            booking=self.booking,
            service=self.service_item,
            quantity=1,
            unit_price=self.service_item.price,
            total_price=self.service_item.price,
            status='pending',
        )
        res_assign = self.client.post(
            f'/api/services/requests/{active_sr.id}/assign/',
            {'staff_id': self.service_staff.id},
            format='json',
        )
        self.assertEqual(res_assign.status_code, 200)
        self.assertEqual(res_assign.data['data']['status'], 'in_progress')
        self.assertEqual(res_assign.data['data']['assigned_staff'], self.service_staff.id)
        self.assertTrue(bool(res_assign.data['data']['assigned_staff_name']))

        # 4. Đơn F&B thuộc booking chưa Check-in -> bị chặn giao việc 400 (CHECKIN_REQUIRED)
        today = timezone.localdate()
        uncheckin_bk = Booking.objects.create(
            guest=self.guest_a,
            room=self.booking.room,
            category=self.booking.category,
            check_in_date=today + timedelta(days=2),
            check_out_date=today + timedelta(days=4),
            total_amount=Decimal('2000000'),
            status='confirmed',
        )
        locked_sr = ServiceRequest.objects.create(
            booking=uncheckin_bk,
            service=self.service_item,
            quantity=1,
            unit_price=self.service_item.price,
            total_price=self.service_item.price,
            status='pending',
        )
        res_locked = self.client.post(
            f'/api/services/requests/{locked_sr.id}/assign/',
            {'staff_id': self.service_staff.id},
            format='json',
        )
        self.assertEqual(res_locked.status_code, 400)
        self.assertEqual(res_locked.data.get('code'), 'CHECKIN_REQUIRED')

        # 5. Nhân viên hiện trường khác KHÔNG được tự đổi người phụ trách qua PATCH (403) và KHÔNG được dùng force=true cướp đơn qua /claim/ (400)
        other_staff = User.objects.create_user(
            username='other_field_staff',
            email='other_field@example.com',
            password='Password123!',
            role='service_staff',
            is_staff=True,
        )
        self.client.force_authenticate(user=other_staff)
        res_patch_reassign = self.client.patch(
            f'/api/services/requests/{active_sr.id}/',
            {'assigned_staff': other_staff.id},
            format='json',
        )
        self.assertEqual(res_patch_reassign.status_code, 403)
        active_sr.refresh_from_db()
        self.assertEqual(active_sr.assigned_staff_id, self.service_staff.id)

        res_force_claim = self.client.post(
            f'/api/services/requests/{active_sr.id}/claim/',
            {'force': True},
            format='json',
        )
        self.assertEqual(res_force_claim.status_code, 400)
        active_sr.refresh_from_db()
        self.assertEqual(active_sr.assigned_staff_id, self.service_staff.id)

        # 6. Nhân viên đang phụ trách (service_staff) bấm chuyển trạng thái trên App (gửi kèm chính assigned_staff của mình không đổi) -> 200 OK
        self.client.force_authenticate(user=self.service_staff)
        res_self_progress = self.client.patch(
            f'/api/services/requests/{active_sr.id}/',
            {'status': 'delivering', 'assigned_staff': self.service_staff.id},
            format='json',
        )
        self.assertEqual(res_self_progress.status_code, 200)
        active_sr.refresh_from_db()
        self.assertEqual(active_sr.status, 'delivering')
        self.assertEqual(active_sr.assigned_staff_id, self.service_staff.id)

    # Kiểm tra chặn thời gian hẹn phục vụ / đón xe nằm trong quá khứ hoặc vượt quá ngày Check-out
    def test_scheduled_request_time_rejects_past_and_after_checkout_and_allows_valid(self):
        self.client.force_authenticate(user=self.guest_a)

        # 1. Hẹn giao trong quá khứ (15 phút trước) -> bị chặn 400
        past_dt = timezone.now() - timedelta(minutes=15)
        res_past = self.client.post('/api/service-requests/', {
            'booking_id': self.booking.id,
            'service_id': self.service_item.id,
            'quantity': 1,
            'is_scheduled': True,
            'request_time': past_dt.isoformat(),
        }, format='json')
        self.assertEqual(res_past.status_code, 400)

        # 2. Hẹn giao sau ngày check-out (check_out_date + 2 ngày) -> bị chặn 400
        after_checkout_dt = timezone.now() + timedelta(days=5)
        res_after_co = self.client.post('/api/service-requests/', {
            'booking_id': self.booking.id,
            'service_id': self.service_item.id,
            'quantity': 1,
            'is_scheduled': True,
            'request_time': after_checkout_dt.isoformat(),
        }, format='json')
        self.assertEqual(res_after_co.status_code, 400)

        # 3. Hẹn giao qua Chatbot trong quá khứ -> bị chặn 400
        res_bot_past = self.client.post('/api/chatbot/confirm-action/', {
            'action_type': 'create_service_request',
            'booking_id': self.booking.id,
            'service_id': self.service_item.id,
            'quantity': 1,
            'request_time': past_dt.isoformat(),
        }, format='json')
        self.assertEqual(res_bot_past.status_code, 400)

        # 4. Hẹn giao hợp lệ trong tương lai và nằm trong kỳ lưu trú -> 201 Created
        valid_future_dt = timezone.now() + timedelta(minutes=30)
        res_valid = self.client.post('/api/service-requests/', {
            'booking_id': self.booking.id,
            'service_id': self.service_item.id,
            'quantity': 1,
            'is_scheduled': True,
            'request_time': valid_future_dt.isoformat(),
        }, format='json')
        self.assertEqual(res_valid.status_code, 201)
        created_id = res_valid.data['data']['id']

        # 5. Nhân viên cố PATCH đổi request_time về quá khứ -> bị chặn 400
        self.client.force_authenticate(user=self.service_staff)
        res_patch_past = self.client.patch(
            f'/api/services/requests/{created_id}/',
            {'request_time': past_dt.isoformat()},
            format='json',
        )
        self.assertEqual(res_patch_past.status_code, 400)

        # 6. Đơn cũ đã quá giờ hẹn vẫn cho phép nhân viên cập nhật trạng thái (không bị chặn nhầm nếu không đổi giờ)
        overdue_sr = ServiceRequest.objects.create(
            booking=self.booking,
            service=self.service_item,
            quantity=1,
            unit_price=self.service_item.price,
            total_price=self.service_item.price,
            status='in_progress',
            assigned_staff=self.service_staff,
            is_scheduled=True,
            request_time=past_dt,
        )
        res_complete_overdue = self.client.patch(
            f'/api/services/requests/{overdue_sr.id}/',
            {'status': 'completed', 'request_time': past_dt.isoformat()},
            format='json',
        )
        self.assertEqual(res_complete_overdue.status_code, 200)
        overdue_sr.refresh_from_db()
        self.assertEqual(overdue_sr.status, 'completed')

    # Kiểm tra đặt xe đưa đón sân bay cho đơn đã thanh toán CHƯA check-in (chưa gán phòng), đồng thời vẫn chặn F&B
    def test_pre_checkin_transport_booking_allowed_and_driver_dispatch_notifies_guest(self):
        from ..notifications.models import Notification

        today = timezone.localdate()
        paid_upcoming = Booking.objects.create(
            guest=self.guest_a,
            category=self.booking.category,
            room=None,
            check_in_date=today + timedelta(days=3),
            check_out_date=today + timedelta(days=5),
            total_amount=Decimal('2000000'),
            status='paid',
        )
        cat_transport = ServiceCategory.objects.create(name='Vận chuyển & Đưa đón')
        shuttle_item = ServiceItem.objects.create(
            category=cat_transport,
            name='Xe đưa đón sân bay 7 chỗ',
            price=Decimal('450000'),
            is_active=True,
        )

        self.client.force_authenticate(user=self.guest_a)

        # 1. API my-active-bookings trả đơn paid chưa check-in trong transport_bookings (không lẫn vào bookings phòng đang ở)
        res_active = self.client.get('/api/services/my-active-bookings/')
        self.assertEqual(res_active.status_code, 200)
        transport_ids = [b['id'] for b in res_active.data['transport_bookings']]
        self.assertIn(paid_upcoming.id, transport_ids)

        # 2. Gọi đồ ăn (F&B) cho đơn chưa check-in -> vẫn bị chặn 400
        res_fnb = self.client.post('/api/service-requests/', {
            'booking_id': paid_upcoming.id,
            'service_id': self.service_item.id,
            'quantity': 1,
        }, format='json')
        self.assertEqual(res_fnb.status_code, 400)

        # 3. Đặt xe đón sân bay cho đơn paid chưa check-in kèm mã chuyến bay + điểm đón -> thành công 201
        res_shuttle = self.client.post('/api/service-requests/', {
            'booking_id': paid_upcoming.id,
            'service_id': shuttle_item.id,
            'quantity': 1,
            'is_scheduled': True,
            'request_time': (timezone.now() + timedelta(days=3)).isoformat(),
            'note': 'Cần bảng đón tên khách',
            'transport_info': {
                'trip_type': 'pickup',
                'flight_code': 'vn123',
                'pickup_location': 'Cổng đến Quốc nội - Sân bay Đà Nẵng',
                'passengers': 3,
                'luggage': '2 vali lớn',
            },
        }, format='json')
        self.assertEqual(res_shuttle.status_code, 201)
        req_data = res_shuttle.data['data']
        self.assertEqual(req_data['note'], 'Cần bảng đón tên khách')
        self.assertEqual(req_data['transport_info']['flight_code'], 'VN123')
        self.assertEqual(req_data['transport_info']['trip_type'], 'pickup')
        self.assertEqual(req_data['transport_info']['passengers'], 3)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.service_staff,
                title__icontains='Yêu cầu đặt xe mới',
                message__icontains='VN123',
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.guest_a,
                title__icontains='đặt xe đưa đón',
            ).exists()
        )

        # 4. Tài xế bấm Tiếp nhận cuốc (/claim/) từ App Mobile -> tự động đồng bộ tên & SĐT tài xế vào transport_info
        self.service_staff.first_name = 'Trần'
        self.service_staff.last_name = 'Văn Lái'
        self.service_staff.phone_number = '0911222333'
        self.service_staff.save(update_fields=['first_name', 'last_name', 'phone_number'])

        self.client.force_authenticate(user=self.service_staff)
        res_claim = self.client.post(f"/api/services/requests/{req_data['id']}/claim/", {}, format='json')
        self.assertEqual(res_claim.status_code, 200)
        claimed = res_claim.data['data']
        self.assertEqual(claimed['status'], 'in_progress')
        self.assertEqual(claimed['transport_info']['flight_code'], 'VN123')
        self.assertEqual(claimed['transport_info']['driver_name'], 'Trần Văn Lái')
        self.assertEqual(claimed['transport_info']['driver_phone'], '0911222333')
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.guest_a,
                message__icontains='0911222333',
            ).exists()
        )

        # 5. Điều vận/Tài xế nhập biển số xe và chuyển sang delivering -> bảo toàn chuyến bay & báo khách có biển số xe
        res_dispatch = self.client.patch(
            f"/api/service-requests/{req_data['id']}/",
            {
                'status': 'delivering',
                'transport_info': {
                    'driver_name': 'Nguyễn Văn Tài',
                    'driver_phone': '0905123456',
                    'vehicle_plate': '43a-567.89',
                    'vehicle_type': 'Kia Carnival 7 chỗ',
                },
            },
            format='json',
        )
        self.assertEqual(res_dispatch.status_code, 200)
        dispatched = res_dispatch.data['data']
        self.assertEqual(dispatched['transport_info']['flight_code'], 'VN123')
        self.assertEqual(dispatched['transport_info']['vehicle_plate'], '43A-567.89')
        self.assertEqual(dispatched['transport_info']['driver_name'], 'Nguyễn Văn Tài')
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.guest_a,
                message__icontains='43A-567.89',
            ).exists()
        )

        # 6. Nếu khách hủy đơn phòng khi chuyến xe đang ở trạng thái 'delivering' -> tự hủy chuyến xe, bảo toàn mã chuyến bay & báo KHẨN cho tài xế
        self.client.force_authenticate(user=self.guest_a)
        res_cancel_bk = self.client.patch(
            f'/api/bookings/{paid_upcoming.id}/',
            {'status': 'cancelled', 'reason': 'Khách thay đổi lịch trình bay'},
            format='json',
        )
        self.assertEqual(res_cancel_bk.status_code, 200)
        sr_cancelled = ServiceRequest.objects.get(pk=req_data['id'])
        self.assertEqual(sr_cancelled.status, 'cancelled')
        from .transport_utils import parse_transport_info
        self.assertEqual(parse_transport_info(sr_cancelled.note)['flight_code'], 'VN123')
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.service_staff,
                title__icontains='[KHẨN] Hủy chuyến xe',
                priority='high',
            ).exists()
        )

    # Kiểm tra AI Chatbot cho phép đặt xe đưa đón cho đơn confirmed/paid chưa check-in (không cần room), nhưng vẫn chặn F&B
    def test_chatbot_confirm_action_allows_pre_checkin_transport_and_blocks_fnb(self):
        today = timezone.localdate()
        upcoming_bk = Booking.objects.create(
            guest=self.guest_a,
            category=self.booking.category,
            room=None,
            check_in_date=today + timedelta(days=2),
            check_out_date=today + timedelta(days=4),
            total_amount=Decimal('2000000'),
            status='confirmed',
        )
        cat_transport = ServiceCategory.objects.create(name='Đưa đón sân bay')
        shuttle_item = ServiceItem.objects.create(
            category=cat_transport,
            name='Xe 4 chỗ đón sân bay',
            price=Decimal('350000'),
            is_active=True,
        )

        self.client.force_authenticate(user=self.guest_a)

        # F&B qua Chatbot cho đơn chưa check-in -> bị chặn 400
        res_fnb = self.client.post('/api/chatbot/confirm-action/', {
            'action_type': 'create_service_request',
            'booking_id': upcoming_bk.id,
            'service_id': self.service_item.id,
            'quantity': 1,
        }, format='json')
        self.assertEqual(res_fnb.status_code, 400)

        # Xe đưa đón qua Chatbot cho đơn confirmed chưa gán phòng -> thành công 201 và lưu transport_info
        res_car = self.client.post('/api/chatbot/confirm-action/', {
            'action_type': 'create_service_request',
            'booking_id': upcoming_bk.id,
            'service_id': shuttle_item.id,
            'quantity': 1,
            'note': 'Đón chuyến VJ512',
            'transport_info': {'trip_type': 'pickup', 'flight_code': 'vj512'},
        }, format='json')
        self.assertEqual(res_car.status_code, 201)
        sr = ServiceRequest.objects.get(pk=res_car.data['request_id'])
        from .transport_utils import parse_transport_info
        t_info = parse_transport_info(sr.note)
        self.assertEqual(t_info['flight_code'], 'VJ512')
        self.assertEqual(t_info['trip_type'], 'pickup')

    # Kiểm tra đánh dấu No-Show (POST /api/bookings/{id}/no-show/) hủy chuyến xe đang chạy, báo khẩn tài xế và đóng Payment/Invoice pending
    def test_mark_no_show_cancels_active_transport_alerts_driver_and_closes_pending_invoice(self):
        from ..notifications.models import Notification
        from ..payments.models import Invoice, Payment

        today = timezone.localdate()
        today_bk = Booking.objects.create(
            guest=self.guest_a,
            category=self.booking.category,
            room=None,
            check_in_date=today,
            check_out_date=today + timedelta(days=2),
            total_amount=Decimal('2000000'),
            status='confirmed',
        )
        pending_inv = Invoice.objects.create(
            booking=today_bk,
            total_amount=Decimal('2000000'),
            status='pending',
        )
        pending_pay = Payment.objects.create(
            booking=today_bk,
            amount=Decimal('2000000'),
            payment_method='BANK_TRANSFER',
            payment_status='PENDING',
            transaction_id='NS-PEND-001',
        )
        cat_transport = ServiceCategory.objects.create(name='Vận chuyển sân bay')
        shuttle_item = ServiceItem.objects.create(
            category=cat_transport,
            name='Xe đón sân bay No-Show test',
            price=Decimal('400000'),
            is_active=True,
        )
        sr = ServiceRequest.objects.create(
            booking=today_bk,
            service=shuttle_item,
            quantity=1,
            unit_price=shuttle_item.price,
            total_price=shuttle_item.price,
            status='delivering',
            assigned_staff=self.service_staff,
        )

        receptionist = User.objects.create_user(
            username='ns_receptionist',
            email='ns_rec@example.com',
            password='Password123!',
            role='receptionist',
            is_staff=True,
        )
        self.client.force_authenticate(user=receptionist)
        res = self.client.post(f'/api/bookings/{today_bk.id}/no-show/', {'reason': 'Quá giờ check-in'}, format='json')
        self.assertEqual(res.status_code, 200)

        sr.refresh_from_db()
        pending_inv.refresh_from_db()
        pending_pay.refresh_from_db()
        self.assertEqual(sr.status, 'cancelled')
        self.assertEqual(pending_inv.status, 'cancelled')
        self.assertEqual(pending_pay.payment_status, 'FAILED')
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.service_staff,
                title__icontains='[KHẨN] Hủy chuyến xe',
                priority='high',
            ).exists()
        )


# Kiểm thử quản lý danh mục dịch vụ và cơ chế bảo vệ xóa an toàn (Safe Delete)
class ServiceCategoryManagementTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username='svc_admin',
            email='svc_admin@example.com',
            password='Password123!',
            role='admin',
            is_superuser=True,
        )
        self.cat_food = ServiceCategory.objects.create(name='Ẩm thực', icon='dining', description='Đồ ăn')
        self.cat_drink = ServiceCategory.objects.create(name='Đồ uống', icon='bar', description='Nước uống')
        self.cat_empty = ServiceCategory.objects.create(name='Nhóm trống', icon='tag')
        self.item = ServiceItem.objects.create(
            category=self.cat_food,
            name='Bò Wagyu',
            price=Decimal('700000'),
            is_active=True,
        )

    # Kiểm tra Admin cập nhật tên, mô tả nhóm dịch vụ và trả về đúng số lượng dịch vụ trực thuộc
    def test_admin_can_update_service_category(self):
        self.client.force_authenticate(user=self.admin)
        res = self.client.patch(
            f'/api/services/categories/{self.cat_food.id}/',
            {'name': 'Ẩm thực tại phòng', 'description': 'Phục vụ 24/7'},
            format='json',
        )
        self.assertEqual(res.status_code, 200)
        self.cat_food.refresh_from_db()
        self.assertEqual(self.cat_food.name, 'Ẩm thực tại phòng')
        self.assertEqual(res.data['category']['total_services_count'], 1)

    # Kiểm tra xóa nhóm dịch vụ còn món bên trong bắt buộc chuyển sang nhóm đích trước khi xóa
    def test_delete_non_empty_category_requires_reassign_then_moves_items(self):
        self.client.force_authenticate(user=self.admin)

        # Chặn xóa nếu chưa chọn nhóm đích để chuyển dịch vụ
        blocked = self.client.delete(f'/api/services/categories/{self.cat_food.id}/')
        self.assertEqual(blocked.status_code, 400)
        self.assertTrue(blocked.data.get('requires_reassign'))
        self.assertTrue(ServiceCategory.objects.filter(pk=self.cat_food.id).exists())
        self.assertTrue(ServiceItem.objects.filter(pk=self.item.id).exists())

        # Cho phép chuyển dịch vụ sang nhóm đích rồi mới xóa
        ok = self.client.delete(
            f'/api/services/categories/{self.cat_food.id}/?reassign_to={self.cat_drink.id}'
        )
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.data.get('moved_count'), 1)
        self.assertFalse(ServiceCategory.objects.filter(pk=self.cat_food.id).exists())
        self.item.refresh_from_db()
        self.assertEqual(self.item.category_id, self.cat_drink.id)

    # Kiểm tra xóa trực tiếp nhóm dịch vụ trống thành công
    def test_delete_empty_category_succeeds_directly(self):
        self.client.force_authenticate(user=self.admin)
        res = self.client.delete(f'/api/services/categories/{self.cat_empty.id}/')
        self.assertEqual(res.status_code, 200)
        self.assertFalse(ServiceCategory.objects.filter(pk=self.cat_empty.id).exists())

    # Kiểm tra cơ chế chống xóa vĩnh viễn khi dịch vụ/khách/nhân viên/phòng đang có dữ liệu lịch sử ràng buộc
    def test_safe_delete_guards_for_service_guest_employee_and_room(self):
        from django.urls import reverse
        from ..payments.models import CashierShift

        self.client.force_authenticate(user=self.admin)

        guest = User.objects.create_user(
            username='safe_del_guest',
            email='safe_del_guest@example.com',
            password='Password123!',
            role='guest',
        )
        cashier = User.objects.create_user(
            username='safe_del_cashier',
            email='safe_del_cashier@example.com',
            password='Password123!',
            role='receptionist',
        )
        room_cat = RoomCategory.objects.create(
            name='Safe Guard Suite',
            slug='safe-guard-suite',
            size=40.0,
            bed_type='King',
            capacity=2,
            base_price=Decimal('2000000'),
        )
        room = Room.objects.create(
            room_number='909',
            category=room_cat,
            status='occupied',
            floor=9,
        )
        today = timezone.localdate()
        booking = Booking.objects.create(
            guest=guest,
            category=room_cat,
            room=room,
            check_in_date=today,
            check_out_date=today + timedelta(days=1),
            total_amount=Decimal('2000000'),
            status='checked_in',
        )
        ServiceRequest.objects.create(
            booking=booking,
            service=self.item,
            quantity=1,
            unit_price=self.item.price,
            status='completed',
        )
        CashierShift.objects.create(
            user=cashier,
            opening_cash=Decimal('1000000'),
        )

        # 1. Dịch vụ đã có đơn completed -> chặn xóa vĩnh viễn
        res_svc = self.client.delete(f'/api/services/items/{self.item.id}/')
        self.assertEqual(res_svc.status_code, 400)
        self.assertTrue(ServiceItem.objects.filter(pk=self.item.id).exists())

        # 2. Khách hàng đã có booking -> chặn xóa
        res_guest = self.client.delete(reverse('admin-guest-detail', args=[guest.id]))
        self.assertEqual(res_guest.status_code, 400)
        self.assertTrue(User.objects.filter(pk=guest.id).exists())

        # 3. Nhân viên đã có ca thu ngân -> chặn xóa
        res_emp = self.client.delete(reverse('admin-employee-detail', args=[cashier.id]))
        self.assertEqual(res_emp.status_code, 400)
        self.assertTrue(User.objects.filter(pk=cashier.id).exists())

        # 4. Phòng đang có khách lưu trú -> chặn xóa
        res_room = self.client.delete(reverse('admin-room-detail', args=[room.id]))
        self.assertEqual(res_room.status_code, 400)
        self.assertTrue(Room.objects.filter(pk=room.id).exists())


class TransportDispatchValidationTests(APITestCase):
    """Kiểm tra ràng buộc bắt buộc Biển số xe & Loại xe trước khi bắt đầu di chuyển đón khách."""

    def setUp(self):
        self.today = timezone.localdate()
        self.driver = User.objects.create_user(
            username='driver_guard',
            email='driver_guard@example.com',
            password='Password123!',
            role='service_staff',
        )
        self.guest = User.objects.create_user(
            username='guest_guard',
            email='guest_guard@example.com',
            password='Password123!',
            role='guest',
        )
        cat_room = RoomCategory.objects.create(
            name='Deluxe Guard',
            slug='deluxe-guard',
            size=35.0,
            bed_type='King',
            capacity=2,
            base_price=Decimal('1500000'),
        )
        self.booking = Booking.objects.create(
            guest=self.guest,
            category=cat_room,
            room=None,
            check_in_date=self.today + timedelta(days=1),
            check_out_date=self.today + timedelta(days=3),
            total_amount=Decimal('3000000'),
            status='paid',
        )
        self.cat_transport = ServiceCategory.objects.create(name='Xe Đưa Đón Sân Bay')
        self.car_service = ServiceItem.objects.create(
            category=self.cat_transport,
            name='Xe Limousine Đón Sân Bay',
            price=Decimal('450000'),
            is_active=True,
        )
        self.sr = ServiceRequest.objects.create(
            booking=self.booking,
            service=self.car_service,
            quantity=1,
            unit_price=self.car_service.price,
            total_price=self.car_service.price,
            status='in_progress',
            assigned_staff=self.driver,
        )

    def test_block_delivering_without_plate_or_vehicle_type_and_allow_when_provided(self):
        self.client.force_authenticate(user=self.driver)

        # 1. Thiếu cả biển số và loại xe -> bị chặn 400
        res1 = self.client.patch(
            f'/api/services/requests/{self.sr.id}/',
            {'status': 'delivering'},
            format='json',
        )
        self.assertEqual(res1.status_code, 400)
        self.assertEqual(res1.data.get('code'), 'TRANSPORT_VEHICLE_INFO_REQUIRED')

        # 2. Chỉ nhập biển số, thiếu loại xe -> vẫn bị chặn 400
        res2 = self.client.patch(
            f'/api/services/requests/{self.sr.id}/',
            {'status': 'delivering', 'transport_info': {'vehicle_plate': '43A-888.99'}},
            format='json',
        )
        self.assertEqual(res2.status_code, 400)
        self.assertEqual(res2.data.get('code'), 'TRANSPORT_VEHICLE_INFO_REQUIRED')

        # 3. Nhập đầy đủ cả biển số + loại xe -> cho phép xuất phát đón khách (200)
        res3 = self.client.patch(
            f'/api/services/requests/{self.sr.id}/',
            {
                'status': 'delivering',
                'transport_info': {
                    'vehicle_plate': '43A-888.99',
                    'vehicle_type': 'Limousine 9 chỗ',
                    'driver_name': 'Nguyễn Văn Hùng',
                },
            },
            format='json',
        )
        self.assertEqual(res3.status_code, 200)
        self.sr.refresh_from_db()
        self.assertEqual(self.sr.status, 'delivering')


class StaffAiEndpointsTests(APITestCase):
    """Kiểm thử API AI Camera Hiện Trường (Vision) & Trợ Lý Dịch Đa Ngôn Ngữ cho nhân viên."""

    def setUp(self):
        self.staff = User.objects.create_user(
            username='ai_tech_staff', password='password123', role='technician', is_staff=True
        )
        self.guest = User.objects.create_user(
            username='ai_guest_user', password='password123', role='customer'
        )
        # 1x1 JPEG base64 hợp lệ
        self.sample_b64 = (
            '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a'
            'HBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q=='
        )

    def test_guest_is_forbidden_from_staff_ai_endpoints(self):
        self.client.force_authenticate(user=self.guest)
        res1 = self.client.post(
            '/api/services/ai-analyze-photo/',
            {'mode': 'maintenance', 'image_base64': self.sample_b64},
            format='json',
        )
        res2 = self.client.post(
            '/api/services/ai-translate/',
            {'text': 'Xin phép vào dọn phòng', 'target_lang': 'en'},
            format='json',
        )
        self.assertEqual(res1.status_code, 403)
        self.assertEqual(res2.status_code, 403)

    def test_photo_analyze_maintenance_and_lost_found_with_mocked_gemini(self):
        from unittest.mock import patch

        self.client.force_authenticate(user=self.staff)

        with patch('apps.services.views.staff_ai_views._get_gemini_api_key', return_value='test-key'), \
             patch('apps.services.views.staff_ai_views._call_gemini_json', return_value=(
                 {
                     'issue_type': 'ac',
                     'equipment_name': 'Điều hòa Daikin',
                     'priority': 'urgent',
                     'description': 'Dàn lạnh rò nước nhỏ giọt xuống tường.',
                     'parts_replaced': 'Thông ống thoát nước ngưng, khăn lau, đồng hồ đo gas',
                 },
                 'gemini-2.5-flash',
             )):
            res_m = self.client.post(
                '/api/services/ai-analyze-photo/',
                {'mode': 'maintenance', 'image_base64': self.sample_b64, 'image_mime': 'image/jpeg'},
                format='json',
            )
            self.assertEqual(res_m.status_code, 200)
            self.assertTrue(res_m.data['success'])
            self.assertEqual(res_m.data['data']['issue_type'], 'ac')
            self.assertEqual(res_m.data['data']['priority'], 'urgent')
            self.assertIn('ống thoát nước', res_m.data['data']['parts_replaced'])

        with patch('apps.services.views.staff_ai_views._get_gemini_api_key', return_value='test-key'), \
             patch('apps.services.views.staff_ai_views._call_gemini_json', return_value=(
                 {
                     'category': 'electronics',
                     'item_name': 'Tai nghe AirPods Pro',
                     'description': 'Hộp sạc màu trắng có bọc ốp silicon đen.',
                 },
                 'gemini-2.5-flash',
             )):
            res_lf = self.client.post(
                '/api/services/ai-analyze-photo/',
                {'mode': 'lost_found', 'image_base64': self.sample_b64},
                format='json',
            )
            self.assertEqual(res_lf.status_code, 200)
            self.assertTrue(res_lf.data['success'])
            self.assertEqual(res_lf.data['data']['category'], 'electronics')
            self.assertIn('AirPods', res_lf.data['data']['item_name'])

    def test_translate_validation_and_mocked_korean_response(self):
        from unittest.mock import patch

        self.client.force_authenticate(user=self.staff)

        res_empty = self.client.post(
            '/api/services/ai-translate/',
            {'text': '   ', 'target_lang': 'ko'},
            format='json',
        )
        self.assertEqual(res_empty.status_code, 400)

        with patch('apps.services.views.staff_ai_views._get_gemini_api_key', return_value='test-key'), \
             patch('apps.services.views.staff_ai_views._call_gemini_json', return_value=(
                 {
                     'translated_text': '안녕하세요, 객실 청소를 위해 잠시 들어가도 될까요?',
                     'pronunciation_hint': 'Annyeonghaseyo, gaeksil cheongsoreul wihae jamsi deureogado doelkkayo?',
                     'back_translation_vi': 'Xin chào, em xin phép vào dọn phòng một chút được không ạ?',
                 },
                 'gemini-2.5-flash',
             )):
            res_ko = self.client.post(
                '/api/services/ai-translate/',
                {'text': 'Xin phép vào dọn phòng', 'target_lang': 'ko', 'context': 'housekeeping'},
                format='json',
            )
            self.assertEqual(res_ko.status_code, 200)
            self.assertTrue(res_ko.data['success'])
            self.assertIn('객실 청소', res_ko.data['data']['translated_text'])
            self.assertTrue(bool(res_ko.data['data']['pronunciation_hint']))

    def test_voice_translate_permissions_validation_and_mocked_gemini(self):
        from unittest.mock import patch
        from django.core.files.uploadedfile import SimpleUploadedFile

        # Khách không được gọi
        self.client.force_authenticate(user=self.guest)
        fake_audio = SimpleUploadedFile('voice.m4a', b'0' * 2048, content_type='audio/mp4')
        res_forb = self.client.post(
            '/api/services/ai-voice-translate/',
            {'audio': fake_audio, 'target_lang': 'en'},
            format='multipart',
        )
        self.assertEqual(res_forb.status_code, 403)

        # Thiếu file ghi âm -> 400
        self.client.force_authenticate(user=self.staff)
        res_empty = self.client.post('/api/services/ai-voice-translate/', {'target_lang': 'en'}, format='multipart')
        self.assertEqual(res_empty.status_code, 400)

        # Hợp lệ với mocked Gemini Audio -> 200
        fake_audio2 = SimpleUploadedFile('voice.m4a', b'1' * 4096, content_type='audio/m4a')
        with patch('apps.services.views.staff_ai_views._get_gemini_api_key', return_value='test-key'), \
             patch('apps.services.views.staff_ai_views._call_gemini_json', return_value=(
                 {
                     'spoken_text': 'Anh đợi em 5 phút nữa xe tới cổng đón nhé',
                     'translated_text': 'Please wait about 5 minutes — our car is arriving at the pickup gate shortly.',
                     'pronunciation_hint': '',
                     'back_translation_vi': 'Quý khách vui lòng đợi khoảng 5 phút, xe đang tới cổng đón ngay ạ.',
                 },
                 'gemini-2.5-flash',
             )):
            res_ok = self.client.post(
                '/api/services/ai-voice-translate/',
                {'audio': fake_audio2, 'target_lang': 'en', 'context': 'transport'},
                format='multipart',
            )
            self.assertEqual(res_ok.status_code, 200)
            self.assertTrue(res_ok.data['success'])
            self.assertIn('5 phút', res_ok.data['data']['spoken_text'])
            self.assertIn('5 minutes', res_ok.data['data']['translated_text'])


