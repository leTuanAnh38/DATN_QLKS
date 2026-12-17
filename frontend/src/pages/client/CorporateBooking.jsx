import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation, useSearchParams, Link } from 'react-router-dom';
import Navbar from '../../components/layout/Navbar';
import Footer from '../../components/layout/Footer';
import { 
    CorporateHeroBanner, 
    CorporateConfirmationModal, 
    CorporateSuccessModal 
} from '../../components/client/corporate';
import { roomService } from '../../services/roomService';
import { hotelService } from '../../services/hotelService';
import { bookingService } from '../../services/bookingService';
import { useAuth } from '../../store/authStore';
import api from '../../services/api';
import { useHotelSettings } from '../../store/hotelSettingStore';
import {
    formatLocalDateTimeInput,
    getDefaultTransportPickupTime,
    validateScheduledDateTime
} from '../../utils/scheduleValidation';
import { 
    Building2, 
    Tag, 
    FileText, 
    Headphones, 
    KeyRound, 
    Check, 
    Percent, 
    ShieldCheck, 
    Receipt, 
    Users, 
    Calendar, 
    ArrowRight,
    AlertCircle,
    BedDouble,
    UserCheck,
    User,
    Scale,
    CreditCard,
    Plus,
    Minus,
    Trash2,
    Search,
    ChevronDown,
    ChevronUp,
    CheckCircle2,
    Bell,
    X,
    CalendarDays,
    FileSpreadsheet,
    Info,
    AlertTriangle,
    Car,
    Plane,
    MapPin,
    Utensils,
    Coffee,
    Sparkles,
    Shirt
} from 'lucide-react';

const renderCorpCategoryIcon = (name = '', icon = '', className = 'w-3 h-3 shrink-0') => {
    const txt = `${name || ''} ${icon || ''}`.toLowerCase();
    if (['xe', 'sân bay', 'đưa đón', 'vận chuyển', 'car', 'transport'].some((k) => txt.includes(k))) {
        return <Car className={className} />;
    }
    if (['ẩm thực', 'món', 'ăn', 'dining', 'food', 'buffet'].some((k) => txt.includes(k))) {
        return <Utensils className={className} />;
    }
    if (['đồ uống', 'trà', 'bar', 'drink', 'coffee', 'rượu'].some((k) => txt.includes(k))) {
        return <Coffee className={className} />;
    }
    if (['spa', 'thư giãn', 'massage', 'trị liệu', 'wellness'].some((k) => txt.includes(k))) {
        return <Sparkles className={className} />;
    }
    if (['giặt', 'ủi', 'tiện ích', 'laundry', 'shirt'].some((k) => txt.includes(k))) {
        return <Shirt className={className} />;
    }
    return <Tag className={className} />;
};

const formatCurrency = (val) => {
    const num = Number(val) || 0;
    return `${num.toLocaleString('vi-VN')} VND`;
};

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

