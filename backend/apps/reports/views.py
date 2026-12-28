import calendar
from datetime import datetime, timedelta
from decimal import Decimal
from django.db.models import Sum, Count, Avg, Q, F, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated, BasePermission

from ..bookings.models import Booking, GroupBooking, CorporatePartner, ChatbotInteractionLog, Promotion
from ..payments.models import Invoice, Payment, CashOutVoucher
from ..payments.revenue import get_net_revenue_summary, get_revenue_deductible_refunds_qs
from ..rooms.models import Room, RoomCategory
from ..users.models import User
from ..users.views import check_role_permission


class IsHotelStaffOrManager(BasePermission):
    """
    Quyền truy cập API Báo cáo & Thống kê:
    Kiểm tra động theo ma trận quyền cho phân hệ Báo cáo (reports).
    """
    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated):
            return False
        if user.is_superuser:
            return True
        return check_role_permission(user, 'reports', 'read')


class ReportsAnalyticsView(APIView):
    """
    API GET /api/reports/
    Cung cấp toàn bộ dữ liệu thống kê, báo cáo chuyên sâu và trực quan hóa doanh thu cho Admin:
    - Tham số lọc thời gian: ?filter=day|week|month|year (hoặc alias ?time_range=today|7days|month|year)
    - Trả về:
        1. summary: Tổng doanh thu, Số booking, Công suất phòng, Tăng trưởng, ADR
        2. revenue_chart: Mảng dữ liệu doanh thu theo ngày/tháng sử dụng TruncDay, TruncMonth
        3. room_status: Thống kê cơ cấu trạng thái phòng (Trống, Đang ở, Đang dọn, Bảo trì)
        4. revenue_by_category: Thống kê doanh thu theo từng Hạng phòng
        5. top_rooms: Top 5 phòng được đặt nhiều nhất
        6. top_vip_customers: Top 5 khách hàng có tổng chi tiêu cao nhất
    """
    permission_classes = [IsHotelStaffOrManager]

    def get(self, request):
        today = timezone.localdate()
        now = timezone.now()

        # 1. Chuẩn hóa tham số bộ lọc thời gian
        raw_filter = (
            request.query_params.get('filter') or
            request.query_params.get('time_range') or
            'month'
        ).strip().lower()

        # Mapping alias
        filter_map = {
            'day': 'day',
            'today': 'day',
            'week': 'week',
            '7days': 'week',
            'month': 'month',
            '30days': 'month',
            'year': 'year',
        }
        filter_type = filter_map.get(raw_filter, 'month')

        # 2. Xác định khoảng thời gian hiện tại và kỳ trước (để so sánh tăng trưởng)
        if filter_type == 'day':
            start_date = timezone.make_aware(datetime.combine(today, datetime.min.time()))
            end_date = timezone.make_aware(datetime.combine(today, datetime.max.time()))
            filter_label = f"Hôm nay ({today.strftime('%d/%m/%Y')})"
            prev_start = start_date - timedelta(days=1)
            prev_end = start_date - timedelta(microseconds=1)
            prev_label = "so với hôm qua"

        elif filter_type == 'week':
            # 7 ngày gần nhất tính đến hôm nay
            start_date = timezone.make_aware(datetime.combine(today - timedelta(days=6), datetime.min.time()))
            end_date = timezone.make_aware(datetime.combine(today, datetime.max.time()))
            filter_label = "7 ngày gần đây"
            prev_start = start_date - timedelta(days=7)
            prev_end = start_date - timedelta(microseconds=1)
            prev_label = "so với 7 ngày trước"

        elif filter_type == 'year':
            start_date = timezone.make_aware(datetime.combine(datetime(today.year, 1, 1).date(), datetime.min.time()))
            end_date = timezone.make_aware(datetime.combine(datetime(today.year, 12, 31).date(), datetime.max.time()))
            filter_label = f"Năm {today.year}"
            prev_start = timezone.make_aware(datetime.combine(datetime(today.year - 1, 1, 1).date(), datetime.min.time()))
            prev_end = timezone.make_aware(datetime.combine(datetime(today.year - 1, 12, 31).date(), datetime.max.time()))
            prev_label = "so với năm ngoái"

        else:  # 'month'
            _, days_in_month = calendar.monthrange(today.year, today.month)
            start_date = timezone.make_aware(datetime.combine(today.replace(day=1), datetime.min.time()))
            end_date = timezone.make_aware(datetime.combine(today.replace(day=days_in_month), datetime.max.time()))
            filter_label = f"Tháng {today.month:02d}/{today.year}"

            if today.month == 1:
                prev_m, prev_y = 12, today.year - 1
            else:
                prev_m, prev_y = today.month - 1, today.year
            _, prev_days = calendar.monthrange(prev_y, prev_m)
            prev_start = timezone.make_aware(datetime.combine(datetime(prev_y, prev_m, 1).date(), datetime.min.time()))
            prev_end = timezone.make_aware(datetime.combine(datetime(prev_y, prev_m, prev_days).date(), datetime.max.time()))
            prev_label = "so với tháng trước"

        # =====================================================================
        # PHẦN 1: TỔNG QUAN (KPIs)
        # =====================================================================
        # Doanh thu thuần trong kỳ (Hóa đơn đã thanh toán trừ phiếu chi hoàn trả)
        period_rev_summary = get_net_revenue_summary(start_date, end_date)
        period_invoices = period_rev_summary['invoices_qs']
        period_revenue = period_rev_summary['total_revenue']

        # Doanh thu thuần kỳ trước (để tính tăng trưởng)
        prev_revenue = get_net_revenue_summary(prev_start, prev_end)['total_revenue']

        if prev_revenue > 0:
            growth_rate = round(((period_revenue - prev_revenue) / prev_revenue) * 100, 1)
        elif period_revenue > 0:
            growth_rate = 100.0
        else:
            growth_rate = 0.0

        # Tổng doanh thu thuần toàn thời gian (đã trừ hoàn trả)
        all_time_revenue = get_net_revenue_summary()['total_revenue']

        # Tổng số booking có lưu trú giao nhau trong kỳ (loại trừ cancelled và no_show)
        period_start_d = start_date.date()
        period_end_d = end_date.date()
        period_bookings = Booking.objects.filter(
            check_in_date__lte=period_end_d,
            check_out_date__gte=period_start_d
        ).exclude(status__in=['cancelled', 'no_show']).distinct()
        period_bookings_count = period_bookings.count()

        # Tổng booking toàn thời gian
        all_time_bookings_count = Booking.objects.exclude(status__in=['cancelled', 'no_show']).count()

        # Số phòng theo trạng thái hiện tại
        total_rooms_count = Room.objects.count()
        occupied_rooms_count = Room.objects.filter(status='occupied').count()
        available_rooms_count = Room.objects.filter(status='available').count()
        cleaning_rooms_count = Room.objects.filter(status='cleaning').count()
        maintenance_rooms_count = Room.objects.filter(status='maintenance').count()

        # Công suất phòng trong kỳ (Occupancy Rate): Đêm phòng bán được / Đêm phòng khả dụng * 100
        sold_room_nights = 0
        period_end_excl = period_end_d + timedelta(days=1)
        for b in period_bookings.filter(status__in=['confirmed', 'paid', 'PAID', 'checked_in', 'completed', 'checked_out']):
            if b.check_in_date and b.check_out_date:
                eff_start = max(b.check_in_date, period_start_d)
                eff_end = min(b.check_out_date, period_end_excl)
                diff_n = (eff_end - eff_start).days
                if diff_n > 0:
                    sold_room_nights += diff_n

        days_in_period = max(1, (period_end_d - period_start_d).days + 1)
        # Chỉ tính quỹ phòng khả dụng (loại trừ phòng đang bảo trì) khi tính Công suất phòng & RevPAR
        sellable_rooms_count = max(0, total_rooms_count - maintenance_rooms_count)
        available_room_nights = sellable_rooms_count * days_in_period
        occupancy_rate = 0.0
        if available_room_nights > 0:
            occupancy_rate = min(100.0, round((sold_room_nights / available_room_nights) * 100, 1))

        # Giá trị đơn trung bình (AOV - Average Order Value)
        average_order_value = 0.0
        if period_bookings_count > 0:
            average_order_value = round(period_revenue / period_bookings_count, 0)

        # =====================================================================
        # PHẦN 2: BIỂU ĐỒ DOANH THU THUẦN THEO THỜI GIAN (Đã trừ phiếu chi hoàn tiền)
        # =====================================================================
        revenue_chart_data = []

        # Lấy dữ liệu các hóa đơn đã thanh toán & phiếu chi hoàn tiền trong kỳ
        chart_invoices_data = list(
            period_invoices.values('paid_at', 'created_at', 'total_amount')
        )
        chart_refunds_data = list(
            get_revenue_deductible_refunds_qs(start_date, end_date).values('created_at', 'amount')
        )

        if filter_type == 'day':
            # Biểu đồ theo các khung giờ trong ngày (00h, 04h, 08h, 12h, 16h, 20h)
            time_slots = [
                ('00:00 - 04:00', 0, 4),
                ('04:00 - 08:00', 4, 8),
                ('08:00 - 12:00', 8, 12),
                ('12:00 - 16:00', 12, 16),
                ('16:00 - 20:00', 16, 20),
                ('20:00 - 24:00', 20, 24),
            ]
            hour_dict = {}
            for inv in chart_invoices_data:
                ts = inv['paid_at'] or inv['created_at']
                if not ts:
                    continue
                loc_dt = timezone.localtime(ts)
                h = loc_dt.hour
                slot = hour_dict.setdefault(h, {'slot_revenue': 0.0, 'slot_count': 0})
                slot['slot_revenue'] += float(inv['total_amount'] or 0)
                slot['slot_count'] += 1
            for ref in chart_refunds_data:
                ts = ref['created_at']
                if not ts:
                    continue
                h = timezone.localtime(ts).hour
                slot = hour_dict.setdefault(h, {'slot_revenue': 0.0, 'slot_count': 0})
                slot['slot_revenue'] -= float(ref['amount'] or 0)

            for label, start_h, end_h in time_slots:
                slot_rev = 0.0
                slot_cnt = 0
                for h in range(start_h, end_h):
                    if h in hour_dict:
                        slot_rev += hour_dict[h]['slot_revenue']
                        slot_cnt += hour_dict[h]['slot_count']
                revenue_chart_data.append({
                    'date': label,
                    'full_date': f"{today.strftime('%d/%m/%Y')} {label}",
                    'revenue': int(max(0.0, slot_rev)),
                    'booking_count': slot_cnt,
                })

        elif filter_type == 'week':
            # Biểu đồ theo 7 ngày liên tiếp tính đến hôm nay
            daily_dict = {}
            for inv in chart_invoices_data:
                ts = inv['paid_at'] or inv['created_at']
                if not ts:
                    continue
                loc_dt = timezone.localtime(ts)
                d = loc_dt.date()
                day_info = daily_dict.setdefault(d, {'day_revenue': 0.0, 'day_count': 0})
                day_info['day_revenue'] += float(inv['total_amount'] or 0)
                day_info['day_count'] += 1
            for ref in chart_refunds_data:
                ts = ref['created_at']
                if not ts:
                    continue
                d = timezone.localtime(ts).date()
                day_info = daily_dict.setdefault(d, {'day_revenue': 0.0, 'day_count': 0})
                day_info['day_revenue'] -= float(ref['amount'] or 0)

            weekday_names = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
            for i in range(7):
                curr_date = (today - timedelta(days=6 - i))
                match = daily_dict.get(curr_date)
                rev = match['day_revenue'] if match else 0.0
                cnt = match['day_count'] if match else 0
                revenue_chart_data.append({
                    'date': f"{weekday_names[curr_date.weekday()]} ({curr_date.strftime('%d/%m')})",
                    'full_date': curr_date.strftime('%Y-%m-%d'),
                    'revenue': int(max(0.0, rev)),
                    'booking_count': cnt,
                })

        elif filter_type == 'year':
            # Biểu đồ theo 12 tháng của năm hiện tại
            monthly_dict = {}
            for inv in chart_invoices_data:
                ts = inv['paid_at'] or inv['created_at']
                if not ts:
                    continue
                loc_dt = timezone.localtime(ts)
                m = loc_dt.month
                m_info = monthly_dict.setdefault(m, {'month_revenue': 0.0, 'month_count': 0})
                m_info['month_revenue'] += float(inv['total_amount'] or 0)
                m_info['month_count'] += 1
            for ref in chart_refunds_data:
                ts = ref['created_at']
                if not ts:
                    continue
                m = timezone.localtime(ts).month
                m_info = monthly_dict.setdefault(m, {'month_revenue': 0.0, 'month_count': 0})
                m_info['month_revenue'] -= float(ref['amount'] or 0)

            for m in range(1, 13):
                match = monthly_dict.get(m)
                rev = match['month_revenue'] if match else 0.0
                cnt = match['month_count'] if match else 0
                revenue_chart_data.append({
                    'date': f"Tháng {m}",
                    'full_date': f"{today.year}-{m:02d}",
                    'revenue': int(max(0.0, rev)),
                    'booking_count': cnt,
                })

        else:  # 'month'
            # Biểu đồ theo từng ngày trong tháng hiện tại
            daily_dict = {}
            for inv in chart_invoices_data:
                ts = inv['paid_at'] or inv['created_at']
                if not ts:
                    continue
                loc_dt = timezone.localtime(ts)
                d = loc_dt.date()
                day_info = daily_dict.setdefault(d, {'day_revenue': 0.0, 'day_count': 0})
                day_info['day_revenue'] += float(inv['total_amount'] or 0)
                day_info['day_count'] += 1
            for ref in chart_refunds_data:
                ts = ref['created_at']
                if not ts:
                    continue
                d = timezone.localtime(ts).date()
                day_info = daily_dict.setdefault(d, {'day_revenue': 0.0, 'day_count': 0})
                day_info['day_revenue'] -= float(ref['amount'] or 0)

            _, days_in_month = calendar.monthrange(today.year, today.month)
            for d in range(1, days_in_month + 1):
                curr_date = today.replace(day=d)
                match = daily_dict.get(curr_date)
                rev = match['day_revenue'] if match else 0.0
                cnt = match['day_count'] if match else 0
                revenue_chart_data.append({
                    'date': f"{d:02d}/{today.month:02d}",
                    'full_date': curr_date.strftime('%Y-%m-%d'),
                    'revenue': int(max(0.0, rev)),
                    'booking_count': cnt,
                })

        # =====================================================================
        # PHẦN 3: THỐNG KÊ TRẠNG THÁI PHÒNG (Room Status Stats)
        # =====================================================================
        status_colors = {
            'available': '#10b981',    # Emerald 500
            'occupied': '#3b82f6',     # Blue 500
            'cleaning': '#f59e0b',     # Amber 500
            'maintenance': '#ef4444',  # Red 500
        }
        status_labels = {
            'available': 'Phòng trống',
            'occupied': 'Đang có khách',
            'cleaning': 'Đang dọn dẹp',
            'maintenance': 'Bảo trì',
        }

        room_counts_agg = Room.objects.values('status').annotate(total=Count('id'))
        room_counts_dict = {item['status']: item['total'] for item in room_counts_agg}

        room_status_data = []
        for s_code, s_label in status_labels.items():
            cnt = room_counts_dict.get(s_code, 0)
            pct = round((cnt / total_rooms_count * 100), 1) if total_rooms_count > 0 else 0.0
            room_status_data.append({
                'status': s_code,
                'name': s_label,
                'label': s_label,
                'count': cnt,
                'percentage': pct,
                'color': status_colors.get(s_code, '#64748b'),
            })

        # =====================================================================
        # PHẦN 4: THỐNG KÊ DOANH THU THEO LOẠI PHÒNG (Gồm cả hóa đơn lẻ và phân bổ hóa đơn đoàn)
        # =====================================================================
        category_palette = [
            '#2563eb',  # Blue 600
            '#059669',  # Emerald 600
            '#d97706',  # Amber 600
            '#7c3aed',  # Violet 600
            '#db2777',  # Pink 600
            '#0891b2',  # Cyan 600
        ]

        # 4.1 Hóa đơn khách lẻ trong kỳ
        cat_rev_map = {}
        indiv_cat_qs = (
            period_invoices.filter(booking__category__isnull=False)
            .values('booking__category__id', 'booking__category__name')
            .annotate(
                total_rev=Coalesce(Sum('total_amount'), Decimal(0)),
                booking_count=Count('id')
            )
        )
        for item in indiv_cat_qs:
            cid = item['booking__category__id']
            cat_rev_map[cid] = {
                'category_id': cid,
                'category_name': item['booking__category__name'],
                'revenue': float(item['total_rev'] or 0),
                'booking_count': int(item['booking_count'] or 0),
            }

        # 4.2 Phân bổ hóa đơn đoàn đã thanh toán trong kỳ (theo tỷ trọng từng phòng con)
        period_group_invoices = list(
            period_invoices.filter(group_booking__isnull=False)
            .select_related('group_booking')
            .prefetch_related(
                'group_booking__sub_bookings__category',
                'group_booking__sub_bookings__room__category',
                'group_booking__sub_bookings__guest',
            )
        )
        group_spent_by_user = {}
        for ginv in period_group_invoices:
            inv_total = float(ginv.total_amount or 0)
            if inv_total <= 0 or not ginv.group_booking:
                continue
            active_subs = [
                b for b in ginv.group_booking.sub_bookings.all()
                if b.status not in ('cancelled', 'no_show')
            ]
            if not active_subs:
                continue
            sub_sum = sum(float(b.total_amount or 0) for b in active_subs)
            for sub in active_subs:
                share = (inv_total * (float(sub.total_amount or 0) / sub_sum)) if sub_sum > 0 else (inv_total / len(active_subs))
                cat_obj = sub.category or (sub.room.category if sub.room else None)
                if cat_obj:
                    entry = cat_rev_map.setdefault(cat_obj.id, {
                        'category_id': cat_obj.id,
                        'category_name': cat_obj.name,
                        'revenue': 0.0,
                        'booking_count': 0,
                    })
                    entry['revenue'] += share
                    entry['booking_count'] += 1
                if sub.guest_id:
                    group_spent_by_user[sub.guest_id] = group_spent_by_user.get(sub.guest_id, 0.0) + share

        sorted_cats = sorted(cat_rev_map.values(), key=lambda x: x['revenue'], reverse=True)
        total_cat_rev = sum(item['revenue'] for item in sorted_cats) or 1.0

        revenue_by_category_data = []
        for idx, item in enumerate(sorted_cats):
            rev_val = float(item['revenue'])
            pct = round((rev_val / total_cat_rev) * 100, 1)
            revenue_by_category_data.append({
                'category_id': item['category_id'],
                'category_name': item['category_name'],
                'name': item['category_name'],
                'revenue': int(rev_val),
                'booking_count': item['booking_count'],
                'percentage': pct,
                'color': category_palette[idx % len(category_palette)],
            })

        # =====================================================================
        # PHẦN 5: TOP PHÒNG (Top 5 phòng được đặt nhiều nhất trong kỳ - Gồm cả doanh thu đoàn)
        # =====================================================================
        top_rooms_raw = list(
            Booking.objects.filter(
                room__isnull=False,
                check_in_date__lte=period_end_d,
                check_out_date__gte=period_start_d
            )
            .exclude(status__in=['cancelled', 'no_show'])
            .values(
                'room__id',
                'room__room_number',
                'room__category__name',
                'room__floor'
            )
            .annotate(
                booking_count=Count('id'),
                total_rev=Coalesce(
                    Sum('invoice__total_amount', filter=Q(invoice__status='paid')),
                    Decimal(0)
                )
            )
        )
        room_rev_map = {
            item['room__id']: {
                'room_id': item['room__id'],
                'room_number': f"P.{item['room__room_number']}",
                'name': f"Phòng {item['room__room_number']}",
                'category_name': item['room__category__name'] or 'Tiêu chuẩn',
                'floor': item['room__floor'] or 1,
                'booking_count': int(item['booking_count'] or 0),
                'total_revenue': float(item['total_rev'] or 0),
            }
            for item in top_rooms_raw
        }

        # Cộng phần doanh thu từ master_invoice(paid) của các đoàn có phòng lưu trú trong kỳ
        period_group_ids_for_rooms = set(
            Booking.objects.filter(
                room__isnull=False,
                group_booking__isnull=False,
                check_in_date__lte=period_end_d,
                check_out_date__gte=period_start_d
            ).exclude(status__in=['cancelled', 'no_show']).values_list('group_booking_id', flat=True)
        )
        if period_group_ids_for_rooms:
            paid_group_invs_for_rooms = (
                Invoice.objects.filter(group_booking_id__in=period_group_ids_for_rooms, status='paid')
                .select_related('group_booking')
                .prefetch_related('group_booking__sub_bookings')
            )
            for ginv in paid_group_invs_for_rooms:
                inv_total = float(ginv.total_amount or 0)
                if inv_total <= 0 or not ginv.group_booking:
                    continue
                active_subs = [
                    b for b in ginv.group_booking.sub_bookings.all()
                    if b.status not in ('cancelled', 'no_show')
                ]
                if not active_subs:
                    continue
                sub_sum = sum(float(b.total_amount or 0) for b in active_subs)
                for sub in active_subs:
                    if sub.room_id in room_rev_map:
                        share = (inv_total * (float(sub.total_amount or 0) / sub_sum)) if sub_sum > 0 else (inv_total / len(active_subs))
                        room_rev_map[sub.room_id]['total_revenue'] += share

        top_rooms_sorted = sorted(
            room_rev_map.values(),
            key=lambda r: (r['booking_count'], r['total_revenue']),
            reverse=True
        )[:5]
        top_rooms_data = [
            {**item, 'total_revenue': int(item['total_revenue'])}
            for item in top_rooms_sorted
        ]

        # =====================================================================
        # PHẦN 6: TOP KHÁCH HÀNG VIP (Top 5 khách có chi tiêu cao nhất trong kỳ - Gồm cả khách đoàn)
        # =====================================================================
        top_vip_candidates = list(
            User.objects.select_related('guest_profile').annotate(
                indiv_spent=Coalesce(
                    Sum(
                        'bookings__invoice__total_amount',
                        filter=Q(
                            bookings__invoice__status='paid',
                            bookings__invoice__paid_at__gte=start_date,
                            bookings__invoice__paid_at__lte=end_date
                        )
                    ),
                    Decimal(0)
                ),
                booking_count=Count(
                    'bookings',
                    filter=(
                        ~Q(bookings__status__in=['cancelled', 'no_show']) &
                        Q(bookings__check_in_date__lte=period_end_d, bookings__check_out_date__gte=period_start_d)
                    )
                )
            )
            .filter(Q(indiv_spent__gt=0) | Q(booking_count__gt=0) | Q(id__in=group_spent_by_user.keys()))
        )

        ranked_vips = []
        for u in top_vip_candidates:
            combined_spent = float(u.indiv_spent or 0) + float(group_spent_by_user.get(u.id, 0.0))
            if combined_spent > 0 or u.booking_count > 0:
                ranked_vips.append((u, combined_spent))
        ranked_vips.sort(key=lambda pair: (pair[1], pair[0].booking_count), reverse=True)

        top_vip_data = []
        for rank, (u, combined_spent) in enumerate(ranked_vips[:5], start=1):
            full_name = u.get_full_name() or u.username
            avatar_url = None
            if u.avatar:
                try:
                    avatar_url = request.build_absolute_uri(u.avatar.url)
                except Exception:
                    avatar_url = str(u.avatar)

            vip_tier = 'Silver'
            if hasattr(u, 'guest_profile') and u.guest_profile:
                vip_tier = u.guest_profile.vip_tier or 'Silver'
            elif combined_spent >= 20000000:
                vip_tier = 'Diamond'
            elif combined_spent >= 10000000:
                vip_tier = 'Platinum'
            elif combined_spent >= 5000000:
                vip_tier = 'Gold'

            top_vip_data.append({
                'rank': rank,
                'id': u.id,
                'username': u.username,
                'full_name': full_name,
                'email': u.email or '—',
                'phone_number': u.phone_number or '—',
                'avatar': avatar_url,
                'vip_tier': vip_tier,
                'total_spent': int(combined_spent),
                'booking_count': u.booking_count,
            })

        # =====================================================================
        # PHẦN 7: CHỈ SỐ KHÁCH SẠN CHUYÊN SÂU (ADR, RevPAR, ALOS) & CƠ CẤU DOANH THU
        # =====================================================================
        # Doanh thu phòng & dịch vụ thuần từ hóa đơn trong kỳ (sold_room_nights đã tính ở Phần 1)
        period_room_revenue = period_rev_summary['room_revenue']
        period_service_revenue = period_rev_summary['service_revenue']

        # ADR (Average Daily Rate) = Tổng doanh thu phòng / Tổng số đêm phòng thực tế đã bán
        adr = round(period_room_revenue / sold_room_nights, 0) if sold_room_nights > 0 else 0.0

        # RevPAR (Revenue Per Available Room) = Tổng doanh thu phòng / Tổng số đêm phòng sẵn có
        revpar = round(period_room_revenue / available_room_nights, 0) if available_room_nights > 0 else 0

        # ALOS (Average Length of Stay) = Số đêm lưu trú trung bình trên mỗi lượt booking
        alos = round(sold_room_nights / max(1, period_bookings_count), 1) if period_bookings_count > 0 else 0.0

        # =====================================================================
        # PHẦN 8: CƠ CẤU KÊNH THANH TOÁN (Payment Methods Breakdown)
        # =====================================================================
        from ..payments.methods import canonical_payment_channel

        vietqr_amt, vietqr_cnt = 0.0, 0
        cash_amt, cash_cnt = 0.0, 0
        card_amt, card_cnt = 0.0, 0
        momo_amt, momo_cnt = 0.0, 0

        def _add_channel_amount(channel, share_amt, count_inc=0):
            nonlocal vietqr_amt, vietqr_cnt, cash_amt, cash_cnt, card_amt, card_cnt, momo_amt, momo_cnt
            if channel == 'TRANSFER':
                vietqr_amt += share_amt
                vietqr_cnt += count_inc
            elif channel == 'CASH':
                cash_amt += share_amt
                cash_cnt += count_inc
            elif channel == 'CREDIT_CARD':
                card_amt += share_amt
                card_cnt += count_inc
            elif channel == 'MOMO':
                momo_amt += share_amt
                momo_cnt += count_inc
            else:
                vietqr_amt += share_amt
                vietqr_cnt += count_inc

        period_inv_list = list(period_invoices.values('id', 'booking_id', 'group_booking_id', 'payment_method', 'total_amount'))
        mixed_booking_ids = [inv['booking_id'] for inv in period_inv_list if str(inv.get('payment_method') or '').lower() == 'mixed' and inv.get('booking_id')]
        mixed_group_ids = [inv['group_booking_id'] for inv in period_inv_list if str(inv.get('payment_method') or '').lower() == 'mixed' and inv.get('group_booking_id')]

        mixed_payments_by_booking = {}
        if mixed_booking_ids:
            for p in Payment.objects.filter(booking_id__in=mixed_booking_ids, payment_status='COMPLETED').values('booking_id', 'payment_method', 'amount'):
                mixed_payments_by_booking.setdefault(p['booking_id'], []).append(p)

        mixed_payments_by_group = {}
        if mixed_group_ids:
            for p in Payment.objects.filter(group_booking_id__in=mixed_group_ids, payment_status='COMPLETED').values('group_booking_id', 'payment_method', 'amount'):
                mixed_payments_by_group.setdefault(p['group_booking_id'], []).append(p)

        for inv in period_inv_list:
            amt = float(inv['total_amount'] or 0)
            raw_pm = str(inv.get('payment_method') or '').strip().lower()
            if raw_pm == 'mixed':
                rel_payments = (
                    mixed_payments_by_booking.get(inv['booking_id'])
                    or mixed_payments_by_group.get(inv['group_booking_id'])
                    or []
                )
                channel_totals = {}
                for p in rel_payments:
                    ch = canonical_payment_channel(p['payment_method'])
                    if ch:
                        channel_totals[ch] = channel_totals.get(ch, 0.0) + float(p['amount'] or 0)
                sum_paid = sum(channel_totals.values())
                if sum_paid > 0:
                    for ch, ch_paid in channel_totals.items():
                        _add_channel_amount(ch, amt * (ch_paid / sum_paid), count_inc=1)
                else:
                    _add_channel_amount('CASH', amt, count_inc=1)
            else:
                ch = canonical_payment_channel(raw_pm)
                _add_channel_amount(ch, amt, count_inc=1)

        total_pm = (vietqr_amt + cash_amt + card_amt + momo_amt) or 1.0

        payment_methods_data = [
            {
                'name': 'Chuyển khoản VietQR (SePay)',
                'code': 'VIETQR',
                'amount': int(vietqr_amt),
                'count': vietqr_cnt,
                'percentage': round((vietqr_amt / total_pm) * 100, 1),
                'color': '#2563eb'
            },
            {
                'name': 'Tiền mặt tại quầy (Cash)',
                'code': 'CASH',
                'amount': int(cash_amt),
                'count': cash_cnt,
                'percentage': round((cash_amt / total_pm) * 100, 1),
                'color': '#059669'
            },
            {
                'name': 'Thẻ POS / Thẻ tín dụng',
                'code': 'CARD',
                'amount': int(card_amt),
                'count': card_cnt,
                'percentage': round((card_amt / total_pm) * 100, 1),
                'color': '#7c3aed'
            }
        ]
        if momo_amt > 0:
            payment_methods_data.append({
                'name': 'Ví điện tử Momo/ZaloPay',
                'code': 'EWALLET',
                'amount': int(momo_amt),
                'count': momo_cnt,
                'percentage': round((momo_amt / total_pm) * 100, 1),
                'color': '#db2777'
            })

        # Cơ cấu Nguồn Thu (Phòng vs Dịch vụ)
        tot_mix = (period_room_revenue + period_service_revenue) or 1.0
        revenue_mix_data = [
            {
                'name': 'Doanh thu Tiền phòng',
                'code': 'ROOM',
                'amount': int(period_room_revenue),
                'percentage': round((period_room_revenue / tot_mix) * 100, 1),
                'color': '#2563eb'
            },
            {
                'name': 'Doanh thu Dịch vụ & F&B',
                'code': 'SERVICE',
                'amount': int(period_service_revenue),
                'percentage': round((period_service_revenue / tot_mix) * 100, 1),
                'color': '#f59e0b'
            }
        ]

        # =====================================================================
        # PHẦN 9: PHÂN KHÚC KHÁCH HÀNG: B2C KHÁCH LẺ VS B2B KHÁCH ĐOÀN
        # =====================================================================
        group_invoices = period_invoices.filter(group_booking__isnull=False)
        indiv_invoices = period_invoices.filter(group_booking__isnull=True)

        group_rev = float(group_invoices.aggregate(t=Coalesce(Sum('total_amount'), Decimal(0)))['t'])
        indiv_rev = float(indiv_invoices.aggregate(t=Coalesce(Sum('total_amount'), Decimal(0)))['t'])

        group_count = GroupBooking.objects.filter(
            Q(created_at__gte=start_date, created_at__lte=end_date) |
            Q(check_in_date__gte=start_date.date(), check_in_date__lte=end_date.date())
        ).exclude(status='cancelled').count()
        indiv_count = period_bookings.filter(group_booking__isnull=True).count()

        tot_seg = (group_rev + indiv_rev) or 1.0
        customer_segments_data = [
            {
                'name': 'Khách Lẻ Cá Nhân (B2C)',
                'code': 'B2C',
                'amount': int(indiv_rev),
                'count': indiv_count,
                'percentage': round((indiv_rev / tot_seg) * 100, 1),
                'color': '#3b82f6'
            },
            {
                'name': 'Đoàn Doanh Nghiệp (B2B / M.I.C.E)',
                'code': 'B2B',
                'amount': int(group_rev),
                'count': group_count,
                'percentage': round((group_rev / tot_seg) * 100, 1),
                'color': '#d97706'
            }
        ]

        # =====================================================================
        # PHẦN 10: TOP DOANH NGHIỆP ĐỐI TÁC (Top B2B Corporate Partners)
        # =====================================================================
        top_corp_qs = CorporatePartner.objects.filter(is_active=True).annotate(
            total_groups=Count('group_bookings', filter=~Q(group_bookings__status='cancelled')),
            total_rev=Coalesce(
                Sum('group_bookings__master_invoice__total_amount', filter=Q(group_bookings__master_invoice__status='paid')),
                Decimal(0)
            )
        ).order_by('-total_rev', '-total_groups')[:5]

        top_corporate_partners = []
        for rank, cp in enumerate(top_corp_qs, start=1):
            top_corporate_partners.append({
                'rank': rank,
                'id': cp.id,
                'company_name': cp.company_name,
                'corporate_code': cp.corporate_code,
                'tax_code': cp.tax_code or '—',
                'contact_person': cp.contact_person or '—',
                'contact_phone': cp.contact_phone or '—',
                'discount_percent': float(cp.discount_percent or 0),
                'total_groups': cp.total_groups,
                'total_revenue': int(float(cp.total_rev))
            })

        # =====================================================================
        # PHẦN 11: THỐNG KÊ HIỆU QUẢ & NHẬT KÝ TRỢ LÝ AI CONCIERGE
        # =====================================================================
        chatbot_analytics = _build_chatbot_analytics(start_date, end_date, prev_start, prev_end)

        # =====================================================================
        # PHẦN 12: THỐNG KÊ HIỆU QUẢ CHƯƠNG TRÌNH KHUYẾN MÃI
        # =====================================================================
        promotion_analytics = _build_promotion_analytics(
            start_date, end_date, prev_start, prev_end, period_bookings_count
        )

        # =====================================================================
        # PHẢN HỒI JSON TỔNG HỢP TOÀN BỘ DỮ LIỆU THỐNG KÊ
        # =====================================================================
        return Response({
            'success': True,
            'filter': filter_type,
            'filter_label': filter_label,
            'summary': {
                'total_revenue': int(period_revenue),
                'all_time_revenue': int(all_time_revenue),
                'room_revenue': int(period_room_revenue),
                'service_revenue': int(period_service_revenue),
                'total_bookings': period_bookings_count,
                'all_time_bookings': all_time_bookings_count,
                'sold_room_nights': sold_room_nights,
                'available_room_nights': available_room_nights,
                'occupancy_rate': occupancy_rate,
                'occupied_rooms': occupied_rooms_count,
                'available_rooms': available_rooms_count,
                'cleaning_rooms': cleaning_rooms_count,
                'maintenance_rooms': maintenance_rooms_count,
                'total_rooms': total_rooms_count,
                'average_order_value': int(average_order_value),
                'adr': int(adr),
                'revpar': int(revpar),
                'alos': float(alos),
                'growth_rate': growth_rate,
                'prev_label': prev_label,
            },
            'revenue_chart': revenue_chart_data,
            'room_status': room_status_data,
            'revenue_by_category': revenue_by_category_data,
            'payment_methods': payment_methods_data,
            'revenue_mix': revenue_mix_data,
            'customer_segments': customer_segments_data,
            'top_corporate_partners': top_corporate_partners,
            'top_rooms': top_rooms_data,
            'top_vip_customers': top_vip_data,
            'chatbot_analytics': chatbot_analytics,
            'promotion_analytics': promotion_analytics,
            'server_time': now.isoformat(),
        }, status=status.HTTP_200_OK)


