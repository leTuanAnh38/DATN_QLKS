from rest_framework import serializers
from .models import ServiceCategory, ServiceItem, ServiceRequest
from ..bookings.models import Booking


class ServiceCategorySerializer(serializers.ModelSerializer):
    services_count = serializers.SerializerMethodField()
    total_services_count = serializers.SerializerMethodField()

    class Meta:
        model = ServiceCategory
        fields = ['id', 'name', 'icon', 'description', 'services_count', 'total_services_count']

    def get_services_count(self, obj):
        return obj.services.filter(is_active=True).count()

    def get_total_services_count(self, obj):
        return obj.services.count()


class ServiceItemSerializer(serializers.ModelSerializer):
    category = serializers.PrimaryKeyRelatedField(
        queryset=ServiceCategory.objects.all(),
        required=False
    )
    category_name = serializers.CharField(source='category.name', read_only=True)
    category_icon = serializers.CharField(source='category.icon', read_only=True)
    category_id = serializers.IntegerField(source='category.id', read_only=True)
    category_type = serializers.SerializerMethodField()
    display_image = serializers.SerializerMethodField()

    class Meta:
        model = ServiceItem
        fields = [
            'id',
            'category',
            'category_id',
            'category_name',
            'category_icon',
            'category_type',
            'name',
            'description',
            'ingredients',
            'duration',
            'price',
            'image',
            'image_url',
            'display_image',
            'is_active',
        ]

    def to_internal_value(self, data):
        # Hỗ trợ cả category_id hoặc category khi gửi từ FormData hoặc JSON
        if hasattr(data, '_mutable'):
            data = data.copy()
            if 'category_id' in data and not data.get('category'):
                data['category'] = data['category_id']
        elif isinstance(data, dict):
            data = data.copy()
            if 'category_id' in data and not data.get('category'):
                data['category'] = data['category_id']
        return super().to_internal_value(data)

    def get_display_image(self, obj):
        request = self.context.get('request')
        if obj.image:
            try:
                if request:
                    return request.build_absolute_uri(obj.image.url)
                return obj.image.url
            except Exception:
                pass
        return obj.image_url or ''

    def get_category_type(self, obj):
        try:
            from ..notifications.signals import get_service_category_type
            s_name = obj.name or ""
            c_name = obj.category.name if obj.category else ""
            return get_service_category_type(s_name, c_name)
        except Exception:
            return 'amenities'


