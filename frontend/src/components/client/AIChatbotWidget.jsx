import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
    X,
    RotateCcw,
    Send,
    Sparkles,
    Bot,
    ChevronDown,
    BedDouble,
    Utensils,
    CalendarCheck,
    Eye,
    FileText,
    CheckCircle2,
    Key,
    CheckCheck,
    AlertCircle,
    Phone,
    Mic,
    MicOff,
    Volume2,
    VolumeX,
    Compass,
    Receipt,
    Wifi,
    Gift,
    Copy,
    Check,
    Calendar,
    Wrench,
    Users,
    PackageSearch,
    Calculator,
    ShieldCheck,
    ThumbsUp,
    ThumbsDown,
    Plus,
    Minus,
    Headphones,
    Clock,
    Globe,
    ImagePlus,
    Scale,
    MapPin
} from 'lucide-react';
import {
    askChatbot,
    confirmChatbotAction,
    getChatbotStatus,
    submitChatbotFeedback
} from '../../services/chatbotService';
import { useHotelSettings } from '../../store/hotelSettingStore';
import { useAuth } from '../../store/authStore';

const getStorageKey = (userId) =>
    userId ? `ta_hotel_ai_chat_history_v5_u_${userId}` : 'ta_hotel_ai_chat_history_v5_guest';

/** Nén ảnh nhẹ phía client (tối đa 1024px, JPEG 0.82) để gửi AI Vision nhanh và ổn định. */
function compressImageForChat(file) {
    return new Promise((resolve, reject) => {
        if (!file || !/^image\/(jpeg|jpg|png|webp)$/i.test(file.type || '')) {
            reject(new Error('Chỉ hỗ trợ ảnh JPG, PNG hoặc WEBP.'));
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            reject(new Error('Ảnh quá lớn (tối đa 10MB). Vui lòng chọn ảnh khác.'));
            return;
        }
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Không thể đọc tệp hình ảnh.'));
        reader.onload = (ev) => {
            const img = new Image();
            img.onerror = () => reject(new Error('Tệp hình ảnh không hợp lệ.'));
            img.onload = () => {
                const MAX_EDGE = 1024;
                let w = img.width || 1;
                let h = img.height || 1;
                if (w > MAX_EDGE || h > MAX_EDGE) {
                    const scale = MAX_EDGE / Math.max(w, h);
                    w = Math.max(1, Math.round(w * scale));
                    h = Math.max(1, Math.round(h * scale));
                }
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, w, h);
                const mime = 'image/jpeg';
                const dataUrl = canvas.toDataURL(mime, 0.82);
                const base64 = dataUrl.split(',')[1] || '';
                resolve({
                    dataUrl,
                    base64,
                    mime,
                    name: file.name || 'photo.jpg',
                });
            };
            img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
    });
}

// Bảng mã ngôn ngữ cho Web Speech API (STT & TTS)
const SPEECH_LANG_MAP = {
    vi: 'vi-VN',
    en: 'en-US',
    ko: 'ko-KR',
    zh: 'zh-CN'
};