def _build_chatbot_analytics(start_date, end_date, prev_start, prev_end):
    """Tổng hợp số liệu vận hành Trợ lý AI Concierge trong kỳ báo cáo."""
    period_logs = ChatbotInteractionLog.objects.filter(
        created_at__gte=start_date,
        created_at__lte=end_date,
    ).select_related('user')

    ask_logs = period_logs.exclude(response_source='confirm_action')
    total_interactions = ask_logs.count()

    prev_interactions = ChatbotInteractionLog.objects.filter(
        created_at__gte=prev_start,
        created_at__lte=prev_end,
    ).exclude(response_source='confirm_action').count()

    if prev_interactions > 0:
        growth_rate = round(((total_interactions - prev_interactions) / prev_interactions) * 100, 1)
    elif total_interactions > 0:
        growth_rate = 100.0
    else:
        growth_rate = 0.0

    ai_responses = ask_logs.filter(
        response_source__in=['gemini_ai', 'gemini_ai_fallback_model']
    ).count()
    fallback_responses = ask_logs.filter(response_source='local_smart_fallback').count()
    ai_success_rate = round((ai_responses / total_interactions) * 100, 1) if total_interactions > 0 else 0.0

    inhouse_actions_count = period_logs.filter(
        action_triggered__in=['housekeeping', 'maintenance', 'lost_found', 'service_order_confirmed']
    ).count()
    handoff_count = ask_logs.filter(
        Q(intent_category='human_handoff') | Q(action_triggered='handoff_prompt')
    ).count()
    handoff_rate = round((handoff_count / total_interactions) * 100, 1) if total_interactions > 0 else 0.0
    authenticated_count = ask_logs.filter(is_authenticated_user=True).count()
    avg_latency_ms = int(round(ask_logs.aggregate(avg=Avg('latency_ms'))['avg'] or 0))
    helpful_count = ask_logs.filter(user_feedback='helpful').count()
    unhelpful_count = ask_logs.filter(user_feedback='unhelpful').count()
    feedback_total = helpful_count + unhelpful_count
    satisfaction_rate = round((helpful_count / feedback_total) * 100, 1) if feedback_total > 0 else None

    intent_labels = dict(ChatbotInteractionLog.INTENT_CHOICES)
    intent_colors = ['#2563eb', '#0891b2', '#059669', '#d97706', '#7c3aed', '#db2777', '#4f46e5', '#64748b']
    intent_rows = ask_logs.values('intent_category').annotate(cnt=Count('id')).order_by('-cnt')
    intent_breakdown = []
    for idx, row in enumerate(intent_rows):
        code = row['intent_category']
        cnt = row['cnt']
        intent_breakdown.append({
            'code': code,
            'name': intent_labels.get(code, code),
            'count': cnt,
            'percentage': round((cnt / total_interactions) * 100, 1) if total_interactions > 0 else 0.0,
            'color': intent_colors[idx % len(intent_colors)],
        })

    lang_meta = {
        'vi': ('Tiếng Việt', '#2563eb'),
        'en': ('English', '#059669'),
        'ko': ('한국어 (Hàn)', '#d97706'),
        'zh': ('中文 (Trung)', '#db2777'),
    }
    lang_rows = ask_logs.values('detected_lang').annotate(cnt=Count('id')).order_by('-cnt')
    language_breakdown = []
    for row in lang_rows:
        code = row['detected_lang'] or 'vi'
        cnt = row['cnt']
        label, color = lang_meta.get(code, (code.upper(), '#64748b'))
        language_breakdown.append({
            'code': code,
            'name': label,
            'count': cnt,
            'percentage': round((cnt / total_interactions) * 100, 1) if total_interactions > 0 else 0.0,
            'color': color,
        })

    recent_logs = []
    for log in period_logs.order_by('-created_at')[:20]:
        user_disp = (
            (log.user.get_full_name() or log.user.username)
            if log.user
            else 'Khách vãng lai'
        )
        recent_logs.append({
            'id': log.id,
            'user_display': user_disp,
            'is_authenticated': log.is_authenticated_user,
            'detected_lang': log.detected_lang,
            'intent_category': log.intent_category,
            'intent_label': intent_labels.get(log.intent_category, log.intent_category),
            'response_source': log.response_source,
            'action_triggered': log.action_triggered,
            'user_message': log.user_message,
            'latency_ms': log.latency_ms,
            'user_feedback': log.user_feedback,
            'created_at': timezone.localtime(log.created_at).strftime('%H:%M %d/%m'),
        })

    return {
        'summary': {
            'total_interactions': total_interactions,
            'prev_interactions': prev_interactions,
            'growth_rate': growth_rate,
            'ai_responses': ai_responses,
            'fallback_responses': fallback_responses,
            'ai_success_rate': ai_success_rate,
            'inhouse_actions_count': inhouse_actions_count,
            'handoff_count': handoff_count,
            'handoff_rate': handoff_rate,
            'avg_latency_ms': avg_latency_ms,
            'authenticated_count': authenticated_count,
            'helpful_count': helpful_count,
            'unhelpful_count': unhelpful_count,
            'feedback_total': feedback_total,
            'satisfaction_rate': satisfaction_rate,
        },
        'intent_breakdown': intent_breakdown,
        'language_breakdown': language_breakdown,
        'recent_logs': recent_logs,
    }


