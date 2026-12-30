import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
    ReceiptText,
    CheckCircle2,
    AlertTriangle,
    X,
    Printer,
    Clock,
    Building2,
    User,
    Phone,
    BedDouble,
    DoorOpen,
    Moon,
    BellRing,
    Zap,
    RotateCw,
    Wine,
    Wrench,
    MessageSquare,
    Info,
    Trash2,
    Tag,
    Sparkles,
    ClipboardCheck,
    UtensilsCrossed,
    Package,
    Gift,
    Car,
    Check,
    Copy,
    CreditCard,
    QrCode,
    Banknote,
    FileText,
    Lock,
    Camera,
    ZoomIn
} from 'lucide-react';
import { bookingService } from '../../../../services/bookingService';
import { paymentService } from '../../../../services/paymentService';
import hotelService from '../../../../services/hotelService';
import roomService from '../../../../services/roomService';
import api from '../../../../services/api';
import { resolveMediaUrl } from '../../../../utils/mediaUrl';
import { POPULAR_BANKS } from '../../../../utils/constants';

const resolveImageUrl = (url) => resolveMediaUrl(url, null);

// Ánh xạ mã BIN NAPAS sang tên ngân hàng thân thiện (không hiển thị mã BIN thô)
const BANK_BIN_LABELS = {
    '970422': 'MB Bank (Ngân hàng Quân đội)',
    '970436': 'Vietcombank',
    '970415': 'VietinBank',
    '970418': 'BIDV',
    '970407': 'Techcombank',
    '970423': 'TPBank',
    '970416': 'ACB',
    '970432': 'VPBank',
    '970403': 'Sacombank',
    '970405': 'Agribank',
    '970443': 'SHB',
    '970437': 'HDBank',
    '970426': 'MSB',
    '970448': 'OCB',
    '970441': 'VIB'
};

const getBankNameFromBin = (bin) => {
    if (!bin) return '—';
    const key = String(bin).trim();
    if (BANK_BIN_LABELS[key]) return BANK_BIN_LABELS[key];
    const matched = POPULAR_BANKS.find((b) => String(b.bin) === key);
    if (matched) return matched.shortName || matched.fullName || key;
    return key;
};


// Helper render icon cho confirm modal thông báo
const renderConfirmIcon = (icon, type) => {
    if (React.isValidElement(icon)) return icon;
    if (icon === 'zap') return <Zap className="w-7 h-7 text-amber-500" />;
    if (icon === 'trash') return <Trash2 className="w-7 h-7 text-rose-500" />;
    if (icon === 'check') return <CheckCircle2 className="w-7 h-7 text-emerald-500" />;
    if (icon === 'warning') return <AlertTriangle className="w-7 h-7 text-amber-500" />;
    if (type === 'rose') return <AlertTriangle className="w-7 h-7 text-rose-500" />;
    if (type === 'emerald') return <CheckCircle2 className="w-7 h-7 text-emerald-500" />;
    return <AlertTriangle className="w-7 h-7 text-amber-500" />;
};

// Helper format tiền tệ thống nhất đơn vị "đ" có khoảng trắng
const formatCurrency = (amount) => {
    const num = Number(amount) || 0;
    return `${num.toLocaleString('vi-VN')} đ`;
};

// Helper format ngày giờ
const formatDateTime = (isoStr) => {
    if (!isoStr) return '—';
    try {
        const d = new Date(isoStr);
        if (isNaN(d.getTime())) return isoStr;
        const time = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
        const date = d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
        return `${time} • ${date}`;
    } catch {
        return isoStr;
    }
};

// Helper format ngày ngắn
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

