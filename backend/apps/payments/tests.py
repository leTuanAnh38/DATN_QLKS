import os
from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from ..bookings.models import Booking, BookingExtraService
from ..bookings.serializers import BookingSerializer
from ..rooms.models import RoomCategory, Room
from .models import Invoice, CashOutVoucher, Payment, CashierShift

User = get_user_model()


# Kiểm thử bảo mật Webhook thanh toán tự động SePay (VietQR)
class SepayWebhookSecurityTests(APITestCase):
    def setUp(self):
        self.guest = User.objects.create_user(
            username='webhook_guest',
            email='wh@example.com',
            password='Password123!',
            role='guest',
        )
        self.cat = RoomCategory.objects.create(
            name='Webhook Cat',
            slug='webhook-cat',
            size=30.0,
            bed_type='Queen',
            capacity=2,
            base_price=Decimal('1000000'),
        )
        today = timezone.localdate()
        self.booking = Booking.objects.create(
            guest=self.guest,
            category=self.cat,
            check_in_date=today + timedelta(days=1),
            check_out_date=today + timedelta(days=2),
            total_amount=Decimal('1000000'),
            status='pending',
        )

    # Kiểm tra Webhook SePay từ chối xử lý (503) khi máy chủ chưa cấu hình SEPAY_WEBHOOK_SECRET
    def test_webhook_rejects_when_secret_not_configured(self):
        with patch.dict(os.environ, {'SEPAY_WEBHOOK_SECRET': ''}):
            res = self.client.post('/api/payments/webhook/sepay/', {
                'transferType': 'in',
                'content': self.booking.booking_code,
                'transferAmount': 1000000,
                'id': 999001,
            }, format='json')
        self.assertEqual(res.status_code, 503)

    # Kiểm tra Webhook SePay từ chối request gửi sai mã API Key (trả 401)
    def test_webhook_rejects_wrong_api_key(self):
        with patch.dict(os.environ, {'SEPAY_WEBHOOK_SECRET': 'super-secret-123'}):
            res = self.client.post(
                '/api/payments/webhook/sepay/',
                {
                    'transferType': 'in',
                    'content': self.booking.booking_code,
                    'transferAmount': 1000000,
                    'id': 999002,
                },
                format='json',
                HTTP_AUTHORIZATION='Apikey wrong-key',
            )
        self.assertEqual(res.status_code, 401)

    # Kiểm tra Webhook SePay không tự khớp nhầm nội dung chuyển khoản chỉ chứa số ID đơn ngẫu nhiên
    def test_webhook_does_not_match_arbitrary_numeric_id(self):
        with patch.dict(os.environ, {'SEPAY_WEBHOOK_SECRET': 'super-secret-123'}):
            res = self.client.post(
                '/api/payments/webhook/sepay/',
                {
                    'transferType': 'in',
                    'content': f'Chuyen tien ca phe {self.booking.id}',
                    'transferAmount': 1000000,
                    'id': 999003,
                },
                format='json',
                HTTP_AUTHORIZATION='Apikey super-secret-123',
            )
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.data.get('success'))
        self.booking.refresh_from_db()
        self.assertEqual(self.booking.status, 'pending')


