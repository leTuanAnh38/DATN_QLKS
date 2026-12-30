import React from 'react';
import {
    Maximize2,
    Users,
    BellRing,
    Star,
    AlertCircle,
    ShieldCheck,
    ArrowRight,
    CheckCircle2,
    PhoneCall
} from 'lucide-react';

const formatMoney = (val) => `${(Number(val) || 0).toLocaleString('vi-VN')} đ`;

const resolveRoomBadgeLabel = (room, starCount) => {
    const name = (room?.name || '').toLowerCase();
    if (name.includes('penthouse')) return 'PENTHOUSE';
    if (name.includes('presidential') || name.includes('tổng thống')) return 'HẠNG TỔNG THỐNG';
    if (name.includes('suite')) return 'HẠNG PHÒNG SUITE';
    if (name.includes('family') || name.includes('gia đình')) return 'HẠNG PHÒNG GIA ĐÌNH';
    if (name.includes('deluxe')) return 'HẠNG PHÒNG DELUXE';
    if (name.includes('superior')) return 'HẠNG PHÒNG SUPERIOR';
    if (name.includes('classic') || name.includes('standard') || name.includes('tiêu chuẩn')) return 'HẠNG PHÒNG TIÊU CHUẨN';
    return `TIÊU CHUẨN ${starCount} SAO`;
};

const formatTierName = (name) => {
    if (!name) return '';
    return String(name).replace(/\s*\([^)]*\)\s*/g, '').trim();
};

