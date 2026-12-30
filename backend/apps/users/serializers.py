import re
from rest_framework import serializers
from django.contrib.auth import get_user_model
from django.db.models import Q
from .models import GuestProfile, EmployeeProfile, AuditLog, MembershipTier, PasswordResetOTP

User = get_user_model()


class MembershipTierSerializer(serializers.ModelSerializer):
    discount_percent = serializers.FloatField()

    class Meta:
        model = MembershipTier
        fields = ('id', 'name', 'code', 'min_points', 'discount_percent', 'badge_color', 'description', 'order')


def get_user_next_tier_info(user):
    """
    Tính thông tin hạng kế tiếp và số điểm cần tích lũy thêm
    """
    current_pts = getattr(user, 'total_points', 0) or 0
    next_tier = MembershipTier.objects.filter(min_points__gt=current_pts).order_by('min_points', 'order').first()
    if not next_tier:
        return None
    return {
        'id': next_tier.id,
        'name': next_tier.name,
        'code': next_tier.code,
        'min_points': next_tier.min_points,
        'discount_percent': float(next_tier.discount_percent),
        'points_needed': max(0, next_tier.min_points - current_pts),
        'badge_color': next_tier.badge_color,
        'description': next_tier.description
    }


class GuestProfileSerializer(serializers.ModelSerializer):
    vip_tier = serializers.SerializerMethodField()
    loyalty_points = serializers.SerializerMethodField()

    class Meta:
        model = GuestProfile
        fields = (
            'id_type',
            'id_card_number',
            'date_of_birth',
            'gender',
            'nationality',
            'loyalty_points',
            'vip_tier',
            'preferences'
        )

    def get_vip_tier(self, obj):
        if obj.user and getattr(obj.user, 'current_tier', None):
            return obj.user.current_tier.name
        return obj.vip_tier or 'Đồng (Bronze)'

    def get_loyalty_points(self, obj):
        if obj.user:
            return getattr(obj.user, 'total_points', 0)
        return obj.loyalty_points or 0


class EmployeeProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = EmployeeProfile
        fields = (
            'id',
            'employee_code',
            'department',
            'position',
            'shift',
            'base_salary',
            'hire_date',
        )

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        salary_hidden = False
        if request and getattr(request, 'user', None) and request.user.is_authenticated:
            req_user = request.user
            req_role = getattr(req_user, 'role', '')
            target_user = getattr(instance, 'user', None)
            target_role = getattr(target_user, 'role', '') if target_user else ''
            # Quản lý (Manager) không được xem lương của Chủ KS (Owner) hoặc Quản lý khác (trừ chính mình & IT Admin)
            if (
                not req_user.is_superuser
                and req_role == 'manager'
                and target_user
                and target_user.id != req_user.id
                and target_role in ['owner', 'manager']
            ):
                data['base_salary'] = None
                salary_hidden = True
        data['salary_hidden'] = salary_hidden
        return data


class UserSerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()
    avatar = serializers.SerializerMethodField()
    role_display = serializers.CharField(source='get_role_display', read_only=True)
    guest_profile = GuestProfileSerializer(read_only=True)
    employee_profile = EmployeeProfileSerializer(read_only=True)
    current_tier = MembershipTierSerializer(read_only=True)
    next_tier_info = serializers.SerializerMethodField()
    permissions = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            'id',
            'username',
            'email',
            'first_name',
            'last_name',
            'full_name',
            'phone_number',
            'role',
            'role_display',
            'address',
            'avatar',
            'total_points',
            'current_tier',
            'next_tier_info',
            'guest_profile',
            'employee_profile',
            'permissions',
            'is_staff',
            'is_superuser',
        )
        read_only_fields = ('id', 'role', 'is_staff', 'is_superuser', 'total_points')

    def get_permissions(self, obj):
        if obj.is_superuser or obj.role in ['admin', 'owner']:
            return {'*': {'read': True, 'create': True, 'update': True, 'delete': True}}
        try:
            from .views import load_role_matrix
            matrix = load_role_matrix()
            if obj.role in matrix:
                return matrix[obj.role]
        except Exception:
            pass
        return None

    def get_next_tier_info(self, obj):
        return get_user_next_tier_info(obj)

    def get_full_name(self, obj):
        name = f"{obj.first_name} {obj.last_name}".strip()
        return name if name else obj.username

    def get_avatar(self, obj):
        if not obj.avatar:
            return None
        request = self.context.get('request')
        if request:
            try:
                return request.build_absolute_uri(obj.avatar.url)
            except Exception:
                pass
        return obj.avatar.url

    def to_representation(self, instance):
        data = super().to_representation(instance)
        profile = getattr(instance, 'guest_profile', None)
        id_card = profile.id_card_number if profile and profile.id_card_number else ''
        prefs = profile.preferences if profile and profile.preferences else ''

        # Bảo mật PII: Làm mờ CCCD đối với các vai trò không cần thiết (buồng phòng, kỹ thuật...)
        request = self.context.get('request')
        viewer = getattr(request, 'user', None) if request else None
        if viewer and viewer.is_authenticated:
            is_privileged = (
                viewer.is_superuser or 
                getattr(viewer, 'role', '') in ['admin', 'owner', 'manager', 'receptionist'] or
                viewer.id == instance.id
            )
            if not is_privileged and id_card and len(id_card) > 6:
                id_card = f"{id_card[:4]}****{id_card[-2:]}"
        elif id_card and len(id_card) > 6:
            id_card = f"{id_card[:4]}****{id_card[-2:]}"

        data['id_type'] = profile.id_type if profile and profile.id_type else 'CCCD'
        data['id_card_number'] = id_card
        data['identity_card'] = id_card
        data['date_of_birth'] = profile.date_of_birth.strftime('%Y-%m-%d') if (profile and profile.date_of_birth) else None
        data['gender'] = profile.gender if profile and profile.gender else 'Nam'
        data['nationality'] = profile.nationality if profile and profile.nationality else 'Việt Nam'
        data['preferences'] = prefs
        return data