def _compute_booking_promo_discount(booking):
    """
    Tính số tiền giảm giá thực tế từ mã khuyến mãi của một đơn đặt phòng.
    Đồng bộ công thức với BookingSerializer.get_promotion_discount.
    """
    promo = booking.applied_promotion
    if not promo:
        return 0.0

    nights = 1
    if booking.check_in_date and booking.check_out_date:
        try:
            nights = max(1, (booking.check_out_date - booking.check_in_date).days)
        except Exception:
            nights = 1

    cat = booking.category or (booking.room.category if booking.room else None)
    if cat:
        daily_rate = float(cat.promo_price or cat.base_price or 0)
    else:
        daily_rate = float(booking.total_amount or 0) / nights if nights > 0 else 0.0

    subtotal = daily_rate * nights
    membership_disc = float(booking.membership_discount or 0)

    try:
        inv = booking.invoice
    except Exception:
        inv = None

    if inv and inv.room_charge is not None and float(inv.room_charge) > 0 and subtotal > 0:
        actual_promo = max(0.0, round(subtotal - float(inv.room_charge) - membership_disc))
        if actual_promo > 0:
            return float(actual_promo)

    if subtotal > 0:
        if promo.discount_type == 'percentage':
            calc_promo = (subtotal * float(promo.discount_value or 0)) / 100.0
            if promo.max_discount_amount:
                calc_promo = min(calc_promo, float(promo.max_discount_amount))
            return float(round(max(0.0, calc_promo)))
        return float(round(max(0.0, min(subtotal, float(promo.discount_value or 0)))))

    return 0.0


