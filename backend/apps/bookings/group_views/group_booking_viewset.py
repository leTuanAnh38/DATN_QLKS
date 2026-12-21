"""GroupBookingViewSet: CRUD đơn đoàn, cọc, hủy; nghiệp vụ lưu trú ghép từ mixin."""
import uuid
from decimal import Decimal
from datetime import datetime
from django.utils import timezone
from django.db import transaction
from django.db.models import Q
from rest_framework import viewsets, status
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.decorators import action

from ..models import GroupBooking, CorporatePartner, Booking, BookingGuest, BookingExtraService, HotelSetting
from ...services.models import ServiceItem, ServiceRequest
from ...rooms.models import RoomCategory
from ...users.models import User, GuestProfile, log_action
from ...users.views import check_role_permission
from ...payments.models import Invoice, Payment
from ..serializers import GroupBookingSerializer
from ..cancel_policy import (
    get_group_cancel_eligibility,
    mark_group_cancel_request_approved,
    upsert_group_cancel_request,
)
from ..email_service import send_group_booking_email_async
from ...notifications.services import send_group_booking_notification
from core_project.pagination import StandardResultsSetPagination
from .group_stay_mixin import GroupBookingStayMixin
from ..views.helpers import expire_overdue_tentative_groups, build_active_inventory_q


