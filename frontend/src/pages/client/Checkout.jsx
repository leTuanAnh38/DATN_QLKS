import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate, useLocation, Link, useSearchParams } from 'react-router-dom';
import { roomService } from '../../services/roomService';
import { bookingService } from '../../services/bookingService';
import { hotelService } from '../../services/hotelService';
import { authService } from '../../services/authService';
import { useAuth } from '../../store/authStore';
import {
    formatLocalDateTimeInput,
    getDefaultTransportPickupTime,
    validateScheduledDateTime
} from '../../utils/scheduleValidation';
import Navbar from '../../components/layout/Navbar';
import Footer from '../../components/layout/Footer';
import PaymentModal, { PaymentSection } from '../../components/common/PaymentModal';
import {
    OrderSummarySidebar,
    BookingConfirmationModal,
    BookingSuccessModal
} from '../../components/client/checkout';
import { useHotelSettings } from '../../store/hotelSettingStore';
import api from '../../services/api';
import { formatDateToInput, getNextDayString } from '../../utils/formatters';
import {
    CalendarDays,
    User,
    Users,
    Building2,
    CreditCard,
    Tag,
    FileText,
    Plus,
    Trash2,
    CheckCircle2,
    ShieldCheck,
    BedDouble,
    BellRing,
    Gift,
    ArrowRight,
    PhoneCall,
    AlertCircle,
    Clock,
    IdCard,
    Copy,
    Check,
    ChevronRight,
    ChevronDown,
    ChevronUp,
    Info,
    Maximize2,
    Car,
    Star,
    Lightbulb,
    X
} from 'lucide-react';

// Hàm tiện ích format ngày hiển thị tiếng Việt (VD: 05/10/2026)
const formatDateDisplay = (dateStr) => {
    if (!dateStr) return '';
    try {
        const parts = dateStr.split('-');
        if (parts.length === 3) {
            return `${parts[2]}/${parts[1]}/${parts[0]}`;
        }
    } catch {
        return dateStr;
    }
    return dateStr;
};