def _compute_booking_promo_revenue(booking):
    """Doanh thu của một đơn đặt phòng có áp dụng khuyến mãi (ưu tiên hóa đơn đã thanh toán)."""
    try:
        inv = booking.invoice
    except Exception:
        inv = None

    if inv and inv.status == 'paid' and inv.total_amount is not None:
        return float(inv.total_amount)
    return float(booking.total_amount or 0)


def _get_promotion_status(promo, now):
    if not promo.is_active:
        return 'inactive', 'Đã tạm dừng'
    if promo.valid_to and promo.valid_to < now:
        return 'expired', 'Hết hạn'
    if promo.valid_from and promo.valid_from > now:
        return 'upcoming', 'Sắp diễn ra'
    if promo.usage_limit is not None and promo.usage_limit > 0 and (promo.used_count or 0) >= promo.usage_limit:
        return 'depleted', 'Hết lượt dùng'
    return 'active', 'Đang diễn ra'


def _build_promotion_analytics(start_date, end_date, prev_start, prev_end, period_bookings_count):
    """
    Tổng hợp số liệu hiệu quả chương trình khuyến mãi trong kỳ báo cáo và lũy kế:
    - Số đơn áp dụng mã khuyến mãi, tỷ trọng trên tổng booking, tăng trưởng so kỳ trước
    - Doanh thu mang lại từ các đơn dùng mã & tổng chi phí giảm giá (VNĐ)
    - Hệ số ROI (Doanh thu / Tiền giảm) & Tỷ lệ sử dụng hạn mức (used_count / usage_limit)
    - Cơ cấu theo loại ưu đãi (% vs cố định) & Bảng xếp hạng từng chương trình khuyến mãi
    """
    now = timezone.now()
    period_start_d = start_date.date()
    period_end_d = end_date.date()
    prev_start_d = prev_start.date()
    prev_end_d = prev_end.date()

    all_promotions = list(Promotion.objects.all().order_by('-used_count', '-id'))

    active_promotions = 0
    upcoming_promotions = 0
    expired_or_inactive_promotions = 0
    total_used_count = 0
    total_usage_limit = 0

    promo_stats = {}
    for p in all_promotions:
        st_code, st_label = _get_promotion_status(p, now)
        if st_code == 'active':
            active_promotions += 1
        elif st_code == 'upcoming':
            upcoming_promotions += 1
        else:
            expired_or_inactive_promotions += 1

        used = int(p.used_count or 0)
        limit = int(p.usage_limit or 0)
        total_used_count += used
        total_usage_limit += limit
        redemption_rate = min(100.0, round((used / limit) * 100, 1)) if limit > 0 else 0.0

        promo_stats[p.id] = {
            'id': p.id,
            'code': p.code,
            'name': p.name or p.code,
            'discount_type': p.discount_type,
            'discount_value': int(p.discount_value or 0),
            'min_order_value': int(p.min_order_value or 0),
            'max_discount_amount': int(p.max_discount_amount) if p.max_discount_amount is not None else None,
            'valid_from': timezone.localtime(p.valid_from).strftime('%d/%m/%Y') if p.valid_from else '—',
            'valid_to': timezone.localtime(p.valid_to).strftime('%d/%m/%Y') if p.valid_to else '—',
            'status': st_code,
            'status_label': st_label,
            'used_count': used,
            'usage_limit': limit,
            'redemption_rate': redemption_rate,
            'period_bookings': 0,
            'period_revenue': 0.0,
            'period_discount': 0.0,
            'all_time_bookings': 0,
            'all_time_revenue': 0.0,
            'all_time_discount': 0.0,
        }

    # Lấy toàn bộ booking hợp lệ có áp dụng khuyến mãi (select_related để tránh N+1)
    promo_bookings_qs = (
        Booking.objects.filter(applied_promotion__isnull=False)
        .exclude(status__in=['cancelled', 'no_show'])
        .select_related('applied_promotion', 'category', 'room', 'room__category', 'invoice')
    )

    period_promo_bookings_count = 0
    prev_promo_bookings_count = 0
    period_promo_revenue = 0.0
    period_total_discount = 0.0

    type_buckets = {
        'percentage': {
            'code': 'percentage',
            'name': 'Giảm theo phần trăm (%)',
            'bookings_count': 0,
            'revenue': 0.0,
            'discount': 0.0,
            'color': '#2563eb',
        },
        'fixed': {
            'code': 'fixed',
            'name': 'Giảm tiền cố định (VNĐ)',
            'bookings_count': 0,
            'revenue': 0.0,
            'discount': 0.0,
            'color': '#059669',
        },
    }

    for b in promo_bookings_qs:
        pid = b.applied_promotion_id
        if pid not in promo_stats:
            continue

        rev = _compute_booking_promo_revenue(b)
        disc = _compute_booking_promo_discount(b)

        entry = promo_stats[pid]
        entry['all_time_bookings'] += 1
        entry['all_time_revenue'] += rev
        entry['all_time_discount'] += disc

        in_period = bool(
            b.check_in_date and b.check_out_date
            and b.check_in_date <= period_end_d
            and b.check_out_date >= period_start_d
        )
        in_prev_period = bool(
            b.check_in_date and b.check_out_date
            and b.check_in_date <= prev_end_d
            and b.check_out_date >= prev_start_d
        )

        if in_period:
            period_promo_bookings_count += 1
            period_promo_revenue += rev
            period_total_discount += disc

            entry['period_bookings'] += 1
            entry['period_revenue'] += rev
            entry['period_discount'] += disc

            dtype = b.applied_promotion.discount_type or 'percentage'
            bucket = type_buckets.get(dtype, type_buckets['percentage'])
            bucket['bookings_count'] += 1
            bucket['revenue'] += rev
            bucket['discount'] += disc

        if in_prev_period:
            prev_promo_bookings_count += 1

    if prev_promo_bookings_count > 0:
        bookings_growth_rate = round(
            ((period_promo_bookings_count - prev_promo_bookings_count) / prev_promo_bookings_count) * 100, 1
        )
    elif period_promo_bookings_count > 0:
        bookings_growth_rate = 100.0
    else:
        bookings_growth_rate = 0.0

    promo_booking_share = (
        round((period_promo_bookings_count / period_bookings_count) * 100, 1)
        if period_bookings_count > 0
        else 0.0
    )
    avg_discount_per_booking = (
        int(round(period_total_discount / period_promo_bookings_count))
        if period_promo_bookings_count > 0
        else 0
    )
    avg_revenue_per_booking = (
        int(round(period_promo_revenue / period_promo_bookings_count))
        if period_promo_bookings_count > 0
        else 0
    )
    roi_ratio = (
        round(period_promo_revenue / period_total_discount, 1)
        if period_total_discount > 0
        else 0.0
    )
    overall_redemption_rate = (
        min(100.0, round((total_used_count / total_usage_limit) * 100, 1))
        if total_usage_limit > 0
        else 0.0
    )

    by_discount_type = []
    for bucket in type_buckets.values():
        pct = (
            round((bucket['revenue'] / period_promo_revenue) * 100, 1)
            if period_promo_revenue > 0
            else (
                round((bucket['bookings_count'] / period_promo_bookings_count) * 100, 1)
                if period_promo_bookings_count > 0
                else 0.0
            )
        )
        by_discount_type.append({
            'code': bucket['code'],
            'name': bucket['name'],
            'bookings_count': bucket['bookings_count'],
            'revenue': int(round(bucket['revenue'])),
            'discount': int(round(bucket['discount'])),
            'percentage': pct,
            'color': bucket['color'],
        })

    # Sắp xếp danh sách chương trình theo hiệu quả trong kỳ -> doanh thu -> số lượt đã dùng
    sorted_promos = sorted(
        promo_stats.values(),
        key=lambda x: (x['period_revenue'], x['period_bookings'], x['all_time_revenue'], x['used_count']),
        reverse=True,
    )

    top_promotions = []
    for rank, item in enumerate(sorted_promos, start=1):
        p_rev = int(round(item['period_revenue']))
        p_disc = int(round(item['period_discount']))
        a_rev = int(round(item['all_time_revenue']))
        a_disc = int(round(item['all_time_discount']))
        item_roi = round(p_rev / p_disc, 1) if p_disc > 0 else (round(a_rev / a_disc, 1) if a_disc > 0 else 0.0)
        top_promotions.append({
            'rank': rank,
            'id': item['id'],
            'code': item['code'],
            'name': item['name'],
            'discount_type': item['discount_type'],
            'discount_value': item['discount_value'],
            'min_order_value': item['min_order_value'],
            'max_discount_amount': item['max_discount_amount'],
            'valid_from': item['valid_from'],
            'valid_to': item['valid_to'],
            'status': item['status'],
            'status_label': item['status_label'],
            'used_count': item['used_count'],
            'usage_limit': item['usage_limit'],
            'redemption_rate': item['redemption_rate'],
            'period_bookings': item['period_bookings'],
            'period_revenue': p_rev,
            'period_discount': p_disc,
            'all_time_bookings': item['all_time_bookings'],
            'all_time_revenue': a_rev,
            'all_time_discount': a_disc,
            'roi_ratio': item_roi,
        })

    chart_promotions = [
        {
            'code': p['code'],
            'name': p['name'],
            'revenue': p['period_revenue'],
            'discount': p['period_discount'],
            'bookings': p['period_bookings'],
            'roi_ratio': p['roi_ratio'],
        }
        for p in top_promotions
        if p['period_bookings'] > 0
    ][:8]

    return {
        'summary': {
            'total_promotions': len(all_promotions),
            'active_promotions': active_promotions,
            'upcoming_promotions': upcoming_promotions,
            'expired_or_inactive_promotions': expired_or_inactive_promotions,
            'promo_bookings_count': period_promo_bookings_count,
            'prev_promo_bookings_count': prev_promo_bookings_count,
            'bookings_growth_rate': bookings_growth_rate,
            'promo_booking_share': promo_booking_share,
            'promo_revenue': int(round(period_promo_revenue)),
            'total_discount_given': int(round(period_total_discount)),
            'avg_discount_per_booking': avg_discount_per_booking,
            'avg_revenue_per_booking': avg_revenue_per_booking,
            'roi_ratio': roi_ratio,
            'total_used_count': total_used_count,
            'total_usage_limit': total_usage_limit,
            'overall_redemption_rate': overall_redemption_rate,
        },
        'by_discount_type': by_discount_type,
        'chart_promotions': chart_promotions,
        'top_promotions': top_promotions,
    }