// Hàm làm sạch văn bản trước khi đọc bằng Text-to-Speech (bỏ markdown, bảng, url, icon thừa)
function cleanTextForSpeech(text) {
    if (!text) return '';
    return text
        .replace(/<br\s*\/?>/gi, ', ') // Chuyển thẻ xuống dòng HTML thành khoảng nghỉ tự nhiên
        .replace(/\|.*\|/g, ' ') // Bỏ dòng bảng markdown
        .replace(/[*_#`~]/g, '') // Bỏ ký tự markdown
        .replace(/https?:\/\/\S+/g, '') // Bỏ đường link URL
        .replace(/[•\-+]\s+/g, ', ') // Thay bullet point thành dấu phẩy ngắt giọng tự nhiên
        .replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '')
        .replace(/\s+/g, ' ')
        .trim();
}

const SUPPORTED_LANGS = [
    { code: 'vi', short: 'VI', label: 'Tiếng Việt' },
    { code: 'en', short: 'EN', label: 'English' },
    { code: 'ko', short: 'KO', label: '한국어' },
    { code: 'zh', short: 'ZH', label: '中文' }
];

function formatPriceByLang(amount, lang = 'vi') {
    const val = Math.max(0, Math.round(Number(amount) || 0));
    const vndStr = `${val.toLocaleString('vi-VN')} đ`;
    if (lang === 'en') return `${vndStr} (~$${Math.round(val / 25400)} USD)`;
    if (lang === 'ko') return `${vndStr} (~₩${(Math.round(val / 18.5 / 100) * 100).toLocaleString('en-US')} KRW)`;
    if (lang === 'zh') return `${vndStr} (~¥${Math.round(val / 3500)} CNY)`;
    return vndStr;
}

const getWelcomeMessages = (stars = 3, hotelName = 'Khách Sạn TA Đà Nẵng') => ({
    vi: `Xin chào Quý khách! Em là Trợ lý AI của **${hotelName} ${stars}★**, sẵn sàng hỗ trợ 24/7 về phòng trống, dịch vụ, ưu đãi và hỗ trợ lưu trú.\n\nQuý khách có thể chọn nhanh gợi ý bên dưới hoặc gửi câu hỏi nhé ạ!`,
    en: `Welcome! I am your ${stars}★ AI Concierge at **${hotelName}**, available 24/7 for room availability, services, offers, and in-house requests.\n\nTap a quick suggestion below or type your question anytime!`,
    ko: `안녕하세요! **${hotelName} ${stars}★** AI 컨시어지입니다. 객실 조회, 서비스, 혜택 및 투숙 중 요청을 24시간 도와드립니다.\n\n아래 빠른 질문을 선택하시거나 편하게 문의해 주세요!`,
    zh: `您好！我是**${hotelName} ${stars}★** AI礼宾助手，24小时为您查询空房、服务价格、优惠活动及在住需求。\n\n请点击下方快捷问题或直接输入您的需求！`
});

const QUICK_CHIPS_BY_LANG = {
    vi: [
        { id: 'rooms_tomorrow', label: 'Tìm phòng trống ngày mai', icon: BedDouble, query: 'Ngày mai còn phòng trống không và bảng giá thế nào?' },
        { id: 'services_dining', label: 'Bảng giá Spa & Ẩm thực', icon: Utensils, query: 'Cho tôi xem bảng giá dịch vụ Spa, Ẩm thực tại phòng và Xe đưa đón sân bay' },
        { id: 'danang_tour', label: 'Du lịch Đà Nẵng & Xe VIP', icon: Compass, query: 'Gợi ý lịch trình tham quan Đà Nẵng, Cầu Rồng phun lửa và dịch vụ xe đưa đón VIP' },
        { id: 'vouchers_vip', label: 'Ưu đãi & Mã giảm giá', icon: Gift, query: 'Khách sạn đang có những mã giảm giá Voucher và ưu đãi thẻ thành viên VIP nào?' },
        { id: 'inhouse_bill', label: 'Hóa đơn tạm tính & Đơn phòng', icon: Receipt, query: 'Kiểm tra hóa đơn tạm tính và tiến trình đơn đặt phòng của tôi' },
        { id: 'policy_wifi', label: 'Chính sách Nhận/Trả & Wifi', icon: Wifi, query: 'Cho tôi xin giờ nhận/trả phòng tiêu chuẩn, giờ mở cửa hồ bơi và mật khẩu Wifi' },
        { id: 'group_mice', label: 'Đặt đoàn M.I.C.E & VAT', icon: Users, query: 'Cho tôi hỏi chính sách đặt phòng đoàn M.I.C.E, chiết khấu công ty và xuất hóa đơn VAT' },
        { id: 'staff_handoff', label: 'Gặp Lễ tân / Hỗ trợ gấp', icon: Headphones, query: 'Tôi muốn gặp nhân viên lễ tân để được hỗ trợ trực tiếp' }
    ],
    en: [
        { id: 'rooms_tomorrow', label: 'Rooms Available Tomorrow', icon: BedDouble, query: 'What rooms are available tomorrow and what are the rates in USD?' },
        { id: 'services_dining', label: 'Dining, Spa & Limousine', icon: Utensils, query: 'What dining, Ocean Spa and airport transfer services do you offer?' },
        { id: 'danang_tour', label: 'Da Nang Guide & Shuttle', icon: Compass, query: 'Recommend Da Nang sightseeing itinerary (Dragon Bridge, Ba Na Hills, Hoi An) and VIP car service.' },
        { id: 'vouchers_vip', label: 'Promo Codes & VIP Perks', icon: Gift, query: 'What active promotional codes and VIP membership discounts are available?' },
        { id: 'inhouse_bill', label: 'Track Booking & Live Bill', icon: Receipt, query: 'Check my booking reservation status and current provisional bill' },
        { id: 'policy_wifi', label: 'Check-in Policy & Wi-Fi', icon: Wifi, query: 'What are the check-in/out hours, pool hours and Wi-Fi password?' },
        { id: 'group_mice', label: 'Group M.I.C.E & VAT', icon: Users, query: 'Tell me about corporate group M.I.C.E rates and VAT invoicing policy' },
        { id: 'staff_handoff', label: 'Talk to Front Desk', icon: Headphones, query: 'I would like to talk to human staff at the front desk' }
    ],
    ko: [
        { id: 'rooms_tomorrow', label: '내일 예약 가능 객실 (KRW)', icon: BedDouble, query: '내일 이용 가능한 객실과 1박 요금(KRW 원화)을 알려주세요.' },
        { id: 'services_dining', label: '스파 · 다이닝 & 공항 픽업', icon: Utensils, query: '호텔의 인룸 다이닝, 스파 및 다낭 공항 리무진 픽업 서비스 안내해 주세요.' },
        { id: 'danang_tour', label: '다낭 관광 코스 & VIP 차량', icon: Compass, query: '다낭 주요 관광지(용다리 불쇼, 바나힐, 호이안) 코스와 호텔 VIP 차량 서비스 알려주세요.' },
        { id: 'vouchers_vip', label: '할인 코드 & 멤버십 혜택', icon: Gift, query: '현재 사용 가능한 프로모션 할인 코드와 VIP 멤버십 혜택이 어떻게 되나요?' },
        { id: 'inhouse_bill', label: '내 예약 및 실시간 요금 조회', icon: Receipt, query: '내 예약 내역 확인해 줘' },
        { id: 'policy_wifi', label: '체크인 시간 · 수영장 & 와이파이', icon: Wifi, query: '체크인/체크아웃 시간과 수영장 운영 시간, 와이파이 비밀번호 알려주세요.' },
        { id: 'group_mice', label: '단체 M.I.C.E · 법인 할인', icon: Users, query: '기업 단체 M.I.C.E 예약 할인 및 세금계산서 발행 정책 안내해 주세요.' },
        { id: 'staff_handoff', label: '프런트 직원 연결', icon: Headphones, query: '프런트 데스크 직원 연결 부탁드립니다' }
    ],
    zh: [
        { id: 'rooms_tomorrow', label: '明日空房与房价 (CNY)', icon: BedDouble, query: '请问明天有哪些空房和房价（人民币换算）？' },
        { id: 'services_dining', label: '餐饮美食、SPA与接送机', icon: Utensils, query: '请介绍酒店的餐饮服务、SPA水疗及岘港机场接送服务。' },
        { id: 'danang_tour', label: '岘港旅游攻略与贵宾专车', icon: Compass, query: '推荐岘港必去景点（龙桥喷火、巴拿山、会安古镇）及酒店豪华专车服务。' },
        { id: 'vouchers_vip', label: '优惠码与VIP会员礼遇', icon: Gift, query: '请问目前有哪些可用优惠码和会员折扣？' },
        { id: 'inhouse_bill', label: '预订进度与实时账单查询', icon: Receipt, query: '查询我的客房预订订单状态' },
        { id: 'policy_wifi', label: '入住政策、泳池与Wi-Fi', icon: Wifi, query: '请问入住退房时间、无边泳池开放时间及Wi-Fi密码？' },
        { id: 'group_mice', label: '团队 M.I.C.E 与发票', icon: Users, query: '请介绍企业团队 M.I.C.E 预订折扣及增值税发票政策' },
        { id: 'staff_handoff', label: '转人工前台客服', icon: Headphones, query: '我想转人工客服联系前台' }
    ]
};

const I18N_DICT = {
    vi: {
        quick_title: 'Gợi ý hỏi nhanh 1 chạm:',
        rooms_title: 'Phòng gợi ý & Bảng giá theo lịch:',
        swipe_hint: 'Vuốt sang để xem thêm →',
        avail_rooms: (n) => `Còn ${n} phòng`,
        sold_out: 'Tạm hết phòng',
        luxury_tag: 'Đặc Quyền VIP',
        max_guests: (b, c) => `${b} • Tối đa ${c} khách`,
        price_from: 'Giá từ:',
        per_night: ' /đêm',
        view_details: 'Chi tiết',
        book_now: 'Đặt ngay',
        services_title: 'Dịch vụ Ẩm thực, Spa & Xe Đưa Đón:',
        service_price: 'Giá dịch vụ:',
        view_menu_order: 'Đặt dịch vụ này',
        booking_title: 'Tiến trình đơn đặt phòng thời gian thực:',
        found_count: (n) => `Tìm thấy ${n} đơn đặt phòng`,
        room_category: 'Hạng phòng:',
        guest_name: 'Khách hàng:',
        stay_dates: 'Thời gian:',
        total_payment: 'Tổng thanh toán:',
        step_reserved: 'Giữ chỗ',
        step_confirmed: 'Xác nhận',
        step_stay: 'Đang ở',
        step_done: 'Hoàn tất',
        cancelled_warning: 'Đơn đặt phòng này đã bị hủy. Quý khách vui lòng liên hệ lễ tân để được hỗ trợ.',
        booking_history: 'Lịch sử đặt',
        hotline_call: 'Lễ tân +84 1900 8899',
        input_placeholder: 'Hỏi phòng trống, giá dịch vụ, hóa đơn...',
        enter_to_send: 'Nhấn Enter để gửi',
        typing_indicator: 'Trợ lý đang tra cứu số liệu...',
        instant_response: 'Phản hồi tức thì 24/7',
        speak_btn: 'Nghe đọc',
        stop_speak: 'Dừng đọc',
        voice_listening: 'Đang lắng nghe... Hãy nói câu hỏi',
        voice_stop: 'Dừng',
        voice_not_supported: 'Trình duyệt không hỗ trợ nhận diện giọng nói. Quý khách vui lòng dùng Chrome hoặc Edge.',
        voice_denied: 'Microphone chưa được cấp quyền truy cập.',
        inhouse_badge: (room) => `Đang lưu trú: Phòng P.${room}`,
        btn_folio: 'Hóa đơn tạm tính',
        btn_clean: 'Gọi dọn phòng',
        btn_issue: 'Báo hỏng',
        btn_lost_found: 'Tìm đồ',
        folio_query: 'Hóa đơn tạm tính của phòng tôi hiện tại là bao nhiêu?',
        clean_query: 'Dọn phòng giúp tôi',
        issue_query: 'Thiết bị trong phòng tôi bị hỏng, nhờ kỹ thuật lên kiểm tra giúp',
        lost_found_query: 'Kiểm tra giúp tôi xem phòng tôi có đồ bỏ quên thất lạc không',
        svc_qty_label: 'Số lượng:',
        svc_note_ph: 'Ghi chú thêm (vd: ít đường, không hành, giao lúc 19:00)...',
        feedback_helpful: 'Hữu ích',
        feedback_unhelpful: 'Chưa hài lòng',
        copy_btn: 'Sao chép',
        copied_btn: 'Đã sao chép',
        bubble_title: (s) => `Trợ Lý AI ${s}★`,
        bubble_greeting: (name) => (name ? `Kính chào ${name}!` : 'Kính chào Quý khách!'),
        bubble_prompt: 'Em có thể hỗ trợ Quý khách tra cứu phòng trống ngày mai hoặc giải đáp dịch vụ không ạ?',
        bubble_chip_rooms: 'Phòng trống ngày mai',
        bubble_chip_rooms_query: 'Ngày mai còn phòng trống không và bảng giá thế nào?',
        bubble_chip_tour: 'Du lịch Đà Nẵng',
        bubble_chip_tour_query: 'Gợi ý lịch trình tham quan Đà Nẵng, Cầu Rồng phun lửa và dịch vụ xe đưa đón VIP',
        reset_confirm_title: 'Làm mới toàn bộ cuộc trò chuyện?',
        reset_confirm_ok: 'Đồng ý',
        reset_confirm_cancel: 'Hủy',
        group_mice_btn: 'Đặt đoàn M.I.C.E',
        maint_ticket_title: (code, room) => `Phiếu Kỹ Thuật ${code} • P.${room}`,
        maint_priority_label: 'Ưu tiên',
        maint_priority_map: { urgent: 'Khẩn cấp', high: 'Cao', normal: 'Bình thường' },
        maint_photo_added: 'Đã bổ sung ảnh hiện trường vào phiếu này',
        maint_photo_attached: 'Đã đính kèm ảnh hiện trường cho Kỹ thuật viên',
        photo_default_query: 'Nhờ kiểm tra hình ảnh hiện trường tôi vừa gửi giúp tôi',
        photo_ready_hint: 'Sẵn sàng gửi kèm ảnh cho AI Vision / Kỹ thuật',
        matchmaker_cta_label: 'Tư vấn chọn & so sánh phòng theo ngân sách',
        matchmaker_cta_query: 'Tư vấn & so sánh phòng view biển dưới 2 triệu cho 2 người',
        matchmaker_card_title: 'AI Matchmaker & So Sánh Nhanh',
        matchmaker_best_badge: (score) => `Phù hợp nhất • ${score}%`,
        matchmaker_score_badge: (score) => `Khớp ${score}%`,
        matchmaker_guests_unit: (c) => `${c} khách`,
        itin_booking_badge: 'Theo lịch đặt phòng',
        itin_day_label: (n, d) => `Ngày ${n} (${d})`,
        itin_book_svc_btn: 'Đặt dịch vụ →',
        itin_book_svc_query: (name) => `Đặt ${name} giúp tôi`,
        svc_confirm_title: (room) => (!room || /^(đơn|#)/i.test(String(room).trim())) ? `Xác nhận đặt dịch vụ • ${room || ''}`.trim() : `Xác nhận đặt dịch vụ • P.${room}`,
        svc_confirm_btn: 'Xác nhận đặt ngay',
        svc_confirm_loading: 'Đang gửi yêu cầu...',
        svc_confirm_done: '✓ Đã xác nhận đặt',
        handoff_title: 'Gửi yêu cầu trực tiếp tới Lễ tân & Quản lý',
        handoff_name_ph: 'Họ và tên của Quý khách',
        handoff_email_ph: 'Email liên hệ',
        handoff_msg_ph: 'Nội dung cần nhân viên hỗ trợ...',
        handoff_btn: 'Gửi yêu cầu tới Lễ tân',
        handoff_sending: 'Đang gửi...',
        handoff_done: '✓ Đã chuyển tới Lễ tân',
        confirm_success_fallback: 'Đã xác nhận yêu cầu thành công!',
        action_error_fallback: 'Không thể hoàn tất xác nhận. Vui lòng thử lại hoặc liên hệ Lễ tân.',
        generic_error: (hotline) => `Dạ em xin lỗi Quý khách! Kết nối của em đang gặp gián đoạn tạm thời. Quý khách vui lòng liên hệ trực tiếp Hotline lễ tân 24/7 **${hotline}** để được chuyên viên hỗ trợ ngay ạ!`,
        rate_limit_error: 'Dạ Quý khách gửi tin nhắn hơi nhanh ạ. Xin Quý khách vui lòng đợi vài giây rồi thử lại nhé ạ!',
        lf_found_title: (room) => `Kho Đồ Thất Lạc • P.${room}`,
        lf_search_title: (room) => `Đã báo tìm đồ thất lạc • P.${room}`,
        lf_search_desc: 'Đã gửi thông báo khẩn tới Buồng phòng & Lễ tân kiểm tra phòng ngay.',
        cancel_free_badge: (code) => `Đơn #${code} • Đủ điều kiện hủy miễn phí`,
        cancel_late_badge: (code) => `Đơn #${code} • Quá mốc hủy miễn phí`,
        cancel_blocked_badge: (code) => `Đơn #${code} • Cần hỗ trợ Lễ tân`,
        cancel_hours_left: (hrs, freeH) => `Còn ~${hrs} giờ tới nhận phòng (quy định ${freeH} giờ)`,
        cancel_go_btn: 'Mở Lịch sử đặt',
        est_title: (name, nights) => `Ước tính chi phí • ${name} (${nights} đêm)`,
        est_subtotal: 'Tạm tính phòng:',
        est_total: 'Tổng dự kiến:',
        est_book_btn: 'Đặt ngay với giá này'
    },
    en: {
        quick_title: 'Quick 1-Tap Suggestions:',
        rooms_title: 'Recommended Rooms & Rates:',
        swipe_hint: 'Swipe to view more →',
        avail_rooms: (n) => `${n} rooms left`,
        sold_out: 'Fully booked',
        luxury_tag: 'VIP Luxury',
        max_guests: (b, c) => `${b} • Up to ${c} guests`,
        price_from: 'From:',
        per_night: ' /night',
        view_details: 'Details',
        book_now: 'Book Now',
        services_title: 'Featured Dining, Spa & Transfers:',
        service_price: 'Price:',
        view_menu_order: 'Order This Service',
        booking_title: 'Real-Time Booking Progress Tracker:',
        found_count: (n) => `${n} bookings found`,
        room_category: 'Room:',
        guest_name: 'Guest:',
        stay_dates: 'Stay:',
        total_payment: 'Total Amount:',
        step_reserved: 'Reserved',
        step_confirmed: 'Confirmed',
        step_stay: 'In-House',
        step_done: 'Completed',
        cancelled_warning: 'This reservation has been cancelled. Please contact concierge for assistance.',
        booking_history: 'My Bookings',
        hotline_call: 'Concierge +84 1900 8899',
        input_placeholder: 'Ask about rooms, services, live bill...',
        enter_to_send: 'Press Enter to send',
        typing_indicator: 'AI Concierge is fetching real-time data...',
        instant_response: 'Instant 24/7 Response',
        speak_btn: 'Listen',
        stop_speak: 'Stop',
        voice_listening: 'Listening... Speak your question now',
        voice_stop: 'Stop',
        voice_not_supported: 'Speech recognition is not supported in this browser.',
        voice_denied: 'Microphone access was denied.',
        inhouse_badge: (room) => `In-House: Room P.${room}`,
        btn_folio: 'Live Bill',
        btn_clean: 'Make Up Room',
        btn_issue: 'Report Issue',
        btn_lost_found: 'Lost & Found',
        folio_query: 'What is my current provisional folio bill?',
        clean_query: 'Please clean my room',
        issue_query: 'An appliance in my room is not working, please send a technician to repair it',
        lost_found_query: 'Please check lost and found for items left behind in my room',
        svc_qty_label: 'Quantity:',
        svc_note_ph: 'Special note (e.g. less ice, deliver at 19:00)...',
        feedback_helpful: 'Helpful',
        feedback_unhelpful: 'Not helpful',
        copy_btn: 'Copy',
        copied_btn: 'Copied',
        bubble_title: (s) => `AI Concierge ${s}★`,
        bubble_greeting: (name) => (name ? `Welcome, ${name}!` : 'Dear Valued Guest!'),
        bubble_prompt: 'May I help you check room availability for tomorrow or explore our services?',
        bubble_chip_rooms: 'Rooms Tomorrow',
        bubble_chip_rooms_query: 'What rooms are available tomorrow and what are the rates in USD?',
        bubble_chip_tour: 'Da Nang Guide',
        bubble_chip_tour_query: 'Recommend Da Nang sightseeing itinerary (Dragon Bridge, Ba Na Hills, Hoi An) and VIP car service.',
        reset_confirm_title: 'Reset the entire conversation?',
        reset_confirm_ok: 'Confirm',
        reset_confirm_cancel: 'Cancel',
        group_mice_btn: 'Group M.I.C.E',
        maint_ticket_title: (code, room) => `Maintenance Ticket ${code} • Room P.${room}`,
        maint_priority_label: 'Priority',
        maint_priority_map: { urgent: 'Urgent', high: 'High', normal: 'Normal' },
        maint_photo_added: 'Photo attached to this existing ticket',
        maint_photo_attached: 'Photo evidence attached for our Technician',
        photo_default_query: 'Please check the photo I just attached',
        photo_ready_hint: 'Ready to send photo for AI Vision / Engineering',
        matchmaker_cta_label: 'AI Room Matchmaker & Side-by-Side Comparison',
        matchmaker_cta_query: 'Compare rooms under $100/night for a couple with ocean view',
        matchmaker_card_title: 'AI Matchmaker & Comparison',
        matchmaker_best_badge: (score) => `Best Match • ${score}%`,
        matchmaker_score_badge: (score) => `${score}% Match`,
        matchmaker_guests_unit: (c) => `${c} guests`,
        itin_booking_badge: 'Synced with Booking',
        itin_day_label: (n, d) => `Day ${n} (${d})`,
        itin_book_svc_btn: 'Book Service →',
        itin_book_svc_query: (name) => `Please order ${name} for me`,
        svc_confirm_title: (room) => (!room || /^(đơn|#)/i.test(String(room).trim())) ? `Confirm Service Order • ${room || ''}`.trim() : `Confirm Room Service • P.${room}`,
        svc_confirm_btn: 'Confirm Order Now',
        svc_confirm_loading: 'Submitting order...',
        svc_confirm_done: '✓ Order Confirmed',
        handoff_title: 'Send Request to Front Desk & Duty Manager',
        handoff_name_ph: 'Your full name',
        handoff_email_ph: 'Contact email',
        handoff_msg_ph: 'How can our staff assist you...',
        handoff_btn: 'Send to Front Desk',
        handoff_sending: 'Sending...',
        handoff_done: '✓ Sent to Front Desk',
        confirm_success_fallback: 'Your request has been confirmed!',
        action_error_fallback: 'Unable to complete confirmation. Please try again or contact Front Desk.',
        generic_error: (hotline) => `I apologize for the temporary interruption. Please contact our 24/7 Concierge Hotline at **${hotline}** for immediate assistance!`,
        rate_limit_error: 'You are sending messages too quickly. Please wait a moment and try again!',
        lf_found_title: (room) => `Lost & Found Vault • P.${room}`,
        lf_search_title: (room) => `Lost Item Alert Sent • P.${room}`,
        lf_search_desc: 'Urgent alert sent to Housekeeping & Front Desk to inspect the room.',
        cancel_free_badge: (code) => `#${code} • Eligible for Free Cancellation`,
        cancel_late_badge: (code) => `#${code} • Past Free Cancellation Window`,
        cancel_blocked_badge: (code) => `#${code} • Front Desk Assistance Needed`,
        cancel_hours_left: (hrs, freeH) => `~${hrs} hrs until check-in (policy: ${freeH} hrs)`,
        cancel_go_btn: 'Open My Bookings',
        est_title: (name, nights) => `Price Estimate • ${name} (${nights} night(s))`,
        est_subtotal: 'Room Subtotal:',
        est_total: 'Estimated Total:',
        est_book_btn: 'Book at This Rate'
    },
    ko: {
        quick_title: '빠른 1-터치 추천 질문:',
        rooms_title: '추천 맞춤 객실 및 요금:',
        swipe_hint: '옆으로 스크롤하여 더보기 →',
        avail_rooms: (n) => `${n}개 객실 남음`,
        sold_out: '예약 마감',
        luxury_tag: 'VIP 럭셔리',
        max_guests: (b, c) => `${b} • 최대 ${c}인`,
        price_from: '최저 요금:',
        per_night: ' /1박',
        view_details: '상세보기',
        book_now: '지금 예약',
        services_title: '주요 다이닝 & 편의 서비스:',
        service_price: '이용 요금:',
        view_menu_order: '메뉴 보기 & 주문',
        booking_title: '실시간 예약 진행 현황:',
        found_count: (n) => `${n}건의 예약 발견`,
        room_category: '배정 객실:',
        guest_name: '투숙객:',
        stay_dates: '투숙 기간:',
        total_payment: '총 결제금액:',
        step_reserved: '예약접수',
        step_confirmed: '확정완료',
        step_stay: '투숙중',
        step_done: '이용완료',
        cancelled_warning: '취소된 예약 내역입니다.',
        booking_history: '예약 내역',
        hotline_call: '핫라인 +84 1900 8899',
        input_placeholder: '객실, 서비스, 실시간 요금 문의...',
        enter_to_send: 'Enter로 전송',
        typing_indicator: 'AI 컨시어지가 데이터를 조회 중입니다...',
        instant_response: '24시간 연중무휴 즉시 응답',
        speak_btn: '음성 듣기',
        stop_speak: '듣기 중지',
        voice_listening: '음성을 듣고 있습니다...',
        voice_stop: '중지',
        voice_not_supported: '현재 브라우저는 음성 인식을 지원하지 않습니다.',
        voice_denied: '마이크 사용 권한이 거부되었습니다.',
        inhouse_badge: (room) => `투숙 중: ${room}호`,
        btn_folio: '실시간 정산서',
        btn_clean: '객실 청소',
        btn_issue: '시설 수리',
        btn_lost_found: '분실물',
        folio_query: '현재 제 객실 실시간 정산서(요금 내역)를 확인해 주세요',
        clean_query: '객실 청소 요청합니다',
        issue_query: '객실 시설이 고장났어요, 수리 요청합니다',
        lost_found_query: '객실 분실물 보관 내역 확인해 주세요',
        svc_qty_label: '수량:',
        svc_note_ph: '요청 사항 (예: 얼음 적게, 19시 배달)...',
        feedback_helpful: '도움이 됨',
        feedback_unhelpful: '개선 필요',
        copy_btn: '복사',
        copied_btn: '복사완료',
        bubble_title: (s) => `AI 컨시어지 ${s}★`,
        bubble_greeting: (name) => (name ? `${name} 고객님, 안녕하세요!` : '고객님, 안녕하십니까!'),
        bubble_prompt: '내일 예약 가능한 객실이나 호텔 서비스 안내를 도와드릴까요?',
        bubble_chip_rooms: '내일 잔여 객실',
        bubble_chip_rooms_query: '내일 이용 가능한 객실과 1박 요금(KRW 원화)을 알려주세요.',
        bubble_chip_tour: '다낭 여행 코스',
        bubble_chip_tour_query: '다낭 주요 관광지(용다리 불쇼, 바나힐, 호이안) 코스와 호텔 VIP 차량 서비스 알려주세요.',
        reset_confirm_title: '대화 내용을 초기화하시겠습니까?',
        reset_confirm_ok: '확인',
        reset_confirm_cancel: '취소',
        group_mice_btn: '단체 M.I.C.E',
        maint_ticket_title: (code, room) => `시설 점검 접수 ${code} • ${room}호`,
        maint_priority_label: '우선순위',
        maint_priority_map: { urgent: '긴급', high: '높음', normal: '보통' },
        maint_photo_added: '기존 접수서에 현장 사진을 추가했습니다',
        maint_photo_attached: '기술 담당자용 현장 사진이 첨부되었습니다',
        photo_default_query: '방금 첨부한 현장 사진을 확인해 주세요',
        photo_ready_hint: 'AI 비전 / 기술팀 전송 준비 완료',
        matchmaker_cta_label: '예산·조건별 AI 객실 추천 & 비교',
        matchmaker_cta_query: '커플 오션뷰 객실 추천 및 비교해 주세요',
        matchmaker_card_title: 'AI 객실 추천 & 비교',
        matchmaker_best_badge: (score) => `최적 추천 • ${score}%`,
        matchmaker_score_badge: (score) => `적합도 ${score}%`,
        matchmaker_guests_unit: (c) => `최대 ${c}인`,
        itin_booking_badge: '예약 일정 연동',
        itin_day_label: (n, d) => `${n}일차 (${d})`,
        itin_book_svc_btn: '서비스 예약 →',
        itin_book_svc_query: (name) => `${name} 예약해 주세요`,
        svc_confirm_title: (room) => (!room || /^(đơn|#)/i.test(String(room).trim())) ? `서비스 주문 확인 • ${room || ''}`.trim() : `객실 서비스 주문 확인 • ${room}호`,
        svc_confirm_btn: '지금 주문 확정',
        svc_confirm_loading: '요청 전송 중...',
        svc_confirm_done: '✓ 주문 확정 완료',
        handoff_title: '프런트 데스크 및 매니저에게 직접 연결',
        handoff_name_ph: '성함',
        handoff_email_ph: '이메일 주소',
        handoff_msg_ph: '도움이 필요한 내용을 입력해 주세요...',
        handoff_btn: '직원에게 요청 보내기',
        handoff_sending: '전송 중...',
        handoff_done: '✓ 직원에게 전달됨',
        confirm_success_fallback: '요청이 성공적으로 확정되었습니다!',
        action_error_fallback: '요청을 완료하지 못했습니다. 다시 시도하거나 프런트에 문의해 주세요.',
        generic_error: (hotline) => `일시적인 연결 오류가 발생했습니다. 24시간 컨시어지 핫라인 **${hotline}**으로 연락해 주세요!`,
        rate_limit_error: '요청이 너무 빠릅니다. 잠시 후 다시 시도해 주세요!',
        lf_found_title: (room) => `분실물 보관함 • ${room}호`,
        lf_search_title: (room) => `분실물 확인 요청 전송 • ${room}호`,
        lf_search_desc: '하우스키핑 및 프런트에 객실 확인 요청을 보냈습니다.',
        cancel_free_badge: (code) => `#${code} • 무료 취소 가능`,
        cancel_late_badge: (code) => `#${code} • 무료 취소 기간 경과`,
        cancel_blocked_badge: (code) => `#${code} • 프런트 문의 필요`,
        cancel_hours_left: (hrs, freeH) => `체크인까지 약 ${hrs}시간 (기준: ${freeH}시간)`,
        cancel_go_btn: '예약 내역 보기',
        est_title: (name, nights) => `예상 요금 • ${name} (${nights}박)`,
        est_subtotal: '객실 소계:',
        est_total: '예상 총액:',
        est_book_btn: '이 요금으로 예약'
    },
    zh: {
        quick_title: '快捷一键提问推荐:',
        rooms_title: '精选推荐客房与参考房价:',
        swipe_hint: '向右滑动查看更多 →',
        avail_rooms: (n) => `剩余 ${n} 间空房`,
        sold_out: '线上已售罄',
        luxury_tag: 'VIP奢华',
        max_guests: (b, c) => `${b} • 最多容纳 ${c} 人`,
        price_from: '起拍价:',
        per_night: ' /晚',
        view_details: '查看详情',
        book_now: '立即预订',
        services_title: '精选餐饮美食与高端礼宾:',
        service_price: '服务费用:',
        view_menu_order: '查看菜单与点餐',
        booking_title: '实时预订进度追踪:',
        found_count: (n) => `查到 ${n} 笔预订`,
        room_category: '客房房型:',
        guest_name: '入住贵宾:',
        stay_dates: '入住日期:',
        total_payment: '订单总额:',
        step_reserved: '已占房',
        step_confirmed: '已确认',
        step_stay: '在住中',
        step_done: '已完成',
        cancelled_warning: '该订单已取消。如需咨询请联系前台礼宾部。',
        booking_history: '预订记录',
        hotline_call: '礼宾热线 +84 1900 8899',
        input_placeholder: '咨询空房、服务价格、实时账单...',
        enter_to_send: '按 Enter 发送',
        typing_indicator: 'AI礼宾专员正在查询最新系统数据...',
        instant_response: '24小时极速即时回复',
        speak_btn: '语音朗读',
        stop_speak: '停止朗读',
        voice_listening: '正在聆听... 请说出您的问题',
        voice_stop: '停止',
        voice_not_supported: '当前浏览器不支持语音识别。',
        voice_denied: '麦克风权限已被拒绝。',
        inhouse_badge: (room) => `在住贵宾: ${room}号房`,
        btn_folio: '实时账单',
        btn_clean: '打扫房间',
        btn_issue: '设施报修',
        btn_lost_found: '失物查询',
        folio_query: '请帮我查询目前房间的实时账单明细',
        clean_query: '请安排打扫房间',
        issue_query: '房间设备坏了，请安排工程维修人员检查',
        lost_found_query: '请帮我查询房间是否有遗落失物',
        svc_qty_label: '数量:',
        svc_note_ph: '备注要求（如：少冰、19点送达）...',
        feedback_helpful: '有帮助',
        feedback_unhelpful: '不满意',
        copy_btn: '复制',
        copied_btn: '已复制',
        bubble_title: (s) => `AI 礼宾顾问 ${s}★`,
        bubble_greeting: (name) => (name ? `尊敬的 ${name}，您好！` : '尊敬的贵宾，您好！'),
        bubble_prompt: '需要我为您查询明日空房或介绍酒店专属服务吗？',
        bubble_chip_rooms: '明日空房查询',
        bubble_chip_rooms_query: '请问明天有哪些空房和房价（人民币换算）？',
        bubble_chip_tour: '岘港旅游攻略',
        bubble_chip_tour_query: '推荐岘港必去景点（龙桥喷火、巴拿山、会安古镇）及酒店豪华专车服务。',
        reset_confirm_title: '确定要清空并重新开始对话吗？',
        reset_confirm_ok: '确定',
        reset_confirm_cancel: '取消',
        group_mice_btn: '团队 M.I.C.E',
        maint_ticket_title: (code, room) => `工程报修单 ${code} • ${room}号房`,
        maint_priority_label: '优先级',
        maint_priority_map: { urgent: '紧急', high: '高', normal: '普通' },
        maint_photo_added: '已将现场照片补充至该报修单',
        maint_photo_attached: '已附上现场照片供工程人员查看',
        photo_default_query: '请帮我查看刚刚上传的现场照片',
        photo_ready_hint: '照片已就绪，将发送给 AI 视觉 / 工程部',
        matchmaker_cta_label: 'AI 按预算智能选房与对比',
        matchmaker_cta_query: '推荐并对比适合双人的海景房型',
        matchmaker_card_title: 'AI 智能选房与对比',
        matchmaker_best_badge: (score) => `最佳匹配 • ${score}%`,
        matchmaker_score_badge: (score) => `匹配度 ${score}%`,
        matchmaker_guests_unit: (c) => `可住 ${c} 人`,
        itin_booking_badge: '已同步订单日期',
        itin_day_label: (n, d) => `第 ${n} 天 (${d})`,
        itin_book_svc_btn: '立即预订 →',
        itin_book_svc_query: (name) => `请帮我预订 ${name}`,
        svc_confirm_title: (room) => (!room || /^(đơn|#)/i.test(String(room).trim())) ? `确认服务订单 • ${room || ''}`.trim() : `确认客房服务订单 • ${room}号房`,
        svc_confirm_btn: '立即确认下单',
        svc_confirm_loading: '正在提交请求...',
        svc_confirm_done: '✓ 已确认下单',
        handoff_title: '直接联系酒店前台与值班经理',
        handoff_name_ph: '您的姓名',
        handoff_email_ph: '联系邮箱',
        handoff_msg_ph: '请填写需要工作人员协助的内容...',
        handoff_btn: '发送给前台礼宾',
        handoff_sending: '正在发送...',
        handoff_done: '✓ 已转交酒店前台',
        confirm_success_fallback: '您的请求已成功确认！',
        action_error_fallback: '无法完成确认，请重试或直接联系酒店前台。',
        generic_error: (hotline) => `非常抱歉，连接暂时中断。请致电24小时礼宾热线 **${hotline}** 获取即时协助！`,
        rate_limit_error: '您的发送频率过快，请稍候片刻后再试！',
        lf_found_title: (room) => `失物招领记录 • ${room}号房`,
        lf_search_title: (room) => `已发送寻物通知 • ${room}号房`,
        lf_search_desc: '已加急通知客房部与前台协助排查房间。',
        cancel_free_badge: (code) => `#${code} • 符合免费取消条件`,
        cancel_late_badge: (code) => `#${code} • 已过免费取消时限`,
        cancel_blocked_badge: (code) => `#${code} • 请联系前台协助`,
        cancel_hours_left: (hrs, freeH) => `距入住约 ${hrs} 小时（政策：${freeH} 小时）`,
        cancel_go_btn: '查看预订记录',
        est_title: (name, nights) => `费用预算 • ${name} (${nights}晚)`,
        est_subtotal: '房费小计:',
        est_total: '预计总额:',
        est_book_btn: '按此价格预订'
    }
};

/**
 * Hàm phân giải Inline Markdown (xuống dòng <br>, gạch ngang ~~text~~, in đậm **text**, mã code `code`, in nghiêng *text*)
 */
function renderInlineMarkdown(text) {
    if (!text) return null;
    const tokens = String(text).split(/(<br\s*\/?>|~~.*?~~|\*\*.*?\*\*|`[^`]+`|\*[^*\s][^*]*?\*)/gi);
    return tokens.map((tok, idx) => {
        if (!tok) return null;
        if (/^<br\s*\/?>$/i.test(tok)) {
            return <br key={idx} />;
        }
        if (tok.startsWith('~~') && tok.endsWith('~~') && tok.length > 4) {
            return (
                <del key={idx} className="line-through text-slate-400 font-normal">
                    {tok.slice(2, -2)}
                </del>
            );
        }
        if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
            return (
                <strong key={idx} className="font-semibold text-slate-900">
                    {tok.slice(2, -2)}
                </strong>
            );
        }
        if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
            return (
                <code
                    key={idx}
                    className="px-1.5 py-0.5 mx-0.5 rounded bg-amber-50 text-amber-800 font-mono text-[11px] font-bold border border-amber-200"
                >
                    {tok.slice(1, -1)}
                </code>
            );
        }
        if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
            return (
                <em key={idx} className="italic text-slate-600">
                    {tok.slice(1, -1)}
                </em>
            );
        }
        return <React.Fragment key={idx}>{tok}</React.Fragment>;
    });
}

/**
 * Bộ phân giải Rich Markdown tông sáng dịu mắt:
 * - Hỗ trợ Bảng so sánh phòng/dịch vụ (Markdown Table | ... |)
 * - Hỗ trợ Tiêu đề (###, ##, #) không còn hiện ký tự thô
 * - Hỗ trợ Danh sách chấm tròn (•, -, +) và Danh sách đánh số (1., 2.)
 */
function renderFormattedContent(text) {
    if (!text) return null;

    const lines = text.split('\n');
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];
        const trimmed = line.trim();

        // 1. Kiểm tra nếu là Bảng Markdown (bắt đầu và kết thúc bằng dấu |)
        if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
            const tableLines = [];
            while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
                tableLines.push(lines[i].trim());
                i++;
            }

            if (tableLines.length >= 2) {
                const parseRow = (rStr) =>
                    rStr
                        .slice(1, -1)
                        .split('|')
                        .map((c) => c.trim());

                const headerCells = parseRow(tableLines[0]);
                const isSeparator = (rStr) => /^[\s|:-]+$/.test(rStr);
                const bodyStartIdx = isSeparator(tableLines[1]) ? 2 : 1;
                const bodyRows = tableLines.slice(bodyStartIdx).filter((r) => !isSeparator(r)).map(parseRow);

                blocks.push(
                    <div
                        key={`tbl-${i}`}
                        className="my-2.5 overflow-x-auto rounded-xl border border-sky-200/90 shadow-2xs bg-white"
                    >
                        <table className="w-full text-left border-collapse text-[11px]">
                            <thead>
                                <tr className="bg-sky-50/95 text-sky-900 border-b border-sky-200/80">
                                    {headerCells.map((hCell, hIdx) => (
                                        <th key={hIdx} className="py-2 px-2.5 font-bold whitespace-nowrap">
                                            {hCell.replace(/\*\*/g, '').replace(/<br\s*\/?>/gi, ' ')}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {bodyRows.map((row, rIdx) => (
                                    <tr
                                        key={rIdx}
                                        className={rIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}
                                    >
                                        {row.map((cell, cIdx) => (
                                            <td key={cIdx} className="py-2 px-2.5 text-slate-700 align-top">
                                                {renderInlineMarkdown(cell)}
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                );
                continue;
            }
        }

        // 2. Dòng trống
        if (!trimmed) {
            blocks.push(<div key={`sp-${i}`} className="h-1.5" />);
            i++;
            continue;
        }

        // 3. Tiêu đề Markdown (###, ##, #)
        const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
        if (headingMatch) {
            const titleContent = headingMatch[2];
            blocks.push(
                <div
                    key={`hd-${i}`}
                    className="mt-2.5 mb-1.5 pb-1 border-b border-sky-100 font-bold text-slate-800 text-xs sm:text-[13px] flex items-center gap-1.5"
                >
                    <span className="w-1 h-3.5 rounded-full bg-sky-500 inline-block flex-shrink-0" />
                    <span>{renderInlineMarkdown(titleContent)}</span>
                </div>
            );
            i++;
            continue;
        }

        // 4. Danh sách thụt lề cấp 2 (  + hoặc   *)
        if (/^\s{2,}[+*•-]\s+/.test(line)) {
            const subContent = trimmed.replace(/^[+*•-]\s+/, '');
            blocks.push(
                <div key={`sub-${i}`} className="pl-4 my-0.5 text-slate-600 text-[11.5px] leading-relaxed flex items-start gap-1.5">
                    <span className="text-sky-600 font-bold mt-0.5">◦</span>
                    <div className="flex-1">{renderInlineMarkdown(subContent)}</div>
                </div>
            );
            i++;
            continue;
        }

        // 5. Danh sách Bullet chính (•, -, *, +)
        if (/^[•\-+*]\s+/.test(trimmed)) {
            const bulletContent = trimmed.replace(/^[•\-+*]\s+/, '');
            blocks.push(
                <div key={`bl-${i}`} className="pl-1 my-0.5 text-slate-700 leading-relaxed flex items-start gap-1.5">
                    <span className="text-sky-600 font-bold mt-0.5">•</span>
                    <div className="flex-1">{renderInlineMarkdown(bulletContent)}</div>
                </div>
            );
            i++;
            continue;
        }

        // 6. Danh sách đánh số (1. , 2. )
        const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch) {
            blocks.push(
                <div key={`nm-${i}`} className="pl-1 my-1 text-slate-700 leading-relaxed flex items-start gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-sky-100 text-sky-700 border border-sky-200 text-[10px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                        {numMatch[1]}
                    </span>
                    <div className="flex-1">{renderInlineMarkdown(numMatch[2])}</div>
                </div>
            );
            i++;
            continue;
        }

        // 7. Đoạn văn thông thường
        blocks.push(
            <div key={`p-${i}`} className="my-1 text-slate-700 leading-relaxed">
                {renderInlineMarkdown(line)}
            </div>
        );
        i++;
    }

    return blocks;
}

export default function AIChatbotWidget() {
    const navigate = useNavigate();
    const location = useLocation();
    const isCorporatePage =
        location.pathname.startsWith('/corporate-booking') ||
        location.pathname.startsWith('/group-booking');
    const hasMobileStickyBar =
        location.pathname.startsWith('/rooms/') ||
        location.pathname.startsWith('/room/') ||
        location.pathname.startsWith('/checkout') ||
        isCorporatePage;

    const { settings } = useHotelSettings();
    const starCount = settings?.stars || 3;
    const hotelName = settings?.hotel_name || 'Khách Sạn TA Đà Nẵng';
    const welcomeMessages = getWelcomeMessages(starCount, hotelName);

    const { user } = useAuth();
    const userId = user?.id || null;
    const storageKey = getStorageKey(userId);
    const prevUserIdRef = useRef(userId);
    const [isOpen, setIsOpen] = useState(false);
    const [shouldRenderChat, setShouldRenderChat] = useState(false);
    const [isChatVisible, setIsChatVisible] = useState(false);
    const [showCalloutBubble, setShowCalloutBubble] = useState(false);

    // Chuyển cảnh mở/thu gọn cửa sổ chat mượt mà từ góc dưới phải (scale + opacity)
    useEffect(() => {
        let raf1 = null;
        let raf2 = null;
        let closeTimer = null;

        if (isOpen) {
            raf1 = requestAnimationFrame(() => {
                setShouldRenderChat(true);
                raf2 = requestAnimationFrame(() => setIsChatVisible(true));
            });
        } else {
            raf1 = requestAnimationFrame(() => setIsChatVisible(false));
            closeTimer = setTimeout(() => setShouldRenderChat(false), 280);
        }

        return () => {
            if (raf1) cancelAnimationFrame(raf1);
            if (raf2) cancelAnimationFrame(raf2);
            if (closeTimer) clearTimeout(closeTimer);
        };
    }, [isOpen]);
    const [selectedLang, setSelectedLang] = useState('vi');
    const [activeStayInfo, setActiveStayInfo] = useState(null);
    const [activeStaysList, setActiveStaysList] = useState([]);
    const [actionStates, setActionStates] = useState({});
    const [handoffForms, setHandoffForms] = useState({});
    const [serviceOrderDrafts, setServiceOrderDrafts] = useState({});
    const [itineraryDayTabs, setItineraryDayTabs] = useState({});
    const [pendingImage, setPendingImage] = useState(null);
    const [imageError, setImageError] = useState('');
    const fileInputRef = useRef(null);

    // Khởi tạo lịch sử chat tách riêng theo user.id hoặc guest
    const loadMessagesForKey = (key, langCode = 'vi') => {
        try {
            const saved = sessionStorage.getItem(key) || localStorage.getItem(key);
            if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    if (parsed.length === 1 && String(parsed[0]?.id || '').startsWith('welcome')) {
                        const savedLang = parsed[0]?.detected_lang || langCode;
                        return [
                            {
                                ...parsed[0],
                                text: welcomeMessages[savedLang] || welcomeMessages.vi
                            }
                        ];
                    }
                    return parsed;
                }
            }
        } catch (e) {
            console.error('Lỗi đọc chat history:', e);
        }
        return [
            {
                id: `welcome-${Date.now()}`,
                role: 'model',
                detected_lang: langCode,
                text: welcomeMessages[langCode] || welcomeMessages.vi,
                time: 'Bây giờ'
            }
        ];
    };

    const [messages, setMessages] = useState(() => loadMessagesForKey(storageKey, 'vi'));

    useEffect(() => {
        if (prevUserIdRef.current !== userId) {
            const wasLoggedIn = Boolean(prevUserIdRef.current);
            prevUserIdRef.current = userId;
            setActionStates({});
            setHandoffForms({});
            setServiceOrderDrafts({});

            if (!userId && wasLoggedIn) {
                setActiveStayInfo(null);
                setActiveStaysList([]);
                const guestKey = getStorageKey(null);
                try {
                    sessionStorage.removeItem(guestKey);
                    localStorage.removeItem(guestKey);
                } catch {
                    // ignore
                }
                setMessages([
                    {
                        id: `welcome-${Date.now()}`,
                        role: 'model',
                        detected_lang: selectedLang,
                        text: welcomeMessages[selectedLang] || welcomeMessages.vi,
                        time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
                    }
                ]);
            } else {
                setActiveStayInfo(null);
                setActiveStaysList([]);
                setMessages(loadMessagesForKey(getStorageKey(userId), selectedLang));
            }
        }
    }, [userId]);

    const [inputValue, setInputValue] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [hasUnread, setHasUnread] = useState(false);
    const [showResetConfirm, setShowResetConfirm] = useState(false);
    const [showLangDropdown, setShowLangDropdown] = useState(false);
    const [mobileViewportHeight, setMobileViewportHeight] = useState(null);

    // Đồng bộ chiều cao thực tế khi bàn phím ảo iOS/Android mở (visualViewport)
    useEffect(() => {
        if (!isOpen || typeof window === 'undefined' || !window.visualViewport) {
            setMobileViewportHeight(null);
            return undefined;
        }
        const updateHeight = () => {
            if (window.innerWidth < 640 && window.visualViewport) {
                setMobileViewportHeight(Math.round(window.visualViewport.height));
            } else {
                setMobileViewportHeight(null);
            }
        };
        updateHeight();
        window.visualViewport.addEventListener('resize', updateHeight);
        window.visualViewport.addEventListener('scroll', updateHeight);
        return () => {
            window.visualViewport?.removeEventListener('resize', updateHeight);
            window.visualViewport?.removeEventListener('scroll', updateHeight);
        };
    }, [isOpen]);

    // Tự động hiển thị Bong bóng chào đón thông minh (chỉ tự hiện trên màn hình >= sm để tránh che nội dung mobile)
    useEffect(() => {
        if (typeof window !== 'undefined' && window.innerWidth < 640) return undefined;
        let hasDismissed = false;
        try {
            hasDismissed = sessionStorage.getItem('ta_chatbot_bubble_dismissed') === 'true';
        } catch {
            // ignore
        }
        if (hasDismissed) return undefined;

        const timer = setTimeout(() => {
            if (!isOpen && (typeof window === 'undefined' || window.innerWidth >= 640)) {
                setShowCalloutBubble(true);
            }
        }, 3500);

        return () => clearTimeout(timer);
    }, [isOpen]);

    useEffect(() => {
        if (isOpen) {
            setShowCalloutBubble(false);
        }
    }, [isOpen]);

    // Tự động đồng bộ trạng thái lưu trú CHECKED_IN mỗi khi mở khung chat (tránh hiện phòng cũ sau khi check-out)
    useEffect(() => {
        if (!isOpen || !userId) return;
        let cancelled = false;
        getChatbotStatus(selectedLang, activeStayInfo?.booking_id || null)
            .then((res) => {
                if (!cancelled) {
                    const list = Array.isArray(res?.active_stays) ? res.active_stays : [];
                    setActiveStaysList(list);
                    setActiveStayInfo(res?.active_stay || null);
                }
            })
            .catch(() => {
                // ignore silent status check errors
            });
        return () => {
            cancelled = true;
        };
    }, [isOpen, userId, selectedLang]);

    const handleDismissBubble = (e) => {
        e.stopPropagation();
        setShowCalloutBubble(false);
        try {
            sessionStorage.setItem('ta_chatbot_bubble_dismissed', 'true');
        } catch {
            // ignore
        }
    };

    // Voice AI States (Web Speech API: STT & TTS)
    const [speakingMsgId, setSpeakingMsgId] = useState(null);
    const [copiedMsgId, setCopiedMsgId] = useState(null);
    const [isListening, setIsListening] = useState(false);
    const [voiceError, setVoiceError] = useState(null);
    const [availableVoices, setAvailableVoices] = useState([]);

    const chatContainerRef = useRef(null);
    const messagesEndRef = useRef(null);
    const inputRef = useRef(null);
    const langDropdownRef = useRef(null);
    const recognitionRef = useRef(null);
    const lastScrolledMsgIdRef = useRef(null);

    // Lắng nghe phím Escape để đóng nhanh khung chat
    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e) => {
            if (e.key === 'Escape' || e.key === 'Esc') {
                setIsOpen(false);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen]);

    // Khóa cuộn trang nền khi mở chatbot toàn màn hình trên điện thoại
    useEffect(() => {
        if (!isOpen) return;
        const originalOverflow = document.body.style.overflow;
        if (typeof window !== 'undefined' && window.innerWidth < 640) {
            document.body.style.overflow = 'hidden';
        }
        return () => {
            document.body.style.overflow = originalOverflow;
        };
    }, [isOpen]);

    // Sao chép nội dung tin nhắn 1 chạm
    const handleCopyMessage = async (msg) => {
        if (!msg || !msg.text) return;
        try {
            if (navigator?.clipboard?.writeText) {
                await navigator.clipboard.writeText(msg.text);
            } else {
                const textarea = document.createElement('textarea');
                textarea.value = msg.text;
                textarea.style.position = 'fixed';
                textarea.style.opacity = '0';
                document.body.appendChild(textarea);
                textarea.select();
                document.execCommand('copy');
                document.body.removeChild(textarea);
            }
            setCopiedMsgId(msg.id);
            setTimeout(() => setCopiedMsgId((curr) => (curr === msg.id ? null : curr)), 2000);
        } catch (err) {
            console.warn('Lỗi sao chép tin nhắn:', err);
        }
    };

    useEffect(() => {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            const updateVoices = () => {
                const voices = window.speechSynthesis.getVoices();
                if (voices && voices.length > 0) {
                    setAvailableVoices(voices);
                }
            };
            updateVoices();
            window.speechSynthesis.onvoiceschanged = updateVoices;
            return () => {
                window.speechSynthesis.onvoiceschanged = null;
            };
        }
    }, []);

    useEffect(() => {
        return () => {
            if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
            }
            if (recognitionRef.current) {
                try {
                    recognitionRef.current.abort();
                } catch {
                    // ignore
                }
            }
        };
    }, []);

    useEffect(() => {
        if (!isOpen) {
            if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
                setSpeakingMsgId(null);
            }
            if (recognitionRef.current && isListening) {
                try {
                    recognitionRef.current.stop();
                } catch {
                    // ignore
                }
                setIsListening(false);
            }
        }
    }, [isOpen, isListening]);

    const toggleSpeakMessage = (msg) => {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
            const dict = I18N_DICT[selectedLang] || I18N_DICT.vi;
            setVoiceError(dict.voice_not_supported);
            setTimeout(() => setVoiceError(null), 4000);
            return;
        }

        if (speakingMsgId === msg.id) {
            window.speechSynthesis.cancel();
            setSpeakingMsgId(null);
            return;
        }

        window.speechSynthesis.cancel();
        const cleanedText = cleanTextForSpeech(msg.text);
        if (!cleanedText) return;

        const utterance = new SpeechSynthesisUtterance(cleanedText);
        const targetLang = msg.detected_lang || selectedLang || 'vi';
        const targetLangCode = SPEECH_LANG_MAP[targetLang] || 'vi-VN';
        utterance.lang = targetLangCode;
        utterance.rate = 1.0;
        utterance.pitch = 1.0;

        const voices = availableVoices.length > 0 ? availableVoices : window.speechSynthesis.getVoices();
        if (voices && voices.length > 0) {
            const matchedVoice =
                voices.find((v) => v.lang.toLowerCase().replace('_', '-') === targetLangCode.toLowerCase()) ||
                voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.toLowerCase())) ||
                voices.find((v) => v.lang.toLowerCase().startsWith(targetLangCode.slice(0, 2).toLowerCase()));
            if (matchedVoice) {
                utterance.voice = matchedVoice;
            }
        }

        utterance.onstart = () => setSpeakingMsgId(msg.id);
        utterance.onend = () => setSpeakingMsgId(null);
        utterance.onerror = () => setSpeakingMsgId(null);

        window.speechSynthesis.speak(utterance);
    };

    const toggleVoiceInput = () => {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            const dict = I18N_DICT[selectedLang] || I18N_DICT.vi;
            setVoiceError(dict.voice_not_supported);
            setTimeout(() => setVoiceError(null), 4000);
            return;
        }

        if (isListening && recognitionRef.current) {
            try {
                recognitionRef.current.stop();
            } catch {
                // ignore
            }
            setIsListening(false);
            return;
        }

        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            window.speechSynthesis.cancel();
            setSpeakingMsgId(null);
        }

        try {
            const recognition = new SpeechRecognition();
            recognitionRef.current = recognition;

            const targetLangCode = SPEECH_LANG_MAP[selectedLang] || 'vi-VN';
            recognition.lang = targetLangCode;
            recognition.continuous = false;
            recognition.interimResults = true;
            recognition.maxAlternatives = 1;

            recognition.onstart = () => {
                setIsListening(true);
                setVoiceError(null);
            };

            recognition.onresult = (event) => {
                let finalTranscript = '';
                let interimTranscript = '';

                for (let i = event.resultIndex; i < event.results.length; ++i) {
                    if (event.results[i].isFinal) {
                        finalTranscript += event.results[i][0].transcript;
                    } else {
                        interimTranscript += event.results[i][0].transcript;
                    }
                }

                const speechResult = finalTranscript || interimTranscript;
                if (speechResult) {
                    setInputValue(speechResult);
                }
            };

            recognition.onerror = (event) => {
                setIsListening(false);
                const dict = I18N_DICT[selectedLang] || I18N_DICT.vi;
                if (event.error === 'not-allowed') {
                    setVoiceError(dict.voice_denied);
                    setTimeout(() => setVoiceError(null), 4000);
                }
            };

            recognition.onend = () => {
                setIsListening(false);
            };

            recognition.start();
        } catch {
            setIsListening(false);
        }
    };

    useEffect(() => {
        function handleClickOutside(e) {
            if (langDropdownRef.current && !langDropdownRef.current.contains(e.target)) {
                setShowLangDropdown(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('touchstart', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('touchstart', handleClickOutside);
        };
    }, []);

    const scrollToBottom = (smooth = true) => {
        if (chatContainerRef.current) {
            chatContainerRef.current.scrollTo({
                top: chatContainerRef.current.scrollHeight,
                behavior: smooth ? 'smooth' : 'auto'
            });
        } else if (messagesEndRef.current) {
            messagesEndRef.current.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
        }
    };

    const scrollToTop = () => {
        if (chatContainerRef.current) {
            chatContainerRef.current.scrollTop = 0;
        }
    };

    /**
     * Cuộn thông minh đến đầu lượt tương tác gần nhất:
     * Thay vì tụt xuống đáy danh sách các thẻ cards, hàm này cuộn chuẩn xác
     * đến câu hỏi của khách hoặc đầu câu trả lời của AI để khách đọc giải thích ngay từ dòng đầu tiên!
     */
    const scrollToLastInteraction = (smooth = true) => {
        if (!chatContainerRef.current || messages.length <= 1) {
            scrollToTop();
            return;
        }
        const lastMsg = messages[messages.length - 1];
        const prevMsg = messages.length >= 2 ? messages[messages.length - 2] : null;

        const targetId = (lastMsg?.role === 'model' && prevMsg?.role === 'user')
            ? `chat-msg-${prevMsg.id}`
            : `chat-msg-${lastMsg?.id}`;

        const container = chatContainerRef.current;
        let targetEl = document.getElementById(targetId) || (lastMsg ? document.getElementById(`chat-msg-${lastMsg.id}`) : null);

        if (targetEl && container) {
            const containerRect = container.getBoundingClientRect();
            const elRect = targetEl.getBoundingClientRect();

            // Nếu câu hỏi của khách quá dài (> 120px), cuộn trực tiếp tới đầu câu trả lời của bot
            if (targetId.startsWith('chat-msg-user-') && elRect.height > 120) {
                const botEl = document.getElementById(`chat-msg-${lastMsg.id}`);
                if (botEl) {
                    targetEl = botEl;
                }
            }

            const updatedElRect = targetEl.getBoundingClientRect();
            const relativeTop = updatedElRect.top - containerRect.top + container.scrollTop;
            const targetTop = Math.max(0, relativeTop - 10);

            container.scrollTo({
                top: targetTop,
                behavior: smooth ? 'smooth' : 'auto'
            });
        } else {
            scrollToBottom(smooth);
        }
    };

    useEffect(() => {
        if (isOpen) {
            setHasUnread(false);
            lastScrolledMsgIdRef.current = messages[messages.length - 1]?.id || null;
            if (messages.length <= 1) {
                scrollToTop();
                requestAnimationFrame(() => scrollToTop());
                setTimeout(() => scrollToTop(), 50);
            } else {
                requestAnimationFrame(() => {
                    scrollToLastInteraction(false);
                    setTimeout(() => scrollToLastInteraction(false), 50);
                });
            }
            // Chỉ tự focus ô nhập trên màn hình >= sm để tránh bật bàn phím ảo iOS che lời chào trên mobile
            if (typeof window === 'undefined' || window.innerWidth >= 640) {
                setTimeout(() => {
                    inputRef.current?.focus({ preventScroll: true });
                }, 100);
            }
        }
    }, [isOpen]);

    useEffect(() => {
        try {
            // Bỏ chuỗi dataUrl ảnh base64 khi lưu xuống storage để không đầy bộ nhớ trình duyệt
            const compactMsgs = messages.slice(-30).map((m) =>
                m.attached_image_preview ? { ...m, attached_image_preview: null, had_image: true } : m
            );
            const serialized = JSON.stringify(compactMsgs);
            sessionStorage.setItem(storageKey, serialized);
            localStorage.setItem(storageKey, serialized);
        } catch (e) {
            console.error('Lỗi ghi chat history:', e);
        }

        const lastMsg = messages[messages.length - 1];
        const lastMsgId = lastMsg?.id || null;

        // Chỉ tự động cuộn khi có tin nhắn mới (hoặc vừa reset hội thoại),
        // tránh kéo trang lên trên khi người dùng bấm Like/Dislike cập nhật trạng thái tin nhắn hiện có.
        if (isOpen && lastMsgId !== lastScrolledMsgIdRef.current) {
            lastScrolledMsgIdRef.current = lastMsgId;
            if (messages.length <= 1) {
                scrollToTop();
                requestAnimationFrame(() => scrollToTop());
                setTimeout(() => scrollToTop(), 50);
            } else if (lastMsg && lastMsg.role === 'model') {
                // Bot vừa trả lời xong: Cuộn mượt đến đầu câu trả lời / câu hỏi
                // để người dùng đọc ngay phần giải thích từ dòng đầu tiên, KHÔNG bị tụt xuống đáy các thẻ cards!
                requestAnimationFrame(() => {
                    scrollToLastInteraction(true);
                    setTimeout(() => scrollToLastInteraction(true), 60);
                });
            } else {
                // Người dùng vừa gửi câu hỏi -> Cuộn xuống dưới để thấy câu hỏi và chấm typing
                scrollToBottom(true);
            }
        }
    }, [messages, isOpen]);

    useEffect(() => {
        if (isLoading && isOpen) {
            scrollToBottom(true);
        }
    }, [isLoading, isOpen]);

    const handleSwitchLang = (langCode) => {
        setSelectedLang(langCode);
        if (messages.length === 1 && messages[0].id.startsWith('welcome')) {
            const welcomeText = welcomeMessages[langCode] || welcomeMessages.vi;
            setMessages([
                {
                    ...messages[0],
                    detected_lang: langCode,
                    text: welcomeText
                }
            ]);
        }
    };

    const handleSelectChatImage = async (e) => {
        const file = e.target.files?.[0];
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
        if (!file) return;
        setImageError('');
        try {
            const compressed = await compressImageForChat(file);
            setPendingImage(compressed);
        } catch (err) {
            setImageError(err?.message || 'Không thể tải ảnh lên.');
        }
    };

    const handleStartReportIssue = () => {
        if (isLoading) return;
        if (pendingImage) {
            handleSendMessage(inputValue.trim() || currentDict.issue_query, { keepAttachment: true });
            return;
        }
        const roomLabel = activeStayInfo?.room_number ? `P.${activeStayInfo.room_number}` : '';
        const guideByLang = {
            en: `Please briefly describe the appliance or issue in your room${roomLabel ? ` (${roomLabel})` : ''} (e.g., *AC not cooling, leaking shower, TV not turning on...*) and **attach a photo if available** so our Technician can bring the right tools right away.`,
            ko: `객실${roomLabel ? ` (${roomLabel})` : ''}에서 고장 난 시설을 간단히 알려주시고(예: *에어컨 미작동, 샤워기 누수, TV 오류 등*) **현장 사진을 첨부**해 주시면 기술 담당자가 필요한 공구를 바로 챙겨 방문하겠습니다.`,
            zh: `请简述您房间${roomLabel ? `（${roomLabel}）` : ''}出现故障的设备（例如：*空调不制冷、花洒漏水、电视无法打开*），并**附上现场照片（可选）**，方便工程人员带齐工具立即上门处理。`,
            vi: `Dạ Quý khách vui lòng cho em biết **thiết bị nào đang gặp sự cố** tại phòng${roomLabel ? ` **${roomLabel}**` : ''} (VD: *Điều hòa không lạnh, vòi sen rỉ nước, TV không lên...*) và **chụp/gửi kèm ảnh hiện trường (nếu tiện)** để em lập phiếu chính xác cho Kỹ thuật viên mang sẵn đúng phụ tùng ạ!`
        };
        const nowTime = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
        setMessages((prev) => [
            ...prev,
            {
                id: `bot-issue-guide-${Date.now()}`,
                role: 'model',
                text: guideByLang[selectedLang] || guideByLang.vi,
                time: nowTime,
                detected_lang: selectedLang,
                show_issue_photo_cta: true
            }
        ]);
        setTimeout(() => {
            inputRef.current?.focus();
        }, 80);
    };

    const handleSendMessage = async (textToSend, options = {}) => {
        const attachment = (textToSend && !options.keepAttachment) ? null : pendingImage;
        const rawText = (textToSend || inputValue).trim();
        const activeDict = I18N_DICT[selectedLang] || I18N_DICT.vi;
        const query = rawText || (attachment ? activeDict.photo_default_query : '');
        if ((!query && !attachment) || isLoading) return;

        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            window.speechSynthesis.cancel();
            setSpeakingMsgId(null);
        }
        if (recognitionRef.current && isListening) {
            try {
                recognitionRef.current.stop();
            } catch {
                // ignore
            }
            setIsListening(false);
        }

        const userTime = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
        const userMsg = {
            id: `user-${Date.now()}`,
            role: 'user',
            text: query,
            attached_image_preview: attachment?.dataUrl || null,
            attached_image_name: attachment?.name || null,
            time: userTime
        };

        const updatedMessages = [...messages, userMsg];
        setMessages(updatedMessages);
        setInputValue('');
        if (attachment) {
            setPendingImage(null);
            setImageError('');
        }
        setIsLoading(true);

        try {
            const history = updatedMessages.slice(-9, -1).map((m) => ({
                role: m.role === 'model' ? 'model' : 'user',
                text: m.text
            }));

            const data = await askChatbot(
                query,
                history,
                selectedLang,
                activeStayInfo?.booking_id || null,
                attachment ? { base64: attachment.base64, mime: attachment.mime } : null
            );

            const hotlineNum = settings?.hotline || '1900 8899';
            const botTime = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
            const botReplyText =
                data?.reply ||
                `Dạ em xin lỗi Quý khách, hệ thống đang bận một chút. Quý khách vui lòng thử lại hoặc liên hệ Hotline **${hotlineNum}** để được hỗ trợ tức thì ạ!`;
            const detectedLang = data?.detected_lang || selectedLang || 'vi';

            if (data?.detected_lang && ['vi', 'en', 'ko', 'zh'].includes(data.detected_lang)) {
                setSelectedLang(data.detected_lang);
            }

            if (Array.isArray(data?.active_stays) && data.active_stays.length > 0) {
                setActiveStaysList(data.active_stays);
            }
            if (data?.active_stay) {
                setActiveStayInfo(data.active_stay);
            }

            const botMsg = {
                id: `bot-${Date.now()}`,
                interaction_id: data?.interaction_id || null,
                user_feedback: '',
                role: 'model',
                text: botReplyText,
                time: botTime,
                source: data?.source || 'ai',
                detected_lang: detectedLang,
                queried_dates: data?.queried_dates || null,
                maintenance_ticket: data?.maintenance_ticket || null,
                lost_found_info: data?.lost_found_info || null,
                cancel_eligibility: data?.cancel_eligibility || null,
                price_estimate: data?.price_estimate || null,
                room_matchmaker: data?.room_matchmaker || null,
                travel_itinerary: data?.travel_itinerary || null,
                pending_action: data?.pending_action || null,
                suggested_rooms: Array.isArray(data?.suggested_rooms) ? data.suggested_rooms : [],
                suggested_services: Array.isArray(data?.suggested_services) ? data.suggested_services : [],
                tracked_bookings: Array.isArray(data?.tracked_bookings) ? data.tracked_bookings : []
            };

            setMessages((prev) => [...prev, botMsg]);

            if (!isOpen) {
                setHasUnread(true);
            }
        } catch (error) {
            console.error('Lỗi khi gọi API Chatbot:', error);
            const hotlineNum = settings?.hotline || '1900 8899';
            const isRateLimited = error?.response?.status === 429;
            const errDict = I18N_DICT[selectedLang] || I18N_DICT.vi;
            const errorMsg = {
                id: `error-${Date.now()}`,
                role: 'model',
                detected_lang: selectedLang,
                text: isRateLimited ? errDict.rate_limit_error : errDict.generic_error(hotlineNum),
                time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
            };
            setMessages((prev) => [...prev, errorMsg]);
        } finally {
            setIsLoading(false);
        }
    };

    const handleFeedback = async (msgId, interactionId, rating) => {
        if (!interactionId) return;
        const targetMsg = messages.find((m) => m.id === msgId);
        const currentVal = targetMsg?.user_feedback || '';
        const nextVal = currentVal === rating ? '' : rating;

        setMessages((prev) =>
            prev.map((m) => (m.id === msgId ? { ...m, user_feedback: nextVal } : m))
        );
        try {
            await submitChatbotFeedback(interactionId, nextVal);
        } catch {
            // Khôi phục lại nếu gửi lỗi
            setMessages((prev) =>
                prev.map((m) => (m.id === msgId ? { ...m, user_feedback: currentVal } : m))
            );
        }
    };

    const handleConfirmPendingAction = async (msgId, pendingAction) => {
        if (!pendingAction || actionStates[msgId]?.status === 'loading' || actionStates[msgId]?.status === 'done') {
            return;
        }
        const dict = I18N_DICT[selectedLang] || I18N_DICT.vi;
        setActionStates((prev) => ({ ...prev, [msgId]: { status: 'loading' } }));
        try {
            let payload;
            if (pendingAction.type === 'create_service_request') {
                const draft = serviceOrderDrafts[msgId] || {};
                const qty = Math.max(1, Math.min(20, Number(draft.quantity ?? pendingAction.quantity ?? 1) || 1));
                const noteVal = draft.note !== undefined ? draft.note : (pendingAction.note || '');
                payload = {
                    action_type: 'create_service_request',
                    lang: selectedLang,
                    booking_id: pendingAction.booking_id,
                    booking_code: pendingAction.booking_code,
                    phone_number: pendingAction.verified_phone || '',
                    service_id: pendingAction.service_id,
                    quantity: qty,
                    note: String(noteVal).trim(),
                    ...(pendingAction.transport_info ? { transport_info: pendingAction.transport_info } : {})
                };
            } else {
                const form = handoffForms[msgId] || {};
                const recentExcerpt = messages
                    .filter((m) => !m.id.startsWith('welcome'))
                    .slice(-6)
                    .map((m) => ({ role: m.role === 'model' ? 'model' : 'user', text: m.text }));
                payload = {
                    action_type: 'human_handoff',
                    lang: selectedLang,
                    name: (form.name ?? pendingAction.default_name ?? '').trim(),
                    email: (form.email ?? pendingAction.default_email ?? '').trim(),
                    subject: pendingAction.subject,
                    message: (form.message ?? pendingAction.suggested_message ?? '').trim(),
                    conversation_excerpt: recentExcerpt
                };
            }
            const res = await confirmChatbotAction(payload);
            setActionStates((prev) => ({ ...prev, [msgId]: { status: 'done', message: res?.message } }));
            const botTime = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
            setMessages((prev) => [
                ...prev,
                {
                    id: `bot-confirm-${Date.now()}`,
                    role: 'model',
                    detected_lang: res?.detected_lang || selectedLang,
                    text: res?.message || dict.confirm_success_fallback,
                    time: botTime
                }
            ]);
        } catch (err) {
            const errMsg = err?.response?.data?.message || dict.action_error_fallback;
            setActionStates((prev) => ({ ...prev, [msgId]: { status: 'error', error: errMsg } }));
        }
    };

    const handleResetChat = () => {
        setShowResetConfirm(true);
    };

    const confirmResetChat = () => {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            window.speechSynthesis.cancel();
            setSpeakingMsgId(null);
        }
        if (recognitionRef.current && isListening) {
            try {
                recognitionRef.current.stop();
            } catch {
                // ignore
            }
            setIsListening(false);
        }

        const welcomeText = welcomeMessages[selectedLang] || welcomeMessages.vi;
        const freshWelcome = {
            id: `welcome-${Date.now()}`,
            role: 'model',
            detected_lang: selectedLang,
            text: welcomeText,
            time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
        };
        setMessages([freshWelcome]);
        setShowResetConfirm(false);
        try {
            sessionStorage.removeItem(storageKey);
            localStorage.removeItem(storageKey);
        } catch {
            // ignore
        }
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSendMessage();
        }
    };

    const currentDict = I18N_DICT[selectedLang] || I18N_DICT.vi;
    const currentChips = QUICK_CHIPS_BY_LANG[selectedLang] || QUICK_CHIPS_BY_LANG.vi;

    return (
        <aside aria-label="Khung trò chuyện Trợ lý AI Khách Sạn TA Đà Nẵng" className="print:hidden no-print">
            {/* 1. NÚT MỞ CHAT NỔI (FLOATING BUTTON) TÔNG SÁNG TRANG NHÃ DỊU MẮT & BONG BÓNG CHÀO ĐÓN */}
            <div
                className={`fixed z-[90] select-none flex flex-col items-end ${
                    isCorporatePage
                        ? 'bottom-24 right-4 xl:bottom-6 xl:right-6'
                        : hasMobileStickyBar
                            ? 'bottom-20 right-4 lg:bottom-6 lg:right-6'
                            : 'bottom-4 right-4 sm:bottom-6 sm:right-6'
                }`}
            >
                {/* Bong bóng chào đón thông minh (Proactive Callout Bubble) */}
                {showCalloutBubble && !isOpen && (
                    <div
                        onClick={() => {
                            setIsOpen(true);
                            setShowCalloutBubble(false);
                        }}
                        className="mb-3.5 p-3.5 sm:p-4 rounded-2xl bg-white/95 backdrop-blur-md border border-slate-200/90 shadow-[0_15px_35px_-5px_rgba(15,23,42,0.14)] text-slate-800 max-w-[280px] sm:max-w-[320px] cursor-pointer animate-callout group relative hover:border-sky-300 hover:-translate-y-0.5 transition-all select-none"
                        role="region"
                        aria-label="Thông điệp chào mừng từ Trợ lý AI"
                    >
                        {/* Mũi tên trỏ xuống dưới góc phải */}
                        <div className="absolute -bottom-2 right-8 sm:right-10 w-4 h-4 bg-white/95 border-b border-r border-slate-200/90 rotate-45 transform" />

                        {/* Header bong bóng */}
                        <div className="flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-slate-100">
                            <div className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                                <span className="text-[11px] font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1">
                                    <Bot className="w-3.5 h-3.5 text-sky-600" />
                                    {currentDict.bubble_title(starCount)}
                                </span>
                            </div>
                            <button
                                type="button"
                                onClick={handleDismissBubble}
                                className="w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0 -mr-1.5 -my-1"
                                title="Đóng thông báo"
                                aria-label="Đóng thông điệp chào mừng"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>

                        {/* Lời chào cá nhân hóa */}
                        <p className="text-xs text-slate-600 leading-relaxed font-normal">
                            <strong className="text-slate-900 font-bold">{currentDict.bubble_greeting(user?.full_name)}</strong>
                            <br />
                            {currentDict.bubble_prompt}
                        </p>

                        {/* Gợi ý nhanh 1 chạm */}
                        <div className="mt-2.5 pt-2 flex flex-wrap gap-1.5 border-t border-slate-100">
                            <span
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setIsOpen(true);
                                    setShowCalloutBubble(false);
                                    handleSendMessage(currentDict.bubble_chip_rooms_query);
                                }}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200/80 shadow-2xs transition-all active:scale-95 cursor-pointer"
                            >
                                <BedDouble className="w-3 h-3 text-sky-600" />
                                <span>{currentDict.bubble_chip_rooms}</span>
                            </span>
                            <span
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setIsOpen(true);
                                    setShowCalloutBubble(false);
                                    handleSendMessage(currentDict.bubble_chip_tour_query);
                                }}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 transition-all active:scale-95 cursor-pointer"
                            >
                                <Compass className="w-3 h-3 text-slate-600" />
                                <span>{currentDict.bubble_chip_tour}</span>
                            </span>
                        </div>
                    </div>
                )}

                {/* Nút Floating Button chính - Tròn cân đối trên Mobile, pill trên Desktop */}
                <button
                    onClick={() => setIsOpen(!isOpen)}
                    className="relative group flex items-center justify-center gap-2.5 p-1.5 sm:pl-2 sm:pr-4 sm:py-2 rounded-full bg-white/95 hover:bg-white backdrop-blur-lg text-slate-800 font-medium border border-sky-200/80 hover:border-sky-300 transition-all duration-300 ease-out cursor-pointer hover:-translate-y-0.5 active:scale-95 shadow-[0_10px_28px_-6px_rgba(2,132,199,0.28)] hover:shadow-[0_14px_32px_-6px_rgba(2,132,199,0.38)]"
                    title={`Trợ Lý Ảo AI - ${hotelName} ${starCount}★ (Multilingual Concierge)`}
                    aria-expanded={isOpen}
                    aria-label={`Mở khung trò chuyện với Trợ lý AI ${starCount} sao`}
                >
                    {/* Hiệu ứng vệt sáng dịu nhẹ lướt qua (Shimmer) */}
                    <span className="absolute inset-0 rounded-full overflow-hidden pointer-events-none">
                        <span className="absolute -inset-full top-0 bg-gradient-to-r from-transparent via-sky-200/35 to-transparent transform -skew-x-12 group-hover:translate-x-full transition-transform duration-1000 ease-out" />
                    </span>

                    {/* Avatar AI Xanh Biển đồng bộ hệ nút + Vòng sóng thở dịu + Chấm Online */}
                    <div className="relative flex-shrink-0">
                        {!isOpen && (
                            <span
                                aria-hidden="true"
                                className="animate-ai-ripple absolute -inset-0.5 rounded-full bg-sky-400/40 pointer-events-none"
                            />
                        )}
                        <div className="relative flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-gradient-to-tr from-sky-600 via-blue-600 to-cyan-700 text-white shadow-sm shadow-sky-600/30 ring-1 ring-inset ring-white/20 transition-transform duration-300 group-hover:scale-105">
                            {isOpen ? (
                                <ChevronDown className="w-4 h-4 text-white transition-transform duration-300" />
                            ) : (
                                <Bot className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-white transition-transform duration-300" />
                            )}
                        </div>
                        <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white" />
                    </div>

                    {/* Chữ hiển thị tinh gọn, sắc nét */}
                    <div className="hidden sm:flex flex-col text-left pr-0.5">
                        <span className="text-xs font-bold text-slate-900 tracking-wide flex items-center gap-1 leading-tight">
                            <span>Trợ Lý AI</span>
                            <span className="text-amber-500 text-[10px] font-extrabold">{starCount}★</span>
                        </span>
                        <span className="text-[10px] text-sky-600 font-semibold leading-tight mt-0.5">
                            Online 24/7
                        </span>
                    </div>

                    {/* Huy hiệu tin nhắn mới chưa đọc */}
                    {hasUnread && !isOpen && (
                        <span className="absolute -top-1 -right-1 flex h-4 w-4">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-4 w-4 bg-rose-500 border-2 border-white text-[9px] font-bold text-white items-center justify-center">
                                1
                            </span>
                        </span>
                    )}
                </button>
            </div>

            {/* 2. CỬA SỔ CHAT WINDOW SANG TRỌNG DỊU MẮT (Mở/Thu gọn mượt từ góc dưới phải) */}
            {(isOpen || shouldRenderChat) && (
                <div
                    className={`fixed z-[9999] flex flex-col bg-white shadow-2xl border border-sky-100 overflow-hidden backdrop-blur-md origin-bottom-right transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] inset-x-0 top-0 h-[100dvh] max-h-[100dvh] rounded-none sm:rounded-2xl sm:inset-auto sm:bottom-20 sm:right-6 sm:w-[416px] sm:h-[600px] sm:max-h-[calc(100vh-5.5rem)] ${
                        isChatVisible
                            ? 'opacity-100 scale-100 translate-y-0 pointer-events-auto'
                            : 'opacity-0 scale-95 translate-y-3 pointer-events-none'
                    }`}
                    style={{
                        boxShadow: '0 20px 45px -12px rgba(14, 165, 233, 0.16), 0 8px 20px -6px rgba(15, 23, 42, 0.08)',
                        ...(mobileViewportHeight ? { height: `${mobileViewportHeight}px`, maxHeight: `${mobileViewportHeight}px` } : {})
                    }}
                >
                    {/* A. HEADER TÔNG XANH PASTEL & TRẮNG NGỌC TRAI DỊU MẮT */}
                    <header
                        className="bg-gradient-to-r from-sky-50/95 via-white to-cyan-50/90 text-slate-800 px-3.5 py-2.5 border-b border-sky-100/90 flex items-center justify-between gap-2 shadow-2xs select-none"
                        style={{ paddingTop: 'max(0.625rem, env(safe-area-inset-top, 0.625rem))' }}
                    >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div className="relative flex-shrink-0">
                                <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-sky-500 via-blue-500 to-cyan-500 p-0.5 shadow-xs">
                                    <div className="w-full h-full rounded-full bg-white flex items-center justify-center text-sky-600">
                                        <Bot className="w-4 h-4" />
                                    </div>
                                </div>
                                <span
                                    className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white"
                                    title="Online 24/7"
                                ></span>
                            </div>

                            <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                    <h2 className="text-sm font-bold text-slate-900 tracking-tight font-sans m-0 whitespace-nowrap">
                                        Trợ Lý AI {starCount}★
                                    </h2>
                                    <span className="hidden sm:inline-block text-[9px] bg-sky-100/80 text-sky-700 border border-sky-200 px-1.5 py-0.2 rounded font-semibold tracking-wider flex-shrink-0 uppercase">
                                        Concierge
                                    </span>
                                </div>
                                <p className="text-[11px] text-slate-500 mt-0.5 truncate" title={hotelName}>
                                    {hotelName}
                                </p>
                            </div>
                        </div>

                        {/* Nút điều khiển: Ngôn ngữ + Làm mới + Đóng */}
                        <div className="flex items-center gap-1 flex-shrink-0" ref={langDropdownRef}>
                            <div className="relative">
                                <button
                                    onClick={() => setShowLangDropdown(!showLangDropdown)}
                                    className="flex items-center gap-1 px-2 min-h-[36px] sm:min-h-0 py-1.5 sm:py-1 rounded-lg text-xs font-semibold bg-white hover:bg-sky-50 text-slate-700 border border-sky-200/80 shadow-2xs transition-all cursor-pointer active:scale-95"
                                    title="Chọn ngôn ngữ / Select language"
                                    aria-label="Chọn ngôn ngữ giao tiếp"
                                >
                                    <Globe className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                    <span className="font-bold text-[11px] text-sky-700">{selectedLang.toUpperCase()}</span>
                                    <ChevronDown className="w-3 h-3 text-slate-400" />
                                </button>

                                {showLangDropdown && (
                                    <div className="absolute right-0 top-full mt-1.5 w-36 bg-white rounded-xl shadow-xl border border-slate-200 py-1 z-30 animate-in fade-in zoom-in-95">
                                        <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100">
                                            Ngôn ngữ / Language
                                        </div>
                                        {SUPPORTED_LANGS.map((lang) => (
                                            <button
                                                key={lang.code}
                                                onClick={() => {
                                                    handleSwitchLang(lang.code);
                                                    setShowLangDropdown(false);
                                                }}
                                                className={`w-full px-2.5 py-1.5 text-left text-xs flex items-center justify-between hover:bg-sky-50 transition-colors cursor-pointer ${
                                                    selectedLang === lang.code ? 'font-bold text-sky-700 bg-sky-50/80' : 'text-slate-700'
                                                }`}
                                            >
                                                <span className="flex items-center gap-2">
                                                    <span className="inline-block w-5 text-[10px] font-bold text-slate-400">{lang.short}</span>
                                                    <span>{lang.label}</span>
                                                </span>
                                                {selectedLang === lang.code && <span className="w-1.5 h-1.5 rounded-full bg-sky-600"></span>}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <button
                                onClick={handleResetChat}
                                className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center text-slate-400 hover:text-sky-700 hover:bg-sky-50 rounded-lg transition-colors cursor-pointer"
                                title="Làm mới cuộc trò chuyện"
                                aria-label="Làm mới cuộc trò chuyện"
                            >
                                <RotateCcw className="w-4 h-4" />
                            </button>
                            <button
                                onClick={() => setIsOpen(false)}
                                className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                                title="Thu nhỏ khung chat"
                                aria-label="Thu nhỏ khung chat"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                    </header>

                    {/* B. THANH ĐẶC QUYỀN KHÁCH ĐANG LƯU TRÚ (IN-HOUSE GUEST CONCIERGE BAR - ĐỒNG BỘ TÔNG SÁNG) */}
                    {activeStayInfo && activeStayInfo.is_checked_in && (
                        <div className="bg-slate-50/95 border-b border-slate-200/80 px-3.5 py-2 space-y-1.5 text-[11px] text-slate-800">
                            <div className="flex items-center justify-between gap-2 min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse flex-shrink-0" />
                                    {activeStaysList.length > 1 ? (
                                        <div className="flex items-center gap-1.5 min-w-0">
                                            <select
                                                aria-label="Chọn phòng đang lưu trú"
                                                value={String(activeStayInfo.booking_id || activeStayInfo.booking_code || '')}
                                                onChange={(e) => {
                                                    const picked = activeStaysList.find(
                                                        (s) => String(s.booking_id || s.booking_code) === e.target.value
                                                    );
                                                    if (picked) {
                                                        setActiveStayInfo(picked);
                                                    }
                                                }}
                                                className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer focus:outline-none focus:ring-1 focus:ring-sky-400 max-w-[180px] truncate"
                                            >
                                                {activeStaysList.map((st) => (
                                                    <option
                                                        key={st.booking_id || st.booking_code}
                                                        value={String(st.booking_id || st.booking_code)}
                                                    >
                                                        P.{st.room_number} • #{st.booking_code}
                                                    </option>
                                                ))}
                                            </select>
                                            <span className="text-[10px] font-bold text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded-md border border-sky-200/80 whitespace-nowrap shrink-0">
                                                {activeStaysList.length} phòng
                                            </span>
                                        </div>
                                    ) : (
                                        <span className="font-semibold text-slate-700 truncate">
                                            {currentDict.inhouse_badge(activeStayInfo.room_number)}
                                        </span>
                                    )}
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                    type="button"
                                    disabled={isLoading}
                                    onClick={() => handleSendMessage(currentDict.folio_query)}
                                    className="px-2.5 py-1.5 sm:py-1 min-h-[32px] sm:min-h-0 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200/90 text-[11px] sm:text-[10.5px] font-semibold cursor-pointer transition disabled:opacity-50"
                                >
                                    {currentDict.btn_folio}
                                </button>
                                <button
                                    type="button"
                                    disabled={isLoading}
                                    onClick={() => handleSendMessage(currentDict.clean_query)}
                                    className="px-2.5 py-1.5 sm:py-1 min-h-[32px] sm:min-h-0 rounded-lg bg-white hover:bg-sky-50 text-slate-700 hover:text-sky-700 border border-slate-200 hover:border-sky-200 text-[11px] sm:text-[10.5px] font-medium cursor-pointer transition disabled:opacity-50"
                                >
                                    {currentDict.btn_clean}
                                </button>
                                <button
                                    type="button"
                                    disabled={isLoading}
                                    onClick={handleStartReportIssue}
                                    className="px-2.5 py-1.5 sm:py-1 min-h-[32px] sm:min-h-0 rounded-lg bg-white hover:bg-sky-50 text-slate-700 hover:text-sky-700 border border-slate-200 hover:border-sky-200 text-[11px] sm:text-[10.5px] font-medium cursor-pointer transition disabled:opacity-50"
                                >
                                    {currentDict.btn_issue}
                                </button>
                                <button
                                    type="button"
                                    disabled={isLoading}
                                    onClick={() => handleSendMessage(currentDict.lost_found_query)}
                                    className="px-2.5 py-1.5 sm:py-1 min-h-[32px] sm:min-h-0 rounded-lg bg-white hover:bg-sky-50 text-slate-700 hover:text-sky-700 border border-slate-200 hover:border-sky-200 text-[11px] sm:text-[10.5px] font-medium cursor-pointer transition disabled:opacity-50"
                                >
                                    {currentDict.btn_lost_found}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* HỘP THOẠI XÁC NHẬN LÀM MỚI TINH TẾ NGAY TRONG WIDGET */}
                    {showResetConfirm && (
                        <div className="bg-sky-50/95 border-b border-sky-200/80 px-3.5 py-2.5 flex items-center justify-between text-xs text-slate-800 animate-in fade-in slide-in-from-top-1 duration-200">
                            <span className="font-medium flex items-center gap-1.5 text-slate-700">
                                <RotateCcw className="w-3.5 h-3.5 text-sky-600" />
                                {currentDict.reset_confirm_title}
                            </span>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={confirmResetChat}
                                    className="px-2.5 py-1 bg-gradient-to-r from-sky-600 to-blue-700 hover:from-sky-700 hover:to-blue-800 text-white rounded-md text-[11px] font-semibold transition-colors cursor-pointer shadow-xs active:scale-95"
                                >
                                    {currentDict.reset_confirm_ok}
                                </button>
                                <button
                                    onClick={() => setShowResetConfirm(false)}
                                    className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-md text-[11px] font-medium transition-colors cursor-pointer"
                                >
                                    {currentDict.reset_confirm_cancel}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* C. KHUNG HIỂN THỊ TIN NHẮN (MESSAGES STREAM) */}
                    <div
                        ref={chatContainerRef}
                        className="chatbot-scrollbar flex-1 p-3.5 overflow-y-auto overflow-x-hidden space-y-3 bg-gradient-to-b from-slate-50/50 to-white overscroll-contain"
                        tabIndex={0}
                        aria-label="Danh sách tin nhắn cuộc trò chuyện"
                    >
                        {messages.map((msg) => {
                            const isBot = msg.role === 'model';
                            const hasRooms = isBot && Array.isArray(msg.suggested_rooms) && msg.suggested_rooms.length > 0;
                            const hasServices = isBot && Array.isArray(msg.suggested_services) && msg.suggested_services.length > 0;
                            const hasBookings = isBot && Array.isArray(msg.tracked_bookings) && msg.tracked_bookings.length > 0;
                            const hasRichCard = isBot && Boolean(msg.room_matchmaker || msg.travel_itinerary);
                            const isWelcome = isBot && msg.id.startsWith('welcome');
                            const hasSuggestions = hasRooms || hasServices || hasBookings || hasRichCard || isWelcome;

                            const msgLang = msg.detected_lang || selectedLang || 'vi';
                            const dict = I18N_DICT[msgLang] || I18N_DICT.vi;

                            return (
                                <div
                                    key={msg.id}
                                    id={`chat-msg-${msg.id}`}
                                    className={`flex items-start gap-2.5 w-full min-w-0 ${isBot ? 'justify-start' : 'justify-end'}`}
                                >
                                    {isBot && (
                                        <div className="w-7 h-7 rounded-full bg-sky-50 border border-sky-200 text-sky-600 flex-shrink-0 flex items-center justify-center text-xs shadow-2xs mt-0.5">
                                            <Bot className="w-4 h-4" />
                                        </div>
                                    )}

                                    <div
                                        className={`rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] shadow-xs break-words overflow-hidden ${
                                            isBot
                                                ? `bg-white border border-slate-200 text-slate-800 rounded-tl-xs shadow-[0_2px_8px_-2px_rgba(0,0,0,0.06)] ${
                                                      hasSuggestions ? 'flex-1 min-w-0 max-w-full sm:max-w-[92%]' : 'max-w-[85%]'
                                                  }`
                                                : 'bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 text-white rounded-tr-xs shadow-md shadow-sky-900/15 max-w-[85%] ml-auto'
                                        }`}
                                    >
                                        <div className="leading-relaxed">
                                            {!isBot && msg.attached_image_preview && (
                                                <div className="mb-2 overflow-hidden rounded-xl border border-white/25 bg-slate-900/20">
                                                    <img
                                                        src={msg.attached_image_preview}
                                                        alt={msg.attached_image_name || 'Ảnh đính kèm'}
                                                        className="max-h-40 w-full object-cover"
                                                    />
                                                </div>
                                            )}
                                            {!isBot && !msg.attached_image_preview && msg.had_image && (
                                                <div className="mb-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/15 text-[10px] font-medium">
                                                    <ImagePlus className="w-3 h-3" />
                                                    <span>Đã gửi kèm ảnh hiện trường</span>
                                                </div>
                                            )}
                                            {isBot ? renderFormattedContent(msg.text) : <div className="whitespace-pre-wrap">{msg.text}</div>}
                                        </div>

                                        {/* 1. CÁC GỢI Ý HỎI NHANH 1 CHẠM NẰM TRONG BONG BÓNG CHÀO MỪNG */}
                                        {isWelcome && (
                                            <div className="mt-2.5 pt-2.5 border-t border-slate-100 space-y-2">
                                                <div className="text-[11px] font-bold text-slate-700 flex flex-wrap items-center justify-between gap-1.5">
                                                    <span>{dict.quick_title}</span>
                                                    <span className="text-[9px] text-sky-700 bg-sky-50 border border-sky-200/80 px-1.5 py-0.2 rounded font-medium">
                                                        {selectedLang === 'vi' ? 'Quy đổi USD/KRW/CNY' : 'Auto USD/KRW/CNY'}
                                                    </span>
                                                </div>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                                    {currentChips.map((chip) => {
                                                        const ChipIcon = chip.icon || Sparkles;
                                                        return (
                                                            <button
                                                                key={chip.id}
                                                                onClick={() => handleSendMessage(chip.query)}
                                                                disabled={isLoading}
                                                                className="flex items-center gap-2 text-left text-[11px] px-2.5 py-2 rounded-xl bg-slate-50/80 hover:bg-sky-50 border border-slate-200/80 hover:border-sky-200 text-slate-700 hover:text-sky-800 font-medium transition-all cursor-pointer active:scale-95 disabled:opacity-50 group"
                                                            >
                                                                <span className="w-5 h-5 rounded-lg bg-sky-50 text-sky-600 group-hover:bg-sky-100 flex items-center justify-center shrink-0 transition-colors">
                                                                    <ChipIcon className="w-3.5 h-3.5" />
                                                                </span>
                                                                <span className="truncate">{chip.label}</span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => handleSendMessage(dict.matchmaker_cta_query)}
                                                    disabled={isLoading}
                                                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-sky-50/80 hover:bg-sky-100/80 border border-sky-200/80 text-[11px] font-semibold text-sky-800 transition-colors cursor-pointer active:scale-[0.99] disabled:opacity-50"
                                                >
                                                    <span className="flex items-center gap-1.5 truncate">
                                                        <Scale className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                                        <span className="truncate">{dict.matchmaker_cta_label}</span>
                                                    </span>
                                                    <span className="text-[10px] font-bold text-sky-600 shrink-0">AI →</span>
                                                </button>
                                            </div>
                                        )}

                                        {/* 2. THẺ TIẾN TRÌNH ĐƠN ĐẶT PHÒNG THỜI GIAN THỰC (BOOKING PROGRESS TRACKER) */}
                                        {hasBookings && (
                                            <div className="mt-3 pt-2.5 border-t border-amber-100/90 space-y-3">
                                                <div className="text-[11px] font-bold text-slate-800 flex items-center justify-between">
                                                    <span className="flex items-center gap-1.5 text-amber-900">
                                                        <CalendarCheck className="w-3.5 h-3.5 text-amber-600" />
                                                        {dict.booking_title}
                                                    </span>
                                                    <span className="text-[10px] text-slate-400 font-normal">
                                                        {dict.found_count(msg.tracked_bookings.length)}
                                                    </span>
                                                </div>

                                                {msg.tracked_bookings.map((bk) => {
                                                    const isCancelled = bk.step_index === -1;
                                                    const currentStep = bk.step_index;

                                                    const steps = [
                                                        { num: 1, label: dict.step_reserved, icon: FileText },
                                                        { num: 2, label: dict.step_confirmed, icon: CheckCircle2 },
                                                        { num: 3, label: dict.step_stay, icon: Key },
                                                        { num: 4, label: dict.step_done, icon: CheckCheck }
                                                    ];

                                                    return (
                                                        <div
                                                            key={bk.id || bk.booking_code}
                                                            className="bg-gradient-to-b from-white to-amber-50/30 rounded-xl border border-amber-200/90 p-3 shadow-xs hover:shadow-md transition-all duration-200 text-left"
                                                        >
                                                            <div className="flex items-center justify-between border-b border-amber-100/80 pb-2">
                                                                <div className="flex items-center gap-1.5">
                                                                    <span className="font-mono font-bold text-amber-900 text-xs tracking-wider">
                                                                        #{bk.booking_code}
                                                                    </span>
                                                                    <span className="text-[9px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded font-semibold">
                                                                        {starCount}★ TA
                                                                    </span>
                                                                </div>
                                                                <span
                                                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full shadow-2xs flex items-center gap-1 ${
                                                                        isCancelled
                                                                            ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                                                            : currentStep === 3
                                                                            ? 'bg-blue-100 text-blue-800 border border-blue-200 animate-pulse'
                                                                            : currentStep === 4
                                                                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                                                            : 'bg-amber-100 text-amber-800 border border-amber-200'
                                                                    }`}
                                                                >
                                                                    <span
                                                                        className={`w-1.5 h-1.5 rounded-full ${
                                                                            isCancelled
                                                                                ? 'bg-rose-500'
                                                                                : currentStep === 3
                                                                                ? 'bg-blue-600'
                                                                                : currentStep === 4
                                                                                ? 'bg-emerald-600'
                                                                                : 'bg-amber-500'
                                                                        }`}
                                                                    />
                                                                    {bk.status_label}
                                                                </span>
                                                            </div>

                                                            <div className="grid grid-cols-2 gap-2 text-[11px] mt-2.5 text-slate-700">
                                                                <div>
                                                                    <span className="text-slate-400 block text-[10px]">{dict.room_category}</span>
                                                                    <span className="font-semibold text-slate-900 truncate block" title={bk.room_name}>
                                                                        {bk.room_name}
                                                                    </span>
                                                                </div>
                                                                <div>
                                                                    <span className="text-slate-400 block text-[10px]">{dict.guest_name}</span>
                                                                    <span className="font-medium text-slate-800 truncate block">
                                                                        {bk.guest_name}
                                                                    </span>
                                                                </div>
                                                                <div>
                                                                    <span className="text-slate-400 block text-[10px]">{dict.stay_dates}</span>
                                                                    <span className="font-medium text-slate-800 text-[10px]">
                                                                        {bk.check_in_date} ➔ {bk.check_out_date}
                                                                    </span>
                                                                </div>
                                                                <div>
                                                                    <span className="text-slate-400 block text-[10px]">{dict.total_payment}</span>
                                                                    <span className="font-bold text-amber-700 text-xs">
                                                                        {bk.total_amount}
                                                                    </span>
                                                                </div>
                                                            </div>

                                                            {!isCancelled ? (
                                                                <div className="mt-3 pt-2.5 border-t border-slate-100">
                                                                    <div className="relative grid grid-cols-4 gap-1 items-start">
                                                                        <div className="absolute left-[12.5%] right-[12.5%] top-3 h-0.5 bg-slate-200 z-0 overflow-hidden rounded-full">
                                                                            <div
                                                                                className="h-full bg-emerald-500 transition-all duration-500 rounded-full"
                                                                                style={{
                                                                                    width: `${Math.max(0, Math.min(100, ((currentStep - 1) / 3) * 100))}%`
                                                                                }}
                                                                            />
                                                                        </div>

                                                                        {steps.map((st) => {
                                                                            const IconComp = st.icon;
                                                                            const isDone = currentStep >= st.num;
                                                                            const isCurrent = currentStep === st.num;

                                                                            return (
                                                                                <div key={st.num} className="relative z-10 flex flex-col items-center min-w-0 px-0.5">
                                                                                    <div
                                                                                        className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold transition-all duration-300 shrink-0 ${
                                                                                            isCurrent
                                                                                                ? 'bg-amber-600 text-white ring-4 ring-amber-100 scale-110 shadow-xs'
                                                                                                : isDone
                                                                                                ? 'bg-emerald-500 text-white shadow-xs'
                                                                                                : 'bg-white border-2 border-slate-300 text-slate-400'
                                                                                        }`}
                                                                                    >
                                                                                        <IconComp className="w-3 h-3" />
                                                                                    </div>
                                                                                    <span
                                                                                        className={`text-[9px] mt-1 font-medium text-center leading-tight break-words w-full ${
                                                                                            isCurrent
                                                                                                ? 'text-amber-800 font-bold'
                                                                                                : isDone
                                                                                                ? 'text-slate-700 font-medium'
                                                                                                : 'text-slate-400'
                                                                                        }`}
                                                                                    >
                                                                                        {st.label}
                                                                                    </span>
                                                                                </div>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                </div>
                                                            ) : (
                                                                <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center gap-1.5 text-[10px] text-rose-600 bg-rose-50/70 p-2 rounded-lg">
                                                                    <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                                                                    <span>{dict.cancelled_warning}</span>
                                                                </div>
                                                            )}

                                                            <div className="mt-3 pt-2 border-t border-amber-100/80 flex items-center gap-2">
                                                                <button
                                                                    onClick={() => {
                                                                        setIsOpen(false);
                                                                        navigate(bk.is_group ? '/corporate-booking' : '/booking-history');
                                                                    }}
                                                                    className="flex-1 py-1.5 px-2 text-[10px] font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300/80 rounded-lg transition-colors text-center cursor-pointer flex items-center justify-center gap-1 active:scale-95"
                                                                    title={bk.is_group ? 'Đi tới trang Đặt đoàn & Doanh nghiệp' : 'Xem chi tiết đơn trong Lịch sử đặt phòng'}
                                                                >
                                                                    {bk.is_group ? (
                                                                        <Users className="w-3 h-3 text-amber-700" />
                                                                    ) : (
                                                                        <CalendarCheck className="w-3 h-3 text-amber-700" />
                                                                    )}
                                                                    {bk.is_group ? dict.group_mice_btn : dict.booking_history}
                                                                </button>
                                                                <a
                                                                    href={`tel:${(settings?.hotline || '1900 8899').replace(/\s+/g, '')}`}
                                                                    className="py-1.5 px-3 text-[10px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors text-center flex items-center justify-center gap-1"
                                                                    title="Gọi Hotline hỗ trợ lễ tân 24/7"
                                                                >
                                                                    <Phone className="w-3 h-3 text-slate-500" />
                                                                    {dict.hotline_call.replace('1900 8899', settings?.hotline || '1900 8899')}
                                                                </a>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}

                                        {/* 2A-5. NÚT GỢI Ý CHỤP / CHỌN ẢNH KHI KHÁCH BẤM CHIP "BÁO HỎNG" */}
                                        {msg.show_issue_photo_cta && (
                                            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                                <button
                                                    type="button"
                                                    disabled={isLoading}
                                                    onClick={() => fileInputRef.current?.click()}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50"
                                                >
                                                    <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                                                    <span>
                                                        {msg.detected_lang === 'en'
                                                            ? 'Attach Photo of Issue'
                                                            : msg.detected_lang === 'ko'
                                                            ? '고장 사진 첨부하기'
                                                            : msg.detected_lang === 'zh'
                                                            ? '上传故障现场照片'
                                                            : 'Chụp / Chọn ảnh thiết bị hỏng'}
                                                    </span>
                                                </button>
                                            </div>
                                        )}

                                        {/* 2B. THẺ XÁC NHẬN PHIẾU BẢO TRÌ KỸ THUẬT (HỖ TRỢ ẢNH HIỆN TRƯỜNG & AI VISION) */}
                                        {msg.maintenance_ticket && (
                                            <div className="mt-2.5 p-2.5 rounded-xl bg-amber-50/90 border border-amber-300/80 text-[11px] text-amber-950 space-y-2">
                                                <div className="flex items-start gap-2">
                                                    <Wrench className="w-4 h-4 text-amber-700 flex-shrink-0 mt-0.5" />
                                                    <div className="min-w-0 flex-1">
                                                        <div className="font-bold">
                                                            {dict.maint_ticket_title(msg.maintenance_ticket.ticket_code, msg.maintenance_ticket.room_number)}
                                                        </div>
                                                        <div className="text-[10.5px] text-amber-800">
                                                            {msg.maintenance_ticket.equipment_name} ({dict.maint_priority_label}:{' '}
                                                            {dict.maint_priority_map?.[String(msg.maintenance_ticket.priority || '').toLowerCase()] ||
                                                                msg.maintenance_ticket.priority}
                                                            )
                                                        </div>
                                                        {msg.maintenance_ticket.vision_summary && (
                                                            <div className="text-[10.5px] text-slate-700 mt-1 bg-white/80 px-2 py-1 rounded-lg border border-amber-200/70">
                                                                <strong className="text-sky-700">AI Vision:</strong> {msg.maintenance_ticket.vision_summary}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                                {msg.maintenance_ticket.has_photo ? (
                                                    <div className="flex items-center gap-2 pt-1.5 border-t border-amber-200/70">
                                                        {msg.maintenance_ticket.image_url && (
                                                            <img
                                                                src={msg.maintenance_ticket.image_url}
                                                                alt="Ảnh hiện trường sự cố"
                                                                className="w-12 h-12 rounded-lg object-cover border border-amber-200 shrink-0"
                                                            />
                                                        )}
                                                        <div className="text-[10.5px] text-emerald-800 font-semibold flex items-center gap-1">
                                                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                                            <span>
                                                                {msg.maintenance_ticket.updated_existing
                                                                    ? dict.maint_photo_added
                                                                    : dict.maint_photo_attached}
                                                            </span>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="pt-1.5 border-t border-amber-200/70">
                                                        <button
                                                            type="button"
                                                            disabled={isLoading}
                                                            onClick={() => fileInputRef.current?.click()}
                                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100/70 text-amber-800 border border-amber-300/80 text-[10.5px] font-semibold transition cursor-pointer disabled:opacity-50"
                                                        >
                                                            <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                                                            <span>
                                                                {msg.detected_lang === 'en'
                                                                    ? 'Attach photo to this ticket'
                                                                    : msg.detected_lang === 'ko'
                                                                    ? '이 접수서에 사진 추가하기'
                                                                    : msg.detected_lang === 'zh'
                                                                    ? '为此报修单补充照片'
                                                                    : 'Gửi thêm ảnh hiện trường cho phiếu này'}
                                                            </span>
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {/* 2B-5. THẺ AI ROOM MATCHMAKER & SO SÁNH NHANH 2 HẠNG PHÒNG */}
                                        {msg.room_matchmaker && Array.isArray(msg.room_matchmaker.comparison) && msg.room_matchmaker.comparison.length > 0 && (() => {
                                            const mm = msg.room_matchmaker;
                                            return (
                                                <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-2.5">
                                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                                        <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                                                            <Scale className="w-3.5 h-3.5 text-sky-600" />
                                                            <span>{dict.matchmaker_card_title}</span>
                                                        </span>
                                                        <span className="text-[10px] font-semibold text-sky-700 bg-sky-50 border border-sky-200/80 px-2 py-0.5 rounded-full truncate max-w-full">
                                                            {mm.criteria_summary}
                                                        </span>
                                                    </div>

                                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                        {mm.comparison.map((room, rIdx) => {
                                                            const isBest = rIdx === 0;
                                                            const isAvail = (room.available_count || 0) > 0;
                                                            return (
                                                                <div
                                                                    key={room.id || rIdx}
                                                                    className={`rounded-xl border overflow-hidden flex flex-col justify-between transition-all ${
                                                                        isBest
                                                                            ? 'bg-sky-50/40 border-sky-300 shadow-xs'
                                                                            : 'bg-white border-slate-200'
                                                                    }`}
                                                                >
                                                                    <div>
                                                                        <div className="relative h-24 w-full bg-slate-100 overflow-hidden">
                                                                            <img
                                                                                src={room.image_url}
                                                                                alt={room.name}
                                                                                loading="lazy"
                                                                                className="w-full h-full object-cover"
                                                                            />
                                                                            <span
                                                                                className={`absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full text-[9.5px] font-bold shadow-xs ${
                                                                                    isBest
                                                                                        ? 'bg-sky-600 text-white'
                                                                                        : 'bg-slate-900/75 text-white'
                                                                                }`}
                                                                            >
                                                                                {isBest
                                                                                    ? dict.matchmaker_best_badge(room.match_score)
                                                                                    : dict.matchmaker_score_badge(room.match_score)}
                                                                            </span>
                                                                        </div>

                                                                        <div className="p-2.5 space-y-1.5">
                                                                            <div>
                                                                                <h4 className="font-bold text-slate-900 text-xs truncate" title={room.name}>
                                                                                    {room.name}
                                                                                </h4>
                                                                                <div className="text-xs font-extrabold text-sky-700 mt-0.5">
                                                                                    {room.price_formatted}
                                                                                    <span className="text-[9.5px] font-normal text-slate-500">{dict.per_night}</span>
                                                                                </div>
                                                                            </div>

                                                                            <div className="grid grid-cols-2 gap-1 text-[10px] text-slate-600 bg-slate-50/90 rounded-lg p-1.5 border border-slate-100">
                                                                                <span>• {Math.round(room.size || 0)}m²</span>
                                                                                <span>• {dict.matchmaker_guests_unit(room.capacity)}</span>
                                                                                <span className="col-span-2 truncate">• {room.bed_type || 'King / Twin'}</span>
                                                                            </div>

                                                                            {Array.isArray(room.reasons) && room.reasons.length > 0 && (
                                                                                <div className="space-y-0.5">
                                                                                    {room.reasons.slice(0, 2).map((rs, i) => (
                                                                                        <div key={i} className="text-[10px] text-emerald-700 flex items-start gap-1 leading-snug">
                                                                                            <Check className="w-3 h-3 shrink-0 mt-0.5 text-emerald-600" />
                                                                                            <span>{rs}</span>
                                                                                        </div>
                                                                                    ))}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    </div>

                                                                    <div className="px-2.5 pb-2.5 pt-1 flex items-center gap-1.5">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => {
                                                                                setIsOpen(false);
                                                                                navigate(`/rooms/${room.id}`);
                                                                            }}
                                                                            className="flex-1 py-1.5 px-1.5 text-[10px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                                                                        >
                                                                            {dict.view_details}
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            disabled={!isAvail}
                                                                            onClick={() => {
                                                                                if (!isAvail) return;
                                                                                setIsOpen(false);
                                                                                const qs =
                                                                                    mm.check_in && mm.check_out
                                                                                        ? `?checkIn=${encodeURIComponent(mm.check_in)}&checkOut=${encodeURIComponent(mm.check_out)}`
                                                                                        : '';
                                                                                navigate(`/checkout/${room.id}${qs}`, {
                                                                                    state: { checkInDate: mm.check_in, checkOutDate: mm.check_out }
                                                                                });
                                                                            }}
                                                                            className={`flex-1 py-1.5 px-1.5 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                                                                                isAvail
                                                                                    ? 'bg-sky-600 hover:bg-sky-700 text-white active:scale-95'
                                                                                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                                                            }`}
                                                                        >
                                                                            {isAvail ? dict.book_now : dict.sold_out}
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            );
                                        })()}

                                        {/* 2B-6. THẺ LỊCH TRÌNH ĐÀ NẴNG CÁ NHÂN HÓA + 1-TAP ĐẶT DỊCH VỤ */}
                                        {msg.travel_itinerary && Array.isArray(msg.travel_itinerary.days) && msg.travel_itinerary.days.length > 0 && (() => {
                                            const itin = msg.travel_itinerary;
                                            const activeDayIdx = Math.min(itineraryDayTabs[msg.id] ?? 0, itin.days.length - 1);
                                            const activeDay = itin.days[activeDayIdx];
                                            return (
                                                <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-2.5">
                                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                                        <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                                                            <MapPin className="w-3.5 h-3.5 text-sky-600" />
                                                            <span>{itin.title}</span>
                                                        </span>
                                                        {itin.is_from_booking && (
                                                            <span className="text-[9.5px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                                                                {dict.itin_booking_badge}
                                                            </span>
                                                        )}
                                                    </div>

                                                    {/* Tabs chọn từng ngày */}
                                                    <div className="flex items-center gap-1 overflow-x-auto pb-0.5" style={{ scrollbarWidth: 'none' }}>
                                                        {itin.days.map((day, dIdx) => {
                                                            const isActive = dIdx === activeDayIdx;
                                                            return (
                                                                <button
                                                                    key={day.day_number}
                                                                    type="button"
                                                                    onClick={() => setItineraryDayTabs((prev) => ({ ...prev, [msg.id]: dIdx }))}
                                                                    className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold whitespace-nowrap transition-all cursor-pointer flex items-center gap-1 border ${
                                                                        isActive
                                                                            ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                                                                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-sky-50 hover:text-sky-700'
                                                                    }`}
                                                                >
                                                                    <span>{dict.itin_day_label(day.day_number, day.date_display)}</span>
                                                                    {day.is_weekend && (
                                                                        <span
                                                                            className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-amber-300' : 'bg-amber-500'}`}
                                                                            title="Cuối tuần có Cầu Rồng phun lửa 21:00"
                                                                        />
                                                                    )}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>

                                                    {/* Nội dung chi tiết của ngày đang chọn */}
                                                    {activeDay && (
                                                        <div className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-2.5 space-y-2">
                                                            <div className="text-[10.5px] font-bold text-sky-800 flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200/70">
                                                                <span className="truncate">{activeDay.weekday_label} • {activeDay.theme}</span>
                                                            </div>
                                                            <div className="space-y-2">
                                                                {activeDay.slots.map((slot, sIdx) => (
                                                                    <div key={sIdx} className="bg-white rounded-lg p-2 border border-slate-100 space-y-1">
                                                                        <div className="flex items-center justify-between gap-1.5">
                                                                            <span className="text-[10px] font-bold text-sky-600 font-mono">{slot.time}</span>
                                                                            {slot.highlight_badge && (
                                                                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                                                                    {slot.highlight_badge}
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                        <div className="text-[11px] font-bold text-slate-800">{slot.title}</div>
                                                                        <div className="text-[10.5px] text-slate-500 leading-snug">{slot.detail}</div>

                                                                        {slot.upsell_service && (
                                                                            <div className="mt-1.5 pt-1.5 border-t border-slate-100 flex items-center justify-between gap-2">
                                                                                <div className="min-w-0">
                                                                                    <div className="text-[10px] font-bold text-slate-800 truncate">
                                                                                        {slot.upsell_service.name}
                                                                                    </div>
                                                                                    <div className="text-[9.5px] font-semibold text-sky-700">
                                                                                        {slot.upsell_service.price_formatted}
                                                                                    </div>
                                                                                </div>
                                                                                <button
                                                                                    type="button"
                                                                                    disabled={isLoading}
                                                                                    onClick={() => {
                                                                                        const svc = slot.upsell_service;
                                                                                        if (activeStayInfo?.is_checked_in || (userId && svc.kind === 'transport')) {
                                                                                            handleSendMessage(dict.itin_book_svc_query(svc.name));
                                                                                        } else {
                                                                                            setIsOpen(false);
                                                                                            navigate(`/services?serviceId=${encodeURIComponent(svc.id)}&q=${encodeURIComponent(svc.name)}`);
                                                                                        }
                                                                                    }}
                                                                                    className="px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-[10px] font-bold whitespace-nowrap cursor-pointer active:scale-95 transition"
                                                                                >
                                                                                    {dict.itin_book_svc_btn}
                                                                                </button>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })()}

                                        {/* 2B-2. THẺ ĐỒ THẤT LẠC (LOST & FOUND) */}
                                        {msg.lost_found_info && (
                                            <div className="mt-2.5 p-2.5 rounded-xl bg-sky-50/90 border border-sky-200 text-[11px] text-slate-800 flex items-start gap-2">
                                                <PackageSearch className="w-4 h-4 text-sky-700 flex-shrink-0 mt-0.5" />
                                                <div className="min-w-0 flex-1 space-y-1">
                                                    <div className="font-bold text-sky-950">
                                                        {msg.lost_found_info.matched_items?.length > 0
                                                            ? dict.lf_found_title(msg.lost_found_info.room_number)
                                                            : dict.lf_search_title(msg.lost_found_info.room_number)}
                                                    </div>
                                                    {msg.lost_found_info.matched_items?.length > 0 ? (
                                                        msg.lost_found_info.matched_items.map((it) => (
                                                            <div key={it.tracking_code} className="text-[10.5px] text-slate-700 bg-white/80 rounded px-2 py-1 border border-sky-100">
                                                                <strong className="font-mono text-sky-800">{it.tracking_code}</strong> • {it.item_name} —{' '}
                                                                <span className="font-semibold">{it.storage_location}</span>
                                                            </div>
                                                        ))
                                                    ) : (
                                                        <div className="text-[10.5px] text-sky-800">{dict.lf_search_desc}</div>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {/* 2B-3. THẺ KIỂM TRA ĐIỀU KIỆN HỦY PHÒNG */}
                                        {msg.cancel_eligibility && (() => {
                                            const ce = msg.cancel_eligibility;
                                            const badgeTitle = !ce.can_cancel
                                                ? dict.cancel_blocked_badge(ce.booking_code)
                                                : ce.is_free_cancel_eligible
                                                ? dict.cancel_free_badge(ce.booking_code)
                                                : dict.cancel_late_badge(ce.booking_code);
                                            const tone = !ce.can_cancel
                                                ? 'bg-slate-50 border-slate-200 text-slate-800'
                                                : ce.is_free_cancel_eligible
                                                ? 'bg-emerald-50/90 border-emerald-200 text-emerald-950'
                                                : 'bg-amber-50/90 border-amber-200 text-amber-950';
                                            return (
                                                <div className={`mt-2.5 p-2.5 rounded-xl border text-[11px] flex items-start justify-between gap-2 ${tone}`}>
                                                    <div className="flex items-start gap-2 min-w-0">
                                                        <ShieldCheck className="w-4 h-4 flex-shrink-0 mt-0.5" />
                                                        <div className="min-w-0">
                                                            <div className="font-bold truncate">{badgeTitle}</div>
                                                            <div className="text-[10.5px] opacity-85">
                                                                {dict.cancel_hours_left(ce.hours_until_checkin, ce.free_hours)}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setIsOpen(false);
                                                            navigate(ce.is_group ? '/corporate-booking' : '/booking-history');
                                                        }}
                                                        className="px-2 py-1 rounded-lg bg-white/90 hover:bg-white border border-current/20 text-[10px] font-semibold whitespace-nowrap cursor-pointer active:scale-95"
                                                    >
                                                        {ce.is_group ? dict.group_mice_btn : dict.cancel_go_btn}
                                                    </button>
                                                </div>
                                            );
                                        })()}

                                        {/* 2B-4. THẺ ƯỚC TÍNH TỔNG TIỀN ĐẶT PHÒNG */}
                                        {msg.price_estimate && (() => {
                                            const pe = msg.price_estimate;
                                            const isAvail = (pe.available_count ?? 1) > 0;
                                            return (
                                                <div className="mt-2.5 p-3 rounded-xl bg-gradient-to-br from-amber-50/80 to-white border border-amber-200 text-[11px] space-y-1.5">
                                                    <div className="flex items-center gap-1.5 font-bold text-amber-950">
                                                        <Calculator className="w-3.5 h-3.5 text-amber-700 flex-shrink-0" />
                                                        <span className="truncate">{dict.est_title(pe.room_name, pe.nights)}</span>
                                                    </div>
                                                    <div className="flex items-center justify-between text-slate-600 text-[10.5px]">
                                                        <span>{dict.est_subtotal}</span>
                                                        <span className="font-semibold text-slate-800">{pe.subtotal_formatted}</span>
                                                    </div>
                                                    {pe.membership_discount_formatted && (
                                                        <div className="flex items-center justify-between text-emerald-700 text-[10.5px]">
                                                            <span>{pe.tier_name} (-{Math.round(pe.tier_percent)}%)</span>
                                                            <span className="font-semibold">-{pe.membership_discount_formatted}</span>
                                                        </div>
                                                    )}
                                                    {pe.promo_discount_formatted && (
                                                        <div className="flex items-center justify-between text-emerald-700 text-[10.5px]">
                                                            <span>Code {pe.promo_code}</span>
                                                            <span className="font-semibold">-{pe.promo_discount_formatted}</span>
                                                        </div>
                                                    )}
                                                    <div className="pt-1.5 border-t border-amber-200/80 flex items-center justify-between">
                                                        <span className="font-bold text-slate-800">{dict.est_total}</span>
                                                        <span className="font-bold text-amber-800 text-xs">{pe.final_total_formatted}</span>
                                                    </div>
                                                    {pe.room_id && isAvail && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setIsOpen(false);
                                                                const params = new URLSearchParams();
                                                                if (pe.check_in && pe.check_out) {
                                                                    params.set('checkIn', pe.check_in);
                                                                    params.set('checkOut', pe.check_out);
                                                                }
                                                                const validPromoCode =
                                                                    pe.promo_code && !pe.promo_min_unmet
                                                                        ? pe.promo_code
                                                                        : '';
                                                                if (validPromoCode) {
                                                                    params.set('promo', validPromoCode);
                                                                }
                                                                const qs = params.toString() ? `?${params.toString()}` : '';
                                                                navigate(`/checkout/${pe.room_id}${qs}`, {
                                                                    state: {
                                                                        checkInDate: pe.check_in,
                                                                        checkOutDate: pe.check_out,
                                                                        ...(validPromoCode ? { promoCode: validPromoCode } : {})
                                                                    }
                                                                });
                                                            }}
                                                            className="w-full mt-1 py-1.5 px-2.5 rounded-lg bg-gradient-to-r from-sky-600 to-blue-700 hover:from-sky-700 hover:to-blue-800 text-white text-[10.5px] font-bold cursor-pointer active:scale-95 transition-all"
                                                        >
                                                            {dict.est_book_btn}
                                                        </button>
                                                    )}
                                                </div>
                                            );
                                        })()}

                                        {/* 2C. THẺ XÁC NHẬN 2 BƯỚC (ĐẶT MÓN PHÒNG / CHUYỂN TIẾP LỄ TÂN) */}
                                        {msg.pending_action && (() => {
                                            const act = msg.pending_action;
                                            const st = actionStates[msg.id] || {};
                                            const isDone = st.status === 'done';
                                            const isActLoading = st.status === 'loading';
                                            const form = handoffForms[msg.id] || {};
                                            return (
                                                <div className="mt-3 p-3 rounded-xl bg-gradient-to-br from-emerald-50/90 to-white border border-emerald-200 shadow-xs space-y-2">
                                                    {act.type === 'create_service_request' ? (() => {
                                                        const draft = serviceOrderDrafts[msg.id] || {};
                                                        const currentQty = Math.max(
                                                            1,
                                                            Math.min(20, Number(draft.quantity ?? act.quantity ?? 1) || 1)
                                                        );
                                                        const unitPrice = Number(act.unit_price || 0);
                                                        const dynamicTotal =
                                                            unitPrice > 0
                                                                ? formatPriceByLang(unitPrice * currentQty, msgLang)
                                                                : act.total_formatted;
                                                        const currentNote = draft.note !== undefined ? draft.note : '';
                                                        const updateQty = (delta) => {
                                                            const next = Math.max(1, Math.min(20, currentQty + delta));
                                                            setServiceOrderDrafts((prev) => ({
                                                                ...prev,
                                                                [msg.id]: { ...prev[msg.id], quantity: next }
                                                            }));
                                                        };
                                                        return (
                                                            <>
                                                                <div className="flex items-center justify-between gap-2">
                                                                    <span className="text-[11px] font-bold text-emerald-900">
                                                                        {dict.svc_confirm_title(act.room_number)}
                                                                    </span>
                                                                    <span className="text-[10px] font-mono text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">
                                                                        #{act.booking_code}
                                                                    </span>
                                                                </div>
                                                                <div className="flex items-center justify-between gap-2 text-[11.5px] text-slate-700">
                                                                    <strong className="truncate">{act.service_name}</strong>
                                                                    <span className="font-bold text-emerald-700 whitespace-nowrap">
                                                                        {dynamicTotal}
                                                                    </span>
                                                                </div>
                                                                {!isDone && (
                                                                    <div className="space-y-1.5">
                                                                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                                                                            <span className="font-medium">{dict.svc_qty_label}</span>
                                                                            <div className="inline-flex items-center gap-1.5 bg-white border border-emerald-200 rounded-lg p-0.5">
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => updateQty(-1)}
                                                                                    disabled={isActLoading || currentQty <= 1}
                                                                                    className="w-9 h-9 sm:w-7 sm:h-7 rounded-md flex items-center justify-center text-emerald-800 hover:bg-emerald-50 disabled:opacity-40 cursor-pointer"
                                                                                    aria-label="Giảm số lượng"
                                                                                >
                                                                                    <Minus className="w-3.5 h-3.5" />
                                                                                </button>
                                                                                <span className="min-w-[1.75rem] text-center font-bold text-slate-800 text-xs tabular-nums">
                                                                                    {currentQty}
                                                                                </span>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => updateQty(1)}
                                                                                    disabled={isActLoading || currentQty >= 20}
                                                                                    className="w-9 h-9 sm:w-7 sm:h-7 rounded-md flex items-center justify-center text-emerald-800 hover:bg-emerald-50 disabled:opacity-40 cursor-pointer"
                                                                                    aria-label="Tăng số lượng"
                                                                                >
                                                                                    <Plus className="w-3.5 h-3.5" />
                                                                                </button>
                                                                            </div>
                                                                        </div>
                                                                        <input
                                                                            type="text"
                                                                            maxLength={200}
                                                                            disabled={isActLoading}
                                                                            placeholder={dict.svc_note_ph}
                                                                            value={currentNote}
                                                                            onChange={(e) =>
                                                                                setServiceOrderDrafts((prev) => ({
                                                                                    ...prev,
                                                                                    [msg.id]: {
                                                                                        ...prev[msg.id],
                                                                                        note: e.target.value
                                                                                    }
                                                                                }))
                                                                            }
                                                                            className="w-full px-2.5 py-1.5 text-base sm:text-[11px] rounded-lg border border-emerald-200 bg-white focus:outline-none focus:border-emerald-500"
                                                                        />
                                                                    </div>
                                                                )}
                                                                <button
                                                                    onClick={() => handleConfirmPendingAction(msg.id, act)}
                                                                    disabled={isDone || isActLoading}
                                                                    className={`w-full min-h-[38px] sm:min-h-0 py-2 sm:py-1.5 px-3 rounded-lg text-xs sm:text-[11px] font-semibold transition-all cursor-pointer ${
                                                                        isDone
                                                                            ? 'bg-emerald-100 text-emerald-800 cursor-default'
                                                                            : 'bg-emerald-600 hover:bg-emerald-700 text-white active:scale-95 disabled:opacity-60'
                                                                    }`}
                                                                >
                                                                    {isDone ? dict.svc_confirm_done : isActLoading ? dict.svc_confirm_loading : dict.svc_confirm_btn}
                                                                </button>
                                                            </>
                                                        );
                                                    })() : (
                                                        <>
                                                            <div className="text-[11px] font-bold text-slate-800">
                                                                {dict.handoff_title}
                                                            </div>
                                                            {!isDone && (
                                                                <div className="space-y-1.5">
                                                                    <input
                                                                        type="text"
                                                                        placeholder={dict.handoff_name_ph}
                                                                        value={form.name ?? act.default_name ?? ''}
                                                                        onChange={(e) => setHandoffForms((p) => ({ ...p, [msg.id]: { ...p[msg.id], name: e.target.value } }))}
                                                                        className="w-full px-2.5 py-2 sm:py-1.5 text-base sm:text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-amber-400"
                                                                    />
                                                                    <input
                                                                        type="email"
                                                                        placeholder={dict.handoff_email_ph}
                                                                        value={form.email ?? act.default_email ?? ''}
                                                                        onChange={(e) => setHandoffForms((p) => ({ ...p, [msg.id]: { ...p[msg.id], email: e.target.value } }))}
                                                                        className="w-full px-2.5 py-2 sm:py-1.5 text-base sm:text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-amber-400"
                                                                    />
                                                                    <textarea
                                                                        rows={2}
                                                                        placeholder={dict.handoff_msg_ph}
                                                                        value={form.message ?? act.suggested_message ?? ''}
                                                                        onChange={(e) => setHandoffForms((p) => ({ ...p, [msg.id]: { ...p[msg.id], message: e.target.value } }))}
                                                                        className="w-full px-2.5 py-2 sm:py-1.5 text-base sm:text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-amber-400 resize-none"
                                                                    />
                                                                </div>
                                                            )}
                                                            <button
                                                                onClick={() => handleConfirmPendingAction(msg.id, act)}
                                                                disabled={isDone || isActLoading}
                                                                className={`w-full py-1.5 px-3 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                                                                    isDone
                                                                        ? 'bg-emerald-100 text-emerald-800 cursor-default'
                                                                        : 'bg-slate-900 hover:bg-slate-800 text-amber-300 active:scale-95 disabled:opacity-60'
                                                                }`}
                                                            >
                                                                {isDone ? dict.handoff_done : isActLoading ? dict.handoff_sending : dict.handoff_btn}
                                                            </button>
                                                        </>
                                                    )}
                                                    {st.error && (
                                                        <div className="text-[10.5px] text-rose-600">{st.error}</div>
                                                    )}
                                                </div>
                                            );
                                        })()}

                                        {/* 3. GỢI Ý THẺ PHÒNG TƯƠNG TÁC KÈM DEEP-LINK NGÀY CHECK-IN / CHECK-OUT */}
                                        {hasRooms && (
                                            <div className="mt-3 pt-2.5 border-t border-amber-100/90">
                                                <div className="text-[11px] font-bold text-amber-900 mb-2 flex items-center justify-between">
                                                    <span className="flex items-center gap-1.5">
                                                        <BedDouble className="w-3.5 h-3.5 text-amber-600" />
                                                        {dict.rooms_title}
                                                    </span>
                                                    <span className="text-[10px] text-slate-400 font-normal">
                                                        {dict.swipe_hint}
                                                    </span>
                                                </div>

                                                <div
                                                    className="flex gap-2.5 overflow-x-auto pb-2.5 pt-0.5 scroll-smooth overscroll-x-contain touch-pan-x px-0.5"
                                                    style={{ scrollbarWidth: 'thin', scrollbarColor: '#cbd5e1 transparent' }}
                                                >
                                                    {msg.suggested_rooms.map((room) => {
                                                        const isAvailable = room.available_count > 0;
                                                        const cIn = room.check_in || msg.queried_dates?.check_in || '';
                                                        const cOut = room.check_out || msg.queried_dates?.check_out || '';
                                                        const dateBadge =
                                                            room.check_in_display && room.check_out_display
                                                                ? `${room.check_in_display.slice(0, 5)} ➔ ${room.check_out_display.slice(0, 5)}`
                                                                : null;

                                                        return (
                                                            <div
                                                                key={room.id}
                                                                className="w-[220px] flex-shrink-0 bg-white rounded-xl border border-amber-200/90 shadow-xs hover:shadow-md transition-all duration-200 overflow-hidden flex flex-col group"
                                                            >
                                                                <div className="relative h-28 w-full overflow-hidden bg-slate-100">
                                                                    <img
                                                                        src={room.image_url}
                                                                        alt={room.name}
                                                                        loading="lazy"
                                                                        onError={(e) => {
                                                                            e.target.onerror = null;
                                                                            e.target.src =
                                                                                'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=600&q=80';
                                                                        }}
                                                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                                                    />
                                                                    <div className="absolute top-1.5 left-1.5 flex items-center gap-1">
                                                                        {isAvailable ? (
                                                                            <span className="bg-emerald-600/90 text-white text-[9px] font-bold px-2 py-0.5 rounded-full shadow-xs backdrop-blur-xs flex items-center gap-1">
                                                                                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse"></span>
                                                                                {dict.avail_rooms(room.available_count)}
                                                                            </span>
                                                                        ) : (
                                                                            <span className="bg-rose-500/90 text-white text-[9px] font-bold px-2 py-0.5 rounded-full shadow-xs backdrop-blur-xs">
                                                                                {dict.sold_out}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    <div className="absolute top-1.5 right-1.5">
                                                                        <span className="bg-slate-900/60 text-amber-300 text-[9px] font-semibold px-1.5 py-0.5 rounded backdrop-blur-xs">
                                                                            {dict.luxury_tag}
                                                                        </span>
                                                                    </div>
                                                                    {dateBadge && (
                                                                        <div className="absolute bottom-1.5 left-1.5">
                                                                            <span className="bg-white/90 text-slate-800 border border-slate-200 text-[9px] font-semibold px-1.5 py-0.5 rounded shadow-2xs inline-flex items-center gap-1">
                                                                                <Calendar className="w-2.5 h-2.5 text-slate-500" />
                                                                                <span>{dateBadge}</span>
                                                                            </span>
                                                                        </div>
                                                                    )}
                                                                </div>

                                                                <div className="p-2.5 flex-1 flex flex-col justify-between">
                                                                    <div>
                                                                        <h4 className="font-bold text-slate-800 text-xs truncate" title={room.name}>
                                                                            {room.name}
                                                                        </h4>
                                                                        <p className="text-[10px] text-slate-500 mt-0.5 truncate flex items-center gap-1">
                                                                            <BedDouble className="w-3 h-3 text-amber-600 flex-shrink-0" />
                                                                            <span>{dict.max_guests(room.bed_type, room.capacity)}</span>
                                                                        </p>
                                                                        <div className="mt-1.5 flex flex-col">
                                                                            <span className="text-[10px] text-slate-400">{dict.price_from}</span>
                                                                            <span className="text-xs font-bold text-amber-700 leading-tight">
                                                                                {room.price_formatted}
                                                                                <span className="text-[9px] font-normal text-slate-500">{dict.per_night}</span>
                                                                            </span>
                                                                        </div>
                                                                    </div>

                                                                    <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center gap-1.5">
                                                                        <button
                                                                            onClick={() => {
                                                                                setIsOpen(false);
                                                                                navigate(`/rooms/${room.id}`);
                                                                            }}
                                                                            className="flex-1 min-h-[36px] sm:min-h-0 py-2 sm:py-1.5 px-1 text-[11px] sm:text-[10px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors text-center cursor-pointer flex items-center justify-center gap-1 active:scale-95"
                                                                            title="Xem chi tiết hạng phòng"
                                                                        >
                                                                            <Eye className="w-3 h-3 text-slate-500" />
                                                                            {dict.view_details}
                                                                        </button>

                                                                        <button
                                                                            onClick={() => {
                                                                                if (isAvailable) {
                                                                                    setIsOpen(false);
                                                                                    const queryStr =
                                                                                        cIn && cOut
                                                                                            ? `?checkIn=${encodeURIComponent(cIn)}&checkOut=${encodeURIComponent(cOut)}`
                                                                                            : '';
                                                                                    navigate(`/checkout/${room.id}${queryStr}`, {
                                                                                        state: {
                                                                                            checkInDate: cIn,
                                                                                            checkOutDate: cOut
                                                                                        }
                                                                                    });
                                                                                }
                                                                            }}
                                                                            disabled={!isAvailable}
                                                                            className={`flex-1 min-h-[36px] sm:min-h-0 py-2 sm:py-1.5 px-1 text-[11px] sm:text-[10px] font-bold rounded-lg transition-all text-center cursor-pointer flex items-center justify-center gap-1 ${
                                                                                isAvailable
                                                                                    ? 'bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 text-white shadow-xs active:scale-95'
                                                                                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                                                            }`}
                                                                            title={isAvailable ? 'Đặt phòng này ngay' : 'Phòng hiện đã kín'}
                                                                        >
                                                                            <CalendarCheck className="w-3 h-3" />
                                                                            {dict.book_now}
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}

                                        {/* 4. GỢI Ý THẺ DỊCH VỤ TƯƠNG TÁC (INTERACTIVE SERVICE CARDS) */}
                                        {hasServices && (
                                            <div className="mt-3 pt-2.5 border-t border-amber-100/90">
                                                <div className="text-[11px] font-bold text-amber-900 mb-2 flex items-center justify-between">
                                                    <span className="flex items-center gap-1.5">
                                                        <Utensils className="w-3.5 h-3.5 text-amber-600" />
                                                        {dict.services_title}
                                                    </span>
                                                    <span className="text-[10px] text-slate-400 font-normal">
                                                        {dict.swipe_hint}
                                                    </span>
                                                </div>

                                                <div
                                                    className="flex gap-2.5 overflow-x-auto pb-2.5 pt-0.5 scroll-smooth overscroll-x-contain touch-pan-x px-0.5"
                                                    style={{ scrollbarWidth: 'thin', scrollbarColor: '#cbd5e1 transparent' }}
                                                >
                                                    {msg.suggested_services.map((srv) => (
                                                        <div
                                                            key={srv.id}
                                                            className="w-[205px] flex-shrink-0 bg-white rounded-xl border border-amber-200/90 shadow-xs hover:shadow-md transition-all duration-200 overflow-hidden flex flex-col group"
                                                        >
                                                            <div className="relative h-24 w-full bg-slate-100 overflow-hidden">
                                                                <img
                                                                    src={srv.image_url}
                                                                    alt={srv.name}
                                                                    loading="lazy"
                                                                    onError={(e) => {
                                                                        e.target.onerror = null;
                                                                        e.target.src =
                                                                            'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=600&q=80';
                                                                    }}
                                                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                                                />
                                                                <div className="absolute top-1.5 left-1.5">
                                                                    <span className="bg-amber-100/95 text-amber-800 border border-amber-300 text-[9px] font-semibold px-1.5 py-0.5 rounded shadow-xs">
                                                                        {srv.category}
                                                                    </span>
                                                                </div>
                                                            </div>

                                                            <div className="p-2.5 flex-1 flex flex-col justify-between">
                                                                <div>
                                                                    <h4 className="font-bold text-slate-800 text-xs truncate" title={srv.name}>
                                                                        {srv.name}
                                                                    </h4>
                                                                    {srv.duration && (
                                                                        <div className="inline-flex items-center gap-1 mt-0.5 text-[9.5px] font-medium text-sky-700 bg-sky-50 border border-sky-200/70 px-1.5 py-0.2 rounded">
                                                                            <Clock className="w-2.5 h-2.5 flex-shrink-0" />
                                                                            <span className="truncate">{srv.duration}</span>
                                                                        </div>
                                                                    )}
                                                                    {srv.description && (
                                                                        <p className="text-[10px] text-slate-500 mt-0.5 line-clamp-1">
                                                                            {srv.description}
                                                                        </p>
                                                                    )}
                                                                    <div className="mt-1.5 flex flex-col">
                                                                        <span className="text-[10px] text-slate-400">{dict.service_price}</span>
                                                                        <span className="text-xs font-bold text-amber-700 leading-tight">
                                                                            {srv.price_formatted}
                                                                        </span>
                                                                    </div>
                                                                </div>

                                                                <button
                                                                    onClick={() => {
                                                                        setIsOpen(false);
                                                                        navigate(
                                                                            `/services?serviceId=${encodeURIComponent(srv.id)}&q=${encodeURIComponent(srv.name)}`,
                                                                            {
                                                                                state: {
                                                                                    serviceId: srv.id,
                                                                                    serviceName: srv.name
                                                                                }
                                                                            }
                                                                        );
                                                                    }}
                                                                    className="w-full mt-2.5 min-h-[36px] sm:min-h-0 py-2 sm:py-1.5 px-2 text-[11px] sm:text-[10px] font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300/80 rounded-lg transition-colors text-center cursor-pointer flex items-center justify-center gap-1 active:scale-95"
                                                                    title="Xem thực đơn và gửi yêu cầu dịch vụ"
                                                                >
                                                                    <Utensils className="w-3 h-3 text-amber-700" />
                                                                    {dict.view_menu_order}
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {/* Footer tin nhắn */}
                                        <div
                                            className={`text-[10px] mt-2 flex items-center justify-between gap-1 pt-1.5 border-t ${
                                                isBot ? 'text-slate-400 border-slate-100' : 'text-sky-100/90 border-sky-400/30'
                                            }`}
                                        >
                                            {isBot ? (
                                                <div className="flex items-center flex-wrap gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleSpeakMessage(msg)}
                                                        className={`min-h-[32px] sm:min-h-0 flex items-center gap-1.5 px-2.5 sm:px-2 py-1 sm:py-0.5 rounded-full text-[11px] sm:text-[10px] font-medium transition-all cursor-pointer ${
                                                            speakingMsgId === msg.id
                                                                ? 'bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs'
                                                                : 'text-slate-500 hover:text-amber-800 hover:bg-amber-50/80 border border-slate-200/60 hover:border-amber-300'
                                                        }`}
                                                        title={speakingMsgId === msg.id ? dict.stop_speak : dict.speak_btn}
                                                    >
                                                        {speakingMsgId === msg.id ? (
                                                            <>
                                                                <VolumeX className="w-3.5 h-3.5 sm:w-3 sm:h-3 text-amber-700" />
                                                                <span className="font-semibold text-amber-900">{dict.stop_speak}</span>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <Volume2 className="w-3.5 h-3.5 sm:w-3 sm:h-3 text-slate-500" />
                                                                <span>{dict.speak_btn}</span>
                                                            </>
                                                        )}
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={() => handleCopyMessage(msg)}
                                                        className={`min-h-[32px] sm:min-h-0 flex items-center gap-1 px-2.5 sm:px-2 py-1 sm:py-0.5 rounded-full text-[11px] sm:text-[10px] font-medium transition-all cursor-pointer ${
                                                            copiedMsgId === msg.id
                                                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-300 shadow-2xs font-semibold'
                                                                : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100 border border-slate-200/60'
                                                        }`}
                                                        title={copiedMsgId === msg.id ? dict.copied_btn : dict.copy_btn}
                                                        aria-label={copiedMsgId === msg.id ? dict.copied_btn : dict.copy_btn}
                                                    >
                                                        {copiedMsgId === msg.id ? (
                                                            <>
                                                                <Check className="w-3.5 h-3.5 sm:w-3 sm:h-3 text-emerald-600" />
                                                                <span>{dict.copied_btn}</span>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <Copy className="w-3.5 h-3.5 sm:w-3 sm:h-3 text-slate-400" />
                                                                <span>{dict.copy_btn}</span>
                                                            </>
                                                        )}
                                                    </button>

                                                    {msg.interaction_id && (
                                                        <div className="flex items-center gap-1 sm:gap-0.5 ml-0.5">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleFeedback(msg.id, msg.interaction_id, 'helpful')}
                                                                className={`w-8 h-8 sm:w-6 sm:h-6 rounded-full flex items-center justify-center transition-all cursor-pointer border ${
                                                                    msg.user_feedback === 'helpful'
                                                                        ? 'bg-emerald-50 text-emerald-600 border-emerald-300'
                                                                        : 'text-slate-400 hover:text-emerald-600 hover:bg-emerald-50/70 border-transparent hover:border-emerald-200'
                                                                }`}
                                                                title={dict.feedback_helpful}
                                                                aria-label={dict.feedback_helpful}
                                                            >
                                                                <ThumbsUp className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleFeedback(msg.id, msg.interaction_id, 'unhelpful')}
                                                                className={`w-8 h-8 sm:w-6 sm:h-6 rounded-full flex items-center justify-center transition-all cursor-pointer border ${
                                                                    msg.user_feedback === 'unhelpful'
                                                                        ? 'bg-rose-50 text-rose-600 border-rose-300'
                                                                        : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50/70 border-transparent hover:border-rose-200'
                                                                }`}
                                                                title={dict.feedback_unhelpful}
                                                                aria-label={dict.feedback_unhelpful}
                                                            >
                                                                <ThumbsDown className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => handleCopyMessage(msg)}
                                                    className={`min-h-[32px] sm:min-h-0 flex items-center gap-1 px-2.5 sm:px-2 py-1 sm:py-0.5 rounded-full text-[11px] sm:text-[10px] font-medium transition-all cursor-pointer ${
                                                        copiedMsgId === msg.id
                                                            ? 'bg-sky-200/40 text-white font-semibold'
                                                            : 'text-sky-100/80 hover:text-white hover:bg-white/10'
                                                    }`}
                                                    title={copiedMsgId === msg.id ? dict.copied_btn : dict.copy_btn}
                                                    aria-label={copiedMsgId === msg.id ? dict.copied_btn : dict.copy_btn}
                                                >
                                                    {copiedMsgId === msg.id ? (
                                                        <>
                                                            <Check className="w-3 h-3 text-emerald-200" />
                                                            <span>{dict.copied_btn}</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Copy className="w-3 h-3 text-sky-200" />
                                                            <span>{dict.copy_btn}</span>
                                                        </>
                                                    )}
                                                </button>
                                            )}
                                            <span>{msg.time}</span>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}

                        {/* Hiệu ứng đang soạn tin nhắn (Typing indicator) */}
                        {isLoading && (
                            <div className="flex items-start gap-2.5">
                                <div className="w-7 h-7 rounded-full bg-sky-50 border border-sky-200 text-sky-600 flex-shrink-0 flex items-center justify-center text-xs shadow-2xs mt-0.5">
                                    <Bot className="w-4 h-4" />
                                </div>
                                <div className="bg-white border border-slate-200 rounded-2xl rounded-tl-xs px-4 py-3 shadow-xs">
                                    <div className="flex items-center gap-1.5">
                                        <span className="w-2 h-2 rounded-full bg-sky-500 animate-bounce" style={{ animationDelay: '0ms' }} />
                                        <span className="w-2 h-2 rounded-full bg-sky-500 animate-bounce" style={{ animationDelay: '150ms' }} />
                                        <span className="w-2 h-2 rounded-full bg-sky-500 animate-bounce" style={{ animationDelay: '300ms' }} />
                                        <span className="text-xs text-slate-500 ml-2 italic">{currentDict.typing_indicator}</span>
                                    </div>
                                </div>
                            </div>
                        )}

                        <div ref={messagesEndRef} />
                    </div>

                    {/* D. DẢI GỢI Ý NHANH CỐ ĐỊNH TRÊN KHUNG NHẬP (TÔNG SÁNG DỊU MẮT) */}
                    {messages.length > 1 && (
                        <div
                            className="px-3 py-1.5 bg-slate-50/90 border-t border-slate-200/80 flex items-center gap-1.5 overflow-x-auto select-none"
                            style={{ scrollbarWidth: 'none' }}
                        >
                            {currentChips.map((chip) => {
                                const ChipIcon = chip.icon || Sparkles;
                                return (
                                    <button
                                        key={`bar-${chip.id}`}
                                        type="button"
                                        disabled={isLoading}
                                        onClick={() => handleSendMessage(chip.query)}
                                        className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-white hover:bg-sky-50 text-slate-700 hover:text-sky-700 border border-sky-200/80 whitespace-nowrap transition-all cursor-pointer active:scale-95 disabled:opacity-50 flex-shrink-0"
                                    >
                                        <ChipIcon className="w-3 h-3 text-sky-600" />
                                        <span>{chip.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {/* BANNER THU ÂM GIỌNG NÓI (VOICE AI LISTENING) */}
                    {isListening && (
                        <div className="px-3 py-2 bg-gradient-to-r from-rose-50 via-amber-50 to-rose-50 border-t border-rose-200 flex items-center justify-between text-xs text-rose-700 font-medium">
                            <div className="flex items-center gap-2">
                                <span className="relative flex h-2.5 w-2.5">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-600"></span>
                                </span>
                                <span className="text-[11px] font-semibold text-rose-800">{currentDict.voice_listening}</span>
                            </div>
                            <button
                                type="button"
                                onClick={toggleVoiceInput}
                                className="text-[10px] text-rose-700 hover:text-rose-900 bg-white/90 hover:bg-white px-2 py-0.5 rounded-full border border-rose-300 font-semibold transition cursor-pointer shadow-2xs"
                            >
                                {currentDict.voice_stop}
                            </button>
                        </div>
                    )}

                    {voiceError && (
                        <div className="px-3 py-1.5 bg-rose-50 border-t border-rose-200 text-rose-600 text-[11px] flex items-center gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                            <span>{voiceError}</span>
                        </div>
                    )}

                    {imageError && (
                        <div className="px-3 py-1.5 bg-rose-50 border-t border-rose-200 text-rose-600 text-[11px] flex items-center justify-between gap-1.5">
                            <span className="flex items-center gap-1.5">
                                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                                <span>{imageError}</span>
                            </span>
                            <button
                                type="button"
                                onClick={() => setImageError('')}
                                className="text-rose-500 hover:text-rose-700 cursor-pointer"
                                aria-label="Đóng thông báo lỗi ảnh"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    )}

                    {/* PREVIEW ẢNH HIỆN TRƯỜNG ĐÍNH KÈM (AI VISION / BÁO SỰ CỐ) */}
                    {pendingImage && (
                        <div className="px-3 py-2 bg-sky-50/80 border-t border-sky-200/80 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <img
                                    src={pendingImage.dataUrl}
                                    alt={pendingImage.name}
                                    className="w-10 h-10 rounded-lg object-cover border border-sky-200 shrink-0"
                                />
                                <div className="min-w-0">
                                    <div className="text-[11px] font-bold text-slate-800 truncate">{pendingImage.name}</div>
                                    <div className="text-[10px] text-sky-700 font-medium">
                                        {currentDict.photo_ready_hint}
                                    </div>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setPendingImage(null)}
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-white transition cursor-pointer shrink-0"
                                title="Xóa ảnh đính kèm"
                                aria-label="Xóa ảnh đính kèm"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    )}

                    {/* E. KHUNG NHẬP CÂU HỎI (INPUT AREA) */}
                    <div
                        className="p-3 bg-white border-t border-slate-200"
                        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0.75rem))' }}
                    >
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={handleSelectChatImage}
                            className="hidden"
                        />
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                handleSendMessage();
                            }}
                            className="flex items-center gap-1.5"
                        >
                            {/* Nút đính kèm ảnh chụp sự cố / đồ vật (AI Vision) */}
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={isLoading}
                                className={`w-10 h-10 sm:w-9 sm:h-9 shrink-0 rounded-xl font-medium transition-all duration-200 cursor-pointer flex items-center justify-center ${
                                    pendingImage
                                        ? 'bg-sky-600 text-white shadow-xs'
                                        : 'bg-slate-50 hover:bg-sky-50 text-slate-600 hover:text-sky-700 border border-slate-200 hover:border-sky-200 active:scale-95'
                                }`}
                                title="Đính kèm ảnh chụp sự cố / đồ thất lạc (AI Vision)"
                                aria-label="Đính kèm ảnh"
                            >
                                <ImagePlus className="w-4 h-4" />
                            </button>

                            <input
                                ref={inputRef}
                                type="text"
                                value={inputValue}
                                onChange={(e) => setInputValue(e.target.value)}
                                onKeyDown={handleKeyDown}
                                placeholder={currentDict.input_placeholder}
                                disabled={isLoading}
                                className="flex-1 min-w-0 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-base sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600 focus:bg-white transition-all disabled:opacity-50"
                            />

                            {/* Nút Micro thu âm câu hỏi bằng giọng nói (Voice AI) */}
                            <button
                                id="btn-voice-input"
                                type="button"
                                onClick={toggleVoiceInput}
                                disabled={isLoading}
                                className={`w-10 h-10 sm:w-9 sm:h-9 shrink-0 rounded-xl font-medium transition-all duration-200 cursor-pointer flex items-center justify-center relative ${
                                    isListening
                                        ? 'bg-rose-500 hover:bg-rose-600 text-white shadow-md shadow-rose-500/30 ring-2 ring-rose-400 ring-offset-1 animate-pulse'
                                        : 'bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200/80 shadow-2xs hover:shadow-xs active:scale-95'
                                }`}
                                title={isListening ? currentDict.voice_stop : 'Bấm để nói câu hỏi bằng Micro (Voice AI)'}
                                aria-label="Nói câu hỏi bằng Micro"
                            >
                                {isListening ? (
                                    <MicOff className="w-4 h-4 text-white" />
                                ) : (
                                    <Mic className="w-4 h-4 text-sky-700" />
                                )}
                            </button>

                            <button
                                type="submit"
                                disabled={(!inputValue.trim() && !pendingImage) || isLoading}
                                className={`w-10 h-10 sm:w-9 sm:h-9 shrink-0 rounded-xl font-medium transition-all duration-200 cursor-pointer flex items-center justify-center ${
                                    (inputValue.trim() || pendingImage) && !isLoading
                                        ? 'bg-gradient-to-r from-sky-600 to-blue-700 hover:from-sky-700 hover:to-blue-800 text-white shadow-xs active:scale-95 border border-sky-500'
                                        : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                }`}
                                title="Gửi tin nhắn"
                                aria-label="Gửi tin nhắn cho Trợ lý AI"
                            >
                                <Send className="w-4 h-4" />
                            </button>
                        </form>

                        <div className="flex items-center justify-between text-[10px] text-slate-400 mt-1.5 px-1">
                            <span>{currentDict.enter_to_send}</span>
                            <span className="flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                {currentDict.instant_response}
                            </span>
                        </div>
                    </div>
                </div>
            )}
        </aside>
    );
}
