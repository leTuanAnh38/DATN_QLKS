from datetime import timedelta
from decimal import Decimal
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from ..bookings.models import Booking, Promotion
from ..payments.models import Invoice
from ..rooms.models import Room, RoomCategory
from ..users.models import User


class PromotionAnalyticsReportTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_superuser(
            username='report_admin',
            email='report_admin@example.com',
            password='Password123!',
            role='admin',
        )
        self.guest = User.objects.create_user(
            username='report_guest',
            email='report_guest@example.com',
            password='Password123!',
            role='guest',
        )
        self.category = RoomCategory.objects.create(
            name='Deluxe Sea View',
            base_price=Decimal('1000000'),
            capacity=2,
            size=35,
        )
        self.room = Room.objects.create(
            room_number='301',
            floor=3,
            category=self.category,
            status='available',
        )
        now = timezone.now()
        self.promo_pct = Promotion.objects.create(
            code='SUMMER20',
            name='Ưu đãi hè 20%',
            discount_type='percentage',
            discount_value=Decimal('20'),
            valid_from=now - timedelta(days=5),
            valid_to=now + timedelta(days=25),
            usage_limit=50,
            used_count=5,
            min_order_value=Decimal('500000'),
            max_discount_amount=Decimal('300000'),
            is_active=True,
        )
        self.promo_fixed = Promotion.objects.create(
            code='SAVE150K',
            name='Giảm trực tiếp 150K',
            discount_type='fixed',
            discount_value=Decimal('150000'),
            valid_from=now - timedelta(days=10),
            valid_to=now - timedelta(days=1),
            usage_limit=20,
            used_count=2,
            min_order_value=Decimal('0'),
            is_active=True,
        )

    def test_promotion_analytics_in_reports_api(self):
        today = timezone.localdate()
        # Đơn 1: 2 đêm * 1.000.000 = 2.000.000; 20% = 400.000 -> cap max_discount_amount = 300.000; doanh thu 1.700.000
        b1 = Booking.objects.create(
            guest=self.guest,
            category=self.category,
            room=self.room,
            identity_card='012345678901',
            check_in_date=today,
            check_out_date=today + timedelta(days=2),
            total_amount=Decimal('1700000'),
            applied_promotion=self.promo_pct,
            status='completed',
        )
        Invoice.objects.create(
            booking=b1,
            room_charge=Decimal('1700000'),
            service_charge=Decimal('0'),
            discount=Decimal('300000'),
            total_amount=Decimal('1700000'),
            status='paid',
            paid_at=timezone.now(),
        )

        # Đơn 2: 1 đêm * 1.000.000 = 1.000.000; giảm cố định 150.000; doanh thu 850.000
        Booking.objects.create(
            guest=self.guest,
            category=self.category,
            room=self.room,
            identity_card='012345678902',
            check_in_date=today,
            check_out_date=today + timedelta(days=1),
            total_amount=Decimal('850000'),
            applied_promotion=self.promo_fixed,
            status='confirmed',
        )

        # Đơn 3 (đã hủy): không được tính vào hiệu quả khuyến mãi
        Booking.objects.create(
            guest=self.guest,
            category=self.category,
            room=self.room,
            identity_card='012345678903',
            check_in_date=today,
            check_out_date=today + timedelta(days=1),
            total_amount=Decimal('850000'),
            applied_promotion=self.promo_fixed,
            status='cancelled',
        )

        # Đơn 4 (không dùng mã): tổng booking trong kỳ = 3
        Booking.objects.create(
            guest=self.guest,
            category=self.category,
            room=self.room,
            identity_card='012345678904',
            check_in_date=today,
            check_out_date=today + timedelta(days=1),
            total_amount=Decimal('1000000'),
            status='confirmed',
        )

        self.client.force_authenticate(user=self.admin)
        resp = self.client.get('/api/reports/?filter=month')
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertIn('promotion_analytics', data)

        pa = data['promotion_analytics']
        summary = pa['summary']
        self.assertEqual(summary['total_promotions'], 2)
        self.assertEqual(summary['active_promotions'], 1)
        self.assertEqual(summary['expired_or_inactive_promotions'], 1)
        self.assertEqual(summary['promo_bookings_count'], 2)
        self.assertEqual(summary['promo_booking_share'], 66.7)
        self.assertEqual(summary['promo_revenue'], 2550000)
        self.assertEqual(summary['total_discount_given'], 450000)
        self.assertEqual(summary['roi_ratio'], 5.7)
        self.assertEqual(summary['total_used_count'], 7)
        self.assertEqual(summary['total_usage_limit'], 70)
        self.assertEqual(summary['overall_redemption_rate'], 10.0)

        # Kiểm tra bảng xếp hạng và breakdown loại ưu đãi
        self.assertEqual(len(pa['top_promotions']), 2)
        self.assertEqual(pa['top_promotions'][0]['code'], 'SUMMER20')
        self.assertEqual(pa['top_promotions'][0]['period_discount'], 300000)
        self.assertEqual(pa['top_promotions'][0]['period_revenue'], 1700000)
        self.assertEqual(pa['top_promotions'][1]['code'], 'SAVE150K')
        self.assertEqual(pa['top_promotions'][1]['period_discount'], 150000)
        self.assertEqual(pa['top_promotions'][1]['status'], 'expired')
        self.assertEqual(len(pa['chart_promotions']), 2)
        self.assertEqual(len(pa['by_discount_type']), 2)