const formatDateToInput = (date) => {
    const d = new Date(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

export default function CorporateBooking() {
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams] = useSearchParams();
    const { user, isAuthenticated } = useAuth();
    const { settings } = useHotelSettings();

    // Data states
    const [categories, setCategories] = useState([]);
    const [isLoadingCategories, setIsLoadingCategories] = useState(true);

    // Dịch vụ khách sạn khả dụng để chọn kèm cho từng phòng (tách riêng Đưa đón sân bay ở cấp đoàn)
    const [availableServices, setAvailableServices] = useState([]);
    const [isLoadingServices, setIsLoadingServices] = useState(false);
    const [activeServicePickerRoomKey, setActiveServicePickerRoomKey] = useState(null);
    const [serviceSearchQuery, setServiceSearchQuery] = useState('');
    const [selectedServiceCategory, setSelectedServiceCategory] = useState('all');

    // Đưa đón sân bay cấp ĐOÀN (tùy chọn — có đầy đủ thông tin chuyến bay, giờ đón, điểm đón)
    const [groupTransport, setGroupTransport] = useState({
        enabled: false,
        service_id: '',
        quantity: 1,
        trip_type: 'pickup',
        flight_code: '',
        pickup_time: '',
        pickup_location: 'Sân bay Quốc tế Đà Nẵng',
        passengers: 2,
        luggage: ''
    });

    // Hình thức thanh toán: 'DEPOSIT_50' (Cọc 50%) hoặc 'FULL' (Thanh toán tất cả 100%)
    const [paymentOption, setPaymentOption] = useState('DEPOSIT_50');

    // Chính sách chi trả dịch vụ phát sinh: 'ROOM_ONLY' (Khách tự trả) hoặc 'ALL_INCLUSIVE' (Công ty chi trả toàn bộ)
    const [billingType, setBillingType] = useState('ROOM_ONLY');

    // Dynamic VietQR Bank Config (Tải từ hệ thống cấu hình ngân hàng)
    const [bankConfig, setBankConfig] = useState({
        bank_bin: '970422',
        account_no: '0344997778',
        account_name: 'KHACH SAN TA DA NANG'
    });

    // Dynamic Hotel Policies from System Settings
    const [hotelSettings, setHotelSettings] = useState({
        group_deposit_percent: 50,
        auto_cancel_minutes: 30,
        vat_percent: 8,
        service_charge_percent: 5,
        check_in_time: '14:00',
        check_out_time: '12:00'
    });

    // Tự động tải cấu hình ngân hàng & Cài đặt hệ thống từ Backend
    useEffect(() => {
        let isMounted = true;
        Promise.allSettled([
            api.get('/payments/config/'),
            api.get('/hotel-settings/')
        ]).then(([bankRes, hotelRes]) => {
            if (!isMounted) return;
            if (bankRes.status === 'fulfilled') {
                const data = bankRes.value.data?.data || bankRes.value.data;
                if (data && data.account_no) {
                    setBankConfig({
                        bank_bin: data.bank_bin || '970422',
                        account_no: data.account_no,
                        account_name: (data.account_name || 'KHACH SAN TA DA NANG').toUpperCase()
                    });
                }
            }
            if (hotelRes.status === 'fulfilled') {
                const hData = hotelRes.value.data?.data || hotelRes.value.data;
                if (hData) {
                    setHotelSettings(prev => ({
                        ...prev,
                        group_deposit_percent: Number(hData.group_deposit_percent) || 50,
                        auto_cancel_minutes: Number(hData.auto_cancel_minutes) || 30,
                        vat_percent: Number(hData.vat_percent) || 8,
                        service_charge_percent: Number(hData.service_charge_percent) || 5,
                        check_in_time: hData.check_in_time || prev.check_in_time,
                        check_out_time: hData.check_out_time || prev.check_out_time
                    }));
                }
            }
        }).catch((err) => {
            console.error('Không thể tải cấu hình ngân hàng hoặc cài đặt khách sạn:', err);
        });
        return () => { isMounted = false; };
    }, []);

    // Corporate Code Validation
    const [corporateCodeInput, setCorporateCodeInput] = useState('');
    const [isValidatingCode, setIsValidatingCode] = useState(false);
    const [appliedPartner, setAppliedPartner] = useState(null);
    const [codeError, setCodeError] = useState('');

    // Dates - Safe local dates with query/state fallback
    const todayStr = useMemo(() => formatDateToInput(new Date()), []);
    const tomorrowStr = useMemo(() => {
        const d = new Date();
        d.setDate(d.getDate() + 1);
        return formatDateToInput(d);
    }, []);

    const initialCheckIn = location.state?.checkInDate || searchParams.get('checkIn') || todayStr;
    const initialCheckOut = location.state?.checkOutDate || searchParams.get('checkOut') || tomorrowStr;

    const [checkInDate, setCheckInDate] = useState(initialCheckIn);
    const [checkOutDate, setCheckOutDate] = useState(initialCheckOut);

    const handleCheckInDateChange = (newCheckIn) => {
        setCheckInDate(newCheckIn);
        if (newCheckIn && (!checkOutDate || checkOutDate <= newCheckIn)) {
            const nextDay = new Date(`${newCheckIn}T00:00:00`);
            if (!Number.isNaN(nextDay.getTime())) {
                nextDay.setDate(nextDay.getDate() + 1);
                setCheckOutDate(formatDateToInput(nextDay));
            }
        }
    };

    // Multi-room selection: { [catId]: quantity }
    const [selectedRooms, setSelectedRooms] = useState({});

    // Leader info
    const [groupName, setGroupName] = useState('');
    const [leaderName, setLeaderName] = useState(user?.first_name ? `${user.first_name} ${user.last_name || ''}`.trim() : (user?.username || ''));
    const [leaderPhone, setLeaderPhone] = useState(user?.phone_number || '');
    const [leaderEmail, setLeaderEmail] = useState(user?.email || '');
    const [identityCard, setIdentityCard] = useState(
        user?.guest_profile?.id_card_number || user?.id_card_number || user?.identity_card || user?.id_number || ''
    );
    const [note, setNote] = useState('');

    // Tự động đồng bộ thông tin Trưởng đoàn & CCCD khi hồ sơ người dùng (User Profile) thay đổi hoặc tải xong
    useEffect(() => {
        if (user) {
            const fullName = user.first_name ? `${user.first_name} ${user.last_name || ''}`.trim() : (user.username || '');
            const phone = user.phone_number || '';
            const email = user.email || '';
            const cccd = user.guest_profile?.id_card_number || user.id_card_number || user.identity_card || user.id_number || '';

            setLeaderName((prev) => prev || fullName);
            setLeaderPhone((prev) => prev || phone);
            setLeaderEmail((prev) => prev || email);
            setIdentityCard((prev) => prev || cccd);
        }
    }, [user]);

    // VAT Invoice
    const [isCompanyInvoice, setIsCompanyInvoice] = useState(true);
    const [companyName, setCompanyName] = useState('');
    const [companyTaxCode, setCompanyTaxCode] = useState('');
    const [companyAddress, setCompanyAddress] = useState('');
    const [invoiceRecipientEmail, setInvoiceRecipientEmail] = useState('');

    // Submission & Success Modal
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState('');
    const [createdGroup, setCreatedGroup] = useState(null);
    const [isPaidSuccess, setIsPaidSuccess] = useState(false);
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [preparedGroupPayload, setPreparedGroupPayload] = useState(null);
    const [modalError, setModalError] = useState('');
    const [toastNotice, setToastNotice] = useState(null); // { type: 'warning' | 'error' | 'success', text: '' }

    const showToastNotice = (type, text) => {
        setToastNotice({ type, text });
        setTimeout(() => setToastNotice(null), 4000);
    };

    // Tự động kiểm tra trạng thái thanh toán VietQR (Long Polling 3s/lần)
    useEffect(() => {
        if (!createdGroup?.group_code || isPaidSuccess) return;

        let isMounted = true;
        let isChecking = false;

        const checkStatus = async () => {
            if (isChecking || !isMounted) return;
            isChecking = true;
            try {
                const res = await api.get(`/payments/${createdGroup.group_code}/status/`);
                if (isMounted && res.data?.status === 'COMPLETED') {
                    setIsPaidSuccess(true);
                }
            } catch (err) {
                // Nuốt lỗi mạng tạm thời trong lúc polling
            } finally {
                isChecking = false;
            }
        };

        checkStatus();
        const intervalId = setInterval(checkStatus, 3000);

        return () => {
            isMounted = false;
            clearInterval(intervalId);
        };
    }, [createdGroup, isPaidSuccess]);

    // Load room categories
    useEffect(() => {
        let isMounted = true;
        setIsLoadingCategories(true);
        roomService.getCategories()
            .then((res) => {
                if (isMounted && res?.categories) {
                    setCategories(res.categories);
                }
            })
            .finally(() => {
                if (isMounted) setIsLoadingCategories(false);
            });
        return () => { isMounted = false; };
    }, []);

    // Load danh mục dịch vụ khách sạn đang phục vụ
    useEffect(() => {
        let isMounted = true;
        setIsLoadingServices(true);
        hotelService.getServices({ status: 'active' })
            .then((res) => {
                if (isMounted && res?.success && Array.isArray(res.items)) {
                    setAvailableServices(res.items);
                }
            })
            .catch((err) => {
                console.error('Không thể tải danh sách dịch vụ:', err);
            })
            .finally(() => {
                if (isMounted) setIsLoadingServices(false);
            });
        return () => { isMounted = false; };
    }, []);

    // Room Availabilities state: { [catId]: { available_rooms, total_rooms, is_sold_out } }
    const [availabilities, setAvailabilities] = useState({});
    const [isLoadingAvail, setIsLoadingAvail] = useState(false);

    useEffect(() => {
        let isMounted = true;
        if (!checkInDate || !checkOutDate) return;
        setIsLoadingAvail(true);
        bookingService.checkAvailability({
            check_in_date: checkInDate,
            check_out_date: checkOutDate
        })
            .then((res) => {
                if (isMounted && res.success && res.availabilities) {
                    setAvailabilities(res.availabilities);
                    // Cắt giảm số lượng phòng đã chọn nếu ngày mới làm số phòng trống ít hơn
                    setSelectedRooms((prev) => {
                        let updated = false;
                        const next = { ...prev };
                        Object.entries(next).forEach(([catId, qty]) => {
                            const maxAvail = res.availabilities[catId]?.available_rooms ?? 999;
                            if (qty > maxAvail) {
                                next[catId] = Math.max(0, maxAvail);
                                updated = true;
                            }
                        });
                        return updated ? next : prev;
                    });
                }
            })
            .catch((err) => {
                console.error('Error checking room availability:', err);
            })
            .finally(() => {
                if (isMounted) setIsLoadingAvail(false);
            });

        return () => { isMounted = false; };
    }, [checkInDate, checkOutDate]);

    // Rooming List state: Danh sách phân phòng & khách lưu trú từng phòng (mặc định thu gọn trên mobile để tránh trang dài quá mức)
    const [roomingList, setRoomingList] = useState([]);
    const [isRoomingListOpen, setIsRoomingListOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 768 : true));

    // State cho tính năng [Dán nhanh danh sách đoàn từ Excel / Clipboard]
    const [showFastPasteModal, setShowFastPasteModal] = useState(false);
    const [fastPasteTarget, setFastPasteTarget] = useState('all'); // 'all' hoặc room_key
    const [fastPasteText, setFastPasteText] = useState('');
    const [fastPasteError, setFastPasteError] = useState('');

    // Đồng bộ roomingList khi selectedRooms hoặc categories thay đổi
    useEffect(() => {
        setRoomingList((prevList) => {
            const nextList = [];
            let globalRoomIdx = 1;

            categories.forEach((cat) => {
                const qty = Number(selectedRooms[cat.id] || 0);
                if (qty > 0) {
                    const existingForCat = prevList.filter((r) => r.category_id === cat.id);
                    for (let i = 0; i < qty; i++) {
                        const roomKey = `${cat.id}_${i}`;
                        const existingRoom = existingForCat[i];
                        const currentGlobalIdx = globalRoomIdx++;
                        const isFirstRoom = currentGlobalIdx === 1;

                        if (existingRoom) {
                            nextList.push({
                                ...existingRoom,
                                room_key: roomKey,
                                global_index: currentGlobalIdx,
                                category_name: cat.name,
                                capacity: Number(cat.capacity || 2),
                                room_index: i + 1,
                                services: existingRoom.services || []
                            });
                        } else {
                            nextList.push({
                                room_key: roomKey,
                                global_index: currentGlobalIdx,
                                category_id: cat.id,
                                category_name: cat.name,
                                capacity: Number(cat.capacity || 2),
                                room_index: i + 1,
                                guests: [
                                    {
                                        id: `guest_${roomKey}_0`,
                                        full_name: isFirstRoom ? (leaderName || '') : '',
                                        id_type: 'CCCD',
                                        id_number: isFirstRoom ? (identityCard || '') : '',
                                        date_of_birth: '',
                                        gender: 'Nam',
                                        nationality: 'Việt Nam',
                                        is_primary: true
                                    }
                                ],
                                services: []
                            });
                        }
                    }
                }
            });

            return nextList;
        });
    }, [selectedRooms, categories]);

    // Tự động điền Trưởng đoàn & CCCD vào Phòng 1 nếu chưa nhập
    useEffect(() => {
        if (roomingList.length > 0) {
            setRoomingList((prev) => {
                if (prev.length === 0) return prev;
                const firstRoom = prev[0];
                if (firstRoom.guests && firstRoom.guests.length > 0) {
                    const firstGuest = firstRoom.guests[0];
                    if (!firstGuest.full_name && leaderName) {
                        const next = [...prev];
                        next[0] = {
                            ...firstRoom,
                            guests: [
                                {
                                    ...firstGuest,
                                    full_name: leaderName,
                                    id_number: firstGuest.id_number || identityCard || ''
                                },
                                ...firstRoom.guests.slice(1)
                            ]
                        };
                        return next;
                    }
                }
                return prev;
            });
        }
    }, [leaderName, identityCard]);

    const handleAddGuestToAllocatedRoom = (roomKey) => {
        setRoomingList((prev) =>
            prev.map((room) => {
                if (room.room_key !== roomKey) return room;
                if (room.guests.length >= room.capacity) {
                    showToastNotice('warning', `Hạng phòng "${room.category_name}" chỉ có sức chứa tối đa ${room.capacity} khách. Không thể thêm vượt quá quy định!`);
                    return room;
                }
                const newGuest = {
                    id: `guest_${roomKey}_${Date.now()}`,
                    full_name: '',
                    id_type: 'CCCD',
                    id_number: '',
                    date_of_birth: '',
                    gender: 'Nam',
                    nationality: 'Việt Nam',
                    is_primary: false
                };
                return {
                    ...room,
                    guests: [...room.guests, newGuest]
                };
            })
        );
    };

    const handleRemoveGuestFromAllocatedRoom = (roomKey, guestIdx) => {
        setRoomingList((prev) =>
            prev.map((room) => {
                if (room.room_key !== roomKey) return room;
                const nextGuests = room.guests.filter((_, idx) => idx !== guestIdx);
                if (nextGuests.length > 0 && !nextGuests.some((g) => g.is_primary)) {
                    nextGuests[0].is_primary = true;
                }
                return {
                    ...room,
                    guests: nextGuests
                };
            })
        );
    };

    // Dán nhanh danh sách khách từ Excel / Clipboard
    const parsePastedGuestLines = (rawText) => {
        const raw = (rawText || '').trim();
        if (!raw) return { error: 'Vui lòng dán danh sách khách từ Excel hoặc văn bản.' };

        const lines = raw.split(/\r?\n/).filter((line) => line.trim().length > 0);
        if (lines.length === 0) return { error: 'Không tìm thấy dòng dữ liệu nào hợp lệ.' };

        const parsedGuests = [];
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            let parts = line.includes('\t')
                ? line.split('\t')
                : line.includes(',')
                    ? line.split(',')
                    : line.includes('|')
                        ? line.split('|')
                        : line.split(/\s{2,}/);

            parts = parts.map((p) => p.trim());
            const fullName = parts[0] || '';
            if (!fullName) continue;

            const idCard = parts[1] || '';
            const genderRaw = (parts[2] || '').toLowerCase();
            let gender = 'Nam';
            if (genderRaw.includes('nữ') || genderRaw.includes('female') || genderRaw === 'f') {
                gender = 'Nữ';
            } else if (genderRaw.includes('khác') || genderRaw.includes('other')) {
                gender = 'Khác';
            }

            // Hỗ trợ ngày sinh dạng dd/mm/yyyy (hoặc dd-mm-yyyy), chuyển về yyyy-mm-dd cho input date
            const dobRaw = (parts[3] || '').trim();
            const dobMatch = dobRaw.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
            const dob = dobMatch ? `${dobMatch[3]}-${dobMatch[2].padStart(2, '0')}-${dobMatch[1].padStart(2, '0')}` : dobRaw;

            parsedGuests.push({
                full_name: fullName,
                id_type: 'CCCD',
                id_number: idCard,
                gender: gender,
                date_of_birth: dob,
                nationality: 'Việt Nam',
                is_primary: false
            });
        }

        if (parsedGuests.length === 0) {
            return { error: 'Không tìm thấy dữ liệu tên khách nào hợp lệ.' };
        }

        return { guests: parsedGuests };
    };

    const handleApplyFastPaste = () => {
        setFastPasteError('');
        const { error: parseErr, guests: parsedGuests } = parsePastedGuestLines(fastPasteText);
        if (parseErr) {
            setFastPasteError(parseErr);
            return;
        }

        if (fastPasteTarget === 'all') {
            let guestPointer = 0;
            const totalToAssign = parsedGuests.length;
            const totalCap = roomingList.reduce((acc, r) => acc + Number(r.capacity || 2), 0);

            setRoomingList((prev) =>
                prev.map((room) => {
                    const roomCap = Number(room.capacity || 2);
                    const assignedForThisRoom = [];

                    for (let k = 0; k < roomCap && guestPointer < totalToAssign; k++) {
                        const g = parsedGuests[guestPointer];
                        assignedForThisRoom.push({
                            ...g,
                            id: `guest_${room.room_key}_${Date.now()}_${k}`,
                            is_primary: k === 0
                        });
                        guestPointer++;
                    }

                    if (assignedForThisRoom.length > 0) {
                        return {
                            ...room,
                            guests: assignedForThisRoom
                        };
                    }
                    return room;
                })
            );

            if (parsedGuests.length > totalCap) {
                showToastNotice('warning', `Đã nạp ${totalCap} khách vào toàn bộ phòng. Còn dư ${parsedGuests.length - totalCap} khách chưa thể xếp do vượt sức chứa.`);
            } else {
                showToastNotice('success', `Đã tự động phân bổ thành công ${parsedGuests.length} khách vào các phòng theo đúng sức chứa!`);
            }

            setShowFastPasteModal(false);
            setFastPasteText('');
        } else {
            const targetRoom = roomingList.find((r) => r.room_key === fastPasteTarget);
            if (!targetRoom) return;

            const roomCap = Number(targetRoom.capacity || 2);
            const toAdd = parsedGuests.slice(0, roomCap).map((g, idx) => ({
                ...g,
                id: `guest_${fastPasteTarget}_${Date.now()}_${idx}`,
                is_primary: idx === 0
            }));

            setRoomingList((prev) =>
                prev.map((r) => {
                    if (r.room_key !== fastPasteTarget) return r;
                    return {
                        ...r,
                        guests: toAdd
                    };
                })
            );

            if (parsedGuests.length > roomCap) {
                showToastNotice('warning', `Phòng #${targetRoom.global_index} chỉ chứa được ${roomCap} khách. Đã lấy ${roomCap} người đầu tiên.`);
            } else {
                showToastNotice('success', `Đã nạp thành công ${toAdd.length} khách vào Phòng #${targetRoom.global_index}!`);
            }

            setShowFastPasteModal(false);
            setFastPasteText('');
        }
    };

    // Quản lý dịch vụ chọn kèm cho từng phòng
    const handleAddServiceToRoom = (roomKey, serviceItem) => {
        setRoomingList((prev) =>
            prev.map((room) => {
                if (room.room_key !== roomKey) return room;
                const existingServices = room.services || [];
                const existIdx = existingServices.findIndex((s) => s.service_id === serviceItem.id);
                if (existIdx >= 0) {
                    const updated = [...existingServices];
                    updated[existIdx] = {
                        ...updated[existIdx],
                        quantity: updated[existIdx].quantity + 1
                    };
                    return { ...room, services: updated };
                } else {
                    return {
                        ...room,
                        services: [
                            ...existingServices,
                            {
                                service_id: serviceItem.id,
                                name: serviceItem.name,
                                price: Number(serviceItem.price || 0),
                                quantity: 1,
                                category_name: serviceItem.category?.name || serviceItem.category_name || '',
                                image: serviceItem.display_image || serviceItem.image_url || serviceItem.image || ''
                            }
                        ]
                    };
                }
            })
        );
    };

    const handleUpdateServiceQtyInRoom = (roomKey, serviceId, delta) => {
        setRoomingList((prev) =>
            prev.map((room) => {
                if (room.room_key !== roomKey) return room;
                const existingServices = room.services || [];
                const updated = existingServices
                    .map((s) => {
                        if (s.service_id === serviceId) {
                            return { ...s, quantity: s.quantity + delta };
                        }
                        return s;
                    })
                    .filter((s) => s.quantity > 0);
                return { ...room, services: updated };
            })
        );
    };

    const handleRemoveServiceFromRoom = (roomKey, serviceId) => {
        setRoomingList((prev) =>
            prev.map((room) => {
                if (room.room_key !== roomKey) return room;
                return {
                    ...room,
                    services: (room.services || []).filter((s) => s.service_id !== serviceId)
                };
            })
        );
    };

    const isCorpTransportService = (svc) => {
        if (!svc) return false;
        if (svc.category_type === 'transport') return true;
        const txt = `${svc.name || ''} ${svc.category_name || svc.category?.name || ''}`.toLowerCase();
        return ['sân bay', 'xe', 'đưa đón', 'vận chuyển', 'transfer', 'airport', 'shuttle', 'đón tiễn', 'limousine'].some((k) => txt.includes(k));
    };

    // Tách riêng dịch vụ Đưa đón sân bay (cấp đoàn) và dịch vụ tại phòng (cấp phòng)
    const transportServices = useMemo(
        () => availableServices.filter((svc) => isCorpTransportService(svc)),
        [availableServices]
    );
    const inRoomServices = useMemo(
        () => availableServices.filter((svc) => !isCorpTransportService(svc)),
        [availableServices]
    );

    useEffect(() => {
        if (transportServices.length > 0 && !groupTransport.service_id) {
            setGroupTransport((prev) => ({
                ...prev,
                service_id: String(transportServices[0].id)
            }));
        }
    }, [transportServices, groupTransport.service_id]);

    // Danh sách nhóm dịch vụ tại phòng duy nhất để lọc (không lẫn Đưa đón sân bay)
    const serviceCategories = useMemo(() => {
        const map = new Map();
        inRoomServices.forEach((svc) => {
            const catId = svc.category_id || svc.category?.id || svc.category_name || svc.category?.name || 'other';
            const catName = svc.category_name || svc.category?.name || 'Tiện ích khác';
            const catIcon = svc.category_icon || svc.category?.icon || '';
            if (!map.has(catId)) {
                map.set(catId, { id: catId, name: catName, icon: catIcon, isTransport: false });
            }
        });
        return Array.from(map.values());
    }, [inRoomServices]);

    // Danh sách dịch vụ tại phòng sau khi lọc theo từ khóa tìm kiếm và nhóm dịch vụ
    const filteredServices = useMemo(() => {
        return inRoomServices.filter((svc) => {
            if (selectedServiceCategory !== 'all') {
                const catId = String(svc.category_id || svc.category?.id || '');
                const catName = svc.category_name || svc.category?.name || '';
                if (catId !== String(selectedServiceCategory) && catName !== selectedServiceCategory) {
                    return false;
                }
            }
            if (serviceSearchQuery.trim()) {
                const q = serviceSearchQuery.trim().toLowerCase();
                const nameMatch = (svc.name || '').toLowerCase().includes(q);
                const descMatch = (svc.description || '').toLowerCase().includes(q);
                const catMatch = (svc.category_name || svc.category?.name || '').toLowerCase().includes(q);
                if (!nameMatch && !descMatch && !catMatch) {
                    return false;
                }
            }
            return true;
        });
    }, [inRoomServices, selectedServiceCategory, serviceSearchQuery]);

    const handleAllocatedGuestFieldChange = (roomKey, guestIdx, field, value) => {
        setRoomingList((prev) =>
            prev.map((room) => {
                if (room.room_key !== roomKey) return room;
                const nextGuests = [...room.guests];
                nextGuests[guestIdx] = {
                    ...nextGuests[guestIdx],
                    [field]: value
                };
                return {
                    ...room,
                    guests: nextGuests
                };
            })
        );
    };

    // Validate corporate code
    const handleApplyCorporateCode = async (e) => {
        e?.preventDefault();
        setCodeError('');
        if (!corporateCodeInput.trim()) return;

        try {
            setIsValidatingCode(true);
            const res = await bookingService.validateCorporateCode(corporateCodeInput.trim());
            if (res.success && res.partner) {
                setAppliedPartner(res.partner);
                // Pre-fill VAT info
                setCompanyName(res.partner.company_name || '');
                setCompanyTaxCode(res.partner.tax_code || '');
                setCompanyAddress(res.partner.company_address || '');
                setInvoiceRecipientEmail(res.partner.contact_email || '');
                if (!groupName) {
                    setGroupName(`Đoàn ${res.partner.company_name}`);
                }
            } else {
                setCodeError(res.message || 'Mã doanh nghiệp không hợp lệ.');
                setAppliedPartner(null);
            }
        } catch (err) {
            setCodeError('Lỗi kiểm tra mã doanh nghiệp.');
            setAppliedPartner(null);
        } finally {
            setIsValidatingCode(false);
        }
    };

    // Remove partner code
    const handleRemovePartner = () => {
        setAppliedPartner(null);
        setCorporateCodeInput('');
        setCodeError('');
    };

    // Nights
    const nights = useMemo(() => {
        if (!checkInDate || !checkOutDate) return 1;
        try {
            const d1 = new Date(checkInDate);
            const d2 = new Date(checkOutDate);
            const diff = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
            return diff > 0 ? diff : 1;
        } catch {
            return 1;
        }
    }, [checkInDate, checkOutDate]);

    // Financial calculations
    const discountPercent = appliedPartner ? Number(appliedPartner.discount_percent || 0) : 0;

    const { totalRoomsCount, subtotalAmount, totalDiscount, totalServicesAmount, grandTotal, depositAmount } = useMemo(() => {
        let count = 0;
        let subtotal = 0;
        categories.forEach((cat) => {
            const qty = Number(selectedRooms[cat.id] || 0);
            if (qty > 0) {
                count += qty;
                const unitPrice = Number(cat.promo_price || cat.base_price || 0);
                subtotal += unitPrice * nights * qty;
            }
        });

        // Tính tổng tiền dịch vụ đã chọn cho tất cả các phòng + Đưa đón sân bay cấp đoàn
        let servicesTotal = 0;
        roomingList.forEach((r) => {
            (r.services || []).forEach((s) => {
                servicesTotal += Number(s.price || 0) * Number(s.quantity || 1);
            });
        });

        let groupTransportCost = 0;
        if (groupTransport.enabled && groupTransport.service_id) {
            const selectedTransSvc = transportServices.find((s) => String(s.id) === String(groupTransport.service_id));
            if (selectedTransSvc) {
                groupTransportCost = Number(selectedTransSvc.price || 0) * Math.max(1, Number(groupTransport.quantity) || 1);
                servicesTotal += groupTransportCost;
            }
        }

        const discount = discountPercent > 0 ? (subtotal * discountPercent) / 100 : 0;
        const total = Math.max(0, subtotal - discount + servicesTotal);
        const groupDepositPercent = Number(hotelSettings.group_deposit_percent) || 50;
        const deposit = paymentOption === 'FULL' ? total : Math.round(total * (groupDepositPercent / 100));

        return {
            totalRoomsCount: count,
            subtotalAmount: subtotal,
            totalDiscount: discount,
            totalServicesAmount: servicesTotal,
            grandTotal: total,
            depositAmount: deposit
        };
    }, [categories, selectedRooms, nights, discountPercent, roomingList, groupTransport, transportServices, paymentOption, hotelSettings.group_deposit_percent]);

    // Handle room qty
    const handleRoomQtyChange = (catId, delta) => {
        const catAvail = availabilities[catId]?.available_rooms;
        const maxAvail = (catAvail !== undefined) ? catAvail : 999;

        setSelectedRooms((prev) => {
            const cur = Number(prev[catId] || 0);
            let next = cur + delta;
            if (next < 0) next = 0;
            if (next > maxAvail) next = maxAvail;
            return { ...prev, [catId]: next };
        });
    };

    // Submit group booking
    const handleSubmit = async (e) => {
        e.preventDefault();
        setSubmitError('');

        if (totalRoomsCount === 0) {
            setSubmitError('Vui lòng chọn ít nhất 1 phòng trong danh sách bên dưới.');
            return;
        }

        if (!leaderName.trim()) {
            setSubmitError('Vui lòng nhập Họ tên Trưởng đoàn / Người phụ trách.');
            return;
        }

        if (!leaderPhone.trim()) {
            setSubmitError('Vui lòng nhập Số điện thoại liên hệ.');
            return;
        }

        if (checkOutDate <= checkInDate) {
            setSubmitError('Ngày trả phòng phải sau ngày nhận phòng.');
            return;
        }

        if (isCompanyInvoice) {
            if (!companyName.trim()) {
                setSubmitError('Vui lòng nhập Tên đầy đủ của công ty / doanh nghiệp xuất hóa đơn.');
                return;
            }
            if (!companyTaxCode.trim()) {
                setSubmitError('Vui lòng nhập Mã số thuế doanh nghiệp.');
                return;
            }
            if (!companyAddress.trim()) {
                setSubmitError('Vui lòng nhập Địa chỉ trụ sở ghi trên hóa đơn công ty.');
                return;
            }
        }

        const roomsPayload = [];
        Object.entries(selectedRooms).forEach(([catId, qty]) => {
            if (Number(qty) > 0) {
                roomsPayload.push({
                    category_id: Number(catId),
                    quantity: Number(qty)
                });
            }
        });

        // Danh sách phân phòng & khách lưu trú & dịch vụ đi kèm từng phòng
        const roomingPayload = roomingList.map((r) => ({
            category_id: r.category_id,
            room_index: r.room_index,
            guests: (r.guests || []).filter((g) => (g.full_name || '').trim()),
            services: (r.services || []).map((s) => ({
                service_id: s.service_id,
                quantity: s.quantity
            }))
        })).filter((r) => r.guests.length > 0 || (r.services && r.services.length > 0));

        let groupTransportPayload = null;
        if (groupTransport.enabled) {
            const selectedTransSvc = transportServices.find((s) => String(s.id) === String(groupTransport.service_id));
            if (!selectedTransSvc) {
                setSubmitError('Vui lòng chọn loại xe đưa đón sân bay cho đoàn.');
                return;
            }
            if (!(groupTransport.pickup_location || '').trim()) {
                setSubmitError('Vui lòng nhập điểm đón / cổng đón cho chuyến xe của đoàn.');
                return;
            }
            const effectivePickupTime = groupTransport.pickup_time || getDefaultTransportPickupTime(checkInDate);
            const scheduleErr = validateScheduledDateTime(effectivePickupTime, {
                checkOutDate,
                isTransport: true,
            });
            if (scheduleErr) {
                setSubmitError(scheduleErr);
                return;
            }
            groupTransportPayload = {
                service_id: Number(selectedTransSvc.id),
                quantity: Math.max(1, Number(groupTransport.quantity) || 1),
                request_time: new Date(effectivePickupTime).toISOString(),
                transport_info: {
                    trip_type: groupTransport.trip_type || 'pickup',
                    flight_code: (groupTransport.flight_code || '').trim().toUpperCase(),
                    pickup_location: (groupTransport.pickup_location || '').trim(),
                    passengers: Math.max(1, Number(groupTransport.passengers) || totalRoomsCount * 2),
                    luggage: (groupTransport.luggage || '').trim(),
                },
            };
        }

        const payload = {
            group_name: groupName.trim() || `Đoàn khách ${leaderName.trim()}`,
            corporate_code: appliedPartner ? appliedPartner.corporate_code : null,
            corporate_partner_id: appliedPartner ? appliedPartner.id : null,
            leader_name: leaderName.trim(),
            leader_phone: leaderPhone.trim(),
            leader_email: leaderEmail.trim() || null,
            identity_card: identityCard.trim() || '',
            check_in_date: checkInDate,
            check_out_date: checkOutDate,
            rooms: roomsPayload,
            rooming_list: roomingPayload,
            ...(groupTransportPayload ? { group_transport: groupTransportPayload } : {}),
            payment_option: paymentOption,
            deposit_amount: depositAmount,
            billing_type: billingType,
            note: note.trim() || null,
            is_company_invoice: isCompanyInvoice,
            company_name: isCompanyInvoice ? companyName.trim() : null,
            company_tax_code: isCompanyInvoice ? companyTaxCode.trim() : null,
            company_address: isCompanyInvoice ? companyAddress.trim() : null,
            invoice_recipient_email: isCompanyInvoice ? invoiceRecipientEmail.trim() : null
        };

        // Lưu thông tin đơn đặt đoàn và mở Modal xác nhận tóm tắt
        setModalError('');
        setPreparedGroupPayload(payload);
        setShowConfirmModal(true);
    };

    // Thực thi gọi API tạo đơn đặt phòng đoàn sau khi xác nhận trên Modal
    const handleConfirmGroupBooking = async () => {
        if (!preparedGroupPayload) return;
        try {
            setIsSubmitting(true);
            setModalError('');
            const res = await bookingService.createGroupBooking(preparedGroupPayload);
            if (res.success) {
                setShowConfirmModal(false);
                setIsSubmitting(false);
                setCreatedGroup({
                    group_code: res.group_code,
                    deposit_amount: res.deposit_amount,
                    total_amount: res.total_amount,
                    total_rooms: res.total_rooms,
                    payment_option: paymentOption
                });
            } else {
                setIsSubmitting(false);
                const errMsg = res.message || 'Không thể tạo đơn đặt đoàn. Vui lòng kiểm tra lại.';
                setModalError(errMsg);
                setSubmitError(errMsg);
            }
        } catch (err) {
            console.error('Lỗi khi gửi yêu cầu đặt đoàn:', err);
            setIsSubmitting(false);
            const errMsg = err.response?.data?.message || err.message || 'Đã xảy ra lỗi kết nối. Vui lòng thử lại sau.';
            setModalError(errMsg);
            setSubmitError(errMsg);
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className={`min-h-screen bg-slate-50 text-slate-800 flex flex-col justify-between selection:bg-sky-600 selection:text-white ${totalRoomsCount > 0 && !createdGroup ? 'pb-24' : ''}`}>
            <Navbar />

            {/* BREADCRUMB ĐỒNG BỘ 100% VỚI CÁC TRANG KHÁC */}
            <div className="bg-white border-b border-slate-100 py-3">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <nav className="flex items-center space-x-2 text-xs text-slate-500 whitespace-nowrap overflow-x-auto no-scrollbar">
                        <Link to="/" className="hover:text-sky-600 transition shrink-0">Trang chủ</Link>
                        <span className="text-slate-300 shrink-0">/</span>
                        <Link to="/rooms" className="hover:text-sky-600 transition shrink-0">Phòng nghỉ & Suites</Link>
                        <span className="text-slate-300 shrink-0">/</span>
                        <span className="text-slate-900 font-semibold truncate min-w-0">Đặt phòng theo đoàn công ty</span>
                    </nav>
                </div>
            </div>

            {/* 2. HERO BANNER FULL-WIDTH ĐỒNG BỘ KÍCH CỠ VỚI CÁC TRANG KHÁC */}
            <CorporateHeroBanner settings={settings} />

            <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-10 space-y-5 sm:space-y-6">

                {submitError && (
                    <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2 shadow-xs">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{submitError}</span>
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-6 sm:space-y-8">
                    {/* BƯỚC 1: XÁC THỰC MÃ DOANH NGHIỆP */}
                    <div className="bg-white rounded-3xl p-4 sm:p-8 border border-slate-200/80 shadow-xs space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                                <h3 className="text-base sm:text-lg font-bold text-slate-900 flex items-start sm:items-center gap-2.5">
                                    <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0 border border-sky-200/70 shadow-2xs mt-0.5 sm:mt-0">
                                        <KeyRound className="w-4 h-4 text-sky-600" />
                                    </div>
                                    <span className="leading-snug sm:hidden">1. Mã Đối Tác Doanh Nghiệp</span>
                                    <span className="hidden sm:inline leading-snug">1. Nhập Mã Đối Tác Doanh Nghiệp (Corporate Code)</span>
                                </h3>
                                <p className="text-xs text-slate-500 mt-1 sm:pl-10.5">
                                    Nếu công ty bạn đã ký kết thỏa thuận hợp tác, nhập mã để kích hoạt giá ưu đãi theo hợp đồng.
                                </p>
                            </div>
                        </div>

                        {!appliedPartner ? (
                            <div className="flex items-center gap-2 sm:gap-3 max-w-lg sm:pl-10.5">
                                <input
                                    type="text"
                                    placeholder="Nhập mã (VD: FPT2026...)"
                                    value={corporateCodeInput}
                                    onChange={(e) => setCorporateCodeInput(e.target.value.toUpperCase())}
                                    className="flex-1 min-w-0 px-3.5 sm:px-4 py-2.5 sm:py-3 bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200 rounded-2xl text-base sm:text-xs font-mono font-bold text-slate-900 placeholder:text-xs uppercase focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                />
                                <button
                                    type="button"
                                    disabled={isValidatingCode || !corporateCodeInput.trim()}
                                    onClick={handleApplyCorporateCode}
                                    className="shrink-0 min-h-[44px] sm:min-h-0 px-4 sm:px-6 py-2.5 sm:py-3 bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 text-white font-bold text-xs rounded-2xl shadow-md shadow-sky-900/20 hover:shadow-sky-500/30 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed hover:scale-[1.02] active:scale-95 whitespace-nowrap"
                                >
                                    {isValidatingCode ? (
                                        'Đang kiểm tra...'
                                    ) : (
                                        <>
                                            <span className="sm:hidden">Áp dụng</span>
                                            <span className="hidden sm:inline">Áp Dụng Mã</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        ) : (
                            <div className="p-3.5 sm:p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold text-xl shrink-0 shadow-xs">
                                        <Check className="w-5 h-5" />
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="font-bold text-slate-900 text-sm">{appliedPartner.company_name}</span>
                                            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[11px] font-mono font-bold border border-emerald-300">
                                                #{appliedPartner.corporate_code}
                                            </span>
                                        </div>
                                        <span className="text-xs text-emerald-700 font-medium">
                                            Đã kích hoạt mức chiết khấu độc quyền <strong>{appliedPartner.discount_percent}%</strong> cho toàn bộ các phòng trong đoàn.
                                        </span>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={handleRemovePartner}
                                    className="text-xs text-slate-500 hover:text-rose-600 font-semibold transition cursor-pointer inline-flex items-center gap-1"
                                >
                                    <X className="w-3.5 h-3.5" />
                                    <span>Đổi mã khác</span>
                                </button>
                            </div>
                        )}

                        {codeError && (
                            <p className="text-xs text-rose-600 font-semibold sm:pl-10.5">{codeError}</p>
                        )}
                    </div>

                    {/* BƯỚC 2: CHỌN THỜI GIAN LƯU TRÚ */}
                    <div className="bg-white rounded-3xl p-4 sm:p-8 border border-slate-200/80 shadow-xs space-y-4">
                        <h3 className="text-base sm:text-lg font-bold text-slate-900 flex items-start sm:items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0 border border-sky-200/70 shadow-2xs mt-0.5 sm:mt-0">
                                <Calendar className="w-4 h-4 text-sky-600" />
                            </div>
                            <span className="leading-snug sm:hidden">2. Lịch Trình Lưu Trú</span>
                            <span className="hidden sm:inline leading-snug">2. Chọn Lịch Trình Lưu Trú Của Đoàn</span>
                        </h3>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 items-center pl-0 sm:pl-10.5">
                            <div className="min-w-0">
                                <label className="block text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 truncate">
                                    Ngày nhận phòng (Check-in):
                                </label>
                                <input
                                    type="date"
                                    min={todayStr}
                                    value={checkInDate}
                                    onChange={(e) => handleCheckInDateChange(e.target.value)}
                                    className="w-full px-3 sm:px-4 py-2.5 bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200 rounded-2xl text-base sm:text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 cursor-pointer transition font-sans tabular-nums min-w-0"
                                />
                            </div>

                            <div className="min-w-0">
                                <label className="block text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 truncate">
                                    Ngày trả phòng (Check-out):
                                </label>
                                <input
                                    type="date"
                                    min={checkInDate || todayStr}
                                    value={checkOutDate}
                                    onChange={(e) => setCheckOutDate(e.target.value)}
                                    className="w-full px-3 sm:px-4 py-2.5 bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200 rounded-2xl text-base sm:text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 cursor-pointer transition font-sans tabular-nums min-w-0"
                                />
                            </div>

                            <div className="col-span-1 flex sm:block items-center justify-between sm:text-right pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                                <span className="text-xs text-slate-500 block font-medium">Thời gian đoàn lưu trú:</span>
                                <span className="text-xl sm:text-2xl font-black text-sky-700 font-sans tabular-nums">{nights} đêm</span>
                            </div>
                        </div>
                    </div>

                    {/* BƯỚC 3: CƠ CẤU PHÒNG ĐOÀN (MULTI-ROOM SELECTION) */}
                    <div className="bg-white rounded-3xl p-4 sm:p-8 border border-slate-200/80 shadow-xs space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div>
                                <h3 className="text-base sm:text-lg font-bold text-slate-900 flex items-start sm:items-center gap-2.5">
                                    <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0 border border-sky-200/70 shadow-2xs mt-0.5 sm:mt-0">
                                        <BedDouble className="w-4 h-4 text-sky-600" />
                                    </div>
                                    <span className="leading-snug sm:hidden">3. Chọn Hạng &amp; Số Phòng</span>
                                    <span className="hidden sm:inline leading-snug">3. Chọn Số Lượng &amp; Hạng Phòng Cần Đặt</span>
                                </h3>
                                <p className="text-xs text-slate-500 mt-1 sm:pl-10.5">
                                    Tùy chọn linh hoạt số lượng cho từng hạng phòng khác nhau trong cùng một đơn.
                                </p>
                            </div>
                            <div className="flex items-center gap-3">
                                {isLoadingAvail && (
                                    <span className="text-xs text-sky-600 font-semibold animate-pulse flex items-center gap-1.5">
                                        <div className="w-3 h-3 border-2 border-sky-600 border-t-transparent rounded-full animate-spin"></div>
                                        <span>Đang cập nhật chỗ trống...</span>
                                    </span>
                                )}
                                <span className="px-3.5 py-1.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200/80 text-xs font-bold font-sans tabular-nums">
                                    Tổng: {totalRoomsCount} phòng
                                </span>
                            </div>
                        </div>

                        {isLoadingCategories ? (
                            <div className="py-12 text-center text-xs text-slate-400">Đang tải danh sách hạng phòng...</div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
                                {categories.map((cat) => {
                                    const qty = Number(selectedRooms[cat.id] || 0);
                                    const basePrice = Number(cat.promo_price || cat.base_price || 0);
                                    const discountedPrice = discountPercent > 0 ? basePrice * (1 - discountPercent / 100) : basePrice;

                                    const availInfo = availabilities[cat.id];
                                    const availRooms = availInfo ? availInfo.available_rooms : null;
                                    const isSoldOut = availInfo ? availInfo.is_sold_out : false;
                                    const thumbUrl =
                                        cat.feature_image ||
                                        cat.images?.find((img) => img.is_feature)?.image_url ||
                                        cat.images?.[0]?.image_url ||
                                        cat.images?.[0]?.image ||
                                        'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=400&q=80';

                                    const renderAvailBadge = () => {
                                        if (isLoadingAvail) {
                                            return <span className="text-[11px] text-sky-600 animate-pulse font-medium whitespace-nowrap">Đang kiểm tra...</span>;
                                        }
                                        if (isSoldOut) {
                                            return (
                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 inline-flex items-center gap-1 whitespace-nowrap">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0"></span>
                                                    <span>Hết phòng</span>
                                                </span>
                                            );
                                        }
                                        if (availRooms !== null) {
                                            return (
                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1 whitespace-nowrap">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                                                    <span>Còn <strong className="font-extrabold text-emerald-800 font-sans tabular-nums">{availRooms}</strong> phòng</span>
                                                </span>
                                            );
                                        }
                                        return null;
                                    };

                                    return (
                                        <div
                                            key={cat.id}
                                            className={`p-3.5 sm:p-4 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 ${
                                                isSoldOut
                                                    ? 'bg-slate-50/50 border-slate-200 opacity-60'
                                                    : qty > 0
                                                    ? 'bg-sky-50/45 border-sky-400/90 shadow-2xs ring-1 ring-sky-400/20'
                                                    : 'bg-slate-50/70 border-slate-200 hover:border-sky-300/80 hover:bg-white'
                                            }`}
                                        >
                                            <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                                                <img
                                                    src={thumbUrl}
                                                    alt={cat.name}
                                                    loading="lazy"
                                                    className="w-16 h-16 sm:w-18 sm:h-18 rounded-xl object-cover shrink-0 border border-slate-200/80 bg-slate-100"
                                                />
                                                <div className="min-w-0 flex-1">
                                                    <h4 className="font-bold text-slate-900 text-sm leading-snug line-clamp-2 sm:truncate" title={cat.name}>{cat.name}</h4>
                                                    <div className="flex items-baseline gap-1 mt-1 flex-wrap">
                                                        <span className="font-black text-slate-900 text-sm font-sans tabular-nums whitespace-nowrap">{formatCurrency(discountedPrice)}</span>
                                                        <span className="text-[11px] text-slate-500 whitespace-nowrap">/đêm</span>
                                                        {discountPercent > 0 && (
                                                            <span className="line-through text-xs text-slate-400 font-sans tabular-nums whitespace-nowrap ml-1">{formatCurrency(basePrice)}</span>
                                                        )}
                                                    </div>

                                                    {/* Sức chứa & Phòng trống trên màn hình Desktop/Tablet */}
                                                    <div className="hidden sm:flex items-center gap-1.5 mt-1.5 flex-wrap">
                                                        <span className="text-[11px] text-slate-500 whitespace-nowrap">{cat.capacity || 2} khách/phòng</span>
                                                        <span className="text-slate-300">•</span>
                                                        {renderAvailBadge()}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Hàng dưới trên Mobile (Sức chứa + Phòng trống bên trái, Bộ đếm số lượng bên phải) & Bộ đếm trên Desktop */}
                                            <div className="flex items-center justify-between sm:justify-end gap-2 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-slate-200/70">
                                                <div className="flex flex-col sm:hidden items-start gap-1 min-w-0">
                                                    <span className="text-[11px] text-slate-500 font-medium whitespace-nowrap">{cat.capacity || 2} khách/phòng</span>
                                                    {renderAvailBadge()}
                                                </div>

                                                {/* Quantity Counter */}
                                                <div className="flex items-center gap-1.5 shrink-0 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
                                                    <button
                                                        type="button"
                                                        disabled={qty <= 0}
                                                        onClick={() => handleRoomQtyChange(cat.id, -1)}
                                                        className="w-10 h-10 sm:w-8 sm:h-8 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed text-slate-700 font-black text-sm flex items-center justify-center cursor-pointer transition active:scale-95"
                                                    >
                                                        <Minus className="w-3.5 h-3.5" />
                                                    </button>
                                                    <span className="w-7 text-center font-black text-slate-900 text-sm font-sans tabular-nums">{qty}</span>
                                                    <button
                                                        type="button"
                                                        disabled={isSoldOut || (availRooms !== null && qty >= availRooms)}
                                                        onClick={() => handleRoomQtyChange(cat.id, 1)}
                                                        className="w-10 h-10 sm:w-8 sm:h-8 rounded-lg bg-gradient-to-r from-sky-600 to-blue-700 hover:from-sky-700 hover:to-blue-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:from-slate-200 disabled:to-slate-200 disabled:cursor-not-allowed text-white font-black text-sm flex items-center justify-center cursor-pointer transition active:scale-95 shadow-2xs"
                                                        title={availRooms !== null && qty >= availRooms ? `Chỉ còn ${availRooms} phòng trống` : ''}
                                                    >
                                                        <Plus className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* BƯỚC 4: THÔNG TIN TRƯỞNG ĐOÀN & XUẤT HÓA ĐƠN VAT */}
                    <div className="bg-white rounded-3xl p-4 sm:p-8 border border-slate-200/80 shadow-xs space-y-5 sm:space-y-6">
                        <h3 className="text-base sm:text-lg font-bold text-slate-900 flex items-start sm:items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0 border border-sky-200/70 shadow-2xs mt-0.5 sm:mt-0">
                                <UserCheck className="w-4 h-4 text-sky-600" />
                            </div>
                            <span className="leading-snug sm:hidden">4. Người Đại Diện &amp; Hóa Đơn VAT</span>
                            <span className="hidden sm:inline leading-snug">4. Thông Tin Người Đại Diện &amp; Hóa Đơn GTGT (VAT)</span>
                        </h3>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                                    Tên Đoàn / Sự kiện:
                                </label>
                                <input
                                    type="text"
                                    placeholder="VD: Đoàn Hội Thảo FPT Đà Nẵng"
                                    value={groupName}
                                    onChange={(e) => setGroupName(e.target.value)}
                                    className="w-full px-4 py-2.5 bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200 rounded-2xl text-base sm:text-xs font-semibold text-slate-900 placeholder:text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                />
                            </div>

                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                                    Trưởng đoàn / Người phụ trách: <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    placeholder="Họ và tên"
                                    value={leaderName}
                                    onChange={(e) => setLeaderName(e.target.value)}
                                    className="w-full px-4 py-2.5 bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200 rounded-2xl text-base sm:text-xs font-semibold text-slate-900 placeholder:text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                    required
                                />
                            </div>

                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                                    Số điện thoại liên hệ: <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    type="tel"
                                    placeholder="0912..."
                                    value={leaderPhone}
                                    onChange={(e) => setLeaderPhone(e.target.value)}
                                    className="w-full px-4 py-2.5 bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200 rounded-2xl text-base sm:text-xs font-mono font-bold text-slate-900 placeholder:text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                    required
                                />
                            </div>

                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                                    Email nhận hợp đồng / Xác nhận:
                                </label>
                                <input
                                    type="email"
                                    placeholder="truongdoan@company.com"
                                    value={leaderEmail}
                                    onChange={(e) => setLeaderEmail(e.target.value)}
                                    className="w-full px-4 py-2.5 bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200 rounded-2xl text-base sm:text-xs text-slate-900 placeholder:text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                />
                            </div>

                            <div>
                                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                        <span className="sm:hidden">CCCD / Hộ chiếu đại diện:</span>
                                        <span className="hidden sm:inline">Số CCCD / Hộ chiếu người đại diện:</span>
                                    </label>
                                    {(user?.guest_profile?.id_card_number || user?.id_card_number || user?.identity_card || user?.id_number) && identityCard && (
                                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                                            <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                                            <span className="sm:hidden">Từ hồ sơ</span>
                                            <span className="hidden sm:inline">Từ hồ sơ cá nhân</span>
                                        </span>
                                    )}
                                </div>
                                <input
                                    type="text"
                                    placeholder="12 số CCCD hoặc mã Hộ chiếu (Passport)"
                                    value={identityCard}
                                    onChange={(e) => setIdentityCard(e.target.value.toUpperCase())}
                                    className="w-full px-4 py-2.5 bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200 rounded-2xl text-base sm:text-xs font-mono font-bold text-slate-900 placeholder:text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                />
                                <p className="text-[10px] text-slate-400 mt-1">
                                    Phục vụ khai báo lưu trú tạm trú nhanh theo quy định.
                                </p>
                            </div>

                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                                    Yêu cầu đặc biệt / Ghi chú cho đoàn:
                                </label>
                                <input
                                    type="text"
                                    placeholder="VD: Cần hỗ trợ check-in sớm, bố trí phòng gần nhau..."
                                    value={note}
                                    onChange={(e) => setNote(e.target.value)}
                                    className="w-full px-4 py-2.5 bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200 rounded-2xl text-base sm:text-xs text-slate-900 placeholder:text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                                />
                                <p className="text-[10px] text-slate-400 mt-1">
                                    Khách sạn sẽ tiếp nhận và phản hồi theo khả năng đáp ứng.
                                </p>
                            </div>
                        </div>

                        {/* Hóa đơn VAT */}
                        <div className="pt-4 border-t border-slate-200 space-y-4">
                            <label className="flex items-center justify-between gap-3 cursor-pointer p-3.5 rounded-2xl bg-slate-50 hover:bg-slate-100/70 border border-slate-200/80 transition">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0 border border-sky-200/70">
                                        <FileText className="w-4 h-4 text-sky-600" />
                                    </div>
                                    <div className="min-w-0">
                                        <span className="text-xs font-bold text-slate-900 block leading-snug">Yêu cầu xuất Hóa đơn GTGT (VAT) cho Công ty</span>
                                        <span className="text-[11px] text-slate-500 block leading-snug mt-0.5">Khách sạn sẽ phát hành hóa đơn điện tử hợp lệ gửi về email kế toán</span>
                                    </div>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={isCompanyInvoice}
                                    onChange={(e) => setIsCompanyInvoice(e.target.checked)}
                                    className="w-4 h-4 text-sky-600 rounded-md focus:ring-sky-500 cursor-pointer accent-sky-600 shrink-0"
                                />
                            </label>

                            {isCompanyInvoice && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4 p-3.5 sm:p-5 rounded-2xl bg-slate-50/80 border border-slate-200/90 animate-in fade-in duration-200">
                                    <div className="sm:col-span-2">
                                        <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Tên Doanh Nghiệp / Công ty <span className="text-rose-500">*</span></label>
                                        <input
                                            type="text"
                                            placeholder="Tên đầy đủ theo giấy phép ĐKKD"
                                            value={companyName}
                                            onChange={(e) => setCompanyName(e.target.value)}
                                            className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-xs text-slate-900 placeholder:text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                                            required={isCompanyInvoice}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Mã số thuế (MST) <span className="text-rose-500">*</span></label>
                                        <input
                                            type="text"
                                            placeholder="VD: 0101248141"
                                            value={companyTaxCode}
                                            onChange={(e) => setCompanyTaxCode(e.target.value)}
                                            className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-xs font-mono text-slate-900 placeholder:text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                                            required={isCompanyInvoice}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Email nhận HĐĐT</label>
                                        <input
                                            type="email"
                                            placeholder="ketoan@company.com"
                                            value={invoiceRecipientEmail}
                                            onChange={(e) => setInvoiceRecipientEmail(e.target.value)}
                                            className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-xs text-slate-900 placeholder:text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                                        />
                                    </div>
                                    <div className="sm:col-span-2">
                                        <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Địa chỉ đăng ký kinh doanh <span className="text-rose-500">*</span></label>
                                        <input
                                            type="text"
                                            placeholder="Địa chỉ trụ sở công ty..."
                                            value={companyAddress}
                                            onChange={(e) => setCompanyAddress(e.target.value)}
                                            className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-xs text-slate-900 placeholder:text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                                            required={isCompanyInvoice}
                                        />
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* BƯỚC 5: DANH SÁCH PHÂN PHÒNG & NGƯỜI Ở CÙNG (ROOMING LIST - TÙY CHỌN) */}
                    {totalRoomsCount > 0 && (
                        <div className="bg-white rounded-3xl p-4 sm:p-8 border border-slate-200/80 shadow-xs space-y-5 sm:space-y-6">
                            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                                <div className="min-w-0 flex-1">
                                    <h3 className="text-base sm:text-lg font-bold text-slate-900 flex items-start sm:items-center gap-2.5">
                                        <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0 border border-sky-200/70 shadow-2xs mt-0.5 sm:mt-0">
                                            <Users className="w-4 h-4 text-sky-600" />
                                        </div>
                                        <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                                            <span className="leading-snug sm:hidden">5. Danh Sách Khách Từng Phòng</span>
                                            <span className="hidden sm:inline leading-snug">5. Danh Sách Khách Lưu Trú Cho Từng Phòng</span>
                                            <span className="text-[10.5px] sm:text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200/70 whitespace-nowrap shrink-0">
                                                <span className="sm:hidden">Tùy chọn</span>
                                                <span className="hidden sm:inline">Tùy chọn - Không bắt buộc</span>
                                            </span>
                                        </div>
                                    </h3>
                                    <p className="text-xs text-slate-500 mt-1.5 sm:mt-1 sm:pl-10.5">
                                        Khai báo trước danh sách người ở cho từng phòng để nhận phòng nhanh (Fast Check-in) khi đến. Nếu chưa có danh sách chính xác, bạn có thể bỏ qua để Lễ tân hỗ trợ sau.
                                    </p>
                                </div>

                                <div className="flex items-center gap-2 w-full sm:w-auto">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setFastPasteTarget('all');
                                            setFastPasteText('');
                                            setFastPasteError('');
                                            setShowFastPasteModal(true);
                                        }}
                                        title="Dán nhanh danh sách đoàn từ Excel hoặc văn bản và tự động xếp vào tất cả các phòng"
                                        className="flex-1 sm:flex-initial justify-center px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95"
                                    >
                                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                        <span>Dán nhanh từ Excel</span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setIsRoomingListOpen(!isRoomingListOpen)}
                                        className="px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition flex items-center gap-1.5 cursor-pointer shadow-2xs shrink-0"
                                    >
                                        <span>{isRoomingListOpen ? 'Thu gọn' : 'Mở danh sách'}</span>
                                        {isRoomingListOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                    </button>
                                </div>
                            </div>

                            {isRoomingListOpen && (
                                <div className="space-y-4">
                                    {roomingList.map((room) => {
                                        const roomCap = Number(room.capacity || 2);
                                        const guestCount = room.guests.length;
                                        const isFull = guestCount >= roomCap;

                                        return (
                                            <div
                                                key={room.room_key}
                                                className="p-3.5 sm:p-5 rounded-2xl border border-slate-200 bg-slate-50/60 hover:bg-slate-50 transition space-y-3"
                                            >
                                                {/* Header của từng phòng */}
                                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-200/80">
                                                    <div className="flex items-center gap-2.5 min-w-0">
                                                        <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-600 to-blue-700 text-white font-black text-xs flex items-center justify-center shadow-xs font-sans tabular-nums shrink-0">
                                                            #{room.global_index}
                                                        </div>
                                                        <div className="min-w-0">
                                                            <div className="font-bold text-slate-900 text-xs sm:text-sm truncate">
                                                                Phòng {room.global_index}: {room.category_name}
                                                            </div>
                                                            <span className="text-[11px] text-slate-500">
                                                                Sức chứa tối đa: <strong className="text-slate-700 font-sans tabular-nums">{roomCap} người lớn</strong>
                                                            </span>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto flex-nowrap">
                                                        {/* Badge sức chứa */}
                                                        <span className={`px-2 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 sm:gap-1.5 border font-sans tabular-nums whitespace-nowrap shrink-0 ${
                                                            isFull
                                                                ? 'bg-sky-50 text-sky-800 border-sky-200'
                                                                : 'bg-white text-slate-700 border-slate-200'
                                                        }`}>
                                                            <Users className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                                            <span>{guestCount}/{roomCap}<span className="hidden sm:inline"> người</span></span>
                                                            {isFull && <span className="text-[10px] text-sky-600 font-semibold hidden sm:inline">(Đã tối đa)</span>}
                                                        </span>

                                                        <button
                                                            type="button"
                                                            disabled={isFull}
                                                            onClick={() => {
                                                                setFastPasteTarget(room.room_key);
                                                                setFastPasteText('');
                                                                setFastPasteError('');
                                                                setShowFastPasteModal(true);
                                                            }}
                                                            title={isFull ? `Phòng đã đạt sức chứa tối đa (${roomCap} người)` : 'Dán nhanh khách vào phòng này từ Excel'}
                                                            className={`flex-1 sm:flex-initial justify-center min-h-[34px] sm:min-h-0 px-2 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-[11px] font-bold border transition flex items-center gap-1 whitespace-nowrap ${
                                                                isFull
                                                                    ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60'
                                                                    : 'bg-white hover:bg-emerald-50 text-emerald-700 border-emerald-200 cursor-pointer active:scale-95'
                                                            }`}
                                                        >
                                                            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                                            <span>Dán Excel</span>
                                                        </button>

                                                        <button
                                                            type="button"
                                                            disabled={isFull}
                                                            onClick={() => handleAddGuestToAllocatedRoom(room.room_key)}
                                                            title={isFull ? `Phòng đã đạt sức chứa tối đa (${roomCap} người)` : 'Thêm người ở cùng'}
                                                            className={`flex-1 sm:flex-initial justify-center min-h-[34px] sm:min-h-0 px-2 sm:px-3 py-1.5 sm:py-1 rounded-lg text-[11px] font-bold border transition flex items-center gap-1 whitespace-nowrap ${
                                                                isFull
                                                                    ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60'
                                                                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200 cursor-pointer active:scale-95'
                                                            }`}
                                                        >
                                                            <Plus className="w-3.5 h-3.5 shrink-0" />
                                                            <span>Thêm người</span>
                                                        </button>
                                                    </div>
                                                </div>

                                                {/* Danh sách khách trong phòng */}
                                                <div className="space-y-2.5">
                                                    {room.guests.map((guest, gIdx) => {
                                                        const isPrimary = Boolean(guest.is_primary || gIdx === 0);

                                                        return (
                                                            <div
                                                                key={guest.id || gIdx}
                                                                className={`p-3 rounded-xl border transition ${
                                                                    isPrimary
                                                                        ? 'bg-sky-50/40 border-sky-200/80'
                                                                        : 'bg-white border-slate-200'
                                                                }`}
                                                            >
                                                                <div className="flex items-center justify-between mb-2">
                                                                    <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                                                                        {isPrimary ? (
                                                                            <UserCheck className="w-3.5 h-3.5 text-sky-600" />
                                                                        ) : (
                                                                            <User className="w-3.5 h-3.5 text-slate-500" />
                                                                        )}
                                                                        <span>{isPrimary ? 'Khách đại diện phòng' : `Người ở cùng phòng #${gIdx}`}</span>
                                                                    </span>

                                                                    {!isPrimary && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleRemoveGuestFromAllocatedRoom(room.room_key, gIdx)}
                                                                            className="min-h-[36px] sm:min-h-0 px-2 py-1.5 sm:p-0.5 text-rose-600 hover:text-rose-800 text-xs sm:text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-rose-50 rounded-lg sm:rounded transition"
                                                                        >
                                                                            <Trash2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                                                                            <span>Xóa</span>
                                                                        </button>
                                                                    )}
                                                                </div>

                                                                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-[11px]">
                                                                    {/* Họ và tên */}
                                                                    <div className="col-span-2">
                                                                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                                                                            Họ và tên
                                                                        </label>
                                                                        <input
                                                                            type="text"
                                                                            value={guest.full_name || ''}
                                                                            onChange={(e) => handleAllocatedGuestFieldChange(room.room_key, gIdx, 'full_name', e.target.value)}
                                                                            placeholder={isPrimary && room.global_index === 1 ? leaderName || 'Nguyễn Văn A' : 'Nguyễn Văn A'}
                                                                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-base sm:text-xs font-semibold text-slate-900 placeholder:text-xs focus:outline-none focus:ring-1 focus:ring-sky-500/25 focus:border-sky-500"
                                                                        />
                                                                    </div>

                                                                    {/* Loại giấy tờ */}
                                                                    <div>
                                                                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Loại giấy tờ</label>
                                                                        <select
                                                                            value={guest.id_type || 'CCCD'}
                                                                            onChange={(e) => handleAllocatedGuestFieldChange(room.room_key, gIdx, 'id_type', e.target.value)}
                                                                            className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-base sm:text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-sky-500/25 focus:border-sky-500 cursor-pointer"
                                                                        >
                                                                            <option value="CCCD">CCCD</option>
                                                                            <option value="PASSPORT">Hộ chiếu</option>
                                                                            <option value="OTHER">Khác</option>
                                                                        </select>
                                                                    </div>

                                                                    {/* Giới tính */}
                                                                    <div className="sm:order-4">
                                                                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Giới tính</label>
                                                                        <select
                                                                            value={guest.gender || 'Nam'}
                                                                            onChange={(e) => handleAllocatedGuestFieldChange(room.room_key, gIdx, 'gender', e.target.value)}
                                                                            className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-base sm:text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-sky-500/25 focus:border-sky-500 cursor-pointer"
                                                                        >
                                                                            <option value="Nam">Nam</option>
                                                                            <option value="Nữ">Nữ</option>
                                                                            <option value="Khác">Khác</option>
                                                                        </select>
                                                                    </div>

                                                                    {/* Số giấy tờ */}
                                                                    <div className="col-span-2 sm:col-span-1 sm:order-3">
                                                                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Số CCCD / Hộ chiếu</label>
                                                                        <input
                                                                            type="text"
                                                                            value={guest.id_number || ''}
                                                                            onChange={(e) => handleAllocatedGuestFieldChange(room.room_key, gIdx, 'id_number', e.target.value)}
                                                                            placeholder={isPrimary && room.global_index === 1 ? identityCard || 'Số định danh...' : 'Số định danh...'}
                                                                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-base sm:text-xs font-mono text-slate-900 placeholder:text-xs focus:outline-none focus:ring-1 focus:ring-sky-500/25 focus:border-sky-500"
                                                                        />
                                                                    </div>

                                                                    {/* Ngày sinh */}
                                                                    <div className="col-span-2 sm:col-span-1 sm:order-5">
                                                                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Ngày sinh</label>
                                                                        <input
                                                                            type="date"
                                                                            value={guest.date_of_birth || ''}
                                                                            onChange={(e) => handleAllocatedGuestFieldChange(room.room_key, gIdx, 'date_of_birth', e.target.value)}
                                                                            className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-base sm:text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-sky-500/25 focus:border-sky-500 cursor-pointer font-sans tabular-nums"
                                                                        />
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>

                                                {/* Dịch vụ chọn kèm cho phòng này */}
                                                <div className="pt-3 border-t border-slate-200/80 space-y-2.5">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 min-w-0 flex-1">
                                                            <Bell className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                                            <span className="sm:hidden truncate">Dịch vụ phòng này</span>
                                                            <span className="hidden sm:inline truncate">Dịch vụ tiện ích chọn kèm phòng này</span>
                                                            {room.services && room.services.length > 0 && (
                                                                <span className="px-1.5 sm:px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 font-bold text-[10px] font-sans tabular-nums whitespace-nowrap shrink-0">
                                                                    {room.services.length}<span className="hidden sm:inline"> dịch vụ</span>
                                                                </span>
                                                            )}
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => setActiveServicePickerRoomKey(activeServicePickerRoomKey === room.room_key ? null : room.room_key)}
                                                            className="min-h-[34px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 rounded-lg text-[11px] font-bold bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 flex items-center gap-1 transition cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
                                                        >
                                                            <Plus className="w-3 h-3 shrink-0" />
                                                            <span>{activeServicePickerRoomKey === room.room_key ? 'Đóng menu' : 'Thêm dịch vụ'}</span>
                                                        </button>
                                                    </div>

                                                    {/* Danh sách dịch vụ đã chọn cho phòng */}
                                                    {room.services && room.services.length > 0 ? (
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                            {room.services.map((svc) => (
                                                                <div key={svc.service_id} className="p-2.5 rounded-xl bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-2.5 shadow-2xs">
                                                                    <div className="flex items-center gap-2.5 min-w-0 flex-1 w-full">
                                                                        <img
                                                                            src={svc.image || 'https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=200&q=80'}
                                                                            alt={svc.name}
                                                                            loading="lazy"
                                                                            className="w-10 h-10 rounded-lg object-cover shrink-0 border border-slate-200/80 bg-slate-100"
                                                                        />
                                                                        <div className="min-w-0 flex-1">
                                                                            <div className="text-xs font-bold text-slate-900 truncate">{svc.name}</div>
                                                                            <div className="text-[11px] text-sky-700 font-semibold font-sans tabular-nums">
                                                                                {formatCurrency(svc.price)} / lần
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                    <div className="flex items-center justify-end gap-1.5 w-full sm:w-auto pt-1.5 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleUpdateServiceQtyInRoom(room.room_key, svc.service_id, -1)}
                                                                            className="w-8 h-8 sm:w-7 sm:h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-black text-sm sm:text-xs flex items-center justify-center cursor-pointer"
                                                                        >
                                                                            -
                                                                        </button>
                                                                        <span className="w-6 text-center text-xs font-black text-slate-800 font-sans tabular-nums">{svc.quantity}</span>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleUpdateServiceQtyInRoom(room.room_key, svc.service_id, 1)}
                                                                            className="w-8 h-8 sm:w-7 sm:h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-black text-sm sm:text-xs flex items-center justify-center cursor-pointer"
                                                                        >
                                                                            +
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleRemoveServiceFromRoom(room.room_key, svc.service_id)}
                                                                            className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg text-xs ml-0.5 cursor-pointer transition"
                                                                            title="Xóa dịch vụ"
                                                                        >
                                                                            <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <div className="text-[11px] text-slate-400 italic">
                                                            Chưa chọn dịch vụ tại phòng nào (Ẩm thực, Đồ uống, Spa, Giặt ủi...). Riêng xe đưa đón sân bay chọn ở mục Đưa đón đoàn bên dưới.
                                                        </div>
                                                    )}

                                                    {/* Panel chọn dịch vụ cho phòng này */}
                                                    {activeServicePickerRoomKey === room.room_key && (
                                                        <div className="p-3.5 bg-slate-50/90 rounded-2xl border border-slate-200 space-y-3 animate-in fade-in duration-150 shadow-2xs">
                                                            <div className="flex items-center justify-between gap-2">
                                                                <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5 min-w-0 flex-1">
                                                                    <Bell className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                                                    <span className="sm:hidden truncate">Chọn dịch vụ phòng #{room.global_index}</span>
                                                                    <span className="hidden sm:inline truncate">Chọn dịch vụ thêm vào phòng #{room.global_index} ({room.category_name})</span>
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setActiveServicePickerRoomKey(null);
                                                                        setServiceSearchQuery('');
                                                                        setSelectedServiceCategory('all');
                                                                    }}
                                                                    className="text-slate-500 hover:text-slate-700 text-xs px-2 py-0.5 rounded-md hover:bg-white transition cursor-pointer font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                                                >
                                                                    <X className="w-3.5 h-3.5 shrink-0" />
                                                                    <span>Đóng</span>
                                                                </button>
                                                            </div>

                                                            {/* Thanh tìm kiếm & Lọc nhóm dịch vụ */}
                                                            <div className="space-y-2">
                                                                <div className="relative">
                                                                    <input
                                                                        type="text"
                                                                        value={serviceSearchQuery}
                                                                        onChange={(e) => setServiceSearchQuery(e.target.value)}
                                                                        placeholder="Tìm nhanh dịch vụ tại phòng (Ẩm thực, Đồ uống, Spa, Giặt ủi...)"
                                                                        className="w-full pl-8 pr-8 py-1.5 bg-white border border-slate-200 rounded-xl text-base sm:text-xs text-slate-800 placeholder:text-xs placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                                                                    />
                                                                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                                                    {serviceSearchQuery && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setServiceSearchQuery('')}
                                                                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                                                        >
                                                                            <X className="w-3.5 h-3.5" />
                                                                        </button>
                                                                    )}
                                                                </div>

                                                                {/* Nhóm dịch vụ (Tabs / Pills) */}
                                                                {serviceCategories.length > 0 && (
                                                                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px] no-scrollbar">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setSelectedServiceCategory('all')}
                                                                            className={`px-2.5 py-1 rounded-full font-bold whitespace-nowrap transition cursor-pointer ${
                                                                                selectedServiceCategory === 'all'
                                                                                    ? 'bg-slate-900 text-white shadow-2xs'
                                                                                    : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                                                                            }`}
                                                                        >
                                                                            Tất cả ({inRoomServices.length})
                                                                        </button>
                                                                        {serviceCategories.map((cat) => {
                                                                            const countInCat = inRoomServices.filter((s) => {
                                                                                return String(s.category_id || s.category?.id || '') === String(cat.id) || (s.category_name || s.category?.name) === cat.name;
                                                                            }).length;
                                                                            return (
                                                                                <button
                                                                                    key={cat.id}
                                                                                    type="button"
                                                                                    onClick={() => setSelectedServiceCategory(cat.id)}
                                                                                    className={`px-2.5 py-1 rounded-full font-bold whitespace-nowrap transition cursor-pointer flex items-center gap-1 ${
                                                                                        String(selectedServiceCategory) === String(cat.id)
                                                                                            ? 'bg-gradient-to-r from-sky-600 to-blue-700 text-white shadow-2xs'
                                                                                            : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                                                                                    }`}
                                                                                >
                                                                                    {renderCorpCategoryIcon(cat.name, cat.icon, 'w-3 h-3 shrink-0')}
                                                                                    <span>{cat.name}</span>
                                                                                    <span className="opacity-70 text-[10px]">({countInCat})</span>
                                                                                </button>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                )}
                                                            </div>

                                                            {/* Lưới danh sách dịch vụ */}
                                                            {availableServices.length > 0 ? (
                                                                filteredServices.length > 0 ? (
                                                                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 sm:gap-2.5 max-h-[45dvh] sm:max-h-72 overflow-y-auto pr-1">
                                                                        {filteredServices.map((svcItem) => {
                                                                            const existingInRoom = (room.services || []).find((s) => s.service_id === svcItem.id);
                                                                            const qtyInRoom = existingInRoom ? existingInRoom.quantity : 0;
                                                                            const svcImg = svcItem.display_image || svcItem.image_url || svcItem.image || 'https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=200&q=80';
                                                                            const isTransItem = isCorpTransportService(svcItem);
                                                                            const catDisplay = isTransItem ? 'Đưa đón & Vận chuyển' : (svcItem.category?.name || svcItem.category_name || 'Tiện ích');
                                                                            return (
                                                                                <div
                                                                                    key={svcItem.id}
                                                                                    className={`p-2 sm:p-2.5 rounded-xl border text-left flex flex-col justify-between transition ${
                                                                                        qtyInRoom > 0
                                                                                            ? 'bg-sky-50/70 border-sky-300 ring-1 ring-sky-400/20'
                                                                                            : 'bg-white border-slate-200 hover:border-sky-300 shadow-2xs'
                                                                                    }`}
                                                                                >
                                                                                    <div className="min-w-0">
                                                                                        <div className="flex items-center justify-between gap-1 mb-1.5">
                                                                                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded truncate max-w-[210px] sm:max-w-[140px] inline-flex items-center gap-1 ${
                                                                                                isTransItem ? 'bg-sky-100/80 text-sky-800' : 'bg-slate-100 text-slate-600'
                                                                                            }`}>
                                                                                                {renderCorpCategoryIcon(catDisplay, svcItem.category_icon, 'w-2.5 h-2.5 text-slate-400 shrink-0')}
                                                                                                <span className="truncate">{catDisplay}</span>
                                                                                            </span>
                                                                                            {qtyInRoom > 0 && (
                                                                                                <span className="text-[10px] font-black text-sky-800 bg-sky-100 px-1.5 py-0.2 rounded-full font-sans tabular-nums">
                                                                                                    x{qtyInRoom}
                                                                                                </span>
                                                                                            )}
                                                                                        </div>
                                                                                        <div className="flex items-start gap-2">
                                                                                            <img
                                                                                                src={svcImg}
                                                                                                alt={svcItem.name}
                                                                                                loading="lazy"
                                                                                                className="w-11 h-11 sm:w-12 sm:h-12 rounded-lg object-cover shrink-0 border border-slate-200/80 bg-slate-100"
                                                                                            />
                                                                                            <div className="min-w-0 flex-1">
                                                                                                <div className="font-bold text-slate-900 text-xs truncate" title={svcItem.name}>
                                                                                                    {svcItem.name}
                                                                                                </div>
                                                                                                {svcItem.description && (
                                                                                                    <div className="text-[10px] text-slate-400 line-clamp-1 mt-0.5" title={svcItem.description}>
                                                                                                        {svcItem.description}
                                                                                                    </div>
                                                                                                )}
                                                                                                <div className="text-xs font-black text-slate-900 mt-1 font-sans tabular-nums">
                                                                                                    {formatCurrency(svcItem.price)}
                                                                                                    {isTransItem && <span className="text-[10px] font-semibold text-slate-500"> / chuyến</span>}
                                                                                                </div>
                                                                                            </div>
                                                                                        </div>
                                                                                    </div>
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() => handleAddServiceToRoom(room.room_key, svcItem)}
                                                                                        className={`mt-2 w-full py-1.5 px-2 rounded-lg font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1 active:scale-95 ${
                                                                                            qtyInRoom > 0
                                                                                                ? 'bg-gradient-to-r from-sky-600 to-blue-700 text-white hover:from-sky-700 hover:to-blue-800 shadow-2xs'
                                                                                                : 'bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200'
                                                                                        }`}
                                                                                    >
                                                                                        <span>{qtyInRoom > 0 ? 'Thêm tiếp (+1)' : '+ Thêm vào phòng'}</span>
                                                                                    </button>
                                                                                </div>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                ) : (
                                                                    <div className="text-center py-6 bg-white rounded-xl border border-dashed border-slate-200 space-y-1.5">
                                                                        <Search className="w-5 h-5 text-slate-300 mx-auto" />
                                                                        <p className="text-xs font-semibold text-slate-600">
                                                                            Không tìm thấy dịch vụ nào phù hợp với từ khóa "{serviceSearchQuery}".
                                                                        </p>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => {
                                                                                setServiceSearchQuery('');
                                                                                setSelectedServiceCategory('all');
                                                                            }}
                                                                            className="text-[11px] font-bold text-amber-600 hover:text-amber-800 underline cursor-pointer"
                                                                        >
                                                                            Đặt lại tìm kiếm & danh mục
                                                                        </button>
                                                                    </div>
                                                                )
                                                            ) : (
                                                                <div className="text-center py-4 text-xs text-slate-400">
                                                                    Đang tải danh mục dịch vụ khách sạn...
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}

                    {/* ĐƯA ĐÓN SÂN BAY CẤP ĐOÀN (TÙY CHỌN — CÓ ĐẦY ĐỦ THÔNG TIN CHUYẾN BAY & GIỜ ĐÓN) */}
                    {totalRoomsCount > 0 && transportServices.length > 0 && (
                        <div className="bg-white rounded-3xl p-4 sm:p-8 border border-slate-200 shadow-md space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="flex items-start gap-3">
                                    <div className="w-10 h-10 rounded-2xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
                                        <Car className="w-5 h-5" />
                                    </div>
                                    <div>
                                        <h3 className="text-sm sm:text-base font-black text-slate-900">
                                            Đưa Đón Sân Bay Cho Đoàn <span className="text-xs font-semibold text-slate-400">(Tùy chọn)</span>
                                        </h3>
                                        <p className="text-xs text-slate-500 mt-0.5">
                                            Đặt xe đón/tiễn chung theo lịch bay của đoàn và cộng thẳng vào hợp đồng đoàn (Master Folio).
                                        </p>
                                    </div>
                                </div>
                                <label className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border border-sky-200 bg-sky-50/70 hover:bg-sky-100/70 transition cursor-pointer select-none shrink-0 self-start sm:self-auto">
                                    <input
                                        type="checkbox"
                                        checked={groupTransport.enabled}
                                        onChange={(e) => {
                                            const checked = e.target.checked;
                                            const defaultPassengers = Math.max(
                                                2,
                                                roomingList.reduce((acc, r) => acc + Math.max(1, (r.guests || []).filter((g) => (g.full_name || '').trim()).length), 0) || totalRoomsCount * 2
                                            );
                                            setGroupTransport((prev) => ({
                                                ...prev,
                                                enabled: checked,
                                                service_id: prev.service_id || String(transportServices[0]?.id || ''),
                                                pickup_time: prev.pickup_time || getDefaultTransportPickupTime(checkInDate),
                                                passengers: prev.passengers || defaultPassengers
                                            }));
                                        }}
                                        className="w-4 h-4 rounded accent-sky-600 cursor-pointer"
                                    />
                                    <span className="text-xs font-bold text-sky-900">Đăng ký xe cho đoàn</span>
                                </label>
                            </div>

                            {groupTransport.enabled && (() => {
                                const selectedTransSvc = transportServices.find((s) => String(s.id) === String(groupTransport.service_id)) || transportServices[0];
                                const maxVehicles = Math.min(10, Math.max(2, totalRoomsCount * 2));
                                const totalVehiclePrice = Number(selectedTransSvc?.price || 0) * Math.max(1, Number(groupTransport.quantity) || 1);
                                return (
                                    <div className="pt-4 border-t border-slate-100 space-y-4 animate-in fade-in duration-150">
                                        {/* Chọn loại xe & số chuyến */}
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                            <div className="sm:col-span-2">
                                                <label className="block text-[11px] font-bold text-slate-700 mb-1">Loại xe đưa đón</label>
                                                <div className="flex items-center gap-2.5">
                                                    {selectedTransSvc && (
                                                        <img
                                                            src={selectedTransSvc.display_image || selectedTransSvc.image_url || selectedTransSvc.image || 'https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=200&q=80'}
                                                            alt={selectedTransSvc.name}
                                                            className="w-10 h-10 rounded-xl object-cover shrink-0 border border-sky-200 bg-slate-100"
                                                        />
                                                    )}
                                                    <select
                                                        value={groupTransport.service_id}
                                                        onChange={(e) => setGroupTransport((prev) => ({ ...prev, service_id: e.target.value }))}
                                                        className="flex-1 min-w-0 min-h-[42px] sm:min-h-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-xs font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-sky-500"
                                                    >
                                                        {transportServices.map((svc) => (
                                                            <option key={svc.id} value={String(svc.id)}>
                                                                {svc.name} — {formatCurrency(svc.price)} / chuyến
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>
                                            <div>
                                                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                                    Số xe / chuyến <span className="font-normal text-slate-400">(tối đa {maxVehicles})</span>
                                                </label>
                                                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl">
                                                    <button
                                                        type="button"
                                                        onClick={() => setGroupTransport((prev) => ({ ...prev, quantity: Math.max(1, (Number(prev.quantity) || 1) - 1) }))}
                                                        className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-black flex items-center justify-center cursor-pointer"
                                                    >
                                                        -
                                                    </button>
                                                    <span className="text-xs font-black text-slate-900 tabular-nums">
                                                        {groupTransport.quantity} chuyến
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => setGroupTransport((prev) => ({ ...prev, quantity: Math.min(maxVehicles, (Number(prev.quantity) || 1) + 1) }))}
                                                        className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-black flex items-center justify-center cursor-pointer"
                                                    >
                                                        +
                                                    </button>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Chi tiết hành trình */}
                                        <div className="p-4 bg-sky-50/50 border border-sky-200/80 rounded-2xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                            <div>
                                                <label className="block text-[11px] font-bold text-slate-700 mb-1">Chiều di chuyển</label>
                                                <select
                                                    value={groupTransport.trip_type}
                                                    onChange={(e) => {
                                                        const nextType = e.target.value;
                                                        setGroupTransport((prev) => ({
                                                            ...prev,
                                                            trip_type: nextType,
                                                            pickup_location: nextType === 'dropoff'
                                                                ? 'Sảnh chính Khách sạn'
                                                                : (prev.pickup_location === 'Sảnh chính Khách sạn' || !prev.pickup_location
                                                                    ? 'Sân bay Quốc tế Đà Nẵng'
                                                                    : prev.pickup_location)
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
                                                <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center gap-1">
                                                    <Plane className="w-3 h-3 text-sky-600" />
                                                    <span>Mã chuyến bay / Mã tàu</span>
                                                </label>
                                                <input
                                                    type="text"
                                                    value={groupTransport.flight_code}
                                                    onChange={(e) => setGroupTransport((prev) => ({ ...prev, flight_code: e.target.value.toUpperCase() }))}
                                                    placeholder="VD: VN123, VJ620..."
                                                    className="w-full min-h-[42px] sm:min-h-0 px-3 py-2 bg-white border border-sky-200 rounded-xl text-base sm:text-xs font-mono font-bold uppercase text-slate-900 focus:outline-none focus:border-sky-500"
                                                />
                                            </div>

                                            <div>
                                                <label className="block text-[11px] font-bold text-slate-700 mb-1">Ngày giờ đón dự kiến</label>
                                                <input
                                                    type="datetime-local"
                                                    value={groupTransport.pickup_time || getDefaultTransportPickupTime(checkInDate)}
                                                    min={formatLocalDateTimeInput(new Date())}
                                                    max={checkOutDate ? `${String(checkOutDate).split('T')[0]}T23:59` : undefined}
                                                    onChange={(e) => setGroupTransport((prev) => ({ ...prev, pickup_time: e.target.value }))}
                                                    className="w-full min-w-0 max-w-full appearance-none min-h-[42px] sm:min-h-0 px-3 py-2 bg-white border border-sky-200 rounded-xl text-base sm:text-xs font-semibold text-slate-800 focus:outline-none focus:border-sky-500"
                                                />
                                            </div>

                                            <div className="sm:col-span-2">
                                                <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center gap-1">
                                                    <MapPin className="w-3 h-3 text-sky-600" />
                                                    <span>Điểm đón / Cổng đón <span className="text-rose-500">*</span></span>
                                                </label>
                                                <input
                                                    type="text"
                                                    value={groupTransport.pickup_location}
                                                    onChange={(e) => setGroupTransport((prev) => ({ ...prev, pickup_location: e.target.value }))}
                                                    placeholder="VD: Cổng đến Quốc nội - Sân bay Quốc tế Đà Nẵng"
                                                    className="w-full min-h-[42px] sm:min-h-0 px-3 py-2 bg-white border border-sky-200 rounded-xl text-base sm:text-xs text-slate-800 focus:outline-none focus:border-sky-500"
                                                />
                                            </div>

                                            <div>
                                                <label className="block text-[11px] font-bold text-slate-700 mb-1">Số khách &amp; Hành lý</label>
                                                <div className="flex items-center gap-2">
                                                    <input
                                                        type="number"
                                                        min={1}
                                                        max={100}
                                                        value={groupTransport.passengers}
                                                        onChange={(e) => setGroupTransport((prev) => ({ ...prev, passengers: Math.max(1, Number(e.target.value) || 1) }))}
                                                        className="w-16 min-h-[42px] sm:min-h-0 px-2.5 py-2 bg-white border border-sky-200 rounded-xl text-base sm:text-xs font-bold text-slate-900 text-center focus:outline-none focus:border-sky-500"
                                                        title="Số hành khách"
                                                    />
                                                    <input
                                                        type="text"
                                                        value={groupTransport.luggage}
                                                        onChange={(e) => setGroupTransport((prev) => ({ ...prev, luggage: e.target.value }))}
                                                        placeholder="VD: 6 vali lớn..."
                                                        className="flex-1 min-w-0 min-h-[42px] sm:min-h-0 px-3 py-2 bg-white border border-sky-200 rounded-xl text-base sm:text-xs text-slate-800 focus:outline-none focus:border-sky-500"
                                                    />
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs pt-1">
                                            <p className="text-[11px] text-slate-500 italic">
                                                * Nếu có thành viên / phòng VIP bay giờ riêng, sau khi đặt đoàn xong vẫn có thể đặt thêm chuyến xe lẻ tại mục Dịch vụ.
                                            </p>
                                            <div className="font-black text-sky-700 whitespace-nowrap shrink-0 tabular-nums">
                                                Phí đưa đón đoàn: +{formatCurrency(totalVehiclePrice)}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })()}
                        </div>
                    )}

                    {/* TỔNG KẾT & CHỌN HÌNH THỨC THANH TOÁN */}
                    <div id="corporate-payment-summary" className="bg-white rounded-3xl p-4 sm:p-8 border border-slate-200 shadow-md space-y-5 sm:space-y-6 scroll-mt-24">
                        {/* 1. CHÍNH SÁCH THANH TOÁN PHÁT SINH TẠI PHÒNG (BILLING ROUTING) */}
                        <div className="space-y-3 pb-5 border-b border-slate-200">
                            <div className="flex items-center justify-between gap-2">
                                <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-start sm:items-center gap-2">
                                    <Scale className="w-4 h-4 text-sky-600 shrink-0 mt-0.5 sm:mt-0" />
                                    <span className="sm:hidden">Chi trả dịch vụ phát sinh tại phòng:</span>
                                    <span className="hidden sm:inline">Chính sách chi trả dịch vụ phát sinh tại phòng (Minibar, Giặt là, Ăn uống...):</span>
                                </label>
                                <span className="text-[11px] text-slate-500 font-medium hidden sm:inline shrink-0">Quy định hạch toán</span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                {/* Tùy chọn 1: Khách tự trả phát sinh (ROOM_ONLY) */}
                                <div
                                    onClick={() => setBillingType('ROOM_ONLY')}
                                    className={`p-3.5 sm:p-4 rounded-2xl border-2 transition cursor-pointer flex items-start gap-3 ${
                                        billingType === 'ROOM_ONLY'
                                            ? 'border-sky-500 bg-sky-50/45 shadow-sm ring-2 ring-sky-500/15'
                                            : 'border-slate-200 bg-slate-50/50 hover:bg-white hover:border-slate-300'
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="billingType"
                                        checked={billingType === 'ROOM_ONLY'}
                                        onChange={() => setBillingType('ROOM_ONLY')}
                                        className="mt-1 w-4 h-4 text-sky-600 focus:ring-sky-500 accent-sky-600 cursor-pointer shrink-0"
                                    />
                                    <div className="space-y-1 min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                            <span className="text-xs font-black text-slate-900">Khách tự trả chi phí phát sinh</span>
                                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-700 whitespace-nowrap shrink-0">
                                                Mặc định
                                            </span>
                                        </div>
                                        <p className="text-[11px] text-slate-500 leading-relaxed">
                                            Công ty chỉ chi trả tiền phòng & dịch vụ đặt trước theo hợp đồng. Khách từng phòng tự thanh toán chi phí phát sinh cá nhân khi trả phòng lẻ tại quầy lễ tân.
                                        </p>
                                    </div>
                                </div>

                                {/* Tùy chọn 2: Công ty chi trả toàn bộ (ALL_INCLUSIVE) */}
                                <div
                                    onClick={() => setBillingType('ALL_INCLUSIVE')}
                                    className={`p-3.5 sm:p-4 rounded-2xl border-2 transition cursor-pointer flex items-start gap-3 ${
                                        billingType === 'ALL_INCLUSIVE'
                                            ? 'border-blue-600 bg-blue-50/45 shadow-sm ring-2 ring-blue-600/15'
                                            : 'border-slate-200 bg-slate-50/50 hover:bg-white hover:border-slate-300'
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="billingType"
                                        checked={billingType === 'ALL_INCLUSIVE'}
                                        onChange={() => setBillingType('ALL_INCLUSIVE')}
                                        className="mt-1 w-4 h-4 text-blue-600 focus:ring-blue-500 accent-blue-600 cursor-pointer shrink-0"
                                    />
                                    <div className="space-y-1 min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                            <span className="text-xs font-black text-slate-900">Công ty chi trả toàn bộ</span>
                                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800 whitespace-nowrap shrink-0">
                                                Bao trọn gói
                                            </span>
                                        </div>
                                        <p className="text-[11px] text-slate-500 leading-relaxed">
                                            Công ty bảo lãnh toàn bộ chi phí. Mọi dịch vụ phát sinh của các phòng sẽ được gộp vào Hóa đơn tổng (Master Folio) của công ty để quyết toán khi trả đoàn.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* 2. CHỌN HÌNH THỨC THANH TOÁN */}
                        <div className="space-y-3">
                            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-start sm:items-center gap-2">
                                <CreditCard className="w-4 h-4 text-sky-600 shrink-0 mt-0.5 sm:mt-0" />
                                <span className="sm:hidden">Hình thức thanh toán đoàn:</span>
                                <span className="hidden sm:inline">Lựa chọn hình thức thanh toán cho toàn đoàn:</span>
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
                                {/* Tùy chọn A: Đặt cọc 50% */}
                                <div
                                    onClick={() => setPaymentOption('DEPOSIT_50')}
                                    className={`p-3.5 sm:p-4 rounded-2xl border-2 transition cursor-pointer flex items-start gap-3 ${
                                        paymentOption === 'DEPOSIT_50'
                                            ? 'border-sky-500 bg-sky-50/45 shadow-sm ring-2 ring-sky-500/15'
                                            : 'border-slate-200 bg-slate-50/50 hover:bg-white hover:border-slate-300'
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="paymentOption"
                                        checked={paymentOption === 'DEPOSIT_50'}
                                        onChange={() => setPaymentOption('DEPOSIT_50')}
                                        className="mt-1 w-4 h-4 text-sky-600 focus:ring-sky-500 accent-sky-600 cursor-pointer shrink-0"
                                    />
                                    <div className="space-y-1 min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                            <span className="text-xs font-black text-slate-900">Đặt cọc {hotelSettings.group_deposit_percent || 50}% giữ phòng</span>
                                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800 whitespace-nowrap shrink-0">
                                                Phổ biến
                                            </span>
                                        </div>
                                        <p className="text-[11px] text-slate-500 leading-relaxed">
                                            Thanh toán trước {hotelSettings.group_deposit_percent || 50}% (gồm phòng & dịch vụ). {100 - (hotelSettings.group_deposit_percent || 50)}% còn lại thanh toán khi làm thủ tục nhận phòng hoặc trả phòng.
                                        </p>
                                        <div className="text-xs font-bold text-sky-700 pt-0.5 font-sans tabular-nums">
                                            Số tiền thanh toán: {formatCurrency(Math.round(grandTotal * ((hotelSettings.group_deposit_percent || 50) / 100)))}
                                        </div>
                                    </div>
                                </div>

                                {/* Tùy chọn B: Thanh toán 100% */}
                                <div
                                    onClick={() => setPaymentOption('FULL')}
                                    className={`p-3.5 sm:p-4 rounded-2xl border-2 transition cursor-pointer flex items-start gap-3 ${
                                        paymentOption === 'FULL'
                                            ? 'border-emerald-600 bg-emerald-50/50 shadow-sm ring-2 ring-emerald-500/20'
                                            : 'border-slate-200 bg-slate-50/50 hover:bg-white hover:border-slate-300'
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="paymentOption"
                                        checked={paymentOption === 'FULL'}
                                        onChange={() => setPaymentOption('FULL')}
                                        className="mt-1 w-4 h-4 text-emerald-600 focus:ring-emerald-500 accent-emerald-600 cursor-pointer shrink-0"
                                    />
                                    <div className="space-y-1 min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                            <span className="text-xs font-black text-slate-900">Thanh toán toàn bộ 100%</span>
                                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 whitespace-nowrap shrink-0">
                                                Trọn gói
                                            </span>
                                        </div>
                                        <p className="text-[11px] text-slate-500 leading-relaxed">
                                            Tất toán toàn bộ chi phí ngay. Toàn bộ phòng và dịch vụ được tất toán sẵn, khách đoàn đến chỉ việc nhận phòng.
                                        </p>
                                        <div className="text-xs font-bold text-emerald-600 pt-0.5 font-sans tabular-nums">
                                            Số tiền thanh toán: {formatCurrency(grandTotal)}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* 2. BẢNG TÍNH CHI TIẾT TỔNG HỢP */}
                        <div className="space-y-2.5 text-xs pt-4 border-t border-slate-200 font-sans tabular-nums">
                            <div className="flex justify-between items-baseline gap-2 text-slate-600">
                                <span className="min-w-0">
                                    <span className="sm:hidden">Tiền phòng ({totalRoomsCount}p • {nights}đ):</span>
                                    <span className="hidden sm:inline">Tổng tiền phòng gốc ({totalRoomsCount} phòng • {nights} đêm):</span>
                                </span>
                                <span className="font-semibold text-slate-900 whitespace-nowrap shrink-0">{formatCurrency(subtotalAmount)}</span>
                            </div>
                            {totalDiscount > 0 && (
                                <div className="flex justify-between items-baseline gap-2 text-emerald-600 font-semibold">
                                    <span className="min-w-0">
                                        <span className="sm:hidden">Chiết khấu đối tác ({discountPercent}%):</span>
                                        <span className="hidden sm:inline">Chiết khấu đối tác Corporate ({discountPercent}%):</span>
                                    </span>
                                    <span className="whitespace-nowrap shrink-0">-{formatCurrency(totalDiscount)}</span>
                                </div>
                            )}
                            {totalServicesAmount > 0 && (
                                <div className="flex justify-between items-baseline gap-2 text-sky-700 font-semibold">
                                    <span className="min-w-0">
                                        <span className="sm:hidden">Dịch vụ kèm phòng:</span>
                                        <span className="hidden sm:inline">Tổng chi phí dịch vụ chọn kèm các phòng:</span>
                                    </span>
                                    <span className="whitespace-nowrap shrink-0">+{formatCurrency(totalServicesAmount)}</span>
                                </div>
                            )}
                            <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:justify-between sm:items-baseline gap-1">
                                <span className="text-sm sm:text-base font-bold text-slate-900">
                                    <span className="sm:hidden">Tổng giá trị hợp đồng:</span>
                                    <span className="hidden sm:inline">Tổng Giá Trị Hợp Đồng Toàn Đoàn:</span>
                                </span>
                                <span className="text-2xl sm:text-3xl font-black text-slate-900 whitespace-nowrap">{formatCurrency(grandTotal)}</span>
                            </div>
                            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-baseline gap-1 text-sm bg-sky-50/70 p-3.5 rounded-2xl border border-sky-200/80">
                                <span className="text-xs sm:text-sm text-slate-800 font-bold">
                                    {paymentOption === 'FULL' ? (
                                        <>
                                            <span className="sm:hidden">Thanh toán ngay (100%):</span>
                                            <span className="hidden sm:inline">Số tiền thanh toán ngay (100% Trọn gói):</span>
                                        </>
                                    ) : (
                                        <>
                                            <span className="sm:hidden">Đặt cọc giữ chỗ ({hotelSettings.group_deposit_percent || 50}%):</span>
                                            <span className="hidden sm:inline">Tiền đặt cọc giữ chỗ ({hotelSettings.group_deposit_percent || 50}% Tổng đơn):</span>
                                        </>
                                    )}
                                </span>
                                <span className="text-xl font-black text-sky-700 whitespace-nowrap">{formatCurrency(depositAmount)}</span>
                            </div>
                        </div>

                        <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4">
                            <p className="text-[11px] text-slate-500 max-w-md">
                                {paymentOption === 'FULL'
                                    ? 'Sau khi gửi đơn, hệ thống sẽ mở mã QR VietQR để Doanh nghiệp quét thanh toán toàn bộ 100%. Khách sạn sẽ liên hệ xác nhận trong vòng 15 phút.'
                                    : `Sau khi gửi đơn, hệ thống sẽ mở mã QR VietQR để Doanh nghiệp quét thanh toán tiền cọc ${hotelSettings.group_deposit_percent || 50}%. Khách sạn sẽ liên hệ xác nhận trong vòng 15 phút.`}
                            </p>

                            <button
                                type="submit"
                                disabled={isSubmitting || totalRoomsCount === 0}
                                className="w-full sm:w-auto px-4 sm:px-8 py-3.5 sm:py-4 bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 text-white font-extrabold text-xs sm:text-sm rounded-2xl shadow-lg shadow-sky-900/20 transition flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50 whitespace-nowrap"
                            >
                                {isSubmitting ? (
                                    <>
                                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0"></div>
                                        <span>Đang xử lý đơn đoàn...</span>
                                    </>
                                ) : (
                                    <>
                                        <Building2 className="w-4 h-4 shrink-0" />
                                        <span className="sm:hidden">
                                            {paymentOption === 'FULL'
                                                ? `Thanh Toán 100% (${totalRoomsCount} phòng)`
                                                : `Xác Nhận & Cọc ${hotelSettings.group_deposit_percent || 50}% (${totalRoomsCount} phòng)`}
                                        </span>
                                        <span className="hidden sm:inline">
                                            {paymentOption === 'FULL'
                                                ? `Xác Nhận & Thanh Toán 100% (${totalRoomsCount} phòng)`
                                                : `Xác Nhận & Đặt Cọc ${hotelSettings.group_deposit_percent || 50}% (${totalRoomsCount} phòng)`}
                                        </span>
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </form>

                {/* MODAL XÁC NHẬN HỢP ĐỒNG ĐẶT PHÒNG ĐOÀN TRƯỚC KHI TẠO ĐƠN */}
                <CorporateConfirmationModal
                    isOpen={showConfirmModal}
                    onClose={() => {
                        setShowConfirmModal(false);
                        setIsSubmitting(false);
                    }}
                    onConfirm={handleConfirmGroupBooking}
                    isSubmitting={isSubmitting}
                    modalError={modalError}
                    groupName={groupName}
                    leaderName={leaderName}
                    leaderPhone={leaderPhone}
                    leaderEmail={leaderEmail}
                    appliedPartner={appliedPartner}
                    discountPercent={discountPercent}
                    nights={nights}
                    checkInDate={checkInDate}
                    checkOutDate={checkOutDate}
                    hotelSettings={hotelSettings}
                    formatDateDisplay={formatDateDisplay}
                    categories={categories}
                    selectedRooms={selectedRooms}
                    formatCurrency={formatCurrency}
                    isCompanyInvoice={isCompanyInvoice}
                    companyName={companyName}
                    companyTaxCode={companyTaxCode}
                    companyAddress={companyAddress}
                    invoiceRecipientEmail={invoiceRecipientEmail}
                    subtotalAmount={subtotalAmount}
                    totalRoomsCount={totalRoomsCount}
                    totalDiscount={totalDiscount}
                    totalServicesAmount={totalServicesAmount}
                    grandTotal={grandTotal}
                    paymentOption={paymentOption}
                    depositAmount={depositAmount}
                />

                {/* MODAL THÀNH CÔNG & MÃ VIETQR THANH TOÁN */}
                <CorporateSuccessModal
                    createdGroup={createdGroup}
                    isPaidSuccess={isPaidSuccess}
                    hotelSettings={hotelSettings}
                    bankConfig={bankConfig}
                    formatCurrency={formatCurrency}
                />

                {/* MODAL DÁN NHANH DANH SÁCH KHÁCH ĐOÀN TỪ EXCEL */}
                {showFastPasteModal && (
                    <div className="fixed inset-0 z-[999999] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
                        <div className="bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl max-w-xl w-full max-h-[92dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
                            {/* HEADER */}
                            <div className="flex items-center justify-between px-4 py-3 sm:px-6 sm:py-4 border-b border-slate-100 shrink-0">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0 shadow-2xs">
                                        <FileSpreadsheet className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600" />
                                    </div>
                                    <div className="min-w-0">
                                        <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight truncate">
                                            {fastPasteTarget === 'all' ? (
                                                <>
                                                    <span className="sm:hidden">Dán Excel — Toàn đoàn</span>
                                                    <span className="hidden sm:inline">Dán nhanh danh sách khách TOÀN ĐOÀN từ Excel</span>
                                                </>
                                            ) : (() => {
                                                const targetRoom = roomingList.find(r => r.room_key === fastPasteTarget);
                                                return (
                                                    <>
                                                        <span className="sm:hidden">Dán Excel — Phòng #{targetRoom?.global_index || ''}</span>
                                                        <span className="hidden sm:inline">Dán nhanh khách vào Phòng #{targetRoom?.global_index || ''} ({targetRoom?.category_name || ''}) từ Excel</span>
                                                    </>
                                                );
                                            })()}
                                        </h3>
                                        <p className="text-[11px] text-slate-500 line-clamp-1">
                                            {fastPasteTarget === 'all'
                                                ? 'Hệ thống tự động phân bổ lần lượt từng khách vào các phòng theo đúng sức chứa tối đa.'
                                                : (() => {
                                                    const targetRoom = roomingList.find(r => r.room_key === fastPasteTarget);
                                                    return `Nạp danh sách khách cho riêng phòng #${targetRoom?.global_index || ''} (${targetRoom?.category_name || ''}). Sức chứa: ${targetRoom?.capacity || 2} khách.`;
                                                })()}
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowFastPasteModal(false);
                                        setFastPasteError('');
                                    }}
                                    className="w-10 h-10 sm:w-9 sm:h-9 flex items-center justify-center text-slate-400 hover:text-slate-600 transition rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>

                            {/* BODY CUỘN ĐƯỢC */}
                            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-3.5 sm:space-y-4">
                                {/* HƯỚNG DẪN ĐỊNH DẠNG EXCEL */}
                                <div className="p-3 bg-emerald-50/70 rounded-2xl border border-emerald-200 text-emerald-950 text-xs space-y-1.5">
                                    <div className="font-bold flex items-center gap-1.5 text-emerald-900">
                                        <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                        <span>Định dạng hỗ trợ mỗi dòng (Copy từ bảng tính Excel, Google Sheets hoặc Zalo):</span>
                                    </div>
                                    <code className="block bg-white p-2 rounded-xl font-mono text-[11px] text-slate-800 border border-emerald-200/80 shadow-2xs overflow-x-auto">
                                        Họ và tên [Tab hoặc Phẩy] Số CCCD [Tab hoặc Phẩy] Giới tính [Tab hoặc Phẩy] Ngày sinh
                                    </code>
                                    <p className="text-[10px] text-emerald-800 italic">
                                        Ví dụ: "Trần Thị Lan &nbsp;&nbsp;&nbsp; 048198005678 &nbsp;&nbsp;&nbsp; Nữ &nbsp;&nbsp;&nbsp; 20/10/1995"
                                    </p>
                                </div>

                                {/* TEXTAREA NHẬP LIỆU */}
                                <div>
                                    <textarea
                                        rows={6}
                                        value={fastPasteText}
                                        onChange={(e) => {
                                            setFastPasteText(e.target.value);
                                            if (fastPasteError) setFastPasteError('');
                                        }}
                                        placeholder="Dán nội dung từ bảng Excel vào đây...&#10;Trần Thị Lan	048198005678	Nữ	20/10/1995&#10;Lê Văn Hoàng	048092003456	Nam	12/02/1988&#10;Phạm Minh Tuấn	048095007890	Nam	18/06/1992"
                                        className="w-full min-h-[140px] sm:min-h-[180px] p-3 bg-slate-50 border border-slate-200 rounded-2xl text-base sm:text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition placeholder:text-slate-400"
                                    />
                                    {fastPasteError && (
                                        <p className="text-xs text-rose-600 font-semibold mt-1.5 flex items-center gap-1">
                                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                            <span>{fastPasteError}</span>
                                        </p>
                                    )}
                                </div>
                            </div>

                            {/* NÚT THAO TÁC */}
                            <div className="flex items-center justify-end gap-2 sm:gap-2.5 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-4 border-t border-slate-100 bg-slate-50/70 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowFastPasteModal(false);
                                        setFastPasteError('');
                                    }}
                                    className="min-h-[44px] sm:min-h-0 px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs rounded-xl transition cursor-pointer whitespace-nowrap"
                                >
                                    Hủy bỏ
                                </button>
                                <button
                                    type="button"
                                    onClick={handleApplyFastPaste}
                                    className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-4 sm:px-5 py-2.5 bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 text-white font-bold text-xs rounded-xl shadow-md transition cursor-pointer active:scale-95 flex items-center justify-center gap-1.5 whitespace-nowrap"
                                >
                                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                                    <span className="sm:hidden">Phân tích &amp; Nạp</span>
                                    <span className="hidden sm:inline">Phân tích &amp; Nạp vào danh sách</span>
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </main>

            {/* Thanh tóm tắt nổi (Sticky Summary Bar) — Đính gọn đáy màn hình có safe-area trên mobile */}
            {totalRoomsCount > 0 && !createdGroup && !showConfirmModal && !showFastPasteModal && (
                <div className="fixed bottom-0 inset-x-0 sm:bottom-4 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-40 sm:w-[calc(100%-1.5rem)] sm:max-w-4xl animate-in fade-in slide-in-from-bottom-4 duration-200">
                    <div
                        className="bg-white/95 backdrop-blur-md border-t sm:border border-slate-200/90 shadow-xl shadow-slate-900/10 sm:rounded-2xl px-3.5 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between gap-2.5 sm:gap-3"
                        style={{ paddingBottom: 'max(0.65rem, env(safe-area-inset-bottom, 0.65rem))' }}
                    >
                        <div className="min-w-0 flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-4">
                            <div className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-bold text-slate-700">
                                <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200/80 font-sans tabular-nums whitespace-nowrap">
                                    {totalRoomsCount} phòng
                                </span>
                                <span className="text-slate-400">•</span>
                                <span className="font-sans tabular-nums whitespace-nowrap">{nights} đêm</span>
                                {totalServicesAmount > 0 && (
                                    <span className="hidden md:inline-block text-[11px] text-slate-500 font-medium">
                                        (+ dịch vụ)
                                    </span>
                                )}
                            </div>
                            <div className="flex items-baseline gap-2 min-w-0">
                                <span className="text-[11px] text-slate-500 hidden sm:inline">Tạm tính:</span>
                                <span className="text-sm sm:text-base font-black text-slate-900 font-sans tabular-nums truncate">
                                    {formatCurrency(grandTotal)}
                                </span>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={() => {
                                const el = document.getElementById('corporate-payment-summary');
                                el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }}
                            className="min-h-[42px] px-3.5 sm:px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 text-white font-bold text-xs shadow-md shadow-sky-900/20 transition flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95"
                        >
                            <span>Đến thanh toán</span>
                            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                        </button>
                    </div>
                </div>
            )}

            {/* Toast Thông báo sang trọng */}
            {toastNotice && (
                <div className="fixed top-20 sm:top-24 left-4 right-4 sm:left-auto sm:right-8 z-50 p-4 rounded-2xl shadow-2xl border flex items-center gap-3 text-xs sm:text-sm font-semibold animate-in fade-in slide-in-from-top-4 duration-300 max-w-md bg-white border-slate-200 text-slate-800 shadow-slate-900/10">
                    <AlertCircle className={`w-5 h-5 shrink-0 ${toastNotice.type === 'warning' ? 'text-amber-500' : toastNotice.type === 'error' ? 'text-rose-500' : 'text-emerald-500'}`} />
                    <span className="flex-1">{toastNotice.text}</span>
                    <button
                        type="button"
                        onClick={() => setToastNotice(null)}
                        className="text-slate-400 hover:text-slate-700 p-1 rounded-lg cursor-pointer transition"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            <Footer />
        </div>
    );
}
