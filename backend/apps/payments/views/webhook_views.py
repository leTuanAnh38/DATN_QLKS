"""Webhook SePay."""
import os
import re
from decimal import Decimal, InvalidOperation
from django.db import transaction
from django.utils import timezone
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import AllowAny
from ...bookings.models import Booking, GroupBooking
from ...bookings.email_service import send_booking_email_async, send_group_booking_email_async
from ...users.models import log_action
from ..models import Payment


class SepayWebhookView(APIView):
    """
    API endpoint: POST /api/payments/webhook/sepay/
    Nhận Webhook từ SePay khi có biến động số dư chuyển khoản VietQR thành công.
    Tự động cập nhật trạng thái đơn đặt phòng sang COMPLETED.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        # 1. Xác thực API Key từ SePay (bắt buộc fail-closed nếu thiếu secret)
        secret = os.getenv('SEPAY_WEBHOOK_SECRET', '').strip().strip('"').strip("'")
        auth_header = request.headers.get('Authorization', '')

        if not secret:
            return Response(
                {"success": False, "message": "SEPAY_WEBHOOK_SECRET chưa được cấu hình trên máy chủ."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE
            )

        token = auth_header.replace('Apikey', '').strip()
        if not auth_header or token != secret:
            return Response(
                {"success": False, "message": "Sai hoặc thiếu API Key xác thực SePay."},
                status=status.HTTP_401_UNAUTHORIZED
            )

        data = request.data
        transfer_type = data.get('transferType', 'in')
        if transfer_type and str(transfer_type).lower() != 'in':
            return Response({"success": True, "message": "Bỏ qua giao dịch không phải tiền vào."}, status=status.HTTP_200_OK)

        content = str(data.get('content', '') or data.get('description', ''))
        amount_val = data.get('transferAmount') or data.get('amount')
        sepay_id = data.get('id', '')
        reference_code = data.get('referenceCode', '')

        # 2. Tìm mã đơn booking_code hoặc group_code trong nội dung chuyển khoản bằng Regex
        # Hỗ trợ mọi biến thể ngân hàng: có gạch ngang (BK-DA5F79, GRP-912A34) hoặc nuốt gạch ngang
        booking = None
        group_booking = None

        match_grp = re.search(r'GRP-?([A-Za-z0-9]{4,10})', content, re.IGNORECASE)
        if match_grp:
            clean_grp = match_grp.group(1).upper()
            group_booking = GroupBooking.objects.filter(group_code__iexact=f"GRP-{clean_grp}").first()
            if not group_booking:
                group_booking = GroupBooking.objects.filter(group_code__icontains=clean_grp).first()
        else:
            match_doan = re.search(r'(?:doan|group)\s*#?([A-Za-z0-9]{4,10})', content, re.IGNORECASE)
            if match_doan:
                suffix = match_doan.group(1).upper()
                group_booking = GroupBooking.objects.filter(group_code__iexact=f"GRP-{suffix}").first()
                if not group_booking:
                    group_booking = GroupBooking.objects.filter(group_code__icontains=suffix).first()

        if not group_booking:
            match = re.search(r'BK-?([A-Za-z0-9]{4,10})', content, re.IGNORECASE)
            if match:
                clean_suffix = match.group(1).upper()
                booking = Booking.objects.filter(booking_code__iexact=f"BK-{clean_suffix}").first()
                if not booking:
                    booking = Booking.objects.filter(booking_code__icontains=clean_suffix).first()

        if not booking and not group_booking:
            return Response(
                {"success": False, "message": f"Không tìm thấy đơn đặt phòng hoặc đơn đặt đoàn từ nội dung: '{content}'"},
                status=status.HTTP_200_OK
            )

        # 3. Chuyển đổi và kiểm tra số tiền
        try:
            transfer_amount = Decimal(str(amount_val or 0))
        except (ValueError, TypeError, InvalidOperation):
            transfer_amount = Decimal('0')

        if transfer_amount <= Decimal('0'):
            return Response(
                {"success": False, "message": "Số tiền giao dịch phải lớn hơn 0 VND."},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Kiểm tra tính Idempotent (Chống gọi trùng lặp Webhook SePay gây nhân bản thanh toán / spam email)
        txn_id = f"SEPAY-{sepay_id}" if sepay_id else (f"SEPAY-{reference_code}" if reference_code else None)
        if txn_id and Payment.objects.filter(transaction_id=txn_id, payment_status='COMPLETED').exists():
            return Response({
                "success": True,
                "message": f"Webhook SePay: Giao dịch {txn_id} đã được xử lý và ghi nhận thành công trước đó (Idempotency).",
                "data": {"transaction_id": txn_id}
            }, status=status.HTTP_200_OK)

        # Xử lý đơn Đặt Đoàn (Group Booking)
        if group_booking:
            with transaction.atomic():
                group_booking = GroupBooking.objects.select_for_update().get(pk=group_booking.pk)
                if group_booking.status in ['cancelled', 'no_show']:
                    # Ghi nhận giao dịch chuyển khoản muộn để đối soát hoàn tiền, KHÔNG khôi phục trạng thái phòng/đoàn (tránh overbooking)
                    late_txn = f"SEPAY-{sepay_id}" if sepay_id else (f"SEPAY-{reference_code}" if reference_code else None)
                    late_defaults = {
                        'group_booking': group_booking,
                        'amount': transfer_amount,
                        'payment_method': 'TRANSFER',
                        'payment_status': 'COMPLETED',
                    }
                    if late_txn:
                        Payment.objects.update_or_create(transaction_id=late_txn, defaults=late_defaults)
                    else:
                        Payment.objects.create(**late_defaults)
                    now_str = timezone.now().strftime('%d/%m/%Y %H:%M')
                    late_note = f"[CẢNH BÁO CHUYỂN KHOẢN MUỘN {now_str}]: SePay nhận {transfer_amount:,.0f} VND khi đoàn đã {group_booking.get_status_display()} — Cần đối soát hoàn tiền."
                    group_booking.note = f"{group_booking.note or ''}\n{late_note}".strip()
                    group_booking.save(update_fields=['note'])
                    try:
                        from ...notifications.models import Notification
                        from ...notifications.signals import get_finance_and_cashier_users
                        staff_users = get_finance_and_cashier_users()
                        Notification.objects.bulk_create([
                            Notification(
                                recipient=st,
                                title=f"[CHUYỂN KHOẢN MUỘN] Đoàn #{group_booking.group_code} đã hủy",
                                message=(
                                    f"Hệ thống vừa nhận {transfer_amount:,.0f} VND qua SePay cho đơn đoàn #{group_booking.group_code} "
                                    f"({group_booking.leader_name} - {group_booking.leader_phone}) dù đoàn đã ở trạng thái '{group_booking.get_status_display()}'. "
                                    f"Phòng KHÔNG được tự giữ lại để tránh overbooking — vui lòng liên hệ trưởng đoàn và lập Phiếu chi hoàn tiền."
                                ),
                                notification_type='payment',
                                action_url='/admin/groups',
                                priority='high',
                            )
                            for st in staff_users
                        ])
                    except Exception:
                        pass
                    log_action(
                        user=None,
                        action='UPDATE',
                        module='PAYMENT',
                        description=f"[CHUYỂN KHOẢN MUỘN] SePay nhận {transfer_amount:,.0f} VND cho Đơn Đoàn #{group_booking.group_code} đã hủy/no-show — cần hoàn tiền.",
                        request=request
                    )
                    return Response(
                        {
                            "success": False,
                            "code": "LATE_TRANSFER_ON_CANCELLED",
                            "late_transfer_refund_required": True,
                            "message": f"Đơn đoàn {group_booking.group_code} đã bị hủy/không đến. Đã ghi nhận giao dịch {transfer_amount:,.0f} VND và gửi cảnh báo cho Thu ngân xử lý hoàn tiền."
                        },
                        status=status.HTTP_200_OK
                    )
                txn_id = f"SEPAY-{sepay_id}" if sepay_id else (f"SEPAY-{reference_code}" if reference_code else None)
                defaults = {
                    'group_booking': group_booking,
                    'amount': transfer_amount or group_booking.deposit_amount or group_booking.total_amount,
                    'payment_method': 'TRANSFER',
                    'payment_status': 'COMPLETED'
                }
                pending_payment = Payment.objects.filter(
                    group_booking=group_booking,
                    payment_status='PENDING'
                ).order_by('-created_at').first()

                if pending_payment:
                    pending_payment.transaction_id = txn_id or pending_payment.transaction_id
                    pending_payment.amount = transfer_amount or pending_payment.amount
                    pending_payment.payment_method = 'TRANSFER'
                    pending_payment.payment_status = 'COMPLETED'
                    pending_payment.save(update_fields=['transaction_id', 'amount', 'payment_method', 'payment_status'])
                    payment = pending_payment
                else:
                    if txn_id:
                        payment, _ = Payment.objects.update_or_create(
                            transaction_id=txn_id,
                            defaults=defaults
                        )
                    else:
                        payment = Payment.objects.create(**defaults)

                Payment.objects.filter(group_booking=group_booking, payment_status='PENDING').delete()

                total_group_paid = sum(
                    Decimal(str(p.amount)) for p in group_booking.payments.filter(payment_status='COMPLETED')
                )
                deposit_required = Decimal(str(group_booking.deposit_amount or 0))
                full_required = Decimal(str(group_booking.total_amount or 0))
                is_deposit_met = deposit_required <= Decimal('0') or total_group_paid >= (deposit_required - Decimal('1000'))
                is_full_met = full_required > Decimal('0') and total_group_paid >= (full_required - Decimal('1000'))

                if is_deposit_met:
                    group_booking.is_deposit_paid = True
                    if group_booking.status == 'tentative':
                        group_booking.status = 'confirmed'
                elif deposit_required > total_group_paid:
                    # Chuyển khoản thiếu tiền cọc: tạo lại khoản PENDING cho phần cọc còn thiếu để theo dõi thu tiếp
                    remaining_deposit = deposit_required - total_group_paid
                    Payment.objects.create(
                        group_booking=group_booking,
                        amount=remaining_deposit,
                        payment_method='TRANSFER',
                        payment_status='PENDING',
                        transaction_id=f"TXN-{group_booking.group_code}-REM"
                    )
                grp_note = (group_booking.note or '').strip()
                pay_note = f"SePay VietQR Auto ({transfer_amount:,.0f} VND)"
                if pay_note not in grp_note:
                    group_booking.note = f"{grp_note} | {pay_note}" if grp_note else pay_note
                group_booking.save(update_fields=['is_deposit_paid', 'status', 'note'])

                if is_full_met:
                    if hasattr(group_booking, 'master_invoice') and group_booking.master_invoice:
                        inv = group_booking.master_invoice
                        inv.status = 'paid'
                        inv.payment_method = 'bank_transfer'
                        inv.paid_at = timezone.now()
                        inv.save()

                    for sub_b in group_booking.sub_bookings.all():
                        if sub_b.status in ['pending', 'unconfirmed']:
                            sub_b.status = 'confirmed'
                            sub_b.save(update_fields=['status'])
                        sub_b.service_requests.filter(is_paid=False).update(is_paid=True, payment_method='TRANSFER')
                        sub_b.extra_services.filter(is_paid=False).update(is_paid=True, payment_method='TRANSFER')
                elif group_booking.is_deposit_paid:
                    for sub_b in group_booking.sub_bookings.all():
                        if sub_b.status in ['pending', 'unconfirmed']:
                            sub_b.status = 'confirmed'
                            sub_b.save(update_fields=['status'])

            log_action(
                user=None,
                action='CREATE',
                module='INVOICE',
                description=f"SePay Webhook tự động ghi nhận thanh toán {transfer_amount:,.0f} VND cho Đơn Đoàn #{group_booking.group_code} (Tổng đã thu: {total_group_paid:,.0f} VND)",
                request=request
            )

            # Chỉ gửi email xác nhận thanh toán/đặt cọc thành công khi đã chuyển đủ tối thiểu mức cọc
            if is_deposit_met or is_full_met:
                try:
                    send_group_booking_email_async(
                        group_booking=group_booking,
                        email_type='payment_success'
                    )
                except Exception:
                    pass

            return Response({
                "success": True,
                "message": (
                    f"Webhook SePay: Thanh toán cho Đơn Đoàn {group_booking.group_code} thành công!"
                    if (is_deposit_met or is_full_met)
                    else f"Webhook SePay: Đã ghi nhận thanh toán một phần ({transfer_amount:,.0f} VND) cho Đơn Đoàn {group_booking.group_code}, vẫn còn thiếu cọc."
                ),
                "data": {
                    "group_code": group_booking.group_code,
                    "amount": float(transfer_amount),
                    "total_paid": float(total_group_paid),
                    "is_deposit_paid": bool(group_booking.is_deposit_paid),
                    "is_fully_paid": bool(is_full_met),
                }
            }, status=status.HTTP_200_OK)

        # 4. Cập nhật thanh toán và trạng thái Booking đơn lẻ trong Database
        with transaction.atomic():
            booking = Booking.objects.select_for_update().get(pk=booking.pk)
            if booking.status in ['cancelled', 'no_show']:
                # Ghi nhận giao dịch chuyển khoản muộn để đối soát hoàn tiền, giữ nguyên trạng thái cancelled/no_show & Invoice cancelled
                late_txn = f"SEPAY-{sepay_id}" if sepay_id else (f"SEPAY-{reference_code}" if reference_code else None)
                late_defaults = {
                    'booking': booking,
                    'amount': transfer_amount,
                    'payment_method': 'TRANSFER',
                    'payment_status': 'COMPLETED',
                }
                if late_txn:
                    Payment.objects.update_or_create(transaction_id=late_txn, defaults=late_defaults)
                else:
                    Payment.objects.create(**late_defaults)
                now_str = timezone.now().strftime('%d/%m/%Y %H:%M')
                late_note = f"[CẢNH BÁO CHUYỂN KHOẢN MUỘN {now_str}]: SePay nhận {transfer_amount:,.0f} VND khi đơn đã {booking.get_status_display()} — Cần đối soát hoàn tiền."
                booking.note = f"{booking.note or ''}\n{late_note}".strip()
                booking.save(update_fields=['note'])
                try:
                    from ...notifications.models import Notification
                    from ...notifications.signals import get_finance_and_cashier_users
                    guest_name = booking.guest.get_full_name() or booking.guest.username if booking.guest else "Khách hàng"
                    guest_phone = getattr(booking.guest, 'phone_number', '') if booking.guest else ''
                    phone_str = f" (SĐT: {guest_phone})" if guest_phone else ""
                    if booking.guest:
                        Notification.objects.create(
                            recipient=booking.guest,
                            title=f"Nhận chuyển khoản muộn cho đơn #{booking.booking_code} đã hủy",
                            message=(
                                f"Hệ thống vừa ghi nhận khoản chuyển khoản {transfer_amount:,.0f} VND cho đơn #{booking.booking_code}, "
                                f"tuy nhiên đơn này đã hết hạn thanh toán/bị hủy trước đó nên phòng không thể tự giữ lại. "
                                f"Bộ phận Thu ngân đã nhận cảnh báo và sẽ liên hệ hỗ trợ hoàn tiền cho quý khách."
                            ),
                            notification_type='payment',
                            action_url='/booking-history',
                            priority='high',
                        )
                    staff_users = get_finance_and_cashier_users(
                        exclude_user_id=booking.guest_id if booking.guest else None
                    )
                    Notification.objects.bulk_create([
                        Notification(
                            recipient=st,
                            title=f"[CHUYỂN KHOẢN MUỘN] Đơn #{booking.booking_code} đã hủy",
                            message=(
                                f"Khách {guest_name}{phone_str} vừa chuyển khoản {transfer_amount:,.0f} VND qua SePay cho đơn #{booking.booking_code} "
                                f"dù đơn đã ở trạng thái '{booking.get_status_display()}'. Vui lòng liên hệ khách và lập Phiếu chi hoàn tiền (REFUND_CANCEL)."
                            ),
                            notification_type='payment',
                            action_url='/admin/bookings',
                            priority='high',
                        )
                        for st in staff_users
                    ])
                except Exception:
                    pass
                log_action(
                    user=getattr(booking, 'guest', None),
                    action='UPDATE',
                    module='PAYMENT',
                    description=f"[CHUYỂN KHOẢN MUỘN] SePay nhận {transfer_amount:,.0f} VND cho đơn #{booking.booking_code} đã hủy/no-show — cần hoàn tiền.",
                    request=request
                )
                return Response(
                    {
                        "success": False,
                        "code": "LATE_TRANSFER_ON_CANCELLED",
                        "late_transfer_refund_required": True,
                        "message": f"Đơn đặt phòng {booking.booking_code} đã bị hủy/không đến. Đã ghi nhận giao dịch {transfer_amount:,.0f} VND và gửi cảnh báo tới Thu ngân để xử lý hoàn tiền."
                    },
                    status=status.HTTP_200_OK
                )

            txn_id = f"SEPAY-{sepay_id}" if sepay_id else (f"SEPAY-{reference_code}" if reference_code else None)
            defaults = {
                'booking': booking,
                'amount': transfer_amount or booking.total_amount,
                'payment_method': 'TRANSFER',
                'payment_status': 'COMPLETED'
            }

            # Tìm và cập nhật bản ghi PENDING trước đó của booking này (được tạo lúc khách bấm Đặt phòng)
            pending_payment = Payment.objects.filter(
                booking=booking,
                payment_status='PENDING'
            ).order_by('-created_at').first()

            if pending_payment:
                pending_payment.transaction_id = txn_id or pending_payment.transaction_id
                pending_payment.amount = transfer_amount or pending_payment.amount
                pending_payment.payment_method = 'TRANSFER'
                pending_payment.payment_status = 'COMPLETED'
                pending_payment.save(update_fields=['transaction_id', 'amount', 'payment_method', 'payment_status'])
                payment = pending_payment
            else:
                if txn_id:
                    payment, _ = Payment.objects.update_or_create(
                        transaction_id=txn_id,
                        defaults=defaults
                    )
                else:
                    payment = Payment.objects.create(**defaults)

            # Dọn dẹp các bản ghi PENDING thừa khác nếu có của booking này (tránh bị trùng 2 dòng trên màn hình Hóa đơn)
            Payment.objects.filter(booking=booking, payment_status='PENDING').delete()

            # Kiểm tra tổng số tiền đã thanh toán so với tổng đơn trước khi chốt paid
            total_paid = sum(
                Decimal(str(p.amount)) for p in booking.payments.filter(payment_status='COMPLETED')
            )
            expected_total = Decimal(str(booking.total_amount or 0))
            is_fully_paid = expected_total <= Decimal('0') or total_paid >= (expected_total - Decimal('1000'))

            if is_fully_paid:
                if hasattr(booking, 'invoice') and booking.invoice:
                    invoice = booking.invoice
                    invoice.status = 'paid'
                    invoice.payment_method = 'bank_transfer'
                    invoice.paid_at = timezone.now()
                    invoice.save()

                if booking.status in ['pending', 'unconfirmed']:
                    booking.status = 'paid'

                booking.service_requests.filter(is_paid=False).update(is_paid=True, payment_method='TRANSFER')
                booking.extra_services.filter(is_paid=False).update(is_paid=True, payment_method='TRANSFER')
            elif expected_total > total_paid:
                # Khách chuyển khoản thiếu: tạo lại khoản PENDING đúng bằng số tiền còn thiếu để không bị xóa mất công nợ
                remaining_due = expected_total - total_paid
                Payment.objects.create(
                    booking=booking,
                    amount=remaining_due,
                    payment_method='TRANSFER',
                    payment_status='PENDING',
                    transaction_id=f"TXN-{booking.booking_code}-REM"
                )

            note_str = (booking.note or '').strip()
            pay_note = f"SePay VietQR Auto ({transfer_amount:,.0f} VND)"
            if pay_note not in note_str:
                booking.note = f"{note_str} | {pay_note}" if note_str else pay_note
            booking.save(update_fields=['status', 'note'])

        log_action(
            user=getattr(booking, 'guest', None),
            action='UPDATE',
            module='PAYMENT',
            description=f"SePay Webhook ghi nhận thanh toán {transfer_amount:,.0f} VND cho đơn {booking.booking_code} (Tổng đã thu: {total_paid:,.0f}/{expected_total:,.0f} VND)",
            request=request
        )

        # TRIGGER 2 - Chỉ gửi email xác nhận ĐÃ THANH TOÁN THÀNH CÔNG khi khách đã chuyển đủ số tiền đơn
        if is_fully_paid:
            recipient_target = None
            if hasattr(booking, 'invoice') and booking.invoice and booking.invoice.invoice_recipient_email:
                recipient_target = booking.invoice.invoice_recipient_email.strip()
            elif booking.guest and booking.guest.email:
                recipient_target = booking.guest.email.strip()

            send_booking_email_async(
                booking=booking,
                email_type='payment_success',
                custom_subject=f"[Khách Sạn TA Đà Nẵng] Xác nhận ĐÃ THANH TOÁN THÀNH CÔNG - Đơn #{booking.booking_code}",
                recipient_email=recipient_target
            )

        return Response({
            "success": True,
            "message": (
                f"Đã cập nhật trạng thái COMPLETED cho đơn {booking.booking_code} thành công!"
                if is_fully_paid
                else f"Đã ghi nhận thanh toán một phần ({transfer_amount:,.0f} VND) cho đơn {booking.booking_code}, còn thiếu {(expected_total - total_paid):,.0f} VND."
            ),
            "booking_code": booking.booking_code,
            "is_fully_paid": bool(is_fully_paid),
            "total_paid": float(total_paid),
        }, status=status.HTTP_200_OK)
