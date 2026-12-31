from rest_framework import serializers
from django.db.models import Prefetch
from .models import Booking, BookingExtraService, Promotion, BookingGuest, CorporatePartner, GroupBooking, HotelSetting
from .cancel_policy import (
    get_cancellation_free_hours,
    get_group_cancel_eligibility,
    parse_group_cancel_request,
    parse_booking_refund_bank_info,
    strip_refund_bank_tag,
)
from ..rooms.models import Room, RoomCategory, MinibarCheck
from ..reviews.models import get_booking_review_eligibility
from ..users.models import User
import datetime


def optimize_booking_queryset(qs):
    """
    Tối ưu QuerySet Booking cho các API dạng danh sách (tránh N+1 query khi serialize hàng trăm đơn).
    Chỉ nên dùng cho API chỉ đọc (list / check-in-today / check-out-today): dữ liệu prefetch được cache
    nên không dùng cho các action vừa ghi DB vừa serialize lại cùng một object.
    """
    minibar_qs = MinibarCheck.objects.select_related('inspector')
    return qs.select_related(
        'guest', 'guest__guest_profile', 'guest__current_tier',
        'category', 'room', 'room__category', 'applied_promotion',
        'invoice', 'review', 'group_booking', 'group_booking__master_invoice',
    ).prefetch_related(
        'extra_services',
        'service_requests__service__category',
        'payments',
        'cash_outs',
        'guests',
        'category__images',
        'room__category__images',
        'group_booking__payments',
        'group_booking__cash_outs',
        Prefetch('minibar_checks', queryset=minibar_qs),
        Prefetch('room__minibar_checks', queryset=minibar_qs),
    )


def _ts(dt):
    """Khóa sắp xếp an toàn theo thời gian (None đứng trước)."""
    return dt.timestamp() if dt else 0


class PromotionSerializer(serializers.ModelSerializer):
    is_expired = serializers.SerializerMethodField()
    status_label = serializers.SerializerMethodField()

    class Meta:
        model = Promotion
        fields = [
            'id', 'code', 'name', 'discount_type', 'discount_value',
            'valid_from', 'valid_to', 'usage_limit', 'used_count',
            'min_order_value', 'max_discount_amount', 'is_active',
            'is_expired', 'status_label'
        ]

    def get_is_expired(self, obj):
        from django.utils import timezone
        if obj.valid_to and obj.valid_to < timezone.now():
            return True
        return False

    def get_status_label(self, obj):
        from django.utils import timezone
        now = timezone.now()
        if not obj.is_active:
            return 'Đã tạm dừng'
        if obj.valid_to and obj.valid_to < now:
            return 'Hết hạn'
        if obj.valid_from and obj.valid_from > now:
            return 'Sắp diễn ra'
        if obj.used_count >= obj.usage_limit:
            return 'Hết lượt dùng'
        return 'Đang diễn ra'


class BookingExtraServiceSerializer(serializers.ModelSerializer):
    total_price = serializers.SerializerMethodField()

    class Meta:
        model = BookingExtraService
        fields = ['id', 'service_name', 'quantity', 'price', 'total_price', 'added_time']

    def get_total_price(self, obj):
        return float((obj.price or 0) * (obj.quantity or 1))


class BookingGuestSerializer(serializers.ModelSerializer):
    id_type_display = serializers.CharField(source='get_id_type_display', read_only=True)

    class Meta:
        model = BookingGuest
        fields = [
            'id', 'booking', 'full_name', 'id_type', 'id_type_display',
            'id_number', 'date_of_birth', 'gender', 'nationality',
            'is_primary', 'created_at'
        ]
        read_only_fields = ['id', 'created_at']