class GroupBookingViewSet(GroupBookingStayMixin, viewsets.ModelViewSet):
    """
    API Quản lý Đơn Đặt Đoàn (Group Bookings / M.I.C.E / Multi-room):
    - GET /api/group-bookings/ : Xem danh sách các đoàn
    - POST /api/group-bookings/ : Tạo đơn đoàn mới (Web & Quầy Lễ tân)
    - GET /api/group-bookings/<id>/ : Chi tiết đơn đoàn kèm danh sách phòng
    - POST /api/group-bookings/<id>/check-in/ : Check-in đồng loạt toàn đoàn
    - POST /api/group-bookings/<id>/check-out/ : Check-out đồng loạt toàn đoàn & xuất hóa đơn VAT
    - POST /api/group-bookings/<id>/rooming-list/ : Cập nhật danh sách lưu trú Rooming List
    - POST /api/group-bookings/<id>/confirm-deposit/ : Xác nhận nhận tiền cọc
    """
    serializer_class = GroupBookingSerializer
    pagination_class = StandardResultsSetPagination


    def get_permissions(self):
        # Cho phép tạo đơn đoàn công khai từ Web Client, hủy đơn đoàn hoặc gửi yêu cầu hủy đoàn
        if self.action in ['create', 'cancel_group', 'request_cancel']:
            return [AllowAny()]
        return [IsAuthenticated()]


    def get_queryset(self):
        user = self.request.user
        if not user.is_authenticated:
            return GroupBooking.objects.none()

        # Tự động hủy các đơn đoàn chưa cọc đã quá thời hạn auto_cancel_minutes khi tải danh sách/chi tiết
        if getattr(self, 'action', None) in ['list', 'retrieve']:
            expire_overdue_tentative_groups()

        from django.db.models import Prefetch
        from ..serializers import optimize_booking_queryset
        qs = GroupBooking.objects.select_related('corporate_partner', 'master_invoice').prefetch_related(
            Prefetch('sub_bookings', queryset=optimize_booking_queryset(Booking.objects.all())),
            'payments'
        ).all().order_by('-created_at')

        # Phân quyền theo vai trò: chỉ nhân viên mới xem được toàn bộ đoàn; khách chỉ xem đoàn của chính mình
        is_staff_or_admin = bool(
            user.is_superuser or user.is_staff or getattr(user, 'role', '') not in ['', 'guest']
        )
        if not is_staff_or_admin:
            owner_q = Q(sub_bookings__guest=user)
            user_email = (user.email or '').strip()
            if user_email and not user_email.lower().endswith('.local'):
                owner_q |= Q(leader_email__iexact=user_email)
            user_phone = (getattr(user, 'phone_number', None) or '').strip()
            if user_phone:
                owner_q |= Q(leader_phone=user_phone)
            qs = qs.filter(owner_q).distinct()

        search = self.request.query_params.get('search', '').strip()
        if search:
            qs = qs.filter(
                Q(group_code__icontains=search) |
                Q(group_name__icontains=search) |
                Q(leader_name__icontains=search) |
                Q(leader_phone__icontains=search) |
                Q(corporate_partner__company_name__icontains=search)
            )

        status_param = self.request.query_params.get('status')
        if status_param and status_param != 'all':
            if status_param == 'completed':
                qs = qs.filter(status__in=['completed', 'checked_out'])
            else:
                qs = qs.filter(status=status_param)

        corporate_partner_id = self.request.query_params.get('corporate_partner_id') or self.request.query_params.get('corporate_partner')
        if corporate_partner_id:
            qs = qs.filter(corporate_partner_id=corporate_partner_id)

        return qs


    def update(self, request, *args, **kwargs):
        user = request.user
        is_staff = bool(user and user.is_authenticated and (user.is_superuser or user.is_staff or getattr(user, 'role', '') not in ['', 'guest']))
        if not (is_staff and (user.is_superuser or check_role_permission(user, 'bookings', 'update'))):
            return Response({
                'success': False,
                'message': 'Chỉ nhân viên có quyền quản lý đặt phòng mới được chỉnh sửa thông tin đơn đặt đoàn.'
            }, status=status.HTTP_403_FORBIDDEN)
        return super().update(request, *args, **kwargs)


    def partial_update(self, request, *args, **kwargs):
        user = request.user
        is_staff = bool(user and user.is_authenticated and (user.is_superuser or user.is_staff or getattr(user, 'role', '') not in ['', 'guest']))
        if not (is_staff and (user.is_superuser or check_role_permission(user, 'bookings', 'update'))):
            return Response({
                'success': False,
                'message': 'Chỉ nhân viên có quyền quản lý đặt phòng mới được chỉnh sửa thông tin đơn đặt đoàn.'
            }, status=status.HTTP_403_FORBIDDEN)
        return super().partial_update(request, *args, **kwargs)


    def destroy(self, request, *args, **kwargs):
        user = request.user
        user_role = getattr(user, 'role', '')
        can_delete = bool(
            user and user.is_authenticated and (
                user.is_superuser
                or user_role in ['admin', 'owner', 'manager']
                or (user_role not in ['', 'guest'] and check_role_permission(user, 'bookings', 'delete'))
            )
        )
        if not can_delete:
            return Response({
                'success': False,
                'message': 'Chỉ Quản lý hoặc Quản trị viên có quyền mới được xóa đơn đặt đoàn.'
            }, status=status.HTTP_403_FORBIDDEN)
        return super().destroy(request, *args, **kwargs)


    def create(self, request, *args, **kwargs):
        """
        Tạo Đơn Đặt Đoàn Master kèm danh sách các phòng con (Multi-room Booking).
        Hỗ trợ tạo từ cả Web Client (khách đặt đoàn online) lẫn Lễ tân tại quầy.
        """
        user = request.user
        # Nếu là nhân viên nội bộ đăng nhập thao tác (không phải khách đặt online), bắt buộc phải có quyền 'create' module bookings
        if user and user.is_authenticated and getattr(user, 'role', '') not in ['', 'guest']:
            if not (user.is_superuser or check_role_permission(user, 'bookings', 'create')):
                return Response({
                    'success': False,
                    'message': 'Tài khoản của bạn không có quyền tạo đơn đặt phòng theo đoàn (Yêu cầu quyền Tạo đơn đặt phòng).'
                }, status=status.HTTP_403_FORBIDDEN)

        data = request.data
        group_name = str(data.get('group_name') or '').strip()
        leader_name = str(data.get('leader_name') or '').strip()
        leader_phone = str(data.get('leader_phone') or '').strip()
        leader_email = str(data.get('leader_email') or '').strip()
        identity_card = str(data.get('identity_card') or '').strip()
        check_in_str = data.get('check_in_date')
        check_out_str = data.get('check_out_date')
        corporate_code = str(data.get('corporate_code') or '').strip()
        partner_id = data.get('corporate_partner_id') or data.get('corporate_partner')
        rooms_data = data.get('rooms', []) # Danh sách [{ category_id: 1, quantity: 2 }, ...]
        note = str(data.get('note') or '').strip()
        internal_note = str(data.get('internal_note') or '').strip()

        # Thông tin xuất hóa đơn VAT công ty
        is_company_invoice = bool(data.get('is_company_invoice', False))
        company_name = str(data.get('company_name') or '').strip()
        company_tax_code = str(data.get('company_tax_code') or '').strip()
        company_address = str(data.get('company_address') or '').strip()
        invoice_recipient_email = str(data.get('invoice_recipient_email') or '').strip()

        # 1. Validate dữ liệu đầu vào bắt buộc
        if not group_name:
            group_name = f"Đoàn khách {leader_name}" if leader_name else "Đoàn khách đặt phòng"

        if not leader_name:
            return Response({'success': False, 'message': 'Vui lòng cung cấp Họ tên Trưởng đoàn / Người phụ trách.'}, status=status.HTTP_400_BAD_REQUEST)

        if not leader_phone:
            return Response({'success': False, 'message': 'Vui lòng cung cấp Số điện thoại người liên hệ.'}, status=status.HTTP_400_BAD_REQUEST)

        if identity_card:
            clean_id = ''.join(c for c in identity_card if c.isalnum())
            clean_phone = ''.join(c for c in leader_phone if c.isdigit())
            if clean_id and clean_id == clean_phone:
                return Response({'success': False, 'message': 'Số CCCD / Hộ chiếu không thể trùng với Số điện thoại.'}, status=status.HTTP_400_BAD_REQUEST)
            if len(identity_card) < 8 or len(identity_card) > 20:
                return Response({'success': False, 'message': 'Số CCCD / Hộ chiếu phải từ 8 đến 20 ký tự hợp lệ.'}, status=status.HTTP_400_BAD_REQUEST)

        if not check_in_str or not check_out_str:
            return Response({'success': False, 'message': 'Vui lòng chọn ngày Check-in và Check-out.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            check_in = datetime.strptime(str(check_in_str)[:10], '%Y-%m-%d').date()
            check_out = datetime.strptime(str(check_out_str)[:10], '%Y-%m-%d').date()
        except ValueError:
            return Response({'success': False, 'message': 'Định dạng ngày tháng không hợp lệ (YYYY-MM-DD).'}, status=status.HTTP_400_BAD_REQUEST)

        if check_out <= check_in:
            return Response({'success': False, 'message': 'Ngày trả phòng bắt buộc phải sau ngày nhận phòng.'}, status=status.HTTP_400_BAD_REQUEST)

        nights = max(1, (check_out - check_in).days)

        if not rooms_data or not isinstance(rooms_data, list) or len(rooms_data) == 0:
            return Response({'success': False, 'message': 'Vui lòng chọn ít nhất 1 phòng trong cơ cấu đoàn.'}, status=status.HTTP_400_BAD_REQUEST)

        # 2. Xác định Đối tác Doanh nghiệp & Chiết khấu Corporate
        partner = None
        if partner_id:
            partner = CorporatePartner.objects.filter(id=partner_id, is_active=True).first()
        elif corporate_code:
            partner = CorporatePartner.objects.filter(corporate_code__iexact=corporate_code, is_active=True).first()

        corporate_discount_percent = Decimal(str(partner.discount_percent or 0)) if partner else Decimal('0')

        # Tự động đồng bộ thông tin hóa đơn từ Đối tác Doanh nghiệp nếu có
        if partner:
            if not company_name:
                company_name = partner.company_name
            if not company_tax_code:
                company_tax_code = partner.tax_code
            if not company_address:
                company_address = partner.company_address
            if not invoice_recipient_email:
                invoice_recipient_email = partner.contact_email
            is_company_invoice = True

        # 3. Tạo / Gán User đại diện cho đoàn
        is_internal_staff = bool(
            user and 
            user.is_authenticated and 
            getattr(user, 'role', '') not in ['', 'guest']
        )
        create_account = bool(data.get('create_account', False)) if is_internal_staff else bool(data.get('create_account', True))

        leader_user = None
        is_client_user = (
            request.user and 
            request.user.is_authenticated and 
            getattr(request.user, 'role', 'guest') == 'guest'
        )
        if is_client_user:
            leader_user = request.user
        else:
            clean_phone = ''.join(c for c in str(leader_phone) if c.isdigit())
            normalized_phone = clean_phone[:15] if clean_phone else ''
            # Chỉ tìm trong nhóm tài khoản khách hàng (tuyệt đối không gắn vào tài khoản nhân sự/Admin)
            guest_qs = User.objects.filter(role='guest', is_staff=False, is_superuser=False)
            matched_user = None
            if leader_phone:
                matched_user = guest_qs.filter(phone_number=leader_phone).first()
            if not matched_user and normalized_phone:
                matched_user = guest_qs.filter(phone_number=normalized_phone).first()
            if not matched_user and leader_email:
                matched_user = guest_qs.filter(email__iexact=leader_email).first()

            # Bảo mật chống chiếm quyền tài khoản (Account Takeover):
            # - Request công khai chưa đăng nhập KHÔNG được gắn đơn hoặc sửa đổi tài khoản thành viên đã có mật khẩu.
            # - Tránh khớp lỏng chuỗi con 1 ký tự như 'a' trong 'nguyen van a'.
            is_same_person = False
            if matched_user:
                if not is_internal_staff and matched_user.has_usable_password():
                    matched_user = None
                else:
                    matched_name = ' '.join(matched_user.get_full_name().strip().lower().split())
                    current_name = ' '.join(leader_name.strip().lower().split())
                    if not matched_name:
                        is_same_person = True
                    elif matched_name == current_name:
                        is_same_person = True
                    elif is_internal_staff and len(current_name) >= 4 and len(matched_name) >= 4 and (matched_name in current_name or current_name in matched_name):
                        is_same_person = True

            if matched_user and is_same_person:
                leader_user = matched_user
                if create_account and not leader_user.is_active:
                    leader_user.is_active = True
                    leader_user.save(update_fields=['is_active'])
                # Tuyệt đối KHÔNG ghi đè email thật của tài khoản đã đăng ký; chỉ bổ sung email cho tài khoản vãng lai (.local) không có mật khẩu
                if leader_email:
                    curr_email = (leader_user.email or '').strip().lower()
                    is_placeholder_email = (not curr_email) or curr_email.endswith('.local')
                    if is_placeholder_email and not leader_user.has_usable_password():
                        conflict = User.objects.filter(email__iexact=leader_email).exclude(pk=leader_user.pk).exists()
                        if not conflict:
                            leader_user.email = leader_email
                            leader_user.save(update_fields=['email'])
            else:
                phone_already_used = bool(
                    (leader_phone and User.objects.filter(phone_number=leader_phone).exists()) or
                    (normalized_phone and User.objects.filter(phone_number=normalized_phone).exists())
                )
                email_conflict = User.objects.filter(email__iexact=leader_email).exists() if leader_email else False

                name_parts = leader_name.split()
                first_name = ' '.join(name_parts[:-1]) if len(name_parts) > 1 else leader_name
                last_name = name_parts[-1] if len(name_parts) > 1 else ''

                if create_account:
                    # 1. Khách muốn đăng ký tài khoản thành viên chính thức (Active User)
                    base_username = f"group_{clean_phone[-6:]}" if len(clean_phone) >= 6 else f"group_{uuid.uuid4().hex[:6]}"
                    username = base_username
                    counter = 1
                    while User.objects.filter(username=username).exists():
                        username = f"{base_username}_{counter}"
                        counter += 1

                    email_to_use = leader_email if (leader_email and not email_conflict) else f"{username}@group.hotel.local"
                    phone_to_save = None if phone_already_used else (normalized_phone or None)

                    leader_user = User.objects.create_user(
                        username=username,
                        email=email_to_use,
                        phone_number=phone_to_save,
                        first_name=first_name,
                        last_name=last_name,
                        role='guest',
                        is_active=True
                    )
                else:
                    # 2. Khách vãng lai thông thường (offline, không tạo tài khoản web)
                    unique_tag = uuid.uuid4().hex[:6]
                    username = f"walkin_group_{clean_phone[-6:]}_{unique_tag}" if len(clean_phone) >= 6 else f"walkin_group_{unique_tag}"
                    email_to_use = leader_email if (leader_email and not email_conflict) else f"{username}@walkin.hotel.local"
                    phone_to_save = None if phone_already_used else (normalized_phone or None)

                    leader_user = User.objects.create(
                        username=username,
                        email=email_to_use,
                        phone_number=phone_to_save,
                        first_name=first_name,
                        last_name=last_name,
                        role='guest',
                        is_active=True
                    )
                    leader_user.set_unusable_password()
                    leader_user.save(update_fields=['password'])

        if identity_card:
            profile, _ = GuestProfile.objects.get_or_create(user=leader_user)
            if not profile.id_card_number:
                profile.id_card_number = identity_card
                profile.save(update_fields=['id_card_number'])

        # Tự động hủy các đơn đoàn chưa cọc đã quá hạn auto_cancel_minutes để nhả quỹ phòng trước khi đặt mới
        expire_overdue_tentative_groups()

        # 4. Kiểm tra phòng trống và tính toán tổng tiền trong Transaction
        with transaction.atomic():
            total_rooms_count = 0
            total_group_amount = Decimal('0')
            sub_bookings_to_create = []

            # Phân tách danh sách khách lưu trú & dịch vụ (Rooming List) gửi lên theo từng hạng phòng (nếu có)
            rooming_list = data.get('rooming_list', [])
            rooming_by_cat = {}
            if isinstance(rooming_list, list):
                for item in rooming_list:
                    if not isinstance(item, dict):
                        continue
                    c_id = item.get('category_id')
                    try:
                        c_id = int(c_id)
                    except (ValueError, TypeError):
                        pass
                    if c_id not in rooming_by_cat:
                        rooming_by_cat[c_id] = []
                    rooming_by_cat[c_id].append(item)

            total_rooms_net_amount = Decimal('0')
            total_services_amount = Decimal('0')
            total_corp_discount = Decimal('0')
            active_inventory_q = build_active_inventory_q()
            today = timezone.localdate()
            allocated_by_cat = {}
            used_room_ids = set()

            for r_item in rooms_data:
                cat_id = r_item.get('category_id') or r_item.get('id')
                qty = int(r_item.get('quantity', 1))
                if qty <= 0:
                    continue

                category_obj = RoomCategory.objects.select_for_update().filter(pk=cat_id).first()
                if not category_obj:
                    return Response({
                        'success': False,
                        'message': f'Không tìm thấy hạng phòng có mã ID #{cat_id}.'
                    }, status=status.HTTP_404_NOT_FOUND)

                # Kiểm tra quỹ phòng trống (gồm cả đơn đoàn tentative đang giữ chỗ và số phòng đã cấp trong cùng request)
                total_cat_rooms = category_obj.rooms.exclude(status='maintenance').count()
                booked_cat_rooms = Booking.objects.filter(
                    category=category_obj,
                    check_in_date__lt=check_out,
                    check_out_date__gt=check_in
                ).filter(active_inventory_q).count()

                already_allocated = allocated_by_cat.get(category_obj.id, 0)
                available_cat_rooms = max(0, total_cat_rooms - booked_cat_rooms - already_allocated)
                if available_cat_rooms < qty:
                    return Response({
                        'success': False,
                        'message': f'Hạng phòng "{category_obj.name}" chỉ còn {available_cat_rooms} phòng trống, không đủ đáp ứng số lượng {qty} phòng theo yêu cầu của đoàn.'
                    }, status=status.HTTP_400_BAD_REQUEST)
                allocated_by_cat[category_obj.id] = already_allocated + qty

                # Đơn giá 1 phòng 1 đêm
                base_price = category_obj.promo_price or category_obj.base_price
                subtotal_per_room = Decimal(str(base_price * nights))

                # Áp dụng chiết khấu Corporate nếu có
                corp_discount_per_room = Decimal('0')
                if corporate_discount_percent > 0:
                    corp_discount_per_room = (subtotal_per_room * corporate_discount_percent) / Decimal('100')

                net_price_per_room = max(Decimal('0'), subtotal_per_room - corp_discount_per_room)

                # Chỉ lấy các phòng vật lý KHÔNG trùng ngày với bất kỳ đơn hoạt động nào trong [check_in, check_out)
                # và chưa được cấp cho dòng phòng trước đó trong cùng đoàn
                busy_room_ids = set(
                    Booking.objects.filter(
                        category=category_obj,
                        room__isnull=False,
                        check_in_date__lt=check_out,
                        check_out_date__gt=check_in
                    ).filter(active_inventory_q).values_list('room_id', flat=True)
                ) | used_room_ids
                candidate_qs = category_obj.rooms.exclude(status='maintenance').exclude(id__in=busy_room_ids)
                if check_in <= today < check_out:
                    candidate_qs = candidate_qs.exclude(status='occupied')
                available_physical_rooms = list(candidate_qs.order_by('room_number'))

                for idx in range(qty):
                    assigned_room = available_physical_rooms[idx] if idx < len(available_physical_rooms) else None
                    if assigned_room:
                        used_room_ids.add(assigned_room.id)
                    
                    # Lấy thông tin phòng (khách + dịch vụ) đã khai báo trước cho phòng này (nếu có)
                    declared_item = {}
                    if cat_id in rooming_by_cat and len(rooming_by_cat[cat_id]) > 0:
                        declared_item = rooming_by_cat[cat_id].pop(0)

                    declared_guests = declared_item.get('guests', []) if isinstance(declared_item, dict) else (declared_item if isinstance(declared_item, list) else [])
                    raw_services = declared_item.get('services', []) if isinstance(declared_item, dict) else []

                    # Tính chi phí dịch vụ chọn trước cho riêng phòng này
                    room_services = []
                    room_service_total = Decimal('0')
                    if isinstance(raw_services, list):
                        for s_entry in raw_services:
                            s_id = s_entry.get('service_id') or s_entry.get('id')
                            s_qty = int(s_entry.get('quantity', 1))
                            if s_id and s_qty > 0:
                                svc_item = ServiceItem.objects.filter(pk=s_id, is_active=True).first()
                                if svc_item:
                                    s_price = Decimal(str(svc_item.price))
                                    s_total = s_price * Decimal(str(s_qty))
                                    room_services.append({
                                        'service': svc_item,
                                        'quantity': s_qty,
                                        'unit_price': s_price,
                                        'total_price': s_total
                                    })
                                    room_service_total += s_total

                    # Tổng tiền của phòng con này = Giá phòng ròng + Dịch vụ chọn kèm
                    sub_booking_total = net_price_per_room + room_service_total

                    sub_bookings_to_create.append({
                        'category': category_obj,
                        'room': assigned_room,
                        'room_net_price': net_price_per_room,
                        'service_charge': room_service_total,
                        'total_amount': sub_booking_total,
                        'membership_discount': corp_discount_per_room,
                        'guests': declared_guests,
                        'services': room_services
                    })

                    total_rooms_net_amount += net_price_per_room
                    total_services_amount += room_service_total
                    total_corp_discount += corp_discount_per_room
                    total_group_amount += sub_booking_total
                    total_rooms_count += 1

            if total_rooms_count == 0:
                return Response({'success': False, 'message': 'Vui lòng chọn số lượng phòng hợp lệ.'}, status=status.HTTP_400_BAD_REQUEST)

            # 4.1. Xử lý dịch vụ Đưa đón sân bay cấp ĐOÀN (group_transport - tùy chọn)
            group_transport_entry = None
            raw_group_transport = data.get('group_transport')
            if isinstance(raw_group_transport, dict) and raw_group_transport.get('service_id'):
                from ...services.transport_utils import is_transport_service_item, extract_transport_payload, embed_transport_info
                from ...services.schedule_utils import parse_and_validate_request_time

                gt_svc_id = raw_group_transport.get('service_id')
                gt_svc = ServiceItem.objects.select_related('category').filter(pk=gt_svc_id, is_active=True).first()
                if not gt_svc or not is_transport_service_item(gt_svc):
                    return Response({
                        'success': False,
                        'message': 'Dịch vụ đưa đón sân bay được chọn không tồn tại hoặc không thuộc nhóm vận chuyển.'
                    }, status=status.HTTP_400_BAD_REQUEST)

                try:
                    gt_qty = int(raw_group_transport.get('quantity', 1))
                except (ValueError, TypeError):
                    return Response({'success': False, 'message': 'Số lượng xe đưa đón không hợp lệ.'}, status=status.HTTP_400_BAD_REQUEST)
                if gt_qty < 1 or gt_qty > 20:
                    return Response({'success': False, 'message': 'Số lượng xe đưa đón cho đoàn phải từ 1 đến 20 chuyến.'}, status=status.HTTP_400_BAD_REQUEST)

                raw_gt_rt = raw_group_transport.get('request_time')
                validated_gt_rt, gt_rt_err = parse_and_validate_request_time(
                    raw_gt_rt,
                    check_out_date=check_out,
                )
                if gt_rt_err:
                    return Response({'success': False, 'message': gt_rt_err}, status=status.HTTP_400_BAD_REQUEST)

                gt_transport_info = extract_transport_payload(raw_group_transport)
                gt_unit_price = Decimal(str(gt_svc.price or 0))
                gt_total_price = gt_unit_price * Decimal(str(gt_qty))

                group_transport_entry = {
                    'service': gt_svc,
                    'quantity': gt_qty,
                    'unit_price': gt_unit_price,
                    'total_price': gt_total_price,
                    'request_time': validated_gt_rt,
                    'transport_info': gt_transport_info,
                    'embed_fn': embed_transport_info,
                }
                total_services_amount += gt_total_price
                total_group_amount += gt_total_price

            # Tính tiền đặt cọc quy định theo 2 lựa chọn thanh toán:
            # - 'DEPOSIT_PERCENT': Đặt cọc theo tỷ lệ quy định hệ thống (mặc định 50%)
            # - 'FULL': Thanh toán toàn bộ 100% tổng đơn
            payment_option = str(data.get('payment_option') or 'DEPOSIT_50').upper()
            input_deposit = data.get('deposit_amount')

            if payment_option in ['FULL', '100', 'ALL']:
                deposit_amount = total_group_amount
            elif input_deposit is not None and str(input_deposit).replace('.', '', 1).isdigit() and Decimal(str(input_deposit)) >= 0:
                deposit_amount = Decimal(str(input_deposit))
            else:
                setting = HotelSetting.get_settings()
                dep_rate = Decimal(str(setting.group_deposit_percent or 50)) / Decimal('100')
                deposit_amount = round(total_group_amount * dep_rate)

            is_deposit_paid = bool(data.get('is_deposit_paid', False))
            deposit_payment_method = str(data.get('deposit_payment_method') or 'TRANSFER').upper()
            if deposit_payment_method not in ['TRANSFER', 'CASH', 'POS', 'CREDIT']:
                deposit_payment_method = 'TRANSFER'

            initial_group_status = 'confirmed' if is_deposit_paid else 'tentative'

            billing_type = str(data.get('billing_type') or 'ROOM_ONLY').strip().upper()
            if billing_type not in ['ROOM_ONLY', 'ALL_INCLUSIVE']:
                billing_type = 'ROOM_ONLY'

            # 5. Tạo Master GroupBooking
            group_booking = GroupBooking.objects.create(
                group_name=group_name,
                corporate_partner=partner,
                leader_name=leader_name,
                leader_phone=leader_phone,
                leader_email=leader_email,
                check_in_date=check_in,
                check_out_date=check_out,
                total_amount=total_group_amount,
                deposit_amount=deposit_amount,
                is_deposit_paid=is_deposit_paid,
                billing_type=billing_type,
                status=initial_group_status,
                note=note,
                internal_note=internal_note
            )

            # 6. Tạo các đơn phòng con (Sub-Bookings) & Dịch vụ đi kèm
            created_sub_bookings = []
            sub_booking_status = 'confirmed' if is_deposit_paid else 'pending'
            for b_info in sub_bookings_to_create:
                cat_obj = b_info['category']
                assigned_r = b_info['room']
                raw_guests = b_info.get('guests', [])
                valid_guests = [g for g in raw_guests if (g.get('full_name') or '').strip()] if isinstance(raw_guests, list) else []

                # Giới hạn số lượng khách theo sức chứa tối đa của phòng
                room_cap = cat_obj.capacity if (cat_obj and cat_obj.capacity) else 2
                if len(valid_guests) > room_cap:
                    valid_guests = valid_guests[:room_cap]

                primary_guest = next((g for g in valid_guests if g.get('is_primary')), None)
                if not primary_guest and len(valid_guests) > 0:
                    primary_guest = valid_guests[0]

                room_guest_id_card = (primary_guest.get('id_number') or identity_card) if primary_guest else identity_card

                single_booking = Booking.objects.create(
                    guest=leader_user,
                    category=cat_obj,
                    room=assigned_r,
                    group_booking=group_booking,
                    is_master_billed=True,
                    identity_card=room_guest_id_card or '',
                    check_in_date=check_in,
                    check_out_date=check_out,
                    total_amount=b_info['total_amount'],
                    membership_discount=b_info['membership_discount'],
                    status=sub_booking_status,
                    note=f"[Đơn thuộc Đoàn #{group_booking.group_code} - {group_booking.group_name}]"
                )

                # Lưu danh sách khách lưu trú đã chỉ định
                if valid_guests:
                    for g_idx, g_data in enumerate(valid_guests):
                        is_primary_flag = bool(g_data.get('is_primary') if g_data.get('is_primary') is not None else (g_idx == 0))
                        dob_val = None
                        dob_raw = g_data.get('date_of_birth')
                        if dob_raw:
                            try:
                                dob_val = datetime.strptime(str(dob_raw)[:10], '%Y-%m-%d').date()
                            except ValueError:
                                dob_val = None

                        BookingGuest.objects.create(
                            booking=single_booking,
                            full_name=(g_data.get('full_name') or '').strip(),
                            id_type=g_data.get('id_type') or 'CCCD',
                            id_number=g_data.get('id_number') or None,
                            date_of_birth=dob_val,
                            gender=g_data.get('gender') or 'Nam',
                            nationality=g_data.get('nationality') or 'Việt Nam',
                            is_primary=is_primary_flag
                        )
                else:
                    BookingGuest.objects.create(
                        booking=single_booking,
                        full_name=f"{leader_name} (Thành viên đoàn)",
                        id_type='CCCD',
                        id_number=identity_card or None,
                        is_primary=True
                    )

                # Gắn các dịch vụ chọn kèm cho riêng phòng con này
                for s_entry in b_info.get('services', []):
                    svc = s_entry['service']
                    req_target_time = timezone.now()
                    if single_booking.check_in_date:
                        try:
                            naive_dt = datetime.combine(single_booking.check_in_date, datetime.min.time().replace(hour=14))
                            req_target_time = timezone.make_aware(naive_dt)
                        except Exception:
                            req_target_time = timezone.now()

                    ServiceRequest.objects.create(
                        booking=single_booking,
                        service=svc,
                        quantity=s_entry['quantity'],
                        unit_price=s_entry['unit_price'],
                        total_price=s_entry['total_price'],
                        status='pending',
                        is_paid=is_deposit_paid,
                        note=f"Dịch vụ đặt kèm đoàn #{group_booking.group_code} ({group_booking.group_name})",
                        request_time=req_target_time,
                        is_scheduled=True
                    )
                    BookingExtraService.objects.create(
                        booking=single_booking,
                        service_name=f"{svc.name} [Đặt kèm đoàn]",
                        quantity=s_entry['quantity'],
                        price=s_entry['unit_price'],
                        is_paid=is_deposit_paid
                    )

                created_sub_bookings.append(single_booking)

            # 6.1. Gắn dịch vụ Đưa đón sân bay cấp ĐOÀN (nếu có) vào đơn phòng đại diện của đoàn
            if group_transport_entry and created_sub_bookings:
                lead_booking = created_sub_bookings[0]
                gt_svc = group_transport_entry['service']
                gt_req_time = group_transport_entry['request_time']
                if not gt_req_time:
                    try:
                        naive_dt = datetime.combine(check_in, datetime.min.time().replace(hour=13))
                        gt_req_time = timezone.make_aware(naive_dt)
                    except Exception:
                        gt_req_time = timezone.now()

                gt_base_note = f"Xe đưa đón sân bay cho đoàn #{group_booking.group_code} ({group_booking.group_name})"
                if group_transport_entry['transport_info']:
                    gt_base_note = group_transport_entry['embed_fn'](
                        gt_base_note,
                        group_transport_entry['transport_info'],
                        merge_existing=False,
                    )

                ServiceRequest.objects.create(
                    booking=lead_booking,
                    service=gt_svc,
                    quantity=group_transport_entry['quantity'],
                    unit_price=group_transport_entry['unit_price'],
                    total_price=group_transport_entry['total_price'],
                    status='pending',
                    is_paid=is_deposit_paid,
                    note=gt_base_note,
                    request_time=gt_req_time,
                    is_scheduled=True,
                )
                BookingExtraService.objects.create(
                    booking=lead_booking,
                    service_name=f"{gt_svc.name} [Đặt kèm đoàn]",
                    quantity=group_transport_entry['quantity'],
                    price=group_transport_entry['unit_price'],
                    is_paid=is_deposit_paid,
                )
                lead_booking.total_amount = Decimal(str(lead_booking.total_amount or 0)) + group_transport_entry['total_price']
                lead_booking.save(update_fields=['total_amount'])

            # 7. Tạo Master Invoice cho toàn đoàn (chi tiết tiền phòng, dịch vụ, chiết khấu)
            is_full_payment = (payment_option in ['FULL', '100', 'ALL'])
            Invoice.objects.create(
                group_booking=group_booking,
                booking=None,
                room_charge=total_rooms_net_amount,
                service_charge=total_services_amount,
                discount=total_corp_discount,
                tax=Decimal('0'),
                total_amount=total_group_amount,
                status='paid' if (is_full_payment and is_deposit_paid) else 'pending',
                is_company_invoice=is_company_invoice,
                company_name=company_name or None,
                company_tax_code=company_tax_code or None,
                company_address=company_address or None,
                invoice_recipient_email=invoice_recipient_email or None
            )

            # 8. Tạo bản ghi Payment (50% tiền cọc hoặc 100% thanh toán tất cả)
            payment_amount = deposit_amount if deposit_amount > 0 else total_group_amount
            active_shift = None
            if is_deposit_paid:
                from ...payments.models import CashierShift
                if request.user and request.user.is_authenticated:
                    active_shift = CashierShift.objects.filter(user=request.user, status='OPEN').first()
                if not active_shift:
                    active_shift = CashierShift.objects.filter(status='OPEN').order_by('-opened_at').first()

            normalized_deposit_pm = 'CREDIT_CARD' if deposit_payment_method == 'POS' else deposit_payment_method
            Payment.objects.create(
                group_booking=group_booking,
                booking=None,
                amount=payment_amount,
                payment_method=normalized_deposit_pm,
                payment_status='COMPLETED' if is_deposit_paid else 'PENDING',
                shift=active_shift,
                transaction_id=f"TXN-{group_booking.group_code}"
            )

        log_action(
            request.user if request.user.is_authenticated else None,
            'CREATE',
            'BOOKING',
            f"Tạo Đơn Đặt Đoàn #{group_booking.group_code} ({group_name} - {total_rooms_count} phòng).",
            request=request
        )

        # Tự động gửi email xác nhận đặt đoàn:
        # - Nếu đã thanh toán cọc: gửi email xác nhận ĐÃ THANH TOÁN TIỀN CỌC THÀNH CÔNG
        # - Nếu chưa cọc và KHÔNG phải luồng thanh toán VietQR online trên web (khách đặt tại quầy/chuyển khoản sau):
        #   gửi email tiếp nhận đơn đoàn kèm mã VietQR cọc.
        # - Nếu khách đặt trên Web và chọn VietQR online: tuân theo Phương án 1 (chờ quét VietQR xong SePay Webhook tự động gửi).
        try:
            is_vietqr_online = (
                not is_deposit_paid and
                deposit_payment_method == 'TRANSFER' and
                (not request.user.is_authenticated or getattr(request.user, 'role', '') in ['', 'guest'])
            )
            if is_deposit_paid:
                send_group_booking_email_async(
                    group_booking=group_booking,
                    email_type='payment_success'
                )
            elif not is_vietqr_online:
                send_group_booking_email_async(
                    group_booking=group_booking,
                    email_type='group_confirmation'
                )
        except Exception:
            pass

        # Gửi thông báo In-App cho đoàn mới tạo
        try:
            send_group_booking_notification(
                group_booking=group_booking,
                event_type='created',
                actor=request.user if request.user.is_authenticated else None
            )
        except Exception:
            pass

        serializer = GroupBookingSerializer(group_booking, context={'request': request})
        return Response({
            'success': True,
            'message': f'Tạo đơn đặt đoàn #{group_booking.group_code} thành công ({total_rooms_count} phòng)!',
            'group_booking': serializer.data,
            'group_code': group_booking.group_code,
            'deposit_amount': float(deposit_amount),
            'total_amount': float(total_group_amount),
            'total_rooms': total_rooms_count
        }, status=status.HTTP_201_CREATED)


    @action(detail=True, methods=['post'], url_path='confirm-deposit')
    def confirm_deposit(self, request, pk=None):
        """
        Xác nhận đã nhận tiền cọc của đoàn -> chuyển trạng thái đoàn sang 'confirmed'.
        """
        group = self.get_object()
        user = request.user

        if not (user.is_superuser or check_role_permission(user, 'bookings', 'update') or check_role_permission(user, 'finance', 'create')):
            return Response({'success': False, 'message': 'Bạn không có quyền xác nhận tiền cọc đoàn.'}, status=status.HTTP_403_FORBIDDEN)

        group.is_deposit_paid = True
        if group.status == 'tentative':
            group.status = 'confirmed'
        group.save(update_fields=['is_deposit_paid', 'status'])

        # Cập nhật Payment cọc & gắn vào ca thu ngân đang mở
        payment = Payment.objects.filter(group_booking=group, payment_status='PENDING').first()
        if payment:
            payment.payment_status = 'COMPLETED'
            update_fields = ['payment_status']
            if not payment.shift_id:
                from ...payments.models import CashierShift
                active_shift = CashierShift.objects.filter(user=user, status='OPEN').first()
                if not active_shift:
                    active_shift = CashierShift.objects.filter(status='OPEN').order_by('-opened_at').first()
                if active_shift:
                    payment.shift = active_shift
                    update_fields.append('shift')
            payment.save(update_fields=update_fields)

        # Cập nhật trạng thái các đơn con
        group.sub_bookings.filter(status='pending').update(status='confirmed')
        sub_booking_ids = list(group.sub_bookings.values_list('id', flat=True))

        # Nếu số tiền thanh toán bằng hoặc lớn hơn tổng tiền (thanh toán 100%), đánh dấu hóa đơn & dịch vụ là đã thanh toán
        if group.deposit_amount and group.total_amount and group.deposit_amount >= group.total_amount:
            from ...payments.methods import canonical_payment_channel
            dep_pm = canonical_payment_channel(payment.payment_method if payment else 'TRANSFER') or 'TRANSFER'
            Invoice.objects.filter(group_booking=group).update(status='paid')
            ServiceRequest.objects.filter(booking_id__in=sub_booking_ids, is_paid=False).update(is_paid=True, payment_method=dep_pm)
            BookingExtraService.objects.filter(booking_id__in=sub_booking_ids, is_paid=False).update(is_paid=True, payment_method=dep_pm)

        # Gửi email HTML 5 sao xác nhận nhận tiền cọc đoàn thành công
        try:
            send_group_booking_email_async(
                group_booking=group,
                email_type='payment_success'
            )
        except Exception:
            pass

        # Gửi thông báo In-App xác nhận tiền cọc đoàn
        try:
            send_group_booking_notification(
                group_booking=group,
                event_type='deposit_confirmed',
                actor=user
            )
        except Exception:
            pass

        return Response({
            'success': True,
            'message': f'Xác nhận tiền cọc thành công cho đoàn #{group.group_code}!',
            'group_booking': GroupBookingSerializer(group, context={'request': request}).data
        }, status=status.HTTP_200_OK)


    @action(detail=True, methods=['post'], url_path='resend-email')
    def resend_email(self, request, pk=None):
        """
        API POST /api/group-bookings/<id>/resend-email/
        Cho phép Lễ tân / Quản trị viên gửi lại Email xác nhận đoàn thủ công về email Trưởng đoàn / Công ty.
        """
        group = self.get_object()
        user = request.user

        can_resend = (
            user.is_superuser or
            getattr(user, 'role', '') in ['admin', 'manager', 'receptionist', 'owner', 'staff'] or
            check_role_permission(user, 'bookings', 'read') or
            check_role_permission(user, 'bookings', 'update')
        )
        if not can_resend:
            return Response({'success': False, 'message': 'Bạn không có quyền thực hiện gửi lại email đoàn.'}, status=status.HTTP_403_FORBIDDEN)

        custom_email = (request.data.get('email') or '').strip()
        recipient_target = custom_email or (group.leader_email.strip() if group.leader_email else None)
        if not recipient_target and hasattr(group, 'master_invoice') and group.master_invoice and group.master_invoice.invoice_recipient_email:
            recipient_target = group.master_invoice.invoice_recipient_email.strip()
        if not recipient_target and group.corporate_partner and group.corporate_partner.contact_email:
            recipient_target = group.corporate_partner.contact_email.strip()

        if not recipient_target:
            return Response({
                'success': False,
                'message': 'Đơn đoàn này chưa có địa chỉ email người nhận. Vui lòng cung cấp email trong request.'
            }, status=status.HTTP_400_BAD_REQUEST)

        email_type = 'payment_success' if group.is_deposit_paid else 'group_confirmation'
        send_group_booking_email_async(
            group_booking=group,
            email_type=email_type,
            recipient_email=recipient_target
        )

        log_action(user, 'SEND_EMAIL', 'BOOKING', f"Gửi lại email xác nhận cho Đơn Đoàn #{group.group_code} tới {recipient_target}", request=request)

        return Response({
            'success': True,
            'message': f"Đã kích hoạt gửi email xác nhận Đơn Đoàn #{group.group_code} tới {recipient_target}!"
        }, status=status.HTTP_200_OK)


    @action(detail=True, methods=['patch', 'post'], url_path='billing-type')
    def update_billing_type(self, request, pk=None):
        """
        API POST/PATCH /api/bookings/groups/<id>/billing-type/
        Cập nhật Chính sách thanh toán chi phí phát sinh: ROOM_ONLY hoặc ALL_INCLUSIVE.
        """
        group = self.get_object()
        user = request.user

        if not (user.is_superuser or check_role_permission(user, 'bookings', 'update')):
            return Response({'success': False, 'message': 'Bạn không có quyền thay đổi chính sách thanh toán đoàn.'}, status=status.HTTP_403_FORBIDDEN)

        new_billing_type = str(request.data.get('billing_type') or '').strip().upper()
        if new_billing_type not in ['ROOM_ONLY', 'ALL_INCLUSIVE']:
            return Response({'success': False, 'message': 'Chính sách thanh toán không hợp lệ (Chỉ chấp nhận ROOM_ONLY hoặc ALL_INCLUSIVE).'}, status=status.HTTP_400_BAD_REQUEST)
        
        group.billing_type = new_billing_type
        group.save(update_fields=['billing_type'])

        msg = 'Công ty chi trả toàn bộ (Tiền phòng + Dịch vụ phát sinh)' if new_billing_type == 'ALL_INCLUSIVE' else 'Công ty chỉ trả tiền phòng (Khách tự trả dịch vụ phát sinh)'
        log_action(request.user if request.user.is_authenticated else None, 'UPDATE', 'BOOKING', f"Cập nhật chính sách thanh toán đoàn #{group.group_code}: {msg}", request=request)

        return Response({
            'success': True,
            'message': f'Đã cập nhật chính sách thanh toán đoàn sang: {msg}',
            'group_booking': GroupBookingSerializer(group, context={'request': request}).data
        }, status=status.HTTP_200_OK)


    def _get_group_for_cancel(self, pk):
        """Tìm đơn đoàn theo ID hoặc group_code, trả về (group, error_response)."""
        try:
            qs = GroupBooking.objects.prefetch_related('sub_bookings', 'sub_bookings__room')
            if str(pk).isdigit():
                return qs.get(id=int(pk)), None
            return qs.get(group_code=str(pk)), None
        except GroupBooking.DoesNotExist:
            return None, Response({'success': False, 'message': 'Không tìm thấy đơn đặt đoàn.'}, status=status.HTTP_404_NOT_FOUND)

    def _authorize_group_actor(self, request, group, forbidden_msg='Bạn không có quyền thao tác với đơn đặt đoàn này.'):
        """Xác thực quyền nhân viên hoặc trưởng đoàn/khách thuộc đoàn (chống IDOR)."""
        user = request.user
        is_authenticated = user and user.is_authenticated
        is_staff_or_admin = is_authenticated and (
            user.is_superuser or
            check_role_permission(user, 'bookings', 'update') or
            getattr(user, 'role', '') in ['admin', 'staff', 'manager', 'receptionist', 'owner']
        )

        if is_staff_or_admin:
            return True, None

        if is_authenticated:
            user_email = (user.email or '').strip().lower()
            leader_email = (group.leader_email or '').strip().lower()
            corp_email = (group.corporate_partner.contact_email or '').strip().lower() if group.corporate_partner else ''
            user_phone = ''.join(c for c in str(user.phone_number or '') if c.isdigit())
            leader_phone = ''.join(c for c in str(group.leader_phone or '') if c.isdigit())

            is_leader = (
                (user_phone and leader_phone and user_phone == leader_phone) or
                (user_email and leader_email and user_email == leader_email) or
                (user_email and corp_email and user_email == corp_email) or
                group.sub_bookings.filter(guest=user).exists()
            )
            if not is_leader:
                return False, Response({'success': False, 'message': forbidden_msg}, status=status.HTTP_403_FORBIDDEN)
            return False, None

        # Khách chưa đăng nhập: phải xác thực đúng SĐT hoặc Email trưởng đoàn
        provided_phone = str(request.data.get('leader_phone') or request.data.get('phone', '')).strip()
        provided_email = str(request.data.get('leader_email') or request.data.get('email', '')).strip().lower()
        clean_phone = ''.join(c for c in provided_phone if c.isdigit())
        group_clean_phone = ''.join(c for c in str(group.leader_phone or '') if c.isdigit())

        phone_match = clean_phone and group_clean_phone and clean_phone == group_clean_phone
        email_match = provided_email and provided_email == str(group.leader_email or '').strip().lower()
        if not (phone_match or email_match):
            return False, Response({
                'success': False,
                'message': 'Xác thực không thành công. Vui lòng cung cấp đúng Số điện thoại hoặc Email người liên hệ của đoàn.'
            }, status=status.HTTP_403_FORBIDDEN)

        return False, None

    def _validate_group_cancellable_state(self, group):
        """Kiểm tra trạng thái hiện tại của đoàn có cho phép hủy/yêu cầu hủy hay không."""
        if group.status == 'checked_in' or group.sub_bookings.filter(status='checked_in').exists():
            return Response({
                'success': False,
                'message': 'Đoàn đang lưu trú tại khách sạn (In-house), không thể hủy. Vui lòng thực hiện thủ tục Check-out & Quyết toán (kể cả trường hợp khách trả phòng sớm).'
            }, status=status.HTTP_400_BAD_REQUEST)

        if group.status in ['completed', 'checked_out']:
            return Response({
                'success': False,
                'message': f'Đơn đoàn đã ở trạng thái "{group.get_status_display()}", không thể hủy.'
            }, status=status.HTTP_400_BAD_REQUEST)

        if group.status == 'cancelled':
            return Response({
                'success': False,
                'message': 'Đơn đặt đoàn này đã được hủy trước đó.'
            }, status=status.HTTP_400_BAD_REQUEST)

        return None

    @action(detail=True, methods=['post'], url_path='request-cancel', permission_classes=[AllowAny])
    def request_cancel(self, request, pk=None):
        """
        API POST /api/bookings/groups/<id>/request-cancel/
        Khách hàng gửi yêu cầu hủy đơn đặt đoàn ĐÃ CỌC / ĐÃ XÁC NHẬN kèm thông tin hoàn cọc.
        Hệ thống đối chiếu mốc hủy miễn phí (HotelSetting.cancellation_free_hours) và thông báo cho Lễ tân / Thu ngân / Quản lý.
        """
        group, err_res = self._get_group_for_cancel(pk)
        if err_res:
            return err_res

        _, auth_err = self._authorize_group_actor(
            request, group, forbidden_msg='Bạn không có quyền gửi yêu cầu hủy cho đơn đặt đoàn này.'
        )
        if auth_err:
            return auth_err

        state_err = self._validate_group_cancellable_state(group)
        if state_err:
            return state_err

        if not (group.is_deposit_paid or group.status == 'confirmed'):
            return Response({
                'success': False,
                'message': 'Đơn đặt đoàn này chưa đặt cọc, quý khách có thể hủy trực tiếp ngay.'
            }, status=status.HTTP_400_BAD_REQUEST)

        reason = str(request.data.get('reason') or '').strip() or 'Khách hàng yêu cầu hủy đơn đặt đoàn'
        bank_name = str(request.data.get('refund_bank_name') or '').strip()
        account_number = str(request.data.get('refund_account_number') or '').strip()
        account_holder = str(request.data.get('refund_account_holder') or '').strip()
        refund_info_raw = str(request.data.get('refund_info') or '').strip()

        if bank_name or account_number or account_holder:
            parts = [p for p in [bank_name, account_number, account_holder] if p]
            refund_info_str = ' - '.join(parts)
        else:
            refund_info_str = refund_info_raw

        eligibility = get_group_cancel_eligibility(group) or {
            'free_hours': 48,
            'hours_until_checkin': 0,
            'is_free_cancel_eligible': False,
        }

        user = request.user
        is_authenticated = user and user.is_authenticated
        requester_name = (user.get_full_name() or user.username) if is_authenticated else group.leader_name

        req_payload = {
            'status': 'pending',
            'requested_at': timezone.now().isoformat(),
            'requested_by': requester_name,
            'reason': reason,
            'refund_bank_name': bank_name,
            'refund_account_number': account_number,
            'refund_account_holder': account_holder,
            'refund_info': refund_info_str,
            'free_hours': eligibility['free_hours'],
            'hours_until_checkin': eligibility['hours_until_checkin'],
            'is_free_cancel_eligible': eligibility['is_free_cancel_eligible'],
        }

        with transaction.atomic():
            upsert_group_cancel_request(group, req_payload)
            group.save(update_fields=['internal_note', 'updated_at'])

            log_action(
                user=user if is_authenticated else None,
                action='UPDATE',
                module='BOOKING',
                description=(
                    f"Khách gửi yêu cầu hủy đoàn #{group.group_code} (đã cọc {float(group.deposit_amount or 0):,.0f}đ). "
                    f"Lý do: {reason}"
                ),
                request=request
            )

        try:
            send_group_booking_notification(
                group,
                'cancel_requested',
                actor=user if is_authenticated else None,
                extra_data={
                    'reason': reason,
                    'is_free_cancel_eligible': eligibility['is_free_cancel_eligible'],
                    'free_hours': eligibility['free_hours'],
                    'refund_info': refund_info_str or 'Khách chưa cung cấp STK (liên hệ SĐT trưởng đoàn)',
                }
            )
        except Exception:
            pass

        policy_note = (
            f"Đơn đủ điều kiện xem xét hoàn cọc (còn ≥ {eligibility['free_hours']} giờ trước giờ nhận phòng)."
            if eligibility['is_free_cancel_eligible']
            else f"Đơn cận ngày nhận phòng (< {eligibility['free_hours']} giờ), bộ phận Lễ tân sẽ đối soát theo chính sách hợp đồng."
        )

        return Response({
            'success': True,
            'message': f'Đã gửi yêu cầu hủy đoàn #{group.group_code} thành công. {policy_note}',
            'cancel_request': req_payload,
            'cancel_policy': eligibility,
            'group_booking': GroupBookingSerializer(group, context={'request': request}).data
        }, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='cancel', permission_classes=[AllowAny])
    def cancel_group(self, request, pk=None):
        """
        API POST /api/bookings/groups/<id>/cancel/
        Hủy toàn bộ đơn đặt đoàn Master và đồng bộ hủy toàn bộ các phòng con (sub_bookings) thuộc đoàn.
        Quyền hạn:
        - Admin / Lễ tân: Được phép hủy mọi đoàn (kể cả đã cọc để xử lý yêu cầu hủy & lập phiếu chi hoàn cọc).
        - Khách hàng (Trưởng đoàn / HR / Vãng lai): Được phép tự hủy trực tiếp khi đoàn CHƯA đặt cọc/chưa xác nhận.
        """
        group, err_res = self._get_group_for_cancel(pk)
        if err_res:
            return err_res

        is_staff_or_admin, auth_err = self._authorize_group_actor(
            request, group, forbidden_msg='Bạn không có quyền hủy đơn đặt đoàn này.'
        )
        if auth_err:
            return auth_err

        if not is_staff_or_admin and (group.is_deposit_paid or group.status == 'confirmed'):
            return Response({
                'success': False,
                'message': 'Đơn đặt đoàn đã xác nhận/đặt cọc, vui lòng sử dụng chức năng Gửi yêu cầu hủy đoàn & Hoàn cọc hoặc liên hệ Lễ tân.'
            }, status=status.HTTP_403_FORBIDDEN)

        state_err = self._validate_group_cancellable_state(group)
        if state_err:
            return state_err

        user = request.user
        is_authenticated = user and user.is_authenticated
        reason = str(request.data.get('reason', 'Khách hàng / Quản lý yêu cầu hủy đoàn')).strip()
        now_str = timezone.now().strftime('%d/%m/%Y %H:%M')
        acting_name = user.get_full_name() or user.username if is_authenticated else f"Trưởng đoàn ({group.leader_name})"

        with transaction.atomic():
            group.status = 'cancelled'
            group.note = f"{group.note or ''}\n[Hủy toàn bộ đoàn bởi {acting_name} lúc {now_str}]: {reason}".strip()
            update_fields = ['status', 'note', 'updated_at']
            if mark_group_cancel_request_approved(group, resolved_by=acting_name):
                update_fields.append('internal_note')
            group.save(update_fields=update_fields)

            sub_bookings = list(group.sub_bookings.all())
            cancelled_rooms_count = 0
            for sub in sub_bookings:
                if sub.status not in ['completed', 'checked_out', 'cancelled']:
                    if sub.room and sub.room.status == 'occupied':
                        sub.room.status = 'available'
                        sub.room.save(update_fields=['status'])
                    sub.status = 'cancelled'
                    sub.note = f"{sub.note or ''}\n[Hủy đồng loạt theo đoàn #{group.group_code} lúc {now_str}]: {reason}".strip()
                    sub.save(update_fields=['status', 'note', 'updated_at'])
                    cancelled_rooms_count += 1

            # Hủy các ServiceRequest đang chờ/đang chạy của các phòng con và báo khẩn tài xế/nhân viên
            sub_booking_ids = [s.id for s in sub_bookings]
            from ...services.transport_utils import cancel_booking_service_requests
            cancel_booking_service_requests(
                sub_booking_ids,
                reason_label=f"Đoàn #{group.group_code} đã bị hủy",
            )

            # Hủy Master Invoice nếu chưa thanh toán hoặc đánh dấu hủy
            master_inv = getattr(group, 'master_invoice', None) or Invoice.objects.filter(group_booking=group).first()
            if master_inv and master_inv.status == 'pending':
                master_inv.status = 'cancelled'
                master_inv.save(update_fields=['status'])

            # Hủy các Payment PENDING của đoàn và phòng con
            from ...payments.models import Payment
            Payment.objects.filter(
                Q(group_booking=group) | Q(booking_id__in=sub_booking_ids),
                payment_status='PENDING'
            ).update(payment_status='FAILED')

            # Log audit
            log_action(
                user=user if is_authenticated else None,
                action='DELETE',
                module='BOOKING',
                description=f"Hủy toàn bộ đơn đoàn #{group.group_code} ({cancelled_rooms_count} phòng). Lý do: {reason}",
                request=request
            )

        if is_staff_or_admin:
            try:
                send_group_booking_notification(
                    group,
                    'cancelled',
                    actor=user if is_authenticated else None,
                    extra_data={'reason': reason}
                )
            except Exception:
                pass

        return Response({
            'success': True,
            'message': f'Đã hủy toàn bộ đoàn #{group.group_code} và {cancelled_rooms_count} phòng con thành công.',
            'group_booking': GroupBookingSerializer(group, context={'request': request}).data
        }, status=status.HTTP_200_OK)