class UserProfileSerializer(serializers.ModelSerializer):
    """
    Serializer chuyên biệt cho trang Hồ sơ cá nhân (Khách hàng & Nhân sự)
    - Editable: first_name, last_name, phone_number, email, avatar, address, id_card_number, preferences
    - Read-only: role, role_display, department, employee_code, position, shift, hire_date
    """
    full_name = serializers.SerializerMethodField()
    role_display = serializers.CharField(source='get_role_display', read_only=True)
    department = serializers.SerializerMethodField()
    employee_code = serializers.SerializerMethodField()
    position = serializers.SerializerMethodField()
    shift = serializers.SerializerMethodField()
    hire_date = serializers.SerializerMethodField()
    avatar = serializers.ImageField(required=False, allow_null=True)
    guest_profile = GuestProfileSerializer(read_only=True)
    employee_profile = EmployeeProfileSerializer(read_only=True)
    current_tier = MembershipTierSerializer(read_only=True)
    next_tier_info = serializers.SerializerMethodField()
    permissions = serializers.SerializerMethodField()
    id_type = serializers.CharField(write_only=True, required=False, allow_blank=True, allow_null=True)
    id_card_number = serializers.CharField(write_only=True, required=False, allow_blank=True, allow_null=True)
    identity_card = serializers.CharField(write_only=True, required=False, allow_blank=True, allow_null=True)
    date_of_birth = serializers.DateField(write_only=True, required=False, allow_null=True)
    gender = serializers.CharField(write_only=True, required=False, allow_blank=True, allow_null=True)
    nationality = serializers.CharField(write_only=True, required=False, allow_blank=True, allow_null=True)
    preferences = serializers.CharField(write_only=True, required=False, allow_blank=True, allow_null=True)

    class Meta:
        model = User
        fields = (
            'id',
            'username',
            'email',
            'first_name',
            'last_name',
            'full_name',
            'phone_number',
            'role',
            'role_display',
            'department',
            'employee_code',
            'position',
            'shift',
            'hire_date',
            'address',
            'avatar',
            'total_points',
            'current_tier',
            'next_tier_info',
            'guest_profile',
            'employee_profile',
            'permissions',
            'is_staff',
            'is_superuser',
            'id_type',
            'id_card_number',
            'identity_card',
            'date_of_birth',
            'gender',
            'nationality',
            'preferences',
        )
        read_only_fields = (
            'id',
            'username',
            'role',
            'role_display',
            'department',
            'employee_code',
            'position',
            'shift',
            'hire_date',
            'total_points',
            'current_tier',
            'guest_profile',
            'employee_profile',
            'is_staff',
            'is_superuser',
        )

    def get_full_name(self, obj):
        name = f"{obj.first_name} {obj.last_name}".strip()
        return name if name else obj.username

    def get_permissions(self, obj):
        if obj.is_superuser or obj.role in ['admin', 'owner']:
            return {'*': {'read': True, 'create': True, 'update': True, 'delete': True}}
        try:
            from .views import load_role_matrix
            matrix = load_role_matrix()
            if obj.role in matrix:
                return matrix[obj.role]
        except Exception:
            pass
        return None

    def get_next_tier_info(self, obj):
        return get_user_next_tier_info(obj)

    def get_department(self, obj):
        if hasattr(obj, 'employee_profile') and obj.employee_profile:
            return obj.employee_profile.department
        return None

    def get_employee_code(self, obj):
        if hasattr(obj, 'employee_profile') and obj.employee_profile:
            return obj.employee_profile.employee_code
        return None

    def get_position(self, obj):
        if hasattr(obj, 'employee_profile') and obj.employee_profile:
            return obj.employee_profile.position
        return None

    def get_shift(self, obj):
        if hasattr(obj, 'employee_profile') and obj.employee_profile:
            return obj.employee_profile.shift
        return None

    def get_hire_date(self, obj):
        if hasattr(obj, 'employee_profile') and obj.employee_profile:
            return obj.employee_profile.hire_date
        return None

    def to_representation(self, instance):
        data = super().to_representation(instance)
        profile = getattr(instance, 'guest_profile', None)
        id_card = profile.id_card_number if profile and profile.id_card_number else ''
        prefs = profile.preferences if profile and profile.preferences else ''
        data['id_type'] = profile.id_type if profile and profile.id_type else 'CCCD'
        data['id_card_number'] = id_card
        data['identity_card'] = id_card
        data['date_of_birth'] = profile.date_of_birth.strftime('%Y-%m-%d') if (profile and profile.date_of_birth) else None
        data['gender'] = profile.gender if profile and profile.gender else 'Nam'
        data['nationality'] = profile.nationality if profile and profile.nationality else 'Việt Nam'
        data['preferences'] = prefs
        return data

    def validate_email(self, value):
        if not value:
            return value
        email = value.strip().lower()
        user = self.instance
        if user and User.objects.filter(email__iexact=email).exclude(pk=user.pk).exists():
            raise serializers.ValidationError("Địa chỉ email này đã được liên kết với một tài khoản khác.")
        return email

    def validate_phone_number(self, value):
        if not value:
            return value
        phone = re.sub(r'[\s\-\.]', '', str(value).strip())
        if not re.match(r'^(0|\+84)[0-9]{9,10}$', phone):
            raise serializers.ValidationError("Số điện thoại không hợp lệ (Vui lòng nhập đúng định dạng Việt Nam).")
        user = self.instance
        if user and User.objects.filter(phone_number=phone).exclude(pk=user.pk).exists():
            raise serializers.ValidationError("Số điện thoại này đã được liên kết với một tài khoản khác.")
        return phone

    def update(self, instance, validated_data):
        request = self.context.get('request')

        # Hỗ trợ tách Họ & Tên nếu client gửi full_name
        if request and 'full_name' in request.data:
            full_name = str(request.data.get('full_name', '')).strip()
            if full_name and not ('first_name' in validated_data or 'last_name' in validated_data):
                parts = full_name.split()
                if len(parts) > 1:
                    instance.first_name = " ".join(parts[:-1])
                    instance.last_name = parts[-1]
                else:
                    instance.first_name = full_name
                    instance.last_name = ""

        if 'first_name' in validated_data:
            instance.first_name = validated_data['first_name']
        if 'last_name' in validated_data:
            instance.last_name = validated_data['last_name']
        if 'phone_number' in validated_data:
            instance.phone_number = validated_data['phone_number']
        if 'email' in validated_data and validated_data['email']:
            instance.email = validated_data['email']
        if 'address' in validated_data:
            instance.address = validated_data['address']

        # Xử lý cập nhật Avatar ảnh đại diện
        if 'avatar' in validated_data:
            new_avatar = validated_data['avatar']
            if new_avatar:
                instance.avatar = new_avatar

        # Xóa avatar nếu có cờ remove_avatar
        if request and str(request.data.get('remove_avatar', '')).lower() in ['true', '1']:
            if instance.avatar:
                instance.avatar.delete(save=False)
            instance.avatar = None

        instance.save()

        # Cập nhật thông tin GuestProfile (CCCD / Passport, sở thích, ngày sinh, giới tính, quốc tịch)
        id_type = validated_data.pop('id_type', None)
        id_card = validated_data.pop('id_card_number', None)
        if id_card is None:
            id_card = validated_data.pop('identity_card', None)
        dob = validated_data.pop('date_of_birth', None)
        gender = validated_data.pop('gender', None)
        nationality = validated_data.pop('nationality', None)
        prefs = validated_data.pop('preferences', None)

        if request:
            if id_type is None and 'id_type' in request.data:
                id_type = request.data.get('id_type')
            if id_card is None:
                if 'id_card_number' in request.data:
                    id_card = request.data.get('id_card_number')
                elif 'identity_card' in request.data:
                    id_card = request.data.get('identity_card')
            if dob is None and 'date_of_birth' in request.data:
                dob = request.data.get('date_of_birth')
            if gender is None and 'gender' in request.data:
                gender = request.data.get('gender')
            if nationality is None and 'nationality' in request.data:
                nationality = request.data.get('nationality')
            if prefs is None and 'preferences' in request.data:
                prefs = request.data.get('preferences')

        has_guest_updates = any(x is not None for x in [id_type, id_card, dob, gender, nationality, prefs])
        if has_guest_updates:
            guest_profile, _ = GuestProfile.objects.get_or_create(user=instance)
            if id_type is not None:
                guest_profile.id_type = str(id_type).strip() or 'CCCD'
            if id_card is not None:
                guest_profile.id_card_number = str(id_card).strip()
            if dob is not None:
                guest_profile.date_of_birth = dob or None
            if gender is not None:
                guest_profile.gender = str(gender).strip() or 'Nam'
            if nationality is not None:
                guest_profile.nationality = str(nationality).strip() or 'Việt Nam'
            if prefs is not None:
                guest_profile.preferences = str(prefs).strip()
            guest_profile.save()
            instance.guest_profile = guest_profile

        return instance