class BookingSerializer(serializers.ModelSerializer):
    room_name = serializers.SerializerMethodField()
    room_number = serializers.SerializerMethodField()
    room_image = serializers.SerializerMethodField()
    category_id = serializers.SerializerMethodField()
    nights = serializers.SerializerMethodField()
    capacity = serializers.SerializerMethodField()
    guests = BookingGuestSerializer(many=True, read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    guest_name = serializers.SerializerMethodField()
    guest_phone = serializers.SerializerMethodField()
    guest_email = serializers.CharField(source='guest.email', read_only=True)
    guest_details = serializers.SerializerMethodField()
    promotion_code = serializers.CharField(source='applied_promotion.code', read_only=True, default=None)
    promotion_discount = serializers.SerializerMethodField()
    guest_tier_name = serializers.SerializerMethodField()
    guest_tier_percent = serializers.SerializerMethodField()
    daily_rate = serializers.SerializerMethodField()
    
    # Folio Balance & Financial Fields (Thanh Toán Lấp Đầy)
    room_charge = serializers.SerializerMethodField()
    service_charge = serializers.SerializerMethodField()
    total_amount = serializers.SerializerMethodField()
    paid_amount = serializers.SerializerMethodField()
    remaining_balance = serializers.SerializerMethodField()

    # Phụ phí & Dịch vụ phát sinh tại phòng (In-Room Services)
    extra_services = serializers.SerializerMethodField()
    extra_services_total = serializers.SerializerMethodField()
    pending_services = serializers.SerializerMethodField()
    selected_services = serializers.SerializerMethodField()
    room_amount = serializers.SerializerMethodField()
    grand_total_amount = serializers.SerializerMethodField()
    review = serializers.SerializerMethodField()
    can_review = serializers.SerializerMethodField()
    review_expired = serializers.SerializerMethodField()
    review_deadline = serializers.SerializerMethodField()
    review_days_remaining = serializers.SerializerMethodField()
    is_paid = serializers.SerializerMethodField()
    payment_status = serializers.SerializerMethodField()
    payment_method = serializers.SerializerMethodField()
    payment_method_display = serializers.SerializerMethodField()
    payments = serializers.SerializerMethodField()
    customer_type_display = serializers.CharField(source='get_customer_type_display', read_only=True)
    group_booking_code = serializers.CharField(source='group_booking.group_code', read_only=True, default=None)
    group_booking_name = serializers.CharField(source='group_booking.group_name', read_only=True, default=None)
    group_billing_type = serializers.CharField(source='group_booking.billing_type', read_only=True, default=None)
    is_company_all_inclusive = serializers.SerializerMethodField()
    is_group_deposit_paid = serializers.BooleanField(source='group_booking.is_deposit_paid', read_only=True, default=False)
    is_group_fully_paid = serializers.SerializerMethodField()
    group_deposit_amount = serializers.DecimalField(source='group_booking.deposit_amount', max_digits=12, decimal_places=0, read_only=True, default=0)
    group_total_amount = serializers.DecimalField(source='group_booking.total_amount', max_digits=12, decimal_places=0, read_only=True, default=0)
    group_deposit_status = serializers.SerializerMethodField()
    group_status = serializers.CharField(source='group_booking.status', read_only=True, default=None)
    group_payment_method = serializers.SerializerMethodField()
    group_payment_method_display = serializers.SerializerMethodField()
    group_cancel_request = serializers.SerializerMethodField()
    group_cancel_policy = serializers.SerializerMethodField()
    group_refunded_amount = serializers.SerializerMethodField()
    latest_inspection = serializers.SerializerMethodField()
    refunded_amount = serializers.SerializerMethodField()
    refund_bank_info = serializers.SerializerMethodField()

    class Meta:
        model = Booking
        fields = [
            'id',
            'booking_code',
            'customer_type',
            'customer_type_display',
            'company_name',
            'company_tax_code',
            'company_address',
            'group_booking',
            'group_booking_code',
            'group_booking_name',
            'group_billing_type',
            'is_company_all_inclusive',
            'is_master_billed',
            'is_group_deposit_paid',
            'is_group_fully_paid',
            'group_deposit_amount',
            'group_total_amount',
            'group_deposit_status',
            'group_status',
            'group_payment_method',
            'group_payment_method_display',
            'group_cancel_request',
            'group_cancel_policy',
            'group_refunded_amount',
            'latest_inspection',
            'review',
            'can_review',
            'review_expired',
            'review_deadline',
            'review_days_remaining',
            'category',
            'room',
            'room_name',
            'room_number',
            'room_image',
            'category_id',
            'guest',
            'guest_name',
            'guest_phone',
            'guest_email',
            'guest_details',
            'identity_card',
            'check_in_date',
            'check_out_date',
            'actual_check_in',
            'actual_check_out',
            'nights',
            'capacity',
            'daily_rate',
            'guests',
            'promotion_code',
            'promotion_discount',
            'membership_discount',
            'guest_tier_name',
            'guest_tier_percent',
            'room_charge',
            'service_charge',
            'total_amount',
            'paid_amount',
            'refunded_amount',
            'refund_bank_info',
            'remaining_balance',
            'room_amount',
            'extra_services',
            'extra_services_total',
            'pending_services',
            'selected_services',
            'grand_total_amount',
            'status',
            'status_display',
            'is_paid',
            'payment_status',
            'payment_method',
            'payment_method_display',
            'payments',
            'note',
            'internal_note',
            'created_at',
            'updated_at'
        ]
        read_only_fields = ['id', 'booking_code', 'actual_check_in', 'actual_check_out', 'created_at', 'updated_at']

    def _memo(self, key, obj, fn):
        """Cache kết quả tính toán theo từng đơn trong phạm vi 1 lần serialize (tránh tính lặp nhiều lần)."""
        store = self.__dict__.setdefault('_memo_store', {})
        cache_key = (key, obj.pk)
        if cache_key not in store:
            store[cache_key] = fn(obj)
        return store[cache_key]

    def get_extra_services(self, obj):
        return self._memo('extra_services', obj, self._compute_extra_services)

    def _compute_extra_services(self, obj):
        import re
        services_list = []
        synced_service_signatures = set()

        # 1. Nguồn chuẩn xác nhất cho các món gọi tại phòng: các ServiceRequest đã hoàn thành (completed)
        # Xác định dịch vụ phát sinh đã được thanh toán chưa:
        # Khi checkout thành công có invoice status == 'paid'
        services_is_paid = bool(
            obj.status in ['completed', 'checked_out'] and 
            hasattr(obj, 'invoice') and 
            obj.invoice and 
            obj.invoice.status == 'paid'
        )

        # Xác định phương thức thanh toán THỰC TẾ của từng khoản dịch vụ:
        # 1) Ưu tiên payment_method đã lưu trực tiếp trên ServiceRequest / BookingExtraService.
        # 2) Khớp payment gắn trực tiếp (SVC-REQ-<id>).
        # 3) Với dữ liệu cũ chưa lưu payment_method: khớp theo thứ tự thời gian (tăng dần) và lũy kế tiền
        #    của các đợt thanh toán COMPLETED, sau đó mới fallback về đợt quyết toán cuối cùng.
        from ..payments.methods import canonical_payment_channel

        completed_pays = sorted(
            (p for p in obj.payments.all() if p.payment_status == 'COMPLETED'),
            key=lambda p: (_ts(p.created_at), p.id or 0)
        )
        by_txn = {str(p.transaction_id): p for p in completed_pays if p.transaction_id}
        checkout_pay = next(
            (p for p in reversed(completed_pays) if str(p.transaction_id or '').startswith('TXN-CHECKOUT')),
            None
        )
        room_pay_ids = {id(p) for p in completed_pays if str(p.transaction_id or '').startswith(('TXN-BK-', 'TXN-INV-'))}
        loose_pool = [
            p for p in completed_pays
            if str(p.transaction_id or '').startswith('TXN-')
            and not str(p.transaction_id).startswith('TXN-CHECKOUT')
            and id(p) not in room_pay_ids
        ]

        all_bes_list = list(obj.extra_services.all())

        def _norm_pm(raw_pm):
            ch = canonical_payment_channel(raw_pm)
            return ch or (str(raw_pm).upper() if raw_pm else None)

        for req in sorted((r for r in obj.service_requests.all() if r.status != 'cancelled'), key=lambda r: _ts(r.created_at)):
            clean_item_name = (req.service.name if req.service else 'Dịch vụ phòng').strip()
            total = float(req.total_price or ((req.service.price if req.service else 0) * req.quantity))
            
            # Ghi nhớ signature để chống trùng lặp với BookingExtraService
            sig = (clean_item_name.lower(), req.quantity, total)
            synced_service_signatures.add(sig)

            stored_pm = getattr(req, 'payment_method', None)
            if not stored_pm:
                # Dự phòng từ bản ghi BookingExtraService đồng bộ tương ứng (nếu có)
                req_tag = f"[yêu cầu #{req.id}]"
                addon_name = f"{clean_item_name.lower()} [đặt kèm]"
                for bes_item in all_bes_list:
                    bname_low = (bes_item.service_name or '').strip().lower()
                    if req_tag in bname_low or (bname_low == addon_name and bes_item.quantity == req.quantity):
                        if getattr(bes_item, 'payment_method', None):
                            stored_pm = bes_item.payment_method
                            break

            item_is_paid = bool(getattr(req, 'is_paid', False) or services_is_paid)
            req_note_low = (req.note or '').lower()
            is_grp_contract = (
                'đặt kèm đoàn' in req_note_low
                or 'xe đưa đón sân bay cho đoàn' in req_note_low
            )
            services_list.append({
                'id': f"req_{req.id}",
                'source': 'service_request',
                'service_name': clean_item_name,
                'quantity': req.quantity,
                'price': float(req.service.price if req.service else 0),
                'total_price': total,
                'status': req.status,
                'status_display': req.get_status_display(),
                'is_paid': item_is_paid,
                'is_group_contract_item': is_grp_contract,
                'payment_method': None,
                'added_time': req.updated_at.isoformat() if req.updated_at else (req.created_at.isoformat() if req.created_at else None),
                '_stored_pm': stored_pm,
                '_txn_id': f"SVC-REQ-{req.id}",
                '_created_ts': _ts(req.created_at),
            })

        # 2. Lấy thêm các phụ phí phát sinh thủ công từ BookingExtraService (VD: Giặt ủi, đền bù, minibar)
        # Bỏ qua hoàn toàn các dòng trùng lặp đã được tính từ ServiceRequest
        for bes in sorted(all_bes_list, key=lambda b: _ts(b.added_time)):
            raw_name = (bes.service_name or '').strip()

            # Nếu dòng này được sinh tự động từ ServiceRequest (chứa [Yêu cầu #ID]) -> bỏ qua vì đã nạp ở bước 1
            if re.search(r'\[Yêu cầu #\d+\]', raw_name, re.IGNORECASE):
                continue

            # Chuẩn hóa tên: giữ lại nhãn Đền bù hư hại / Minibar và bỏ các đuôi phụ trợ như '(x2)' hoặc '[P.101]'
            clean_name = re.sub(r'\(x\d+\)', '', raw_name)
            clean_name = re.sub(r'\[Đền bù hư hại\]\s*', 'Đền bù hư hại: ', clean_name, flags=re.IGNORECASE)
            clean_name = re.sub(r'\[Minibar\]\s*', 'Minibar: ', clean_name, flags=re.IGNORECASE)
            clean_name = re.sub(r'\[.*?\]', '', clean_name).strip()
            total = float((bes.price or 0) * (bes.quantity or 1))

            is_bes_grp_contract = '[đặt kèm đoàn]' in raw_name.lower()

            # Kiểm tra nếu tên món, số lượng hoặc tổng tiền khớp với món đã có trong danh sách
            is_duplicate = False
            for existing in services_list:
                if existing['service_name'].lower() == clean_name.lower():
                    if existing['quantity'] == bes.quantity or abs(existing['total_price'] - total) < 1.0:
                        if is_bes_grp_contract:
                            existing['is_group_contract_item'] = True
                        is_duplicate = True
                        break

            if is_duplicate:
                continue

            item_is_paid = bool(getattr(bes, 'is_paid', False) or services_is_paid)
            services_list.append({
                'id': bes.id,
                'source': 'extra_service',
                'service_name': clean_name or raw_name,
                'quantity': bes.quantity,
                'price': float(bes.price or 0),
                'total_price': total,
                'is_paid': item_is_paid,
                'is_group_contract_item': is_bes_grp_contract,
                'payment_method': None,
                'added_time': bes.added_time.isoformat() if bes.added_time else None,
                '_stored_pm': getattr(bes, 'payment_method', None),
                '_txn_id': None,
                '_created_ts': _ts(bes.added_time),
            })

        # 3. Phân giải payment_method theo thứ tự thời gian phát sinh dịch vụ
        consumed_loose_ids = set()
        # Pass 3a: Gán các khoản có payment_method lưu trong DB, có SVC-REQ-<id>, hoặc khớp chính xác 1 payment lẻ
        for item in sorted(services_list, key=lambda it: it['_created_ts']):
            if not item['is_paid']:
                continue
            if item['_stored_pm']:
                item['payment_method'] = _norm_pm(item['_stored_pm'])
                continue
            txn_id = item['_txn_id']
            if txn_id and txn_id in by_txn:
                item['payment_method'] = _norm_pm(by_txn[txn_id].payment_method)
                item['_paid_by_svc_txn'] = True
                continue
            for p in loose_pool:
                if id(p) not in consumed_loose_ids and abs(float(p.amount) - float(item['total_price'])) < 1.0:
                    consumed_loose_ids.add(id(p))
                    item['payment_method'] = _norm_pm(p.payment_method)
                    item['_paid_by_loose_exact'] = True
                    break

        # Pass 3b: Với các khoản cũ chưa có payment_method trong DB, khớp theo mốc thời gian + lũy kế các đợt thanh toán
        non_svc_pays = [
            p for p in completed_pays
            if not str(p.transaction_id or '').startswith('SVC-REQ-')
            and id(p) not in consumed_loose_ids
        ]
        pay_timeline = []
        cum_paid = 0.0
        for p in non_svc_pays:
            cum_paid += float(p.amount or 0)
            pay_timeline.append((p, _ts(p.created_at), cum_paid))

        is_group_sub = bool(getattr(obj, 'group_booking_id', None))
        effective_room_base = 0.0 if is_group_sub else float(self.get_room_charge(obj) or 0.0)
        running_svc_needed = 0.0

        for item in sorted(services_list, key=lambda it: it['_created_ts']):
            if not item['is_paid']:
                continue
            if not item.get('_paid_by_svc_txn') and not item.get('_paid_by_loose_exact'):
                running_svc_needed += float(item['total_price'] or 0)
            if item['payment_method']:
                continue

            item_ts = item['_created_ts']
            matched_pm = None
            for p, p_ts, p_cum in pay_timeline:
                if (item_ts == 0.0 or p_ts >= item_ts) and (p_cum + 1.0 >= effective_room_base + running_svc_needed):
                    matched_pm = _norm_pm(p.payment_method)
                    break

            if not matched_pm:
                if checkout_pay:
                    matched_pm = _norm_pm(checkout_pay.payment_method)
                elif non_svc_pays:
                    matched_pm = _norm_pm(non_svc_pays[-1].payment_method)
                elif completed_pays:
                    matched_pm = _norm_pm(completed_pays[-1].payment_method)
                else:
                    matched_pm = 'CASH'

            item['payment_method'] = matched_pm

        for item in services_list:
            item.pop('_stored_pm', None)
            item.pop('_txn_id', None)
            item.pop('_created_ts', None)
            item.pop('_paid_by_svc_txn', None)
            item.pop('_paid_by_loose_exact', None)

        return services_list

    def get_extra_services_total(self, obj):
        extra_list = self.get_extra_services(obj)
        return float(sum(item.get('total_price', 0) for item in extra_list))

    def get_pending_services(self, obj):
        # Lấy các yêu cầu dịch vụ đang chuẩn bị hoặc chờ phục vụ để Lễ tân theo dõi tiến độ
        from ..services.transport_utils import strip_transport_tag, parse_transport_info
        pending_list = []
        for req in sorted((r for r in obj.service_requests.all() if r.status in ('pending', 'in_progress')), key=lambda r: _ts(r.created_at)):
            clean_item_name = (req.service.name if req.service else 'Dịch vụ phòng').strip()
            pending_list.append({
                'id': f"req_{req.id}",
                'raw_id': req.id,
                'service_name': clean_item_name,
                'quantity': req.quantity,
                'price': float(req.service.price if req.service else 0),
                'total_price': float(req.total_price or ((req.service.price if req.service else 0) * req.quantity)),
                'status': req.status,
                'status_display': req.get_status_display(),
                'is_paid': getattr(req, 'is_paid', False),
                'note': strip_transport_tag(req.note),
                'transport_info': parse_transport_info(req.note),
                'request_time': req.request_time.isoformat() if req.request_time else (req.created_at.isoformat() if req.created_at else None)
            })
        return pending_list

    def get_selected_services(self, obj):
        """
        Danh sách tất cả dịch vụ đi kèm / đặt kèm của đơn đặt phòng.
        Bao gồm cả các dịch vụ được khách chọn trong lúc booking trực tuyến.
        """
        from ..services.transport_utils import strip_transport_tag, parse_transport_info
        services_list = []
        request = self.context.get('request')
        for req in sorted(obj.service_requests.all(), key=lambda r: _ts(r.created_at)):
            svc = req.service
            if not svc:
                continue
            img_url = ''
            if svc.image:
                try:
                    img_url = request.build_absolute_uri(svc.image.url) if request else svc.image.url
                except Exception:
                    img_url = ''
            if not img_url:
                img_url = svc.image_url or ''
            
            unit_price = float(getattr(req, 'unit_price', 0) or (svc.price if svc else 0) or 0)
            total = float(req.total_price or (unit_price * req.quantity))
            services_list.append({
                'id': req.id,
                'service_id': svc.id,
                'service_name': svc.name,
                'category_name': svc.category.name if svc.category else '',
                'category_icon': svc.category.icon if svc.category else '',
                'unit_price': unit_price,
                'quantity': req.quantity,
                'total_price': total,
                'status': req.status,
                'status_display': req.get_status_display(),
                'is_paid': getattr(req, 'is_paid', False),
                'request_time': req.request_time.isoformat() if req.request_time else None,
                'image': img_url,
                'note': strip_transport_tag(req.note),
                'transport_info': parse_transport_info(req.note)
            })
        return services_list

    # =========================================================================
    # FOLIO BALANCE & FINANCIAL CALCULATIONS (THANH TOÁN LẤP ĐẦY PMS)
    # =========================================================================
    def get_room_charge(self, obj):
        """
        room_charge: Tiền phòng thuần túy (Giá phòng * Số đêm - Giảm giá nếu có).
        Tuyệt đối không lấy nhầm model.total_amount khi chưa trừ tiền dịch vụ đặt kèm.
        """
        # 1. Ưu tiên lấy từ Invoice nếu đã có hóa đơn
        try:
            if hasattr(obj, 'invoice') and obj.invoice and obj.invoice.room_charge is not None:
                return float(obj.invoice.room_charge)
        except Exception:
            pass

        # 2. Tính trực tiếp từ đơn giá hạng phòng và số đêm lưu trú
        nights = self.get_nights(obj)
        daily_rate = self.get_daily_rate(obj)
        if daily_rate > 0 and nights > 0:
            subtotal = float(daily_rate * nights)
            membership_disc = float(obj.membership_discount or 0)
            promo_disc = float(self.get_promotion_discount(obj) or 0)
            return max(0.0, float(subtotal - membership_disc - promo_disc))

        # 3. Fallback: Nếu không có daily_rate, lấy model.total_amount trừ đi toàn bộ dịch vụ đặt kèm
        all_services_total = float(sum(
            float(r.total_price or ((getattr(r, 'unit_price', 0) or (r.service.price if r.service else 0)) * r.quantity))
            for r in obj.service_requests.all() if r.status != 'cancelled'
        ))
        model_total = getattr(obj, 'total_amount', None)
        if model_total is not None and float(model_total) > 0:
            val = float(model_total)
            if all_services_total > 0 and val >= all_services_total:
                return float(val - all_services_total)
            return val

        return 0.0

    def get_service_charge(self, obj):
        """
        service_charge: Tổng tiền toàn bộ dịch vụ phát sinh & dịch vụ đặt kèm (gồm cả ServiceRequest và BookingExtraService).
        """
        return float(self.get_extra_services_total(obj))

    def get_total_amount(self, obj):
        """
        total_amount: room_charge + service_charge (tổng tiền cuối cùng bao gồm tiền phòng và dịch vụ).
        """
        return float(self.get_room_charge(obj) + self.get_service_charge(obj))

    def get_paid_amount(self, obj):
        """
        paid_amount: CỰC KỲ QUAN TRỌNG.
        Query SUM cột amount từ bảng Payment liên kết với booking này
        NHƯNG chỉ lấy những record có status là COMPLETED.
        Tránh cộng trùng tiền dịch vụ đặt kèm (add-on) đã gộp sẵn trong giao dịch Payment ban đầu.
        """
        extra_list = self.get_extra_services(obj)
        is_group_master_billed = bool(obj.group_booking_id and getattr(obj, 'is_master_billed', True))
        # Với phòng thuộc đoàn (Master-Billing): các dịch vụ [Đặt kèm đoàn] / xe đưa đón đoàn
        # được quyết toán qua Hóa đơn tổng đoàn, không tính vào khoản thanh toán lẻ của phòng con.
        paid_svc_total = float(sum(
            item.get('total_price', 0)
            for item in extra_list
            if item.get('is_paid') and not (is_group_master_billed and item.get('is_group_contract_item'))
        ))

        try:
            completed_payments = [p for p in obj.payments.all() if p.payment_status == 'COMPLETED']
            if completed_payments:
                total_from_payments = float(sum(p.amount for p in completed_payments))
                if paid_svc_total > 0:
                    if is_group_master_billed:
                        # Phòng thuộc đoàn (Master-Billing): khách lẻ chỉ trả dịch vụ phát sinh
                        return max(total_from_payments, paid_svc_total)
                    room_charge = float(self.get_room_charge(obj))
                    svc_payments_total = float(sum(
                        p.amount for p in completed_payments
                        if p.transaction_id and str(p.transaction_id).startswith('SVC-')
                    ))
                    # Phần tiền dịch vụ đã được bao gồm trong các giao dịch Payment
                    if total_from_payments >= room_charge:
                        covered_svc = max(svc_payments_total, total_from_payments - room_charge)
                    else:
                        covered_svc = svc_payments_total
                    uncovered_paid_svc = max(0.0, paid_svc_total - covered_svc)
                    total_from_payments += uncovered_paid_svc
                return total_from_payments
        except Exception:
            pass

        # Fallback an toàn cho dữ liệu cũ (chưa sinh bản ghi Payment)
        paid = 0.0
        if not is_group_master_billed:
            if obj.status in ['paid', 'PAID']:
                paid = float(self.get_room_charge(obj))
            elif hasattr(obj, 'invoice') and obj.invoice and obj.invoice.status == 'paid':
                paid = float(self.get_room_charge(obj))
            else:
                note_lower = (obj.note or '').lower()
                if 'vietqr: đã thanh toán' in note_lower or 'đã thanh toán thành công' in note_lower:
                    paid = float(self.get_room_charge(obj))

        if paid_svc_total > 0:
            paid += float(paid_svc_total)

        return paid

    def get_refunded_amount(self, obj):
        try:
            vouchers = [
                v for v in obj.cash_outs.all()
                if getattr(v, 'voucher_type', '') in ('REFUND_CANCEL', 'REFUND_DEPOSIT')
            ]
            return float(sum(v.amount for v in vouchers))
        except Exception:
            return 0.0

    def get_refund_bank_info(self, obj):
        return parse_booking_refund_bank_info(obj)

    def get_group_refunded_amount(self, obj):
        if not obj.group_booking:
            return 0.0
        try:
            vouchers = [
                v for v in obj.group_booking.cash_outs.all()
                if getattr(v, 'voucher_type', '') in ('REFUND_CANCEL', 'REFUND_DEPOSIT')
            ]
            return float(sum(v.amount for v in vouchers))
        except Exception:
            return 0.0

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if data.get('internal_note'):
            data['internal_note'] = strip_refund_bank_tag(data['internal_note'])
        return data

    def get_is_company_all_inclusive(self, obj):
        return bool(obj.group_booking and getattr(obj.group_booking, 'billing_type', 'ROOM_ONLY') == 'ALL_INCLUSIVE')

    def get_remaining_balance(self, obj):
        """
        remaining_balance: total_amount - paid_amount.
        Số tiền dương là khách nợ cần thu thêm, số 0 là hòa, số âm là phải thối lại.
        Đối với phòng thuộc đoàn có tính tiền vào hóa đơn tổng (is_master_billed=True hoặc group_booking),
        tiền phòng do đoàn/công ty thanh toán tập trung:
        - Nếu ALL_INCLUSIVE: Công ty trả toàn bộ (cả phòng & dịch vụ phát sinh), khách lẻ còn nợ = 0đ.
        - Nếu ROOM_ONLY: Công ty chỉ trả tiền phòng, khách lẻ tự trả dịch vụ phát sinh tại phòng.
        """
        if obj.group_booking_id and getattr(obj, 'is_master_billed', True):
            if self.get_is_company_all_inclusive(obj):
                return 0.0
            # Chỉ tính công nợ đối với dịch vụ phát sinh cá nhân của phòng lẻ;
            # loại trừ dịch vụ/xe đặt kèm theo Hợp đồng đoàn (đã quyết toán trên Master Invoice)
            extra_list = self.get_extra_services(obj)
            personal_service_charge = float(sum(
                item.get('total_price', 0)
                for item in extra_list
                if not item.get('is_group_contract_item')
            ))
            direct_paid = self.get_paid_amount(obj)
            return float(max(0.0, personal_service_charge - direct_paid))

        if obj.status in ['completed', 'checked_out']:
            # Nếu vẫn còn khoản phát sinh/hậu kiểm minibar chưa thanh toán (is_paid=False),
            # phải hiển thị đúng số nợ thay vì ẩn thành 0đ
            unpaid_extra = sum(
                float(es.price or 0) * int(es.quantity or 1)
                for es in obj.extra_services.all()
                if not es.is_paid
            )
            return float(max(0.0, unpaid_extra))

        total = self.get_total_amount(obj)
        paid = self.get_paid_amount(obj)
        return float(max(0.0, total - paid))

    def get_promotion_discount(self, obj):
        if not obj.applied_promotion:
            return 0.0
        nights = self.get_nights(obj)
        daily_rate = self.get_daily_rate(obj)
        subtotal = float(daily_rate * nights)
        membership_disc = float(obj.membership_discount or 0)

        # 1. Ưu tiên đối chiếu theo tiền phòng thuần đã chốt trên Invoice (không bị lẫn tiền dịch vụ đặt kèm)
        try:
            if hasattr(obj, 'invoice') and obj.invoice and obj.invoice.room_charge is not None and float(obj.invoice.room_charge) > 0:
                pure_room_charge = float(obj.invoice.room_charge)
                if subtotal > 0:
                    actual_promo = max(0.0, round(subtotal - pure_room_charge - membership_disc))
                    if actual_promo > 0:
                        return float(actual_promo)
        except Exception:
            pass

        # 2. Tính trực tiếp theo cấu hình mã khuyến mãi trên tiền phòng gốc (đồng bộ với analytics_mixin & frontdesk_mixin)
        promo = obj.applied_promotion
        if subtotal > 0 and promo:
            if getattr(promo, 'discount_type', None) == 'percentage':
                calc_promo = (subtotal * float(promo.discount_value or 0)) / 100.0
                if getattr(promo, 'max_discount_amount', None):
                    calc_promo = min(calc_promo, float(promo.max_discount_amount))
                return float(round(max(0.0, calc_promo)))
            return float(round(max(0.0, min(subtotal, float(promo.discount_value or 0)))))

        return 0.0

    def get_guest_tier_name(self, obj):
        if obj.guest and getattr(obj.guest, 'current_tier', None):
            return obj.guest.current_tier.name
        return None

    def get_guest_tier_percent(self, obj):
        if obj.guest and getattr(obj.guest, 'current_tier', None):
            return float(obj.guest.current_tier.discount_percent or 0)
        return 0.0

    # Tương thích ngược với các components cũ
    def get_room_amount(self, obj):
        return self.get_room_charge(obj)

    def get_grand_total_amount(self, obj):
        return self.get_total_amount(obj)

    def validate_identity_card(self, value):
        val = str(value or '').strip()
        if not val:
            raise serializers.ValidationError("Số CCCD / Hộ chiếu là bắt buộc theo quy định lưu trú.")
        if len(val) < 8 or len(val) > 20:
            raise serializers.ValidationError("Số CCCD / Hộ chiếu phải có độ dài từ 8 đến 20 ký tự.")
        return val

    def get_room_name(self, obj):
        if obj.category:
            return obj.category.name
        if obj.room and obj.room.category:
            return obj.room.category.name
        return "Phòng tiêu chuẩn"

    def get_room_number(self, obj):
        if obj.room:
            return obj.room.room_number
        return None

    def get_room_image(self, obj):
        cat = obj.category or (obj.room.category if obj.room else None)
        if cat:
            imgs = list(cat.images.all())
            feature_img = next((i for i in imgs if i.is_feature), None) or (imgs[0] if imgs else None)
            if feature_img and feature_img.image:
                request = self.context.get('request')
                if request:
                    return request.build_absolute_uri(feature_img.image.url)
                return feature_img.image.url
        return None

    def get_category_id(self, obj):
        if obj.category:
            return obj.category.id
        if obj.room and obj.room.category:
            return obj.room.category.id
        return None

    def get_nights(self, obj):
        if obj.check_in_date and obj.check_out_date:
            try:
                delta = (obj.check_out_date - obj.check_in_date).days
                return max(1, delta)
            except Exception:
                return 1
        return 1

    def get_capacity(self, obj):
        cat = obj.category or (obj.room.category if obj.room else None)
        if cat and cat.capacity:
            return cat.capacity
        return 2

    def get_guest_name(self, obj):
        # 1. Ưu tiên lấy tên khách đại diện phòng từ danh sách BookingGuest
        try:
            all_guests = list(obj.guests.all())
            primary_guest = next((g for g in all_guests if g.is_primary), None) or (all_guests[0] if all_guests else None)
            if primary_guest and primary_guest.full_name:
                return primary_guest.full_name
        except Exception:
            pass

        # 2. Lấy tên từ User tài khoản đặt phòng
        if obj.guest:
            full_name = obj.guest.get_full_name().strip()
            if not full_name:
                full_name = f"{obj.guest.first_name or ''} {obj.guest.last_name or ''}".strip()
            return full_name or obj.guest.username
        return "Khách vãng lai"

    def get_guest_phone(self, obj):
        if obj.guest and obj.guest.phone_number:
            return obj.guest.phone_number
        if obj.internal_note and 'SĐT:' in obj.internal_note:
            import re
            m = re.search(r'SĐT:\s*([0-9\+\-\s]+)', obj.internal_note)
            if m:
                raw = m.group(1).strip()
                cleaned = ''.join(c for c in raw if c.isdigit() or c in '+- ')
                return cleaned.split(' ')[0].strip()
        return ''

    def get_guest_details(self, obj):
        if not obj.guest:
            return None
        profile = getattr(obj.guest, 'guest_profile', None)
        return {
            'id': obj.guest.id,
            'full_name': self.get_guest_name(obj),
            'phone_number': self.get_guest_phone(obj),
            'email': obj.guest.email or '',
            'id_type': (profile.id_type if profile and profile.id_type else 'CCCD'),
            'id_number': (profile.id_card_number if profile and profile.id_card_number else obj.identity_card) or '',
            'date_of_birth': (profile.date_of_birth.strftime('%Y-%m-%d') if profile and profile.date_of_birth else ''),
            'gender': (profile.gender if profile and profile.gender else 'Nam'),
            'nationality': (profile.nationality if profile and profile.nationality else 'Việt Nam'),
            'preferences': (profile.preferences if profile and profile.preferences else ''),
        }

    def get_daily_rate(self, obj):
        cat = obj.category or (obj.room.category if obj.room else None)
        if cat:
            return float(cat.promo_price or cat.base_price or 0)
        nights = self.get_nights(obj)
        if obj.total_amount and nights > 0:
            return float(obj.total_amount / nights)
        return float(obj.total_amount or 0)

    def get_review(self, obj):
        try:
            if hasattr(obj, 'review') and obj.review:
                rev = obj.review
                return {
                    'id': rev.id,
                    'cleanliness_score': rev.cleanliness_score,
                    'service_score': rev.service_score,
                    'location_score': rev.location_score,
                    'value_score': rev.value_score,
                    'overall_rating': rev.overall_rating,
                    'comment': rev.comment,
                    'admin_reply': rev.admin_reply,
                    'is_visible': rev.is_visible,
                    'created_at': rev.created_at,
                }
        except Exception:
            pass
        return None

    def _get_review_eligibility(self, obj):
        return self._memo('review_eligibility', obj, lambda b: get_booking_review_eligibility(b))

    def get_can_review(self, obj):
        return self._get_review_eligibility(obj)['can_review']

    def get_review_expired(self, obj):
        return self._get_review_eligibility(obj)['is_expired']

    def get_review_deadline(self, obj):
        deadline = self._get_review_eligibility(obj)['deadline']
        return deadline.isoformat() if deadline else None

    def get_review_days_remaining(self, obj):
        info = self._get_review_eligibility(obj)
        if not info['can_review']:
            return 0 if info['is_expired'] else None
        return info['days_remaining']

    def _is_fully_paid_by_payments(self, obj, all_payments):
        from decimal import Decimal
        total_paid = sum(
            Decimal(str(p.amount or 0))
            for p in all_payments
            if p.payment_status == 'COMPLETED'
        )
        expected_total = Decimal(str(obj.total_amount or 0))
        return total_paid > Decimal('0') and (
            expected_total <= Decimal('0') or total_paid >= (expected_total - Decimal('1000'))
        )

    def get_is_paid(self, obj):
        # Đơn đã hủy hoặc không đến không được coi là đã thanh toán
        if obj.status in ['cancelled', 'no_show']:
            return False
        # Đơn đã thanh toán, đã trả phòng hoặc đã hoàn tất quyết toán
        if obj.status in ['paid', 'PAID', 'completed', 'checked_out']:
            return True
        try:
            if hasattr(obj, 'invoice') and obj.invoice and obj.invoice.status == 'paid':
                return True
        except Exception:
            pass
        try:
            all_payments = list(obj.payments.all())
            if self._is_fully_paid_by_payments(obj, all_payments):
                return True
        except Exception:
            pass
        note_lower = (obj.note or '').lower()
        if 'vietqr: đã thanh toán' in note_lower or 'đã thanh toán thành công' in note_lower:
            return True
        return False

    def get_payment_status(self, obj):
        # Đơn đã hủy hoặc không đến trả về trạng thái tương ứng, không được coi là COMPLETED
        if obj.status == 'cancelled':
            return 'CANCELLED'
        if obj.status == 'no_show':
            return 'NO_SHOW'
        # 1. Kiểm tra trực tiếp bảng Payment (phải đủ tổng tiền đơn mới coi là COMPLETED)
        try:
            all_payments = list(obj.payments.all())
            if self._is_fully_paid_by_payments(obj, all_payments):
                return 'COMPLETED'
            if any(p.payment_status == 'PENDING' for p in all_payments):
                return 'PENDING'
            if any(p.payment_status == 'COMPLETED' for p in all_payments):
                return 'PENDING'
        except Exception:
            pass
        # 2. Kiểm tra hóa đơn
        try:
            if hasattr(obj, 'invoice') and obj.invoice and obj.invoice.status == 'paid':
                return 'COMPLETED'
        except Exception:
            pass
        # 3. Kiểm tra trạng thái đơn đặt phòng (Đã thanh toán / Đã hoàn tất / Đã trả phòng)
        if obj.status in ['paid', 'PAID', 'completed', 'checked_out']:
            return 'COMPLETED'
        # 4. Kiểm tra ghi chú xác nhận thanh toán thành công thực tế
        note_lower = (obj.note or '').lower()
        if 'vietqr: đã thanh toán' in note_lower or 'đã thanh toán thành công' in note_lower:
            return 'COMPLETED'
        return 'UNPAID'

    def get_payments(self, obj):
        try:
            return [
                {
                    'id': p.id,
                    'amount': float(p.amount),
                    'payment_method': p.payment_method,
                    'payment_status': p.payment_status,
                    'transaction_id': p.transaction_id,
                    'created_at': p.created_at.isoformat() if p.created_at else None,
                }
                for p in sorted(obj.payments.all(), key=lambda p: _ts(p.created_at))
            ]
        except Exception:
            return []

    def get_payment_method(self, obj):
        # 1. Kiểm tra trực tiếp bảng Payment: phát hiện thanh toán hỗn hợp (MIXED)
        try:
            all_payments = list(obj.payments.all())
            completed_payments = sorted((p for p in all_payments if p.payment_status == 'COMPLETED'), key=lambda p: _ts(p.created_at))
            if completed_payments:
                distinct_methods = set()
                for p in completed_payments:
                    m = str(p.payment_method or '').strip().upper()
                    if m in ['CASH', 'TIEN_MAT']:
                        distinct_methods.add('CASH')
                    elif m in ['TRANSFER', 'VIETQR', 'BANK_TRANSFER', 'CHUYEN_KHOAN']:
                        distinct_methods.add('TRANSFER')
                    elif m in ['CARD', 'CREDIT_CARD', 'POS']:
                        distinct_methods.add('CREDIT_CARD')
                    elif m in ['MOMO', 'ZALOPAY']:
                        distinct_methods.add('MOMO')
                    elif m:
                        distinct_methods.add(m)
                
                if len(distinct_methods) > 1:
                    return 'MIXED'
                return completed_payments[-1].payment_method
            any_payment = max(all_payments, key=lambda p: _ts(p.created_at)) if all_payments else None
            if any_payment and any_payment.payment_method:
                return any_payment.payment_method
        except Exception:
            pass

        # 2. Kiểm tra hóa đơn Invoice
        try:
            if hasattr(obj, 'invoice') and obj.invoice and obj.invoice.payment_method:
                inv_m = str(obj.invoice.payment_method).lower()
                if inv_m in ['mixed', 'hỗn hợp', 'hon_hop']:
                    return 'MIXED'
                if inv_m in ['cash', 'tiền mặt', 'tien_mat']:
                    return 'CASH'
                if inv_m in ['bank_transfer', 'vietqr', 'transfer', 'chuyển khoản']:
                    return 'TRANSFER'
                if inv_m in ['credit_card', 'thẻ tín dụng']:
                    return 'CREDIT_CARD'
                if inv_m in ['momo']:
                    return 'MOMO'
                return obj.invoice.payment_method.upper()
        except Exception:
            pass

        # 3. Phân tích ghi chú note
        note_lower = (obj.note or '').lower()
        if (('vietqr' in note_lower or 'chuyển khoản' in note_lower) and 
            ('tiền mặt' in note_lower or 'tại quầy' in note_lower or 'reception' in note_lower or 'cash' in note_lower)):
            return 'MIXED'
        if 'vietqr' in note_lower or 'chuyển khoản' in note_lower or 'transfer' in note_lower:
            return 'TRANSFER'
        if 'reception' in note_lower or 'tiền mặt' in note_lower or 'cash' in note_lower or 'tại lễ tân' in note_lower or 'tại quầy' in note_lower:
            return 'CASH'

        # 4. Nếu là phòng thuộc đoàn (Sub-booking), thừa hưởng phương thức thanh toán từ hợp đồng đoàn / Master Invoice
        if obj.group_booking_id and obj.group_booking:
            grp_m = self.get_group_payment_method(obj)
            if grp_m:
                return grp_m

        # 5. Nếu đơn đã hoàn thành hoặc check-out mà không có thông tin VietQR, mặc định là thanh toán tại quầy (CASH)
        if obj.status in ['completed', 'checked_out']:
            return 'CASH'

        return None

    def get_payment_method_display(self, obj):
        from ..payments.methods import format_payment_methods_display
        method = self.get_payment_method(obj)
        payments = []
        try:
            payments = list(obj.payments.all())
            if not payments and obj.group_booking_id and obj.group_booking:
                payments = list(obj.group_booking.payments.all())
        except Exception:
            payments = []
        return format_payment_methods_display(payments, method)

    def get_group_payment_method(self, obj):
        if not obj.group_booking_id or not obj.group_booking:
            return None
        grp = obj.group_booking
        # Kiểm tra Payment đã hoàn thành của đoàn
        try:
            grp_payments = sorted((p for p in grp.payments.all() if p.payment_status == 'COMPLETED'), key=lambda p: _ts(p.created_at))
            if grp_payments:
                distinct_methods = set()
                for p in grp_payments:
                    m = str(p.payment_method or '').strip().upper()
                    if m in ['CASH', 'TIEN_MAT']:
                        distinct_methods.add('CASH')
                    elif m in ['TRANSFER', 'VIETQR', 'BANK_TRANSFER', 'CHUYEN_KHOAN']:
                        distinct_methods.add('TRANSFER')
                    elif m in ['CARD', 'CREDIT_CARD', 'POS']:
                        distinct_methods.add('CREDIT_CARD')
                    elif m in ['MOMO', 'ZALOPAY']:
                        distinct_methods.add('MOMO')
                    elif m:
                        distinct_methods.add(m)
                if len(distinct_methods) > 1:
                    return 'MIXED'
                return grp_payments[-1].payment_method
        except Exception:
            pass

        # Kiểm tra Master Invoice của đoàn
        try:
            grp_inv = getattr(grp, 'master_invoice', None)
            if grp_inv and grp_inv.payment_method:
                inv_m = str(grp_inv.payment_method).lower()
                if inv_m in ['mixed', 'hỗn hợp', 'hon_hop']:
                    return 'MIXED'
                if inv_m in ['cash', 'tiền mặt', 'tien_mat']:
                    return 'CASH'
                if inv_m in ['bank_transfer', 'vietqr', 'transfer', 'chuyển khoản']:
                    return 'TRANSFER'
                if inv_m in ['credit_card', 'thẻ tín dụng']:
                    return 'CREDIT_CARD'
                if inv_m in ['momo']:
                    return 'MOMO'
                return grp_inv.payment_method.upper()
        except Exception:
            pass

        # Kiểm tra phương thức đặt cọc của đoàn
        if getattr(grp, 'deposit_payment_method', None):
            dep_m = str(grp.deposit_payment_method).upper()
            if dep_m in ['TRANSFER', 'VIETQR', 'BANK_TRANSFER']:
                return 'TRANSFER'
            if dep_m in ['CASH']:
                return 'CASH'

        return None

    def get_group_payment_method_display(self, obj):
        from ..payments.methods import format_payment_methods_display
        m = self.get_group_payment_method(obj)
        if not m:
            return None
        try:
            payments = list(obj.group_booking.payments.all()) if obj.group_booking else []
        except Exception:
            payments = []
        return format_payment_methods_display(payments, m)

    def get_is_company_all_inclusive(self, obj):
        if obj.group_booking:
            return obj.group_booking.billing_type == 'ALL_INCLUSIVE'
        return False

    def get_is_group_fully_paid(self, obj):
        if obj.group_booking and obj.group_booking.is_deposit_paid:
            deposit = float(obj.group_booking.deposit_amount or 0)
            total = float(obj.group_booking.total_amount or 0)
            return total > 0 and deposit >= total
        return False

    def get_group_deposit_status(self, obj):
        if not obj.group_booking:
            return None
        if obj.group_booking.is_deposit_paid:
            deposit = float(obj.group_booking.deposit_amount or 0)
            total = float(obj.group_booking.total_amount or 0)
            if total > 0 and deposit >= total:
                return 'Đã thanh toán 100% đoàn'
            return 'Đã cọc đoàn'
        return 'Chờ cọc đoàn'

    def _get_free_hours(self):
        if not hasattr(self, '_cached_free_hours'):
            self._cached_free_hours = get_cancellation_free_hours()
        return self._cached_free_hours

    def get_group_cancel_request(self, obj):
        if not obj.group_booking:
            return None
        return parse_group_cancel_request(obj.group_booking)

    def get_group_cancel_policy(self, obj):
        if not obj.group_booking:
            return None
        return get_group_cancel_eligibility(obj.group_booking, free_hours=self._get_free_hours())

    def get_latest_inspection(self, obj):
        try:
            booking_checks = sorted(obj.minibar_checks.all(), key=lambda c: _ts(c.created_at), reverse=True)
            chk = booking_checks[0] if booking_checks else None
            if not chk and obj.room:
                room_checks = sorted(obj.room.minibar_checks.all(), key=lambda c: _ts(c.created_at), reverse=True)
                chk = room_checks[0] if room_checks else None
            if chk:
                return {
                    'id': chk.id,
                    'check_code': chk.check_code,
                    'status': chk.status,  # 'requested' | 'completed'
                    'status_display': 'Đã kiểm tra' if chk.status == 'completed' else 'Đang kiểm tra',
                    'has_damage': chk.has_damage,
                    'damage_description': chk.damage_description,
                    'damage_amount': float(chk.damage_amount or 0),
                    'total_amount': float(chk.total_amount or 0),
                    'items_count': len(chk.items_consumed or []) if isinstance(chk.items_consumed, list) else 0,
                    'inspector_name': chk.inspector.get_full_name() or chk.inspector.username if chk.inspector else None,
                    'completed_at': chk.completed_at.isoformat() if chk.completed_at else None,
                }
        except Exception:
            pass
        return None


# ========================================================
# SERIALIZERS CHO ĐỐI TÁC DOANH NGHIỆP & ĐƠN ĐẶT ĐOÀN
# ========================================================
class CorporatePartnerSerializer(serializers.ModelSerializer):
    logo = serializers.ImageField(required=False, allow_null=True)
    total_group_bookings = serializers.SerializerMethodField()
    total_spent = serializers.SerializerMethodField()

    class Meta:
        model = CorporatePartner
        fields = [
            'id', 'company_name', 'logo', 'tax_code', 'company_address',
            'corporate_code', 'contact_person', 'contact_phone',
            'contact_email', 'contract_number', 'discount_percent',
            'payment_terms_days', 'is_active', 'note',
            'created_at', 'updated_at',
            'total_group_bookings', 'total_spent'
        ]
        read_only_fields = ['id', 'created_at', 'updated_at', 'total_group_bookings', 'total_spent']

    def update(self, instance, validated_data):
        request = self.context.get('request')
        remove_logo = False
        if request is not None:
            raw_remove = str(request.data.get('remove_logo', '')).strip().lower()
            remove_logo = raw_remove in ('true', '1', 'yes')

        new_logo = validated_data.pop('logo', serializers.empty)
        instance = super().update(instance, validated_data)

        if new_logo is not serializers.empty and new_logo is not None:
            instance.logo = new_logo
            instance.save(update_fields=['logo', 'updated_at'])
        elif remove_logo or new_logo is None:
            if instance.logo:
                try:
                    instance.logo.delete(save=False)
                except Exception:
                    pass
            instance.logo = None
            instance.save(update_fields=['logo', 'updated_at'])

        return instance

    def to_representation(self, instance):
        data = super().to_representation(instance)
        logo = getattr(instance, 'logo', None)
        if logo:
            try:
                url = logo.url
                request = self.context.get('request')
                data['logo'] = request.build_absolute_uri(url) if request else url
            except Exception:
                data['logo'] = None
        else:
            data['logo'] = None
        return data

    def get_total_group_bookings(self, obj):
        return obj.group_bookings.count()

    def get_total_spent(self, obj):
        from django.db.models import Sum
        val = obj.group_bookings.exclude(status='cancelled').aggregate(total=Sum('total_amount'))['total']
        return float(val or 0)


class GroupBookingSerializer(serializers.ModelSerializer):
    corporate_partner_details = CorporatePartnerSerializer(source='corporate_partner', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    billing_type_display = serializers.CharField(source='get_billing_type_display', read_only=True)
    total_rooms = serializers.SerializerMethodField()
    active_rooms_count = serializers.SerializerMethodField()
    sub_bookings = serializers.SerializerMethodField()
    rooms_summary = serializers.SerializerMethodField()
    nights = serializers.SerializerMethodField()
    deposit_status = serializers.SerializerMethodField()
    remaining_balance = serializers.SerializerMethodField()
    overpaid_amount = serializers.SerializerMethodField()
    refunded_amount = serializers.SerializerMethodField()
    grand_total_amount = serializers.SerializerMethodField()
    incidentals_total = serializers.SerializerMethodField()
    cancel_request = serializers.SerializerMethodField()
    cancel_policy = serializers.SerializerMethodField()

    class Meta:
        model = GroupBooking
        fields = [
            'id', 'group_code', 'group_name', 'corporate_partner',
            'corporate_partner_details', 'leader_name', 'leader_phone',
            'leader_email', 'check_in_date', 'check_out_date', 'nights',
            'total_amount', 'grand_total_amount', 'incidentals_total',
            'deposit_amount', 'is_deposit_paid',
            'deposit_status', 'remaining_balance', 'overpaid_amount', 'refunded_amount',
            'billing_type', 'billing_type_display',
            'status', 'status_display', 'note', 'internal_note',
            'cancel_request', 'cancel_policy',
            'total_rooms', 'active_rooms_count', 'sub_bookings', 'rooms_summary',
            'created_at', 'updated_at'
        ]
        read_only_fields = [
            'id', 'group_code', 'total_amount', 'deposit_amount',
            'is_deposit_paid', 'status', 'created_at', 'updated_at'
        ]

    def _get_free_hours(self):
        if not hasattr(self, '_cached_free_hours'):
            self._cached_free_hours = get_cancellation_free_hours()
        return self._cached_free_hours

    def get_cancel_request(self, obj):
        return parse_group_cancel_request(obj)

    def get_cancel_policy(self, obj):
        return get_group_cancel_eligibility(obj, free_hours=self._get_free_hours())

    def get_nights(self, obj):
        if obj.check_in_date and obj.check_out_date:
            return max(1, (obj.check_out_date - obj.check_in_date).days)
        return 1

    def get_total_rooms(self, obj):
        sub_cache = getattr(obj, '_prefetched_objects_cache', {}).get('sub_bookings')
        if sub_cache is not None:
            return len(sub_cache)
        return obj.sub_bookings.count()

    def get_active_rooms_count(self, obj):
        sub_cache = getattr(obj, '_prefetched_objects_cache', {}).get('sub_bookings')
        if sub_cache is not None:
            return sum(1 for b in sub_cache if b.status != 'cancelled')
        return obj.sub_bookings.exclude(status='cancelled').count()

    def _compute_group_financial_snapshot(self, obj):
        paid = 0.0
        if hasattr(obj, 'payments'):
            completed_payments = obj.payments.filter(payment_status='COMPLETED')
            if completed_payments.exists():
                paid = float(sum(p.amount for p in completed_payments))
        if paid <= 0 and obj.is_deposit_paid:
            paid = float(obj.deposit_amount or 0)

        refunded = 0.0
        if hasattr(obj, 'cash_outs'):
            refunded_vouchers = obj.cash_outs.filter(voucher_type__in=['REFUND_DEPOSIT', 'REFUND_CANCEL'])
            if refunded_vouchers.exists():
                refunded = float(sum(v.amount for v in refunded_vouchers))

        net_paid = max(0.0, paid - refunded)
        base_total = float(obj.total_amount or 0)
        extra = 0.0
        is_all_inclusive = getattr(obj, 'billing_type', 'ROOM_ONLY') == 'ALL_INCLUSIVE'
        if is_all_inclusive:
            sub_ids = list(obj.sub_bookings.exclude(status='cancelled').values_list('id', flat=True))
            if sub_ids:
                unpaid_bes = BookingExtraService.objects.filter(
                    booking_id__in=sub_ids,
                    is_paid=False
                ).exclude(service_name__icontains='[Đặt kèm đoàn]')
                extra = float(sum((b.price or 0) * (b.quantity or 1) for b in unpaid_bes))

        contract_total = base_total + extra

        # Sau khi đoàn đã hoàn tất quyết toán (completed), các dịch vụ phát sinh ALL_INCLUSIVE đã được đánh dấu
        # is_paid=True và cộng dồn vào Master Invoice. Phải đối chiếu với master_invoice.total_amount để không
        # báo nhầm khoản thanh toán dịch vụ phát sinh thành "dư cọc cần hoàn".
        if obj.status in ['completed', 'checked_out']:
            master_inv = None
            try:
                master_inv = obj.master_invoice
            except Exception:
                master_inv = None
            if master_inv is None:
                from ..payments.models import Invoice
                master_inv = Invoice.objects.filter(group_booking=obj).first()

            if master_inv is not None and float(master_inv.total_amount or 0) > 0:
                contract_total = max(contract_total, float(master_inv.total_amount))
            elif is_all_inclusive:
                sub_ids = list(obj.sub_bookings.exclude(status='cancelled').values_list('id', flat=True))
                if sub_ids:
                    all_inc_bes = BookingExtraService.objects.filter(
                        booking_id__in=sub_ids
                    ).exclude(service_name__icontains='[Đặt kèm đoàn]')
                    all_inc_extra = float(sum((b.price or 0) * (b.quantity or 1) for b in all_inc_bes))
                    contract_total = max(contract_total, base_total + all_inc_extra)

        return net_paid, contract_total

    def get_grand_total_amount(self, obj):
        _, contract_total = self._compute_group_financial_snapshot(obj)
        return contract_total

    def get_incidentals_total(self, obj):
        _, contract_total = self._compute_group_financial_snapshot(obj)
        return max(0.0, contract_total - float(obj.total_amount or 0))

    def get_deposit_status(self, obj):
        if obj.is_deposit_paid:
            net_paid, contract_total = self._compute_group_financial_snapshot(obj)
            if contract_total > 0 and net_paid > contract_total:
                return 'Dư cọc cần hoàn'
            if contract_total > 0 and net_paid >= contract_total:
                return 'Đã thanh toán 100%'
            return 'Đã thanh toán cọc'
        if obj.deposit_amount and obj.deposit_amount > 0:
            return 'Chờ thanh toán cọc'
        return 'Chưa yêu cầu cọc'

    def get_remaining_balance(self, obj):
        if obj.status in ['completed', 'cancelled']:
            return 0.0
        net_paid, contract_total = self._compute_group_financial_snapshot(obj)
        return max(0.0, contract_total - net_paid)

    def get_overpaid_amount(self, obj):
        if obj.status == 'cancelled':
            return 0.0
        net_paid, contract_total = self._compute_group_financial_snapshot(obj)
        return max(0.0, net_paid - contract_total)

    def get_refunded_amount(self, obj):
        if hasattr(obj, 'cash_outs'):
            refunded_vouchers = obj.cash_outs.filter(voucher_type__in=['REFUND_DEPOSIT', 'REFUND_CANCEL'])
            if refunded_vouchers.exists():
                return float(sum(v.amount for v in refunded_vouchers))
        return 0.0

    def get_sub_bookings(self, obj):
        sub_cache = getattr(obj, '_prefetched_objects_cache', {}).get('sub_bookings')
        if sub_cache is not None:
            return BookingSerializer(sub_cache, many=True, context=self.context).data
        bookings = optimize_booking_queryset(obj.sub_bookings.all())
        return BookingSerializer(bookings, many=True, context=self.context).data

    def get_rooms_summary(self, obj):
        summary = {}
        sub_cache = getattr(obj, '_prefetched_objects_cache', {}).get('sub_bookings')
        bookings_iter = sub_cache if sub_cache is not None else obj.sub_bookings.select_related('category', 'room').all()
        for b in bookings_iter:
            cat_name = b.category.name if b.category else "Chưa phân loại"
            if cat_name not in summary:
                summary[cat_name] = {'category_name': cat_name, 'count': 0, 'assigned_rooms': []}
            summary[cat_name]['count'] += 1
            if b.room:
                summary[cat_name]['assigned_rooms'].append(b.room.room_number)
        return list(summary.values())


class HotelSettingSerializer(serializers.ModelSerializer):
    class Meta:
        model = HotelSetting
        fields = '__all__'



