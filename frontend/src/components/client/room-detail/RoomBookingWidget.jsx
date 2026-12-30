import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
    CheckCircle2,
    Users,
    Award,
    AlertCircle,
    ShieldCheck,
    ArrowRight,
    PhoneCall
} from 'lucide-react';

export default function RoomBookingWidget({
    room,
    settings = {},
    totalPricePerNight = 0,
    hasPromo = false,
    discountPercent = 0,
    basePriceNum = 0,
    checkInDate,
    setCheckInDate,
    checkOutDate,
    setCheckOutDate,
    guestCount = 1,
    setGuestCount,
    nights = 1,
    roomSubtotal = 0,
    earnedPoints = 0,
    finalTotal = 0,
    availability = null,
    selectedPackage = 'standard',
    formatDateToInput,
    getNextDayString
}) {
    const navigate = useNavigate();

    const handleGoToCheckout = () => {
        const validatedCheckOut =
            checkOutDate > checkInDate ? checkOutDate : getNextDayString(checkInDate);
        navigate(`/checkout/${room.id}`, {
            state: {
                checkInDate,
                checkOutDate: validatedCheckOut,
                guestCount,
                selectedPackage
            }
        });
    };

    return (
        <>
            {/* CỘT PHẢI: STICKY BOOKING WIDGET (4 COLS TRÊN DESKTOP) */}
            <div className="lg:col-span-4" id="dat-phong">
                <div className="lg:sticky lg:top-20 bg-white rounded-3xl border border-slate-200 shadow-xl shadow-slate-900/5 p-5 space-y-4 lg:max-h-[calc(100vh-5.75rem)] lg:overflow-y-auto">
                    {/* Khối giá hiển thị động */}
                    <div className="pb-3.5 border-b border-slate-100">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs text-slate-500 mb-1">
                            <span className="uppercase font-bold tracking-wider text-sky-700">
                                Giá ưu đãi đặt trực tiếp
                            </span>
                            <span className="text-emerald-600 font-bold flex items-center gap-1 whitespace-nowrap shrink-0">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Giá tốt nhất
                            </span>
                        </div>

                        <div className="flex items-baseline gap-1.5 flex-wrap">
                            <span className="text-3xl font-black text-slate-900 tabular-nums whitespace-nowrap">
                                {totalPricePerNight.toLocaleString('vi-VN')} đ
                            </span>
                            <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">/ đêm</span>
                        </div>

                        {hasPromo && (
                            <div className="flex items-center gap-2 mt-1">
                                <span className="text-xs text-slate-400 line-through tabular-nums whitespace-nowrap">
                                    {basePriceNum.toLocaleString('vi-VN')} đ
                                </span>
                                <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold whitespace-nowrap">
                                    Tiết kiệm {discountPercent}%
                                </span>
                            </div>
                        )}
                    </div>

                    {/* Ngày lưu trú */}
                    <div>
                        <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                            Thời gian lưu trú
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-2 bg-slate-50 p-2.5 rounded-2xl border border-slate-200">
                            <div className="border-b sm:border-b-0 sm:border-r border-slate-200 pb-2 sm:pb-0 sm:pr-2 min-w-0">
                                <span className="block text-[10px] text-slate-400 uppercase font-semibold">
                                    Nhận phòng
                                </span>
                                <input
                                    type="date"
                                    min={formatDateToInput ? formatDateToInput(new Date()) : undefined}
                                    value={checkInDate}
                                    onChange={(e) => {
                                        const newIn = e.target.value;
                                        setCheckInDate(newIn);
                                        if (newIn >= checkOutDate && getNextDayString) {
                                            setCheckOutDate(getNextDayString(newIn));
                                        }
                                    }}
                                    className="w-full bg-transparent text-base sm:text-xs font-bold text-slate-900 focus:outline-none cursor-pointer mt-0.5"
                                />
                            </div>
                            <div className="sm:pl-2 min-w-0">
                                <span className="block text-[10px] text-slate-400 uppercase font-semibold">
                                    Trả phòng
                                </span>
                                <input
                                    type="date"
                                    min={getNextDayString ? getNextDayString(checkInDate) : undefined}
                                    value={checkOutDate}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        if (val > checkInDate) {
                                            setCheckOutDate(val);
                                        } else if (getNextDayString) {
                                            setCheckOutDate(getNextDayString(checkInDate));
                                        }
                                    }}
                                    className="w-full bg-transparent text-base sm:text-xs font-bold text-slate-900 focus:outline-none cursor-pointer mt-0.5"
                                />
                            </div>
                        </div>
                        <span className="block text-right text-[11px] text-sky-700 font-semibold mt-1">
                            Thời gian: {nights} đêm lưu trú
                        </span>
                    </div>

                    {/* Số lượng khách */}
                    <div>
                        <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                            Số lượng khách
                        </label>
                        <div className="flex items-center justify-between gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-200">
                            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 min-w-0">
                                <Users className="w-4 h-4 text-slate-500 shrink-0" />
                                <span className="truncate">
                                    {guestCount} Người lớn (Tối đa {room.capacity || 2} người)
                                </span>
                            </div>
                            <div className="flex items-center space-x-2 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => setGuestCount(Math.max(1, guestCount - 1))}
                                    className="w-10 h-10 sm:w-8 sm:h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center font-bold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                                    aria-label="Giảm số khách"
                                >
                                    -
                                </button>
                                <span className="text-xs font-bold min-w-[20px] text-center">{guestCount}</span>
                                <button
                                    type="button"
                                    onClick={() => setGuestCount(Math.min(room.capacity || 4, guestCount + 1))}
                                    className="w-10 h-10 sm:w-8 sm:h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center font-bold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                                    aria-label="Tăng số khách"
                                >
                                    +
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Bảng chiết tính chi phí minh bạch */}
                    <div className="p-3.5 sm:p-4 bg-slate-50 rounded-2xl border border-slate-100 space-y-2 text-xs tabular-nums">
                        <div className="flex justify-between gap-2 text-slate-600">
                            <span className="min-w-0">
                                {totalPricePerNight.toLocaleString('vi-VN')} đ × {nights} đêm
                            </span>
                            <span className="whitespace-nowrap shrink-0 font-medium text-slate-800">{roomSubtotal.toLocaleString('vi-VN')} đ</span>
                        </div>
                        <div className="flex justify-between gap-2 text-slate-600">
                            <span>Thuế VAT & Phí phục vụ</span>
                            <span className="text-emerald-600 font-semibold whitespace-nowrap shrink-0">Đã bao gồm</span>
                        </div>
                        {Number(earnedPoints) > 0 && (
                            <div className="flex justify-between gap-2 text-sky-700 font-semibold pt-1 border-t border-slate-200">
                                <span className="flex items-center gap-1.5 min-w-0">
                                    <Award className="w-3.5 h-3.5 text-sky-600 shrink-0" /> Tích lũy điểm thưởng
                                </span>
                                <span className="whitespace-nowrap shrink-0 tabular-nums">+{Number(earnedPoints).toLocaleString('vi-VN')} điểm</span>
                            </div>
                        )}
                        <div className="flex justify-between items-baseline gap-3 pt-2 border-t border-slate-200">
                            <span className="font-bold text-slate-900 text-sm min-w-0">Tổng thanh toán dự kiến</span>
                            <span className="font-black text-lg sm:text-xl text-slate-900 whitespace-nowrap shrink-0 tabular-nums">
                                {finalTotal.toLocaleString('vi-VN')} đ
                            </span>
                        </div>
                    </div>

                    {/* Thông báo tình trạng phòng trống */}
                    {availability && (
                        <div>
                            {availability.is_sold_out ? (
                                <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-800 space-y-1">
                                    <div className="font-bold flex items-center gap-1.5">
                                        <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                                        <span>Hạng phòng này đã kín chỗ trong khoảng ngày bạn chọn!</span>
                                    </div>
                                    <p className="text-[11px] text-rose-700">
                                        Quý khách vui lòng đổi ngày lưu trú khác hoặc xem các hạng phòng tương tự bên dưới.
                                    </p>
                                </div>
                            ) : (
                                <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs text-emerald-800 bg-emerald-50/80 px-3 py-2 rounded-xl border border-emerald-200">
                                    <span className="font-medium flex items-center gap-1.5 whitespace-nowrap">
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> Sẵn sàng đón khách
                                    </span>
                                    <span className="font-bold text-emerald-700 bg-emerald-100/60 px-2.5 py-0.5 rounded-full border border-emerald-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
                                        <span>Còn {availability.available_rooms} phòng<span className="hidden sm:inline"> trống</span></span>
                                    </span>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Nút bấm Đặt phòng */}
                    <button
                        type="button"
                        onClick={handleGoToCheckout}
                        className="group relative w-full py-3.5 bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 text-white font-bold text-sm rounded-2xl shadow-xl shadow-sky-900/20 flex items-center justify-center gap-2 hover:scale-[1.01] active:scale-[0.99] transition-all overflow-hidden cursor-pointer"
                    >
                        <span className="absolute inset-0 w-1/2 h-full bg-white/20 skew-x-12 -translate-x-full group-hover:translate-x-[300%] transition-transform duration-1000 ease-out pointer-events-none" />
                        <ShieldCheck className="w-4 h-4 text-white/90" />
                        <span>Tiến Hành Đặt Phòng Ngay</span>
                        <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                    </button>

                    {/* Cam kết tin cậy */}
                    <div className="space-y-2 pt-2 text-[11px] text-slate-500">
                        <div className="flex items-center gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            <span>
                                Cam kết giá tốt nhất trực tiếp từ {settings?.hotel_name || 'Khách Sạn TA Đà Nẵng'}
                            </span>
                        </div>
                        <div className="flex items-center gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            <span>
                                Miễn phí hủy phòng trước {settings?.cancellation_free_hours || 24} giờ nhận phòng
                            </span>
                        </div>
                        <div className="flex items-center gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            <span className="flex items-center gap-1">
                                Hỗ trợ tư vấn phòng VIP:{' '}
                                <PhoneCall className="w-3 h-3 text-sky-600 inline" />{' '}
                                <strong className="text-slate-700">{settings?.hotline || '1900 8899'}</strong>
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* STICKY BOTTOM BAR DÀNH RIÊNG CHO ĐIỆN THOẠI DI ĐỘNG */}
            <aside
                aria-label="Thanh đặt phòng di động"
                className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 px-3.5 sm:px-4 py-3 shadow-[0_-8px_25px_-5px_rgba(0,0,0,0.1)] flex items-center justify-between gap-2.5 animate-callout"
                style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
            >
                <div className="min-w-0 flex-1">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
                        Giá phòng trực tiếp
                    </span>
                    <div className="flex items-baseline gap-1">
                        <span className="text-lg xs:text-xl font-black text-slate-900 truncate tabular-nums whitespace-nowrap">
                            {totalPricePerNight.toLocaleString('vi-VN')} đ
                        </span>
                        <span className="text-[10.5px] font-semibold text-slate-500 whitespace-nowrap shrink-0">/ đêm</span>
                    </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => {
                            const el = document.getElementById('dat-phong');
                            if (el) {
                                el.scrollIntoView({ behavior: 'smooth' });
                            } else {
                                handleGoToCheckout();
                            }
                        }}
                        className="btn-luxury-shine group relative min-h-[42px] px-3.5 sm:px-5 py-2.5 bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 text-white font-bold text-xs sm:text-sm rounded-xl shadow-md shadow-sky-900/20 active:scale-95 transition-all flex items-center gap-1.5 sm:gap-2 overflow-hidden cursor-pointer whitespace-nowrap"
                    >
                        <ShieldCheck className="w-4 h-4 text-white/90 shrink-0" />
                        <span>Đặt phòng ngay</span>
                        <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform shrink-0" />
                    </button>
                </div>
            </aside>
        </>
    );
}