class RegisterSerializer(serializers.Serializer):
    fullName = serializers.CharField(max_length=150, required=True)
    phone = serializers.CharField(max_length=20, required=True)
    email = serializers.EmailField(required=True)
    password = serializers.CharField(min_length=6, write_only=True, required=True)

    def validate_email(self, value):
        email = value.strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError("Địa chỉ email này đã được đăng ký tài khoản.")
        return email

    def validate_phone(self, value):
        phone = re.sub(r'[\s\-\.]', '', value.strip())
        if not re.match(r'^(0|\+84)[0-9]{9,10}$', phone):
            raise serializers.ValidationError("Số điện thoại không hợp lệ (Vui lòng nhập đúng số điện thoại Việt Nam).")
        if User.objects.filter(phone_number=phone).exists():
            raise serializers.ValidationError("Số điện thoại này đã được liên kết với một tài khoản khác.")
        return phone

    def create(self, validated_data):
        full_name = validated_data['fullName'].strip()
        phone = validated_data['phone']
        email = validated_data['email']
        password = validated_data['password']

        # Tách Họ và Tên
        parts = full_name.split()
        if len(parts) > 1:
            first_name = " ".join(parts[:-1])
            last_name = parts[-1]
        else:
            first_name = full_name
            last_name = ""

        # Tạo username duy nhất từ email hoặc phone
        base_username = email.split('@')[0]
        # Xóa các ký tự đặc biệt khỏi username
        base_username = re.sub(r'[^a-zA-Z0-9_]', '', base_username) or f"user_{phone[-4:]}"
        username = base_username
        counter = 1
        while User.objects.filter(username=username).exists():
            username = f"{base_username}_{counter}"
            counter += 1

        user = User(
            username=username,
            email=email,
            phone_number=phone,
            first_name=first_name,
            last_name=last_name,
            role='guest',
        )
        user.set_password(password)
        user.save()

        # Tạo hồ sơ khách hàng mặc định
        GuestProfile.objects.create(
            user=user,
            vip_tier='Silver',
            loyalty_points=0
        )

        return user


