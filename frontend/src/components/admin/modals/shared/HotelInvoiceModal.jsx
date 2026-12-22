import React, { useState, useEffect } from 'react';
import { Printer, X, Lightbulb, Building2 } from 'lucide-react';
import api from '../../../../services/api';
import { resolveMediaUrl } from '../../../../utils/mediaUrl';

/**
 * Component Modal & Mẫu In Hóa Đơn Đặt Phòng (Check-in Invoice Voucher)
 * Thiết kế chuẩn phom Hóa đơn / Phiếu xác nhận nhận phòng Khách sạn:
 * - Tông màu trắng đen / monochrome trang nhã, sắc nét cho in ấn giấy A4
 * - KHÔNG có icon emoji, KHÔNG có chữ màu mè hay badge gradient
 * - Tương thích lệnh in trình duyệt window.print() (chỉ in nội dung hóa đơn, ẩn hoàn toàn giao diện xung quanh)
 */
export default function HotelInvoiceModal({ booking, payment, transaction, paymentMethod, onClose }) {
    // Tự động tải thông tin khách sạn từ Cài đặt hệ thống
    const [hotelInfo, setHotelInfo] = useState({
        hotel_name: 'Khách Sạn TA Đà Nẵng',
        hotel_slogan: 'Khách Sạn & Khu Nghỉ Dưỡng',
        address: '08 Võ Nguyên Giáp, Bãi biển Mỹ Khê, Quận Ngũ Hành Sơn, TP. Đà Nẵng',
        hotline: '1900 8899',
        email: 'contact@tahotel.vn',
        tax_code: '0401234567',
        vat_percent: 8,
        service_charge_percent: 5
    });

    useEffect(() => {
        let isMounted = true;
        api.get('/hotel-settings/')
            .then(res => {
                const data = res.data?.data || res.data;
                if (data && isMounted) {
                    setHotelInfo(prev => ({
                        ...prev,
                        hotel_name: data.hotel_name || prev.hotel_name,
                        hotel_slogan: data.hotel_slogan || prev.hotel_slogan,
                        address: data.address || prev.address,
                        hotline: data.hotline || prev.hotline,
                        email: data.email || prev.email,
                        tax_code: data.tax_code || prev.tax_code,
                        logo_url: resolveMediaUrl(data.logo_url),
                        vat_percent: data.vat_percent != null ? Number(data.vat_percent) : prev.vat_percent,
                        service_charge_percent: data.service_charge_percent != null ? Number(data.service_charge_percent) : prev.service_charge_percent,
                    }));
                }
            })
            .catch(() => {});
        return () => { isMounted = false; };
    }, []);

    // Helper format ngày DD/MM/YYYY
    const formatDate = (dateStr) => {
        if (!dateStr) return '—';
        try {
            const parts = String(dateStr).split('T')[0].split('-');
            if (parts.length === 3) {
                return `${parts[2]}/${parts[1]}/${parts[0]}`;
            }
        } catch {
            return dateStr;
        }
        return dateStr;
    };

    // Helper format ngày giờ DD/MM/YYYY HH:mm
    const formatDateTime = (isoStr) => {
        if (!isoStr) {
            const now = new Date();
            const time = now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
            const date = now.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
            return `${date} ${time}`;
        }
        try {
            const d = new Date(isoStr);
            if (isNaN(d.getTime())) return isoStr;
            const time = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
            const date = d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
            return `${date} ${time}`;
        } catch {
            return isoStr;
        }
    };

    // Helper format tiền tệ VNĐ: e.g. 1,440,000đ
    const formatCurrency = (amount) => {
        const num = Number(amount) || 0;
        return `${num.toLocaleString('vi-VN')}đ`;
    };

    // Xác định chuẩn hóa mã phương thức thanh toán: 'CASH' | 'TRANSFER' | 'CREDIT_CARD' | 'MOMO' | 'MIXED'
    const resolvePaymentMethodCode = () => {
        // 1. Kiểm tra nếu danh sách payments có nhiều phương thức khác nhau đã hoàn tất
        if (booking?.payments && Array.isArray(booking.payments)) {
            const completed = booking.payments.filter(p => p.payment_status === 'COMPLETED');
            if (completed.length > 0) {
                const normalizedMethods = new Set();
                completed.forEach(p => {
                    const m = String(p.payment_method || '').trim().toLowerCase();
                    if (['cash', 'tiền mặt', 'tien_mat', 'reception'].includes(m)) {
                        normalizedMethods.add('CASH');
                    } else if (['transfer', 'bank_transfer', 'vietqr', 'chuyen_khoan', 'chuyển khoản', 'qr'].includes(m)) {
                        normalizedMethods.add('TRANSFER');
                    } else if (['credit_card', 'card', 'pos', 'the_tin_dung'].includes(m)) {
                        normalizedMethods.add('CREDIT_CARD');
                    } else if (['momo'].includes(m)) {
                        normalizedMethods.add('MOMO');
                    } else if (m) {
                        normalizedMethods.add(m.toUpperCase());
                    }
                });
                if (normalizedMethods.size > 1) {
                    return 'MIXED';
                }
                if (normalizedMethods.size === 1) {
                    return Array.from(normalizedMethods)[0];
                }
            }
        }

        const isGroup = Boolean(
            booking?.is_group_booking ||
            booking?.is_group_master ||
            booking?.group_booking ||
            booking?.group_booking_code ||
            booking?.group_booking_id
        );

        if (isGroup && booking?.group_payment_method) {
            const gpm = String(booking.group_payment_method).trim().toUpperCase();
            if (['TRANSFER', 'VIETQR', 'BANK_TRANSFER', 'CHUYEN_KHOAN'].includes(gpm)) return 'TRANSFER';
            if (['CASH', 'TIEN_MAT'].includes(gpm)) return 'CASH';
            if (['MIXED'].includes(gpm)) return 'MIXED';
            if (['CREDIT_CARD', 'CARD'].includes(gpm)) return 'CREDIT_CARD';
            if (['MOMO'].includes(gpm)) return 'MOMO';
        }

        const raw = (
            paymentMethod ||
            payment?.payment_method ||
            payment?.method ||
            transaction?.payment_method ||
            transaction?.method ||
            booking?.payment_method ||
            booking?.group_payment_method ||
            booking?.group_booking?.payment_method ||
            booking?.group_booking?.master_invoice?.payment_method ||
            booking?.invoice?.payment_method ||
            ''
        );

        const rawLower = String(raw).trim().toLowerCase();
        if (rawLower === 'mixed' || rawLower.includes('hỗn hợp') || rawLower.includes('hon_hop')) {
            return 'MIXED';
        }
        if (['cash', 'tiền mặt', 'tien_mat', 'reception', 'tai_quay', 'tại quầy', 'tại lễ tân'].includes(rawLower)) {
            return 'CASH';
        }
        if (['transfer', 'bank_transfer', 'vietqr', 'chuyen_khoan', 'chuyển khoản', 'qr'].includes(rawLower)) {
            return 'TRANSFER';
        }
        if (['credit_card', 'card', 'pos', 'the_tin_dung', 'thẻ tín dụng', 'quẹt thẻ pos'].includes(rawLower)) {
            return 'CREDIT_CARD';
        }
        if (['momo'].includes(rawLower)) {
            return 'MOMO';
        }

        // Kiểm tra tiếp trong booking.note
        const noteLower = (booking?.note || '').toLowerCase();
        const hasQrNote = noteLower.includes('vietqr') || noteLower.includes('chuyển khoản') || noteLower.includes('transfer');
        const hasCashNote = noteLower.includes('tiền mặt') || noteLower.includes('tại quầy') || noteLower.includes('reception') || noteLower.includes('cash');
        const hasPosNote = noteLower.includes('quẹt thẻ') || noteLower.includes('pos') || noteLower.includes('credit_card');
        if ([hasQrNote, hasCashNote, hasPosNote].filter(Boolean).length > 1) {
            return 'MIXED';
        }
        if (hasPosNote) {
            return 'CREDIT_CARD';
        }
        if (hasQrNote) {
            return 'TRANSFER';
        }
        if (hasCashNote || noteLower.includes('tại lễ tân')) {
            return 'CASH';
        }

        // Nếu là phòng thuộc đoàn, kiểm tra tiếp thanh toán của hợp đồng đoàn
        if (isGroup) {
            const grpRaw = String(booking?.group_payment_method || booking?.group_booking?.payment_method || '').toUpperCase();
            if (['TRANSFER', 'VIETQR', 'BANK_TRANSFER'].includes(grpRaw)) {
                return 'TRANSFER';
            }
            if (['CREDIT_CARD', 'CARD', 'POS'].includes(grpRaw)) {
                return 'CREDIT_CARD';
            }
            if (grpRaw === 'MIXED') return 'MIXED';
            if (grpRaw === 'CASH') return 'CASH';
        }

        // Nếu đơn đã hoàn thành/check-out mà không có ghi chú VietQR -> Mặc định là Tiền mặt tại quầy
        if (['completed', 'checked_out'].includes(booking?.status)) {
            return 'CASH';
        }

        return 'CASH';
    };

    const resolveDynamicMixedLabel = () => {
        if (booking?.payment_method_display && String(booking.payment_method_display).includes('Hỗn hợp')) {
            return booking.payment_method_display;
        }
        const labelMap = {
            CASH: 'Tiền mặt',
            TRANSFER: 'VietQR',
            CREDIT_CARD: 'Quẹt thẻ POS',
            MOMO: 'Ví MoMo',
        };
        const completed = Array.isArray(booking?.payments)
            ? booking.payments.filter((p) => p.payment_status === 'COMPLETED')
            : [];
        const uniqueLabels = [];
        const seen = new Set();
        completed.forEach((p) => {
            const m = String(p.payment_method || '').trim().toLowerCase();
            let ch = '';
            if (['cash', 'tiền mặt', 'tien_mat', 'reception'].includes(m)) ch = 'CASH';
            else if (['transfer', 'bank_transfer', 'vietqr', 'chuyen_khoan', 'chuyển khoản', 'qr'].includes(m)) ch = 'TRANSFER';
            else if (['credit_card', 'card', 'pos', 'the_tin_dung'].includes(m)) ch = 'CREDIT_CARD';
            else if (['momo', 'zalopay'].includes(m)) ch = 'MOMO';
            if (ch && !seen.has(ch)) {
                seen.add(ch);
                uniqueLabels.push(labelMap[ch]);
            }
        });
        if (uniqueLabels.length > 1) {
            return `Hỗn hợp (${uniqueLabels.join(' & ')})`;
        }
        return 'Thanh toán hỗn hợp';
    };

    // Nhãn trạng thái phương thức thanh toán cho bảng Chi tiết tiền phòng
    const getPaidMethodLabel = () => {
        const code = resolvePaymentMethodCode();
        if (code === 'MIXED') return `Đã thanh toán (${resolveDynamicMixedLabel()})`;
        if (code === 'CASH') return 'Đã thanh toán (Tiền mặt)';
        if (code === 'TRANSFER') return 'Đã thanh toán (VietQR)';
        if (code === 'CREDIT_CARD') return 'Đã thanh toán (Quẹt thẻ POS)';
        if (code === 'MOMO') return 'Đã thanh toán (Ví MoMo)';
        return 'Đã thanh toán';
    };

    // Nhãn phương thức thanh toán riêng biệt cho từng dịch vụ phát sinh
    const getServicePaymentBadgeLabel = (service) => {
        if (!service) return 'Đã thanh toán';
        const method = String(service.payment_method || '').toUpperCase();
        const svcNote = (service.note || '').toLowerCase();
        if (['CARD', 'CREDIT_CARD', 'POS'].includes(method) || svcNote.includes('quẹt thẻ') || svcNote.includes('pos')) {
            return 'Đã thanh toán (Quẹt thẻ POS)';
        }
        if (method === 'CASH' || svcNote.includes('tiền mặt')) {
            return 'Đã thanh toán (Tiền mặt)';
        }
        if (method === 'TRANSFER' || method === 'VIETQR' || method === 'BANK_TRANSFER') {
            return 'Đã thanh toán (VietQR)';
        }
        if (method === 'MOMO' || method === 'ZALOPAY') {
            return 'Đã thanh toán (Ví MoMo)';
        }
        const payList = Array.isArray(booking?.payments) ? booking.payments.filter(p => p.payment_status === 'COMPLETED') : [];
        const labelOf = (m) => {
            const up = String(m || '').toUpperCase();
            if (['CARD', 'CREDIT_CARD', 'POS'].includes(up)) return 'Đã thanh toán (Quẹt thẻ POS)';
            if (['TRANSFER', 'VIETQR', 'BANK_TRANSFER'].includes(up)) return 'Đã thanh toán (VietQR)';
            if (['MOMO', 'ZALOPAY'].includes(up)) return 'Đã thanh toán (Ví MoMo)';
            return 'Đã thanh toán (Tiền mặt)';
        };
        const coPay = payList.find(p => String(p.transaction_id || '').startsWith('TXN-CHECKOUT'));
        if (service.is_paid && (service.source === 'service_request' || service.request_id || String(service.id).startsWith('req_'))) {
            const reqId = service.request_id || String(service.id).replace('req_', '');
            const reqPay = payList.find(p => String(p.transaction_id || '') === 'SVC-REQ-' + reqId);
            if (reqPay) return labelOf(reqPay.payment_method);
            if (coPay) return labelOf(coPay.payment_method);
            return 'Đã thanh toán (Tiền mặt)';
        }
        if (coPay && service.is_paid && !service.payment_method) return labelOf(coPay.payment_method);
        return getPaidMethodLabel();
    };

    // Nhãn dòng khấu trừ đã thanh toán trong khối Tổng kết
    const getPaidAdvanceLabel = () => {
        const code = resolvePaymentMethodCode();
        if (code === 'MIXED') return `Đã thanh toán (${resolveDynamicMixedLabel()}):`;
        if (code === 'CASH') return 'Đã thanh toán (Tiền mặt):';
        if (code === 'TRANSFER') return 'Đã thanh toán (VietQR):';
        if (code === 'CREDIT_CARD') return 'Đã thanh toán (Quẹt thẻ POS):';
        if (code === 'MOMO') return 'Đã thanh toán (Ví MoMo):';
        return 'Đã thanh toán:';
    };

    const isGroupMaster = Boolean(booking?.is_group_master || booking?.is_group_booking);
    const isGroupRoom = !isGroupMaster && Boolean(
        booking?.group_booking || 
        booking?.group_booking_code || 
        booking?.group_booking_id
    );

    const isCompanyAllInclusive = Boolean(
        booking?.is_company_all_inclusive ||
        booking?.group_billing_type === 'ALL_INCLUSIVE' ||
        booking?.billing_type === 'ALL_INCLUSIVE' ||
        booking?.group_booking?.billing_type === 'ALL_INCLUSIVE'
    );

    // Trích xuất phương thức thanh toán hiển thị trên thông tin đặt phòng
    const getPaymentMethod = () => {
        const code = resolvePaymentMethodCode();
        const methodDisplay =
            code === 'TRANSFER' ? 'VietQR' :
            code === 'CASH' ? 'Tiền mặt' :
            code === 'CREDIT_CARD' ? 'Quẹt thẻ POS' :
            code === 'MIXED' ? resolveDynamicMixedLabel() : '';
        if (isGroupMaster) {
            return booking?.payment_method_display || (methodDisplay ? `Hợp đồng Doanh nghiệp B2B (${methodDisplay})` : (booking?.payment_method || 'Hợp đồng Doanh nghiệp B2B (VietQR / Chuyển khoản)'));
        }
        if (isGroupRoom) {
            return `Gộp HĐ đoàn #${booking?.group_booking_code || ''} (Master-Billing${methodDisplay ? ` • ${methodDisplay}` : ''})`;
        }
        if (code === 'MIXED') return resolveDynamicMixedLabel();
        if (code === 'CASH') return 'Tiền mặt (Tại quầy lễ tân)';
        if (code === 'TRANSFER') return 'Chuyển khoản VietQR';
        if (code === 'CREDIT_CARD') return 'Quẹt thẻ POS / Tín dụng';
        if (code === 'MOMO') return 'Ví điện tử MoMo';
        if (booking?.note && booking.note.includes('Thanh toán:')) {
            const method = booking.note.split('Thanh toán:')[1].trim().split('|')[0].trim();
            if (method) return method;
        }
        return 'Tiền mặt / Chuyển khoản';
    };

    // Trích xuất yêu cầu đặc biệt từ note
    const getSpecialRequest = () => {
        if (!booking?.note) return 'Không có yêu cầu đặc biệt';
        const cleaned = booking.note.replace(/Thanh toán:[^|]+(\|)?/gi, '').trim();
        return cleaned || 'Không có yêu cầu đặc biệt';
    };

    const nights = Math.max(1, Number(booking?.nights) || 1);
    
    // Đối với đoàn (isGroupMaster): tiền phòng thuần được bóc tách từ các phòng con (không bao gồm tiền dịch vụ đã kê riêng)
    const isGroupAllInclusive = isGroupMaster && (booking?.billing_type === 'ALL_INCLUSIVE' || booking?.is_all_inclusive);

    // Thu thập toàn bộ dịch vụ phát sinh của các phòng con trong đoàn
    const groupSubExtraServices = React.useMemo(() => {
        if (!isGroupMaster || !Array.isArray(booking?.sub_bookings)) return [];
        const items = [];
        booking.sub_bookings.forEach((sub, sIdx) => {
            const roomNum = sub.room?.room_number || sub.room_number || `Phòng ${sIdx + 1}`;
            const services = Array.isArray(sub.extra_services) ? sub.extra_services : [];
            services.forEach((s) => {
                items.push({
                    ...s,
                    room_number: roomNum,
                    sub_booking_code: sub.booking_code
                });
            });
        });
        return items;
    }, [isGroupMaster, booking?.sub_bookings]);

    const isGroupContractService = (s) => {
        if (!s) return false;
        if (s.is_group_contract_item) return true;
        const nameLow = String(s.service_name || s.name || '').toLowerCase();
        const noteLow = String(s.note || '').toLowerCase();
        return (
            nameLow.includes('[đặt kèm đoàn]') ||
            noteLow.includes('đặt kèm đoàn') ||
            noteLow.includes('xe đưa đón sân bay cho đoàn')
        );
    };

    const groupContractExtraServices = React.useMemo(() => {
        return groupSubExtraServices.filter((s) => isGroupContractService(s));
    }, [groupSubExtraServices]);

    const groupIncidentalExtraServices = React.useMemo(() => {
        return groupSubExtraServices.filter((s) => !isGroupContractService(s));
    }, [groupSubExtraServices]);

    const groupContractServicesTotal = React.useMemo(() => {
        return groupContractExtraServices.reduce((sum, s) => sum + Number(s.total_price != null ? s.total_price : (Number(s.price || 0) * Number(s.quantity || 1))), 0);
    }, [groupContractExtraServices]);

    const groupIncidentalServicesTotal = React.useMemo(() => {
        return groupIncidentalExtraServices.reduce((sum, s) => sum + Number(s.total_price != null ? s.total_price : (Number(s.price || 0) * Number(s.quantity || 1))), 0);
    }, [groupIncidentalExtraServices]);

    const groupSubServicesTotal = React.useMemo(() => {
        return groupSubExtraServices.reduce((sum, s) => sum + Number(s.total_price != null ? s.total_price : (Number(s.price || 0) * Number(s.quantity || 1))), 0);
    }, [groupSubExtraServices]);

    // Trên Hóa đơn thanh toán: Chỉ hiển thị các khoản có phát sinh chi phí (>0đ) hoặc bồi thường thiệt hại.
    // Loại bỏ hoàn toàn các tiện ích dọn phòng miễn phí 0đ (Make-up Room) để hóa đơn chuẩn mực, không in chữ "Chưa thanh toán 0đ".
    // Với Hóa đơn tổng đoàn (isGroupMaster):
    // - ALL_INCLUSIVE: bao gồm cả dịch vụ đặt kèm hợp đồng + dịch vụ phát sinh tại các phòng.
    // - ROOM_ONLY: vẫn bao gồm các hạng mục đặt kèm theo hợp đồng đoàn (VD: xe đưa đón sân bay cho đoàn),
    //   còn dịch vụ khách tự gọi phát sinh riêng tại phòng được tách chú thích để khách thanh toán lẻ.
    const extraServices = React.useMemo(() => {
        const raw = isGroupMaster
            ? (isGroupAllInclusive ? groupSubExtraServices : groupContractExtraServices)
            : (Array.isArray(booking?.extra_services) ? booking.extra_services : []);

        return raw.filter((s) => {
            const name = (s.service_name || s.name || '').toLowerCase();
            const price = Number(s.price || s.unit_price || 0);
            const total = Number(s.total_price != null ? s.total_price : (price * Number(s.quantity || 1)));
            const isFreeCleaning = name.includes('make-up') || name.includes('dọn dẹp') || name.includes('dọn phòng');
            if (isFreeCleaning && total === 0) return false;
            return total > 0 || price > 0 || name.includes('bồi thường');
        });
    }, [isGroupMaster, isGroupAllInclusive, groupSubExtraServices, groupContractExtraServices, booking?.extra_services]);

    const extraServicesTotal = isGroupMaster
        ? (isGroupAllInclusive ? groupSubServicesTotal : groupContractServicesTotal)
        : (Number(booking?.extra_services_total) || 
            extraServices.reduce((sum, s) => sum + Number(s.total_price != null ? s.total_price : (Number(s.price || 0) * Number(s.quantity || 1))), 0));

    // Với hóa đơn phòng lẻ thuộc đoàn (ROOM_ONLY): phân tách dịch vụ đặt kèm hợp đồng đoàn vs dịch vụ phát sinh cá nhân
    const subRoomContractServicesTotal = React.useMemo(() => {
        if (!isGroupRoom) return 0;
        return extraServices
            .filter((s) => isGroupContractService(s))
            .reduce((sum, s) => sum + Number(s.total_price != null ? s.total_price : (Number(s.price || 0) * Number(s.quantity || 1))), 0);
    }, [isGroupRoom, extraServices]);
    const subRoomPersonalServicesTotal = Math.max(0, extraServicesTotal - subRoomContractServicesTotal);

    // Tính tiền phòng thuần:
    // Nếu là đoàn và có danh sách phòng con: tính tổng tiền phòng thực tế của các phòng con (bỏ qua phòng đã hủy)
    const groupPureRoomsAmount = React.useMemo(() => {
        if (!isGroupMaster || !Array.isArray(booking?.sub_bookings) || booking.sub_bookings.length === 0) {
            return null;
        }
        return booking.sub_bookings
            .filter((sub) => sub.status !== 'cancelled')
            .reduce((sum, sub) => {
                if (!isGroupAllInclusive) {
                    const pure = Number(sub.room_charge != null ? sub.room_charge : (sub.room_amount ?? sub.total_amount ?? 0));
                    return sum + (pure > 0 ? pure : 0);
                }
                const subServices = Array.isArray(sub.extra_services)
                    ? sub.extra_services.reduce((sSum, s) => sSum + (Number(s.price || 0) * Number(s.quantity || 1)), 0)
                    : 0;
                const subTotal = Number(sub.total_amount || 0);
                const subRoom = subTotal > subServices
                    ? (subTotal - subServices)
                    : Number(sub.room_charge != null ? sub.room_charge : (sub.room_amount || subTotal));
                return sum + (subRoom > 0 ? subRoom : 0);
            }, 0);
    }, [isGroupMaster, isGroupAllInclusive, booking?.sub_bookings]);

    const rawRoomAmount = Number(booking?.room_amount || booking?.total_amount) || 0;
    const roomAmount = isGroupMaster
        ? (groupPureRoomsAmount != null ? groupPureRoomsAmount : Math.max(0, rawRoomAmount - extraServicesTotal))
        : rawRoomAmount;
    
    // Tách biệt các khoản giảm giá:
    // 1. Giảm giá Hạng thành viên (Loyalty & Membership Program)
    const membershipDiscount = Number(booking?.membership_discount) || 0;
    // 2. Mã khuyến mãi (Promotion Voucher)
    const hasPromotion = Boolean(
        booking?.promotion_code || 
        booking?.applied_promotion || 
        (booking?.promotion_discount && Number(booking.promotion_discount) > 0) ||
        (booking?.discount_amount && Number(booking.discount_amount) > 0)
    );
    const hasDiscount = hasPromotion || membershipDiscount > 0;

    let pricePerNight = Number(booking?.daily_rate) || 0;
    if (!pricePerNight || pricePerNight <= 0 || !hasDiscount) {
        pricePerNight = Math.round((roomAmount + membershipDiscount) / nights);
    }

    const roomSubtotal = isGroupMaster ? roomAmount : (pricePerNight * nights);
    const totalDiscount = Math.max(0, roomSubtotal - roomAmount);

    // Tính chính xác số tiền giảm cho từng khoản (đảm bảo cộng trừ luôn khớp: roomSubtotal - promoDiscount - membershipDiscount = roomAmount):
    const promoDiscount = hasPromotion
        ? (totalDiscount > 0
            ? Math.max(0, totalDiscount - membershipDiscount)
            : Number(booking?.promotion_discount || 0))
        : 0;

    const tierName = booking?.guest_tier_name || 
        booking?.guest?.current_tier?.name || 
        booking?.guest_profile?.vip_tier || 
        'Hội viên';

    // Tổng thanh toán thực tế (Grand Total bao gồm cả tiền phòng và toàn bộ dịch vụ phát sinh)
    const grandTotal = isGroupMaster 
        ? (roomAmount + extraServicesTotal)
        : (roomAmount + extraServicesTotal);

    // Xác định đơn đã hủy hay không
    const isCancelled = ['cancelled', 'no_show'].includes(booking?.status);
    const isCompleted = ['completed', 'checked_out'].includes(booking?.status);

    // Xác định tiền phòng đã được thanh toán trước hay chưa
    const isRoomPaid = !isCancelled && Boolean(
        booking?.is_paid ||
        booking?.payment_status === 'COMPLETED' ||
        ['paid', 'PAID', 'completed', 'checked_out'].includes(booking?.status) ||
        (booking?.payments && Array.isArray(booking.payments) && booking.payments.some(p => p.payment_status === 'COMPLETED')) ||
        (booking?.note && (
            booking.note.toLowerCase().includes('vietqr: đã thanh toán') ||
            booking.note.toLowerCase().includes('đã thanh toán thành công')
        ))
    );

    const completedPayments = React.useMemo(() => {
        if (!booking?.payments || !Array.isArray(booking.payments)) return [];
        return booking.payments.filter(p => p.payment_status === 'COMPLETED');
    }, [booking?.payments]);

    const getPaymentTrancheLabel = (p, index) => {
        const m = String(p.payment_method || '').toUpperCase();
        let methodName = 'Tiền mặt';
        if (['TRANSFER', 'VIETQR', 'BANK_TRANSFER'].includes(m)) {
            methodName = 'Chuyển khoản VietQR';
        } else if (['CREDIT_CARD', 'CARD', 'POS', 'THE_TIN_DUNG'].includes(m)) {
            methodName = 'Quẹt thẻ POS';
        } else if (['MOMO'].includes(m)) {
            methodName = 'Ví MoMo';
        }
        if (p.transaction_id && String(p.transaction_id).startsWith('SVC-REQ')) {
            return `Đã thu ${methodName} (Dịch vụ tại phòng):`;
        }
        return `Đợt ${index + 1} (${methodName}):`;
    };

    const paidServicesTotal = React.useMemo(() => {
        return extraServices.filter(s => s.is_paid).reduce((sum, s) => {
            const price = Number(s.price || s.unit_price || 0);
            const total = Number(s.total_price != null ? s.total_price : (price * Number(s.quantity || 1)));
            return sum + total;
        }, 0);
    }, [extraServices]);

    const directGuestPaid = isCancelled ? 0 : (
        completedPayments.length > 0
            ? completedPayments.reduce((acc, p) => acc + Number(p.amount || 0), 0)
            : Number(booking?.paid_amount || 0)
    );

    const apiPaidAmount = booking?.paid_amount != null ? Number(booking.paid_amount) : null;
    const fallbackSinglePaid = (isRoomPaid ? roomAmount : 0) + paidServicesTotal;

    const paidAmount = isCancelled ? 0 : (
        isGroupMaster
            ? (isCompleted ? grandTotal : (booking?.is_deposit_paid ? Number(booking?.deposit_amount || 0) : 0))
            : isGroupRoom
                ? (isCompanyAllInclusive 
                    ? directGuestPaid 
                    : (isCompleted ? (subRoomPersonalServicesTotal || directGuestPaid) : directGuestPaid))
                : (isCompleted 
                    ? grandTotal 
                    : Math.max(directGuestPaid, apiPaidAmount != null ? apiPaidAmount : fallbackSinglePaid))
    );
    // Khoản dịch vụ đã thanh toán tiền mặt trực tiếp tại phòng nhưng chưa có bản ghi Payment riêng
    const uncoveredCashServicePaid = (!isCancelled && !isGroupMaster && !isGroupRoom && !isCompleted)
        ? (completedPayments.length > 0
            ? Math.max(0, paidAmount - directGuestPaid)
            : (isRoomPaid ? Math.min(paidServicesTotal, Math.max(0, paidAmount - roomAmount)) : 0))
        : 0;
    const balanceDue = isCancelled ? 0 : (
        isGroupMaster
            ? (isCompleted ? 0 : Math.max(0, grandTotal - paidAmount))
            : (isGroupRoom
                ? (isCompleted || isCompanyAllInclusive ? 0 : Math.max(0, subRoomPersonalServicesTotal - paidAmount))
                : (isCompleted || paidAmount >= grandTotal ? 0 : Math.max(0, grandTotal - paidAmount)))
    );
    const bookingCodeDisplay = `#${String(booking?.booking_code || booking?.group_code || '').replace('-', '')}`;
    const printDate = formatDateTime(booking?.actual_check_in || booking?.created_at || new Date().toISOString());

    // Lắng nghe phím Escape để đóng nhanh modal
    React.useEffect(() => {
        if (!booking) return;
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [booking, onClose]);

    // Kích hoạt lệnh in trình duyệt
    const handlePrint = () => {
        const printableEl = document.getElementById('hotel-invoice-printable');
        if (!printableEl) {
            window.print();
            return;
        }
        const printWindow = window.open('', '_blank', 'width=900,height=850');
        if (!printWindow) {
            window.print();
            return;
        }
        const styleNodes = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
            .map((node) => node.outerHTML)
            .join('\n');
        printWindow.document.open();
        printWindow.document.write(`<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8" /><title>Hóa Đơn Đặt Phòng ${bookingCodeDisplay}</title>${styleNodes}<style>@page { size: A4 portrait; margin: 12mm 15mm; } html, body { font-family: 'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif !important; font-variant-numeric: tabular-nums; background: #ffffff !important; color: #111827 !important; margin: 0 !important; padding: 0 !important; height: auto !important; min-height: 0 !important; overflow: visible !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; } #hotel-invoice-printable { font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif !important; font-variant-numeric: tabular-nums; position: static !important; width: 100% !important; max-width: 100% !important; min-height: 0 !important; height: auto !important; margin: 0 !important; padding: 0 !important; box-shadow: none !important; border: none !important; background: #ffffff !important; color: #111827 !important; } .no-print { display: none !important; }</style></head><body>${printableEl.outerHTML}<script>window.onload=function(){setTimeout(function(){window.focus();window.print();window.close();},250);};</script></body></html>`);
        printWindow.document.close();
    };

    if (!booking) return null;

    return (
        <div
            className="fixed inset-0 z-[110] overflow-y-auto bg-black/60 flex items-start justify-center p-2 sm:p-4 backdrop-blur-xs"
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            {/* Scoped CSS cho chế độ in A4: Ẩn tất cả body, chỉ hiển thị duy nhất #hotel-invoice-printable */}
            <style>{`
                @media print {
                    @page {
                        size: A4 portrait;
                        margin: 15mm 15mm 15mm 15mm;
                    }
                    body {
                        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif !important;
                        font-variant-numeric: tabular-nums;
                        background: #ffffff !important;
                        color: #000000 !important;
                    }
                    body * {
                        visibility: hidden !important;
                    }
                    #hotel-invoice-printable,
                    #hotel-invoice-printable * {
                        visibility: visible !important;
                    }
                    #hotel-invoice-printable {
                        position: fixed !important;
                        left: 0 !important;
                        top: 0 !important;
                        width: 100% !important;
                        max-width: 100% !important;
                        margin: 0 !important;
                        padding: 0 !important;
                        box-shadow: none !important;
                        border: none !important;
                        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif !important;
                        font-variant-numeric: tabular-nums;
                        background: #ffffff !important;
                        color: #000000 !important;
                    }
                    .no-print {
                        display: none !important;
                    }

                    /* Xóa triệt để khung viền, nền xám/bạc và padding quanh các nhãn trạng thái (badge) */
                    #hotel-invoice-printable td span,
                    #hotel-invoice-printable th span,
                    #hotel-invoice-printable span[class*="rounded"],
                    #hotel-invoice-printable span[class*="border"],
                    #hotel-invoice-printable .status-badge,
                    #hotel-invoice-printable td [class*="rounded"],
                    #hotel-invoice-printable td [class*="border"] {
                        border: none !important;
                        border-width: 0 !important;
                        background: transparent !important;
                        background-color: transparent !important;
                        box-shadow: none !important;
                        padding: 0 !important;
                        margin: 0 !important;
                        outline: none !important;
                    }

                    /* Đảm bảo hàng bảng không bị in bóng nền màu xám */
                    #hotel-invoice-printable tr,
                    #hotel-invoice-printable td {
                        background: transparent !important;
                        background-color: transparent !important;
                    }

                    /* Chữ trạng thái hiển thị màu đen rõ nét trên giấy in */
                    #hotel-invoice-printable td span {
                        color: #111827 !important;
                        font-weight: 600 !important;
                    }
                }
            `}</style>

            <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full border border-slate-200 overflow-y-auto max-h-[92dvh] my-1 sm:my-4">
                {/* THANH ĐIỀU KHIỂN (Ẩn khi in) - Sticky top */}
                <div className="no-print sticky top-0 z-20 bg-slate-900 text-white px-4 sm:px-6 py-2.5 sm:py-3.5 flex items-center justify-between border-b border-slate-800 shadow-xs">
                    <div className="flex items-center gap-1.5 sm:gap-2 truncate mr-2">
                        <span className="font-bold text-xs sm:text-sm tracking-wide truncate">
                            Xem Trước Hóa Đơn
                        </span>
                        <span className="text-[11px] sm:text-xs text-slate-400 font-mono shrink-0">
                            ({bookingCodeDisplay})
                        </span>
                    </div>
                    <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                        <button
                            type="button"
                            onClick={handlePrint}
                            className="hidden sm:flex px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-lg transition items-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
                        >
                            <Printer className="w-4 h-4 shrink-0" />
                            <span>In hóa đơn (Ctrl + P)</span>
                        </button>
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-3 sm:px-3.5 py-2 min-h-[40px] sm:min-h-0 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs rounded-lg transition cursor-pointer flex items-center gap-1"
                        >
                            <X className="w-4 h-4" />
                            <span>Đóng</span>
                        </button>
                    </div>
                </div>

                {/* VÙNG NỘI DUNG HÓA ĐƠN IN ẤN (Responsive trên mobile, chuẩn khổ A4 khi in) */}
                <div className="w-full">
                    <div
                        id="hotel-invoice-printable"
                        className="p-4 sm:p-10 bg-white text-slate-900 font-sans tabular-nums w-full"
                        style={{ color: '#111827' }}
                    >
                    {/* 1. HEADER: THÔNG TIN KHÁCH SẠN VÀ TIÊU ĐỀ HÓA ĐƠN */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4">
                        {/* Cột trái: Tên khách sạn & địa chỉ chính thức của Khách Sạn TA Đà Nẵng */}
                        <div className="flex items-start gap-3.5">
                            {hotelInfo.logo_url ? (
                                <img
                                    src={resolveMediaUrl(hotelInfo.logo_url)}
                                    alt={hotelInfo.hotel_name}
                                    className="w-12 h-12 object-contain shrink-0 rounded-lg border border-slate-200"
                                />
                            ) : (
                                <div className="w-11 h-11 shrink-0 rounded-xl bg-slate-900 text-white flex items-center justify-center font-serif font-black text-xl shadow-xs border border-slate-900 tracking-tighter">
                                    TA
                                </div>
                            )}
                            <div>
                                <h1 className="text-lg font-bold text-slate-900 leading-tight uppercase font-serif tracking-wide">
                                    {hotelInfo.hotel_name || 'Khách Sạn TA Đà Nẵng'}
                                </h1>
                                <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-widest mt-0.5">
                                    {hotelInfo.hotel_slogan || (hotelInfo.stars ? `${hotelInfo.stars}-Star Hotel & Resort` : 'Khách Sạn & Khu Nghỉ Dưỡng')}
                                </p>
                                <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                                    {hotelInfo.address || '08 Võ Nguyên Giáp, Bãi biển Mỹ Khê, Quận Ngũ Hành Sơn, TP. Đà Nẵng'}
                                </p>
                                <p className="text-[11px] text-slate-600 leading-relaxed font-mono">
                                    Hotline: {hotelInfo.hotline || '1900 8899'} | Email: {hotelInfo.email || 'contact@tahotel.vn'}{hotelInfo.tax_code ? ` | MST: ${hotelInfo.tax_code}` : ''}
                                </p>
                            </div>
                        </div>

                        {/* Cột phải: Tiêu đề Hóa Đơn & Mã đơn */}
                        <div className="text-left sm:text-right">
                            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 uppercase">
                                {isGroupMaster 
                                    ? (isCompleted ? 'HÓA ĐƠN THANH TOÁN ĐOÀN LƯU TRÚ & HỢP ĐỒNG B2B' : 'BẢNG KÊ CHI PHÍ TẠM TÍNH (GUEST FOLIO)')
                                    : (isCompleted ? 'HÓA ĐƠN THANH TOÁN (TAX INVOICE)' : 'HÓA ĐƠN ĐẶT PHÒNG')
                                }
                            </h2>
                            {isCancelled ? (
                                <span className="inline-block my-1 px-2.5 py-0.5 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded print:border-none print:bg-transparent print:shadow-none print:p-0 print:text-black">
                                    ĐƠN ĐÃ HỦY
                                </span>
                            ) : isCompleted ? (
                                <span className="inline-block my-1 px-2.5 py-0.5 text-xs font-bold text-purple-700 bg-purple-50 border border-purple-200 rounded print:border-none print:bg-transparent print:shadow-none print:p-0 print:text-black">
                                    ĐÃ QUYẾT TOÁN & HOÀN THÀNH
                                </span>
                            ) : isGroupMaster ? (
                                <span className="inline-block my-1 px-2.5 py-0.5 text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded print:border-none print:bg-transparent print:shadow-none print:p-0 print:text-black">
                                    BẢN TẠM TÍNH (CHỜ QUYẾT TOÁN KHI TRẢ PHÒNG)
                                </span>
                            ) : null}
                            <p className="text-xs text-slate-700 mt-1.5 font-medium">
                                {isGroupMaster ? 'Mã hợp đồng đoàn:' : 'Mã đặt phòng:'} <strong className="font-bold text-slate-900">{bookingCodeDisplay}</strong>
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                                Ngày lập: {printDate}
                            </p>
                        </div>
                    </div>

                    {/* Đường phân cách mảnh */}
                    <div className="border-t border-slate-200 my-4" />

                    {/* 2. KHỐI THÔNG TIN: THÔNG TIN KHÁCH HÀNG & THÔNG TIN ĐẶT PHÒNG (2 CỘT) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 text-xs py-2">
                        {/* 2.0 KHỐI PHÁP NHÂN DOANH NGHIỆP XUẤT HÓA ĐƠN VAT */}
                        {(booking.customer_type === 'CORPORATE' || booking.company_name || booking.invoice?.company_name) && (
                            <div className="sm:col-span-2 p-3.5 bg-slate-50 border border-slate-300 rounded-lg text-xs space-y-2 print:bg-transparent print:border-slate-400">
                                <div className="font-bold uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-1 flex flex-wrap items-center justify-between gap-1.5">
                                    <span>ĐƠN VỊ CÔNG TY / TỔ CHỨC (HÓA ĐƠN DOANH NGHIỆP):</span>
                                    <span className="text-[10px] font-mono px-2 py-0.5 bg-slate-200 text-slate-800 rounded font-bold shrink-0 print:border print:border-slate-300">
                                        VAT CORPORATE
                                    </span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-slate-800">
                                    <div>
                                        <span className="text-slate-500 block text-[11px]">Tên đơn vị (Công ty):</span>
                                        <strong className="text-slate-900 block mt-0.5">{booking.company_name || booking.invoice?.company_name || '—'}</strong>
                                    </div>
                                    <div>
                                        <span className="text-slate-500 block text-[11px]">Mã số thuế (MST):</span>
                                        <strong className="font-mono text-slate-900 block mt-0.5">{booking.company_tax_code || booking.invoice?.tax_code || '—'}</strong>
                                    </div>
                                    <div>
                                        <span className="text-slate-500 block text-[11px]">Địa chỉ trụ sở công ty:</span>
                                        <span className="text-slate-900 block mt-0.5 leading-snug">{booking.company_address || booking.invoice?.company_address || '—'}</span>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* 2.0.1 KHỐI THÔNG TIN ĐOÀN KHÁCH & MASTER-BILLING */}
                        {isGroupRoom && (
                            <div className="sm:col-span-2 p-3.5 bg-indigo-50 border border-indigo-200 rounded-lg text-xs space-y-1.5 print:bg-transparent print:border-slate-400">
                                <div className="font-bold uppercase tracking-wider text-indigo-900 border-b border-indigo-200/60 pb-1 flex flex-wrap items-center justify-between gap-1.5">
                                    <span className="flex items-center gap-1.5">
                                        <Building2 className="w-3.5 h-3.5 text-indigo-700 print:text-black shrink-0" /> PHÒNG THUỘC ĐOÀN KHÁCH: {booking.group_booking_name || booking.company_name || 'Khách đoàn Doanh nghiệp'}
                                    </span>
                                    <span className="text-[10px] font-mono px-2 py-0.5 bg-indigo-100 text-indigo-800 rounded font-bold shrink-0 print:border print:border-slate-300">
                                        MÃ ĐOÀN: #{booking.group_booking_code || ''}
                                    </span>
                                </div>
                                <p className="text-[11px] text-indigo-800 leading-snug">
                                    * <strong>Chính sách thanh toán Master-Billing:</strong> {
                                        (booking.is_company_all_inclusive || booking.group_billing_type === 'ALL_INCLUSIVE')
                                            ? 'Toàn bộ tiền phòng và mọi dịch vụ phát sinh được CÔNG TY BẢO LÃNH CHI TRẢ TOÀN BỘ trên Hóa đơn tổng đoàn. Khách lưu trú không cần thanh toán bất kỳ khoản nào tại quầy lễ tân.'
                                            : `Tiền phòng được kết chuyển và quyết toán trên Hóa đơn tổng của Doanh nghiệp (${booking.is_group_fully_paid ? 'Công ty đã thanh toán đủ 100%' : (booking.is_group_deposit_paid ? 'Công ty đã đặt cọc' : 'Công ty thanh toán tập trung')}). Khách lưu trú tại phòng chỉ thanh toán các khoản dịch vụ phát sinh cá nhân tại quầy khi trả phòng lẻ.`
                                    }
                                </p>
                            </div>
                        )}

                        {/* 2.1 CỘT TRÁI: THÔNG TIN KHÁCH HÀNG */}
                        <div>
                            <h3 className="font-bold text-[11px] uppercase tracking-wider text-slate-900 pb-1.5 border-b border-slate-200 mb-3">
                                {booking.customer_type === 'CORPORATE' ? 'NGƯỜI ĐẠI DIỆN LƯU TRÚ / NHẬN PHÒNG:' : 'THÔNG TIN KHÁCH HÀNG:'}
                            </h3>
                            <div className="space-y-2 text-slate-700">
                                <div className="flex gap-2">
                                    <span className="w-24 sm:w-28 shrink-0 text-slate-500">Họ tên khách:</span>
                                    <strong className="text-slate-900 font-bold min-w-0 break-words">{booking.guest_name || booking.customer_name || (typeof booking.guest === 'string' ? booking.guest : booking.guest?.name) || 'Khách vãng lai'}</strong>
                                </div>
                                <div className="flex gap-2">
                                    <span className="w-24 sm:w-28 shrink-0 text-slate-500">Số điện thoại:</span>
                                    <span className="text-slate-900 font-medium min-w-0 break-words">{booking.guest_phone || booking.guest?.phone_number || '—'}</span>
                                </div>
                                <div className="flex gap-2">
                                    <span className="w-24 sm:w-28 shrink-0 text-slate-500">Email:</span>
                                    <span className="text-slate-900 font-medium min-w-0 break-all">{booking.guest_email || booking.guest?.email || '—'}</span>
                                </div>
                                <div className="flex gap-2">
                                    <span className="w-24 sm:w-28 shrink-0 text-slate-500">CCCD / Hộ chiếu:</span>
                                    <span className="text-slate-900 font-medium min-w-0 break-words">{booking.identity_card || booking.guest?.identity_card || '—'}</span>
                                </div>
                            </div>
                        </div>

                        {/* 2.2 CỘT PHẢI: THÔNG TIN ĐẶT PHÒNG */}
                        <div>
                            <h3 className="font-bold text-[11px] uppercase tracking-wider text-slate-900 pb-1.5 border-b border-slate-200 mb-3">
                                THÔNG TIN ĐẶT PHÒNG:
                            </h3>
                            <div className="space-y-2 text-slate-700">
                                <div className="flex gap-2">
                                    <span className="w-24 sm:w-28 shrink-0 text-slate-500">{isGroupMaster ? 'Mã hợp đồng đoàn:' : 'Mã đặt phòng:'}</span>
                                    <strong className="text-slate-900 font-bold min-w-0 break-words">{bookingCodeDisplay}</strong>
                                </div>
                                <div className="flex gap-2">
                                    <span className="w-24 sm:w-28 shrink-0 text-slate-500">{isGroupMaster ? 'Quy mô lưu trú:' : 'Phòng lưu trú:'}</span>
                                    <strong className="text-slate-900 font-bold min-w-0 break-words">
                                        {isGroupMaster
                                            ? `${booking.total_rooms || booking.sub_bookings?.length || 1} phòng • ${booking.room_name || booking.group_name || 'Khách đoàn'}`
                                            : `${(booking.room_number || booking.room?.room_number) ? `Phòng ${booking.room_number || booking.room?.room_number}` : 'Chưa xếp số'} (${booking.room_name || booking.category?.name || booking.room?.room_type_name || 'Tiêu chuẩn'})`
                                        }
                                    </strong>
                                </div>
                                <div className="flex gap-2">
                                    <span className="w-24 sm:w-28 shrink-0 text-slate-500">Thời gian lưu trú:</span>
                                    <span className="text-slate-900 font-medium min-w-0 break-words">
                                        {formatDate(booking.check_in_date)} đến {formatDate(booking.check_out_date)} ({nights} đêm)
                                    </span>
                                </div>
                                <div className="flex gap-2">
                                    <span className="w-24 sm:w-28 shrink-0 text-slate-500">Phương thức:</span>
                                    <span className="text-slate-900 font-medium min-w-0 break-words">{getPaymentMethod()}</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 3. BẢNG CHI TIẾT THANH TOÁN PHÒNG NGHỈ HOẶC DANH SÁCH PHÒNG ĐOÀN */}
                    <div className="mt-6">
                        <h4 className="font-bold text-xs text-slate-900 mb-2">
                            {isGroupMaster ? 'Bảng kê chi tiết các phòng thuộc hợp đồng đoàn lưu trú:' : 'Chi tiết thanh toán phòng nghỉ:'}
                        </h4>

                        {/* Dạng danh sách thẻ gọn dọc cho Điện thoại (< sm), ẩn khi in A4 */}
                        <div className="sm:hidden print:hidden divide-y divide-slate-200 border-y border-slate-200 text-xs">
                            {isGroupMaster && Array.isArray(booking.sub_bookings) && booking.sub_bookings.length > 0 ? (
                                booking.sub_bookings.filter((sub) => sub.status !== 'cancelled').map((sub, idx) => {
                                    const subRoomNum = sub.room?.room_number || sub.room_number;
                                    const subCatName = sub.category?.name || sub.room_name || 'Phòng tiêu chuẩn';
                                    const subGuest = sub.guest_name || sub.customer_name || 'Theo danh sách đoàn';
                                    const subNights = Math.max(1, Number(sub.nights || nights));
                                    const subRoomCharge = Number(sub.room_charge != null ? sub.room_charge : (sub.room_amount || 0));
                                    const subTotal = isGroupAllInclusive
                                        ? (subRoomCharge > 0 ? subRoomCharge : (Number(sub.daily_rate || 0) * subNights))
                                        : Number(sub.total_amount || sub.room_amount || 0);
                                    const subPricePerNight = Number(sub.daily_rate || (subNights > 0 && subTotal > 0 ? Math.round(subTotal / subNights) : subTotal));
                                    return (
                                        <div key={sub.id || idx} className="py-3 space-y-1.5">
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <div className="font-bold text-slate-900">
                                                        {subRoomNum ? `Phòng ${subRoomNum}` : `Phòng ${idx + 1}`} - {subCatName}
                                                    </div>
                                                    <div className="text-[11px] text-slate-500">
                                                        Mã: #{sub.booking_code} • {subGuest}
                                                    </div>
                                                </div>
                                                <span className="font-bold text-slate-900 whitespace-nowrap shrink-0">
                                                    {formatCurrency(subTotal)}
                                                </span>
                                            </div>
                                            <div className="flex items-center justify-between gap-2 text-[10.5px]">
                                                <span className={`font-bold px-2 py-0.5 rounded border ${isCompleted ? 'text-purple-700 bg-purple-50 border-purple-200' : 'text-indigo-700 bg-indigo-50 border-indigo-200'}`}>
                                                    {isCompleted ? 'Đã quyết toán' : 'Bảo lãnh theo HĐ đoàn'}
                                                </span>
                                                <span className="text-slate-500">
                                                    {formatCurrency(subPricePerNight)} × {subNights} đêm
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })
                            ) : (
                                <div className="py-3 space-y-1.5">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <div className="font-bold text-slate-900">
                                                {isGroupMaster ? `Hợp đồng đoàn: ${booking.group_name || booking.room_name || 'Khách đoàn'}` : 'Tiền phòng nghỉ - Room Charge'}
                                            </div>
                                            <div className="text-[11px] text-slate-500">
                                                {isGroupMaster
                                                    ? `Gói lưu trú đoàn ${booking.total_rooms || 1} phòng (${nights} đêm)`
                                                    : `${(booking.room_number || booking.room?.room_number) ? `Phòng ${booking.room_number || booking.room?.room_number}` : (booking.room_name || booking.category?.name || 'Phòng tiêu chuẩn')}`}
                                            </div>
                                        </div>
                                        <span className="font-bold text-slate-900 whitespace-nowrap shrink-0">
                                            {formatCurrency(roomSubtotal)}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-2 text-[10.5px] flex-wrap">
                                        {isCancelled ? (
                                            <span className="font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">Đơn đã hủy</span>
                                        ) : isCompleted ? (
                                            <span className="font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">Đã quyết toán</span>
                                        ) : isGroupRoom ? (
                                            <span className="font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">Gộp HĐ đoàn #{booking.group_booking_code || ''}</span>
                                        ) : isRoomPaid ? (
                                            <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">{getPaidMethodLabel()}</span>
                                        ) : (
                                            <span className="font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">Chưa thanh toán</span>
                                        )}
                                        <span className="text-slate-500">
                                            {formatCurrency(pricePerNight)} × {nights} đêm
                                        </span>
                                    </div>
                                </div>
                            )}

                            {extraServices.length === 0 && extraServicesTotal > 0 && (
                                <div className="py-2.5 space-y-1">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="font-bold text-slate-900">Dịch vụ phát sinh & Tiện ích tại phòng</div>
                                        <span className="font-bold text-slate-900 whitespace-nowrap shrink-0">{formatCurrency(extraServicesTotal)}</span>
                                    </div>
                                    <span className="inline-block text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                                        Chưa thanh toán (Thu khi Check-out)
                                    </span>
                                </div>
                            )}

                            {extraServices.map((service, idx) => {
                                const cleanName = (service.service_name || '').replace(/\[Yêu cầu #\d+\]/gi, '').replace(/\(x\d+\)/gi, '').trim();
                                const isDamageCompensation = cleanName.toLowerCase().includes('bồi thường');
                                const serviceIsPaid = Boolean(service.is_paid || (booking.status === 'completed' && booking.invoice?.status === 'paid'));
                                return (
                                    <div key={service.id || idx} className={`py-2.5 space-y-1.5 ${isDamageCompensation ? 'bg-rose-50/30 -mx-1 px-1 rounded' : ''}`}>
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <div className={`font-bold ${isDamageCompensation ? 'text-rose-900' : 'text-slate-900'}`}>{cleanName}</div>
                                                <div className="text-[10.5px] text-slate-500">
                                                    {formatCurrency(service.price)} × {service.quantity}
                                                </div>
                                            </div>
                                            <span className="font-bold text-slate-900 whitespace-nowrap shrink-0">
                                                {formatCurrency(service.total_price || (service.price * service.quantity))}
                                            </span>
                                        </div>
                                        <div>
                                            {isGroupRoom && isGroupContractService(service) ? (
                                                <span className="inline-block text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                                                    Gộp HĐ đoàn (Master-Billing)
                                                </span>
                                            ) : serviceIsPaid || isCompleted ? (
                                                <span className="inline-block text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                                    {isGroupMaster ? 'Đã quyết toán' : (isGroupRoom && isCompanyAllInclusive) ? 'Gộp HĐ đoàn' : getServicePaymentBadgeLabel(service)}
                                                </span>
                                            ) : (
                                                <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded border ${
                                                    isGroupMaster ? 'text-indigo-700 bg-indigo-50 border-indigo-200' : isDamageCompensation ? 'text-rose-700 bg-rose-50 border-rose-200' : 'text-amber-700 bg-amber-50 border-amber-200'
                                                }`}>
                                                    {isGroupMaster ? 'Gộp HĐ đoàn (Master-Billing)' : (isDamageCompensation ? 'Chưa thanh toán (Thu bồi thường)' : 'Chưa thanh toán (Thu khi Check-out)')}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Bảng 5 cột đầy đủ cho Tablet/Desktop (>= sm) và Chế độ In A4 */}
                        <div className="hidden sm:block print:block w-full overflow-x-auto">
                            <table className="w-full text-xs border-collapse">
                                <thead>
                                    <tr className="border-b border-slate-300 text-slate-700">
                                        <th className="py-2.5 pr-2 text-left font-bold uppercase text-[11px] tracking-wider w-[36%]">
                                            {isGroupMaster ? 'DANH MỤC PHÒNG & KHÁCH LƯU TRÚ' : 'NỘI DUNG THANH TOÁN'}
                                        </th>
                                        <th className="py-2.5 px-2 text-center font-bold uppercase text-[11px] tracking-wider w-[22%]">
                                            TRẠNG THÁI
                                        </th>
                                        <th className="py-2.5 px-2 text-right font-bold uppercase text-[11px] tracking-wider whitespace-nowrap w-[15%]">
                                            ĐƠN GIÁ
                                        </th>
                                        <th className="py-2.5 px-2 text-center font-bold uppercase text-[11px] tracking-wider whitespace-nowrap w-[12%]">
                                            SỐ LƯỢNG
                                        </th>
                                        <th className="py-2.5 pl-2 text-right font-bold uppercase text-[11px] tracking-wider whitespace-nowrap w-[15%]">
                                            THÀNH TIỀN
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {isGroupMaster && Array.isArray(booking.sub_bookings) && booking.sub_bookings.length > 0 ? (
                                        booking.sub_bookings.filter((sub) => sub.status !== 'cancelled').map((sub, idx) => {
                                            const subRoomNum = sub.room?.room_number || sub.room_number;
                                            const subCatName = sub.category?.name || sub.room_name || 'Phòng tiêu chuẩn';
                                            const subGuest = sub.guest_name || sub.customer_name || 'Theo danh sách đoàn';
                                            const subNights = Math.max(1, Number(sub.nights || nights));
                                            const subRoomCharge = Number(sub.room_charge != null ? sub.room_charge : (sub.room_amount || 0));
                                            const subTotal = isGroupAllInclusive 
                                                ? (subRoomCharge > 0 ? subRoomCharge : (Number(sub.daily_rate || 0) * subNights))
                                                : Number(sub.total_amount || sub.room_amount || 0);
                                            const subPricePerNight = Number(sub.daily_rate || (subNights > 0 && subTotal > 0 ? Math.round(subTotal / subNights) : subTotal));

                                            return (
                                                <tr key={sub.id || idx} className="border-b border-slate-200">
                                                    <td className="py-3 text-left">
                                                        <div className="font-bold text-slate-900 text-xs">
                                                            {subRoomNum ? `Phòng ${subRoomNum}` : `Phòng ${idx + 1}`} - {subCatName}
                                                        </div>
                                                        <div className="text-[11px] text-slate-500 mt-0.5">
                                                            Mã: #{sub.booking_code} | Khách ở: {subGuest} ({subNights} đêm x {formatCurrency(subPricePerNight)})
                                                        </div>
                                                    </td>
                                                    <td className="py-3 text-center">
                                                        {isCompleted ? (
                                                            <span className="inline-block text-[10.5px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200 print:border-none print:bg-transparent print:shadow-none print:p-0 print:text-black">
                                                                Đã quyết toán
                                                            </span>
                                                        ) : (
                                                            <span className="inline-block text-[10.5px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200 print:border-none print:bg-transparent print:shadow-none print:p-0 print:text-black">
                                                                Bảo lãnh theo HĐ đoàn
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="py-3 text-right text-slate-800 font-medium">
                                                        {formatCurrency(subPricePerNight)}
                                                    </td>
                                                    <td className="py-3 text-center text-slate-800 font-medium">
                                                        {subNights} đêm
                                                    </td>
                                                    <td className="py-3 text-right font-bold text-slate-900">
                                                        {formatCurrency(subTotal)}
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    ) : (
                                        <tr className="border-b border-slate-200">
                                            <td className="py-3 text-left">
                                                <div className="font-bold text-slate-900 text-xs">
                                                    {isGroupMaster ? `Hợp đồng đoàn: ${booking.group_name || booking.room_name || 'Khách đoàn'}` : 'Tiền phòng nghỉ - Room Charge'}
                                                </div>
                                                <div className="text-[11px] text-slate-500 mt-0.5">
                                                    {isGroupMaster 
                                                        ? `Gói lưu trú đoàn ${booking.total_rooms || 1} phòng (${nights} đêm)`
                                                        : `${(booking.room_number || booking.room?.room_number) ? `Phòng ${booking.room_number || booking.room?.room_number}` : (booking.room_name || booking.category?.name || 'Phòng tiêu chuẩn')} (${nights} đêm x ${formatCurrency(pricePerNight)})`
                                                    }
                                                </div>
                                            </td>
                                            <td className="py-3 text-center">
                                                {isCancelled ? (
                                                    <span className="inline-block text-[10.5px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200 print:border-none print:bg-transparent print:shadow-none print:p-0 print:text-black">
                                                        Đơn đã hủy
                                                    </span>
                                                ) : isCompleted ? (
                                                    <span className="inline-block text-[10.5px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200 print:border-none print:bg-transparent print:shadow-none print:p-0 print:text-black">
                                                        Đã quyết toán
                                                    </span>
                                                ) : isGroupRoom ? (
                                                    <span className="inline-block text-[10.5px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200 print:border-none print:bg-transparent print:shadow-none print:p-0 print:text-black" title="Chi phí tính vào Hóa đơn đoàn">
                                                         Gộp HĐ đoàn #{booking.group_booking_code || ''}
                                                    </span>
                                                ) : isRoomPaid ? (
                                                    <span className="inline-block text-[10.5px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 print:border-none print:bg-transparent print:shadow-none print:p-0 print:text-black">
                                                        {getPaidMethodLabel()}
                                                    </span>
                                                ) : (
                                                    <span className="inline-block text-[10.5px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 print:border-none print:bg-transparent print:shadow-none print:p-0 print:text-black">
                                                        Chưa thanh toán
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-3 px-2 text-right text-slate-800 font-medium whitespace-nowrap">
                                                {formatCurrency(pricePerNight)}
                                            </td>
                                            <td className="py-3 px-2 text-center text-slate-800 font-medium whitespace-nowrap">
                                                {nights} đêm
                                            </td>
                                            <td className="py-3 pl-2 text-right font-bold text-slate-900 whitespace-nowrap">
                                                {formatCurrency(roomSubtotal)}
                                            </td>
                                        </tr>
                                    )}

                                    {/* CÁC DÒNG DỊCH VỤ PHÁT SINH / GỌI MÓN TẠI PHÒNG */}
                                    {extraServices.length === 0 && extraServicesTotal > 0 && (
                                        <tr className="border-b border-slate-200">
                                            <td className="py-2.5 text-left">
                                                <div className="font-bold text-slate-900 text-xs">
                                                    Dịch vụ phát sinh & Tiện ích tại phòng
                                                </div>
                                                <div className="text-[10px] text-slate-500">
                                                    Phí dịch vụ ghi nhận theo hóa đơn
                                                </div>
                                            </td>
                                            <td className="py-2.5 text-center">
                                                <span className="inline-block text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 print:border-none print:bg-transparent print:shadow-none print:p-0 print:text-black">
                                                    Chưa thanh toán (Thu khi Check-out)
                                                </span>
                                            </td>
                                            <td className="py-2.5 px-2 text-right text-slate-800 font-medium whitespace-nowrap">
                                                {formatCurrency(extraServicesTotal)}
                                            </td>
                                            <td className="py-2.5 px-2 text-center text-slate-800 font-medium whitespace-nowrap">
                                                1
                                            </td>
                                            <td className="py-2.5 pl-2 text-right font-bold text-slate-900 whitespace-nowrap">
                                                {formatCurrency(extraServicesTotal)}
                                            </td>
                                        </tr>
                                    )}

                                    {extraServices.map((service, idx) => {
                                        const cleanName = (service.service_name || '')
                                            .replace(/\[Yêu cầu #\d+\]/gi, '')
                                            .replace(/\(x\d+\)/gi, '')
                                            .trim();
                                        const isDamageCompensation = cleanName.toLowerCase().includes('bồi thường');
                                        const isTimeSurcharge = cleanName.toLowerCase().includes('phụ thu') || cleanName.toLowerCase().includes('sớm') || cleanName.toLowerCase().includes('muộn');
                                        const serviceIsPaid = Boolean(
                                            service.is_paid || 
                                            (booking.status === 'completed' && booking.invoice?.status === 'paid')
                                        );
                                        return (
                                            <tr key={service.id || idx} className={`border-b border-slate-200 ${isDamageCompensation ? 'bg-rose-50/20 print:bg-transparent' : ''}`}>
                                                <td className="py-2.5 text-left">
                                                    <div className={`font-bold text-xs ${isDamageCompensation ? 'text-rose-900 flex items-center gap-1.5' : 'text-slate-900'}`}>
                                                        {isDamageCompensation && <span className="text-rose-600"></span>}
                                                        <span>{cleanName}</span>
                                                    </div>
                                                    <div className={`text-[10px] ${isDamageCompensation ? 'text-rose-600 font-medium' : isTimeSurcharge ? 'text-amber-700 font-medium print:text-slate-600' : 'text-slate-500'}`}>
                                                        {isGroupMaster 
                                                            ? (isGroupContractService(service) && (
                                                                String(service.note || '').toLowerCase().includes('xe đưa đón sân bay cho đoàn') ||
                                                                cleanName.toLowerCase().includes('đưa đón') ||
                                                                cleanName.toLowerCase().includes('sân bay')
                                                            )
                                                                ? `Dịch vụ đưa đón chung toàn đoàn ${bookingCodeDisplay} • Gộp vào HĐ đoàn`
                                                                : `Phục vụ ${service.room_number ? (String(service.room_number).startsWith('Phòng') ? service.room_number : `Phòng ${service.room_number}`) : ''} (Mã #${service.sub_booking_code || ''}) • Gộp vào HĐ đoàn`)
                                                            : (isDamageCompensation 
                                                                ? 'Bồi thường thiệt hại / hư hỏng thiết bị phòng' 
                                                                : isTimeSurcharge 
                                                                ? 'Phụ thu quy định thời gian nhận / trả phòng khách sạn' 
                                                                : 'Dịch vụ phát sinh / Gọi món tại phòng')
                                                        }
                                                    </div>
                                                </td>
                                                <td className="py-2.5 text-center">
                                                    {isGroupRoom && isGroupContractService(service) ? (
                                                        <span className="inline-block text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200 print:border-none print:bg-transparent print:shadow-none print:p-0 print:text-black">
                                                            Gộp HĐ đoàn (Master-Billing)
                                                        </span>
                                                    ) : serviceIsPaid || isCompleted ? (
                                                        <span className="inline-block text-[10.5px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 print:border-none print:bg-transparent print:shadow-none print:p-0 print:text-black">
                                                            {isGroupMaster 
                                                                ? 'Đã quyết toán' 
                                                                : (isGroupRoom && isCompanyAllInclusive)
                                                                ? `Gộp HĐ đoàn (${resolvePaymentMethodCode() === 'TRANSFER' ? 'VietQR' : resolvePaymentMethodCode() === 'MIXED' ? 'Hỗn hợp' : resolvePaymentMethodCode() === 'CASH' ? 'Tiền mặt' : 'Đã thanh toán'})`
                                                                : getServicePaymentBadgeLabel(service)
                                                            }
                                                        </span>
                                                    ) : (
                                                        <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded border print:border-none print:bg-transparent print:shadow-none print:p-0 print:text-black ${
                                                            isGroupMaster 
                                                                ? 'text-indigo-700 bg-indigo-50 border-indigo-200' 
                                                                : isDamageCompensation 
                                                                ? 'text-rose-700 bg-rose-50 border-rose-200' 
                                                                : 'text-amber-700 bg-amber-50 border-amber-200'
                                                        }`}>
                                                            {isGroupMaster ? 'Gộp HĐ đoàn (Master-Billing)' : (isDamageCompensation ? 'Chưa thanh toán (Thu bồi thường)' : 'Chưa thanh toán (Thu khi Check-out)')}
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="py-2.5 px-2 text-right text-slate-800 font-medium whitespace-nowrap">
                                                    {formatCurrency(service.price)}
                                                </td>
                                                <td className="py-2.5 px-2 text-center text-slate-800 font-medium whitespace-nowrap">
                                                    {service.quantity}
                                                </td>
                                                <td className="py-2.5 pl-2 text-right font-bold text-slate-900 whitespace-nowrap">
                                                    {formatCurrency(service.total_price || (service.price * service.quantity))}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* 4. KHỐI TỔNG KẾT TIỀN & YÊU CẦU ĐẶC BIỆT */}
                    <div className="mt-4 pt-2 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
                        {/* Cột trái: Yêu cầu đặc biệt của khách */}
                        <div className="pt-2 text-slate-600">
                            <span className="font-bold text-slate-900 italic">Yêu cầu đặc biệt: </span>
                            <span className="italic">"{getSpecialRequest()}"</span>
                        </div>

                        {/* Cột phải: Các dòng cộng tiền, khấu trừ giảm giá, tạm tính, tổng cộng */}
                        <div className="space-y-2 text-left sm:text-right">
                            <div className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-slate-700">
                                <span className="text-slate-500">Cộng tiền phòng:</span>
                                <span className="font-medium text-slate-900 shrink-0 sm:w-28 text-right">
                                    {formatCurrency(roomSubtotal)}
                                </span>
                            </div>

                            {/* Khấu trừ mã khuyến mãi (nếu có) */}
                            {promoDiscount > 0 && (
                                <div className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-slate-700">
                                    <span className="text-slate-500">
                                        Khấu trừ khuyến mãi ({booking.promotion_code || 'ƯU ĐÃI'}):
                                    </span>
                                    <span className="font-medium text-slate-900 shrink-0 sm:w-28 text-right">
                                        -{formatCurrency(promoDiscount)}
                                    </span>
                                </div>
                            )}

                            {/* Ưu đãi Hạng thành viên (nếu có) */}
                            {membershipDiscount > 0 && (
                                <div className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-slate-700">
                                    <span className="text-slate-500">
                                        Ưu đãi hạng thành viên ({tierName}):
                                    </span>
                                    <span className="font-medium text-slate-900 shrink-0 sm:w-28 text-right">
                                        -{formatCurrency(membershipDiscount)}
                                    </span>
                                </div>
                            )}

                            {/* Trường hợp có chiết khấu nhưng không phân tách được */}
                            {promoDiscount === 0 && membershipDiscount === 0 && totalDiscount > 0 && (
                                <div className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-slate-700">
                                    <span className="text-slate-500">
                                        Khấu trừ giảm giá ({booking.promotion_code || 'ƯU ĐÃI'}):
                                    </span>
                                    <span className="font-medium text-slate-900 shrink-0 sm:w-28 text-right">
                                        -{formatCurrency(totalDiscount)}
                                    </span>
                                </div>
                            )}

                            <div className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-slate-700">
                                <span className="text-slate-500">Tiền phòng sau ưu đãi:</span>
                                <span className="font-medium text-slate-900 shrink-0 sm:w-28 text-right">
                                    {formatCurrency(roomAmount)}
                                </span>
                            </div>

                            {extraServicesTotal > 0 && (
                                <div className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-slate-700 font-semibold">
                                    <span>
                                        {isGroupMaster 
                                            ? (isGroupAllInclusive
                                                ? `Dịch vụ & tiện ích của đoàn (Công ty chi trả toàn bộ${extraServices.length > 0 ? ` - ${extraServices.length} món` : ''}):`
                                                : `Dịch vụ / Xe đặt kèm theo HĐ đoàn${extraServices.length > 0 ? ` (${extraServices.length} món)` : ''}:`)
                                            : `Dịch vụ phát sinh${extraServices.length > 0 ? ` (${extraServices.length} món)` : ''}:`
                                        }
                                    </span>
                                    <span className="shrink-0 sm:w-28 text-right text-slate-900">
                                        +{formatCurrency(extraServicesTotal)}
                                    </span>
                                </div>
                            )}

                            {isGroupMaster && !isGroupAllInclusive && groupIncidentalServicesTotal > 0 && (
                                <div className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-slate-500 italic text-[11px]">
                                    <span>* Dịch vụ phát sinh riêng tại phòng ({groupIncidentalExtraServices.length} món): Khách tự thanh toán tại quầy lẻ khi trả phòng</span>
                                    <span className="shrink-0 sm:w-28 text-right font-medium">({formatCurrency(groupIncidentalServicesTotal)})</span>
                                </div>
                            )}

                            <div className="pt-2 border-t border-slate-300 flex justify-between sm:justify-end items-baseline gap-3 sm:gap-6">
                                <span className="font-bold text-xs text-slate-800 uppercase">
                                    {isGroupMaster && extraServicesTotal > 0 ? 'Tổng hợp đồng (Phòng & Dịch vụ):' : 'Tổng giá trị phòng & dịch vụ:'}
                                </span>
                                <span className="font-bold text-sm text-slate-900 shrink-0 sm:w-36 text-right">
                                    {formatCurrency(grandTotal)}
                                </span>
                            </div>

                            {(booking.customer_type === 'CORPORATE' || booking.company_name || booking.invoice?.company_name || isGroupMaster) && grandTotal > 0 && (
                                <div className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-[10px] text-slate-500 italic">
                                    <span>* Đã bao gồm {Number(hotelInfo.service_charge_percent ?? 5)}% Phí phục vụ & {Number(hotelInfo.vat_percent ?? 8)}% Thuế GTGT (VAT):</span>
                                    <span className="shrink-0 sm:w-36 text-right font-medium whitespace-nowrap">
                                        ({formatCurrency(Math.round(grandTotal - (grandTotal / ((1 + Number(hotelInfo.service_charge_percent ?? 5) / 100) * (1 + Number(hotelInfo.vat_percent ?? 8) / 100)))))})
                                    </span>
                                </div>
                            )}

                            {isGroupMaster ? (
                                <>
                                    <div className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-slate-700">
                                        <span className="text-slate-500">Tổng giá trị hợp đồng ({booking.total_rooms || booking.sub_bookings?.length || 1} phòng):</span>
                                        <span className="font-bold text-slate-900 shrink-0 sm:w-36 text-right whitespace-nowrap">
                                            {formatCurrency(grandTotal)}
                                        </span>
                                    </div>
                                    {Number(booking.deposit_amount) > 0 && (
                                        <div className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-emerald-700 font-semibold text-[11px]">
                                            <span>Tiền cọc đã thanh toán ({booking.is_deposit_paid || isCompleted ? 'Đã nhận' : 'Chờ xác nhận'}):</span>
                                            <span className="shrink-0 sm:w-36 text-right font-bold whitespace-nowrap">
                                                -{formatCurrency(booking.deposit_amount)}
                                            </span>
                                        </div>
                                    )}
                                    {isCompleted && (
                                        <div className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-purple-700 font-semibold text-[11px]">
                                            <span>Quyết toán thanh toán đợt cuối khi check-out:</span>
                                            <span className="shrink-0 sm:w-36 text-right font-bold whitespace-nowrap">
                                                -{formatCurrency(Math.max(0, grandTotal - Number(booking.deposit_amount || 0)))}
                                            </span>
                                        </div>
                                    )}
                                    <div className="pt-2 border-t-2 border-slate-900 flex flex-wrap justify-between sm:justify-end items-baseline gap-2 sm:gap-6">
                                        <div>
                                            <span className="font-black text-xs sm:text-sm text-slate-900 uppercase block">
                                                {isCompleted ? 'Trạng thái thanh toán:' : 'Còn lại cần quyết toán:'}
                                            </span>
                                            <span className="text-[10px] text-slate-500 italic block font-normal">
                                                {isCompleted ? '(Hợp đồng đã quyết toán toàn bộ 100%)' : '(Thu khi đoàn trả phòng / thanh lý HĐ)'}
                                            </span>
                                        </div>
                                        <span className="font-black text-base sm:text-lg text-slate-900 shrink-0 sm:w-36 text-right whitespace-nowrap">
                                            {isCompleted ? '0đ (Đã thanh toán 100%)' : formatCurrency(balanceDue)}
                                        </span>
                                    </div>
                                </>
                            ) : isGroupRoom ? (
                                <>
                                    <div className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-indigo-700 font-semibold text-[11px] bg-indigo-50/60 p-1.5 rounded border border-indigo-100">
                                        <span>
                                            {isCompanyAllInclusive 
                                                ? `Chuyển thanh toán TOÀN BỘ (Phòng & Dịch vụ) vào Hóa đơn đoàn #${booking.group_booking_code || ''}${resolvePaymentMethodCode() === 'TRANSFER' ? ' (Thanh toán qua VietQR)' : resolvePaymentMethodCode() === 'MIXED' ? ' (Thanh toán Hỗn hợp)' : ''}:` 
                                                : (subRoomContractServicesTotal > 0
                                                    ? `Chuyển thanh toán Tiền phòng & Dịch vụ đặt kèm vào Hóa đơn đoàn #${booking.group_booking_code || ''}:`
                                                    : `Chuyển thanh toán Tiền phòng vào Hóa đơn đoàn #${booking.group_booking_code || ''}:`)
                                            }
                                        </span>
                                        <span className="shrink-0 sm:w-36 text-right font-bold text-indigo-800 whitespace-nowrap">
                                            -{formatCurrency(isCompanyAllInclusive ? (roomAmount + extraServicesTotal) : (roomAmount + subRoomContractServicesTotal))}
                                        </span>
                                    </div>
                                    {/* Chỉ hiển thị các khoản khách lẻ tự thanh toán riêng tại phòng nếu phòng tự chi trả dịch vụ */}
                                    {!isCompanyAllInclusive && (
                                        completedPayments.length > 1 ? (
                                            completedPayments.map((p, idx) => (
                                                <div key={p.id || idx} className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-emerald-700 font-semibold text-[11px]">
                                                    <span>{getPaymentTrancheLabel(p, idx)}</span>
                                                    <span className="shrink-0 sm:w-36 text-right font-bold whitespace-nowrap">
                                                        -{formatCurrency(p.amount)}
                                                    </span>
                                                </div>
                                            ))
                                        ) : paidAmount > 0 ? (
                                            <div className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-emerald-700 font-semibold text-[11px]">
                                                <span>{getPaidAdvanceLabel()}</span>
                                                <span className="shrink-0 sm:w-36 text-right font-bold whitespace-nowrap">
                                                    -{formatCurrency(paidAmount)}
                                                </span>
                                            </div>
                                        ) : null
                                    )}
                                    <div className="pt-2 border-t-2 border-slate-900 flex flex-wrap justify-between sm:justify-end items-baseline gap-2 sm:gap-6">
                                        <div>
                                            <span className="font-black text-xs sm:text-sm text-slate-900 uppercase block">
                                                Thực thu khách tại quầy:
                                            </span>
                                            <span className="text-[10px] text-slate-500 italic block font-normal">
                                                {isCompanyAllInclusive ? '(Công ty chi trả toàn bộ phòng & dịch vụ)' : '(Tiền phòng quyết toán tập trung qua HĐ đoàn)'}
                                            </span>
                                        </div>
                                        <span className="font-black text-base sm:text-lg text-slate-900 shrink-0 sm:w-36 text-right whitespace-nowrap">
                                            {formatCurrency(isCompleted ? 0 : balanceDue)}
                                        </span>
                                    </div>
                                </>
                            ) : (
                                <>
                                    {completedPayments.length > 1 ? (
                                        <>
                                            {completedPayments.map((p, idx) => (
                                                <div key={p.id || idx} className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-emerald-700 font-semibold text-[11px]">
                                                    <span>{getPaymentTrancheLabel(p, idx)}</span>
                                                    <span className="shrink-0 sm:w-36 text-right font-bold whitespace-nowrap">
                                                        -{formatCurrency(p.amount)}
                                                    </span>
                                                </div>
                                            ))}
                                            {uncoveredCashServicePaid > 0 && (
                                                <div className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-emerald-700 font-semibold text-[11px]">
                                                    <span>Đã thu tiền mặt tại phòng (Dịch vụ):</span>
                                                    <span className="shrink-0 sm:w-36 text-right font-bold whitespace-nowrap">
                                                        -{formatCurrency(uncoveredCashServicePaid)}
                                                    </span>
                                                </div>
                                            )}
                                        </>
                                    ) : uncoveredCashServicePaid > 0 && (paidAmount - uncoveredCashServicePaid) > 0 ? (
                                        <>
                                            <div className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-emerald-700 font-semibold text-[11px]">
                                                <span>{getPaidAdvanceLabel()}</span>
                                                <span className="shrink-0 sm:w-36 text-right font-bold whitespace-nowrap">
                                                    -{formatCurrency(paidAmount - uncoveredCashServicePaid)}
                                                </span>
                                            </div>
                                            <div className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-emerald-700 font-semibold text-[11px]">
                                                <span>Đã thu tiền mặt tại phòng (Dịch vụ):</span>
                                                <span className="shrink-0 sm:w-36 text-right font-bold whitespace-nowrap">
                                                    -{formatCurrency(uncoveredCashServicePaid)}
                                                </span>
                                            </div>
                                        </>
                                    ) : paidAmount > 0 ? (
                                        <div className="flex justify-between sm:justify-end gap-3 sm:gap-6 text-emerald-700 font-semibold text-[11px]">
                                            <span>{getPaidAdvanceLabel()}</span>
                                            <span className="shrink-0 sm:w-36 text-right font-bold whitespace-nowrap">
                                                -{formatCurrency(paidAmount)}
                                            </span>
                                        </div>
                                    ) : null}

                                    <div className="pt-2 border-t-2 border-slate-900 flex flex-wrap justify-between sm:justify-end items-baseline gap-2 sm:gap-6">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-black text-xs sm:text-sm text-slate-900 uppercase">
                                                {isCompleted || balanceDue === 0 ? 'Còn lại cần thu:' : (paidAmount > 0 ? 'Thực thu khi trả phòng:' : 'Tổng thanh toán:')}
                                            </span>
                                            {(isCompleted || balanceDue === 0) && (
                                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                                                    ĐÃ THANH TOÁN ĐỦ (100%)
                                                </span>
                                            )}
                                        </div>
                                        <span className={`font-black text-base sm:text-lg shrink-0 sm:w-36 text-right ${balanceDue === 0 ? 'text-emerald-700' : 'text-slate-900'}`}>
                                            {formatCurrency(balanceDue)}
                                        </span>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>

                    {/* 5. KHỐI CHỮ KÝ: KHÁCH HÀNG KÝ NHẬN & ĐẠI DIỆN KHÁCH SẠN */}
                    <div className="mt-8 sm:mt-14 pt-4 grid grid-cols-2 gap-4 sm:gap-8 text-center text-xs">
                        <div>
                            <p className="font-bold text-slate-900">
                                {isGroupMaster 
                                    ? 'Đại diện Doanh nghiệp / Trưởng đoàn' 
                                    : (booking.customer_type === 'CORPORATE' ? 'Đại diện Doanh nghiệp / Khách ký nhận' : 'Khách hàng ký nhận')}
                            </p>
                            <p className="text-[11px] text-slate-500 italic mt-0.5">
                                {isGroupMaster || booking.customer_type === 'CORPORATE' ? '(Ký, ghi rõ họ tên & đóng dấu)' : '(Ký, ghi rõ họ tên)'}
                            </p>
                            <div className="h-12 sm:h-24 print:h-24"></div>
                            <p className="font-semibold text-slate-800 text-xs">
                                {booking.guest_name || booking.leader_name || ''}
                            </p>
                        </div>

                        <div>
                            <p className="font-bold text-slate-900">
                                Đại diện khách sạn
                            </p>
                            <p className="text-[11px] text-slate-500 italic mt-0.5">
                                (Ký, ghi rõ họ tên)
                            </p>
                            <div className="h-12 sm:h-24 print:h-24"></div>
                            <p className="font-semibold text-slate-800 text-xs">
                                Lễ tân Khách Sạn TA Đà Nẵng
                            </p>
                        </div>
                    </div>
                </div>
            </div>

                {/* FOOTER NÚT THAO TÁC Ở ĐÁY MODAL (Ẩn khi in) */}
                <div
                    className="no-print sticky bottom-0 z-20 bg-slate-50/95 backdrop-blur-xs px-4 sm:px-6 py-3 border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 text-xs text-slate-500"
                    style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0.75rem))' }}
                >
                    <div className="hidden sm:flex items-center gap-1.5 min-w-0 flex-1 pr-2">
                        <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
                        <span className="leading-snug">Lưu ý: Trình duyệt hỗ trợ chọn <strong>"Save as PDF"</strong> (Lưu tệp PDF) hoặc in ra máy in A4 chuẩn.</span>
                    </div>
                    <div className="flex items-center gap-2 sm:gap-3 w-full sm:w-auto justify-end shrink-0">
                        <button
                            type="button"
                            onClick={onClose}
                            className="flex-1 sm:flex-none min-h-[42px] sm:min-h-0 px-4 py-2.5 sm:py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-semibold rounded-lg transition cursor-pointer text-center"
                        >
                            Đóng cửa sổ
                        </button>
                        <button
                            type="button"
                            onClick={handlePrint}
                            className="flex-1 sm:flex-none min-h-[42px] sm:min-h-0 px-5 py-2.5 sm:py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-lg transition flex items-center justify-center gap-2 cursor-pointer shadow-sm active:scale-95"
                        >
                            <Printer className="w-4 h-4" />
                            <span>In hóa đơn ngay</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