export default function Checkout() {
    const { id } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { user, isAuthenticated } = useAuth();
    const { settings } = useHotelSettings();
    const starCount = settings?.stars || 3;

    // 1. Quản lý State Dữ liệu Phòng
    const [room, setRoom] = useState(null);
    const [loadingRoom, setLoadingRoom] = useState(true);
    const [roomError, setRoomError] = useState(null);
    const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
    const errorBannerRef = useRef(null);

    // 2. State Ngày Check-in & Check-out
    const [searchParams] = useSearchParams();
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const todayStr = formatDateToInput(today);
    const tomorrowStr = formatDateToInput(tomorrow);

    // Lấy ngày truyền từ trang trước (qua location.state hoặc URL searchParams) hoặc mặc định là Hôm nay -> Ngày mai
    const incomingCheckIn = location.state?.checkInDate || searchParams.get('checkIn');
    const incomingCheckOut = location.state?.checkOutDate || searchParams.get('checkOut');

    const defaultCheckIn = (incomingCheckIn && typeof incomingCheckIn === 'string' && incomingCheckIn.trim() !== '')
        ? incomingCheckIn.trim()
        : todayStr;
    const defaultCheckOut = (incomingCheckOut && typeof incomingCheckOut === 'string' && incomingCheckOut.trim() !== '')
        ? incomingCheckOut.trim()
        : tomorrowStr;

    const [checkInDate, setCheckInDate] = useState(defaultCheckIn);
    const [checkOutDate, setCheckOutDate] = useState(defaultCheckOut);
    const [nights, setNights] = useState(1);

    // 3. State Thông tin khách đặt phòng & Doanh nghiệp
    const [customerType, setCustomerType] = useState('MEMBER'); // 'MEMBER' | 'CORPORATE'
    const [companyName, setCompanyName] = useState('');
    const [companyTaxCode, setCompanyTaxCode] = useState('');
    const [companyAddress, setCompanyAddress] = useState('');
    const [invoiceEmail, setInvoiceEmail] = useState('');
    const [taxCodeError, setTaxCodeError] = useState('');
    const [isBookerTheGuest, setIsBookerTheGuest] = useState(true);
    const [actualGuests, setActualGuests] = useState([
        { full_name: '', id_type: 'CCCD', identity_card: '', phone_number: '', is_primary: true }
    ]);

    const [guestName, setGuestName] = useState('');
    const [guestPhone, setGuestPhone] = useState('');
    const [guestEmail, setGuestEmail] = useState('');
    const [identityCard, setIdentityCard] = useState('');
    const [guestCount, setGuestCount] = useState(location.state?.guestCount || 2);
    const [note, setNote] = useState('');
    const [paymentMethod, setPaymentMethod] = useState('reception'); // 'reception' | 'vietqr' | 'card'

    // Helper kiểm tra định dạng Mã số thuế Việt Nam (10 số doanh nghiệp hoặc 13 số chi nhánh)
    const validateTaxCode = (code) => {
        const clean = (code || '').trim();
        if (!clean) return 'Vui lòng nhập mã số thuế';
        const mstRegex = /^(\d{10}|\d{13}|\d{10}-\d{3})$/;
        if (!mstRegex.test(clean)) {
            return 'MST không hợp lệ. Chuẩn MST Việt Nam gồm 10 số (công ty mẹ) hoặc 13 số / 10-3 số (chi nhánh).';
        }
        return '';
    };

    // Chuyển đổi tab Khách cá nhân / Doanh nghiệp & tự động dọn sạch dữ liệu thừa
    const handleSwitchCustomerType = (type) => {
        if (type === 'CORPORATE' && !isAuthenticated) {
            setBookingError('Quý khách vui lòng đăng nhập tài khoản để đặt phòng theo diện Doanh nghiệp / Tổ chức.');
            return;
        }
        setCustomerType(type);
        setBookingError('');
        if (type === 'MEMBER') {
            // Tự động xóa/reset các trường company_* về rỗng để tránh gửi nhầm dữ liệu rác lên Backend
            setCompanyName('');
            setCompanyTaxCode('');
            setCompanyAddress('');
            setInvoiceEmail('');
            setTaxCodeError('');
            setIsBookerTheGuest(true);
        }
    };

    // 4. State Mã khuyến mãi (Promo Code)
    const [promoInput, setPromoInput] = useState('');
    const [appliedPromo, setAppliedPromo] = useState(null); // { code, discount_amount, message }
    const [promoError, setPromoError] = useState('');
    const [isApplyingPromo, setIsApplyingPromo] = useState(false);

    // 5. State Dịch vụ tiện ích gợi ý đi kèm (Upselling Add-on Services)
    const [servicesList, setServicesList] = useState([]);
    const [loadingServices, setLoadingServices] = useState(false);
    const [selectedServices, setSelectedServices] = useState({}); // { [serviceId]: quantity }
    const [serviceFilter, setServiceFilter] = useState('all');
    const [isExpandedServices, setIsExpandedServices] = useState(false);
    const [transportAddon, setTransportAddon] = useState({
        trip_type: 'pickup',
        flight_code: '',
        pickup_location: 'Sân bay Quốc tế Đà Nẵng',
        pickup_time: '',
        luggage: ''
    });

    // 6. State Gửi đơn & Xử lý thành công
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [bookingError, setBookingError] = useState('');
    const [createdBooking, setCreatedBooking] = useState(null);
    const [copiedCode, setCopiedCode] = useState(false);
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [preparedPayload, setPreparedPayload] = useState(null);
    const [modalError, setModalError] = useState('');

    // Tự động cuộn lên thông báo lỗi khi khách bấm nút Đặt phòng ở thanh sticky đáy mobile
    useEffect(() => {
        if (bookingError && errorBannerRef.current) {
            errorBannerRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, [bookingError]);

    // 7. Quản lý kiểm tra tình trạng phòng trống (Chống Overbooking)
    const [availability, setAvailability] = useState(null);
    const [isCheckingAvailability, setIsCheckingAvailability] = useState(false);

    // Cấu hình Cài đặt hệ thống (giờ check-in/out, thuế VAT, phí dịch vụ)
    const [hotelSettings, setHotelSettings] = useState({
        check_in_time: '14:00',
        check_out_time: '12:00',
        vat_percent: 8,
        service_charge_percent: 5,
        cancellation_free_hours: 24
    });

    useEffect(() => {
        let isMounted = true;
        api.get('/hotel-settings/')
            .then(res => {
                const data = res.data?.data || res.data;
                if (isMounted && data) {
                    const toNumOrDefault = (val, fallback) => {
                        if (val === undefined || val === null || val === '') return fallback;
                        const num = Number(val);
                        return Number.isNaN(num) ? fallback : num;
                    };
                    setHotelSettings({
                        check_in_time: data.check_in_time || '14:00',
                        check_out_time: data.check_out_time || '12:00',
                        vat_percent: toNumOrDefault(data.vat_percent, 8),
                        service_charge_percent: toNumOrDefault(data.service_charge_percent, 5),
                        cancellation_free_hours: toNumOrDefault(data.cancellation_free_hours, 24),
                        hotline: data.hotline || '1900 8899',
                        hotel_name: data.hotel_name || 'Khách Sạn TA Đà Nẵng'
                    });
                }
            })
            .catch(err => console.error('Lỗi tải cài đặt khách sạn:', err));
        return () => { isMounted = false; };
    }, []);

    // Tải danh sách Dịch vụ đang hoạt động từ Backend (API GET /api/services/)
    useEffect(() => {
        let isMounted = true;
        setLoadingServices(true);
        hotelService
            .getServices({ status: 'active' })
            .then((res) => {
                if (isMounted && res && res.success) {
                    const activeList = (res.items || []).filter((item) => item.is_active !== false);
                    setServicesList(activeList);
                }
            })
            .catch((err) => {
                console.error('Lỗi khi tải danh sách dịch vụ gợi ý:', err);
            })
            .finally(() => {
                if (isMounted) setLoadingServices(false);
            });

        return () => {
            isMounted = false;
        };
    }, []);

    // Toggle chọn / bỏ chọn dịch vụ
    const handleToggleService = (svcId) => {
        setSelectedServices((prev) => {
            const next = { ...prev };
            if (next[svcId]) {
                delete next[svcId];
            } else {
                next[svcId] = 1;
            }
            return next;
        });
    };

    // Tăng / giảm số lượng dịch vụ
    const handleUpdateServiceQty = (svcId, delta) => {
        setSelectedServices((prev) => {
            const current = prev[svcId] || 0;
            const nextVal = current + delta;
            const next = { ...prev };
            if (nextVal <= 0) {
                delete next[svcId];
            } else {
                next[svcId] = Math.min(20, nextVal);
            }
            return next;
        });
    };

    // Xác định số CCCD/Hộ chiếu đã có sẵn trong hồ sơ người dùng hay chưa
    const savedProfileIdCard = (user?.guest_profile?.id_card_number || user?.id_card_number || user?.identity_card || '').trim();
    const hasProfileIdCard = Boolean(isAuthenticated && savedProfileIdCard);
    const isUsingProfileIdCard = Boolean(hasProfileIdCard && identityCard && identityCard.trim() === savedProfileIdCard);

    // Tự động điền thông tin nếu khách hàng đã đăng nhập
    useEffect(() => {
        if (isAuthenticated && user) {
            const fullName = user.full_name || `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username || '';
            setGuestName((prev) => prev || fullName);
            if (user.phone_number) setGuestPhone((prev) => prev || user.phone_number);
            if (user.email) setGuestEmail((prev) => prev || user.email);

            // Tự động điền CCCD / Hộ chiếu từ hồ sơ nếu có, nếu chưa thì giữ trống
            const existingIdCard = user.guest_profile?.id_card_number || user.id_card_number || user.identity_card || '';
            if (existingIdCard) {
                setIdentityCard(existingIdCard);
            }
        }
    }, [isAuthenticated, user]);

    // Đồng bộ lại dữ liệu hồ sơ mới nhất từ máy chủ để luôn có CCCD mới nhất (nếu người dùng vừa đổi ở trang cá nhân)
    useEffect(() => {
        if (isAuthenticated) {
            authService.getProfile().then((res) => {
                if (res?.success && res?.user) {
                    const freshUser = res.user;
                    const freshIdCard = freshUser.guest_profile?.id_card_number || freshUser.id_card_number || freshUser.identity_card || '';
                    if (freshIdCard) {
                        setIdentityCard((prev) => prev || freshIdCard);
                    }
                }
            }).catch(() => { });
        }
    }, [isAuthenticated]);

    // Kiểm tra tình trạng phòng trống thời gian thực (Availability & Chống Overbooking)
    useEffect(() => {
        const catId = room?.id || id;
        if (!catId || !checkInDate || !checkOutDate) return;

        let isMounted = true;
        setIsCheckingAvailability(true);

        bookingService
            .checkAvailability({
                category_id: catId,
                check_in_date: checkInDate,
                check_out_date: checkOutDate
            })
            .then((res) => {
                if (isMounted && res && res.success) {
                    setAvailability(res);
                }
            })
            .catch((err) => {
                console.error('Lỗi khi kiểm tra phòng trống:', err);
            })
            .finally(() => {
                if (isMounted) setIsCheckingAvailability(false);
            });

        return () => {
            isMounted = false;
        };
    }, [room?.id, id, checkInDate, checkOutDate]);

    // Gọi API lấy thông tin chi tiết hạng phòng
    useEffect(() => {
        let isMounted = true;
        const fetchRoom = async () => {
            if (!id) {
                setRoomError('Không tìm thấy mã hạng phòng trên URL.');
                setLoadingRoom(false);
                return;
            }
            try {
                setLoadingRoom(true);
                setRoomError(null);
                const res = await roomService.getCategoryDetail(id);
                if (!isMounted) return;

                if (res && (res.success || res.category)) {
                    const data = res.category || res;
                    setRoom(data);
                } else {
                    setRoomError(res?.message || 'Không tìm thấy thông tin hạng phòng yêu cầu.');
                }
            } catch (err) {
                if (isMounted) {
                    setRoomError(err.message || 'Lỗi khi tải dữ liệu phòng.');
                }
            } finally {
                if (isMounted) setLoadingRoom(false);
            }
        };

        fetchRoom();
        return () => {
            isMounted = false;
        };
    }, [id]);

    // =========================================================================
    // LOGIC TỰ ĐỘNG TÍNH TOÁN SỐ ĐÊM LƯU TRÚ (Check-in & Check-out)
    // =========================================================================
    useEffect(() => {
        if (!checkInDate || !checkOutDate) {
            setNights(1);
            return;
        }

        const date1 = new Date(checkInDate);
        const date2 = new Date(checkOutDate);

        // Tính khoảng cách giữa 2 mốc thời gian
        const diffTime = date2.getTime() - date1.getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        if (diffDays > 0) {
            setNights(diffDays);
        } else {
            // Nếu ngày check-out <= check-in, tự động điều chỉnh Check-out = Check-in + 1 ngày
            const adjustedDate = new Date(date1);
            adjustedDate.setDate(adjustedDate.getDate() + 1);
            setCheckOutDate(formatDateToInput(adjustedDate));
            setNights(1);
        }
    }, [checkInDate, checkOutDate]);

    // Xử lý khi người dùng đổi ngày Check-in
    const handleCheckInChange = (e) => {
        const newCheckIn = e.target.value;
        setCheckInDate(newCheckIn);

        // Đảm bảo Check-out luôn lớn hơn Check-in ít nhất 1 ngày
        if (newCheckIn >= checkOutDate) {
            const nextDay = new Date(newCheckIn);
            nextDay.setDate(nextDay.getDate() + 1);
            setCheckOutDate(formatDateToInput(nextDay));
        }
    };

    // =========================================================================
    // TÍNH TOÁN TIỀN PHÒNG, DỊCH VỤ ĐI KÈM & TỔNG THANH TOÁN
    // =========================================================================
    const pricePerNight = Number(room?.promo_price || room?.base_price || 0);
    const subtotal = pricePerNight * nights;

    // Chiết khấu theo Hạng thành viên (Loyalty & Membership Program)
    const userTier = isAuthenticated && user?.current_tier ? user.current_tier : null;
    const tierDiscountPercent = userTier ? Number(userTier.discount_percent || 0) : 0;
    const tierDiscountAmount = tierDiscountPercent > 0 ? Math.round((subtotal * tierDiscountPercent) / 100) : 0;

    // Tính số tiền giảm giá từ Promo Code (tự động tính lại khi đổi ngày/số đêm)
    useEffect(() => {
        if (!appliedPromo?.code || subtotal <= 0) return;
        let active = true;
        bookingService.validatePromoCode(appliedPromo.code, subtotal)
            .then((res) => {
                if (!active) return;
                if (res && res.valid) {
                    setAppliedPromo((prev) => prev ? {
                        ...prev,
                        discount_amount: res.discount_amount ?? Math.round(subtotal * 0.1),
                        message: res.message || prev.message
                    } : prev);
                    setPromoError('');
                } else {
                    setAppliedPromo(null);
                    setPromoError(res?.message || `Mã khuyến mãi "${appliedPromo.code}" không còn hợp lệ cho đơn mới.`);
                }
            })
            .catch(() => {
                if (!active) return;
                if (['WELCOME10', 'VIP10', 'SUMMER2026', 'TADANANG'].includes(appliedPromo.code)) {
                    setAppliedPromo((prev) => prev ? { ...prev, discount_amount: Math.round(subtotal * 0.1) } : prev);
                }
            });
        return () => { active = false; };
    }, [subtotal, appliedPromo?.code]);

    const discountAmount = appliedPromo ? Number(appliedPromo.discount_amount || 0) : 0;
    const roomNetTotal = Math.max(0, subtotal - tierDiscountAmount - discountAmount);

    // Danh sách chi tiết các dịch vụ tiện ích đã chọn
    const selectedServicesArray = Object.entries(selectedServices)
        .map(([svcId, qty]) => {
            const svc = servicesList.find((s) => String(s.id) === String(svcId));
            if (!svc) return null;
            const unitPrice = Number(svc.price || 0);
            return {
                service_id: svc.id,
                name: svc.name,
                category_name: svc.category_name,
                category_icon: svc.category_icon,
                unit_price: unitPrice,
                quantity: qty,
                total_price: unitPrice * qty,
                image: svc.display_image || svc.image_url || ''
            };
        })
        .filter(Boolean);

    // Tổng tiền toàn bộ dịch vụ đã tick chọn
    const totalServicesAmount = selectedServicesArray.reduce((acc, item) => acc + item.total_price, 0);

    // Tổng thanh toán cuối cùng (Tiền phòng + Tiền dịch vụ - Giảm giá)
    const finalTotal = roomNetTotal + totalServicesAmount;

    // Quy tắc: 100.000 VNĐ thanh toán thành công = 1 điểm tích lũy
    const earnedPoints = Math.floor(finalTotal / 100000);

    const isCheckoutTransportService = (svc) => {
        if (!svc) return false;
        if (svc.category_type === 'transport') return true;
        const txt = `${svc.name || ''} ${svc.category_name || ''}`.toLowerCase();
        return ['sân bay', 'xe', 'đưa đón', 'vận chuyển', 'transfer', 'airport', 'shuttle', 'đón tiễn', 'limousine'].some((k) => txt.includes(k));
    };

    // Danh sách các nhóm dịch vụ để lọc tabs (ưu tiên đưa "Đưa đón & Vận chuyển" lên ngay sau "Tất cả dịch vụ")
    const serviceCategories = useMemo(() => {
        const rawCats = Array.from(
            new Set(
                servicesList
                    .map((s) => (isCheckoutTransportService(s) ? 'Đưa đón & Vận chuyển' : s.category_name))
                    .filter(Boolean)
            )
        );
        rawCats.sort((a, b) => {
            const aTrans = a === 'Đưa đón & Vận chuyển';
            const bTrans = b === 'Đưa đón & Vận chuyển';
            if (aTrans && !bTrans) return -1;
            if (!aTrans && bTrans) return 1;
            return 0;
        });
        return ['all', ...rawCats];
    }, [servicesList]);

    const filteredServices = useMemo(() => {
        const raw = serviceFilter === 'all'
            ? servicesList
            : servicesList.filter((s) => {
                const normalizedCat = isCheckoutTransportService(s) ? 'Đưa đón & Vận chuyển' : s.category_name;
                return normalizedCat === serviceFilter;
            });
        // Ưu tiên dịch vụ đã chọn lên đầu, tiếp theo là dịch vụ Đưa đón & Vận chuyển (đặt trước Check-in)
        return [...raw].sort((a, b) => {
            const aSelected = Boolean(selectedServices[a.id]);
            const bSelected = Boolean(selectedServices[b.id]);
            if (aSelected && !bSelected) return -1;
            if (!aSelected && bSelected) return 1;
            const aTrans = isCheckoutTransportService(a);
            const bTrans = isCheckoutTransportService(b);
            if (aTrans && !bTrans) return -1;
            if (!aTrans && bTrans) return 1;
            return 0;
        });
    }, [servicesList, serviceFilter, selectedServices]);

    // Khi chọn 'Tất cả dịch vụ' và danh sách nhiều hơn 4 món, mặc định chỉ hiển thị 4 món đầu (trừ khi người dùng bấm 'Xem thêm')
    const INITIAL_SERVICES_LIMIT = 4;
    const shouldShowExpandButton = filteredServices.length > INITIAL_SERVICES_LIMIT;
    const displayedServices = isExpandedServices || !shouldShowExpandButton
        ? filteredServices
        : filteredServices.slice(0, INITIAL_SERVICES_LIMIT);

    // =========================================================================
    // LOGIC XỬ LÝ MÃ GIẢM GIÁ (PROMO CODE)
    // =========================================================================
    const handleApplyPromo = async () => {
        const code = promoInput.trim().toUpperCase();
        if (!code) {
            setPromoError('Vui lòng nhập mã giảm giá.');
            return;
        }

        setIsApplyingPromo(true);
        setPromoError('');

        try {
            // Gọi API kiểm tra mã giảm giá
            const res = await bookingService.validatePromoCode(code, subtotal);
            if (res && res.valid) {
                setAppliedPromo({
                    code: res.code || code,
                    discount_amount: res.discount_amount || (subtotal * 0.1),
                    message: res.message || `Đã áp dụng mã ${code} thành công!`
                });
                setPromoError('');
            } else {
                setPromoError(res?.message || `Mã khuyến mãi "${code}" không hợp lệ hoặc đã hết hạn.`);
            }
        } catch {
            // Fallback UI nếu server chưa cấu hình khuyến mãi trong DB
            if (['WELCOME10', 'VIP10', 'SUMMER2026', 'TADANANG', 'VIP2026'].includes(code)) {
                const disc = Math.round(subtotal * 0.1);
                setAppliedPromo({
                    code,
                    discount_amount: disc,
                    message: `Áp dụng thành công mã ${code}! Giảm 10% (-${disc.toLocaleString('vi-VN')} VND).`
                });
                setPromoError('');
            } else {
                setPromoError(`Mã giảm giá "${code}" không tồn tại hoặc đã hết lượt dùng.`);
            }
        } finally {
            setIsApplyingPromo(false);
        }
    };

    const handleRemovePromo = () => {
        setAppliedPromo(null);
        setPromoInput('');
        setPromoError('');
    };

    // =========================================================================
    // TỰ ĐỘNG ÁP DỤNG MÃ KHUYẾN MÃI & DỊCH VỤ KÈM GÓI (chuyển từ trang Ưu đãi)
    // Nguồn mã: location.state.promoCode -> ?promo= -> localStorage (nút "Sử dụng ngay")
    // =========================================================================
    const [incomingPromoCode] = useState(() => {
        const fromState = location.state?.promoCode;
        const fromQuery = searchParams.get('promo');
        let fromStorage = '';
        try {
            fromStorage = localStorage.getItem('pending_promo_code') || '';
        } catch {
            fromStorage = '';
        }
        return String(fromState || fromQuery || fromStorage || '').trim().toUpperCase();
    });
    const incomingPackageServices = location.state?.packageServices;
    const promoAutoAppliedRef = useRef(false);
    const servicesAutoAppliedRef = useRef(false);

    // Chọn sẵn các dịch vụ thuộc gói khi danh sách dịch vụ đã tải xong
    useEffect(() => {
        if (servicesAutoAppliedRef.current) return;
        if (!Array.isArray(incomingPackageServices) || incomingPackageServices.length === 0) return;
        if (servicesList.length === 0) return;

        servicesAutoAppliedRef.current = true;
        setSelectedServices((prev) => {
            const next = { ...prev };
            incomingPackageServices.forEach((item) => {
                const exists = servicesList.some((s) => String(s.id) === String(item.service_id));
                if (exists) {
                    next[item.service_id] = Math.max(1, Math.min(20, Number(item.quantity) || 1));
                }
            });
            return next;
        });
        setIsExpandedServices(true);
    }, [servicesList, incomingPackageServices]);

    // Tự điền & kiểm tra mã khuyến mãi khi đã có giá phòng
    useEffect(() => {
        if (promoAutoAppliedRef.current || !incomingPromoCode) return;
        if (!room || subtotal <= 0) return;

        promoAutoAppliedRef.current = true;
        setPromoInput(incomingPromoCode);
        setIsApplyingPromo(true);
        bookingService
            .validatePromoCode(incomingPromoCode, subtotal)
            .then((res) => {
                if (res && res.valid) {
                    setAppliedPromo({
                        code: res.code || incomingPromoCode,
                        discount_amount: res.discount_amount || 0,
                        message: res.message || `Đã áp dụng mã ${incomingPromoCode} thành công!`
                    });
                    setPromoError('');
                } else {
                    setPromoError(res?.message || `Mã khuyến mãi "${incomingPromoCode}" không hợp lệ hoặc đã hết hạn.`);
                }
            })
            .finally(() => {
                setIsApplyingPromo(false);
                try {
                    localStorage.removeItem('pending_promo_code');
                } catch {
                    // ignore
                }
            });
    }, [room, subtotal, incomingPromoCode]);

    // =========================================================================
    // XỬ LÝ SUBMIT ĐẶT PHÒNG TỚI API POST /api/bookings/
    // =========================================================================
    const handleSubmit = async (e) => {
        e.preventDefault();
        setBookingError('');

        // Validate dữ liệu form
        if (!guestName.trim()) {
            setBookingError('Vui lòng nhập đầy đủ họ và tên người đặt phòng.');
            return;
        }

        const cleanIdCard = identityCard.trim().toUpperCase();
        if (!cleanIdCard) {
            setBookingError('Vui lòng nhập Số CCCD hoặc Hộ chiếu (thông tin bắt buộc theo quy định lưu trú).');
            return;
        }

        // Validate độ dài từ 9 đến 12 số hoặc ký tự hộ chiếu
        const idCardRegex = /^[0-9A-Za-z]{9,12}$/;
        if (cleanIdCard.length < 9 || cleanIdCard.length > 12 || !idCardRegex.test(cleanIdCard)) {
            setBookingError('Số CCCD / Hộ chiếu không hợp lệ. Vui lòng nhập từ 9 đến 12 ký tự (Ví dụ: 12 số CCCD gắn chip hoặc số hộ chiếu hợp lệ).');
            return;
        }

        if (!guestPhone.trim()) {
            setBookingError('Vui lòng nhập số điện thoại liên hệ nhận phòng.');
            return;
        }
        if (!guestEmail.trim()) {
            setBookingError('Vui lòng nhập email để nhận xác nhận đơn đặt phòng.');
            return;
        }

        // Validate dữ liệu Doanh nghiệp (CORPORATE)
        if (customerType === 'CORPORATE') {
            if (!isAuthenticated) {
                setBookingError('Quý khách vui lòng đăng nhập tài khoản để đặt phòng cho Doanh nghiệp.');
                return;
            }
            if (!companyName.trim()) {
                setBookingError('Vui lòng nhập đầy đủ tên công ty / doanh nghiệp.');
                return;
            }
            const cleanTax = companyTaxCode.trim();
            if (!cleanTax) {
                setBookingError('Vui lòng nhập mã số thuế doanh nghiệp.');
                return;
            }
            const taxErr = validateTaxCode(cleanTax);
            if (taxErr) {
                setBookingError(taxErr);
                return;
            }
            if (!companyAddress.trim()) {
                setBookingError('Vui lòng nhập địa chỉ trụ sở / xuất hóa đơn của công ty.');
                return;
            }
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (invoiceEmail.trim() && !emailRegex.test(invoiceEmail.trim())) {
                setBookingError('Email nhận hóa đơn VAT không đúng định dạng (ví dụ: ketoan@congty.vn).');
                return;
            }
        }

        // Chuẩn bị danh sách khách lưu trú thực tế (BookingGuest)
        let guestsPayload = [];
        if (customerType !== 'CORPORATE' || isBookerTheGuest) {
            guestsPayload.push({
                full_name: guestName.trim(),
                id_type: 'CCCD',
                identity_card: cleanIdCard,
                phone_number: guestPhone.trim(),
                is_primary: true
            });
            if (customerType === 'CORPORATE') {
                actualGuests.forEach((g) => {
                    if (g.full_name && g.full_name.trim()) {
                        guestsPayload.push({
                            full_name: g.full_name.trim(),
                            id_type: g.id_type || 'CCCD',
                            identity_card: (g.identity_card || '').trim(),
                            phone_number: (g.phone_number || '').trim(),
                            is_primary: false
                        });
                    }
                });
            }
        } else {
            const validActualGuests = actualGuests.filter((g) => g.full_name && g.full_name.trim());
            if (validActualGuests.length === 0) {
                setBookingError('Vui lòng khai báo ít nhất 1 người lưu trú thực tế (nhân sự/khách nhận phòng).');
                return;
            }
            guestsPayload = validActualGuests.map((g, idx) => ({
                full_name: g.full_name.trim(),
                id_type: g.id_type || 'CCCD',
                identity_card: (g.identity_card || '').trim(),
                phone_number: (g.phone_number || '').trim(),
                is_primary: idx === 0
            }));
        }

        // Kiểm tra sức chứa tối đa của phòng
        const totalGuestsCount = guestsPayload.length;
        const roomCapacity = Number(room?.capacity || 2);
        if (totalGuestsCount > roomCapacity) {
            setBookingError(`Số người lưu trú (${totalGuestsCount} khách) vượt quá sức chứa tối đa của hạng phòng (${roomCapacity} người lớn). Vui lòng điều chỉnh hoặc đặt thêm phòng.`);
            return;
        }

        // Kiểm tra định dạng CCCD cho khách lưu trú đi cùng (nếu khách có nhập)
        if (customerType === 'CORPORATE') {
            for (let idx = 0; idx < guestsPayload.length; idx++) {
                const g = guestsPayload[idx];
                if (!g.is_primary && g.id_type === 'CCCD' && g.identity_card) {
                    const cleanSubId = g.identity_card.replace(/[\s.-]/g, '');
                    if (!/^\d{9,12}$/.test(cleanSubId)) {
                        setBookingError(`Số CCCD của khách "${g.full_name}" phải gồm từ 9 đến 12 chữ số.`);
                        return;
                    }
                }
            }
        }

        // Chuẩn bị mảng dịch vụ đi kèm theo định dạng chuẩn của Backend
        const isTransportSvc = (svcItem) => {
            if (!svcItem) return false;
            const txt = `${svcItem.name || ''} ${svcItem.category_name || ''}`.toLowerCase();
            return svcItem.category_type === 'transport' || ['sân bay', 'xe', 'đưa đón', 'transfer', 'airport', 'shuttle', 'đón tiễn'].some((k) => txt.includes(k));
        };
        const hasSelectedTransport = selectedServicesArray.some((item) => isTransportSvc(item));
        const effectiveTransportPickupTime = transportAddon.pickup_time || getDefaultTransportPickupTime(checkInDate);
        if (hasSelectedTransport) {
            const transportTimeErr = validateScheduledDateTime(effectiveTransportPickupTime, {
                checkOutDate,
                isTransport: true,
            });
            if (transportTimeErr) {
                setBookingError(transportTimeErr);
                return;
            }
        }

        const servicesPayload = selectedServicesArray.map((item) => {
            const baseItem = {
                service_id: item.service_id,
                quantity: item.quantity
            };
            if (isTransportSvc(item)) {
                const defaultTime = effectiveTransportPickupTime;
                return {
                    ...baseItem,
                    ...(defaultTime ? { request_time: new Date(defaultTime).toISOString() } : {}),
                    transport_info: {
                        trip_type: transportAddon.trip_type || 'pickup',
                        flight_code: (transportAddon.flight_code || '').trim().toUpperCase(),
                        pickup_location: (transportAddon.pickup_location || 'Sân bay Quốc tế Đà Nẵng').trim(),
                        passengers: Number(totalGuestsCount || guestCount) || 2,
                        luggage: (transportAddon.luggage || '').trim()
                    }
                };
            }
            return baseItem;
        });

        const payload = {
            room: room?.id || id,
            check_in_date: checkInDate,
            check_out_date: checkOutDate,
            guest_name: guestName.trim(),
            guest_phone: guestPhone.trim(),
            guest_email: guestEmail.trim(),
            identity_card: cleanIdCard,
            customer_type: customerType,
            company_name: customerType === 'CORPORATE' ? companyName.trim() : '',
            company_tax_code: customerType === 'CORPORATE' ? companyTaxCode.trim() : '',
            company_address: customerType === 'CORPORATE' ? companyAddress.trim() : '',
            invoice_recipient_email: customerType === 'CORPORATE' && invoiceEmail.trim() ? invoiceEmail.trim() : null,
            guests: guestsPayload,
            promo_code: appliedPromo ? appliedPromo.code : '',
            discount_amount: appliedPromo ? discountAmount : 0,
            selected_services: servicesPayload,
            payment_method: paymentMethod,
            note: `${note ? note + ' | ' : ''}Khách: ${totalGuestsCount || guestCount} người. CCCD: ${cleanIdCard}.${customerType === 'CORPORATE' ? ` [Công ty: ${companyName.trim()} - MST: ${companyTaxCode.trim()}${invoiceEmail.trim() ? ` - Email VAT: ${invoiceEmail.trim()}` : ''}]` : ''} Thanh toán: ${paymentMethod}`
        };

        // Lưu thông tin đã validate và mở modal xác nhận trước khi gọi API
        setModalError('');
        setPreparedPayload({
            payload,
            cleanIdCard,
            guestsPayload,
            totalGuestsCount
        });
        setShowConfirmModal(true);
    };

    // Thực thi gửi đơn đặt phòng sau khi khách hàng đã bấm xác nhận trên Modal
    const handleExecuteBooking = async () => {
        if (!preparedPayload) return;
        setIsSubmitting(true);
        setModalError('');
        const { payload, cleanIdCard } = preparedPayload;

        try {
            const res = await bookingService.createBooking(payload);

            if (res && (res.success || res.booking_code || res.booking)) {
                const bookingData = res.booking || res.data || res;
                const serverTotal = bookingData.total_amount ? Number(bookingData.total_amount) : (res.summary?.total_amount ? Number(res.summary.total_amount) : finalTotal);

                setShowConfirmModal(false);
                setIsSubmitting(false);
                setCreatedBooking({
                    id: bookingData.id || res.id,
                    booking_code: res.booking_code || bookingData.booking_code || `BK-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
                    room_name: room?.name,
                    check_in_date: checkInDate,
                    check_out_date: checkOutDate,
                    nights,
                    guest_name: guestName,
                    guest_phone: guestPhone,
                    guest_email: guestEmail,
                    identity_card: cleanIdCard,
                    total_amount: serverTotal,
                    selected_services: res.selected_services || selectedServicesArray,
                    payment_method: paymentMethod
                });

                // Đồng bộ lại hồ sơ người dùng để cập nhật số CCCD mới lưu vào state
                if (isAuthenticated) {
                    authService.getProfile().catch(() => { });
                }

                // Phát tín hiệu thông báo thời gian thực tới tất cả tab (Admin Dashboard, Lịch sử đặt phòng)
                try {
                    localStorage.setItem('pms_last_booking_event', Date.now().toString());
                    window.dispatchEvent(new Event('pms_booking_created'));
                } catch {
                    // ignore storage errors
                }
            } else {
                setIsSubmitting(false);
                const errMsg = res?.message || 'Có lỗi xảy ra khi tạo đơn đặt phòng. Vui lòng kiểm tra lại.';
                setModalError(errMsg);
                setBookingError(errMsg);
                if (res?.suggested_categories) {
                    setAvailability((prev) => ({
                        ...(prev || {}),
                        is_sold_out: true,
                        suggested_categories: res.suggested_categories
                    }));
                }
            }
        } catch (err) {
            setIsSubmitting(false);
            const errMsg = err.response?.data?.message || err.message || 'Lỗi khi gửi thông tin tới máy chủ. Vui lòng thử lại sau.';
            setModalError(errMsg);
            setBookingError(errMsg);
            if (err.response?.data?.suggested_categories) {
                setAvailability((prev) => ({
                    ...(prev || {}),
                    is_sold_out: true,
                    suggested_categories: err.response.data.suggested_categories
                }));
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    // Ảnh đại diện phòng
    const primaryImage =
        room?.feature_image ||
        room?.images?.find((img) => img.is_feature)?.image_url ||
        room?.images?.[0]?.image_url ||
        room?.images?.[0]?.image ||
        'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=1200&q=80';

    return (
        <div className={`min-h-screen bg-slate-50 text-slate-800 font-sans antialiased selection:bg-sky-600 selection:text-white ${!loadingRoom && room && !createdBooking ? 'pb-20 lg:pb-0' : ''}`}>
            <Navbar />

            {/* BREADCRUMB LIÊN KẾT */}
            <div className="bg-white border-b border-slate-100 py-3">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <nav className="flex items-center space-x-2 text-xs text-slate-500 whitespace-nowrap overflow-x-auto no-scrollbar">
                        <Link to="/" className="hover:text-sky-600 transition shrink-0">Trang chủ</Link>
                        <span className="text-slate-300 shrink-0">/</span>
                        <Link to="/rooms" className="hover:text-sky-600 transition shrink-0">Phòng nghỉ</Link>
                        <span className="text-slate-300 shrink-0">/</span>
                        {room && (
                            <>
                                <Link to={`/rooms/${room.id}`} className="hover:text-sky-600 transition truncate max-w-[150px] sm:max-w-none shrink-0">
                                    {room.name}
                                </Link>
                                <span className="text-slate-300 shrink-0">/</span>
                            </>
                        )}
                        <span className="text-slate-900 font-semibold truncate min-w-0">Xác nhận đặt phòng & Thanh toán</span>
                    </nav>
                </div>
            </div>

            {/* HEADER TIÊU ĐỀ */}
            <header className="bg-white py-6 border-b border-slate-100">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        <h1 className="font-serif text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                            Hoàn tất đơn đặt phòng nghỉ
                        </h1>
                    </div>

                    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-sky-50 border border-sky-200/80 text-xs text-sky-800 font-medium w-fit">
                        <ShieldCheck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                        <span>Xác nhận tức thì • <strong>Giá tốt nhất</strong></span>
                    </div>
                </div>
            </header>

            {/* MOBILE STICKY BOTTOM BAR: GIÁ + NÚT ĐẶT PHÒNG (Chỉ hiện trên mobile) */}
            {!loadingRoom && room && !createdBooking && (
                <div
                    className="fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-white/95 backdrop-blur-md border-t border-slate-200/80 shadow-2xl shadow-slate-900/10 px-4 py-3 flex items-center gap-3"
                    style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
                >
                    <button
                        type="button"
                        onClick={() => {
                            setMobileSummaryOpen(true);
                            document.getElementById('mobile-order-summary')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                        title="Xem chi tiết bảng giá"
                    >
                        <div className="text-[11px] text-slate-500 truncate flex items-center gap-1">
                            <span className="truncate">{room.name} · {nights} đêm</span>
                            <ChevronUp className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                        </div>
                        <div className="font-black text-base sm:text-lg text-rose-600 leading-tight tabular-nums whitespace-nowrap">
                            {finalTotal.toLocaleString('vi-VN')}
                            <span className="text-[11px] font-semibold text-slate-500 ml-1">VND</span>
                        </div>
                    </button>
                    <button
                        type="button"
                        disabled={isSubmitting || availability?.is_sold_out}
                        onClick={() => {
                            const form = document.getElementById('checkout-form');
                            if (form) form.requestSubmit();
                        }}
                        className={`flex-shrink-0 px-3.5 sm:px-5 py-2.5 sm:py-3 rounded-2xl text-white font-bold text-xs sm:text-sm transition relative overflow-hidden group whitespace-nowrap ${
                            availability?.is_sold_out
                                ? 'bg-slate-400 cursor-not-allowed'
                                : 'bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 shadow-lg shadow-sky-900/20 active:scale-95 cursor-pointer'
                        }`}
                    >
                        {isSubmitting ? (
                            <div className="flex items-center gap-2">
                                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                                <span>Đang xử lý...</span>
                            </div>
                        ) : availability?.is_sold_out ? (
                            'Hết phòng'
                        ) : (
                            <span className="flex items-center gap-1.5">
                                <ShieldCheck className="w-4 h-4 hidden sm:inline shrink-0" />
                                <span>Đặt Phòng Ngay</span>
                                <ArrowRight className="w-4 h-4 shrink-0" />
                            </span>
                        )}
                    </button>
                </div>
            )}

            {/* MAIN CONTENT: 2 CỘT CHUẨN TRAVELOKA / AGODA */}
            <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-10 pb-28 lg:pb-10">
                {/* Lỗi không tìm thấy phòng */}
                {!loadingRoom && roomError && (
                    <div className="bg-white rounded-3xl border border-rose-200 p-10 text-center max-w-lg mx-auto shadow-sm my-10">
                        <div className="w-16 h-16 mx-auto rounded-3xl bg-rose-50 text-rose-500 flex items-center justify-center mb-4">
                            <AlertCircle className="w-8 h-8" />
                        </div>
                        <h3 className="text-lg font-bold text-slate-900 mb-2">Không tìm thấy thông tin phòng</h3>
                        <p className="text-xs text-slate-500 mb-6">{roomError}</p>
                        <Link
                            to="/rooms"
                            className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 text-white rounded-xl text-xs font-bold shadow-md shadow-sky-900/20 transition cursor-pointer"
                        >
                            <span>← Quay lại danh sách phòng</span>
                        </Link>
                    </div>
                )}

                {/* Loading Skeleton */}
                {loadingRoom && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-pulse">
                        <div className="lg:col-span-8 space-y-6">
                            <div className="h-44 bg-white rounded-3xl border border-slate-200"></div>
                            <div className="h-60 bg-white rounded-3xl border border-slate-200"></div>
                            <div className="h-48 bg-white rounded-3xl border border-slate-200"></div>
                        </div>
                        <div className="lg:col-span-4">
                            <div className="h-96 bg-white rounded-3xl border border-slate-200"></div>
                        </div>
                    </div>
                )}

                {/* Form Đặt phòng & Tóm tắt đơn */}
                {!loadingRoom && room && (
                    <form id="checkout-form" onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
                        {/* ========================================================================= */}
                        {/* CỘT TRÁI: FORM NHẬP LIỆU (8 COLS) */}
                        {/* ========================================================================= */}
                        <div className="lg:col-span-8 space-y-5 sm:space-y-6">
                            {/* TÓM TẮT ĐƠN GỌN ĐẦU TRANG RIÊNG CHO MOBILE (< lg) */}
                            <div id="mobile-order-summary" className="lg:hidden bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden scroll-mt-20">
                                <button
                                    type="button"
                                    onClick={() => setMobileSummaryOpen((prev) => !prev)}
                                    className="w-full p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        {primaryImage && (
                                            <img
                                                src={primaryImage}
                                                alt={room.name}
                                                className="w-14 h-12 rounded-xl object-cover shrink-0 border border-slate-100"
                                            />
                                        )}
                                        <div className="min-w-0">
                                            <div className="font-serif font-bold text-sm text-slate-900 truncate">{room.name}</div>
                                            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                                                {formatDateDisplay(checkInDate)} → {formatDateDisplay(checkOutDate)} · {nights} đêm
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <div className="text-right">
                                            <div className="text-[10px] font-semibold text-slate-400">Tổng dự kiến</div>
                                            <div className="text-sm font-black text-rose-600 tabular-nums">
                                                {finalTotal.toLocaleString('vi-VN')}đ
                                            </div>
                                        </div>
                                        <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500">
                                            {mobileSummaryOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                        </div>
                                    </div>
                                </button>
                                {mobileSummaryOpen && (
                                    <div className="px-4 pb-4 pt-3 border-t border-slate-100 bg-slate-50/70 space-y-2 text-xs">
                                        <div className="flex justify-between text-slate-600">
                                            <span>Tiền phòng ({nights} đêm × {pricePerNight.toLocaleString('vi-VN')}đ)</span>
                                            <strong className="text-slate-900 tabular-nums">{subtotal.toLocaleString('vi-VN')}đ</strong>
                                        </div>
                                        {totalServicesAmount > 0 && (
                                            <div className="flex justify-between text-slate-600">
                                                <span>Dịch vụ đi kèm ({selectedServicesArray.length})</span>
                                                <strong className="text-slate-900 tabular-nums">+{totalServicesAmount.toLocaleString('vi-VN')}đ</strong>
                                            </div>
                                        )}
                                        {tierDiscountAmount > 0 && (
                                            <div className="flex justify-between text-emerald-700">
                                                <span>Ưu đãi hội viên ({tierDiscountPercent}%)</span>
                                                <strong className="tabular-nums">-{tierDiscountAmount.toLocaleString('vi-VN')}đ</strong>
                                            </div>
                                        )}
                                        {discountAmount > 0 && (
                                            <div className="flex justify-between text-emerald-700">
                                                <span>Mã giảm giá ({appliedPromo?.code})</span>
                                                <strong className="tabular-nums">-{discountAmount.toLocaleString('vi-VN')}đ</strong>
                                            </div>
                                        )}
                                        <div className="flex justify-between pt-2 border-t border-slate-200/80 font-bold text-slate-900">
                                            <span>Tổng thanh toán</span>
                                            <span className="text-rose-600 tabular-nums">{finalTotal.toLocaleString('vi-VN')} VND</span>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Banner báo lỗi validate nổi bật ngay đầu form (tự cuộn lên khi có lỗi) */}
                            {bookingError && (
                                <div ref={errorBannerRef} className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-semibold flex items-start gap-2.5 shadow-xs scroll-mt-24">
                                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                    <span className="flex-1">{bookingError}</span>
                                    <button
                                        type="button"
                                        onClick={() => setBookingError('')}
                                        className="text-rose-400 hover:text-rose-700 p-1 cursor-pointer"
                                        aria-label="Đóng thông báo lỗi"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>
                            )}

                            {/* THẺ 1: CHỌN NGÀY CHECK-IN & CHECK-OUT (DATE PICKER) */}
                            <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-8 shadow-xs">
                                <div className="flex items-center justify-between gap-2 mb-5 pb-3 border-b border-slate-100">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="w-10 h-10 rounded-2xl bg-sky-50 border border-sky-100 text-sky-600 flex items-center justify-center text-lg font-bold shadow-2xs shrink-0">
                                            <CalendarDays className="w-5 h-5 text-sky-600" />
                                        </div>
                                        <div className="min-w-0">
                                            <h2 className="font-sans font-bold text-base sm:text-lg text-slate-900 leading-snug">
                                                Thời gian lưu trú
                                            </h2>
                                        </div>
                                    </div>

                                    <span className="px-2.5 sm:px-3 py-1 rounded-xl bg-sky-50 text-sky-800 text-xs font-bold border border-sky-200/80 whitespace-nowrap shrink-0">
                                        {nights} đêm<span className="hidden sm:inline"> lưu trú</span>
                                    </span>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    {/* Ngày Check-in */}
                                    <div className="space-y-1.5">
                                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                                            Ngày Nhận Phòng (Check-in) <span className="text-rose-500">*</span>
                                        </label>
                                        <div className="relative">
                                            <input
                                                type="date"
                                                min={formatDateToInput(today)}
                                                value={checkInDate}
                                                onChange={handleCheckInChange}
                                                required
                                                className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100 focus:bg-white border border-slate-200 rounded-2xl text-base sm:text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                            />
                                        </div>
                                        <span className="text-[11px] text-slate-400 block">
                                            Lịch đón khách từ: {hotelSettings.check_in_time || '14:00'} ({formatDateDisplay(checkInDate)})
                                        </span>
                                    </div>

                                    {/* Ngày Check-out */}
                                    <div className="space-y-1.5">
                                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                                            Ngày Trả Phòng (Check-out) <span className="text-rose-500">*</span>
                                        </label>
                                        <div className="relative">
                                            <input
                                                type="date"
                                                min={getNextDayString(checkInDate) || checkInDate}
                                                value={checkOutDate}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    if (val && checkInDate && val <= checkInDate) {
                                                        setCheckOutDate(getNextDayString(checkInDate) || val);
                                                    } else {
                                                        setCheckOutDate(val);
                                                    }
                                                }}
                                                required
                                                className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100 focus:bg-white border border-slate-200 rounded-2xl text-base sm:text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                            />
                                        </div>
                                        <span className="text-[11px] text-slate-400 block">
                                            Trả phòng trước: {hotelSettings.check_out_time || '12:00'} ({formatDateDisplay(checkOutDate)})
                                        </span>
                                    </div>
                                </div>

                                {/* Thông báo tình trạng phòng thời gian thực (Availability & Hết phòng) */}
                                {isCheckingAvailability ? (
                                    <div className="mt-4 p-3 bg-slate-50 border border-slate-200 rounded-2xl flex items-center gap-2 text-xs text-slate-500">
                                        <div className="w-3.5 h-3.5 border-2 border-amber-500 border-t-transparent rounded-full animate-spin"></div>
                                        <span>Đang kiểm tra số lượng phòng trống thời gian thực...</span>
                                    </div>
                                ) : availability?.is_sold_out ? (
                                    <div className="mt-4 p-4 bg-rose-50 border border-rose-200 rounded-2xl space-y-3">
                                        <div className="flex items-center gap-2 text-rose-800 font-bold text-xs sm:text-sm">
                                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                                            <span>Hạng phòng này đã KÍN CHỖ trong khoảng thời gian đã chọn!</span>
                                        </div>
                                        <p className="text-xs text-rose-700 leading-relaxed">
                                            Rất tiếc, tất cả các phòng thuộc hạng <strong>{room.name}</strong> đã được đặt kín từ <strong>{formatDateDisplay(checkInDate)}</strong> đến <strong>{formatDateDisplay(checkOutDate)}</strong>. Quý khách vui lòng đổi ngày lưu trú hoặc tham khảo các hạng phòng tương đương còn trống dưới đây:
                                        </p>

                                        {/* Danh sách các hạng phòng khác còn trống gợi ý */}
                                        {availability.suggested_categories?.length > 0 && (
                                            <div className="pt-2 border-t border-rose-200/80 space-y-2">
                                                <span className="text-[11px] font-bold text-slate-800 uppercase tracking-wider block flex items-center gap-1.5">
                                                    <BedDouble className="w-3.5 h-3.5 text-sky-600" />
                                                    <span>Các hạng phòng khác còn trống cho kỳ nghỉ của bạn:</span>
                                                </span>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                    {availability.suggested_categories.map((cat) => (
                                                        <Link
                                                            key={cat.id}
                                                            to={`/checkout/${cat.id}`}
                                                            state={{ checkInDate, checkOutDate, guestCount }}
                                                            className="p-3 bg-white hover:bg-amber-50/50 rounded-xl border border-slate-200 hover:border-amber-400 transition flex items-center justify-between group cursor-pointer shadow-xs"
                                                        >
                                                            <div>
                                                                <strong className="text-xs font-bold text-slate-900 block group-hover:text-amber-600 transition-colors">
                                                                    {cat.name}
                                                                </strong>
                                                                <span className="text-[10px] text-emerald-700 font-medium flex items-center gap-1.5">
                                                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                                                    Còn {cat.available_rooms} phòng trống • {Number(cat.promo_price || cat.base_price).toLocaleString('vi-VN')} VND
                                                                </span>
                                                            </div>
                                                            <span className="text-amber-600 font-bold text-xs group-hover:translate-x-0.5 transition-transform shrink-0 ml-2 flex items-center gap-0.5">
                                                                <span>Đặt ngay</span>
                                                                <ArrowRight className="w-3.5 h-3.5" />
                                                            </span>
                                                        </Link>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                ) : availability?.available_rooms > 0 ? (
                                    <div className="mt-4 p-3 bg-emerald-50/80 border border-emerald-200 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-xs">
                                        <div className="flex items-center gap-2 text-emerald-800 font-semibold min-w-0">
                                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                            <span>
                                                Phòng còn trống ({availability.available_rooms} phòng sẵn sàng đón khách)
                                            </span>
                                        </div>
                                        <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100/60 px-2.5 py-0.5 rounded-full border border-emerald-300 inline-flex items-center gap-1.5 shrink-0">
                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                            Khả dụng
                                        </span>
                                    </div>
                                ) : null}
                            </div>

                            {/* THẺ 2: THÔNG TIN KHÁCH ĐẶT PHÒNG */}
                            <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-8 shadow-xs">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-5 pb-3 border-b border-slate-100">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-2xl bg-sky-50 border border-sky-100 text-sky-600 flex items-center justify-center text-lg font-bold shadow-2xs shrink-0">
                                            <User className="w-5 h-5 text-sky-600" />
                                        </div>
                                        <div>
                                            <h2 className="font-sans font-bold text-base sm:text-lg text-slate-900">
                                                Thông tin người liên hệ & nhận phòng
                                            </h2>
                                        </div>
                                    </div>

                                    {isAuthenticated ? (
                                        <span className="self-start sm:self-auto px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-semibold border border-emerald-200/80 flex items-center gap-1.5 shadow-2xs">
                                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                            <span>Đã điền từ tài khoản</span>
                                        </span>
                                    ) : (
                                        <Link
                                            to="/login"
                                            className="self-start sm:self-auto text-xs font-bold text-amber-600 hover:text-amber-700 hover:underline flex items-center gap-1 transition"
                                        >
                                            <span>Đăng nhập để tích điểm</span>
                                            <ArrowRight className="w-3.5 h-3.5" />
                                        </Link>
                                    )}
                                </div>

                                {/* TAB CHỌN LOẠI ĐẶT PHÒNG: CÁ NHÂN / GIA ĐÌNH vs CÔNG TY / ĐI CÔNG TÁC (XUẤT HÓA ĐƠN VAT) */}
                                <div className="flex items-center gap-1.5 sm:gap-2 p-1.5 bg-slate-100/80 rounded-2xl mb-6">
                                    <button
                                        type="button"
                                        onClick={() => handleSwitchCustomerType('MEMBER')}
                                        className={`flex-1 py-2.5 px-2.5 sm:px-4 rounded-xl text-[11px] sm:text-sm font-bold transition flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer ${
                                            customerType === 'MEMBER'
                                                ? 'bg-white text-slate-900 shadow-xs border border-slate-200/60'
                                                : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        <User className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                                        <span className="truncate">Cá nhân / Gia đình</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleSwitchCustomerType('CORPORATE')}
                                        className={`flex-1 py-2.5 px-2.5 sm:px-4 rounded-xl text-[11px] sm:text-sm font-bold transition flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer ${
                                            customerType === 'CORPORATE'
                                                ? 'bg-slate-900 text-white shadow-xs'
                                                : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        <Building2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                                        <span className="truncate">Công ty (Xuất VAT)</span>
                                    </button>
                                </div>

                                {/* KHỐI THÔNG TIN DOANH NGHIỆP & XUẤT HÓA ĐƠN VAT */}
                                {customerType === 'CORPORATE' && (
                                    <div className="mb-6 p-4 sm:p-5 bg-slate-50/80 border border-slate-200 rounded-2xl space-y-4 animate-in fade-in">
                                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                                            <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                                                <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-700 shadow-2xs shrink-0 mt-0.5 sm:mt-0">
                                                    <Building2 className="w-4 h-4" />
                                                </div>
                                                <div className="min-w-0">
                                                    <h3 className="text-xs sm:text-sm font-bold text-slate-900 uppercase tracking-wider leading-snug">
                                                        <span className="sm:hidden">Thông tin xuất hóa đơn VAT</span>
                                                        <span className="hidden sm:inline">Thông tin Pháp nhân Doanh nghiệp (Xuất hóa đơn VAT)</span>
                                                    </h3>
                                                    <p className="text-[11px] text-slate-500 mt-0.5">
                                                        Dành cho khách đi công tác cần hóa đơn điện tử GTGT hợp lệ để quyết toán với công ty
                                                    </p>
                                                </div>
                                            </div>
                                            <span className="px-2.5 py-1 rounded-lg bg-amber-100/80 text-amber-900 text-[10px] font-extrabold uppercase tracking-wider border border-amber-300/80 shadow-2xs shrink-0 whitespace-nowrap">
                                                VAT Invoice
                                            </span>
                                        </div>

                                        <div className="space-y-3">
                                            <div>
                                                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                                    Tên công ty / Doanh nghiệp <span className="text-rose-500">*</span>
                                                </label>
                                                <input
                                                    type="text"
                                                    placeholder="Ví dụ: Công ty Cổ phần Công nghệ và Truyền thông TA"
                                                    value={companyName}
                                                    onChange={(e) => setCompanyName(e.target.value)}
                                                    required
                                                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-sm text-slate-900 placeholder:text-[11px] sm:placeholder:text-xs placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                                />
                                            </div>

                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                <div>
                                                    <div className="flex items-center justify-between mb-1.5">
                                                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                                                            Mã số thuế (MST) <span className="text-rose-500">*</span>
                                                        </label>
                                                        <span className="text-[10px] text-slate-400">10 số hoặc 13 số</span>
                                                    </div>
                                                    <input
                                                        type="text"
                                                        placeholder="Ví dụ: 0101234567 hoặc 0101234567-001"
                                                        value={companyTaxCode}
                                                        onChange={(e) => {
                                                            const val = e.target.value.trim();
                                                            setCompanyTaxCode(val);
                                                            if (val) {
                                                                const err = validateTaxCode(val);
                                                                setTaxCodeError(err);
                                                            } else {
                                                                setTaxCodeError('');
                                                            }
                                                        }}
                                                        required
                                                        className={`w-full px-4 py-2.5 bg-white border rounded-xl text-base sm:text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-[11px] sm:placeholder:text-xs placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-sky-500/20 transition ${
                                                            taxCodeError ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-sky-500'
                                                        }`}
                                                    />
                                                    {taxCodeError && (
                                                        <p className="text-[11px] text-rose-600 mt-1 font-medium flex items-center gap-1">
                                                            <AlertCircle className="w-3.5 h-3.5 text-rose-500" /> {taxCodeError}
                                                        </p>
                                                    )}
                                                </div>

                                                <div>
                                                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                                        Địa chỉ trụ sở công ty <span className="text-rose-500">*</span>
                                                    </label>
                                                    <input
                                                        type="text"
                                                        placeholder="Địa chỉ đăng ký kinh doanh..."
                                                        value={companyAddress}
                                                        onChange={(e) => setCompanyAddress(e.target.value)}
                                                        required
                                                        className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-sm text-slate-900 placeholder:text-[11px] sm:placeholder:text-xs placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                                    />
                                                </div>
                                            </div>

                                            <div>
                                                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                                    Email nhận hóa đơn VAT điện tử
                                                </label>
                                                <input
                                                    type="email"
                                                    placeholder="Ví dụ: ketoan@congty.vn (Mặc định gửi về email người đặt nếu bỏ trống)"
                                                    value={invoiceEmail}
                                                    onChange={(e) => setInvoiceEmail(e.target.value)}
                                                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-sm text-slate-900 placeholder:text-[11px] sm:placeholder:text-xs placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                                />
                                            </div>

                                            <div className="pt-2.5 border-t border-slate-200/80 text-[11px] text-slate-600 flex items-center justify-between flex-wrap gap-2">
                                                <span className="inline-flex items-center gap-1.5">
                                                    <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                                    Quý khách cần đặt từ 3 phòng trở lên cho cả đoàn du lịch / công ty?
                                                </span>
                                                <Link
                                                    to="/corporate-booking"
                                                    className="font-bold text-amber-600 hover:text-amber-700 underline flex items-center gap-1 transition"
                                                >
                                                    <span>Xem trang Đặt phòng theo đoàn (B2B)</span>
                                                    <ArrowRight className="w-3.5 h-3.5" />
                                                </Link>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                <div className="space-y-4">
                                    {/* Họ và tên */}
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                            Họ và tên khách hàng <span className="text-rose-500">*</span>
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="Ví dụ: Nguyễn Văn A (theo CCCD/Hộ chiếu)"
                                            value={guestName}
                                            onChange={(e) => setGuestName(e.target.value)}
                                            required
                                            className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100 focus:bg-white border border-slate-200 rounded-2xl text-base sm:text-sm text-slate-900 placeholder:text-[11px] sm:placeholder:text-xs placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                        />
                                    </div>

                                    {/* Số CCCD / Hộ chiếu */}
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                            Số CCCD / Hộ chiếu (Passport) <span className="text-rose-500">*</span>
                                        </label>

                                        <div className="relative">
                                            <input
                                                type="text"
                                                maxLength={15}
                                                placeholder="Nhập số CCCD (12 số) hoặc số Hộ chiếu"
                                                value={identityCard}
                                                onChange={(e) => {
                                                    setIdentityCard(e.target.value.toUpperCase());
                                                    if (bookingError) setBookingError('');
                                                }}
                                                required
                                                className="w-full pl-11 pr-4 py-3 bg-slate-50 hover:bg-slate-100 focus:bg-white border border-slate-200 rounded-2xl text-base sm:text-sm font-mono font-medium text-slate-900 placeholder:font-sans placeholder:text-[11px] sm:placeholder:text-xs placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                            />
                                            <span className="absolute left-3.5 top-3.5 text-slate-400">
                                                <IdCard className="w-4 h-4" />
                                            </span>
                                        </div>

                                        {/* Ghi chú hướng dẫn */}
                                        <div className="mt-1.5 text-[11px]">
                                            {isAuthenticated && !hasProfileIdCard ? (
                                                <p className="text-amber-600 flex items-center gap-1.5 font-medium">
                                                    <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                                    <span>Số CCCD bạn nhập sẽ được tự động lưu vào hồ sơ cá nhân cho các lần sau.</span>
                                                </p>
                                            ) : (
                                                <p className="text-slate-400">
                                                    Thông tin bắt buộc để làm thủ tục nhận phòng. Bạn có thể chỉnh sửa nếu đặt hộ người khác.
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        {/* Số điện thoại */}
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                                Số điện thoại liên hệ <span className="text-rose-500">*</span>
                                            </label>
                                            <input
                                                type="tel"
                                                placeholder="Ví dụ: 0901 234 567"
                                                value={guestPhone}
                                                onChange={(e) => setGuestPhone(e.target.value)}
                                                required
                                                className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100 focus:bg-white border border-slate-200 rounded-2xl text-base sm:text-sm text-slate-900 placeholder:text-[11px] sm:placeholder:text-xs placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                            />
                                        </div>

                                        {/* Email */}
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                                Địa chỉ Email nhận mã xác nhận <span className="text-rose-500">*</span>
                                            </label>
                                            <input
                                                type="email"
                                                placeholder="Ví dụ: email@domain.com"
                                                value={guestEmail}
                                                onChange={(e) => setGuestEmail(e.target.value)}
                                                required
                                                className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100 focus:bg-white border border-slate-200 rounded-2xl text-base sm:text-sm text-slate-900 placeholder:text-[11px] sm:placeholder:text-xs placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                            />
                                        </div>
                                    </div>

                                    {/* Số lượng khách */}
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                            Số lượng khách lưu trú
                                        </label>
                                        <div className="flex flex-wrap items-center gap-3">
                                            <div className="flex items-center space-x-3 bg-slate-50 p-2 rounded-2xl border border-slate-200">
                                                <button
                                                    type="button"
                                                    onClick={() => setGuestCount(Math.max(1, guestCount - 1))}
                                                    className="w-10 h-10 sm:w-8 sm:h-8 rounded-xl bg-white border border-slate-200 font-bold text-slate-700 hover:bg-sky-50 hover:text-sky-800 hover:border-sky-300 transition cursor-pointer flex items-center justify-center"
                                                >
                                                    -
                                                </button>
                                                <span className="text-xs font-bold text-slate-900 px-2">
                                                    {guestCount} Người lớn
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => setGuestCount(Math.min(room.capacity || 4, guestCount + 1))}
                                                    className="w-10 h-10 sm:w-8 sm:h-8 rounded-xl bg-white border border-slate-200 font-bold text-slate-700 hover:bg-sky-50 hover:text-sky-800 hover:border-sky-300 transition cursor-pointer flex items-center justify-center"
                                                >
                                                    +
                                                </button>
                                            </div>
                                            <span className="text-xs text-slate-400">
                                                Sức chứa tối đa: {room?.capacity || 2} người lớn
                                            </span>
                                        </div>
                                    </div>

                                    {/* PHÂN ĐỊNH: NGƯỜI ĐẶT ĐẠI DIỆN vs NGƯỜI LƯU TRÚ THỰC TẾ (CHỈ ÁP DỤNG KHI ĐẶT CHO CÔNG TY / ĐI CÔNG TÁC) */}
                                    {customerType === 'CORPORATE' && (
                                        <div className="pt-2">
                                            <label className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200 hover:bg-amber-50/40 cursor-pointer transition">
                                                <input
                                                    type="checkbox"
                                                    checked={isBookerTheGuest}
                                                    onChange={(e) => setIsBookerTheGuest(e.target.checked)}
                                                    className="w-4 h-4 rounded text-amber-600 mt-0.5 cursor-pointer accent-amber-600 shrink-0"
                                                />
                                                <div className="text-xs flex-1 min-w-0">
                                                    <span className="font-bold text-slate-900 block">
                                                        Tôi đồng thời là người nhận phòng & lưu trú thực tế
                                                    </span>
                                                    <span className="text-slate-500 text-[11px] block mt-0.5 leading-relaxed">
                                                        Bỏ chọn nếu bạn là <strong>Nhân sự (HR) / Thư ký / Đại diện công ty</strong> đặt phòng cho cấp trên hoặc đồng nghiệp đi công tác (người đặt không trực tiếp đến ở).
                                                    </span>
                                                </div>
                                            </label>
                                        </div>
                                    )}

                                    {/* KHAI BÁO DANH SÁCH NHÂN SỰ / KHÁCH LƯU TRÚ THỰC TẾ (CHỈ ÁP DỤNG KHI ĐẶT CHO CÔNG TY) */}
                                    {customerType === 'CORPORATE' && (() => {
                                        const roomCap = Number(room?.capacity || 2);
                                        const currentTotalGuests = (isBookerTheGuest ? 1 : 0) + actualGuests.length;
                                        const isMaxCapacityReached = currentTotalGuests >= roomCap;

                                        return (
                                            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                                                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                                                    <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
                                                        <Users className="w-4 h-4 text-sky-600 shrink-0 mt-0.5 sm:mt-0" />
                                                        <div className="min-w-0">
                                                            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider leading-snug">
                                                                Danh sách người lưu trú ({isBookerTheGuest ? 1 + actualGuests.filter(g => g.full_name?.trim()).length : actualGuests.filter(g => g.full_name?.trim()).length}/{roomCap})
                                                            </h4>
                                                            <p className="text-[10px] text-slate-500">
                                                                Khai báo trước thông tin để Lễ tân đối chiếu và làm thủ tục check-in nhanh chóng
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        disabled={isMaxCapacityReached}
                                                        onClick={() => {
                                                            if (isMaxCapacityReached) return;
                                                            setActualGuests(prev => [...prev, { full_name: '', id_type: 'CCCD', identity_card: '', phone_number: '', is_primary: false }]);
                                                        }}
                                                        className={`min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 font-bold text-xs sm:text-[11px] rounded-lg transition flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                                                            isMaxCapacityReached
                                                                ? 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed opacity-70'
                                                                : 'bg-white hover:bg-amber-50 text-amber-800 border border-amber-300 shadow-2xs'
                                                        }`}
                                                        title={isMaxCapacityReached ? `Phòng này chỉ ở tối đa ${roomCap} người lớn` : 'Thêm người ở cùng phòng'}
                                                    >
                                                        <Plus className="w-3.5 h-3.5" />
                                                        <span>Thêm người ở</span>
                                                        <span className="text-[10px] opacity-75">({currentTotalGuests}/{roomCap})</span>
                                                    </button>
                                                </div>

                                                {/* THÔNG BÁO GIỚI HẠN SỨC CHỨA THEO QUY ĐỊNH PHÒNG */}
                                                {isMaxCapacityReached && (
                                                    <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs flex items-center gap-2 animate-in fade-in">
                                                        <Info className="w-4 h-4 text-amber-600 shrink-0" />
                                                        <span className="leading-tight text-[11px]">
                                                            Đã đạt sức chứa tối đa của hạng phòng (<strong>{roomCap} người lớn</strong>). Nếu có thêm người hoặc đoàn đông, quý khách vui lòng đặt thêm phòng hoặc liên hệ lễ tân.
                                                        </span>
                                                    </div>
                                                )}

                                                <div className="space-y-2.5">
                                                    {actualGuests.map((guest, idx) => (
                                                        <div key={idx} className="p-3 bg-white rounded-xl border border-slate-200 space-y-2 shadow-2xs">
                                                            <div className="flex items-start sm:items-center justify-between gap-2 text-xs">
                                                                <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
                                                                    <span className="font-bold text-slate-800">
                                                                        #{idx + 1}. Khách lưu trú
                                                                    </span>
                                                                    {idx === 0 && !isBookerTheGuest && (
                                                                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9.5px] font-bold whitespace-nowrap shrink-0">
                                                                            Nhận phòng chính
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                {actualGuests.length > 1 && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setActualGuests(prev => prev.filter((_, i) => i !== idx))}
                                                                        className="text-rose-500 hover:text-rose-700 text-[11px] font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0"
                                                                    >
                                                                        <Trash2 className="w-3 h-3 shrink-0" />
                                                                        <span>Xóa</span>
                                                                    </button>
                                                                )}
                                                            </div>

                                                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                                                                {/* Họ và tên */}
                                                                <div className="sm:col-span-4">
                                                                    <input
                                                                        type="text"
                                                                        placeholder="Họ và tên khách/nhân sự *"
                                                                        value={guest.full_name}
                                                                        onChange={(e) => {
                                                                            const val = e.target.value;
                                                                            setActualGuests(prev => prev.map((g, i) => i === idx ? { ...g, full_name: val } : g));
                                                                        }}
                                                                        className="w-full px-3 py-2 sm:py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs font-medium focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-500"
                                                                    />
                                                                </div>

                                                                {/* Loại giấy tờ: CCCD hoặc Hộ chiếu */}
                                                                <div className="sm:col-span-2">
                                                                    <select
                                                                        value={guest.id_type || 'CCCD'}
                                                                        onChange={(e) => {
                                                                            const val = e.target.value;
                                                                            setActualGuests(prev => prev.map((g, i) => i === idx ? { ...g, id_type: val } : g));
                                                                        }}
                                                                        className="w-full px-2 py-2 sm:py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs text-slate-800 font-semibold focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer"
                                                                    >
                                                                        <option value="CCCD">CCCD</option>
                                                                        <option value="PASSPORT">Hộ chiếu</option>
                                                                    </select>
                                                                </div>

                                                                {/* Số giấy tờ */}
                                                                <div className="sm:col-span-3">
                                                                    <input
                                                                        type="text"
                                                                        placeholder={guest.id_type === 'PASSPORT' ? 'Số Hộ chiếu...' : 'Số CCCD...'}
                                                                        value={guest.identity_card}
                                                                        onChange={(e) => {
                                                                            const val = e.target.value;
                                                                            setActualGuests(prev => prev.map((g, i) => i === idx ? { ...g, identity_card: val.toUpperCase() } : g));
                                                                        }}
                                                                        className="w-full px-3 py-2 sm:py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs font-mono focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-500"
                                                                    />
                                                                </div>

                                                                {/* Số ĐT */}
                                                                <div className="sm:col-span-3">
                                                                    <input
                                                                        type="tel"
                                                                        placeholder="Số ĐT nhận phòng"
                                                                        value={guest.phone_number}
                                                                        onChange={(e) => {
                                                                            const val = e.target.value;
                                                                            setActualGuests(prev => prev.map((g, i) => i === idx ? { ...g, phone_number: val } : g));
                                                                        }}
                                                                        className="w-full px-3 py-2 sm:py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-500"
                                                                    />
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        );
                                    })()}
                                </div>
                            </div>

                            {/* THẺ: NÂNG TẦM KỲ NGHỈ - DỊCH VỤ GỢI Ý ĐI KÈM (UPSELLING ADD-ON SERVICES) */}
                            <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-8 shadow-xs">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5 pb-4 border-b border-slate-100">
                                    <div className="flex items-start sm:items-center gap-3 flex-1 min-w-0">
                                        <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-sky-600 to-blue-600 text-white flex items-center justify-center text-lg shadow-md shadow-sky-900/15 shrink-0">
                                            <BellRing className="w-5 h-5 text-white" />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                                <h2 className="font-sans font-bold text-base sm:text-lg text-slate-900 leading-snug">
                                                    <span className="sm:hidden">Dịch vụ gợi ý đi kèm</span>
                                                    <span className="hidden sm:inline">Nâng tầm kỳ nghỉ - Dịch vụ gợi ý đi kèm</span>
                                                </h2>
                                                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200/70 text-[10px] font-bold uppercase tracking-wider shrink-0">
                                                    Gợi ý
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    {selectedServicesArray.length > 0 && (
                                        <div className="shrink-0 flex flex-wrap items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 rounded-2xl bg-sky-50/70 border border-sky-200/80 text-xs font-bold shadow-2xs self-start sm:self-center max-w-full">
                                            <span className="text-sky-900 flex items-center gap-1.5">
                                                <CheckCircle2 className="w-3.5 h-3.5 text-sky-600" />
                                                <span>Đã chọn:</span>
                                            </span>
                                            <span className="px-2 py-0.5 rounded-lg bg-sky-100 text-sky-800 font-extrabold text-xs">
                                                {selectedServicesArray.length} dịch vụ
                                            </span>
                                            <span className="text-sky-300">•</span>
                                            <span className="text-emerald-700 font-black tracking-tight">
                                                +{totalServicesAmount.toLocaleString('vi-VN')} ₫
                                            </span>
                                        </div>
                                    )}
                                </div>

                                {/* BỘ LỌC DANH MỤC NHANH (TABS) */}
                                {serviceCategories.length > 2 && (
                                    <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-4 scrollbar-none text-xs">
                                        {serviceCategories.map((catName) => {
                                            const isActive = serviceFilter === catName;
                                            return (
                                                <button
                                                    key={catName}
                                                    type="button"
                                                    onClick={() => {
                                                        setServiceFilter(catName);
                                                        setIsExpandedServices(false);
                                                    }}
                                                    className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition cursor-pointer ${isActive
                                                        ? 'bg-slate-900 text-white shadow-sm'
                                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                                        }`}
                                                >
                                                    {catName === 'all' ? 'Tất cả dịch vụ' : catName}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}

                                {/* DANH SÁCH CÁC DỊCH VỤ CARD */}
                                {loadingServices ? (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        {[1, 2, 3, 4].map((i) => (
                                            <div key={i} className="h-28 bg-slate-100 rounded-2xl animate-pulse"></div>
                                        ))}
                                    </div>
                                ) : filteredServices.length === 0 ? (
                                    <div className="py-8 text-center text-xs text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                                        Chưa có dịch vụ nào trong danh mục này.
                                    </div>
                                ) : (
                                    <div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            {displayedServices.map((svc) => {
                                                const isSelected = Boolean(selectedServices[svc.id]);
                                                const currentQty = selectedServices[svc.id] || 1;
                                                const svcImg = svc.display_image || svc.image_url || 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=400&q=80';
                                                const priceNum = Number(svc.price || 0);
                                                const isTransportSvcCard = isCheckoutTransportService(svc);
                                                const displaySvcCat = isTransportSvcCard ? 'Đưa đón & Vận chuyển' : svc.category_name;

                                                return (
                                                    <div
                                                        key={svc.id}
                                                        className={`group relative rounded-2xl border p-4 transition-all duration-200 flex flex-col justify-between ${isSelected
                                                            ? 'border-sky-400 bg-sky-50/45 shadow-md shadow-sky-900/5 ring-1 ring-sky-400/30'
                                                            : 'border-slate-200 bg-white hover:border-sky-300 hover:shadow-xs'
                                                            }`}
                                                    >
                                                        <div className="flex gap-3.5 items-start">
                                                            {/* Checkbox chọn dịch vụ */}
                                                            <div className="pt-0.5">
                                                                <input
                                                                    type="checkbox"
                                                                    id={`svc-check-${svc.id}`}
                                                                    checked={isSelected}
                                                                    onChange={() => handleToggleService(svc.id)}
                                                                    className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500 border-slate-300 cursor-pointer accent-sky-600"
                                                                />
                                                            </div>

                                                            {/* Ảnh đại diện dịch vụ */}
                                                            <div className="w-16 h-16 sm:w-18 sm:h-18 rounded-xl overflow-hidden shrink-0 relative border border-slate-100 bg-slate-50">
                                                                <img
                                                                    src={svcImg}
                                                                    alt={svc.name}
                                                                    loading="lazy"
                                                                    decoding="async"
                                                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                                                    onError={(e) => {
                                                                        e.target.src = 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=400&q=80';
                                                                    }}
                                                                />
                                                            </div>

                                                            {/* Thông tin dịch vụ */}
                                                            <div className="flex-1 min-w-0">
                                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                                    {displaySvcCat && (
                                                                        <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md ${
                                                                            isTransportSvcCard
                                                                                ? 'bg-sky-100/80 text-sky-800'
                                                                                : 'text-slate-500 bg-slate-100'
                                                                        }`}>
                                                                            {isTransportSvcCard && <Car className="w-3 h-3 text-sky-600 shrink-0" />}
                                                                            <span>{displaySvcCat}</span>
                                                                        </span>
                                                                    )}
                                                                    {isTransportSvcCard && (
                                                                        <span className="text-[9.5px] font-bold text-sky-700 bg-white border border-sky-200 px-1.5 py-0.5 rounded-md">
                                                                            Đặt trước Check-in
                                                                        </span>
                                                                    )}
                                                                </div>

                                                                <h4
                                                                    onClick={() => handleToggleService(svc.id)}
                                                                    className="font-bold text-xs sm:text-sm text-slate-900 mt-1 cursor-pointer hover:text-sky-700 transition truncate"
                                                                    title={svc.name}
                                                                >
                                                                    {svc.name}
                                                                </h4>

                                                                {svc.description && (
                                                                    <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                                                                        {svc.description}
                                                                    </p>
                                                                )}

                                                                <div className="mt-1.5 font-bold text-xs text-slate-900">
                                                                    {priceNum.toLocaleString('vi-VN')}{' '}
                                                                    <span className="text-[10px] font-semibold text-slate-500">
                                                                        VNĐ{isTransportSvcCard ? ' / chuyến' : ''}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </div>

                                                        {/* Khu vực Tùy chỉnh số lượng khi đã chọn */}
                                                        {isSelected && (
                                                            <div className="mt-2.5 sm:mt-3 pt-2.5 sm:pt-3 border-t border-sky-200/70 flex items-center justify-between gap-2 text-xs animate-in fade-in duration-200">
                                                                <span className="text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                                                                    <span className="sm:hidden">Số lượng:</span>
                                                                    <span className="hidden sm:inline">Số lượng sử dụng:</span>
                                                                </span>

                                                                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                                                                    <div className="inline-flex items-center bg-white border border-sky-300 rounded-xl shadow-xs overflow-hidden shrink-0">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleUpdateServiceQty(svc.id, -1)}
                                                                            className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center font-bold text-slate-600 hover:bg-sky-50 active:bg-sky-100 transition cursor-pointer"
                                                                            title="Giảm số lượng"
                                                                        >
                                                                            -
                                                                        </button>
                                                                        <span className="w-7 sm:w-8 text-center font-bold text-slate-900 text-xs tabular-nums">
                                                                            {currentQty}
                                                                        </span>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleUpdateServiceQty(svc.id, 1)}
                                                                            className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center font-bold text-slate-600 hover:bg-sky-50 active:bg-sky-100 transition cursor-pointer"
                                                                            title="Tăng số lượng"
                                                                        >
                                                                            +
                                                                        </button>
                                                                    </div>

                                                                    <span className="text-[11px] font-extrabold text-slate-900 whitespace-nowrap tabular-nums">
                                                                        = {(priceNum * currentQty).toLocaleString('vi-VN')} ₫
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>

                                        {/* Thông tin chuyến xe đón sân bay nếu khách có chọn dịch vụ đưa đón đi kèm */}
                                        {selectedServicesArray.some((it) => {
                                            const txt = `${it.name || ''} ${it.category_name || ''}`.toLowerCase();
                                            return it.category_type === 'transport' || ['sân bay', 'xe', 'đưa đón', 'transfer', 'airport', 'shuttle', 'đón tiễn'].some((k) => txt.includes(k));
                                        }) && (
                                            <div className="mt-4 p-3.5 sm:p-4 rounded-2xl bg-sky-50/80 border border-sky-200 space-y-3 text-left">
                                                <div className="flex items-start sm:items-center justify-between gap-2">
                                                    <div className="font-bold text-xs text-sky-950 flex items-center gap-1.5 min-w-0">
                                                        <Car className="w-4 h-4 text-sky-600 shrink-0" />
                                                        <span className="leading-snug">
                                                            <span className="sm:hidden">Lịch trình xe đưa đón</span>
                                                            <span className="hidden sm:inline">Thông tin chuyến xe đưa đón sân bay (Điều vận sẽ sắp xếp đúng giờ)</span>
                                                        </span>
                                                    </div>
                                                    <span className="text-[10px] font-bold text-sky-700 bg-white px-2 py-0.5 rounded-full border border-sky-200 whitespace-nowrap shrink-0">
                                                        Đón trước Check-in
                                                    </span>
                                                </div>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                                                    <div>
                                                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Chiều di chuyển</label>
                                                        <select
                                                            value={transportAddon.trip_type}
                                                            onChange={(e) => {
                                                                const v = e.target.value;
                                                                setTransportAddon((prev) => ({
                                                                    ...prev,
                                                                    trip_type: v,
                                                                    pickup_location: v === 'dropoff' ? 'Sảnh Khách sạn TA Đà Nẵng' : 'Sân bay Quốc tế Đà Nẵng'
                                                                }));
                                                            }}
                                                            className="w-full min-h-[42px] sm:min-h-0 px-3 py-2 bg-white border border-sky-200 rounded-xl text-base sm:text-xs font-semibold text-slate-800 focus:outline-none focus:border-sky-500"
                                                        >
                                                            <option value="pickup">Đón Sân bay / Ga → Khách sạn</option>
                                                            <option value="dropoff">Tiễn Khách sạn → Sân bay / Ga</option>
                                                            <option value="round_trip">Khứ hồi (Đón &amp; Tiễn)</option>
                                                        </select>
                                                    </div>
                                                    <div>
                                                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Mã chuyến bay / Mã tàu</label>
                                                        <input
                                                            type="text"
                                                            value={transportAddon.flight_code}
                                                            onChange={(e) => setTransportAddon((prev) => ({ ...prev, flight_code: e.target.value.toUpperCase() }))}
                                                            placeholder="VD: VN123, VJ620..."
                                                            className="w-full min-h-[42px] sm:min-h-0 px-3 py-2 bg-white border border-sky-200 rounded-xl text-base sm:text-xs font-mono font-bold uppercase text-slate-900 focus:outline-none focus:border-sky-500"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Ngày giờ đón dự kiến</label>
                                                        <input
                                                            type="datetime-local"
                                                            value={transportAddon.pickup_time || getDefaultTransportPickupTime(checkInDate)}
                                                            min={formatLocalDateTimeInput(new Date())}
                                                            max={checkOutDate ? `${String(checkOutDate).split('T')[0]}T23:59` : undefined}
                                                            onChange={(e) => setTransportAddon((prev) => ({ ...prev, pickup_time: e.target.value }))}
                                                            className="w-full min-w-0 max-w-full appearance-none min-h-[42px] sm:min-h-0 px-3 py-2 bg-white border border-sky-200 rounded-xl text-base sm:text-xs font-semibold text-slate-800 focus:outline-none focus:border-sky-500"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Hành lý (Tùy chọn)</label>
                                                        <input
                                                            type="text"
                                                            value={transportAddon.luggage}
                                                            onChange={(e) => setTransportAddon((prev) => ({ ...prev, luggage: e.target.value }))}
                                                            placeholder="VD: 2 vali lớn, ghế em bé..."
                                                            className="w-full min-h-[42px] sm:min-h-0 px-3 py-2 bg-white border border-sky-200 rounded-xl text-base sm:text-xs text-slate-800 focus:outline-none focus:border-sky-500"
                                                        />
                                                    </div>
                                                    <div className="sm:col-span-2">
                                                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Điểm đón / Cổng đón</label>
                                                        <input
                                                            type="text"
                                                            value={transportAddon.pickup_location}
                                                            onChange={(e) => setTransportAddon((prev) => ({ ...prev, pickup_location: e.target.value }))}
                                                            placeholder="Cổng đến Quốc nội - Sân bay Đà Nẵng"
                                                            className="w-full min-h-[42px] sm:min-h-0 px-3 py-2 bg-white border border-sky-200 rounded-xl text-base sm:text-xs text-slate-800 focus:outline-none focus:border-sky-500"
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        {/* Nút Xem thêm / Thu gọn khi danh sách nhiều dịch vụ */}
                                        {shouldShowExpandButton && (
                                            <div className="mt-4 text-center">
                                                <button
                                                    type="button"
                                                    onClick={() => setIsExpandedServices(!isExpandedServices)}
                                                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-slate-100 hover:bg-sky-50 hover:text-sky-800 hover:border-sky-300 text-slate-700 text-xs font-bold transition-all border border-slate-200 shadow-2xs cursor-pointer active:scale-95"
                                                >
                                                    {isExpandedServices ? (
                                                        <>
                                                            <span>Thu gọn danh sách dịch vụ</span>
                                                            <ChevronUp className="w-4 h-4" />
                                                        </>
                                                    ) : (
                                                        <>
                                                            <span>Xem thêm {filteredServices.length - INITIAL_SERVICES_LIMIT} dịch vụ tiện ích khác</span>
                                                            <ChevronDown className="w-4 h-4" />
                                                        </>
                                                    )}
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* Footer tóm tắt dịch vụ tiện ích */}
                                {selectedServicesArray.length > 0 && (
                                    <div className="mt-4 p-3.5 bg-sky-50/60 rounded-2xl border border-sky-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                                        <div className="flex items-center gap-2 text-sky-900 font-medium">
                                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                            <span>
                                                Đã thêm <strong>{selectedServicesArray.length} tiện ích</strong> vào đơn đặt phòng. Tiền dịch vụ sẽ được cộng gộp vào tổng hóa đơn.
                                            </span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setSelectedServices({})}
                                            className="text-[11px] font-bold text-rose-600 hover:underline self-end sm:self-auto cursor-pointer"
                                        >
                                            Xóa toàn bộ dịch vụ đã chọn
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* THẺ 3: MÃ GIẢM GIÁ (PROMO CODE) */}
                            <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-8 shadow-xs">
                                <div className="flex items-center gap-3 mb-4 pb-3 border-b border-slate-100">
                                    <div className="w-10 h-10 rounded-2xl bg-sky-50 border border-sky-100 text-sky-600 flex items-center justify-center text-lg font-bold shadow-2xs shrink-0">
                                        <Tag className="w-5 h-5 text-sky-600" />
                                    </div>
                                    <div className="min-w-0">
                                        <h2 className="font-sans font-bold text-base sm:text-lg text-slate-900 leading-snug">
                                            <span className="sm:hidden">Mã giảm giá &amp; Khuyến mãi</span>
                                            <span className="hidden sm:inline">Mã giảm giá &amp; Khuyến mãi (Promo Code)</span>
                                        </h2>
                                    </div>
                                </div>

                                {!appliedPromo ? (
                                    <div>
                                        <div className="flex gap-2">
                                            <div className="relative flex-1 min-w-0">
                                                <input
                                                    type="text"
                                                    placeholder="Nhập mã (VD: WELCOME10, TADANANG)"
                                                    value={promoInput}
                                                    onChange={(e) => {
                                                        setPromoInput(e.target.value.toUpperCase());
                                                        setPromoError('');
                                                    }}
                                                    className="w-full px-3.5 sm:px-4 py-3 bg-slate-50 hover:bg-slate-100 focus:bg-white border border-slate-200 rounded-2xl text-base sm:text-sm font-semibold uppercase tracking-wider text-slate-900 placeholder:text-[11px] sm:placeholder:text-xs placeholder:text-slate-400 placeholder:font-normal placeholder:capitalize focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                                />
                                            </div>
                                            <button
                                                type="button"
                                                onClick={handleApplyPromo}
                                                disabled={isApplyingPromo || !promoInput.trim()}
                                                className="px-4 sm:px-6 py-3 min-h-[44px] bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 disabled:from-slate-200 disabled:via-slate-200 disabled:to-slate-200 disabled:text-slate-400 text-white rounded-2xl text-xs font-bold shadow-md shadow-sky-900/15 transition transform active:scale-95 flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                                            >
                                                {isApplyingPromo ? (
                                                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                                                ) : (
                                                    <span>Áp dụng</span>
                                                )}
                                            </button>
                                        </div>

                                        {/* Gợi ý mã có sẵn */}
                                        <div className="flex items-center gap-2 mt-3 flex-wrap">
                                            <span className="text-[11px] text-slate-400">Mã gợi ý:</span>
                                            {['WELCOME10', 'TADANANG', 'VIP2026'].map((code) => (
                                                <button
                                                    key={code}
                                                    type="button"
                                                    onClick={() => setPromoInput(code)}
                                                    className="min-h-[36px] sm:min-h-0 px-3 py-1.5 sm:py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 text-[11px] font-bold border border-sky-200/80 transition cursor-pointer"
                                                >
                                                    {code} (-10%)
                                                </button>
                                            ))}
                                        </div>

                                        {promoError && (
                                            <p className="text-xs text-rose-600 font-medium mt-2 flex items-center gap-1.5">
                                                <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                                                <span>{promoError}</span>
                                            </p>
                                        )}
                                    </div>
                                ) : (
                                    <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 sm:p-4 flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0 flex-1">
                                            <span className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-sm shrink-0">
                                                <Check className="w-4 h-4 text-white" />
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <strong className="text-xs font-bold text-emerald-900 block truncate">
                                                    Đã áp dụng mã: {appliedPromo.code}
                                                </strong>
                                                <span className="text-xs text-emerald-700 block">
                                                    Đã giảm: -{discountAmount.toLocaleString('vi-VN')} VND vào tổng đơn
                                                </span>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={handleRemovePromo}
                                            className="px-3 py-1.5 rounded-xl bg-white hover:bg-rose-50 text-rose-600 hover:text-rose-700 text-xs font-bold border border-rose-200 transition cursor-pointer whitespace-nowrap shrink-0"
                                        >
                                            Hủy bỏ
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* THẺ 4: YÊU CẦU ĐẶC BIỆT & GHI CHÚ */}
                            <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-8 shadow-xs">
                                <div className="flex items-center gap-3 mb-4 pb-3 border-b border-slate-100">
                                    <div className="w-10 h-10 rounded-2xl bg-sky-50 border border-sky-100 text-sky-600 flex items-center justify-center text-lg font-bold shadow-2xs shrink-0">
                                        <FileText className="w-5 h-5 text-sky-600" />
                                    </div>
                                    <div className="min-w-0">
                                        <h2 className="font-sans font-bold text-base sm:text-lg text-slate-900 leading-snug">
                                            Yêu cầu đặc biệt &amp; Ghi chú
                                        </h2>
                                    </div>
                                </div>

                                <textarea
                                    rows="3"
                                    placeholder="Ví dụ: Cần phòng tầng cao, view thoáng, hỗ trợ nhận phòng sớm lúc 13:00, chuẩn bị bánh kỉ niệm..."
                                    value={note}
                                    onChange={(e) => setNote(e.target.value)}
                                    className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100 focus:bg-white border border-slate-200 rounded-2xl text-base sm:text-sm text-slate-900 placeholder:text-[11px] sm:placeholder:text-xs placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                />

                                {/* Chips chọn nhanh */}
                                <div className="flex flex-wrap gap-2 mt-3">
                                    {[
                                        'Phòng tầng cao',
                                        'Phòng không hút thuốc',
                                        'Nhận phòng sớm',
                                        'Bánh kỉ niệm ngày cưới',
                                        'Xe đưa đón sân bay'
                                    ].map((tag) => (
                                        <button
                                            key={tag}
                                            type="button"
                                            onClick={() => {
                                                if (!note.includes(tag)) {
                                                    setNote(note ? `${note}, ${tag}` : tag);
                                                }
                                            }}
                                            className="min-h-[36px] sm:min-h-0 px-3 py-1.5 sm:py-1 rounded-lg bg-slate-100 hover:bg-sky-50 hover:text-sky-800 hover:border-sky-200 text-slate-600 text-[11px] font-medium transition border border-transparent cursor-pointer"
                                        >
                                            + {tag}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* THẺ 5: PHƯƠNG THỨC THANH TOÁN */}
                            <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-8 shadow-xs">
                                <div className="flex items-center gap-3 mb-4 pb-3 border-b border-slate-100">
                                    <div className="w-10 h-10 rounded-2xl bg-sky-50 border border-sky-100 text-sky-600 flex items-center justify-center text-lg font-bold shadow-2xs shrink-0">
                                        <CreditCard className="w-5 h-5 text-sky-600" />
                                    </div>
                                    <div className="min-w-0">
                                        <h2 className="font-sans font-bold text-base sm:text-lg text-slate-900 leading-snug">
                                            Phương thức thanh toán
                                        </h2>
                                    </div>
                                </div>

                                <div className="space-y-3">
                                    {/* Cách 1: Thanh toán tại khách sạn */}
                                    <label
                                        onClick={() => setPaymentMethod('reception')}
                                        className={`flex items-start gap-3 p-3.5 sm:p-4 rounded-2xl border cursor-pointer transition ${paymentMethod === 'reception'
                                                ? 'border-sky-500 bg-sky-50/40 ring-1 ring-sky-500/25'
                                                : 'border-slate-200 hover:border-sky-300'
                                            }`}
                                    >
                                        <input
                                            type="radio"
                                            name="payment"
                                            checked={paymentMethod === 'reception'}
                                            onChange={() => setPaymentMethod('reception')}
                                            className="mt-1 text-sky-600 accent-sky-600 cursor-pointer shrink-0"
                                        />
                                        <div className="flex-1 min-w-0">
                                            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                                                <strong className="text-xs sm:text-sm font-bold text-slate-900 leading-snug">
                                                    <span className="sm:hidden">Thanh toán tại quầy Lễ tân</span>
                                                    <span className="hidden sm:inline">Thanh toán trực tiếp tại quầy Lễ tân (Khi nhận phòng)</span>
                                                </strong>
                                                <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-bold uppercase whitespace-nowrap shrink-0">
                                                    Khuyên dùng
                                                </span>
                                            </div>
                                            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                                                Chấp nhận tiền mặt, thẻ ghi nợ ATM, thẻ tín dụng nội địa & quốc tế khi quý khách làm thủ tục Check-in.
                                            </p>
                                        </div>
                                    </label>

                                    {/* Cách 2: Chuyển khoản QR */}
                                    <label
                                        onClick={() => setPaymentMethod('vietqr')}
                                        className={`flex items-start gap-3 p-3.5 sm:p-4 rounded-2xl border cursor-pointer transition ${paymentMethod === 'vietqr'
                                                ? 'border-sky-500 bg-sky-50/40 ring-1 ring-sky-500/25'
                                                : 'border-slate-200 hover:border-sky-300'
                                            }`}
                                    >
                                        <input
                                            type="radio"
                                            name="payment"
                                            checked={paymentMethod === 'vietqr'}
                                            onChange={() => setPaymentMethod('vietqr')}
                                            className="mt-1 text-sky-600 accent-sky-600 cursor-pointer shrink-0"
                                        />
                                        <div className="flex-1 min-w-0">
                                            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                                                <strong className="text-xs sm:text-sm font-bold text-slate-900 leading-snug">
                                                    <span className="sm:hidden">Chuyển khoản VietQR tức thì</span>
                                                    <span className="hidden sm:inline">Chuyển khoản VietQR tức thì (Tự động xác nhận)</span>
                                                </strong>
                                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 whitespace-nowrap shrink-0">
                                                    Miễn phí 24/7
                                                </span>
                                            </div>
                                            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                                                Mã QR thanh toán VietQR chính thức sẽ hiển thị ngay sau khi quý khách bấm nút <strong>"Xác nhận đặt phòng"</strong> bên dưới.
                                            </p>
                                        </div>
                                    </label>
                                </div>
                            </div>
                        </div>

                        {/* ========================================================================= */}
                        {/* CỘT PHẢI: TÓM TẮT ĐƠN HÀNG (ORDER SUMMARY - 4 COLS STICKY) */}
                        {/* ========================================================================= */}
                        <OrderSummarySidebar
                            room={room}
                            primaryImage={primaryImage}
                            starCount={starCount}
                            checkInDate={checkInDate}
                            checkOutDate={checkOutDate}
                            nights={nights}
                            pricePerNight={pricePerNight}
                            subtotal={subtotal}
                            selectedServicesArray={selectedServicesArray}
                            totalServicesAmount={totalServicesAmount}
                            userTier={userTier}
                            tierDiscountAmount={tierDiscountAmount}
                            tierDiscountPercent={tierDiscountPercent}
                            appliedPromo={appliedPromo}
                            discountAmount={discountAmount}
                            hotelSettings={hotelSettings}
                            earnedPoints={earnedPoints}
                            finalTotal={finalTotal}
                            bookingError={bookingError}
                            availability={availability}
                            isSubmitting={isSubmitting}
                            formatDateDisplay={formatDateDisplay}
                        />
                    </form>
                )}
            </main>

            {/* ========================================================================= */}
            {/* MODAL XÁC NHẬN THÔNG TIN ĐẶT PHÒNG TRƯỚC KHI TẠO ĐƠN */}
            {/* ========================================================================= */}
            <BookingConfirmationModal
                isOpen={showConfirmModal}
                onClose={() => {
                    setShowConfirmModal(false);
                    setIsSubmitting(false);
                }}
                onConfirm={handleExecuteBooking}
                isSubmitting={isSubmitting}
                modalError={modalError}
                room={room}
                nights={nights}
                roomCount={1}
                guestCount={guestCount}
                checkInDate={checkInDate}
                checkOutDate={checkOutDate}
                guestName={guestName}
                guestPhone={guestPhone}
                guestEmail={guestEmail}
                identityCard={identityCard}
                customerType={customerType}
                companyName={companyName}
                companyTaxCode={companyTaxCode}
                selectedServicesArray={selectedServicesArray}
                roomNetTotal={roomNetTotal}
                totalServicesAmount={totalServicesAmount}
                appliedPromo={appliedPromo}
                discountAmount={discountAmount}
                finalTotal={finalTotal}
                paymentMethod={paymentMethod}
                hotelSettings={hotelSettings}
                formatDateDisplay={formatDateDisplay}
            />

            {/* ========================================================================= */}
            {/* MODAL / MÀN HÌNH CHÚC MỪNG ĐẶT PHÒNG THÀNH CÔNG */}
            {/* ========================================================================= */}
            <BookingSuccessModal
                booking={createdBooking}
                hotelSettings={hotelSettings}
                onPaymentClose={() => setCreatedBooking(null)}
                onPaymentSuccess={() => {
                    try {
                        localStorage.setItem('pms_last_booking_event', Date.now().toString());
                        window.dispatchEvent(new Event('pms_booking_created'));
                    } catch { }
                    setCreatedBooking((prev) => ({
                        ...prev,
                        payment_method: 'vietqr_success',
                        is_paid: true
                    }));
                }}
                formatDateDisplay={formatDateDisplay}
            />

            <Footer />
        </div>
    );
}