# Kiểm thử tính nhất quán số liệu doanh thu thuần giữa Dashboard và Báo cáo
class RevenueConsistencyTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username='rev_admin',
            email='revadmin@example.com',
            password='Password123!',
            role='admin',
            is_superuser=True,
        )
        self.guest = User.objects.create_user(
            username='rev_guest',
            email='revguest@example.com',
            password='Password123!',
            role='guest',
        )
        self.cat = RoomCategory.objects.create(
            name='Rev Cat',
            slug='rev-cat',
            size=30.0,
            bed_type='Queen',
            capacity=2,
            base_price=Decimal('1000000'),
        )
        today = timezone.localdate()
        self.booking_paid = Booking.objects.create(
            guest=self.guest,
            category=self.cat,
            check_in_date=today - timedelta(days=2),
            check_out_date=today,
            total_amount=Decimal('2000000'),
            status='completed',
        )
        # Paid invoice with 180k discount: 2,000,000 + 300,000 - 180,000 = 2,120,000
        Invoice.objects.create(
            booking=self.booking_paid,
            room_charge=Decimal('2000000'),
            service_charge=Decimal('300000'),
            discount=Decimal('180000'),
            total_amount=Decimal('2120000'),
            status='paid',
            paid_at=timezone.now(),
        )
        # Orphan completed booking without invoice (should not diverge dashboard vs reports)
        Booking.objects.create(
            guest=self.guest,
            category=self.cat,
            check_in_date=today - timedelta(days=3),
            check_out_date=today - timedelta(days=1),
            total_amount=Decimal('500000'),
            status='completed',
        )
        # Refund deposit voucher reduces net revenue by 120,000 -> expected 2,000,000
        CashOutVoucher.objects.create(
            voucher_type='REFUND_DEPOSIT',
            payment_method='CASH',
            amount=Decimal('120000'),
            recipient_name='Guest',
            reason='Refund excess deposit',
        )
        # Petty cash does not subtract from customer invoice revenue
        CashOutVoucher.objects.create(
            voucher_type='PETTY_CASH',
            payment_method='CASH',
            amount=Decimal('50000'),
            recipient_name='Staff',
            reason='Buy ice',
        )

    # Kiểm tra doanh thu thuần (đã trừ hoàn cọc, không trừ chi vặt) khớp tuyệt đối giữa Dashboard và Báo cáo
    def test_dashboard_and_reports_net_revenue_match_exactly(self):
        self.client.force_authenticate(user=self.admin)
        dash_res = self.client.get('/api/bookings/dashboard-stats/?time_filter=year')
        rep_res = self.client.get('/api/reports/?filter=year')

        self.assertEqual(dash_res.status_code, 200)
        self.assertEqual(rep_res.status_code, 200)

        dash_rev = dash_res.data['revenue']
        rep_sum = rep_res.data['summary']

        # 2,120,000 invoice - 120,000 refund = 2,000,000 net revenue
        self.assertEqual(float(dash_rev['total_revenue']), 2000000.0)
        self.assertEqual(float(rep_sum['total_revenue']), 2000000.0)
        self.assertEqual(float(dash_rev['room_revenue']), float(rep_sum['room_revenue']))
        self.assertEqual(float(dash_rev['service_revenue']), float(rep_sum['service_revenue']))
        # Breakdown sums cleanly to total_revenue
        self.assertEqual(
            float(dash_rev['room_revenue']) + float(dash_rev['service_revenue']),
            float(dash_rev['total_revenue']),
        )

    # Kiểm tra hoàn cọc 50% của đơn đoàn chưa tất toán (Master Invoice chưa paid) không trừ nhầm vào doanh thu các đơn khác
    def test_partial_deposit_group_refund_does_not_reduce_unrelated_revenue(self):
        from ..bookings.models import GroupBooking

        today = timezone.localdate()
        grp = GroupBooking.objects.create(
            group_name='Đoàn Test Cọc 50%',
            leader_name='Tran Truong Doan',
            leader_phone='0901234567',
            check_in_date=today + timedelta(days=5),
            check_out_date=today + timedelta(days=7),
            total_amount=Decimal('6000000'),
            deposit_amount=Decimal('3000000'),
            is_deposit_paid=True,
            status='cancelled',
        )
        Invoice.objects.create(
            group_booking=grp,
            room_charge=Decimal('6000000'),
            total_amount=Decimal('6000000'),
            status='cancelled',
        )
        Payment.objects.create(
            group_booking=grp,
            amount=Decimal('3000000'),
            payment_method='TRANSFER',
            payment_status='COMPLETED',
        )
        CashOutVoucher.objects.create(
            voucher_type='REFUND_CANCEL',
            payment_method='TRANSFER',
            amount=Decimal('3000000'),
            group_booking=grp,
            recipient_name='Tran Truong Doan',
            reason='Hoàn cọc hủy đoàn 50%',
        )

        self.client.force_authenticate(user=self.admin)
        dash_res = self.client.get('/api/bookings/dashboard-stats/?time_filter=year')
        rep_res = self.client.get('/api/reports/?filter=year')
        self.assertEqual(dash_res.status_code, 200)
        self.assertEqual(rep_res.status_code, 200)
        # Doanh thu thuần của đơn lẻ vẫn giữ nguyên 2,000,000đ (không bị tụt về 0đ bởi khoản hoàn cọc 3tr chưa ghi doanh thu)
        self.assertEqual(float(dash_res.data['revenue']['total_revenue']), 2000000.0)
        self.assertEqual(float(rep_res.data['summary']['total_revenue']), 2000000.0)

    # Kiểm tra chặn lập phiếu chi hoàn trùng / hoàn vượt quá số tiền khách đã thanh toán
    def test_cash_out_blocks_over_refund_and_double_refund(self):
        today = timezone.localdate()
        bk = Booking.objects.create(
            guest=self.guest,
            category=self.cat,
            check_in_date=today + timedelta(days=4),
            check_out_date=today + timedelta(days=5),
            total_amount=Decimal('1500000'),
            status='cancelled',
        )
        Payment.objects.create(
            booking=bk,
            amount=Decimal('1500000'),
            payment_method='TRANSFER',
            payment_status='COMPLETED',
        )
        self.client.force_authenticate(user=self.admin)
        # Hoàn lần 1: 1,000,000 đ -> hợp lệ
        res1 = self.client.post('/api/payments/cash-outs/', {
            'voucher_type': 'REFUND_CANCEL',
            'payment_method': 'TRANSFER',
            'amount': 1000000,
            'recipient_name': 'Rev Guest',
            'reason': 'Hoàn đợt 1',
            'booking_id': bk.id,
        }, format='json')
        self.assertEqual(res1.status_code, 201)

        # Hoàn lần 2: 600,000 đ (vượt hạn mức còn lại 500,000 đ) -> bị chặn 400
        res2 = self.client.post('/api/payments/cash-outs/', {
            'voucher_type': 'REFUND_CANCEL',
            'payment_method': 'TRANSFER',
            'amount': 600000,
            'recipient_name': 'Rev Guest',
            'reason': 'Hoàn vượt mức',
            'booking_id': bk.id,
        }, format='json')
        self.assertEqual(res2.status_code, 400)

        # Hoàn đúng phần còn lại 500,000 đ -> hợp lệ
        res3 = self.client.post('/api/payments/cash-outs/', {
            'voucher_type': 'REFUND_CANCEL',
            'payment_method': 'TRANSFER',
            'amount': 500000,
            'recipient_name': 'Rev Guest',
            'reason': 'Hoàn đủ đợt 2',
            'booking_id': bk.id,
        }, format='json')
        self.assertEqual(res3.status_code, 201)

        # Lập thêm lần nữa (đã hoàn 100%) -> bị chặn 400
        res4 = self.client.post('/api/payments/cash-outs/', {
            'voucher_type': 'REFUND_CANCEL',
            'payment_method': 'TRANSFER',
            'amount': 10000,
            'recipient_name': 'Rev Guest',
            'reason': 'Hoàn trùng',
            'booking_id': bk.id,
        }, format='json')
        self.assertEqual(res4.status_code, 400)

    # Kiểm tra SePay chuyển khoản muộn vào đơn đã hủy: giữ trạng thái cancelled, gửi cảnh báo Thu ngân & cho phép lập phiếu chi hoàn
    def test_late_sepay_transfer_on_cancelled_booking_alerts_cashier_and_allows_refund(self):
        from ..notifications.models import Notification

        cashier = User.objects.create_user(
            username='late_transfer_cashier',
            email='late_cashier@example.com',
            password='Password123!',
            role='cashier',
            is_staff=True,
        )
        today = timezone.localdate()
        cancelled_bk = Booking.objects.create(
            guest=self.guest,
            category=self.cat,
            check_in_date=today + timedelta(days=3),
            check_out_date=today + timedelta(days=4),
            total_amount=Decimal('1200000'),
            status='cancelled',
        )
        Invoice.objects.create(
            booking=cancelled_bk,
            room_charge=Decimal('1200000'),
            total_amount=Decimal('1200000'),
            status='cancelled',
        )

        with patch.dict(os.environ, {'SEPAY_WEBHOOK_SECRET': 'late-secret'}):
            res = self.client.post(
                '/api/payments/webhook/sepay/',
                {
                    'transferType': 'in',
                    'content': f'Thanh toan {cancelled_bk.booking_code}',
                    'transferAmount': 1200000,
                    'id': 888999,
                },
                format='json',
                HTTP_AUTHORIZATION='Apikey late-secret',
            )
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data.get('late_transfer_refund_required'))
        cancelled_bk.refresh_from_db()
        # Không tự khôi phục phòng để tránh overbooking
        self.assertEqual(cancelled_bk.status, 'cancelled')
        self.assertTrue(
            Notification.objects.filter(
                recipient=cashier,
                title__icontains='CHUYỂN KHOẢN MUỘN',
                message__icontains=cancelled_bk.booking_code,
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.guest,
                title__icontains='chuyển khoản muộn',
                message__icontains=cancelled_bk.booking_code,
            ).exists()
        )

        # Thu ngân lập phiếu chi hoàn lại khoản chuyển muộn -> thành công và không trừ nhầm doanh thu thuần
        self.client.force_authenticate(user=cashier)
        res_refund = self.client.post('/api/payments/cash-outs/', {
            'voucher_type': 'REFUND_CANCEL',
            'payment_method': 'TRANSFER',
            'amount': 1200000,
            'recipient_name': 'Rev Guest',
            'reason': f'Hoàn chuyển khoản muộn #{cancelled_bk.booking_code}',
            'booking_id': cancelled_bk.id,
        }, format='json')
        self.assertEqual(res_refund.status_code, 201)

        self.client.force_authenticate(user=self.admin)
        rep_res = self.client.get('/api/reports/?filter=year')
        self.assertEqual(rep_res.status_code, 200)
        self.assertEqual(float(rep_res.data['summary']['total_revenue']), 2000000.0)