export default function CheckOutModal({ booking, onClose, onSuccess, onOpenInvoice, showToast }) {
    const [summary, setSummary] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);
    const [modalToast, setModalToast] = useState(null);

    const showModalToast = (type, message) => {
        if (typeof showToast === 'function') {
            try { showToast(type, message); } catch {}
        }
        setModalToast({ type, message });
        setTimeout(() => setModalToast(null), 3800);
    };

    // Form thanh toán & Ghi chú
    const [checkoutNote, setCheckoutNote] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [completedInvoice, setCompletedInvoice] = useState(null);

    // Hóa đơn Giá trị gia tăng (VAT) Doanh nghiệp
    const [isCompanyInvoice, setIsCompanyInvoice] = useState(false);
    const [companyName, setCompanyName] = useState('');
    const [companyTaxCode, setCompanyTaxCode] = useState('');
    const [companyAddress, setCompanyAddress] = useState('');
    const [invoiceRecipientEmail, setInvoiceRecipientEmail] = useState('');

    // Trạng thái xử lý thanh toán phần nợ remaining_balance
    const [isProcessingDebtPayment, setIsProcessingDebtPayment] = useState(false);
    const [isDebtPaid, setIsDebtPaid] = useState(false); // Đã giải quyết xong phần nợ chưa
    const [paymentMethod, setPaymentMethod] = useState('bank_transfer'); // 'bank_transfer' | 'cash' | 'credit_card'

    // Xử lý các dịch vụ chưa hoàn tất phục vụ (pending, in_progress, delivering)
    const [serviceActionLoading, setServiceActionLoading] = useState(null); // id of request or 'bulk'
    const [serviceActionMsg, setServiceActionMsg] = useState(null); // { type, text }

    // =========================================================================
    // QUY TRÌNH KIỂM PHÒNG CHECK-OUT (MINIBAR & HƯ HẠI TÀI SẢN)
    // =========================================================================
    const [inspectionStatus, setInspectionStatus] = useState('none'); // 'none' | 'requested' | 'completed'
    const [inspectionData, setInspectionData] = useState(null);
    const [isRequestingInspection, setIsRequestingInspection] = useState(false);
    const [inspectionFeedback, setInspectionFeedback] = useState(null);
    const [inspectionNote, setInspectionNote] = useState('');

    // Modal thông báo xác nhận màu trắng giữa màn hình (thay thế window.confirm mặc định)
    const [confirmDialog, setConfirmDialog] = useState({
        isOpen: false,
        title: '',
        message: '',
        bullets: [],
        detail: '',
        confirmText: 'Xác nhận',
        cancelText: 'Huỷ',
        confirmType: 'amber', // 'amber' | 'emerald' | 'rose' | 'indigo'
        icon: 'zap',
        onConfirm: null
    });

    const showConfirm = ({
        title,
        message = '',
        bullets = [],
        detail = '',
        confirmText = 'Xác nhận',
        cancelText = 'Huỷ',
        confirmType = 'amber',
        icon = 'zap',
        onConfirm
    }) => {
        setConfirmDialog({
            isOpen: true,
            title,
            message,
            bullets,
            detail,
            confirmText,
            cancelText,
            confirmType,
            icon,
            onConfirm
        });
    };

    const closeConfirm = () => {
        setConfirmDialog(prev => ({ ...prev, isOpen: false, onConfirm: null }));
    };

    // Cấu hình ngân hàng VietQR động
    const [bankConfig, setBankConfig] = useState({
        bank_bin: '970422',
        account_no: '0344997778',
        account_name: 'KHACH SAN TA DA NANG'
    });
    const [copiedAccountNo, setCopiedAccountNo] = useState(false);
    const [showQrLightbox, setShowQrLightbox] = useState(false);

    const handleCopyAccountNo = async () => {
        if (!bankConfig.account_no) return;
        try {
            await navigator.clipboard.writeText(bankConfig.account_no);
            setCopiedAccountNo(true);
            setTimeout(() => setCopiedAccountNo(false), 2000);
        } catch {
            // Ignore clipboard errors in restricted contexts
        }
    };

    // Cấu hình khách sạn & phụ thu động từ Cài đặt hệ thống
    const [hotelSettings, setHotelSettings] = useState({
        check_out_time: '12:00',
        late_checkout_12pm_3pm: 30,
        late_checkout_3pm_6pm: 50,
        late_checkout_after_6pm: 100
    });
    const [applyLateSurcharge, setApplyLateSurcharge] = useState(true);
    const [damagePhotoPreview, setDamagePhotoPreview] = useState(null);

    // Hàm refresh lại bảng kê sau khi thao tác dịch vụ hoặc buồng phòng hoàn thành kiểm tra
    const refreshSummary = useCallback(async () => {
        if (!booking?.id) return;
        try {
            const res = await bookingService.getBookingSummary(booking.id);
            if (res?.success && res?.data) {
                setSummary(res.data);
            } else if (res?.data) {
                setSummary(res.data);
            }
        } catch (err) {
            console.error('Lỗi khi cập nhật lại bảng kê Folio:', err);
        }
    }, [booking?.id]);

    // Lấy thông tin trạng thái kiểm tra phòng gần nhất
    const fetchInspectionStatus = useCallback(async () => {
        const rId = booking?.room || booking?.room_id || summary?.room_id;
        if (!rId && !booking?.id) return;
        try {
            const res = await roomService.getLatestInspection({
                room_id: rId,
                booking_id: booking?.id
            });
            if (res.success && res.check) {
                setInspectionData(res.check);
                setInspectionStatus(res.check.status || 'none');
            } else {
                setInspectionData(null);
                setInspectionStatus('none');
            }
        } catch (err) {
            console.error('Lỗi khi tải thông tin kiểm phòng:', err);
        }
    }, [booking?.id, booking?.room, booking?.room_id, summary?.room_id]);

    // Gửi yêu cầu Buồng phòng kiểm tra phòng Check-out
    const handleRequestInspection = async () => {
        const rId = booking?.room || booking?.room_id || summary?.room_id;
        if (!rId) {
            showModalToast('warning', 'Không tìm thấy thông tin số phòng để gửi yêu cầu kiểm tra.');
            return;
        }

        try {
            setIsRequestingInspection(true);
            setInspectionFeedback(null);
            const res = await roomService.requestRoomInspection({
                room_id: rId,
                booking_id: booking?.id,
                note: inspectionNote.trim() || 'Lễ tân yêu cầu kiểm phòng Check-out (Minibar & Hư hại)'
            });

            if (res.success) {
                setInspectionStatus('requested');
                setInspectionData(res.data);
                setInspectionFeedback({
                    type: 'success',
                    message: 'Đã gửi thông báo yêu cầu kiểm phòng đến bộ phận Buồng phòng!'
                });

                // Phát tín hiệu đồng bộ realtime sang RoomManagement & các tab khác
                try {
                    localStorage.setItem('pms_last_minibar_event', Date.now().toString());
                    window.dispatchEvent(new Event('pms_minibar_updated'));
                    window.dispatchEvent(new Event('pms_room_updated'));
                } catch { }

                setTimeout(() => setInspectionFeedback(null), 4000);
            } else {
                showModalToast('error', res.message || 'Không thể gửi yêu cầu kiểm phòng.');
            }
        } catch (err) {
            console.error('Lỗi khi gửi yêu cầu kiểm phòng:', err);
            showModalToast('error', 'Đã xảy ra lỗi kết nối khi gửi yêu cầu kiểm phòng.');
        } finally {
            setIsRequestingInspection(false);
        }
    };

    // Lễ tân xác nhận kiểm tra nhanh tại quầy (trường hợp khách vội, xác nhận không dùng và không hư hại)
    const handleQuickSelfInspection = () => {
        const rId = booking?.room || booking?.room_id || summary?.room_id;
        if (!rId) {
            showModalToast('warning', 'Không tìm thấy thông tin phòng.');
            return;
        }

        showConfirm({
            title: 'Xác nhận kiểm tra nhanh tại quầy',
            icon: 'zap',
            confirmType: 'amber',
            confirmText: 'Xác nhận hoàn tất',
            cancelText: 'Huỷ',
            bullets: [
                'Khách không sử dụng đồ ăn/uống trong Minibar.',
                'Trang thiết bị phòng nguyên vẹn, không có hư hại.'
            ],
            detail: 'Bạn có muốn ghi nhận hoàn tất kiểm phòng ngay?',
            onConfirm: async () => {
                closeConfirm();
                try {
                    setIsRequestingInspection(true);
                    const res = await roomService.createMinibarCheck({
                        room_id: rId,
                        booking_id: booking?.id,
                        items_consumed: [],
                        has_damage: false,
                        damage_amount: 0,
                        note: 'Lễ tân xác nhận kiểm nhanh tại quầy (Phòng nguyên vẹn & Không tiêu thụ Minibar)'
                    });

                    if (res.success) {
                        setInspectionStatus('completed');
                        setInspectionData(res.data);
                        setInspectionFeedback({
                            type: 'success',
                            message: 'Đã xác nhận phòng nguyên vẹn và hoàn tất kiểm phòng!'
                        });
                        await refreshSummary();

                        try {
                            localStorage.setItem('pms_last_minibar_event', Date.now().toString());
                            window.dispatchEvent(new Event('pms_minibar_updated'));
                            window.dispatchEvent(new Event('pms_room_updated'));
                        } catch { }

                        setTimeout(() => setInspectionFeedback(null), 4000);
                    } else {
                        showModalToast('error', res.message || 'Không thể ghi nhận kiểm phòng.');
                    }
                } catch (err) {
                    console.error('Lỗi kiểm nhanh tại quầy:', err);
                    showModalToast('error', 'Đã xảy ra lỗi khi kết nối máy chủ.');
                } finally {
                    setIsRequestingInspection(false);
                }
            }
        });
    };

    // 1. TẢI BẢNG KÊ CHI TIẾT TỪ BACKEND
    useEffect(() => {
        if (!booking?.id) return;

        let isMounted = true;
        const fetchSummaryAndConfig = async () => {
            try {
                setIsLoading(true);
                setError(null);

                const [summaryRes, configRes, hotelRes] = await Promise.allSettled([
                    bookingService.getBookingSummary(booking.id),
                    api.get('/payments/config/'),
                    api.get('/hotel-settings/')
                ]);

                if (isMounted) {
                    if (summaryRes.status === 'fulfilled' && summaryRes.value?.success && summaryRes.value?.data) {
                        setSummary(summaryRes.value.data);
                    } else if (summaryRes.status === 'fulfilled' && summaryRes.value?.data) {
                        setSummary(summaryRes.value.data);
                    } else {
                        setError('Không thể tải bảng kê chi tiết thanh toán từ hệ thống.');
                    }

                    if (configRes.status === 'fulfilled') {
                        const cData = configRes.value.data?.data || configRes.value.data;
                        if (cData?.bank_bin) {
                            setBankConfig({
                                bank_bin: cData.bank_bin,
                                account_no: cData.account_no,
                                account_name: (cData.account_name || '').toUpperCase()
                            });
                        }
                    }

                    if (hotelRes.status === 'fulfilled') {
                        const hData = hotelRes.value.data?.data || hotelRes.value.data;
                        if (hData) {
                            setHotelSettings(prev => ({
                                ...prev,
                                check_out_time: hData.check_out_time || prev.check_out_time,
                                late_checkout_12pm_3pm: hData.late_checkout_12pm_3pm !== undefined && hData.late_checkout_12pm_3pm !== null ? Number(hData.late_checkout_12pm_3pm) : 30,
                                late_checkout_3pm_6pm: hData.late_checkout_3pm_6pm !== undefined && hData.late_checkout_3pm_6pm !== null ? Number(hData.late_checkout_3pm_6pm) : 50,
                                late_checkout_after_6pm: hData.late_checkout_after_6pm !== undefined && hData.late_checkout_after_6pm !== null ? Number(hData.late_checkout_after_6pm) : 100
                            }));
                        }
                    }
                }
            } catch (err) {
                if (isMounted) {
                    setError('Lỗi kết nối máy chủ khi lấy bảng kê thanh toán.');
                }
            } finally {
                if (isMounted) {
                    setIsLoading(false);
                }
            }
        };

        fetchSummaryAndConfig();
        fetchInspectionStatus();

        return () => {
            isMounted = false;
        };
    }, [booking?.id, fetchInspectionStatus]);

    // Lắng nghe sự kiện buồng phòng kiểm tra xong (Realtime / Cross-tab synchronization)
    useEffect(() => {
        const handleSyncInspection = () => {
            fetchInspectionStatus();
            refreshSummary();
        };
        window.addEventListener('pms_minibar_updated', handleSyncInspection);
        window.addEventListener('pms_room_updated', handleSyncInspection);
        window.addEventListener('storage', handleSyncInspection);
        return () => {
            window.removeEventListener('pms_minibar_updated', handleSyncInspection);
            window.removeEventListener('pms_room_updated', handleSyncInspection);
            window.removeEventListener('storage', handleSyncInspection);
        };
    }, [fetchInspectionStatus, refreshSummary]);

    // Danh sách các dịch vụ chưa hoàn thành (chờ xử lý hoặc đang thực hiện)
    const uncompletedServices = useMemo(() => {
        return (summary?.extra_services || []).filter(
            (s) => s.source === 'service_request' && ['pending', 'in_progress', 'delivering'].includes(s.status)
        );
    }, [summary]);

    // Chuẩn hóa và tối ưu danh sách dịch vụ phát sinh hiển thị trên Bảng kê Folio
    // Gom gọn các lượt dọn phòng Make-up Room miễn phí (0đ) đã hoàn tất để tránh làm rối bảng kê tính tiền
    const displayExtraServices = useMemo(() => {
        const rawList = summary?.extra_services || [];
        if (!rawList.length) return [];

        const result = [];
        const cleaningCompletedGroup = [];

        rawList.forEach((svc) => {
            const isCleaning = (svc.service_name || '').toLowerCase().includes('make-up') || (svc.service_name || '').toLowerCase().includes('dọn dẹp');
            const isZeroPrice = Number(svc.price || 0) === 0 && Number(svc.total_price || 0) === 0;

            // Nếu là dọn phòng lưu trú miễn phí đã hoàn tất: gom lại
            if (isCleaning && isZeroPrice && svc.status === 'completed') {
                cleaningCompletedGroup.push(svc);
            } else {
                result.push(svc);
            }
        });

        if (cleaningCompletedGroup.length > 0) {
            if (cleaningCompletedGroup.length === 1) {
                result.push(cleaningCompletedGroup[0]);
            } else {
                const first = cleaningCompletedGroup[0];
                result.push({
                    ...first,
                    id: 'grouped_cleaning',
                    service_name: `Dọn dẹp phòng lưu trú (Make-up Room) — ${cleaningCompletedGroup.length} lượt`,
                    quantity: cleaningCompletedGroup.length,
                    price: 0,
                    total_price: 0,
                    is_grouped: true,
                    grouped_items: cleaningCompletedGroup,
                    created_at: cleaningCompletedGroup[cleaningCompletedGroup.length - 1].created_at
                });
            }
        }

        return result;
    }, [summary?.extra_services]);

    const executeServiceStatusUpdate = async (requestId, serviceItem, newStatus) => {
        try {
            setServiceActionLoading(requestId);
            setServiceActionMsg(null);

            const res = await hotelService.updateServiceRequestStatus(
                requestId,
                newStatus,
                newStatus === 'cancelled'
                    ? 'Hủy tại bước Check-out do khách không sử dụng'
                    : 'Xác nhận hoàn thành tại bước Check-out'
            );

            if (res.success) {
                setServiceActionMsg({
                    type: newStatus === 'cancelled' ? 'info' : 'success',
                    text: newStatus === 'cancelled'
                        ? `Đã hủy dịch vụ "${serviceItem.service_name}" và trừ ${formatCurrency(serviceItem.total_price)} khỏi hóa đơn!`
                        : `Đã xác nhận dịch vụ "${serviceItem.service_name}" hoàn tất phục vụ!`
                });

                // Cập nhật lại summary và số tiền
                await refreshSummary();

                // Tự tắt thông báo sau 4 giây
                setTimeout(() => {
                    setServiceActionMsg(null);
                }, 4000);
            } else {
                showModalToast('error', res.message || 'Không thể cập nhật trạng thái dịch vụ. Vui lòng thử lại.');
            }
        } catch (err) {
            console.error('Lỗi khi cập nhật dịch vụ:', err);
            showModalToast('error', 'Đã xảy ra lỗi khi kết nối máy chủ để cập nhật dịch vụ.');
        } finally {
            setServiceActionLoading(null);
        }
    };

    // Xử lý xác nhận đã hoàn thành hoặc hủy dịch vụ trực tiếp trong modal check-out
    const handleQuickUpdateServiceStatus = (serviceItem, newStatus) => {
        const requestId = serviceItem.request_id || (typeof serviceItem.id === 'string' && serviceItem.id.startsWith('req_') ? serviceItem.id.replace('req_', '') : serviceItem.id);
        if (!requestId) return;

        if (newStatus === 'cancelled') {
            showConfirm({
                title: 'Xác nhận khách không dùng dịch vụ',
                icon: 'trash',
                confirmType: 'rose',
                confirmText: 'Xác nhận hủy & Trừ tiền',
                cancelText: 'Giữ lại',
                message: `Khách KHÔNG sử dụng dịch vụ "${serviceItem.service_name}"?`,
                bullets: [
                    'Hệ thống sẽ hủy yêu cầu dịch vụ này.',
                    `Số tiền ${formatCurrency(serviceItem.total_price)} sẽ tự động TRỪ khỏi hóa đơn check-out ngay lập tức.`
                ],
                detail: 'Khoản tiền này sẽ được trừ khỏi tổng tiền thanh toán của phòng.',
                onConfirm: () => {
                    closeConfirm();
                    executeServiceStatusUpdate(requestId, serviceItem, newStatus);
                }
            });
            return;
        }

        executeServiceStatusUpdate(requestId, serviceItem, newStatus);
    };

    // Xác nhận nhanh TẤT CẢ các dịch vụ đang chờ thành hoàn tất
    const handleCompleteAllServices = () => {
        if (!uncompletedServices.length) return;
        showConfirm({
            title: 'Xác nhận hoàn thành tất cả dịch vụ',
            icon: 'check',
            confirmType: 'emerald',
            confirmText: 'Đã phục vụ tất cả',
            cancelText: 'Huỷ',
            message: `Xác nhận tất cả ${uncompletedServices.length} dịch vụ đang chờ đã được phục vụ cho khách?`,
            detail: 'Toàn bộ các dịch vụ trên sẽ được chuyển sang trạng thái "Đã phục vụ" và tính vào hóa đơn.',
            onConfirm: async () => {
                closeConfirm();
                try {
                    setServiceActionLoading('bulk');
                    for (const svc of uncompletedServices) {
                        const reqId = svc.request_id || (typeof svc.id === 'string' && svc.id.startsWith('req_') ? svc.id.replace('req_', '') : svc.id);
                        if (reqId) {
                            await hotelService.updateServiceRequestStatus(
                                reqId,
                                'completed',
                                'Xác nhận hoàn thành hàng loạt tại bước Check-out'
                            );
                        }
                    }
                    setServiceActionMsg({
                        type: 'success',
                        text: `Đã xác nhận hoàn thành tất cả ${uncompletedServices.length} dịch vụ!`
                    });
                    await refreshSummary();
                    setTimeout(() => {
                        setServiceActionMsg(null);
                    }, 4000);
                } catch (err) {
                    console.error('Lỗi khi hoàn thành tất cả dịch vụ:', err);
                    showModalToast('error', 'Có lỗi xảy ra khi cập nhật dịch vụ.');
                } finally {
                    setServiceActionLoading(null);
                }
            }
        });
    };

    // 2. TÍNH TOÁN CÁC KHOẢN MỤC TÀI CHÍNH (FOLIO BALANCE) TỪ BACKEND TRẢ VỀ
    const roomCharge = useMemo(() => {
        return Number(summary?.room_charge ?? booking?.room_charge ?? booking?.total_amount ?? 0);
    }, [summary, booking]);

    const dailyRate = useMemo(() => {
        return Number(summary?.daily_rate ?? booking?.price_per_night ?? booking?.category?.promo_price ?? booking?.category?.base_price ?? (roomCharge / (summary?.nights || booking?.nights || 1)));
    }, [summary, booking, roomCharge]);

    const nightsCount = useMemo(() => {
        return Number(summary?.nights ?? booking?.nights ?? 1);
    }, [summary, booking]);

    const roomSubtotal = useMemo(() => {
        if (summary?.room_subtotal !== undefined && summary?.room_subtotal !== null) {
            return Number(summary.room_subtotal);
        }
        return dailyRate * nightsCount;
    }, [summary, dailyRate, nightsCount]);

    const promoDiscount = useMemo(() => {
        return Number(summary?.promotion_discount ?? booking?.promotion_discount ?? 0);
    }, [summary, booking]);

    const membershipDiscount = useMemo(() => {
        return Number(summary?.membership_discount ?? booking?.membership_discount ?? 0);
    }, [summary, booking]);

    const totalDiscount = useMemo(() => {
        if (summary?.total_discount !== undefined && summary?.total_discount !== null) {
            return Number(summary.total_discount);
        }
        const diff = Math.max(0, roomSubtotal - roomCharge);
        return diff > 0 ? diff : (promoDiscount + membershipDiscount);
    }, [summary, roomSubtotal, roomCharge, promoDiscount, membershipDiscount]);

    const promoCode = useMemo(() => {
        return summary?.promotion_code || booking?.promotion_code || booking?.applied_promotion?.code || '';
    }, [summary, booking]);

    const serviceCharge = useMemo(() => {
        return Number(summary?.service_charge ?? summary?.total_service_charge ?? booking?.service_charge ?? booking?.extra_services_total ?? 0);
    }, [summary, booking]);

    const totalAmount = useMemo(() => {
        if (summary?.total_amount !== undefined && summary?.total_amount !== null) {
            return Number(summary.total_amount);
        }
        if (summary?.grand_total !== undefined && summary?.grand_total !== null) {
            return Number(summary.grand_total);
        }
        return Number(roomCharge + serviceCharge);
    }, [summary, roomCharge, serviceCharge]);

    const paidAmount = useMemo(() => {
        if (summary?.paid_amount !== undefined && summary?.paid_amount !== null) {
            return Number(summary.paid_amount);
        }
        if (booking?.paid_amount !== undefined && booking?.paid_amount !== null) {
            return Number(booking.paid_amount);
        }
        return 0;
    }, [summary, booking]);

    const isGroupRoom = Boolean(
        booking?.group_booking ||
        booking?.group_booking_code ||
        booking?.group_booking_id ||
        summary?.is_group_room
    );

    const isCompanyAllInclusive = Boolean(
        summary?.is_company_all_inclusive ||
        booking?.is_company_all_inclusive ||
        summary?.group_billing_type === 'ALL_INCLUSIVE' ||
        booking?.group_billing_type === 'ALL_INCLUSIVE' ||
        booking?.billing_type === 'ALL_INCLUSIVE'
    );

    const groupBookingCode = summary?.group_booking_code || booking?.group_booking_code || booking?.group_code || '';

    // Dịch vụ phát sinh tại phòng (chưa thanh toán)
    const unpaidServiceCharge = useMemo(() => {
        if (summary?.unpaid_services_total !== undefined && summary?.unpaid_services_total !== null) {
            return Number(summary.unpaid_services_total);
        }
        return Number(summary?.service_charge ?? booking?.extra_services_total ?? 0);
    }, [summary, booking]);

    // Tự động phát hiện trả phòng muộn (Late Check-out Detection) theo Cài đặt hệ thống
    const lateCheckOutInfo = useMemo(() => {
        if (!booking?.check_out_date) return null;
        const hasRecordedLateFee = Array.isArray(summary?.extra_services) && summary.extra_services.some(
            (s) => (s.service_name || '').toLowerCase().includes('phụ thu trả phòng muộn') || (s.service_name || '').toLowerCase().includes('late check-out')
        );
        if (hasRecordedLateFee) return null;

        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');
        const todayStr = `${y}-${m}-${d}`;
        const bCheckOutStr = String(booking.check_out_date).split('T')[0];

        // Nếu ngày hiện tại trước ngày check-out dự kiến thì không phải trả phòng muộn
        if (todayStr < bCheckOutStr) return null;

        const [stdH, stdM] = (hotelSettings.check_out_time || '12:00').split(':').map(Number);
        const stdDecimal = (stdH || 12) + (stdM || 0) / 60;
        const currentDecimal = now.getHours() + now.getMinutes() / 60;

        // Nếu đúng ngày check-out nhưng trước hoặc đúng giờ chuẩn
        if (todayStr === bCheckOutStr && currentDecimal <= stdDecimal) {
            return null;
        }

        let percent = Number(hotelSettings.late_checkout_after_6pm !== undefined ? hotelSettings.late_checkout_after_6pm : 100);
        let rule = `Sau 18:00 tối (+${percent}% 1 đêm)`;
        if (todayStr === bCheckOutStr) {
            if (currentDecimal <= 15) {
                percent = Number(hotelSettings.late_checkout_12pm_3pm !== undefined ? hotelSettings.late_checkout_12pm_3pm : 30);
                rule = `12:00 - 15:00 (+${percent}%)`;
            } else if (currentDecimal <= 18) {
                percent = Number(hotelSettings.late_checkout_3pm_6pm !== undefined ? hotelSettings.late_checkout_3pm_6pm : 50);
                rule = `15:00 - 18:00 (+${percent}%)`;
            }
        } else {
            rule = `Quá hạn trả phòng ≥ 1 ngày (+${percent}%)`;
        }

        const nights = Math.max(1, Number(summary?.nights || booking.nights) || 1);
        const explicitDailyRate = Number(summary?.daily_rate || 0);
        const rawRoom = Number(summary?.room_subtotal ?? summary?.room_charge ?? booking.room_amount ?? booking.total_amount ?? 0);
        const dailyRate = explicitDailyRate > 0 ? explicitDailyRate : (nights > 0 ? (rawRoom / nights) : rawRoom);
        const amount = Math.round((dailyRate * percent) / 100);

        const currentTimeStr = now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

        return {
            percent,
            amount,
            rule,
            currentTime: currentTimeStr
        };
    }, [booking, summary, hotelSettings]);

    const lateChargeAmount = (lateCheckOutInfo && applyLateSurcharge) ? lateCheckOutInfo.amount : 0;

    // Số tiền còn thiếu ban đầu từ backend (Folio Balance Due)
    const initialRemainingBalance = useMemo(() => {
        if (isGroupRoom) {
            // Nếu công ty chi trả toàn bộ (ALL_INCLUSIVE): công ty gánh cả tiền phòng và dịch vụ minibar/phát sinh
            if (isCompanyAllInclusive) {
                return 0;
            }
            // Đối với phòng thuộc đoàn công ty (ROOM_ONLY - Master-Billing), tiền phòng chuyển HĐ đoàn,
            // khách lẻ chỉ thanh toán phần dịch vụ phát sinh cá nhân tại phòng (nếu có)
            return Math.max(0, unpaidServiceCharge + lateChargeAmount - paidAmount);
        }
        if (summary?.remaining_balance !== undefined && summary?.remaining_balance !== null) {
            return Number(summary.remaining_balance) + lateChargeAmount;
        }
        if (summary?.remaining_amount !== undefined && summary?.remaining_amount !== null) {
            return Number(summary.remaining_amount) + lateChargeAmount;
        }
        return Math.max(0, totalAmount + lateChargeAmount - paidAmount);
    }, [isGroupRoom, isCompanyAllInclusive, unpaidServiceCharge, lateChargeAmount, summary, totalAmount, paidAmount]);

    // Số tiền còn thiếu thực tế (sau khi lễ tân vừa bấm xác nhận thanh toán nợ)
    const currentRemainingBalance = useMemo(() => {
        if (isDebtPaid) return 0;
        return initialRemainingBalance;
    }, [isDebtPaid, initialRemainingBalance]);

    // Kiểm tra xem khách đã thanh toán đủ tiền chưa
    const isPaymentSettled = currentRemainingBalance <= 0;

    // 3. TẠO URL VIETQR ĐỘNG THEO ĐÚNG SỐ TIỀN REMAINING_BALANCE
    const qrUrl = useMemo(() => {
        if (!bankConfig.bank_bin || !bankConfig.account_no || currentRemainingBalance <= 0) return '';
        const bCode = summary?.booking_code || booking.booking_code || `BK-${booking.id}`;
        const addInfo = encodeURIComponent(`Thanh toan checkout ${bCode}`);
        return `https://img.vietqr.io/image/${bankConfig.bank_bin}-${bankConfig.account_no}-qr_only.png?amount=${currentRemainingBalance}&addInfo=${addInfo}&accountName=${encodeURIComponent(bankConfig.account_name)}`;
    }, [bankConfig, currentRemainingBalance, summary, booking]);

    // 4. XỬ LÝ XÁC NHẬN THANH TOÁN PHẦN NỢ (REMAINING BALANCE)
    const handleConfirmDebtPayment = async () => {
        if (currentRemainingBalance <= 0) return;

        try {
            setIsProcessingDebtPayment(true);

            // Ghi nhận bản ghi thanh toán nốt phần nợ vào database
            const apiMethod =
                paymentMethod === 'bank_transfer'
                    ? 'TRANSFER'
                    : paymentMethod === 'credit_card'
                        ? 'CREDIT_CARD'
                        : 'CASH';
            await paymentService.confirmPayment({
                booking_id: booking.id,
                amount: currentRemainingBalance,
                payment_method: apiMethod,
                late_checkout_surcharge: lateChargeAmount
            });

            // Đánh dấu đã giải quyết xong công nợ -> Nút Hoàn tất Check-out sẽ sáng lên
            setIsDebtPaid(true);
        } catch (err) {
            console.error('Lỗi khi ghi nhận thanh toán nợ Check-out:', err);
            showModalToast('error', err.response?.data?.message || 'Không thể ghi nhận thanh toán. Vui lòng thử lại.');
        } finally {
            setIsProcessingDebtPayment(false);
        }
    };

    const executeActualCheckOut = async () => {
        try {
            setIsSubmitting(true);
            const res = await bookingService.checkOut(booking.id, {
                payment_method: paymentMethod,
                note: checkoutNote.trim(),
                late_checkout_surcharge: lateChargeAmount,
                is_company_invoice: isCompanyInvoice,
                company_name: isCompanyInvoice ? companyName.trim() : null,
                company_tax_code: isCompanyInvoice ? companyTaxCode.trim() : null,
                company_address: isCompanyInvoice ? companyAddress.trim() : null,
                invoice_recipient_email: isCompanyInvoice ? invoiceRecipientEmail.trim() : null,
                confirm_settle: isDebtPaid || isPaymentSettled
            });

            if (res.success && res.data) {
                setCompletedInvoice(res.data.invoice || res.data);

                // Phát tín hiệu đồng bộ realtime
                try {
                    localStorage.setItem('pms_last_booking_event', Date.now().toString());
                    window.dispatchEvent(new CustomEvent('pms_booking_created'));
                } catch (e) {
                    console.error('Lỗi khi phát tín hiệu pms event:', e);
                }

                onClose();
                if (typeof onSuccess === 'function') {
                    try {
                        onSuccess(res.data);
                    } catch (callbackErr) {
                        console.error('Lỗi trong onSuccess checkout:', callbackErr);
                    }
                }
            } else {
                showModalToast('error', res.message || 'Check-out thất bại. Vui lòng kiểm tra lại.');
            }
        } catch (err) {
            console.error('Lỗi khi thực hiện Check-out:', err);
            const serverMsg = err.response?.data?.message || err.message;
            showModalToast('error', serverMsg || 'Đã xảy ra lỗi khi kết nối máy chủ để thực hiện Check-out.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const checkUncompletedServicesThenCheckout = () => {
        const svcNames = uncompletedServices.map((s) => `${s.service_name} (${formatCurrency(s.total_price)})`);
        showConfirm({
            title: 'Lưu ý dịch vụ chưa hoàn thành',
            icon: 'warning',
            confirmType: 'amber',
            confirmText: 'Chấp nhận & Tiếp tục',
            cancelText: 'Kiểm tra lại',
            message: `Hiện vẫn còn ${uncompletedServices.length} dịch vụ chưa được xác nhận hoàn thành:`,
            bullets: svcNames,
            detail: 'Toàn bộ tiền của các dịch vụ này VẪN SẼ ĐƯỢC TÍNH vào hóa đơn của khách. Bạn có chắc chắn muốn tiếp tục check-out ngay bây giờ?',
            onConfirm: () => {
                closeConfirm();
                executeActualCheckOut();
            }
        });
    };

    // 5. GỬI YÊU CẦU HOÀN TẤT CHECK-OUT TỚI API POST /api/bookings/:id/check-out/
    const handleConfirmCheckOut = () => {
        // Cảnh báo nếu Buồng phòng đang trong tiến trình kiểm phòng
        if (inspectionStatus === 'requested') {
            showConfirm({
                title: 'Lưu ý tiến độ kiểm phòng',
                icon: 'warning',
                confirmType: 'amber',
                confirmText: 'Tiếp tục trả phòng',
                cancelText: 'Chờ buồng phòng',
                message: 'Bộ phận Buồng phòng hiện đang kiểm tra phòng này.',
                bullets: [
                    'Nếu check-out ngay, các phụ phí Minibar hoặc Bồi thường hư hại (nếu buồng phòng tìm thấy) sẽ không kịp cộng vào hóa đơn.'
                ],
                detail: 'Bạn có muốn tiếp tục hoàn tất trả phòng ngay bây giờ?',
                onConfirm: () => {
                    closeConfirm();
                    if (uncompletedServices.length > 0) {
                        checkUncompletedServicesThenCheckout();
                    } else {
                        executeActualCheckOut();
                    }
                }
            });
            return;
        }

        // Cảnh báo lễ tân nếu còn dịch vụ chưa phục vụ hoặc chưa hủy
        if (uncompletedServices.length > 0) {
            checkUncompletedServicesThenCheckout();
            return;
        }

        executeActualCheckOut();
    };

    if (!booking) return null;

    return (
        <>
        {modalToast && (
            <div className={`fixed top-6 right-6 z-[99999] max-w-md px-5 py-3.5 rounded-2xl shadow-2xl border flex items-center gap-2.5 text-xs font-bold transition transform animate-in slide-in-from-top duration-300 ${
                modalToast.type === 'success'
                    ? 'bg-emerald-600 text-white border-emerald-500 shadow-emerald-600/30'
                    : modalToast.type === 'warning'
                    ? 'bg-amber-600 text-white border-amber-500 shadow-amber-600/30'
                    : 'bg-rose-600 text-white border-rose-500 shadow-rose-600/30'
            }`}>
                {modalToast.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : modalToast.type === 'warning' ? (
                    <Zap className="w-4 h-4 shrink-0" />
                ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span>{modalToast.message}</span>
            </div>
        )}
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 animate-in fade-in duration-200">
            <div className="bg-white rounded-2xl border border-slate-200/90 w-[1160px] max-w-[95vw] shadow-2xl text-left max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">

                {/* ========================================================================= */}
                {/* 1. FIXED MODAL HEADER                                                     */}
                {/* ========================================================================= */}
                <div className="px-5 py-3.5 sm:px-6 sm:py-4 border-b border-slate-200/90 flex items-center justify-between shrink-0 bg-white">
                    <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-11 h-11 rounded-xl bg-sky-50 text-sky-600 border border-sky-200/80 flex items-center justify-center shrink-0">
                            <ReceiptText className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono text-xs font-bold text-slate-800 bg-slate-100 px-2.5 py-0.5 rounded-md border border-slate-200 whitespace-nowrap">
                                    #{summary?.booking_code || booking.booking_code}
                                </span>
                                <span className="text-xs text-slate-300">•</span>
                                <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-bold border border-slate-200 uppercase tracking-wide whitespace-nowrap">
                                    {summary?.room_number ? `Phòng ${summary.room_number}` : (booking.room_number ? `Phòng ${booking.room_number}` : 'Đang lưu trú')}
                                </span>
                            </div>
                            <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight mt-0.5 truncate">
                                {completedInvoice ? 'Hóa Đơn Thanh Toán Đã Hoàn Tất' : 'Bảng Kê Chi Tiết & Trả Phòng (Check-out)'}
                            </h2>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 transition flex items-center justify-center cursor-pointer shrink-0"
                        title="Đóng cửa sổ"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* ========================================================================= */}
                {/* 2. NỘI DUNG CHÍNH (LOADING / ERROR / THÀNH CÔNG / BỐ CỤC 2 CỘT)            */}
                {/* ========================================================================= */}
                <div className={`flex-auto min-h-0 ${!isLoading && !error && !completedInvoice ? 'overflow-y-auto lg:overflow-hidden flex flex-col lg:flex-row gap-5 p-4 sm:p-5' : 'overflow-y-auto p-4 sm:p-6'}`}>
                    {isLoading ? (
                        <div className="py-20 text-center space-y-4">
                            <div className="w-10 h-10 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
                            <p className="text-xs font-semibold text-slate-600">
                                Đang tổng hợp dữ liệu Folio tiền phòng và các dịch vụ phát sinh từ hệ thống...
                            </p>
                        </div>
                    ) : error ? (
                        <div className="p-6 bg-rose-50 border border-rose-200 rounded-2xl text-center space-y-3 my-4">
                            <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto" />
                            <p className="text-sm font-bold text-rose-800">{error}</p>
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl cursor-pointer transition"
                            >
                                Đóng cửa sổ
                            </button>
                        </div>
                    ) : completedInvoice ? (
                        /* 2A. MÀN HÌNH HOÀN TẤT CHECK-OUT THÀNH CÔNG */
                        <div className="space-y-6 my-2">
                            <div className="p-6 bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 rounded-2xl text-center space-y-3">
                                <div className="w-16 h-16 rounded-full bg-emerald-500 text-white flex items-center justify-center text-3xl mx-auto shadow-lg shadow-emerald-500/30">
                                    <CheckCircle2 className="w-9 h-9 text-white" />
                                </div>
                                <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                                    Khách Hàng Trả Phòng Thành Công!
                                </h3>
                                <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
                                    Phòng <strong>{summary?.room_number || booking.room_number}</strong> đã hoàn tất thủ tục trả phòng và chuyển sang trạng thái <strong>Đang dọn dẹp (Cleaning)</strong>.
                                </p>
                                <div className="inline-flex items-center gap-2 bg-white px-4 py-2 rounded-xl border border-emerald-300 font-mono text-sm font-bold text-emerald-800 shadow-xs">
                                    <span>Mã hóa đơn:</span>
                                    <span>{completedInvoice.invoice_code}</span>
                                </div>
                            </div>

                            {/* Tóm tắt số tiền đã thanh toán */}
                            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 text-xs">
                                <div className="flex justify-between text-slate-600">
                                    <span>Tổng tiền phòng:</span>
                                    <span className="font-semibold text-slate-900">{formatCurrency(roomCharge)}</span>
                                </div>
                                <div className="flex justify-between text-slate-600">
                                    <span>Tổng tiền dịch vụ:</span>
                                    <span className="font-semibold text-slate-900">{formatCurrency(serviceCharge)}</span>
                                </div>
                                <div className="flex justify-between text-slate-600">
                                    <span>Tổng chi phí lưu trú (Folio Total):</span>
                                    <span className="font-semibold text-slate-900">{formatCurrency(totalAmount)}</span>
                                </div>
                                <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline font-bold">
                                    <span className="text-sm text-slate-800">Tổng tiền đã thanh toán hoàn tất:</span>
                                    <span className="text-xl text-emerald-700 font-black">{formatCurrency(totalAmount)}</span>
                                </div>
                            </div>

                            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                                {onOpenInvoice && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onClose();
                                            onOpenInvoice({
                                                ...booking,
                                                status: 'completed',
                                                room_amount: roomCharge,
                                                extra_services_total: serviceCharge,
                                                grand_total_amount: totalAmount,
                                                invoice: completedInvoice
                                            });
                                        }}
                                        className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition flex items-center gap-2 cursor-pointer"
                                    >
                                        <Printer className="w-4 h-4 text-slate-600" />
                                        <span>In Hóa Đơn Chuẩn A4</span>
                                    </button>
                                )}

                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-md transition cursor-pointer"
                                >
                                    Đóng Cửa Sổ
                                </button>
                            </div>
                        </div>
                    ) : (
                        /* 2B. BỐ CỤC 2 CỘT CHUYÊN NGHIỆP: TRÁI (CHI TIẾT FOLIO) — PHẢI (TÓM TẮT & THU TIỀN) */
                        <>
                            {/* ================================================================= */}
                            {/* CỘT TRÁI (7/12): KHÁCH HÀNG, PHỤ THU, KIỂM PHÒNG, BẢNG FOLIO      */}
                            {/* ================================================================= */}
                            <div className="shrink-0 lg:shrink lg:flex-[7] lg:min-w-0 lg:min-h-0 lg:overflow-y-auto lg:pr-1.5 space-y-4">
                                {/* THÔNG BÁO GỘP ĐOÀN MASTER-BILLING */}
                                {isGroupRoom && (
                                    <div className="p-3.5 bg-indigo-50 border border-indigo-200 rounded-2xl text-xs space-y-1">
                                        <div className="flex items-center justify-between gap-2 flex-wrap font-bold text-indigo-900">
                                            <span className="flex items-center gap-1.5 min-w-0">
                                                <Building2 className="w-4 h-4 text-indigo-600 shrink-0" />
                                                <span className="truncate">Đoàn khách: {summary?.group_booking_name || booking.group_booking_name || 'Khách đoàn Doanh nghiệp'}</span>
                                            </span>
                                            <span className="font-mono text-[10px] px-2 py-0.5 bg-indigo-100 text-indigo-800 rounded font-bold whitespace-nowrap shrink-0">
                                                #{groupBookingCode}
                                            </span>
                                        </div>
                                        <p className="text-[11px] text-indigo-800 leading-relaxed">
                                            {isCompanyAllInclusive ? (
                                                <><strong>Công ty chi trả toàn bộ:</strong> Toàn bộ tiền phòng ({formatCurrency(roomCharge)}) và dịch vụ/minibar phát sinh được kết chuyển vào hóa đơn tổng của doanh nghiệp.</>
                                            ) : (
                                                <><strong>Master-Billing (Chỉ tiền phòng):</strong> Tiền phòng ({formatCurrency(roomCharge)}) được kết chuyển vào hóa đơn tổng của doanh nghiệp. Khách chỉ thanh toán dịch vụ cá nhân phát sinh tại phòng.</>
                                            )}
                                        </p>
                                    </div>
                                )}

                                {/* 1. THÔNG TIN KHÁCH HÀNG & LƯU TRÚ (GỌN 3 CỘT NGANG) */}
                                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 text-xs">
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <div className="min-w-0">
                                            <span className="text-[11px] text-slate-400 block">Khách hàng lưu trú</span>
                                            <strong className="text-slate-900 text-[13px] block truncate mt-0.5">
                                                <span className="inline-flex items-center gap-1.5">
                                                    <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                    <span className="truncate">{summary?.guest_name || booking.guest_name}</span>
                                                </span>
                                            </strong>
                                            <span className="text-[11px] text-slate-500 block mt-0.5 tabular-nums">
                                                <span className="inline-flex items-center gap-1.5">
                                                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                    <span>{summary?.guest_phone || booking.guest_phone || 'Chưa có SĐT'}</span>
                                                </span>
                                            </span>
                                        </div>
                                        <div className="min-w-0">
                                            <span className="text-[11px] text-slate-400 block">Hạng phòng & Số phòng</span>
                                            <strong className="text-slate-900 text-xs block font-bold mt-0.5 truncate">
                                                <span className="inline-flex items-center gap-1.5">
                                                    <BedDouble className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                    <span className="truncate">{summary?.room_name || booking.room_name}</span>
                                                </span>
                                            </strong>
                                            <span className="text-[11px] text-slate-600 font-semibold block mt-0.5">
                                                <span className="inline-flex items-center gap-1.5">
                                                    <DoorOpen className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                                    <span>{summary?.room_number ? `Phòng ${summary.room_number}` : (booking.room_number ? `Phòng ${booking.room_number}` : 'Chưa gán số phòng')}</span>
                                                </span>
                                            </span>
                                        </div>
                                        <div className="min-w-0">
                                            <span className="text-[11px] text-slate-400 block">Thời gian lưu trú</span>
                                            <div className="text-[11px] text-slate-700 font-medium mt-0.5 tabular-nums">
                                                <span>Nhận: {formatDateTime(summary?.actual_check_in || summary?.check_in_date || booking.check_in_date)}</span>
                                            </div>
                                            <div className="text-[11px] text-slate-700 font-medium tabular-nums">
                                                <span>Trả: {formatDateTime(new Date().toISOString())}</span>
                                            </div>
                                            <span className="inline-flex items-center gap-1.5 mt-1 px-2 py-0.5 bg-white text-slate-700 border border-slate-200 text-[10px] font-bold rounded-md whitespace-nowrap">
                                                <Moon className="w-3 h-3 text-slate-500 shrink-0" />
                                                <span>Đặt trước: {summary?.nights || booking.nights || 1} đêm</span>
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                {/* 2. CẢNH BÁO TRẢ PHÒNG MUỘN KÈM CHECKBOX ÁP DỤNG PHỤ THU */}
                                {lateCheckOutInfo && (
                                    <div className="p-3.5 rounded-2xl bg-white border border-amber-200/90 shadow-2xs">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                            <div className="space-y-1 min-w-0 flex-1">
                                                <div className="flex items-center gap-2 flex-wrap font-bold text-xs sm:text-[13px] text-slate-900">
                                                    <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                                                    <span>Phát hiện trả phòng muộn lúc {lateCheckOutInfo.currentTime}</span>
                                                    <span className="font-sans font-medium text-xs bg-amber-50 text-amber-700 border border-amber-200/80 rounded-lg px-2.5 py-0.5 whitespace-nowrap shrink-0">
                                                        {lateCheckOutInfo.rule}
                                                    </span>
                                                </div>
                                                <p className="text-xs text-slate-600 leading-relaxed">
                                                    Giờ trả chuẩn: <strong className="text-slate-800">{hotelSettings.check_out_time || '12:00'}</strong>. Phụ thu trả muộn <strong className="text-slate-800">+{lateCheckOutInfo.percent}%</strong> tiền phòng 1 đêm (~<strong className="font-semibold text-amber-700 tabular-nums whitespace-nowrap">{formatCurrency(lateCheckOutInfo.amount)}</strong>).
                                                </p>
                                            </div>
                                            <label
                                                className={`flex items-center gap-2 cursor-pointer select-none px-3 py-2 rounded-xl border self-start sm:self-center shrink-0 transition whitespace-nowrap ${
                                                    applyLateSurcharge
                                                        ? 'bg-amber-50/50 border-amber-200/80 hover:bg-amber-50/80'
                                                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100/70'
                                                }`}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={applyLateSurcharge}
                                                    onChange={(e) => setApplyLateSurcharge(e.target.checked)}
                                                    className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                                                />
                                                <span className="text-xs font-semibold text-slate-800">
                                                    {applyLateSurcharge ? 'Áp dụng phụ thu' : 'Miễn phụ thu'}
                                                </span>
                                            </label>
                                        </div>
                                    </div>
                                )}

                                {/* 3. QUY TRÌNH KIỂM PHÒNG CHECK-OUT (MINIBAR & HƯ HẠI TÀI SẢN) */}
                                <div className="p-3.5 rounded-2xl border transition-all bg-white shadow-2xs border-slate-200">
                                    {/* Header */}
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                                        <div className="min-w-0">
                                            <h4 className="font-bold text-[13px] text-slate-900 flex items-center gap-2">
                                                <ClipboardCheck className="w-4 h-4 text-amber-600 shrink-0" />
                                                <span>Quy Trình Kiểm Tra Phòng (Minibar & Hư Hại)</span>
                                            </h4>
                                            <p className="text-[11px] text-slate-500">
                                                Thông báo bộ phận Buồng phòng kiểm tra thực tế trước khi thanh toán Check-out
                                            </p>
                                        </div>

                                        {/* Trạng thái badge */}
                                        {inspectionStatus === 'completed' ? (
                                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-300 flex items-center gap-1.5 shadow-2xs self-start sm:self-auto whitespace-nowrap shrink-0">
                                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                                <span>Đã kiểm phòng xong</span>
                                            </span>
                                        ) : inspectionStatus === 'requested' ? (
                                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-300 flex items-center gap-1.5 animate-pulse shadow-2xs self-start sm:self-auto whitespace-nowrap shrink-0">
                                                <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                                                <span>Đang đợi Buồng phòng kiểm</span>
                                            </span>
                                        ) : (
                                            <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap shrink-0">
                                                <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                <span>Chưa kiểm phòng</span>
                                            </span>
                                        )}
                                    </div>

                            {/* Thông báo thao tác kiểm phòng */}
                            {inspectionFeedback && (
                                <div className="mt-3 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2 animate-in fade-in">
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                    <span className="font-medium">{inspectionFeedback.message}</span>
                                </div>
                            )}

                            {/* Body theo từng trạng thái */}
                            <div className="pt-2.5">
                                {/* TRẠNG THÁI 1: CHƯA YÊU CẦU */}
                                {inspectionStatus === 'none' && (
                                    <div className="flex flex-col sm:flex-row gap-2">
                                        <input
                                            type="text"
                                            placeholder="Ghi chú cho Buồng phòng..."
                                            value={inspectionNote}
                                            onChange={(e) => setInspectionNote(e.target.value)}
                                            className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-amber-500 font-medium text-slate-800"
                                        />
                                        <button
                                            type="button"
                                            disabled={isRequestingInspection}
                                            onClick={handleRequestInspection}
                                            className="px-4 py-2 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                                        >
                                            <BellRing className="w-4 h-4" />
                                            <span>{isRequestingInspection ? 'Đang gửi...' : 'Yêu Cầu Kiểm Phòng'}</span>
                                        </button>
                                        <button
                                            type="button"
                                            disabled={isRequestingInspection}
                                            onClick={handleQuickSelfInspection}
                                            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                                            title="Khách cam kết không dùng đồ và phòng nguyên vẹn, kiểm nhanh để checkout"
                                        >
                                            <Zap className="w-4 h-4 text-amber-600" />
                                            <span>Kiểm nhanh tại quầy</span>
                                        </button>
                                    </div>
                                )}

                                {/* TRẠNG THÁI 2: ĐANG CHỜ BUỒNG PHÒNG */}
                                {inspectionStatus === 'requested' && (
                                    <div className="space-y-3">
                                        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                            <div className="space-y-1">
                                                <div className="flex items-center gap-2 font-bold text-xs text-slate-900">
                                                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-ping"></span>
                                                    <span>Đã gửi thông báo kiểm phòng tới bộ phận Buồng phòng!</span>
                                                </div>
                                                <p className="text-[11px] text-slate-600 leading-relaxed">
                                                    • Người yêu cầu: <strong className="text-slate-800">{inspectionData?.requested_by_name || 'Lễ tân'}</strong> lúc {formatDateTime(inspectionData?.created_at || new Date().toISOString())}
                                                    {inspectionData?.note && <span className="block mt-0.5">• Ghi chú: <em className="text-slate-700">"{inspectionData.note}"</em></span>}
                                                </p>
                                                <p className="text-[11px] text-slate-500">
                                                    Nhân viên Buồng phòng đang kiểm tra phòng. Bảng kê hóa đơn sẽ tự động nhảy số tiền khi buồng phòng xác nhận trên hệ thống.
                                                </p>
                                            </div>

                                            <div className="flex sm:flex-col gap-2 shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        await fetchInspectionStatus();
                                                        await refreshSummary();
                                                    }}
                                                    className="px-3.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold text-xs rounded-xl transition shadow-2xs flex items-center justify-center gap-1.5 cursor-pointer"
                                                >
                                                    <RotateCw className="w-3.5 h-3.5" />
                                                    <span>Làm mới kết quả</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={isRequestingInspection}
                                                    onClick={handleQuickSelfInspection}
                                                    className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl transition shadow-2xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                                    title="Xác nhận khách không dùng đồ và tài sản nguyên vẹn"
                                                >
                                                    <Zap className="w-4 h-4" />
                                                    <span>Khách xác nhận không dùng</span>
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* TRẠNG THÁI 3: ĐÃ KIỂM PHÒNG XONG */}
                                {inspectionStatus === 'completed' && (
                                    <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-2.5">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-emerald-200/80 pb-2">
                                            <div className="text-xs text-emerald-950 font-bold flex items-center gap-2 flex-wrap">
                                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                                <span>
                                                    Buồng phòng đã hoàn tất kiểm tra lúc {formatDateTime(inspectionData?.completed_at || inspectionData?.created_at)}
                                                </span>
                                                {inspectionData?.inspector_name && (
                                                    <span className="text-[11px] font-medium text-emerald-800 bg-white px-2 py-0.5 rounded-md border border-emerald-200">
                                                        Nhân viên: {inspectionData.inspector_name}
                                                    </span>
                                                )}
                                            </div>
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    await fetchInspectionStatus();
                                                    await refreshSummary();
                                                }}
                                                className="text-[11px] text-emerald-700 hover:text-emerald-900 font-bold underline cursor-pointer self-start sm:self-auto inline-flex items-center gap-1"
                                            >
                                                <RotateCw className="w-3 h-3" />
                                                <span>Cập nhật lại</span>
                                            </button>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                            {/* Báo cáo Minibar */}
                                            <div className="bg-white p-2.5 rounded-xl border border-emerald-200/80 space-y-1">
                                                <div className="font-bold text-slate-800 flex items-center justify-between">
                                                    <span className="inline-flex items-center gap-1.5">
                                                        <Wine className="w-4 h-4 text-amber-600 shrink-0" />
                                                        <span>Đồ uống / Đồ ăn Minibar:</span>
                                                    </span>
                                                    <span className="font-mono text-emerald-700">
                                                        {formatCurrency(inspectionData?.total_amount || 0)}
                                                    </span>
                                                </div>
                                                {inspectionData?.items_consumed && inspectionData.items_consumed.length > 0 ? (
                                                    <ul className="text-[11px] text-slate-600 space-y-0.5 pt-1 border-t border-slate-100">
                                                        {inspectionData.items_consumed.map((it, idx) => {
                                                            const itemName = it.name || it.item_name || it.service_name || 'Mặt hàng minibar';
                                                            const itemTotal = it.total != null ? it.total : (it.total_price != null ? it.total_price : (Number(it.price || 0) * Number(it.quantity || 1)));
                                                            return (
                                                                <li key={idx} className="flex justify-between items-center">
                                                                    <span>• {itemName} <strong className="text-slate-800 font-semibold">(x{it.quantity || 1})</strong></span>
                                                                    <span className="font-semibold text-slate-700">{formatCurrency(itemTotal)}</span>
                                                                </li>
                                                            );
                                                        })}
                                                    </ul>
                                                ) : (
                                                    <p className="text-[11px] text-slate-500 italic">
                                                        Khách không sử dụng đồ trong minibar.
                                                    </p>
                                                )}
                                            </div>

                                            {/* Báo cáo Hư hại / Bồi thường */}
                                            <div className="bg-white p-2.5 rounded-xl border border-emerald-200/80 space-y-1">
                                                <div className="font-bold text-slate-800 flex items-center justify-between">
                                                    <span className="inline-flex items-center gap-1.5">
                                                        <Wrench className="w-4 h-4 text-slate-600 shrink-0" />
                                                        <span>Tình trạng tài sản phòng:</span>
                                                    </span>
                                                    {inspectionData?.has_damage ? (
                                                        <span className="font-mono text-rose-700 font-bold">
                                                            +{formatCurrency(inspectionData?.damage_amount || 0)}
                                                        </span>
                                                    ) : (
                                                        <span className="text-[11px] text-emerald-700 font-bold inline-flex items-center gap-1">
                                                            <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                                                            <span>Nguyên vẹn</span>
                                                        </span>
                                                    )}
                                                </div>
                                                {inspectionData?.has_damage ? (
                                                    <div className="text-[11px] text-rose-800 bg-rose-50 p-2.5 rounded-lg border border-rose-200 flex items-center justify-between gap-2.5">
                                                        <div className="space-y-1 flex-1 min-w-0">
                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                                                <span className="font-bold text-rose-800">Hư hại khi kiểm phòng:</span>
                                                                <span className="font-extrabold text-slate-900">{inspectionData.damage_description || 'Hư hại đồ dùng phòng'}</span>
                                                            </div>
                                                            <p className="font-medium text-rose-900">
                                                                Đã cộng khoản đền bù <strong>{formatCurrency(inspectionData.damage_amount)}</strong> vào bảng kê Folio bên dưới.
                                                            </p>
                                                        </div>
                                                        {inspectionData?.damage_image && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setDamagePhotoPreview({
                                                                    url: resolveImageUrl(inspectionData.damage_image),
                                                                    title: `Hiện trường kiểm phòng - ${inspectionData.damage_description || 'Hư hại đồ dùng'}`,
                                                                    subtitle: `Phiếu #${inspectionData.check_code} • Phụ phí: ${formatCurrency(inspectionData.damage_amount)}`
                                                                })}
                                                                className="group relative w-12 h-12 rounded-lg overflow-hidden border border-rose-300 hover:ring-2 hover:ring-rose-400 cursor-pointer transition shrink-0"
                                                                title="Bấm phóng to ảnh hiện trường hư hại"
                                                            >
                                                                <img src={resolveImageUrl(inspectionData.damage_image)} alt="Hiện trường" className="w-full h-full object-cover group-hover:scale-110 transition duration-200" />
                                                                <span className="absolute bottom-0 inset-x-0 bg-rose-900/85 text-[8px] text-white font-bold text-center py-0.5">Ảnh chụp</span>
                                                            </button>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <p className="text-[11px] text-slate-500 italic">
                                                        Trang thiết bị và đồ dùng trong phòng đầy đủ, hoạt động bình thường.
                                                    </p>
                                                )}
                                                {/* Ảnh bằng chứng đối soát hiện trường từ Buồng phòng / Kỹ thuật */}
                                                {summary?.damage_tickets && summary.damage_tickets.length > 0 && (
                                                    <div className="mt-2.5 pt-2 border-t border-rose-200/60 space-y-2">
                                                        <div className="text-[10.5px] font-bold text-rose-800 uppercase tracking-wider flex items-center gap-1.5">
                                                            <Camera className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                                            <span>Hồ sơ hư hại & Ảnh bằng chứng hiện trường ({summary.damage_tickets.length} mục):</span>
                                                        </div>
                                                        <div className="flex flex-col gap-2">
                                                            {summary.damage_tickets.map((dt) => (
                                                                <div key={dt.id} className="flex items-center gap-2.5 bg-rose-50/50 p-2 rounded-xl border border-rose-200 shadow-2xs overflow-hidden">
                                                                    <div className="flex items-center gap-1.5 shrink-0">
                                                                        {dt.image_before ? (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => setDamagePhotoPreview({
                                                                                    url: resolveImageUrl(dt.image_before),
                                                                                    title: `Hiện trường hư hại - ${dt.equipment_name}`,
                                                                                    subtitle: `Phiếu #${dt.ticket_code} • Phụ phí: ${formatCurrency(dt.cost)}`
                                                                                })}
                                                                                className="group relative w-11 h-11 rounded-lg overflow-hidden border border-rose-300 hover:ring-2 hover:ring-rose-400 cursor-pointer transition shrink-0"
                                                                                title="Bấm phóng to ảnh hiện trường"
                                                                            >
                                                                                <img src={resolveImageUrl(dt.image_before)} alt="Trước" className="w-full h-full object-cover group-hover:scale-110 transition duration-200" />
                                                                                <span className="absolute bottom-0 inset-x-0 bg-slate-900/80 text-[7.5px] text-amber-300 font-bold text-center py-0.5">
                                                                                    {dt.issue_type === 'minibar_damage' ? 'Hiện trường' : 'Trước'}
                                                                                </span>
                                                                            </button>
                                                                        ) : !dt.image_after ? (
                                                                            <div className="w-11 h-11 rounded-lg bg-rose-100/70 border border-dashed border-rose-300 flex flex-col items-center justify-center text-rose-400 shrink-0" title="Chưa có ảnh đính kèm">
                                                                                <Camera className="w-3.5 h-3.5" />
                                                                                <span className="text-[7px] font-bold mt-0.5">Chưa có ảnh</span>
                                                                            </div>
                                                                        ) : null}
                                                                        {dt.image_after ? (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => setDamagePhotoPreview({
                                                                                    url: resolveImageUrl(dt.image_after),
                                                                                    title: `Nghiệm thu sau sửa - ${dt.equipment_name}`,
                                                                                    subtitle: `Phiếu #${dt.ticket_code} • Kỹ thuật đã sửa xong`
                                                                                })}
                                                                                className="group relative w-11 h-11 rounded-lg overflow-hidden border border-emerald-300 hover:ring-2 hover:ring-emerald-400 cursor-pointer transition shrink-0"
                                                                                title="Bấm phóng to ảnh sau sửa"
                                                                            >
                                                                                <img src={resolveImageUrl(dt.image_after)} alt="Sau" className="w-full h-full object-cover group-hover:scale-110 transition duration-200" />
                                                                                <span className="absolute bottom-0 inset-x-0 bg-emerald-900/80 text-[7.5px] text-emerald-200 font-bold text-center py-0.5">Sau</span>
                                                                            </button>
                                                                        ) : null}
                                                                    </div>
                                                                    <div className="text-[11px] min-w-0 flex-1">
                                                                        <div className="flex items-center justify-between gap-2">
                                                                            <div className="flex items-center gap-1.5 min-w-0">
                                                                                <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border shrink-0 leading-none ${
                                                                                    dt.issue_type === 'minibar_damage'
                                                                                        ? 'bg-amber-100 text-amber-800 border-amber-300'
                                                                                        : 'bg-rose-100 text-rose-800 border-rose-300'
                                                                                }`}>
                                                                                    {dt.issue_type === 'minibar_damage' ? 'Kiểm phòng' : 'Kỹ thuật'}
                                                                                </span>
                                                                                <span className="font-bold text-slate-800 truncate" title={dt.equipment_name}>
                                                                                    {dt.equipment_name}
                                                                                </span>
                                                                            </div>
                                                                            <span className="text-rose-600 font-extrabold font-mono shrink-0">
                                                                                {formatCurrency(dt.cost)}
                                                                            </span>
                                                                        </div>
                                                                        <div className="flex items-center justify-between gap-2 mt-1 text-[10px] text-slate-500">
                                                                            <span className="font-mono">Mã phiếu: #{dt.ticket_code}</span>
                                                                            <span className="truncate">
                                                                                {dt.issue_type === 'minibar_damage' ? 'Buồng phòng ghi nhận' : 'Bảo trì thiết bị'}
                                                                            </span>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {inspectionData?.note && (
                                            <p className="text-[11px] text-slate-600 bg-white/80 p-2 rounded-lg border border-emerald-100 flex items-start gap-1.5">
                                                <MessageSquare className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                                                <span><strong>Ghi chú:</strong> {inspectionData.note}</span>
                                            </p>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* ================================================================= */}
                        {/* THÔNG BÁO TÁC VỤ DỊCH VỤ NHANH (NẾU CÓ)                          */}
                        {/* ================================================================= */}
                        {serviceActionMsg && (
                            <div className={`p-3 rounded-2xl border text-xs flex items-center justify-between transition-all shadow-xs ${serviceActionMsg.type === 'success'
                                    ? 'bg-emerald-50/90 border-emerald-200 text-emerald-900'
                                    : 'bg-sky-50/90 border-sky-200 text-sky-900'
                                }`}>
                                <span className="flex items-center gap-2 font-medium">
                                    {serviceActionMsg.type === 'success' ? (
                                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                    ) : (
                                        <Info className="w-4 h-4 text-sky-600 shrink-0" />
                                    )}
                                    <span>{serviceActionMsg.text}</span>
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setServiceActionMsg(null)}
                                    className="w-6 h-6 rounded-lg hover:bg-black/5 text-slate-400 hover:text-slate-600 transition flex items-center justify-center cursor-pointer"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        )}

                        {/* CẢNH BÁO THÔNG MINH: CÓ DỊCH VỤ CHƯA ĐÁNH DẤU HOÀN THÀNH */}
                        {uncompletedServices.length > 0 && (
                            <div className="p-3.5 rounded-2xl bg-amber-50/95 border border-amber-300/90 shadow-xs text-xs space-y-2">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex items-start gap-2.5">
                                        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                                        <div>
                                            <strong className="text-amber-950 font-bold block text-xs">
                                                Lưu ý: Phát hiện {uncompletedServices.length} dịch vụ chưa đánh dấu hoàn thành!
                                            </strong>
                                            <p className="text-[11px] text-amber-900/90 mt-0.5 leading-relaxed">
                                                Khách đang làm thủ tục trả phòng nhưng vẫn còn dịch vụ ở trạng thái <em>Chờ xử lý / Đang thực hiện</em> (ví dụ: xe đưa đón Maybach/Limousine hoặc món ăn).
                                                Vui lòng hỏi khách:
                                                Nếu <strong>đã phục vụ</strong>, bấm <strong>[Đã phục vụ]</strong>.
                                                Nếu <strong>khách không dùng</strong> (chưa kịp phục vụ hoặc khách hủy), bấm <strong>[Khách không dùng]</strong> để hệ thống tự động trừ tiền khỏi hóa đơn.
                                            </p>
                                        </div>
                                    </div>
                                    {uncompletedServices.length > 1 && (
                                        <button
                                            type="button"
                                            disabled={Boolean(serviceActionLoading)}
                                            onClick={handleCompleteAllServices}
                                            className="shrink-0 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-[10px] transition shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                        >
                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                            <span>{serviceActionLoading === 'bulk' ? 'Đang cập nhật...' : 'Xác nhận tất cả đã dùng'}</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* ================================================================= */}
                        {/* 4. BẢNG KÊ CHI TIẾT KHOẢN MỤC (FOLIO STATEMENT)                  */}
                        {/* ================================================================= */}
                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <h3 className="text-[13px] font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                                    <ReceiptText className="w-4 h-4 text-slate-700 shrink-0" />
                                    <span>Bảng Kê Chi Tiết Folio Thanh Toán</span>
                                </h3>
                            </div>

                            <div className="border border-slate-200 rounded-2xl overflow-x-auto shadow-xs bg-white">
                                <table className="w-full min-w-[520px] text-xs text-left">
                                    <thead className="bg-slate-100/80 text-slate-700 font-bold border-b border-slate-200 uppercase text-[10px] tracking-wider">
                                        <tr>
                                            <th className="py-2.5 px-3.5 w-[50%]">Khoản mục thanh toán</th>
                                            <th className="py-2.5 px-2.5 text-center w-[14%]">Số lượng</th>
                                            <th className="py-2.5 px-2.5 text-right w-[18%]">Đơn giá</th>
                                            <th className="py-2.5 px-3.5 text-right w-[18%]">Thành tiền</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {/* 1. TIỀN PHÒNG */}
                                        <tr className="bg-white font-medium hover:bg-slate-50/50">
                                            <td className="py-2.5 px-3.5">
                                                <div className="font-bold text-slate-900">
                                                    Tiền lưu trú phòng: {summary?.room_name || booking.room_name}
                                                </div>
                                                <div className="text-[11px] text-slate-400 tabular-nums">
                                                    {formatDate(summary?.check_in_date || booking.check_in_date)} → {formatDate(summary?.check_out_date || booking.check_out_date)}
                                                </div>
                                            </td>
                                            <td className="py-2.5 px-2.5 text-center font-bold text-slate-700 whitespace-nowrap tabular-nums">
                                                {nightsCount} đêm
                                            </td>
                                            <td className="py-2.5 px-2.5 text-right text-slate-600 whitespace-nowrap tabular-nums">
                                                {formatCurrency(dailyRate)}
                                            </td>
                                            <td className="py-2.5 px-3.5 text-right font-bold text-slate-900 whitespace-nowrap tabular-nums">
                                                {formatCurrency(roomSubtotal)}
                                            </td>
                                        </tr>

                                        {/* 1.1 CHIẾT KHẤU / ƯU ĐÃI KHUYẾN MÃI (NẾU CÓ) */}
                                        {totalDiscount > 0 && (
                                            <tr className="bg-emerald-50/25 hover:bg-emerald-50/40 border-l-2 border-emerald-500">
                                                <td className="py-2.5 px-3.5">
                                                    <div className="font-semibold text-emerald-900 flex items-center gap-1.5 flex-wrap">
                                                        <Tag className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                                        <span>
                                                            Ưu đãi giảm giá {promoCode ? `(${promoCode})` : ''}
                                                        </span>
                                                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[9px] font-bold">
                                                            Khấu trừ
                                                        </span>
                                                    </div>
                                                    <div className="text-[10px] text-emerald-600 mt-0.5 tabular-nums">
                                                        {promoDiscount > 0 && `Mã ưu đãi: -${formatCurrency(promoDiscount)}`}
                                                        {promoDiscount > 0 && membershipDiscount > 0 && ' • '}
                                                        {membershipDiscount > 0 && `Hạng thành viên: -${formatCurrency(membershipDiscount)}`}
                                                    </div>
                                                </td>
                                                <td className="py-2.5 px-2.5 text-center text-emerald-700 font-semibold whitespace-nowrap">
                                                    x1
                                                </td>
                                                <td className="py-2.5 px-2.5 text-right text-emerald-700 font-semibold whitespace-nowrap tabular-nums">
                                                    -{formatCurrency(totalDiscount)}
                                                </td>
                                                <td className="py-2.5 px-3.5 text-right font-bold text-emerald-700 whitespace-nowrap tabular-nums">
                                                    -{formatCurrency(totalDiscount)}
                                                </td>
                                            </tr>
                                        )}

                                        {/* 2. DỊCH VỤ PHÁT SINH */}
                                        {displayExtraServices && displayExtraServices.length > 0 ? (
                                            displayExtraServices.map((svc, idx) => {
                                                const isDamage = svc.service_name?.includes('Bồi thường');
                                                const isCleaning = (svc.service_name || '').toLowerCase().includes('dọn') || (svc.service_name || '').toLowerCase().includes('make-up');
                                                const isZeroPrice = Number(svc.price || 0) === 0 && Number(svc.total_price || 0) === 0;
                                                const isPaid = Boolean(svc.is_paid);
                                                const isServiceRequest = svc.source === 'service_request';
                                                const isUncompleted = isServiceRequest && ['pending', 'in_progress', 'delivering'].includes(svc.status);
                                                const isItemActionLoading = serviceActionLoading === (svc.request_id || svc.id);

                                                return (
                                                    <tr
                                                        key={svc.id || idx}
                                                        className={`${isDamage
                                                                ? 'bg-rose-50/30 hover:bg-rose-50/50 border-l-2 border-rose-400'
                                                                : isUncompleted
                                                                    ? 'bg-amber-50/30 hover:bg-amber-50/50 border-l-2 border-amber-400'
                                                                    : isZeroPrice
                                                                        ? 'bg-slate-50/40 hover:bg-slate-50/70'
                                                                        : 'hover:bg-slate-50/60'
                                                            }`}
                                                    >
                                                        <td className="py-2.5 px-4">
                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                <span className={`font-semibold text-slate-800 inline-flex items-center gap-1.5 ${isDamage ? 'text-rose-900 font-bold' : ''}`}>
                                                                    <span className="shrink-0">
                                                                        {isDamage ? (
                                                                            <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                                                                        ) : isCleaning ? (
                                                                            <Sparkles className="w-3.5 h-3.5 text-sky-500" />
                                                                        ) : isPaid ? (
                                                                            <Package className="w-3.5 h-3.5 text-emerald-500" />
                                                                        ) : (
                                                                            <UtensilsCrossed className="w-3.5 h-3.5 text-amber-500" />
                                                                        )}
                                                                    </span>
                                                                    <span>{svc.service_name}</span>
                                                                </span>
                                                                {isDamage && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            const matchingTicket = (summary?.damage_tickets || []).find(
                                                                                (dt) => (svc.service_name || '').toLowerCase().includes((dt.equipment_name || '').toLowerCase()) || dt.image_before
                                                                            ) || (summary?.damage_tickets || [])[0];
                                                                            if (matchingTicket?.image_before) {
                                                                                setDamagePhotoPreview({
                                                                                    url: resolveImageUrl(matchingTicket.image_before),
                                                                                    title: `Bằng chứng hư hại: ${matchingTicket.equipment_name || svc.service_name}`,
                                                                                    subtitle: `Phiếu #${matchingTicket.ticket_code || ''} • Do Buồng phòng/Kỹ thuật chụp tại hiện trường`
                                                                                });
                                                                            } else {
                                                                                showModalToast('warning', 'Chưa có ảnh đính kèm cho mục bồi thường này.');
                                                                            }
                                                                        }}
                                                                        className="px-2 py-0.5 rounded-md bg-rose-100 hover:bg-rose-200 text-rose-800 text-[10px] font-bold border border-rose-300 inline-flex items-center gap-1 cursor-pointer transition shrink-0 ml-1"
                                                                        title="Xem ảnh bằng chứng hư hại hiện trường"
                                                                    >
                                                                        <Camera className="w-3 h-3 text-rose-600" />
                                                                        <span>Xem ảnh</span>
                                                                    </button>
                                                                )}

                                                                {/* Huy hiệu thanh toán */}
                                                                {isZeroPrice ? (
                                                                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold shrink-0 inline-flex items-center gap-1">
                                                                        <Gift className="w-2.5 h-2.5" />
                                                                        <span>Miễn phí (FOC)</span>
                                                                    </span>
                                                                ) : isPaid ? (
                                                                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold shrink-0 inline-flex items-center gap-1">
                                                                        <CheckCircle2 className="w-2.5 h-2.5" />
                                                                        <span>{svc.source === 'service_request' ? 'Đã thu tiền mặt' : 'Đã trả trước'}</span>
                                                                    </span>
                                                                ) : isCompanyAllInclusive ? (
                                                                    <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[9px] font-bold shrink-0 inline-flex items-center gap-1">
                                                                        <Building2 className="w-2.5 h-2.5" />
                                                                        <span>Công ty chi trả</span>
                                                                    </span>
                                                                ) : (
                                                                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[9px] font-semibold shrink-0">
                                                                        Thu tại quầy
                                                                    </span>
                                                                )}

                                                                {/* Huy hiệu trạng thái phục vụ */}
                                                                {isServiceRequest && (
                                                                    svc.status === 'completed' ? (
                                                                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-300 text-[9px] font-bold shrink-0 inline-flex items-center gap-1">
                                                                            <CheckCircle2 className="w-2.5 h-2.5" />
                                                                            <span>Đã phục vụ</span>
                                                                        </span>
                                                                    ) : svc.status === 'in_progress' || svc.status === 'delivering' ? (
                                                                        <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-300 text-[9px] font-bold shrink-0 inline-flex items-center gap-1">
                                                                            <Car className="w-2.5 h-2.5" />
                                                                            <span>Đang thực hiện</span>
                                                                        </span>
                                                                    ) : (
                                                                        <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-bold animate-pulse shrink-0 inline-flex items-center gap-1">
                                                                            <Clock className="w-2.5 h-2.5" />
                                                                            <span>Chờ phục vụ</span>
                                                                        </span>
                                                                    )
                                                                )}
                                                            </div>

                                                            {/* Dòng thao tác nhanh nếu dịch vụ chưa hoàn thành hoặc chi tiết dọn phòng */}
                                                            <div className="flex items-center justify-between gap-2 mt-1.5 flex-wrap">
                                                                {svc.is_grouped ? (
                                                                    <div className="text-[10px] text-slate-500 font-medium">
                                                                        Đã phục vụ {svc.quantity} lượt trong kỳ lưu trú (Lần gần nhất: {formatDateTime(svc.created_at)})
                                                                    </div>
                                                                ) : svc.created_at ? (
                                                                    <div className="text-[10px] text-slate-400">
                                                                        Thời gian đặt: {formatDateTime(svc.created_at)}
                                                                    </div>
                                                                ) : <div />}

                                                                {isUncompleted && (
                                                                    <div className="flex items-center gap-1.5">
                                                                        <button
                                                                            type="button"
                                                                            disabled={Boolean(serviceActionLoading)}
                                                                            onClick={() => handleQuickUpdateServiceStatus(svc, 'completed')}
                                                                            className="px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] transition cursor-pointer disabled:opacity-50 flex items-center gap-1 shadow-2xs"
                                                                            title="Khách đã sử dụng dịch vụ này, xác nhận hoàn thành để tính vào hóa đơn"
                                                                        >
                                                                            <Check className="w-3 h-3" />
                                                                            <span>{isItemActionLoading ? '...' : 'Đã phục vụ'}</span>
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            disabled={Boolean(serviceActionLoading)}
                                                                            onClick={() => handleQuickUpdateServiceStatus(svc, 'cancelled')}
                                                                            className="px-2 py-0.5 rounded-md bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 font-bold text-[10px] transition cursor-pointer disabled:opacity-50 flex items-center gap-1 shadow-2xs"
                                                                            title="Khách không sử dụng hoặc hủy dịch vụ, hủy yêu cầu và TRỪ tiền khỏi hóa đơn ngay lập tức"
                                                                        >
                                                                            <X className="w-3 h-3" />
                                                                            <span>{isItemActionLoading ? '...' : 'Khách không dùng (Trừ tiền)'}</span>
                                                                        </button>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td className="py-2.5 px-2.5 text-center text-slate-700 font-semibold whitespace-nowrap">
                                                            x{svc.quantity}
                                                        </td>
                                                        <td className="py-2.5 px-2.5 text-right text-slate-600 whitespace-nowrap tabular-nums">
                                                            {formatCurrency(svc.price)}
                                                        </td>
                                                        <td className="py-2.5 px-3.5 text-right font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                                                            {formatCurrency(svc.total_price)}
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                        ) : (
                                            <tr className="bg-white">
                                                <td colSpan={4} className="py-3 px-4 text-center text-slate-400 italic text-[11px]">
                                                    Không phát sinh dịch vụ ăn uống, spa hoặc phụ phí tại phòng.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        {/* KHỐI HÓA ĐƠN VAT DOANH NGHIỆP / CÔNG TY */}
                        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                            <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <Building2 className="w-4 h-4 text-slate-700 shrink-0" />
                                    <div className="min-w-0">
                                        <span className="text-xs font-bold text-slate-900 block">Yêu cầu xuất Hóa đơn GTGT (VAT) Doanh nghiệp</span>
                                        <span className="text-[10.5px] text-slate-500">Dành cho khách đi công tác, đoàn công ty cần hóa đơn đỏ hợp lệ</span>
                                    </div>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={isCompanyInvoice}
                                    onChange={(e) => setIsCompanyInvoice(e.target.checked)}
                                    className="w-4 h-4 text-slate-900 rounded-md focus:ring-slate-900 cursor-pointer shrink-0"
                                />
                            </label>

                            {isCompanyInvoice && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-200 animate-in fade-in duration-200">
                                    <div className="space-y-1 sm:col-span-2">
                                        <label className="text-[10px] font-bold text-slate-600 uppercase">Tên Doanh Nghiệp / Công ty *</label>
                                        <input
                                            type="text"
                                            placeholder="VD: Công ty Cổ phần FPT"
                                            value={companyName}
                                            onChange={(e) => setCompanyName(e.target.value)}
                                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-600 uppercase">Mã số thuế (MST) *</label>
                                        <input
                                            type="text"
                                            placeholder="VD: 0101248141"
                                            value={companyTaxCode}
                                            onChange={(e) => setCompanyTaxCode(e.target.value)}
                                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 font-mono focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-600 uppercase">Email nhận HĐĐT</label>
                                        <input
                                            type="email"
                                            placeholder="ketoan@company.com"
                                            value={invoiceRecipientEmail}
                                            onChange={(e) => setInvoiceRecipientEmail(e.target.value)}
                                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-1 sm:col-span-2">
                                        <label className="text-[10px] font-bold text-slate-600 uppercase">Địa chỉ đăng ký kinh doanh</label>
                                        <input
                                            type="text"
                                            placeholder="Địa chỉ ghi trên giấy phép ĐKKD"
                                            value={companyAddress}
                                            onChange={(e) => setCompanyAddress(e.target.value)}
                                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-700"
                                        />
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* GHI CHÚ NỘI BỘ KHI CHECK-OUT */}
                        <div className="space-y-1.5">
                            <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center justify-between">
                                <span className="inline-flex items-center gap-1.5">
                                    <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                    <span>Ghi chú trả phòng (Lễ tân)</span>
                                </span>
                                <span className="text-[10px] text-slate-400 font-normal normal-case">Không bắt buộc</span>
                            </label>
                            <input
                                type="text"
                                placeholder="VD: Khách đã bàn giao thẻ phòng, đồ đạc đầy đủ, hài lòng với dịch vụ..."
                                value={checkoutNote}
                                onChange={(e) => setCheckoutNote(e.target.value)}
                                disabled={isSubmitting}
                                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-700 transition"
                            />
                        </div>
                            </div>

                            {/* ================================================================= */}
                            {/* CỘT PHẢI (5/12): TÓM TẮT THANH TOÁN & THU TIỀN PHÁT SINH          */}
                            {/* ================================================================= */}
                            <div className="shrink-0 lg:shrink lg:flex-[5] lg:min-w-0 lg:min-h-0 lg:overflow-y-auto lg:pl-1 space-y-3">
                                {/* 1. THẺ TÓM TẮT THANH TOÁN (5–6 DÒNG CỐT LÕI) */}
                                <div className="p-4 rounded-2xl border border-slate-200 bg-white shadow-xs space-y-2.5">
                                    <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                                        <h3 className="text-[13px] font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                                            <ReceiptText className="w-4 h-4 text-slate-700 shrink-0" />
                                            <span>Tóm Tắt Thanh Toán</span>
                                        </h3>
                                        {currentRemainingBalance > 0 ? (
                                            <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold text-[10px] border border-rose-200 whitespace-nowrap">
                                                Cần thanh toán thêm
                                            </span>
                                        ) : (
                                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px] border border-emerald-200 whitespace-nowrap">
                                                Đã tất toán đủ
                                            </span>
                                        )}
                                    </div>

                                    <div className="space-y-2 text-xs tabular-nums">
                                        {/* Dòng 1: Tiền phòng */}
                                        <div className="flex items-center justify-between gap-2 text-slate-700">
                                            <span className="font-medium">Tiền phòng ({nightsCount} đêm)</span>
                                            <span className="font-bold text-slate-900 whitespace-nowrap">
                                                {formatCurrency(totalDiscount > 0 ? roomSubtotal : roomCharge)}
                                            </span>
                                        </div>

                                        {/* Dòng 2: Khấu trừ ưu đãi (nếu có) */}
                                        {totalDiscount > 0 && (
                                            <div className="flex items-center justify-between gap-2 text-emerald-700">
                                                <span className="font-medium flex items-center gap-1.5 flex-wrap">
                                                    <span>Khấu trừ ưu đãi</span>
                                                    {promoCode && (
                                                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 font-mono text-[10px] font-bold text-emerald-800">
                                                            {promoCode}
                                                        </span>
                                                    )}
                                                </span>
                                                <span className="font-bold whitespace-nowrap">
                                                    -{formatCurrency(totalDiscount)}
                                                </span>
                                            </div>
                                        )}

                                        {/* Dòng 3: Dịch vụ & bồi thường phát sinh */}
                                        <div className="space-y-0.5">
                                            <div className="flex items-center justify-between gap-2 text-slate-700">
                                                <span className="font-medium">Dịch vụ &amp; bồi thường phát sinh</span>
                                                <span className="font-bold text-slate-900 whitespace-nowrap">
                                                    {formatCurrency(serviceCharge)}
                                                </span>
                                            </div>
                                            {(Number(summary?.prepaid_services_total || 0) > 0 || Number(summary?.unpaid_services_total || 0) > 0) && (
                                                <div className="text-[11px] text-slate-400">
                                                    Đã thu trước: {formatCurrency(summary?.prepaid_services_total || 0)} · Cần thu: {formatCurrency(summary?.unpaid_services_total || 0)}
                                                </div>
                                            )}
                                        </div>

                                        {/* Dòng 4: Phụ thu trả phòng muộn (chỉ hiện khi bật checkbox) */}
                                        {lateChargeAmount > 0 && (
                                            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200/80 text-amber-900">
                                                <span className="font-semibold flex items-center gap-1.5 min-w-0">
                                                    <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                                    <span className="truncate">Phụ thu trả phòng muộn (+{lateCheckOutInfo?.percent}%)</span>
                                                </span>
                                                <span className="font-bold text-amber-800 whitespace-nowrap shrink-0">
                                                    +{formatCurrency(lateChargeAmount)}
                                                </span>
                                            </div>
                                        )}

                                        {/* Dòng khấu trừ Master-Billing (nếu là phòng thuộc đoàn) */}
                                        {isGroupRoom && (
                                            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-indigo-50/70 border border-indigo-200/70 text-indigo-900">
                                                <span className="font-semibold flex items-center gap-1.5 min-w-0">
                                                    <Building2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                                    <span className="truncate">
                                                        {isCompanyAllInclusive
                                                            ? `Công ty chi trả toàn bộ (#${groupBookingCode})`
                                                            : `Chuyển về HĐ đoàn #${groupBookingCode}`}
                                                    </span>
                                                </span>
                                                <span className="font-bold text-indigo-800 whitespace-nowrap shrink-0">
                                                    -{formatCurrency(isCompanyAllInclusive ? (totalAmount + lateChargeAmount - paidAmount) : roomCharge)}
                                                </span>
                                            </div>
                                        )}

                                        {/* Dòng 5: Đã thanh toán trước đó */}
                                        {(paidAmount > 0 || isDebtPaid) && (
                                            <div className="flex items-center justify-between gap-2 text-emerald-700 pt-1 border-t border-slate-100">
                                                <span className="font-semibold flex items-center gap-1.5">
                                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                                    <span>Đã thanh toán trước đó</span>
                                                </span>
                                                <span className="font-bold whitespace-nowrap">
                                                    -{formatCurrency(paidAmount + (isDebtPaid ? initialRemainingBalance : 0))}
                                                </span>
                                            </div>
                                        )}

                                        {/* Đường kẻ đậm + SỐ TIỀN CẦN THANH TOÁN THÊM */}
                                        <div className="pt-2 my-2 border-t-2 border-slate-200 flex items-baseline justify-between gap-3">
                                            <span className="text-[11px] font-extrabold text-slate-900 uppercase tracking-wide leading-snug">
                                                {isGroupRoom
                                                    ? 'Cần thu khách tại quầy'
                                                    : currentRemainingBalance > 0
                                                        ? 'Số tiền cần thanh toán thêm'
                                                        : 'Số tiền còn lại'}
                                            </span>
                                            <div className="text-right shrink-0">
                                                <span
                                                    className={`text-xl font-black whitespace-nowrap tabular-nums ${
                                                        currentRemainingBalance > 0 ? 'text-rose-600' : 'text-emerald-700'
                                                    }`}
                                                >
                                                    {formatCurrency(currentRemainingBalance)}
                                                </span>
                                                {currentRemainingBalance <= 0 && (
                                                    <span className="block text-[10px] font-bold text-emerald-600">
                                                        {isGroupRoom
                                                            ? (isCompanyAllInclusive ? 'Công ty chi trả toàn bộ' : 'HĐ đoàn đã bảo lãnh')
                                                            : 'Đã thanh toán đủ'}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* 2. THẺ THU TIỀN PHÁT SINH (VIETQR / POS / TIỀN MẶT) */}
                                {currentRemainingBalance > 0 ? (
                                    <div className="p-3.5 rounded-2xl border border-slate-200 bg-white shadow-xs space-y-2.5 animate-in fade-in duration-200">
                                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <CreditCard className="w-4 h-4 text-slate-700 shrink-0" />
                                                <h4 className="font-bold text-slate-900 text-[13px] truncate">
                                                    Thu tiền phát sinh
                                                </h4>
                                            </div>
                                            <span className="text-sm font-black text-rose-600 whitespace-nowrap shrink-0 tabular-nums">
                                                {formatCurrency(currentRemainingBalance)}
                                            </span>
                                        </div>

                                        {/* Lựa chọn 3 phương thức thanh toán gọn 1 hàng */}
                                        <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
                                            <button
                                                type="button"
                                                onClick={() => setPaymentMethod('bank_transfer')}
                                                className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                                                    paymentMethod === 'bank_transfer'
                                                        ? 'bg-white text-slate-900 shadow-xs'
                                                        : 'text-slate-600 hover:text-slate-900'
                                                }`}
                                            >
                                                <QrCode className="w-3.5 h-3.5 shrink-0" />
                                                <span>VietQR</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setPaymentMethod('credit_card')}
                                                className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                                                    paymentMethod === 'credit_card'
                                                        ? 'bg-white text-purple-700 shadow-xs'
                                                        : 'text-slate-600 hover:text-slate-900'
                                                }`}
                                            >
                                                <CreditCard className="w-3.5 h-3.5 shrink-0" />
                                                <span>Thẻ POS</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setPaymentMethod('cash')}
                                                className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                                                    paymentMethod === 'cash'
                                                        ? 'bg-white text-emerald-700 shadow-xs'
                                                        : 'text-slate-600 hover:text-slate-900'
                                                }`}
                                            >
                                                <Banknote className="w-3.5 h-3.5 shrink-0" />
                                                <span>Tiền mặt</span>
                                            </button>
                                        </div>

                                        {/* FORM THANH TOÁN VIETQR (BỐ CỤC NGANG GỌN GÀNG) */}
                                        {paymentMethod === 'bank_transfer' && (
                                            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-2.5">
                                                <div className="flex flex-col sm:flex-row items-center sm:items-stretch gap-3 bg-white p-2.5 rounded-xl border border-slate-200/80">
                                                    {/* Mã QR thuần sắc nét bên trái (bấm để phóng to) */}
                                                    <button
                                                        type="button"
                                                        onClick={() => qrUrl && setShowQrLightbox(true)}
                                                        disabled={!qrUrl}
                                                        title="Bấm để phóng to mã VietQR"
                                                        className="group relative w-[164px] h-[164px] p-1.5 bg-white rounded-xl border border-slate-200 hover:border-sky-400 shrink-0 flex items-center justify-center cursor-pointer transition shadow-2xs"
                                                    >
                                                        {qrUrl ? (
                                                            <>
                                                                <img
                                                                    src={qrUrl}
                                                                    alt={`VietQR thanh toán ${formatCurrency(currentRemainingBalance)}`}
                                                                    className="w-full h-full object-contain rounded-md"
                                                                />
                                                                <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-slate-900/75 text-white text-[10px] font-medium inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
                                                                    <ZoomIn className="w-3 h-3" />
                                                                    <span>Phóng to</span>
                                                                </span>
                                                            </>
                                                        ) : (
                                                            <div className="text-[11px] text-slate-400 text-center">Đang nạp QR...</div>
                                                        )}
                                                    </button>

                                                    {/* Thông tin chuyển khoản bên phải */}
                                                    <div className="flex-1 min-w-0 w-full flex flex-col justify-between gap-1.5 text-[11.5px]">
                                                        <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-1">
                                                            <span className="text-slate-500 shrink-0">Ngân hàng</span>
                                                            <strong className="text-slate-900 text-right leading-snug">
                                                                {getBankNameFromBin(bankConfig.bank_bin)}
                                                            </strong>
                                                        </div>
                                                        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1">
                                                            <span className="text-slate-500 shrink-0">Số TK</span>
                                                            <div className="flex items-center gap-1 min-w-0">
                                                                <strong className="font-mono text-slate-900 tabular-nums truncate">
                                                                    {bankConfig.account_no}
                                                                </strong>
                                                                <button
                                                                    type="button"
                                                                    onClick={handleCopyAccountNo}
                                                                    className="p-0.5 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer shrink-0"
                                                                    title={copiedAccountNo ? 'Đã sao chép số tài khoản' : 'Sao chép số tài khoản'}
                                                                >
                                                                    {copiedAccountNo ? (
                                                                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                                                                    ) : (
                                                                        <Copy className="w-3.5 h-3.5" />
                                                                    )}
                                                                </button>
                                                            </div>
                                                        </div>
                                                        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1">
                                                            <span className="text-slate-500 shrink-0">Chủ TK</span>
                                                            <strong className="text-slate-900 text-right truncate">
                                                                {bankConfig.account_name}
                                                            </strong>
                                                        </div>
                                                        <div className="flex items-baseline justify-between gap-2">
                                                            <span className="font-semibold text-slate-700 shrink-0">Số tiền</span>
                                                            <strong className="text-sm text-rose-600 font-black whitespace-nowrap tabular-nums">
                                                                {formatCurrency(currentRemainingBalance)}
                                                            </strong>
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Nút xác nhận đã nhận VietQR */}
                                                <button
                                                    type="button"
                                                    disabled={isProcessingDebtPayment}
                                                    onClick={handleConfirmDebtPayment}
                                                    className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
                                                >
                                                    {isProcessingDebtPayment ? (
                                                        <>
                                                            <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                                                            <span>Đang xác nhận thanh toán...</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <CheckCircle2 className="w-4 h-4 text-white shrink-0" />
                                                            <span>Xác nhận Đã nhận {formatCurrency(currentRemainingBalance)} qua VietQR</span>
                                                        </>
                                                    )}
                                                </button>
                                            </div>
                                        )}

                                        {/* FORM THU TIỀN MẶT */}
                                        {paymentMethod === 'cash' && (
                                            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                                                <div className="space-y-1">
                                                    <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                                                        <Banknote className="w-4 h-4 text-emerald-600 shrink-0" />
                                                        <span>Thu tiền mặt tại quầy lễ tân</span>
                                                    </div>
                                                    <p className="text-[11.5px] text-slate-600 leading-relaxed">
                                                        Lễ tân nhận trực tiếp số tiền <strong className="text-rose-600 tabular-nums whitespace-nowrap">{formatCurrency(currentRemainingBalance)}</strong> từ khách hàng trước khi xác nhận hoàn tất.
                                                    </p>
                                                </div>

                                                <button
                                                    type="button"
                                                    disabled={isProcessingDebtPayment}
                                                    onClick={handleConfirmDebtPayment}
                                                    className="w-full px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
                                                >
                                                    {isProcessingDebtPayment ? (
                                                        <>
                                                            <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                                                            <span>Đang ghi nhận...</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Banknote className="w-4 h-4 shrink-0" />
                                                            <span>Xác nhận Đã thu {formatCurrency(currentRemainingBalance)} tiền mặt</span>
                                                        </>
                                                    )}
                                                </button>
                                            </div>
                                        )}

                                        {/* FORM QUẸT THẺ POS */}
                                        {paymentMethod === 'credit_card' && (
                                            <div className="p-3.5 bg-purple-50/50 rounded-2xl border border-purple-200 space-y-3">
                                                <div className="space-y-1">
                                                    <div className="font-bold text-purple-950 text-xs flex items-center gap-1.5">
                                                        <CreditCard className="w-4 h-4 text-purple-600 shrink-0" />
                                                        <span>Quẹt thẻ qua máy POS tại quầy</span>
                                                    </div>
                                                    <p className="text-[11.5px] text-purple-900/80 leading-relaxed">
                                                        Vui lòng quẹt thẻ Visa/Mastercard/ATM số tiền <strong className="text-rose-600 tabular-nums whitespace-nowrap">{formatCurrency(currentRemainingBalance)}</strong> trên máy POS và giữ liên hóa đơn trước khi xác nhận.
                                                    </p>
                                                </div>

                                                <button
                                                    type="button"
                                                    disabled={isProcessingDebtPayment}
                                                    onClick={handleConfirmDebtPayment}
                                                    className="w-full px-4 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
                                                >
                                                    {isProcessingDebtPayment ? (
                                                        <>
                                                            <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                                                            <span>Đang ghi nhận...</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <CreditCard className="w-4 h-4 shrink-0" />
                                                            <span>Xác nhận Đã quẹt thẻ POS {formatCurrency(currentRemainingBalance)}</span>
                                                        </>
                                                    )}
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    /* TRƯỜNG HỢP B: remaining_balance <= 0 */
                                    isGroupRoom ? (
                                        <div className="p-4 bg-indigo-50/50 border border-indigo-200/80 rounded-2xl text-xs text-slate-800 space-y-2 animate-in fade-in duration-200">
                                            <div className="flex items-start gap-3">
                                                <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0 shadow-xs">
                                                    <Building2 className="w-4.5 h-4.5 text-indigo-400" />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <strong className="text-[13px] text-slate-900 block leading-snug">
                                                        {isCompanyAllInclusive
                                                            ? 'Công ty chi trả toàn bộ (HĐ đoàn)'
                                                            : 'Tiền phòng chuyển về HĐ Đoàn'}
                                                    </strong>
                                                    <span className="text-[11px] text-slate-600 leading-relaxed block mt-0.5">
                                                        {isCompanyAllInclusive
                                                            ? `Toàn bộ tiền phòng và phụ phí dịch vụ/minibar đã kết chuyển vào hóa đơn tổng của doanh nghiệp (#${groupBookingCode}).`
                                                            : `Tiền phòng đã kết chuyển vào hóa đơn tổng của doanh nghiệp (#${groupBookingCode}). Khách không phát sinh khoản thu thêm.`}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="p-4 bg-emerald-50/60 border border-emerald-200/80 rounded-2xl text-xs text-slate-800 animate-in fade-in duration-200">
                                            <div className="flex items-start gap-3">
                                                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                                                    <CheckCircle2 className="w-5 h-5 text-white" />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <strong className="text-[13px] text-emerald-950 block leading-snug">
                                                        Đã thanh toán đủ 100%
                                                    </strong>
                                                    <span className="text-[11px] text-emerald-900/80 leading-relaxed block mt-0.5">
                                                        Toàn bộ tiền phòng và phụ phí dịch vụ đã được tất toán. Không phát sinh khoản cần thu thêm tại quầy.
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    )
                                )}
                            </div>
                        </>
                )}
                </div>

                {/* ========================================================================= */}
                {/* 3. STICKY FOOTER (ACTION BAR)                                             */}
                {/* ========================================================================= */}
                {!completedInvoice && !isLoading && !error && (
                    <div className="px-4 py-3.5 sm:px-6 bg-slate-50 border-t border-slate-200/90 shrink-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="text-xs">
                            {!isPaymentSettled ? (
                                <span className="text-rose-600 font-semibold flex items-center gap-1.5">
                                    <Lock className="w-4 h-4 text-rose-500 shrink-0" />
                                    <span>
                                        Cần thanh toán thêm <strong className="font-extrabold tabular-nums whitespace-nowrap">{formatCurrency(currentRemainingBalance)}</strong> để hoàn tất Check-out
                                    </span>
                                </span>
                            ) : (
                                <span className="text-emerald-700 font-bold flex items-center gap-1.5">
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                    <span>Folio đã cân bằng • Sẵn sàng hoàn tất Check-out</span>
                                </span>
                            )}
                        </div>

                        <div className="flex items-center justify-end gap-2.5 shrink-0">
                            <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={onClose}
                                className="px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs rounded-xl border border-slate-200 transition cursor-pointer disabled:opacity-50"
                            >
                                Hủy bỏ
                            </button>

                            <button
                                type="button"
                                disabled={isSubmitting || !isPaymentSettled}
                                onClick={handleConfirmCheckOut}
                                className={`px-5 py-2.5 font-bold text-xs rounded-xl shadow-xs transition flex items-center gap-2 cursor-pointer active:scale-95 text-white ${
                                    !isPaymentSettled
                                        ? 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                                }`}
                                title={!isPaymentSettled ? 'Vui lòng hoàn tất thanh toán số tiền còn thiếu trước khi Check-out.' : 'Nhấn để hoàn tất Check-out và trả phòng'}
                            >
                                {isSubmitting ? (
                                    <>
                                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                                        <span>Đang xử lý Check-out...</span>
                                    </>
                                ) : (
                                    <>
                                        {isPaymentSettled ? <CheckCircle2 className="w-4 h-4 text-white" /> : <Lock className="w-4 h-4 text-slate-400" />}
                                        <span>Hoàn Tất Check-out & Trả Phòng</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                )}

                {/* ========================================================================= */}
                {/* MODAL THÔNG BÁO XÁC NHẬN MÀU TRẮNG GIỮA MÀN HÌNH (THAY THẾ WINDOW.CONFIRM) */}
                {/* ========================================================================= */}
                {confirmDialog.isOpen && (
                    <div
                        className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200"
                        onClick={(e) => {
                            if (e.target === e.currentTarget) closeConfirm();
                        }}
                    >
                        <div className="bg-white rounded-2xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-slate-100 text-center animate-in zoom-in-95 duration-200 space-y-4">
                            {/* ICON TRÒN / BO GÓC NỔI BẬT */}
                            <div
                                className="mx-auto w-16 h-16 rounded-2xl flex items-center justify-center text-3xl shadow-xs border"
                                style={{
                                    backgroundColor:
                                        confirmDialog.confirmType === 'emerald'
                                            ? '#ecfdf5'
                                            : confirmDialog.confirmType === 'amber'
                                            ? '#fffbeb'
                                            : confirmDialog.confirmType === 'rose'
                                            ? '#fff1f2'
                                            : '#eef2ff',
                                    borderColor:
                                        confirmDialog.confirmType === 'emerald'
                                            ? '#a7f3d0'
                                            : confirmDialog.confirmType === 'amber'
                                            ? '#fde68a'
                                            : confirmDialog.confirmType === 'rose'
                                            ? '#fecdd3'
                                            : '#c7d2fe',
                                }}
                            >
                                {renderConfirmIcon(confirmDialog.icon, confirmDialog.confirmType)}
                            </div>

                            {/* TIÊU ĐỀ & NỘI DUNG */}
                            <div className="space-y-2">
                                <h3 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                                    {confirmDialog.title}
                                </h3>
                                {confirmDialog.message && (
                                    <p className="text-xs sm:text-sm font-semibold text-slate-700 leading-snug">
                                        {confirmDialog.message}
                                    </p>
                                )}
                                {confirmDialog.bullets && confirmDialog.bullets.length > 0 && (
                                    <div className="p-3.5 bg-slate-50/90 rounded-2xl border border-slate-200/80 text-xs text-slate-700 text-left space-y-2 shadow-2xs">
                                        {confirmDialog.bullets.map((b, idx) => (
                                            <div key={idx} className="flex items-start gap-2.5">
                                                <span className="text-amber-500 font-bold shrink-0 mt-0.5">•</span>
                                                <span className="font-medium text-slate-800 leading-relaxed">{b}</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                                {confirmDialog.detail && (
                                    <p className="text-xs text-slate-500 font-medium italic pt-1">
                                        {confirmDialog.detail}
                                    </p>
                                )}
                            </div>

                            {/* NÚT THAO TÁC: HUỶ VÀ ĐỒNG Ý */}
                            <div className="grid grid-cols-2 gap-3 pt-2">
                                <button
                                    type="button"
                                    onClick={closeConfirm}
                                    className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer active:scale-95 text-center justify-center"
                                >
                                    {confirmDialog.cancelText || 'Huỷ'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (typeof confirmDialog.onConfirm === 'function') {
                                            confirmDialog.onConfirm();
                                        }
                                    }}
                                    className={`w-full py-2.5 px-4 rounded-xl text-white font-extrabold text-xs transition shadow-md cursor-pointer active:scale-95 flex items-center justify-center gap-1.5 ${
                                        confirmDialog.confirmType === 'emerald'
                                            ? 'bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 shadow-emerald-600/20'
                                            : confirmDialog.confirmType === 'rose'
                                            ? 'bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 shadow-rose-600/20'
                                            : 'bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 shadow-amber-500/20'
                                    }`}
                                >
                                    {confirmDialog.confirmText || 'Xác nhận'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

            </div>
        </div>

            {/* Modal Phóng to Mã VietQR để khách quét dễ dàng từ xa */}
            {showQrLightbox && qrUrl && (
                <div
                    className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs animate-in fade-in duration-150"
                    onClick={() => setShowQrLightbox(false)}
                >
                    <div
                        className="relative w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 border border-sky-200/80 flex items-center justify-center">
                                    <QrCode className="w-4 h-4" />
                                </div>
                                <div>
                                    <h4 className="text-sm font-bold text-slate-900">Quét mã VietQR thanh toán</h4>
                                    <p className="text-[11px] text-slate-500">{getBankNameFromBin(bankConfig.bank_bin)}</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowQrLightbox(false)}
                                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition cursor-pointer"
                                title="Đóng"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="p-5 flex flex-col items-center gap-3.5">
                            <div className="w-[290px] h-[290px] sm:w-[310px] sm:h-[310px] p-3 bg-white rounded-2xl border-2 border-slate-200 shadow-xs flex items-center justify-center">
                                <img
                                    src={qrUrl}
                                    alt={`VietQR phóng to ${formatCurrency(currentRemainingBalance)}`}
                                    className="w-full h-full object-contain"
                                />
                            </div>
                            <div className="w-full bg-slate-50 rounded-xl border border-slate-200/80 p-3 space-y-1.5 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-slate-500">Số tài khoản</span>
                                    <strong className="font-mono text-slate-900 tabular-nums">{bankConfig.account_no}</strong>
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-slate-500">Chủ tài khoản</span>
                                    <strong className="text-slate-900">{bankConfig.account_name}</strong>
                                </div>
                                <div className="flex items-baseline justify-between gap-2 pt-1.5 border-t border-slate-200/80">
                                    <span className="font-semibold text-slate-700">Số tiền cần quét</span>
                                    <strong className="text-lg font-black text-rose-600 tabular-nums whitespace-nowrap">
                                        {formatCurrency(currentRemainingBalance)}
                                    </strong>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal Phóng to Mã VietQR để khách quét nhanh */}
            {isQrZoomed && qrUrl && (
                <div
                    className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs animate-in fade-in duration-150"
                    onClick={() => setIsQrZoomed(false)}
                >
                    <div
                        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm p-5 space-y-4 text-center"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between gap-2">
                            <div className="text-left">
                                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                                    <QrCode className="w-4 h-4 text-sky-600" />
                                    <span>Quét mã VietQR thanh toán</span>
                                </h4>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    {getBankNameFromBin(bankConfig.bank_bin)} • {bankConfig.account_no}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsQrZoomed(false)}
                                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition cursor-pointer shrink-0"
                                title="Đóng"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="p-3 bg-white rounded-2xl border-2 border-slate-200 inline-flex items-center justify-center mx-auto">
                            <img
                                src={qrUrl}
                                alt={`VietQR thanh toán ${formatCurrency(currentRemainingBalance)}`}
                                className="w-[270px] h-[270px] sm:w-[300px] sm:h-[300px] object-contain"
                            />
                        </div>

                        <div className="bg-slate-50 rounded-xl border border-slate-200/80 px-4 py-2.5 space-y-1">
                            <div className="text-xs text-slate-500">{bankConfig.account_name}</div>
                            <div className="text-xl font-black text-rose-600 tabular-nums">
                                {formatCurrency(currentRemainingBalance)}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                                ND: Thanh toan checkout {summary?.booking_code || booking.booking_code || `BK-${booking.id}`}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal Phóng to Ảnh Hư hại Đối soát (Lightbox) */}
            {damagePhotoPreview && (
                <div
                    className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-fadeIn"
                    onClick={() => setDamagePhotoPreview(null)}
                >
                    <div
                        className="relative max-w-3xl w-full bg-slate-900 rounded-2xl overflow-hidden shadow-2xl border border-slate-800 flex flex-col max-h-[90vh]"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="p-4 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-white">
                            <div>
                                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                                    <Camera className="w-4 h-4 text-rose-400" />
                                    <span>{damagePhotoPreview.title}</span>
                                </h4>
                                {damagePhotoPreview.subtitle && (
                                    <p className="text-xs text-slate-400 mt-0.5">{damagePhotoPreview.subtitle}</p>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => setDamagePhotoPreview(null)}
                                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition cursor-pointer font-bold text-sm"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        <div className="flex-1 bg-black flex items-center justify-center p-3 overflow-hidden">
                            <img
                                src={damagePhotoPreview.url}
                                alt={damagePhotoPreview.title}
                                className="max-h-[68vh] w-auto max-w-full object-contain rounded-xl"
                            />
                        </div>
                        <div className="p-3 bg-slate-900 text-center border-t border-slate-800 flex items-center justify-between px-6">
                            <span className="text-xs text-slate-400">Bằng chứng hiện trường lưu trên hệ thống PMS</span>
                            <a
                                href={damagePhotoPreview.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-amber-400 hover:text-amber-300 font-semibold underline"
                            >
                                Mở ảnh gốc trong tab mới ↗
                            </a>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