class LoginSerializer(serializers.Serializer):
    identifier = serializers.CharField(required=False, allow_blank=True)
    username = serializers.CharField(required=False, allow_blank=True)
    password = serializers.CharField(required=True, write_only=True)

    def validate(self, attrs):
        identifier = (attrs.get('identifier') or attrs.get('username') or '').strip()
        password = attrs.get('password', '')

        if not identifier or not password:
            raise serializers.ValidationError("Vui lòng điền đầy đủ thông tin tài khoản và mật khẩu.")

        # Chuẩn hóa phone nếu là số điện thoại
        clean_phone = re.sub(r'[\s\-\.]', '', identifier)

        # Tìm user theo email, số điện thoại hoặc username
        user = User.objects.filter(
            Q(email__iexact=identifier) |
            Q(phone_number=clean_phone) |
            Q(phone_number=identifier) |
            Q(username__iexact=identifier)
        ).first()

        if not user:
            raise serializers.ValidationError("Tài khoản (Email hoặc Số điện thoại) không tồn tại trên hệ thống.")

        if not user.check_password(password):
            raise serializers.ValidationError("Mật khẩu không chính xác. Vui lòng kiểm tra lại.")

        if not user.is_active:
            raise serializers.ValidationError("Tài khoản của quý khách hiện đang bị tạm khóa.")

        attrs['user'] = user
        return attrs


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(required=True, write_only=True)
    new_password = serializers.CharField(min_length=6, required=True, write_only=True)
    confirm_password = serializers.CharField(min_length=6, required=True, write_only=True)

    def validate_old_password(self, value):
        user = self.context['request'].user
        if not user.check_password(value):
            raise serializers.ValidationError("Mật khẩu hiện tại không chính xác.")
        return value

    def validate(self, attrs):
        old_password = attrs.get('old_password')
        new_password = attrs.get('new_password')
        confirm_password = attrs.get('confirm_password')

        if new_password != confirm_password:
            raise serializers.ValidationError({"confirm_password": "Mật khẩu xác nhận không trùng khớp với mật khẩu mới."})

        if old_password == new_password:
            raise serializers.ValidationError({"new_password": "Mật khẩu mới không được trùng với mật khẩu hiện tại."})

        return attrs

    def save(self, **kwargs):
        user = self.context['request'].user
        user.set_password(self.validated_data['new_password'])
        user.save()
        return user


class ForgotPasswordSerializer(serializers.Serializer):
    email = serializers.EmailField(
        required=True,
        error_messages={
            'required': 'Vui lòng cung cấp địa chỉ email.',
            'invalid': 'Địa chỉ email không đúng định dạng.'
        }
    )

    def validate_email(self, value):
        return value.strip().lower()


class ResetPasswordConfirmSerializer(serializers.Serializer):
    email = serializers.EmailField(required=True)
    otp_code = serializers.CharField(
        required=True,
        min_length=6,
        max_length=6,
        error_messages={
            'required': 'Vui lòng nhập mã xác thực OTP 6 chữ số.',
            'min_length': 'Mã OTP phải có đúng 6 chữ số.',
            'max_length': 'Mã OTP phải có đúng 6 chữ số.'
        }
    )
    new_password = serializers.CharField(
        min_length=6,
        required=True,
        write_only=True,
        error_messages={
            'required': 'Vui lòng nhập mật khẩu mới.',
            'min_length': 'Mật khẩu mới phải có tối thiểu 6 ký tự.'
        }
    )
    confirm_password = serializers.CharField(
        min_length=6,
        required=True,
        write_only=True,
        error_messages={
            'required': 'Vui lòng xác nhận mật khẩu mới.'
        }
    )

    def validate_email(self, value):
        return value.strip().lower()

    def validate_otp_code(self, value):
        clean_code = value.strip()
        if not clean_code.isdigit() or len(clean_code) != 6:
            raise serializers.ValidationError("Mã xác thực OTP phải là 6 chữ số.")
        return clean_code

    def validate(self, attrs):
        new_password = attrs.get('new_password')
        confirm_password = attrs.get('confirm_password')

        if new_password != confirm_password:
            raise serializers.ValidationError({"confirm_password": "Mật khẩu xác nhận không trùng khớp với mật khẩu mới."})

        return attrs


class UpdateProfileSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(required=False, allow_blank=True)
    id_card_number = serializers.CharField(required=False, allow_blank=True)
    preferences = serializers.CharField(required=False, allow_blank=True)
    remove_avatar = serializers.BooleanField(required=False, default=False)

    class Meta:
        model = User
        fields = (
            'full_name',
            'email',
            'phone_number',
            'address',
            'avatar',
            'remove_avatar',
            'id_card_number',
            'preferences',
        )

    def validate_email(self, value):
        user = self.instance
        if not value:
            return value
        email = value.strip().lower()
        if User.objects.filter(email__iexact=email).exclude(pk=user.pk).exists():
            raise serializers.ValidationError("Địa chỉ email này đã được sử dụng bởi tài khoản khác.")
        return email

    def validate_phone_number(self, value):
        if not value:
            return value
        user = self.instance
        phone = re.sub(r'[\s\-\.]', '', value.strip())
        if not re.match(r'^(0|\+84)[0-9]{9,10}$', phone):
            raise serializers.ValidationError("Số điện thoại không hợp lệ (Vui lòng nhập đúng số điện thoại Việt Nam).")
        if User.objects.filter(phone_number=phone).exclude(pk=user.pk).exists():
            raise serializers.ValidationError("Số điện thoại này đã được liên kết với một tài khoản khác.")
        return phone

    def update(self, instance, validated_data):
        full_name = validated_data.pop('full_name', None)
        id_card_number = validated_data.pop('id_card_number', None)
        preferences = validated_data.pop('preferences', None)
        remove_avatar = validated_data.pop('remove_avatar', False)

        if full_name is not None:
            parts = full_name.strip().split()
            if len(parts) > 1:
                instance.first_name = " ".join(parts[:-1])
                instance.last_name = parts[-1]
            elif len(parts) == 1:
                instance.first_name = parts[0]
                instance.last_name = ""

        if remove_avatar:
            if instance.avatar:
                instance.avatar.delete(save=False)
            instance.avatar = None
        elif 'avatar' in validated_data and validated_data['avatar']:
            instance.avatar = validated_data['avatar']

        if 'email' in validated_data:
            instance.email = validated_data['email']
        if 'phone_number' in validated_data:
            instance.phone_number = validated_data['phone_number']
        if 'address' in validated_data:
            instance.address = validated_data['address']

        instance.save()

        # Cập nhật hoặc tạo GuestProfile
        guest_profile, _ = GuestProfile.objects.get_or_create(user=instance)
        if id_card_number is not None:
            guest_profile.id_card_number = id_card_number
        if preferences is not None:
            guest_profile.preferences = preferences
        guest_profile.save()

        return instance


# =========================================================================
# PHÂN HỆ QUẢN TRỊ ADMIN: QUẢN LÝ KHÁCH HÀNG & NHÂN SỰ
# =========================================================================

class AdminGuestSerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()
    guest_profile = GuestProfileSerializer(read_only=True)
    current_tier = MembershipTierSerializer(read_only=True)
    total_bookings = serializers.SerializerMethodField()
    total_spent = serializers.SerializerMethodField()
    has_usable_password = serializers.SerializerMethodField()
    is_auto_created = serializers.SerializerMethodField()
    guest_type = serializers.SerializerMethodField()
    guest_type_display = serializers.SerializerMethodField()
    display_email = serializers.SerializerMethodField()
    has_real_email = serializers.SerializerMethodField()
    id_type = serializers.CharField(write_only=True, required=False, allow_blank=True)
    id_card_number = serializers.CharField(write_only=True, required=False, allow_blank=True)
    date_of_birth = serializers.DateField(write_only=True, required=False, allow_null=True)
    gender = serializers.CharField(write_only=True, required=False, allow_blank=True)
    nationality = serializers.CharField(write_only=True, required=False, allow_blank=True)
    vip_tier = serializers.CharField(write_only=True, required=False, allow_blank=True)
    loyalty_points = serializers.IntegerField(write_only=True, required=False)
    preferences = serializers.CharField(write_only=True, required=False, allow_blank=True)
    new_password = serializers.CharField(write_only=True, required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = User
        fields = (
            'id',
            'username',
            'email',
            'first_name',
            'last_name',
            'full_name',
            'phone_number',
            'address',
            'avatar',
            'role',
            'is_active',
            'total_points',
            'current_tier',
            'date_joined',
            'last_login',
            'guest_profile',
            'total_bookings',
            'total_spent',
            'has_usable_password',
            'is_auto_created',
            'guest_type',
            'guest_type_display',
            'display_email',
            'has_real_email',
            'id_type',
            'id_card_number',
            'date_of_birth',
            'gender',
            'nationality',
            'vip_tier',
            'loyalty_points',
            'preferences',
            'new_password',
            'password',
        )
        read_only_fields = ('id', 'role', 'date_joined', 'last_login')

    def get_has_usable_password(self, obj):
        return obj.has_usable_password()

    def get_is_auto_created(self, obj):
        uname = (obj.username or '').lower()
        email = (obj.email or '').lower()
        return uname.startswith('walkin_') or email.endswith('.local') or not obj.has_usable_password()

    def get_guest_type(self, obj):
        uname = (obj.username or '').lower()
        email = (obj.email or '').lower()
        if uname.startswith('walkin_') or email.endswith('@walkin.hotel.local') or not obj.has_usable_password():
            return 'walkin'
        return 'member'

    def get_guest_type_display(self, obj):
        if self.get_guest_type(obj) == 'walkin':
            return 'Khách vãng lai (Tại quầy)'
        return 'Thành viên Web'

    def get_display_email(self, obj):
        email = obj.email or ''
        return '' if email.lower().endswith('.local') else email

    def get_has_real_email(self, obj):
        email = (obj.email or '').lower()
        return bool(email and not email.endswith('.local'))

    def get_full_name(self, obj):
        name = f"{obj.first_name} {obj.last_name}".strip()
        return name if name else obj.username

    def get_total_bookings(self, obj):
        if hasattr(obj, 'annotated_total_bookings') and obj.annotated_total_bookings is not None:
            return obj.annotated_total_bookings
        try:
            from ..bookings.models import Booking
            return Booking.objects.filter(guest=obj).count()
        except Exception:
            return 0

    def get_total_spent(self, obj):
        if hasattr(obj, 'annotated_total_spent') and obj.annotated_total_spent is not None:
            return float(obj.annotated_total_spent)
        try:
            from ..bookings.models import Booking
            from django.db.models import Sum
            val = Booking.objects.filter(
                guest=obj,
                status__in=['confirmed', 'checked_in', 'checked_out', 'completed']
            ).aggregate(total=Sum('total_amount'))['total']
            return float(val) if val else 0.0
        except Exception:
            return 0.0

    def update(self, instance, validated_data):
        from rest_framework.exceptions import PermissionDenied

        request = self.context.get('request')
        actor = getattr(request, 'user', None) if request else None
        can_manage_sensitive = bool(
            actor and actor.is_authenticated and (
                actor.is_superuser or getattr(actor, 'role', '') in ['admin', 'owner', 'manager']
            )
        )

        id_type = validated_data.pop('id_type', None)
        id_card = validated_data.pop('id_card_number', None)
        dob = validated_data.pop('date_of_birth', None)
        gender = validated_data.pop('gender', None)
        nationality = validated_data.pop('nationality', None)
        vip_tier = validated_data.pop('vip_tier', None)
        points = validated_data.pop('loyalty_points', None)
        prefs = validated_data.pop('preferences', None)
        new_pwd = validated_data.pop('new_password', None) or validated_data.pop('password', None)

        # Chặn nhân viên không đủ quyền (như Lễ tân) tự cấp điểm thưởng, đổi hạng VIP hoặc đặt lại mật khẩu khách
        if not can_manage_sensitive:
            if new_pwd and str(new_pwd).strip():
                raise PermissionDenied('Chỉ Quản lý hoặc Quản trị viên mới có quyền đặt lại mật khẩu của khách hàng.')

            current_pts = int(getattr(instance, 'total_points', 0) or 0)
            req_total_pts = validated_data.pop('total_points', None)
            if (points is not None and int(points) != current_pts) or (
                req_total_pts is not None and int(req_total_pts) != current_pts
            ):
                raise PermissionDenied('Chỉ Quản lý hoặc Quản trị viên mới có quyền điều chỉnh điểm tích lũy của khách hàng.')
            points = None

            validated_data.pop('current_tier', None)
            if vip_tier is not None:
                clean_req_tier = str(vip_tier).strip().lower()
                existing_profile = getattr(instance, 'guest_profile', None)
                existing_tier_names = {
                    str(getattr(existing_profile, 'vip_tier', '') or '').strip().lower(),
                    str(getattr(getattr(instance, 'current_tier', None), 'name', '') or '').strip().lower(),
                    str(getattr(getattr(instance, 'current_tier', None), 'code', '') or '').strip().lower(),
                }
                existing_tier_names.discard('')
                if clean_req_tier and clean_req_tier not in existing_tier_names:
                    raise PermissionDenied('Chỉ Quản lý hoặc Quản trị viên mới có quyền thay đổi hạng thành viên VIP của khách hàng.')
                vip_tier = None

        full_name = validated_data.pop('full_name', None)
        if full_name:
            parts = full_name.strip().split()
            if len(parts) > 1:
                instance.first_name = " ".join(parts[:-1])
                instance.last_name = parts[-1]
            else:
                instance.first_name = parts[0]
                instance.last_name = ""

        # Cập nhật mật khẩu mới nếu được cung cấp
        if new_pwd and str(new_pwd).strip():
            pwd_clean = str(new_pwd).strip()
            if len(pwd_clean) < 6:
                raise serializers.ValidationError({'new_password': 'Mật khẩu phải có ít nhất 6 ký tự.'})
            instance.set_password(pwd_clean)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        profile, _ = GuestProfile.objects.get_or_create(user=instance)
        if id_type is not None:
            profile.id_type = id_type
        if id_card is not None:
            profile.id_card_number = id_card
        if dob is not None:
            profile.date_of_birth = dob or None
        if gender is not None:
            profile.gender = gender
        if nationality is not None:
            profile.nationality = nationality
        if vip_tier is not None:
            clean_tier = str(vip_tier).strip()
            tier_obj = MembershipTier.objects.filter(
                Q(code__iexact=clean_tier) | Q(name__icontains=clean_tier)
            ).first()
            if tier_obj:
                instance.current_tier = tier_obj
                instance.save(update_fields=['current_tier'])
                profile.vip_tier = tier_obj.name
            else:
                profile.vip_tier = clean_tier
        if points is not None:
            profile.loyalty_points = points
            instance.total_points = points
            instance.save(update_fields=['total_points'])
        if prefs is not None:
            profile.preferences = prefs
        profile.save()

        return instance

    def to_representation(self, instance):
        data = super().to_representation(instance)
        profile = getattr(instance, 'guest_profile', None)
        id_card = profile.id_card_number if profile and profile.id_card_number else ''
        prefs = profile.preferences if profile and profile.preferences else ''

        data['id_type'] = profile.id_type if profile and profile.id_type else 'CCCD'
        data['id_card_number'] = id_card
        data['identity_card'] = id_card
        data['date_of_birth'] = profile.date_of_birth.strftime('%Y-%m-%d') if (profile and profile.date_of_birth) else None
        data['gender'] = profile.gender if profile and profile.gender else 'Nam'
        data['nationality'] = profile.nationality if profile and profile.nationality else 'Việt Nam'
        data['preferences'] = prefs
        data['vip_tier'] = profile.vip_tier if profile else 'Bronze'
        data['loyalty_points'] = getattr(instance, 'total_points', 0)
        return data


class AdminEmployeeSerializer(serializers.ModelSerializer):
    username = serializers.CharField(required=False, allow_blank=True)
    full_name = serializers.SerializerMethodField()
    employee_profile = EmployeeProfileSerializer(read_only=True)
    password = serializers.CharField(write_only=True, required=False, min_length=6)
    role_display = serializers.CharField(source='get_role_display', read_only=True)

    employee_code = serializers.CharField(write_only=True, required=False, allow_blank=True)
    department = serializers.CharField(write_only=True, required=False, allow_blank=True)
    position = serializers.CharField(write_only=True, required=False, allow_blank=True)
    shift = serializers.CharField(write_only=True, required=False, allow_blank=True)
    base_salary = serializers.DecimalField(write_only=True, required=False, max_digits=12, decimal_places=0, allow_null=True)
    hire_date = serializers.DateField(write_only=True, required=False, allow_null=True)

    def to_internal_value(self, data):
        data = data.copy() if hasattr(data, 'copy') else dict(data)

        # 1. Tự động chuẩn hóa họ tên: tách fullName / full_name thành first_name, last_name
        full_name_input = data.pop('fullName', None) or data.pop('full_name', None) or ''
        if full_name_input and not (data.get('first_name') and data.get('last_name')):
            parts = str(full_name_input).strip().split()
            if len(parts) > 1:
                data['first_name'] = " ".join(parts[:-1])
                data['last_name'] = parts[-1]
            elif parts:
                data['first_name'] = parts[0]
                data['last_name'] = ""

        # 2. Chuẩn hóa số điện thoại: phone -> phone_number
        phone_input = data.pop('phone', None)
        if phone_input and not data.get('phone_number'):
            data['phone_number'] = str(phone_input).strip()

        # 3. Tự động sinh username nếu frontend không truyền lên
        if not data.get('username'):
            email = str(data.get('email', '')).strip()
            emp_code = str(data.get('employee_code', '')).strip()
            base_uname = ''
            if email and '@' in email:
                base_uname = email.split('@')[0]
            elif emp_code:
                base_uname = emp_code.lower()
            elif data.get('last_name'):
                base_uname = f"{data.get('first_name', '')}_{data.get('last_name', '')}".lower()

            clean_uname = re.sub(r'[^a-zA-Z0-9_]', '', base_uname) or 'employee'
            uname = clean_uname
            counter = 1
            while User.objects.filter(username=uname).exists():
                uname = f"{clean_uname}_{counter}"
                counter += 1
            data['username'] = uname

        return super().to_internal_value(data)

    class Meta:
        model = User
        fields = (
            'id',
            'username',
            'email',
            'first_name',
            'last_name',
            'full_name',
            'phone_number',
            'role',
            'role_display',
            'address',
            'avatar',
            'is_active',
            'is_staff',
            'date_joined',
            'last_login',
            'password',
            'employee_profile',
            'employee_code',
            'department',
            'position',
            'shift',
            'base_salary',
            'hire_date',
        )
        read_only_fields = ('id', 'date_joined', 'last_login')

    def get_full_name(self, obj):
        name = f"{obj.first_name} {obj.last_name}".strip()
        return name if name else obj.username

    def create(self, validated_data):
        password = validated_data.pop('password', 'Password123')
        code = validated_data.pop('employee_code', '')
        dept = validated_data.pop('department', 'Lễ Tân & Tiền Sảnh')
        pos = validated_data.pop('position', 'Nhân viên')
        shift = validated_data.pop('shift', 'Ca Sáng (06:00 - 14:00)')
        salary = validated_data.pop('base_salary', 10000000)
        hire = validated_data.pop('hire_date', None)

        user = User(**validated_data)
        user.set_password(password)
        if user.role != 'guest':
            user.is_staff = True
        user.save()

        if not code:
            code = f"NV{user.id:04d}"

        EmployeeProfile.objects.create(
            user=user,
            employee_code=code,
            department=dept or 'Lễ Tân & Tiền Sảnh',
            position=pos or 'Nhân viên',
            shift=shift or 'Ca Sáng (06:00 - 14:00)',
            base_salary=salary or 10000000,
            hire_date=hire
        )
        return user

    def update(self, instance, validated_data):
        password = validated_data.pop('password', None)
        code = validated_data.pop('employee_code', None)
        dept = validated_data.pop('department', None)
        pos = validated_data.pop('position', None)
        shift = validated_data.pop('shift', None)
        salary = validated_data.pop('base_salary', None)
        hire = validated_data.pop('hire_date', None)

        if password:
            instance.set_password(password)

        full_name = validated_data.pop('full_name', None)
        if full_name:
            parts = full_name.strip().split()
            if len(parts) > 1:
                instance.first_name = " ".join(parts[:-1])
                instance.last_name = parts[-1]
            else:
                instance.first_name = parts[0]
                instance.last_name = ""

        role = validated_data.get('role', instance.role)
        if role != 'guest':
            instance.is_staff = True
        else:
            instance.is_staff = False

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        profile, _ = EmployeeProfile.objects.get_or_create(
            user=instance,
            defaults={'employee_code': f"NV{instance.id:04d}", 'department': 'Lễ Tân & Tiền Sảnh'}
        )
        if code is not None and code.strip():
            profile.employee_code = code
        if dept is not None:
            profile.department = dept
        if pos is not None:
            profile.position = pos
        if shift is not None:
            profile.shift = shift
        if salary is not None:
            profile.base_salary = salary
        if hire is not None:
            profile.hire_date = hire
        profile.save()

        return instance


class AuditLogSerializer(serializers.ModelSerializer):
    """
    Serializer cho Nhật ký thao tác hệ thống (Audit Log)
    Cung cấp thông tin chi tiết người thực hiện (tên, vai trò, hiển thị vai trò)
    """
    MODULE_LABEL_MAP = {
        'BOOKING': 'Đặt phòng',
        'INVOICE': 'Hóa đơn & Thu ngân',
        'USER': 'Nhân sự & Người dùng',
        'ROOM': 'Buồng phòng',
        'SERVICE': 'Dịch vụ',
        'PROMOTION': 'Khuyến mãi',
        'SYSTEM': 'Cài đặt Hệ thống',
        'REVIEW': 'Đánh giá',
        'OTHER': 'Khác',
    }

    user_id = serializers.IntegerField(source='user.id', read_only=True)
    username = serializers.CharField(source='user.username', read_only=True)
    user_full_name = serializers.SerializerMethodField()
    user_avatar = serializers.SerializerMethodField()
    user_role = serializers.CharField(source='user.role', read_only=True)
    user_role_display = serializers.CharField(source='user.get_role_display', read_only=True)
    action_display = serializers.CharField(source='get_action_display', read_only=True)
    module_display = serializers.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = [
            'id',
            'user_id',
            'username',
            'user_full_name',
            'user_avatar',
            'user_role',
            'user_role_display',
            'action',
            'action_display',
            'module',
            'module_display',
            'description',
            'ip_address',
            'created_at',
        ]
        read_only_fields = fields

    def get_user_full_name(self, obj):
        if not obj.user:
            return "Hệ thống"
        # Hệ thống lưu Họ đệm ở first_name và Tên ở last_name (đồng nhất toàn bộ User/Employee serializers)
        full_name = f"{obj.user.first_name or ''} {obj.user.last_name or ''}".strip()
        return full_name if full_name else obj.user.username

    def get_user_avatar(self, obj):
        user = getattr(obj, 'user', None)
        avatar = getattr(user, 'avatar', None) if user else None
        if not avatar:
            return None
        try:
            url = avatar.url
        except Exception:
            return None
        request = self.context.get('request')
        if request:
            try:
                return request.build_absolute_uri(url)
            except Exception:
                pass
        return url

    def get_module_display(self, obj):
        module_code = (getattr(obj, 'module', '') or '').upper().strip()
        if module_code == 'OTHER' and 'đánh giá' in (getattr(obj, 'description', '') or '').lower():
            return 'Đánh giá'
        if module_code in self.MODULE_LABEL_MAP:
            return self.MODULE_LABEL_MAP[module_code]
        raw_display = obj.get_module_display() if hasattr(obj, 'get_module_display') else module_code
        if not raw_display or str(raw_display).upper() == 'OTHER':
            return 'Khác'
        return raw_display