# Kiểm thử thanh toán quẹt thẻ POS và thanh toán hỗn hợp khi Check-out
class PosCardCheckoutTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username='pos_admin',
            email='posadmin@example.com',
            password='Password123!',
            role='admin',
            is_superuser=True,
        )
        self.guest = User.objects.create_user(
            username='pos_guest',
            email='posguest@example.com',
            password='Password123!',
            role='guest',
        )
        self.cat = RoomCategory.objects.create(
            name='POS Cat',
            slug='pos-cat',
            size=30.0,
            bed_type='King',
            capacity=2,
            base_price=Decimal('1500000'),
        )
        self.room = Room.objects.create(
            room_number='901',
            category=self.cat,
            floor=9,
            status='occupied',
        )
        self.shift = CashierShift.objects.create(
            user=self.admin,
            shift_type='MORNING',
            opening_cash=Decimal('1000000'),
            status='OPEN',
        )
        today = timezone.localdate()
        self.booking = Booking.objects.create(
            guest=self.guest,
            category=self.cat,
            room=self.room,
            check_in_date=today - timedelta(days=1),
            check_out_date=today,
            total_amount=Decimal('1500000'),
            status='checked_in',
        )

    # Kiểm tra check-out bằng thẻ POS ghi nhận đúng kênh CREDIT_CARD vào Payment, Hóa đơn và Ca thu ngân
    def test_checkout_credit_card_records_card_in_payment_invoice_and_shift(self):
        self.client.force_authenticate(user=self.admin)

        confirm_res = self.client.post('/api/payments/confirm/', {
            'booking_id': self.booking.id,
            'amount': '1500000',
            'payment_method': 'CREDIT_CARD',
        }, format='json')
        self.assertEqual(confirm_res.status_code, 200)

        checkout_res = self.client.post(f'/api/bookings/{self.booking.id}/check-out/', {
            'payment_method': 'credit_card',
            'confirm_settle': True,
        }, format='json')
        self.assertEqual(checkout_res.status_code, 200)

        self.booking.refresh_from_db()
        inv = Invoice.objects.get(booking=self.booking)
        pay = Payment.objects.filter(booking=self.booking, payment_status='COMPLETED').first()

        self.assertEqual(inv.payment_method, 'credit_card')
        self.assertEqual(pay.payment_method, 'CREDIT_CARD')

        shift_summary = self.shift.calculate_current_summary()
        self.assertEqual(shift_summary['card_in'], 1500000.0)
        self.assertEqual(shift_summary['transfer_in'], 0.0)
        self.assertEqual(shift_summary['cash_in'], 0.0)

    # Kiểm tra thanh toán hỗn hợp (Tiền mặt check-in + POS check-out) hiển thị MIXED và báo cáo đúng từng kênh
    def test_mixed_cash_checkin_and_pos_checkout_displays_and_reports_accurately(self):
        # Reset booking to have CASH payment at check-in (1.5M) + extra service paid by POS (300k)
        mixed_booking = Booking.objects.create(
            guest=self.guest,
            category=self.cat,
            room=self.room,
            check_in_date=timezone.localdate() - timedelta(days=1),
            check_out_date=timezone.localdate(),
            total_amount=Decimal('1500000'),
            status='checked_in',
        )
        Payment.objects.create(
            booking=mixed_booking,
            amount=Decimal('1500000'),
            payment_method='CASH',
            payment_status='COMPLETED',
            shift=self.shift,
            transaction_id='TXN-MIX-CASH',
        )
        BookingExtraService.objects.create(
            booking=mixed_booking,
            service_name='Spa VIP',
            quantity=1,
            price=Decimal('300000'),
            is_paid=False,
        )

        self.client.force_authenticate(user=self.admin)
        confirm_res = self.client.post('/api/payments/confirm/', {
            'booking_id': mixed_booking.id,
            'amount': '300000',
            'payment_method': 'CREDIT_CARD',
        }, format='json')
        self.assertEqual(confirm_res.status_code, 200)

        checkout_res = self.client.post(f'/api/bookings/{mixed_booking.id}/check-out/', {
            'payment_method': 'credit_card',
            'confirm_settle': True,
        }, format='json')
        self.assertEqual(checkout_res.status_code, 200)

        mixed_booking.refresh_from_db()
        inv = Invoice.objects.get(booking=mixed_booking)
        self.assertEqual(inv.payment_method, 'mixed')

        serialized = BookingSerializer(mixed_booking).data
        self.assertEqual(serialized['payment_method'], 'MIXED')
        self.assertEqual(serialized['payment_method_display'], 'Hỗn hợp (Tiền mặt & Quẹt thẻ POS)')

        rep_res = self.client.get('/api/reports/?filter=year')
        self.assertEqual(rep_res.status_code, 200)
        channels = {item['code']: item['amount'] for item in rep_res.data['payment_methods']}
        self.assertEqual(channels['CASH'], 1500000)
        self.assertEqual(channels['CARD'], 300000)
        self.assertEqual(channels['VIETQR'], 0)
