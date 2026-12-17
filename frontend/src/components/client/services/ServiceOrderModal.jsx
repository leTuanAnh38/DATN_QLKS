import React from 'react';
import {
    BellRing,
    X,
    BedDouble,
    Check,
    Minus,
    Plus,
    Zap,
    Clock,
    Loader2,
    Car,
    Plane,
    MapPin,
    Users
} from 'lucide-react';
import { formatDateTimeToInput } from '../../../utils/formatters';

export default function ServiceOrderModal({
    selectedItem,
    onClose,
    onSubmit,
    isSubmitting = false,
    activeBookings = [],
    transportBookings = [],
    isTransport = false,
    selectedBookingId,
    setSelectedBookingId,
    quantity = 1,
    setQuantity,
    deliveryMode = 'now',
    setDeliveryMode,
    scheduledDateTime = '',
    setScheduledDateTime,
    tripType = 'pickup',
    setTripType,
    flightCode = '',
    setFlightCode,
    pickupLocation = '',
    setPickupLocation,
    passengers = 2,
    setPassengers,
    luggage = '',
    setLuggage,
    note = '',
    setNote,
    formatToLocalDateTimeString = formatDateTimeToInput
}) {
    if (!selectedItem) return null;

    const selectableBookings = isTransport ? transportBookings : activeBookings;
    const selectedBookingObj = selectableBookings.find(
        (b) => String(b.id) === String(selectedBookingId) || b.booking_code === selectedBookingId
    );
    const isUpcomingSelected = Boolean(selectedBookingObj?.is_upcoming);

    return (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
            {/* Backdrop dismiss */}
            <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

            <div
                className="relative bg-white rounded-t-3xl sm:rounded-3xl max-w-lg w-full max-h-[92dvh] sm:max-h-[88dvh] shadow-2xl border border-slate-100 overflow-hidden flex flex-col animate-scale-up z-10"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Modal Header */}
                <div className="px-3.5 py-2.5 sm:px-6 sm:py-4.5 bg-white text-slate-900 flex items-center justify-between border-b border-slate-100 shrink-0">
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                        <div className={`w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl flex items-center justify-center border shadow-xs shrink-0 ${
                            isTransport
                                ? 'bg-sky-500/10 text-sky-600 border-sky-200/70'
                                : 'bg-amber-500/10 text-amber-600 border-amber-200/60'
                        }`}>
                            {isTransport ? (
                                <Car className="w-4 h-4 sm:w-5 sm:h-5 text-sky-600" />
                            ) : (
                                <BellRing className="w-4 h-4 sm:w-5 sm:h-5 text-amber-600" />
                            )}
                        </div>
                        <div className="min-w-0">
                            <h3 className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                                {isTransport ? 'Đặt Xe Đưa Đón Sân Bay / Ga' : 'Yêu Cầu Dịch Vụ Tại Phòng'}
                            </h3>
                            <span className={`hidden sm:block text-[10px] font-medium tracking-wide ${
                                isTransport ? 'text-sky-700' : 'text-amber-700'
                            }`}>
                                {isTransport ? 'Airport Shuttle & Private Transfer' : 'In-Room Dining & Concierge Service'}
                            </span>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isSubmitting}
                        className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition cursor-pointer disabled:opacity-50 shrink-0"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Form wrapping Tier 2 & Tier 3 */}
                <form onSubmit={onSubmit} className="flex-1 flex flex-col min-h-0 overflow-hidden">
                    {/* Modal Body (Scrollable Tier 2) */}
                    <div className="flex-1 overflow-y-auto overscroll-contain p-3.5 sm:p-6 space-y-3.5 sm:space-y-5">
                        {/* Preview Item đã chọn */}
                        <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 flex items-center gap-3.5 shadow-2xs">
                            <img
                                src={
                                    selectedItem.display_image ||
                                    selectedItem.image_url ||
                                    'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=700&q=80'
                                }
                                alt={selectedItem.name}
                                className="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                                <span className={`text-[10px] font-bold uppercase tracking-wider block ${isTransport ? 'text-sky-700' : 'text-amber-700'}`}>
                                    {selectedItem.category_name}
                                </span>
                                <h4 className="font-bold text-slate-900 text-xs truncate">
                                    {selectedItem.name}
                                </h4>
                                {selectedItem.description && (
                                    <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5 leading-snug">
                                        {selectedItem.description}
                                    </p>
                                )}
                                <div className="text-xs font-black text-rose-600 mt-1">
                                    {Number(selectedItem.price).toLocaleString('vi-VN')} VND
                                    <span className="text-[10px] font-normal text-slate-400 ml-1">
                                        {isTransport ? '/ chuyến' : '/ lần'}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* HÀNG 1: CHỌN PHÒNG / MÃ BOOKING */}
                        <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                {isTransport ? 'Áp dụng cho Đơn đặt phòng' : 'Giao đến Phòng / Mã Đặt phòng'}{' '}
                                <span className="text-rose-500">*</span>
                            </label>
                            {selectableBookings.length > 0 ? (
                                <>
                                    <select
                                        value={selectedBookingId}
                                        onChange={(e) => setSelectedBookingId(e.target.value)}
                                        required
                                        className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 shadow-2xs"
                                    >
                                        {selectableBookings.map((b) => (
                                            <option key={b.id} value={b.id}>
                                                {b.display_label}
                                            </option>
                                        ))}
                                    </select>
                                    <span className="text-[10px] text-emerald-600 mt-1 flex items-center gap-1 font-medium">
                                        <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                                        {isTransport
                                            ? isUpcomingSelected
                                                ? 'Hỗ trợ đặt xe đón sân bay trước khi nhận phòng (Check-in).'
                                                : 'Đã sẵn sàng điều phối xe đưa đón cho đơn lưu trú của quý khách.'
                                            : 'Đang phục vụ tận phòng cho đơn lưu trú của quý khách.'}
                                    </span>
                                </>
                            ) : (
                                <div className="space-y-2.5">
                                    <div className={`p-3.5 rounded-2xl text-xs flex items-start gap-2.5 border ${
                                        isTransport
                                            ? 'bg-sky-50/80 border-sky-200/80 text-sky-950'
                                            : 'bg-amber-50/70 border-amber-200/80 text-amber-950'
                                    }`}>
                                        {isTransport ? (
                                            <Car className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
                                        ) : (
                                            <BedDouble className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                                        )}
                                        <div className="space-y-0.5">
                                            <p className={`font-bold ${isTransport ? 'text-sky-900' : 'text-amber-900'}`}>
                                                {isTransport
                                                    ? 'Nhập Mã đặt phòng đã xác nhận / đã thanh toán'
                                                    : 'Dành cho Khách lưu trú & Khách theo đoàn'}
                                            </p>
                                            <p className={`text-[11px] leading-relaxed ${isTransport ? 'text-sky-800' : 'text-amber-800'}`}>
                                                {isTransport ? (
                                                    <>Quý khách có thể đặt xe đón sân bay <strong>trước khi nhận phòng</strong> bằng cách nhập <strong>Mã Đặt phòng (VD: BK-02DE4E)</strong> đã thanh toán hoặc đã được xác nhận.</>
                                                ) : (
                                                    <>Quý khách vui lòng nhập <strong>Mã Đặt phòng (Mã Booking)</strong> in trên bìa thẻ phòng (Keycard) hoặc phiếu nhận phòng của bạn để hệ thống phục vụ trực tiếp tới phòng.</>
                                                )}
                                            </p>
                                        </div>
                                    </div>
                                    <input
                                        type="text"
                                        value={selectedBookingId}
                                        onChange={(e) => setSelectedBookingId(e.target.value.toUpperCase())}
                                        placeholder="Nhập Mã Booking (VD: BK-02DE4E)"
                                        required
                                        className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-xs font-bold text-slate-800 placeholder:text-xs placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 uppercase tracking-wider shadow-2xs"
                                    />
                                </div>
                            )}
                            <span className="text-[10px] text-slate-400 mt-1 block">
                                Chi phí dịch vụ sẽ được tính trực tiếp vào hóa đơn của phòng khi Check-out.
                            </span>
                        </div>

                        {/* KHỐI CHUYÊN BIỆT CHO XE ĐƯA ĐÓN: CHIỀU ĐI, CHUYẾN BAY, ĐIỂM ĐÓN, SỐ KHÁCH */}
                        {isTransport && (
                            <div className="p-3.5 sm:p-4 rounded-2xl bg-sky-50/70 border border-sky-200/80 space-y-3">
                                <div className="flex items-center gap-1.5 text-xs font-bold text-sky-950">
                                    <Plane className="w-4 h-4 text-sky-600 shrink-0" />
                                    <span>Thông tin Lịch trình Chuyến xe</span>
                                </div>

                                {/* Chiều di chuyển */}
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                                        Chiều đưa đón <span className="text-rose-500">*</span>
                                    </label>
                                    <div className="grid grid-cols-3 gap-1.5">
                                        {[
                                            { key: 'pickup', shortLabel: 'Đón về KS', label: 'Đón Sân bay → KS', loc: 'Sân bay Quốc tế Đà Nẵng' },
                                            { key: 'dropoff', shortLabel: 'Tiễn ra SB', label: 'Tiễn KS → Sân bay', loc: 'Sảnh Khách sạn TA Đà Nẵng' },
                                            { key: 'round_trip', shortLabel: 'Khứ hồi', label: 'Khứ hồi 2 chiều', loc: 'Sân bay Quốc tế Đà Nẵng' }
                                        ].map((opt) => (
                                            <button
                                                key={opt.key}
                                                type="button"
                                                onClick={() => {
                                                    setTripType && setTripType(opt.key);
                                                    if (setPickupLocation && (!pickupLocation || pickupLocation === 'Sân bay Quốc tế Đà Nẵng' || pickupLocation === 'Sảnh Khách sạn TA Đà Nẵng')) {
                                                        setPickupLocation(opt.loc);
                                                    }
                                                }}
                                                className={`min-h-[40px] sm:min-h-0 px-2 sm:px-2.5 py-2 rounded-xl border text-[11px] font-bold transition cursor-pointer text-center leading-tight ${
                                                    tripType === opt.key
                                                        ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                                                        : 'bg-white text-slate-700 border-sky-200 hover:bg-sky-100/60'
                                                }`}
                                            >
                                                <span className="sm:hidden">{opt.shortLabel}</span>
                                                <span className="hidden sm:inline">{opt.label}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                            Mã chuyến bay / Mã tàu
                                        </label>
                                        <input
                                            type="text"
                                            value={flightCode}
                                            onChange={(e) => setFlightCode && setFlightCode(e.target.value.toUpperCase())}
                                            placeholder="VD: VN123, VJ620..."
                                            className="w-full min-h-[42px] sm:min-h-0 px-3 py-2 bg-white border border-sky-200 rounded-xl text-base sm:text-xs font-mono font-bold text-slate-900 uppercase focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                            Số hành khách &amp; Hành lý
                                        </label>
                                        <div className="grid grid-cols-2 gap-1.5">
                                            <div className="relative">
                                                <Users className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                                <input
                                                    type="number"
                                                    inputMode="numeric"
                                                    min="1"
                                                    max="45"
                                                    value={passengers}
                                                    onChange={(e) => setPassengers && setPassengers(Math.max(1, Number(e.target.value) || 1))}
                                                    className="w-full min-h-[42px] sm:min-h-0 pl-8 pr-2 py-2 bg-white border border-sky-200 rounded-xl text-base sm:text-xs font-bold text-slate-800 focus:outline-none focus:border-sky-500"
                                                    title="Số hành khách"
                                                />
                                            </div>
                                            <input
                                                type="text"
                                                value={luggage}
                                                onChange={(e) => setLuggage && setLuggage(e.target.value)}
                                                placeholder="VD: 2 vali"
                                                className="w-full min-h-[42px] sm:min-h-0 px-2.5 py-2 bg-white border border-sky-200 rounded-xl text-base sm:text-xs text-slate-800 focus:outline-none focus:border-sky-500"
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                        Điểm đón / Cổng đón <span className="text-rose-500">*</span>
                                    </label>
                                    <div className="relative">
                                        <MapPin className="w-3.5 h-3.5 text-sky-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                        <input
                                            type="text"
                                            value={pickupLocation}
                                            onChange={(e) => setPickupLocation && setPickupLocation(e.target.value)}
                                            placeholder="VD: Cổng đến Quốc nội - Sân bay Đà Nẵng"
                                            required
                                            className="w-full min-h-[42px] sm:min-h-0 pl-8 pr-3 py-2 bg-white border border-sky-200 rounded-xl text-base sm:text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                                        />
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* HÀNG 2: CHỌN SỐ LƯỢNG (QUANTITY) & TẠM TÍNH */}
                        <div className="flex items-center justify-between gap-2 bg-slate-50 p-3 sm:p-4 rounded-2xl border border-slate-200/80">
                            <div className="shrink-0">
                                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                    {isTransport ? 'Số chuyến / xe:' : 'Số lượng:'}
                                </label>
                                <div className="inline-flex items-center border border-slate-200 rounded-xl bg-white overflow-hidden shadow-2xs">
                                    <button
                                        type="button"
                                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                                        className="px-3 py-2 text-slate-600 hover:bg-slate-100 font-bold transition flex items-center justify-center cursor-pointer"
                                    >
                                        <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <span className="px-3.5 sm:px-4 py-1.5 text-xs font-bold text-slate-900 border-x border-slate-200 tabular-nums">
                                        {quantity}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setQuantity((q) => Math.min(99, q + 1))}
                                        className="px-3 py-2 text-slate-600 hover:bg-slate-100 font-bold transition flex items-center justify-center cursor-pointer"
                                    >
                                        <Plus className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            </div>

                            <div className="text-right min-w-0">
                                <span className="text-[10px] text-slate-400 block font-medium">
                                    Tổng tiền dịch vụ:
                                </span>
                                <div className="text-base sm:text-lg font-black text-rose-600 tracking-tight whitespace-nowrap tabular-nums">
                                    {(Number(selectedItem.price) * quantity).toLocaleString('vi-VN')}
                                    <span className="text-xs font-normal text-slate-400 ml-1">VND</span>
                                </div>
                            </div>
                        </div>

                        {/* HÀNG 3: THỜI GIAN PHỤC VỤ / GIỜ ĐÓN XE */}
                        <div>
                            <label className="text-xs font-bold text-slate-700 mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                                <span>{isTransport ? 'Thời điểm xe đón dự kiến' : 'Thời gian phục vụ'}</span>
                                {deliveryMode === 'scheduled' && scheduledDateTime && (
                                    <span className="text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200 whitespace-nowrap shrink-0">
                                        {isTransport ? 'Giờ đón:' : 'Hẹn giao:'}{' '}
                                        {new Date(scheduledDateTime).toLocaleTimeString('vi-VN', {
                                            hour: '2-digit',
                                            minute: '2-digit'
                                        })}{' '}
                                        - {new Date(scheduledDateTime).toLocaleDateString('vi-VN')}
                                    </span>
                                )}
                            </label>

                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setDeliveryMode('now');
                                        setScheduledDateTime('');
                                    }}
                                    className={`p-2.5 rounded-xl border text-left transition flex items-center gap-2 cursor-pointer ${
                                        deliveryMode === 'now'
                                            ? 'bg-amber-50/90 border-amber-400 text-amber-950 font-bold ring-1 ring-amber-300'
                                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                    }`}
                                >
                                    <div
                                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                            deliveryMode === 'now'
                                                ? 'bg-gradient-to-r from-sky-600 to-blue-700 text-white'
                                                : 'bg-slate-100 text-slate-500'
                                        }`}
                                    >
                                        <Zap className="w-3.5 h-3.5" />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="text-xs font-bold leading-tight">
                                            {isTransport ? 'Cần xe ngay' : 'Giao ngay'}
                                        </div>
                                        <div className="hidden sm:block text-[10px] text-slate-400 font-normal">
                                            {isTransport ? 'Điều phối xe xuất phát sớm nhất' : 'Bếp làm luôn khi nhận đơn'}
                                        </div>
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => {
                                        setDeliveryMode('scheduled');
                                        if (!scheduledDateTime) {
                                            const d = new Date(Date.now() + (isTransport ? 60 : 30) * 60 * 1000);
                                            setScheduledDateTime(formatToLocalDateTimeString(d));
                                        }
                                    }}
                                    className={`p-2.5 rounded-xl border text-left transition flex items-center gap-2 cursor-pointer ${
                                        deliveryMode === 'scheduled'
                                            ? 'bg-amber-50/90 border-amber-400 text-amber-950 font-bold ring-1 ring-amber-300'
                                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                    }`}
                                >
                                    <div
                                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                            deliveryMode === 'scheduled'
                                                ? 'bg-gradient-to-r from-sky-600 to-blue-700 text-white'
                                                : 'bg-slate-100 text-slate-500'
                                        }`}
                                    >
                                        <Clock className="w-3.5 h-3.5" />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="text-xs font-bold leading-tight">
                                            {isTransport ? 'Hẹn giờ đón' : 'Hẹn giờ giao'}
                                        </div>
                                        <div className="hidden sm:block text-[10px] text-slate-400 font-normal">
                                            {isTransport ? 'Theo giờ hạ cánh / khởi hành' : 'Đặt trước theo giờ ăn của bạn'}
                                        </div>
                                    </div>
                                </button>
                            </div>

                            {deliveryMode === 'scheduled' && (
                                <div className="mt-2.5 p-3 bg-amber-50/60 rounded-2xl border border-amber-200/80 space-y-2.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-[10px] text-slate-500 font-semibold">Chọn nhanh:</span>
                                        {(isTransport
                                            ? [
                                                { label: '+1 giờ', mins: 60 },
                                                { label: '+2 giờ', mins: 120 },
                                                { label: '+4 giờ', mins: 240 }
                                            ]
                                            : [
                                                { label: '+15 phút', mins: 15 },
                                                { label: '+30 phút', mins: 30 },
                                                { label: '+45 phút', mins: 45 },
                                                { label: '+1 giờ', mins: 60 },
                                                { label: '+2 giờ', mins: 120 }
                                            ]
                                        ).map((item) => (
                                            <button
                                                key={item.label}
                                                type="button"
                                                onClick={() => {
                                                    const d = new Date(Date.now() + item.mins * 60 * 1000);
                                                    setScheduledDateTime(formatToLocalDateTimeString(d));
                                                }}
                                                className="min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:px-2 sm:py-1 rounded-lg bg-white hover:bg-sky-100 border border-slate-200 text-slate-700 text-[11px] sm:text-[10px] font-semibold transition cursor-pointer"
                                            >
                                                {item.label}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
                                        <label className="text-[11px] font-bold text-slate-700 shrink-0">
                                            {isTransport ? 'Ngày giờ đón xe:' : 'Thời điểm hẹn giao:'}
                                        </label>
                                        <input
                                            type="datetime-local"
                                            value={scheduledDateTime}
                                            min={formatToLocalDateTimeString(new Date())}
                                            max={(() => {
                                                const pool = isTransport ? transportBookings : activeBookings;
                                                const bk = pool.find(
                                                    (b) => String(b.id) === String(selectedBookingId) || b.booking_code === selectedBookingId
                                                );
                                                return bk?.check_out_date ? `${String(bk.check_out_date).split('T')[0]}T23:59` : undefined;
                                            })()}
                                            onChange={(e) => setScheduledDateTime(e.target.value)}
                                            className="w-full min-w-0 max-w-full appearance-none sm:flex-1 min-h-[42px] sm:min-h-0 px-3 py-2 sm:py-1.5 bg-white border border-slate-300 rounded-xl text-base sm:text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                                        />
                                    </div>

                                    <p className="text-[10px] text-amber-800/80 italic">
                                        {isTransport
                                            ? '* Tài xế sẽ có mặt sớm 15 phút tại điểm đón và gửi thông tin biển số xe về tài khoản của bạn.'
                                            : '* Nhân viên sẽ chuẩn bị và giao món tận phòng đúng theo khung giờ quý khách đã chọn.'}
                                    </p>
                                </div>
                            )}
                        </div>

                        {/* HÀNG 4: GHI CHÚ YÊU CẦU RIÊNG */}
                        <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                {isTransport ? 'Ghi chú cho tài xế / điều vận (Tùy chọn)' : 'Ghi chú phục vụ riêng (Tùy chọn)'}
                            </label>
                            <textarea
                                rows={3}
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                                placeholder={
                                    isTransport
                                        ? 'Ví dụ: Cần bảng đón ghi tên NGUYEN VAN A, có trẻ em cần ghế phụ, hành lý cồng kềnh...'
                                        : 'Ví dụ: Mang lên lúc 19:30, ít đường, nhiều đá, khăn tắm thêm, sốt để riêng...'
                                }
                                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-xs text-slate-800 placeholder:text-xs placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 shadow-2xs resize-none"
                            ></textarea>
                        </div>
                    </div>

                    {/* Modal Actions */}
                    <div className="px-3.5 sm:px-6 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:py-3.5 bg-slate-50/90 backdrop-blur-xs border-t border-slate-200/80 flex items-center justify-between sm:justify-end gap-2 sm:gap-3 shrink-0">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isSubmitting}
                            className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-bold transition cursor-pointer disabled:opacity-50 text-center whitespace-nowrap"
                        >
                            Đóng
                        </button>
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className="flex-[1.6] sm:flex-initial min-h-[44px] sm:min-h-0 px-4 sm:px-6 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 active:scale-95 text-white text-xs font-bold shadow-md shadow-sky-900/20 transition flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                            {isSubmitting ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                                    <span>Đang gửi yêu cầu...</span>
                                </>
                            ) : (
                                <>
                                    {isTransport ? <Car className="w-4 h-4 shrink-0" /> : <BellRing className="w-4 h-4 shrink-0" />}
                                    <span className="sm:hidden">{isTransport ? 'Đặt xe ngay' : 'Gửi yêu cầu'}</span>
                                    <span className="hidden sm:inline">{isTransport ? 'Xác nhận Đặt Xe' : 'Xác nhận gửi yêu cầu'}</span>
                                </>
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