export default function OrderSummarySidebar({
    room,
    primaryImage,
    starCount = 3,
    checkInDate,
    checkOutDate,
    nights = 1,
    pricePerNight = 0,
    subtotal = 0,
    selectedServicesArray = [],
    totalServicesAmount = 0,
    userTier = null,
    tierDiscountAmount = 0,
    tierDiscountPercent = 0,
    appliedPromo = null,
    discountAmount = 0,
    hotelSettings = {},
    earnedPoints = 0,
    finalTotal = 0,
    bookingError = null,
    availability = null,
    isSubmitting = false,
    formatDateDisplay = (d) => d
}) {
    const roomBadgeLabel = resolveRoomBadgeLabel(room, starCount);
    const cleanTierName = formatTierName(userTier?.name);

    return (
        <div className="lg:col-span-4 h-full">
            <div className="lg:sticky lg:top-24 bg-white rounded-3xl border border-slate-200/80 shadow-xl shadow-slate-900/5 p-5 space-y-3.5">
                {/* Thẻ phòng thu nhỏ */}
                <div>
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-2.5">
                        Chi tiết phòng đã chọn
                    </span>
                    <div className="flex gap-3.5 items-center">
                        <div className="w-20 h-20 rounded-2xl overflow-hidden flex-shrink-0 relative border border-slate-100">
                            <img
                                src={primaryImage}
                                alt={room?.name || 'Phòng'}
                                className="w-full h-full object-cover"
                            />
                        </div>
                        <div className="flex-1 min-w-0">
                            <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-800 text-[10px] font-bold uppercase block w-fit mb-1 border border-sky-200/80">
                                {roomBadgeLabel}
                            </span>
                            <h3 className="font-serif font-bold text-base text-slate-900 leading-snug line-clamp-2">
                                {room?.name}
                            </h3>
                            <div className="flex items-center gap-2 text-xs text-slate-500 mt-1">
                                <span className="flex items-center gap-1">
                                    <Maximize2 className="w-3.5 h-3.5 text-slate-400" />
                                    <span>{room?.size || 40} m²</span>
                                </span>
                                <span>•</span>
                                <span className="flex items-center gap-1">
                                    <Users className="w-3.5 h-3.5 text-slate-400" />
                                    <span>{room?.capacity || 2} khách</span>
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Thông tin Lịch lưu trú tóm tắt */}
                <div className="bg-slate-50 px-3.5 py-2.5 rounded-2xl border border-slate-100 space-y-1.5 text-xs">
                    <div className="flex justify-between items-center text-slate-600">
                        <span>Nhận phòng:</span>
                        <strong className="text-slate-900 tabular-nums">
                            {formatDateDisplay(checkInDate)} ({hotelSettings.check_in_time || '14:00'})
                        </strong>
                    </div>
                    <div className="flex justify-between items-center text-slate-600">
                        <span>Trả phòng:</span>
                        <strong className="text-slate-900 tabular-nums">
                            {formatDateDisplay(checkOutDate)} ({hotelSettings.check_out_time || '12:00'})
                        </strong>
                    </div>
                    <div className="flex justify-between items-center text-sky-800 font-semibold pt-1.5 border-t border-slate-200/80">
                        <span>Tổng thời gian:</span>
                        <span>{nights} đêm lưu trú</span>
                    </div>
                </div>

                {/* BẢNG KÊ CHI TIẾT TỔNG TIỀN (ORDER SUMMARY) */}
                <div className="space-y-2 pt-3 border-t border-slate-100 text-xs tabular-nums">
                    {/* 1. Tiền phòng gốc */}
                    <div className="flex justify-between items-baseline gap-2 text-slate-700">
                        <span>
                            Tiền phòng ({formatMoney(pricePerNight)} × {nights} đêm)
                        </span>
                        <span className="font-bold text-slate-900 whitespace-nowrap shrink-0">
                            {formatMoney(subtotal)}
                        </span>
                    </div>

                    {/* 2. Dịch vụ tiện ích gợi ý đi kèm (Liệt kê chi tiết từng món x số lượng) */}
                    {selectedServicesArray.length > 0 && (
                        <div className="space-y-1.5 bg-sky-50/50 p-2.5 rounded-xl border border-sky-200/70">
                            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-sky-900">
                                <span className="flex items-center gap-1.5 min-w-0">
                                    <BellRing className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                    <span className="truncate">Dịch vụ đi kèm ({selectedServicesArray.length}):</span>
                                </span>
                                <span className="text-sky-700 font-extrabold whitespace-nowrap shrink-0">
                                    +{formatMoney(totalServicesAmount)}
                                </span>
                            </div>

                            <div className="space-y-1 pl-2 text-[11px] text-slate-600">
                                {selectedServicesArray.map((item) => (
                                    <div key={item.service_id} className="flex justify-between items-center gap-2">
                                        <span className="flex-1 min-w-0 truncate" title={item.name}>
                                            • {item.name} <strong className="text-slate-800">×{item.quantity}</strong>
                                        </span>
                                        <span className="font-semibold text-slate-800 whitespace-nowrap shrink-0">
                                            {formatMoney(item.total_price)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* 3. Chiết khấu hạng thành viên */}
                    {tierDiscountAmount > 0 && (
                        <div className="flex justify-between items-baseline gap-2 text-emerald-600 font-semibold">
                            <span>Chiết khấu hạng {cleanTierName} ({tierDiscountPercent}%)</span>
                            <span className="whitespace-nowrap shrink-0">-{formatMoney(tierDiscountAmount)}</span>
                        </div>
                    )}

                    {/* 4. Mã khuyến mãi (Promo Code) */}
                    {discountAmount > 0 && (
                        <div className="flex justify-between items-baseline gap-2 text-emerald-600 font-semibold">
                            <span>Mã khuyến mãi ({appliedPromo?.code})</span>
                            <span className="whitespace-nowrap shrink-0">-{formatMoney(discountAmount)}</span>
                        </div>
                    )}

                    <div className="flex justify-between items-baseline gap-2 text-slate-500">
                        <span>Thuế VAT ({hotelSettings.vat_percent || 8}%) & Phí phục vụ ({hotelSettings.service_charge_percent || 5}%)</span>
                        <span className="text-emerald-600 font-medium whitespace-nowrap shrink-0">Đã bao gồm</span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-sky-700 font-semibold pt-2 border-t border-slate-100">
                        <span className="flex items-center gap-1.5 min-w-0">
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                            <span>Tích lũy điểm thưởng (+1 điểm / 100.000 đ)</span>
                        </span>
                        <span className="whitespace-nowrap shrink-0">+{earnedPoints.toLocaleString('vi-VN')} điểm</span>
                    </div>

                    {/* Tổng cộng cần thanh toán */}
                    <div className="flex justify-between items-start gap-3 pt-3 border-t border-slate-200">
                        <div className="min-w-0">
                            <span className="font-bold text-slate-900 text-sm block leading-snug">
                                Tổng cộng cần thanh toán
                            </span>
                            <span className="text-[11px] text-slate-400">
                                (Phòng + Dịch vụ đi kèm)
                            </span>
                        </div>
                        <div className="text-right shrink-0">
                            <span className="font-bold text-xl xl:text-2xl text-rose-600 tabular-nums whitespace-nowrap block leading-tight">
                                {formatMoney(finalTotal)}
                            </span>
                            {tierDiscountAmount > 0 && (
                                <span className="text-[11px] font-semibold text-emerald-600 block mt-0.5 whitespace-nowrap">
                                    (Tiết kiệm {formatMoney(tierDiscountAmount)})
                                </span>
                            )}
                        </div>
                    </div>
                </div>

                {/* Thông báo lỗi khi submit nếu có */}
                {bookingError && (
                    <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                        <span>{bookingError}</span>
                    </div>
                )}

                {/* Cảnh báo hết phòng ở cột tóm tắt */}
                {availability?.is_sold_out && (
                    <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                        <span>Hạng phòng đã hết chỗ cho ngày bạn chọn.</span>
                    </div>
                )}

                {/* NÚT BẤM XÁC NHẬN ĐẶT PHÒNG (Ẩn trên < lg vì mobile đã có Sticky Bottom Bar tránh lặp nút) */}
                <button
                    type="submit"
                    disabled={isSubmitting || availability?.is_sold_out}
                    className={`hidden lg:flex w-full py-3.5 text-white font-bold text-sm rounded-2xl shadow-lg items-center justify-center gap-2 transition-all duration-300 relative overflow-hidden group ${
                        availability?.is_sold_out
                            ? 'bg-slate-400 cursor-not-allowed shadow-none'
                            : 'bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 shadow-sky-900/20 hover:shadow-lg hover:shadow-sky-500/25 hover:scale-[1.01] active:scale-[0.99] cursor-pointer'
                    }`}
                >
                    <div className="absolute inset-0 -translate-x-full group-hover:translate-x-full duration-1000 bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform pointer-events-none" />
                    {isSubmitting ? (
                        <>
                            <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                            <span>Đang xử lý đơn đặt phòng...</span>
                        </>
                    ) : availability?.is_sold_out ? (
                        <span>Hạng Phòng Đã Hết (Vui Lòng Chọn Ngày Khác)</span>
                    ) : (
                        <>
                            <ShieldCheck className="w-5 h-5 shrink-0" />
                            <span>Xác Nhận Đặt Phòng Ngay</span>
                            <ArrowRight className="w-5 h-5 shrink-0 group-hover:translate-x-1 transition-transform" />
                        </>
                    )}
                </button>

                {/* Cam kết tin cậy */}
                <div className="space-y-1.5 pt-1 text-xs text-slate-500">
                    <div className="flex items-center gap-2 text-emerald-700 font-medium">
                        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="truncate">
                            Chính sách hủy: {room?.cancellation_policy ? 'Áp dụng theo hạng phòng' : `Miễn phí trước ${hotelSettings.cancellation_free_hours || 24} giờ`}
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Nhận phòng nhanh chóng tại quầy Lễ tân</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <PhoneCall className="w-4 h-4 text-sky-600 shrink-0" />
                        <span>Hotline hỗ trợ 24/7: <strong className="text-slate-700 tabular-nums">{hotelSettings.hotline || '1900 8899'}</strong></span>
                    </div>
                </div>
            </div>
        </div>
    );
}