class ServiceRequestSerializer(serializers.ModelSerializer):
    # Thông tin mở rộng về đơn đặt phòng và phòng gọi
    booking_code = serializers.CharField(source='booking.booking_code', read_only=True)
    booking_status = serializers.CharField(source='booking.status', read_only=True)
    room_number = serializers.SerializerMethodField()
    room_floor = serializers.SerializerMethodField()
    room_name = serializers.SerializerMethodField()
    guest_id = serializers.IntegerField(source='booking.guest_id', read_only=True)
    guest_name = serializers.SerializerMethodField()
    guest_phone = serializers.SerializerMethodField()
    guest_tier_name = serializers.SerializerMethodField()
    guest_tier_code = serializers.SerializerMethodField()
    is_vip = serializers.SerializerMethodField()

    # Thông tin chi tiết về dịch vụ
    service_id = serializers.PrimaryKeyRelatedField(
        queryset=ServiceItem.objects.all(),
        source='service',
        write_only=False
    )
    service_name = serializers.CharField(source='service.name', read_only=True)
    service_price = serializers.DecimalField(source='service.price', max_digits=10, decimal_places=0, read_only=True)
    service_image = serializers.SerializerMethodField()
    category_name = serializers.CharField(source='service.category.name', read_only=True)
    category_icon = serializers.CharField(source='service.category.icon', read_only=True)

    category_type = serializers.SerializerMethodField()
    assigned_staff_name = serializers.SerializerMethodField()
    transport_info = serializers.SerializerMethodField()

    status_display = serializers.CharField(source='get_status_display', read_only=True)
    total_price = serializers.DecimalField(max_digits=12, decimal_places=0, read_only=True)

    class Meta:
        model = ServiceRequest
        fields = [
            'id',
            'booking',
            'booking_code',
            'booking_status',
            'room_number',
            'room_floor',
            'room_name',
            'guest_id',
            'guest_name',
            'guest_phone',
            'guest_tier_name',
            'guest_tier_code',
            'is_vip',
            'service_id',
            'service_name',
            'service_price',
            'unit_price',
            'service_image',
            'category_name',
            'category_icon',
            'category_type',
            'quantity',
            'total_price',
            'request_time',
            'status',
            'status_display',
            'is_paid',
            'is_scheduled',
            'assigned_staff',
            'assigned_staff_name',
            'transport_info',
            'note',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'unit_price', 'total_price', 'created_at', 'updated_at']

    def get_category_type(self, obj):
        try:
            from ..notifications.signals import get_service_category_type
            s_name = obj.service.name if obj.service else ""
            c_name = obj.service.category.name if (obj.service and obj.service.category) else ""
            return get_service_category_type(s_name, c_name)
        except Exception:
            return 'amenities'

    def get_assigned_staff_name(self, obj):
        if obj.assigned_staff:
            name = obj.assigned_staff.get_full_name().strip()
            return name if name else obj.assigned_staff.username
        return ''

    def get_transport_info(self, obj):
        from .transport_utils import parse_transport_info
        return parse_transport_info(getattr(obj, 'note', ''))

    def to_representation(self, instance):
        ret = super().to_representation(instance)
        from .transport_utils import strip_transport_tag
        if ret.get('note'):
            ret['note'] = strip_transport_tag(ret['note'])
        return ret

    def get_room_number(self, obj):
        if obj.booking and obj.booking.room:
            return obj.booking.room.room_number
        return 'Chưa gán phòng'

    def get_room_floor(self, obj):
        if obj.booking and obj.booking.room:
            return obj.booking.room.floor
        return None

    def get_guest_tier_name(self, obj):
        try:
            guest = obj.booking.guest if obj.booking else None
            tier = getattr(guest, 'current_tier', None) if guest else None
            return tier.name if tier else None
        except Exception:
            return None

    def get_guest_tier_code(self, obj):
        try:
            guest = obj.booking.guest if obj.booking else None
            tier = getattr(guest, 'current_tier', None) if guest else None
            return (tier.code or '').upper() if tier else None
        except Exception:
            return None

    def get_is_vip(self, obj):
        try:
            guest = obj.booking.guest if obj.booking else None
            tier = getattr(guest, 'current_tier', None) if guest else None
            code = (tier.code or '').upper() if tier else ''
            return code in ['GOLD', 'DIAMOND']
        except Exception:
            return False

    def get_room_name(self, obj):
        if obj.booking and obj.booking.category:
            return obj.booking.category.name
        if obj.booking and obj.booking.room and obj.booking.room.category:
            return obj.booking.room.category.name
        return 'Phòng tiêu chuẩn'

    def get_guest_name(self, obj):
        if obj.booking:
            try:
                guests_cache = getattr(obj.booking, '_prefetched_objects_cache', {}).get('guests')
                if guests_cache is not None:
                    primary_guest = next((g for g in guests_cache if g.is_primary), None) or (guests_cache[0] if len(guests_cache) > 0 else None)
                else:
                    primary_guest = obj.booking.guests.filter(is_primary=True).first() or obj.booking.guests.first()
                if primary_guest and primary_guest.full_name:
                    return primary_guest.full_name.strip()
            except Exception:
                pass

            if obj.booking.guest:
                full_name = obj.booking.guest.get_full_name().strip()
                if not full_name:
                    full_name = f"{obj.booking.guest.first_name or ''} {obj.booking.guest.last_name or ''}".strip()
                return full_name or obj.booking.guest.username
        return 'Khách lưu trú'

    def get_guest_phone(self, obj):
        if obj.booking:
            try:
                primary_guest = obj.booking.guests.filter(is_primary=True).first() or obj.booking.guests.first()
                if primary_guest and getattr(primary_guest, 'phone_number', None):
                    return primary_guest.phone_number
            except Exception:
                pass
            if obj.booking.guest:
                return getattr(obj.booking.guest, 'phone_number', '') or ''
        return ''

    def get_service_image(self, obj):
        if not obj.service:
            return ''
        request = self.context.get('request')
        if obj.service.image:
            try:
                if request:
                    return request.build_absolute_uri(obj.service.image.url)
                return obj.service.image.url
            except Exception:
                pass
        return obj.service.image_url or ''

    def validate_quantity(self, value):
        if value < 1 or value > 99:
            raise serializers.ValidationError("Số lượng yêu cầu phải từ 1 đến 99.")
        return value
