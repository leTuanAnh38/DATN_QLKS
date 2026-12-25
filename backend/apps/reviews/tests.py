from datetime import timedelta
from decimal import Decimal
from django.utils import timezone
from rest_framework.test import APITestCase

from ..users.models import User
from ..rooms.models import RoomCategory
from ..bookings.models import Booking
from .models import Review


class ReviewCommentRequirementTests(APITestCase):
    def setUp(self):
        self.guest = User.objects.create_user(
            username='review_guest',
            email='review_guest@example.com',
            password='Password123!',
            role='guest',
        )
        self.category = RoomCategory.objects.create(
            name='Deluxe Review Test',
            slug='deluxe-review-test',
            size=32.0,
            bed_type='King',
            capacity=2,
            base_price=Decimal('1500000'),
        )
        today = timezone.localdate()
        self.booking_high = Booking.objects.create(
            guest=self.guest,
            category=self.category,
            check_in_date=today - timedelta(days=3),
            check_out_date=today - timedelta(days=1),
            total_amount=Decimal('3000000'),
            status='completed',
        )
        self.booking_low = Booking.objects.create(
            guest=self.guest,
            category=self.category,
            check_in_date=today - timedelta(days=6),
            check_out_date=today - timedelta(days=4),
            total_amount=Decimal('3000000'),
            status='completed',
        )

    def test_high_rating_allows_blank_comment(self):
        self.client.force_authenticate(user=self.guest)
        res = self.client.post('/api/reviews/', {
            'booking_id': self.booking_high.id,
            'cleanliness_score': 5,
            'service_score': 5,
            'location_score': 4,
            'value_score': 4,
            'comment': '',
        }, format='json')
        self.assertEqual(res.status_code, 201)
        review = Review.objects.get(booking=self.booking_high)
        self.assertEqual(review.comment, '')
        self.assertEqual(review.overall_rating, 4.5)

    def test_low_rating_requires_comment_and_succeeds_when_provided(self):
        self.client.force_authenticate(user=self.guest)

        # Điểm trung bình = 3.0, bỏ trống nội dung -> bị chặn 400
        res_blank = self.client.post('/api/reviews/', {
            'booking_id': self.booking_low.id,
            'cleanliness_score': 3,
            'service_score': 3,
            'location_score': 3,
            'value_score': 3,
            'comment': '   ',
        }, format='json')
        self.assertEqual(res_blank.status_code, 400)
        self.assertIn('comment', res_blank.data)
        self.assertFalse(Review.objects.filter(booking=self.booking_low).exists())

        # Điểm trung bình = 2.5, có nhập góp ý -> tạo thành công 201
        res_with_comment = self.client.post('/api/reviews/', {
            'booking_id': self.booking_low.id,
            'cleanliness_score': 2,
            'service_score': 2,
            'location_score': 3,
            'value_score': 3,
            'comment': 'Điều hòa phòng hơi yếu, mong khách sạn bảo trì sớm.',
        }, format='json')
        self.assertEqual(res_with_comment.status_code, 201)
        review = Review.objects.get(booking=self.booking_low)
        self.assertEqual(review.overall_rating, 2.5)
        self.assertIn('Điều hòa', review.comment)

    def test_review_window_30_days_boundary(self):
        self.client.force_authenticate(user=self.guest)
        today = timezone.localdate()

        # Đúng ngày thứ 30 sau check-out -> vẫn cho phép đánh giá
        booking_day_30 = Booking.objects.create(
            guest=self.guest,
            category=self.category,
            check_in_date=today - timedelta(days=32),
            check_out_date=today - timedelta(days=30),
            total_amount=Decimal('3000000'),
            status='completed',
        )
        res_ok = self.client.post('/api/reviews/', {
            'booking_id': booking_day_30.id,
            'cleanliness_score': 5,
            'service_score': 5,
            'location_score': 5,
            'value_score': 5,
            'comment': 'Trải nghiệm tuyệt vời!',
        }, format='json')
        self.assertEqual(res_ok.status_code, 201)
        self.assertEqual(res_ok.data['data']['stay_nights'], 2)
        self.assertEqual(res_ok.data['data']['stay_check_in'], str(today - timedelta(days=32)))

        # Quá 30 ngày (ngày thứ 31 sau check-out) -> bị từ chối 400
        booking_day_31 = Booking.objects.create(
            guest=self.guest,
            category=self.category,
            check_in_date=today - timedelta(days=33),
            check_out_date=today - timedelta(days=31),
            total_amount=Decimal('3000000'),
            status='completed',
        )
        res_expired = self.client.post('/api/reviews/', {
            'booking_id': booking_day_31.id,
            'cleanliness_score': 5,
            'service_score': 5,
            'location_score': 5,
            'value_score': 5,
            'comment': 'Quá hạn đánh giá',
        }, format='json')
        self.assertEqual(res_expired.status_code, 400)
        self.assertIn('booking_id', res_expired.data)
        self.assertFalse(Review.objects.filter(booking=booking_day_31).exists())

        # Kiểm tra API danh sách đơn của khách trả về đủ cờ can_review / review_expired
        res_my_bookings = self.client.get('/api/bookings/')
        self.assertEqual(res_my_bookings.status_code, 200)
        bookings_payload = (
            res_my_bookings.data.get('bookings')
            or res_my_bookings.data.get('results')
            or res_my_bookings.data
        ) if isinstance(res_my_bookings.data, dict) else res_my_bookings.data
        by_id = {b['id']: b for b in bookings_payload}
        self.assertTrue(by_id[self.booking_high.id]['can_review'])
        self.assertFalse(by_id[self.booking_high.id]['review_expired'])
        self.assertFalse(by_id[booking_day_31.id]['can_review'])
        self.assertTrue(by_id[booking_day_31.id]['review_expired'])
        self.assertFalse(by_id[booking_day_30.id]['can_review'])
        self.assertFalse(by_id[booking_day_30.id]['review_expired'])


