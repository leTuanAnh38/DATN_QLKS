"""Mixin: kanban, thông báo nhân viên, nhận việc, phân công cho phiếu yêu cầu dịch vụ."""
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.response import Response

from ...users.models import log_action


class ServiceRequestWorkflowMixin:
    """Mixin: kanban, thông báo nhân viên, nhận việc, phân công."""


    @action(detail=False, methods=['get'], url_path='kanban')
    def kanban(self, request):
        """
        API chuyên biệt cung cấp dữ liệu định dạng sẵn cho Kanban Board (3 cột chính)
        GET /api/services/requests/kanban/
        """
        user = request.user
        if not (user.is_authenticated and (user.is_staff or user.is_superuser or getattr(user, 'role', '') != 'guest')):
            return Response({
                'success': False,
                'message': 'Chỉ nhân viên khách sạn mới có quyền truy cập bảng điều phối Kanban dịch vụ.'
            }, status=status.HTTP_403_FORBIDDEN)
        queryset = self.get_queryset()
        serializer = self.get_serializer(queryset, many=True, context={'request': request})
        all_items = serializer.data

        kanban_data = {
            'pending': [item for item in all_items if item['status'] == 'pending'],
            'in_progress': [item for item in all_items if item['status'] == 'in_progress'],
            'delivering': [item for item in all_items if item['status'] == 'delivering'],
            'completed': [item for item in all_items if item['status'] == 'completed'],
            'cancelled': [item for item in all_items if item['status'] == 'cancelled'],
            'stats': {
                'total': len(all_items),
                'pending_count': len([i for i in all_items if i['status'] == 'pending']),
                'in_progress_count': len([i for i in all_items if i['status'] == 'in_progress']),
                'delivering_count': len([i for i in all_items if i['status'] == 'delivering']),
                'completed_count': len([i for i in all_items if i['status'] == 'completed']),
                'total_revenue': sum(float(i['total_price'] or 0) for i in all_items if i['status'] == 'completed')
            }
        }

        return Response({
            'success': True,
            'kanban': kanban_data,
            'data': kanban_data
        }, status=status.HTTP_200_OK)


    @action(detail=True, methods=['post'], url_path='notify-staff')
    def notify_staff(self, request, pk=None):
        """
        Lễ tân phát tín hiệu chuông báo bộ phận F&B / Spa chuẩn bị phục vụ khi khách Check-in.
        GIỮ NGUYÊN trạng thái 'pending' để nhân viên F&B/Spa tự tiếp nhận trên Kanban.
        Có thể cập nhật thời gian hẹn phục vụ (request_time) nếu khách hẹn giờ (ví dụ: 1 tiếng nữa).
        """
        user = request.user
        if not (user.is_authenticated and (user.is_staff or user.is_superuser or getattr(user, 'role', '') != 'guest')):
            return Response({
                'success': False,
                'message': 'Chỉ nhân viên khách sạn mới có quyền phát chuông điều phối dịch vụ.'
            }, status=status.HTTP_403_FORBIDDEN)
        service_req = self.get_object()
        booking = service_req.booking
        guest_name = ''
        if booking:
            try:
                primary_guest = booking.guests.filter(is_primary=True).first() or booking.guests.first()
                if primary_guest and primary_guest.full_name:
                    guest_name = primary_guest.full_name.strip()
            except Exception:
                pass
            if not guest_name and booking.guest:
                guest_name = (booking.guest.get_full_name().strip() or f"{booking.guest.first_name or ''} {booking.guest.last_name or ''}".strip()) or booking.guest.username
        if not guest_name:
            guest_name = "Khách lưu trú"
        room_label = (booking.room.room_number if booking and booking.room else None) or \
                     (booking.category.name if booking and booking.category else "Chưa xếp phòng")
        service_name = service_req.service.name if service_req.service else "Dịch vụ"

        # Cập nhật thời gian hẹn phục vụ nếu Lễ tân truyền lên
        req_time_str = request.data.get('request_time')
        is_scheduled_param = request.data.get('is_scheduled', False)
        update_fields = []
        if req_time_str is not None and str(req_time_str).strip() != '':
            from ..schedule_utils import parse_and_validate_request_time
            parsed_dt, time_err = parse_and_validate_request_time(req_time_str, booking=booking)
            if time_err:
                return Response({
                    'success': False,
                    'message': time_err,
                }, status=status.HTTP_400_BAD_REQUEST)
            if parsed_dt:
                service_req.request_time = parsed_dt
                update_fields.append('request_time')

        service_req.is_scheduled = bool(is_scheduled_param)
        update_fields.append('is_scheduled')

        schedule_label = request.data.get('schedule_label', '')
        if schedule_label and 'note' not in update_fields:
            existing_note = service_req.note or ''
            if schedule_label not in existing_note:
                service_req.note = f"{existing_note} [{schedule_label}]".strip()
                update_fields.append('note')

        if update_fields:
            update_fields.append('updated_at')
            service_req.save(update_fields=list(set(update_fields)))
            service_req.refresh_from_db()

        # Soạn nội dung thông báo kèm thời gian hẹn (chỉ khi có hẹn giờ)
        if service_req.is_scheduled and service_req.request_time:
            local_time = timezone.localtime(service_req.request_time)
            time_display = local_time.strftime('%H:%M %d/%m/%Y')
            time_notice = f" ⏰ Khách hẹn phục vụ lúc: {time_display}."
        else:
            time_notice = " (Khách cần phục vụ ngay)"

        try:
            from ...notifications.signals import get_staff_and_admin_users, get_service_category_type
            from ...notifications.models import Notification

            category_name = (service_req.service.category.name if service_req.service and service_req.service.category else "") or ""
            cat_type = get_service_category_type(service_name, category_name)

            if cat_type == 'fnb':
                dept_name = "Bếp / F&B"
                dept_title = f"Báo Bếp/F&B chuẩn bị món: Phòng {room_label}"
                dept_message = (
                    f"Khách phòng {room_label} ({guest_name}) đã nhận phòng. "
                    f"Món ăn / Đồ uống: \"{service_name}\" (SL: {service_req.quantity})."
                    f"{time_notice} "
                    f"Vui lòng tiếp nhận và chế biến đúng giờ trên Kanban!"
                )
            elif cat_type == 'transport':
                dept_name = "Điều vận / Đội xe"
                dept_title = f"Báo Điều vận sắp xếp xe: Phòng {room_label}"
                dept_message = (
                    f"Khách phòng {room_label} ({guest_name}) đã nhận phòng. "
                    f"Dịch vụ đưa đón: \"{service_name}\" (SL: {service_req.quantity})."
                    f"{time_notice} "
                    f"Vui lòng điều phối phương tiện và tài xế sẵn sàng!"
                )
            elif cat_type == 'spa':
                dept_name = "Spa & Trị liệu"
                dept_title = f"Báo Spa chuẩn bị liệu trình: Phòng {room_label}"
                dept_message = (
                    f"Khách phòng {room_label} ({guest_name}) đã nhận phòng. "
                    f"Liệu trình Spa: \"{service_name}\" (SL: {service_req.quantity})."
                    f"{time_notice} "
                    f"Vui lòng chuẩn bị phòng trị liệu và kỹ thuật viên!"
                )
            elif cat_type == 'laundry':
                dept_name = "Buồng phòng & Giặt là"
                dept_title = f"Báo Giặt là chuẩn bị đồ: Phòng {room_label}"
                dept_message = (
                    f"Khách phòng {room_label} ({guest_name}) đã nhận phòng. "
                    f"Dịch vụ giặt ủi: \"{service_name}\" (SL: {service_req.quantity})."
                    f"{time_notice} "
                    f"Vui lòng tiếp nhận và thu gom đồ giặt đúng giờ!"
                )
            else:  # amenities / other
                dept_name = "Buồng phòng"
                dept_title = f"Báo Buồng phòng chuẩn bị tiện ích: Phòng {room_label}"
                dept_message = (
                    f"Khách phòng {room_label} ({guest_name}) đã nhận phòng. "
                    f"Yêu cầu tiện ích: \"{service_name}\" (SL: {service_req.quantity})."
                    f"{time_notice} "
                    f"Vui lòng chuẩn bị và chuyển lên phòng cho khách!"
                )

            staff_users = get_staff_and_admin_users(category_type=cat_type)
            notifs = [
                Notification(
                    recipient=staff,
                    title=dept_title,
                    message=dept_message,
                    notification_type='service',
                    action_url='/admin/services',
                    priority='normal'
                )
                for staff in staff_users
            ]
            if notifs:
                Notification.objects.bulk_create(notifs)
        except Exception as e:
            print(f"Lỗi gửi thông báo cho nhân viên: {e}")
            dept_name = "phục vụ"

        # Ghi log thao tác
        user = request.user
        log_action(
            user=user if user.is_authenticated else None,
            action='NOTIFY',
            module='SERVICE',
            description=f"Lễ tân gửi thông báo nhắc chuẩn bị dịch vụ #{service_req.id} ({service_name}) cho bộ phận {dept_name} (Phòng {room_label}). {time_notice}",
            request=request
        )

        serializer = self.get_serializer(service_req, context={'request': request})
        return Response({
            'success': True,
            'message': f'Đã gửi thông báo nhắc chuẩn bị dịch vụ "{service_name}" cho bộ phận {dept_name} thành công!',
            'department': dept_name,
            'service_request_id': service_req.id,
            'status': service_req.status,
            'request_time': service_req.request_time,
            'data': serializer.data
        }, status=status.HTTP_200_OK)


    def _check_service_lock(self, service_req):
        """
        Kiểm tra điều kiện bắt đầu / thực hiện dịch vụ phòng (dùng chung cho PATCH đổi trạng thái và claim).
        Trả về Response lỗi 400 nếu bị khóa, hoặc None nếu được phép làm.
        - Dịch vụ vận chuyển luôn được phép.
        - Chưa gán phòng: chặn (ROOM_ASSIGNMENT_REQUIRED).
        - Chưa check-in: chặn ẩm thực / spa / giặt ủi (CHECKIN_REQUIRED); tiện ích buồng phòng vẫn được làm.
        """
        booking = service_req.booking
        if not booking:
            return None

        category_name = (service_req.service.category.name if service_req.service and service_req.service.category else "") or ""
        service_name = service_req.service.name if service_req.service else ""
        from ...notifications.signals import get_service_category_type
        cat_type = get_service_category_type(service_name, category_name)

        # Dịch vụ vận chuyển (xe đón tiễn sân bay) luôn được phép thực hiện trước
        if cat_type == 'transport':
            return None

        has_room = bool(booking.room and booking.room.room_number)
        is_checked_in = (booking.status == 'checked_in')

        # 1. Chưa gán phòng: Không thể thực hiện vì chưa biết mang vào phòng nào
        if not has_room:
            return Response({
                'success': False,
                'code': 'ROOM_ASSIGNMENT_REQUIRED',
                'message': f'Đơn #{booking.booking_code} chưa được gán phòng cụ thể. Vui lòng liên hệ Lễ tân gán số phòng trước khi thực hiện dịch vụ "{service_name}".'
            }, status=status.HTTP_400_BAD_REQUEST)

        # 2. Đã gán phòng nhưng khách chưa Check-in:
        # - Cho phép: Dịch vụ buồng phòng / tiện nghi phòng (Set gối, khăn, nệm, giường phụ, setup phòng...)
        # - Chặn: Dịch vụ ẩm thực (F&B), spa trị liệu, giặt ủi cần khách có mặt tại phòng
        if not is_checked_in and cat_type in ['fnb', 'spa', 'laundry']:
            service_group_label = "ẩm thực & đồ uống" if cat_type == 'fnb' else ("spa trị liệu" if cat_type == 'spa' else "giặt ủi")
            return Response({
                'success': False,
                'code': 'CHECKIN_REQUIRED',
                'message': f'Khách hàng đơn #{booking.booking_code} chưa hoàn tất thủ tục nhận phòng (Check-in). Dịch vụ {service_group_label} "{service_name}" yêu cầu khách có mặt tại phòng để phục vụ trực tiếp. Vui lòng đợi khách nhận phòng!'
            }, status=status.HTTP_400_BAD_REQUEST)

        return None


    def _check_staff_service_permission(self, user, service_req, action_name='xử lý'):
        """
        Kiểm tra phân quyền theo vai trò nghiệp vụ (RBAC) cho đơn dịch vụ:
        - Admin, Owner, Manager, Receptionist: Toàn quyền điều phối.
        - Service Staff: Xử lý F&B, Spa, Transport, Laundry, Amenities.
        - Housekeeper: Chỉ xử lý Amenities, Laundry hoặc dịch vụ buồng phòng / setup phòng.
        - Technician, Cashier: Không có nhiệm vụ xử lý đơn dịch vụ khách hàng.
        """
        if user.is_superuser:
            return None

        user_role = getattr(user, 'role', '')
        if user_role in ['admin', 'owner', 'manager', 'receptionist']:
            return None

        if user_role == 'technician':
            return Response({
                'success': False,
                'message': f'Vai trò Kỹ thuật viên không có nhiệm vụ {action_name} đơn dịch vụ khách hàng.'
            }, status=status.HTTP_403_FORBIDDEN)

        if user_role == 'cashier':
            return Response({
                'success': False,
                'message': f'Vai trò Thu ngân không có nhiệm vụ {action_name} đơn dịch vụ hiện trường.'
            }, status=status.HTTP_403_FORBIDDEN)

        category_name = (service_req.service.category.name if service_req.service and service_req.service.category else "") or ""
        service_name = service_req.service.name if service_req.service else ""
        from ...notifications.signals import get_service_category_type
        cat_type = get_service_category_type(service_name, category_name)

        if user_role == 'housekeeper' and cat_type in ['fnb', 'transport', 'spa']:
            return Response({
                'success': False,
                'message': f'Nhân viên Buồng phòng chỉ phụ trách dịch vụ tiện ích, đồ vải và setup phòng. Bạn không thể {action_name} đơn "{service_name}".'
            }, status=status.HTTP_403_FORBIDDEN)

        return None


    @action(detail=True, methods=['post'], url_path='claim')
    def claim(self, request, pk=None):
        """
        Nhân viên / Tài xế bấm nhận việc từ App Mobile:
        POST /api/services/requests/<id>/claim/
        """
        service_req = self.get_object()
        user = request.user
        if not user.is_authenticated:
            return Response({
                'success': False,
                'message': 'Vui lòng đăng nhập để tiếp nhận công việc.'
            }, status=status.HTTP_401_UNAUTHORIZED)

        user_role = getattr(user, 'role', '')
        is_staff_or_admin = (
            user.is_staff or 
            user.is_superuser or 
            (user_role and user_role != 'guest')
        )
        if not is_staff_or_admin:
            return Response({
                'success': False,
                'message': 'Chỉ nhân viên khách sạn mới có quyền tiếp nhận xử lý dịch vụ.'
            }, status=status.HTTP_403_FORBIDDEN)

        perm_resp = self._check_staff_service_permission(user, service_req, action_name='tiếp nhận')
        if perm_resp is not None:
            return perm_resp

        if service_req.status in ['completed', 'cancelled']:
            return Response({
                'success': False,
                'message': 'Yêu cầu dịch vụ này đã đóng (hoàn thành hoặc đã hủy), không thể tiếp nhận.'
            }, status=status.HTTP_400_BAD_REQUEST)

        # Chốt chặn chống tranh chấp / ghi đè đơn (Race Condition Claim Guard):
        # Nếu đơn đã có nhân viên hiện trường khác tiếp nhận (và không có cờ force), từ chối ghi đè.
        # Riêng các đơn cũ còn 'pending' nhưng trước đó lỡ bị gán cho nhóm quầy/điều phối (Lễ tân, Quản lý, Admin, Thu ngân)
        # vẫn cho phép nhân viên hiện trường bấm Tiếp nhận và nhận chuyển giao xử lý.
        is_dispatcher = bool(user.is_superuser or user_role in ['admin', 'owner', 'manager', 'receptionist'])
        force_claim = is_dispatcher and (str(request.data.get('force', '')).lower() in ['1', 'true', 'yes'])
        existing_assignee = service_req.assigned_staff
        existing_role = getattr(existing_assignee, 'role', '') if existing_assignee else ''
        is_pending_dispatcher_assigned = (
            service_req.status == 'pending'
            and existing_assignee is not None
            and (
                existing_assignee.is_superuser
                or existing_role in ['receptionist', 'manager', 'admin', 'owner', 'cashier']
            )
        )
        if existing_assignee and existing_assignee != user and not force_claim and not is_pending_dispatcher_assigned:
            assigned_name = existing_assignee.get_full_name().strip() or existing_assignee.username
            return Response({
                'success': False,
                'message': f'Đơn này đã được nhân viên "{assigned_name}" tiếp nhận xử lý trước đó.'
            }, status=status.HTTP_400_BAD_REQUEST)

        # Nhận việc khi đơn đang pending = chuyển sang in_progress -> phải qua cùng điều kiện khóa như PATCH
        if service_req.status == 'pending':
            lock_response = self._check_service_lock(service_req)
            if lock_response is not None:
                return lock_response

        # Gán nhân viên tiếp nhận
        service_req.assigned_staff = user
        update_fields = ['assigned_staff', 'updated_at']

        # Nếu là cuốc xe đưa đón: tự động đồng bộ tên + SĐT tài xế (và biển số nếu gửi kèm) vào transport_info
        from ..transport_utils import (
            is_transport_service_item,
            extract_transport_payload,
            embed_transport_info,
        )
        if is_transport_service_item(service_req.service):
            claim_transport = extract_transport_payload(request.data)
            staff_display = (user.get_full_name() or '').strip() or user.username
            if not claim_transport.get('driver_name') and staff_display:
                claim_transport['driver_name'] = staff_display
            staff_phone = (getattr(user, 'phone_number', None) or '').strip()
            if not claim_transport.get('driver_phone') and staff_phone:
                claim_transport['driver_phone'] = staff_phone
            if claim_transport:
                service_req.note = embed_transport_info(service_req.note, claim_transport, merge_existing=True)
                update_fields.append('note')

        # Nếu đang ở pending -> tự động chuyển sang in_progress
        if service_req.status == 'pending':
            service_req.status = 'in_progress'
            update_fields.append('status')

        service_req.save(update_fields=list(set(update_fields)))
        service_req.refresh_from_db()

        staff_name = user.get_full_name() or user.username
        service_name = service_req.service.name if service_req.service else "Dịch vụ"
        log_action(
            user=user,
            action='UPDATE',
            module='SERVICE',
            description=f"Nhân viên {staff_name} tiếp nhận yêu cầu #{service_req.id} ({service_name})",
            request=request
        )

        serializer = self.get_serializer(service_req, context={'request': request})
        return Response({
            'success': True,
            'message': f'Bạn đã tiếp nhận yêu cầu "{service_name}" (#{service_req.id}) thành công!',
            'data': serializer.data
        }, status=status.HTTP_200_OK)


    @action(detail=False, methods=['get'], url_path='assignable-staff')
    def assignable_staff(self, request):
        """
        Danh sách nhân viên hiện trường khả dụng để Lễ tân / Quản lý giao việc dịch vụ:
        GET /api/services/requests/assignable-staff/
        """
        user = request.user
        user_role = getattr(user, 'role', '')
        if not (user.is_authenticated and (user.is_superuser or user_role in ['admin', 'owner', 'manager', 'receptionist'])):
            return Response({
                'success': False,
                'message': 'Chỉ Quản lý hoặc Lễ tân mới có quyền xem danh sách nhân viên để phân công.'
            }, status=status.HTTP_403_FORBIDDEN)

        from django.db.models import Count, Q, Case, When, Value, IntegerField
        from ...users.models import User

        role_labels = {
            'service_staff': 'Nhân viên Phục vụ',
            'housekeeper': 'Buồng phòng',
            'technician': 'Kỹ thuật viên',
        }
        staff_qs = (
            User.objects.filter(
                role__in=['service_staff', 'housekeeper', 'technician'],
                is_active=True,
            )
            .exclude(pk=user.pk)
            .select_related('employee_profile')
            .annotate(
                active_tasks_count=Count(
                    'assigned_service_requests',
                    filter=Q(assigned_service_requests__status__in=['pending', 'in_progress', 'delivering']),
                ),
                role_order=Case(
                    When(role='service_staff', then=Value(1)),
                    When(role='housekeeper', then=Value(2)),
                    When(role='technician', then=Value(3)),
                    default=Value(4),
                    output_field=IntegerField(),
                ),
            )
            .order_by('role_order', 'active_tasks_count', 'first_name', 'username')
        )

        staff_list = []
        for s in staff_qs:
            profile = getattr(s, 'employee_profile', None)
            full_name = (s.get_full_name() or '').strip() or s.username
            staff_list.append({
                'id': s.id,
                'full_name': full_name,
                'username': s.username,
                'role': s.role,
                'role_display': role_labels.get(s.role, s.role),
                'phone_number': s.phone_number or '',
                'department': getattr(profile, 'department', '') or '',
                'position': getattr(profile, 'position', '') or '',
                'shift': getattr(profile, 'shift', '') or '',
                'active_tasks_count': s.active_tasks_count,
            })

        return Response({
            'success': True,
            'staff': staff_list,
            'data': staff_list,
        }, status=status.HTTP_200_OK)


    @action(detail=True, methods=['post'], url_path='assign')
    def assign_staff(self, request, pk=None):
        """
        Lễ tân / Quản lý phân công nhân viên / tài xế cho đơn:
        POST /api/services/requests/<id>/assign/
        Body: { "staff_id": 12 }
        """
        user = request.user
        user_role = getattr(user, 'role', '')
        if not (user.is_authenticated and (user.is_superuser or user_role in ['admin', 'owner', 'manager', 'receptionist'])):
            return Response({
                'success': False,
                'message': 'Chỉ Quản lý hoặc Lễ tân mới có quyền phân công nhân viên thực hiện dịch vụ.'
            }, status=status.HTTP_403_FORBIDDEN)
        service_req = self.get_object()
        if service_req.status in ['completed', 'cancelled']:
            return Response({
                'success': False,
                'message': 'Yêu cầu dịch vụ này đã đóng (hoàn thành hoặc đã hủy), không thể phân công nhân viên.'
            }, status=status.HTTP_400_BAD_REQUEST)
        staff_id = request.data.get('staff_id')
        if not staff_id:
            return Response({
                'success': False,
                'message': 'Vui lòng chọn nhân viên cần phân công.'
            }, status=status.HTTP_400_BAD_REQUEST)

        from ...users.models import User
        target_staff = User.objects.filter(pk=staff_id, is_active=True).first()
        if not target_staff:
            return Response({
                'success': False,
                'message': 'Không tìm thấy nhân viên được chỉ định.'
            }, status=status.HTTP_404_NOT_FOUND)

        assignable_roles = ['service_staff', 'housekeeper', 'technician']
        if target_staff.id == request.user.id or getattr(target_staff, 'role', '') not in assignable_roles:
            return Response({
                'success': False,
                'message': 'Chỉ được phân công cho nhân sự hiện trường (Phục vụ, Buồng phòng, Kỹ thuật) đang hoạt động.'
            }, status=status.HTTP_400_BAD_REQUEST)

        # Không cho phân công khởi động đơn đang pending nếu bị khóa (chưa gán phòng / chưa check-in đối với F&B, Spa, Giặt ủi)
        if service_req.status == 'pending':
            lock_response = self._check_service_lock(service_req)
            if lock_response is not None:
                return lock_response

        service_req.assigned_staff = target_staff
        update_fields = ['assigned_staff', 'updated_at']

        # Nếu là cuốc xe đưa đón: tự động đồng bộ tên + SĐT tài xế được phân công vào transport_info
        from ..transport_utils import (
            is_transport_service_item,
            extract_transport_payload,
            embed_transport_info,
            parse_transport_info,
            format_transport_summary,
        )
        is_transport = is_transport_service_item(service_req.service)
        if is_transport:
            assign_transport = extract_transport_payload(request.data)
            target_display = (target_staff.get_full_name() or '').strip() or target_staff.username
            if not assign_transport.get('driver_name') and target_display:
                assign_transport['driver_name'] = target_display
            target_phone = (getattr(target_staff, 'phone_number', None) or '').strip()
            if not assign_transport.get('driver_phone') and target_phone:
                assign_transport['driver_phone'] = target_phone
            if assign_transport:
                service_req.note = embed_transport_info(service_req.note, assign_transport, merge_existing=True)
                update_fields.append('note')

        if service_req.status == 'pending':
            service_req.status = 'in_progress'
            update_fields.append('status')

        service_req.save(update_fields=list(set(update_fields)))
        service_req.refresh_from_db()

        staff_name = target_staff.get_full_name() or target_staff.username
        service_name = service_req.service.name if service_req.service else "Dịch vụ"
        assigner_name = (request.user.get_full_name() or request.user.username) if request.user.is_authenticated else "Điều phối"
        room_label = (
            service_req.booking.room.room_number
            if service_req.booking and service_req.booking.room
            else "Chờ nhận phòng"
        )
        log_action(
            user=request.user if request.user.is_authenticated else None,
            action='UPDATE',
            module='SERVICE',
            description=f"Phân công yêu cầu #{service_req.id} ({service_name}) cho nhân viên {staff_name}",
            request=request
        )

        # Gửi thông báo trực tiếp (kèm Push Notification) tới nhân viên được phân công
        if target_staff.id != request.user.id:
            try:
                from ...notifications.models import Notification
                t_summary = format_transport_summary(parse_transport_info(service_req.note)) if is_transport else ''
                extra_trip = f" Lịch trình: {t_summary}." if t_summary else ''
                target_label = f"Phòng {room_label}" if (service_req.booking and service_req.booking.room) else room_label
                Notification.objects.create(
                    recipient=target_staff,
                    title=f"Được phân công: {service_name} ({target_label})",
                    message=f"{assigner_name} đã giao yêu cầu #{service_req.id} ({service_name}, SL: {service_req.quantity}) ({target_label}) cho bạn phụ trách.{extra_trip}",
                    notification_type='service',
                    priority='high',
                    action_url='/admin/services',
                )
            except Exception as e:
                print(f"Lỗi tạo thông báo phân công dịch vụ: {e}")

        serializer = self.get_serializer(service_req, context={'request': request})
        return Response({
            'success': True,
            'message': f'Đã phân công yêu cầu #{service_req.id} cho {staff_name} thành công!',
            'data': serializer.data
        }, status=status.HTTP_200_OK)
