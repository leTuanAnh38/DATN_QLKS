from rest_framework import serializers
from .models import Review, REVIEW_WINDOW_DAYS, get_booking_review_eligibility
from ..bookings.models import Booking


class ReviewSerializer(serializers.ModelSerializer):
    guest_name = serializers.SerializerMethodField()
    guest_email = serializers.CharField(source='guest.email', read_only=True)
    guest_avatar = serializers.SerializerMethodField()
    room_category_name = serializers.CharField(source='room_category.name', read_only=True)
    room_category_slug = serializers.CharField(source='room_category.slug', read_only=True)
    booking_code = serializers.CharField(source='booking.booking_code', read_only=True)
    stay_check_in = serializers.DateField(source='booking.check_in_date', read_only=True)
    stay_check_out = serializers.DateField(source='booking.check_out_date', read_only=True)
    stay_nights = serializers.SerializerMethodField()

    class Meta:
        model = Review
        fields = [
            'id',
            'booking',
            'booking_code',
            'stay_check_in',
            'stay_check_out',
            'stay_nights',
            'guest',
            'guest_name',
            'guest_email',
            'guest_avatar',
            'room_category',
            'room_category_name',
            'room_category_slug',
            'cleanliness_score',
            'service_score',
            'location_score',
            'value_score',
            'overall_rating',
            'comment',
            'admin_reply',
            'is_visible',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'id',
            'guest',
            'room_category',
            'overall_rating',
            'created_at',
            'updated_at',
        ]
        extra_kwargs = {
            'comment': {'required': False, 'allow_blank': True},
        }

    def get_stay_nights(self, obj):
        booking = getattr(obj, 'booking', None)
        if booking and booking.check_in_date and booking.check_out_date:
            return max(1, (booking.check_out_date - booking.check_in_date).days)
        return None

    def get_guest_name(self, obj):
        if obj.guest:
            full_name = obj.guest.get_full_name().strip()
            return full_name or obj.guest.username
        return "Khách hàng"

    def get_guest_avatar(self, obj):
        if obj.guest and hasattr(obj.guest, 'avatar') and obj.guest.avatar:
            try:
                request = self.context.get('request')
                if request:
                    return request.build_absolute_uri(obj.guest.avatar.url)
                return obj.guest.avatar.url
            except Exception:
                return str(obj.guest.avatar)
        return None


class ReviewCreateSerializer(serializers.ModelSerializer):
    booking_id = serializers.IntegerField(write_only=True)
    comment = serializers.CharField(required=False, allow_blank=True, default='')

    class Meta:
        model = Review
        fields = [
            'booking_id',
            'cleanliness_score',
            'service_score',
            'location_score',
            'value_score',
            'comment',
        ]

    def validate_booking_id(self, value):
        user = self.context['request'].user
        try:
            booking = Booking.objects.select_related('category', 'guest').get(id=value)
        except Booking.DoesNotExist:
            raise serializers.ValidationError("Đơn đặt phòng không tồn tại.")

        # Kiểm tra quyền sở hữu đơn đặt phòng
        if not (user.is_staff or user.is_superuser or booking.guest_id == user.id):
            raise serializers.ValidationError("Bạn không có quyền đánh giá đơn đặt phòng của người khác.")

        # Validate trạng thái booking phải completed
        if booking.status != 'completed':
            raise serializers.ValidationError("Chỉ có thể đánh giá những đơn đặt phòng đã hoàn tất (Completed).")

        # Kiểm tra đã đánh giá chưa
        if Review.objects.filter(booking=booking).exists() or hasattr(booking, 'review'):
            raise serializers.ValidationError("Đơn đặt phòng này đã được đánh giá trước đó.")

        # Kiểm tra thời hạn 30 ngày kể từ ngày trả phòng
        eligibility = get_booking_review_eligibility(booking)
        if eligibility['is_expired']:
            checkout_str = (
                eligibility['checkout_date'].strftime('%d/%m/%Y')
                if eligibility['checkout_date']
                else ''
            )
            detail_date = f" ({checkout_str})" if checkout_str else ""
            raise serializers.ValidationError(
                f"Đã quá thời hạn {REVIEW_WINDOW_DAYS} ngày kể từ ngày trả phòng{detail_date}, đơn đặt phòng này không còn mở đánh giá."
            )

        if not booking.category:
            raise serializers.ValidationError("Đơn đặt phòng không xác định được hạng phòng để đánh giá.")

        self.context['validated_booking'] = booking
        return value

    def validate_score(self, value, field_name):
        if not (1 <= value <= 5):
            raise serializers.ValidationError(f"Điểm {field_name} phải nằm trong khoảng từ 1 đến 5.")
        return value

    def validate_cleanliness_score(self, value):
        return self.validate_score(value, "sạch sẽ")

    def validate_service_score(self, value):
        return self.validate_score(value, "dịch vụ")

    def validate_location_score(self, value):
        return self.validate_score(value, "vị trí")

    def validate_value_score(self, value):
        return self.validate_score(value, "giá trị")

    def validate_comment(self, value):
        return str(value or '').strip()

    def validate(self, attrs):
        cleanliness = attrs.get('cleanliness_score', 5)
        service = attrs.get('service_score', 5)
        location = attrs.get('location_score', 5)
        value = attrs.get('value_score', 5)
        avg_score = round((cleanliness + service + location + value) / 4.0, 1)
        comment_text = str(attrs.get('comment') or '').strip()
        attrs['comment'] = comment_text

        if avg_score <= 3.0 and not comment_text:
            raise serializers.ValidationError({
                'comment': 'Với đánh giá từ 3.0 sao trở xuống, vui lòng nhập nội dung góp ý để khách sạn kịp thời khắc phục.'
            })
        return attrs

    def create(self, validated_data):
        booking = self.context['validated_booking']
        user = self.context['request'].user

        validated_data.pop('booking_id', None)
        review = Review.objects.create(
            booking=booking,
            guest=booking.guest if (user.is_staff and booking.guest) else user,
            room_category=booking.category,
            **validated_data
        )
        return review
