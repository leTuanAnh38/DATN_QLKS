import React from 'react';
import {
    ShoppingBag,
    Trash2,
    X,
    Minus,
    Plus,
    Zap,
    Clock,
    Loader2,
    BellRing
} from 'lucide-react';
import { formatDateTimeToInput } from '../../../utils/formatters';

export default function ServiceCartModal({
    isOpen = false,
    onClose,
    onSubmit,
    cart = [],
    totalCartCount = 0,
    totalCartPrice = 0,
    isSubmittingCart = false,
    clearCart,
    updateCartQuantity,
    removeFromCart,
    updateCartItemNote,
    activeBookings = [],
    cartBookingId = '',
    setCartBookingId,
    cartDeliveryMode = 'now',
    setCartDeliveryMode,
    cartScheduledDateTime = '',
    setCartScheduledDateTime,
    cartGeneralNote = '',
    setCartGeneralNote,
    formatToLocalDateTimeString = formatDateTimeToInput
}) {
    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
            <div
                className="fixed inset-0"
                onClick={() => !isSubmittingCart && onClose()}
                aria-hidden="true"
            />
            <div
                className="relative bg-white rounded-t-3xl sm:rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-100 overflow-hidden flex flex-col animate-scale-up z-10 max-h-[92dvh] sm:max-h-[88dvh]"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header (Clean White Theme) */}
                <div className="px-3.5 py-2.5 sm:px-6 sm:py-4 bg-white text-slate-900 flex items-center justify-between gap-2 border-b border-slate-100 shrink-0">
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                        <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center border border-amber-200/60 shadow-xs shrink-0">
                            <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5 text-amber-600" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <h3 className="font-bold text-sm sm:text-base text-slate-900 truncate">
                                    Giỏ Dịch Vụ & Món Ăn
                                </h3>
                                <span className="px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-bold border border-amber-200 shrink-0 whitespace-nowrap">
                                    {totalCartCount} món
                                </span>
                            </div>
                            <span className="hidden sm:block text-[10px] text-amber-700 font-medium tracking-wide">
                                Gọi nhiều món một lúc • Phục vụ trực tiếp tại phòng
                            </span>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        {cart.length > 0 && (
                            <button
                                type="button"
                                onClick={clearCart}
                                disabled={isSubmittingCart}
                                className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 text-[11px] font-semibold transition cursor-pointer flex items-center gap-1 border border-rose-200 disabled:opacity-50"
                                title="Xóa toàn bộ món trong giỏ"
                            >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Xóa hết</span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => !isSubmittingCart && onClose()}
                            className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition cursor-pointer shrink-0"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                </div>

                {/* Body */}
                {cart.length === 0 ? (
                    <div className="p-12 text-center space-y-4">
                        <div className="w-16 h-16 mx-auto rounded-3xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-200">
                            <ShoppingBag className="w-8 h-8 text-amber-600" />
                        </div>
                        <div>
                            <h4 className="font-bold text-base text-slate-900">
                                Giỏ dịch vụ của bạn đang trống
                            </h4>
                            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                                Hãy lướt thực đơn và nhấn "Thêm giỏ" vào các món ăn, đồ uống hoặc tiện ích mà quý khách muốn gọi!
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 active:scale-95 text-white text-xs font-bold transition shadow-md shadow-sky-900/20 cursor-pointer"
                        >
                            Khám phá Menu dịch vụ
                        </button>
                    </div>
                ) : (
                    <form onSubmit={onSubmit} className="flex-1 flex flex-col min-h-0 overflow-hidden">
                        <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-4 sm:space-y-5">
                            {/* 1. Danh sách món trong giỏ */}
                            <div className="space-y-2 sm:space-y-2.5">
                                <label className="block text-xs font-bold text-slate-700 flex items-center justify-between">
                                    <span>Danh sách món đã chọn ({cart.length})</span>
                                    <span className="text-[11px] font-semibold text-slate-500">
                                        Tổng: {totalCartPrice.toLocaleString('vi-VN')} VND
                                    </span>
                                </label>

                                {/* Bỏ cuộn lồng nhau trên mobile để cuộn mượt 1 lần qua toàn bộ giỏ hàng */}
                                <div className="space-y-2 sm:space-y-2.5 sm:max-h-72 sm:overflow-y-auto sm:pr-1">
                                    {cart.map((ci) => (
                                        <div
                                            key={ci.id}
                                            className="p-2.5 sm:p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-1.5 sm:space-y-2 transition hover:border-amber-300"
                                        >
                                            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
                                                <div className="flex items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
                                                    <img
                                                        src={
                                                            ci.display_image ||
                                                            'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=700&q=80'
                                                        }
                                                        alt={ci.name}
                                                        className="w-12 h-12 sm:w-13 sm:h-13 rounded-xl object-cover border border-slate-200 shrink-0"
                                                    />
                                                    <div className="flex-1 min-w-0">
                                                        <span className="text-[9px] font-bold text-amber-700 uppercase tracking-wider block truncate">
                                                            {ci.category_name}
                                                        </span>
                                                        <h5 className="font-bold text-slate-900 text-xs leading-snug line-clamp-2 sm:truncate">
                                                            {ci.name}
                                                        </h5>
                                                        <div className="hidden sm:block text-xs font-bold text-rose-600 mt-0.5 whitespace-nowrap tabular-nums">
                                                            {ci.price === 0
                                                                ? 'Miễn phí'
                                                                : `${ci.price.toLocaleString('vi-VN')} VND`}
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Quantity Stepper & Remove (Kèm giá bên trái trên Mobile để tên món không bị bóp hẹp) */}
                                                <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-2.5 shrink-0 pt-1.5 sm:pt-0 border-t sm:border-t-0 border-slate-200/60">
                                                    <div className="sm:hidden text-xs font-bold text-rose-600 whitespace-nowrap tabular-nums">
                                                        {ci.price === 0
                                                            ? 'Miễn phí'
                                                            : `${ci.price.toLocaleString('vi-VN')} VND`}
                                                    </div>

                                                    <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                                                        <div className="inline-flex items-center border border-slate-300 rounded-xl bg-white overflow-hidden shadow-2xs">
                                                            <button
                                                                type="button"
                                                                onClick={() => updateCartQuantity(ci.id, -1, true)}
                                                                className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                                                                title="Giảm 1"
                                                            >
                                                                <Minus className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                                                            </button>
                                                            <span className="px-2 text-xs font-bold text-slate-900 min-w-[20px] text-center tabular-nums">
                                                                {ci.quantity}
                                                            </span>
                                                            <button
                                                                type="button"
                                                                onClick={() => updateCartQuantity(ci.id, 1, true)}
                                                                className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                                                                title="Tăng 1"
                                                            >
                                                                <Plus className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                                                            </button>
                                                        </div>

                                                        <button
                                                            type="button"
                                                            onClick={() => removeFromCart(ci.id)}
                                                            className="w-8 h-8 sm:w-7 sm:h-7 rounded-xl bg-slate-100 hover:bg-rose-100 text-slate-400 hover:text-rose-600 flex items-center justify-center transition cursor-pointer"
                                                            title="Xóa món này"
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Input ghi chú riêng cho món này */}
                                            <div className="pt-1.5 border-t border-slate-200/50 flex items-center gap-2">
                                                <input
                                                    type="text"
                                                    value={ci.note || ''}
                                                    onChange={(e) => updateCartItemNote(ci.id, e.target.value)}
                                                    placeholder="Ghi chú món này (VD: ít đá, không hành, sốt để riêng...)"
                                                    className="w-full px-2.5 py-1.5 sm:py-1 text-base sm:text-[11px] bg-white border border-slate-200 rounded-lg text-slate-700 placeholder:text-[11px] placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-sky-500 focus:border-sky-500"
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* 2. Giao đến phòng / Mã Booking */}
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                    Giao đến Phòng / Mã Đặt phòng <span className="text-rose-500">*</span>
                                </label>
                                {activeBookings.length > 0 ? (
                                    <select
                                        value={cartBookingId}
                                        onChange={(e) => setCartBookingId(e.target.value)}
                                        required
                                        className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 shadow-2xs"
                                    >
                                        {activeBookings.map((b) => (
                                            <option key={b.id} value={b.id}>
                                                {b.display_label}
                                            </option>
                                        ))}
                                    </select>
                                ) : (
                                    <input
                                        type="text"
                                        value={cartBookingId}
                                        onChange={(e) => setCartBookingId(e.target.value.toUpperCase())}
                                        placeholder="Nhập Mã Booking (VD: BK-02DE4E in trên bìa thẻ phòng)"
                                        required
                                        className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-xs font-bold text-slate-800 placeholder:text-xs placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 uppercase tracking-wider shadow-2xs"
                                    />
                                )}
                                <span className="text-[10px] text-slate-400 mt-1 block">
                                    Chi phí toàn bộ dịch vụ sẽ được kết chuyển tự động vào hóa đơn phòng khi Check-out.
                                </span>
                            </div>

                            {/* 3. Thời gian phục vụ */}
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                    Thời gian phục vụ
                                </label>
                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setCartDeliveryMode('now');
                                            setCartScheduledDateTime('');
                                        }}
                                        className={`p-2.5 rounded-xl border text-left transition flex items-center gap-2 cursor-pointer ${
                                            cartDeliveryMode === 'now'
                                                ? 'bg-amber-50/90 border-amber-400 text-amber-950 font-bold ring-1 ring-amber-300'
                                                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                        }`}
                                    >
                                        <div
                                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                                cartDeliveryMode === 'now'
                                                    ? 'bg-gradient-to-r from-sky-600 to-blue-700 text-white'
                                                    : 'bg-slate-100 text-slate-500'
                                            }`}
                                        >
                                            <Zap className="w-3.5 h-3.5" />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="text-xs font-bold leading-tight">Giao ngay</div>
                                            <div className="text-[10px] text-slate-400 font-normal">
                                                <span className="sm:hidden">Phục vụ luôn</span>
                                                <span className="hidden sm:inline">Các bộ phận chuẩn bị luôn</span>
                                            </div>
                                        </div>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            setCartDeliveryMode('scheduled');
                                            if (!cartScheduledDateTime) {
                                                const d = new Date(Date.now() + 30 * 60 * 1000);
                                                setCartScheduledDateTime(formatToLocalDateTimeString(d));
                                            }
                                        }}
                                        className={`p-2.5 rounded-xl border text-left transition flex items-center gap-2 cursor-pointer ${
                                            cartDeliveryMode === 'scheduled'
                                                ? 'bg-amber-50/90 border-amber-400 text-amber-950 font-bold ring-1 ring-amber-300'
                                                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                        }`}
                                    >
                                        <div
                                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                                cartDeliveryMode === 'scheduled'
                                                    ? 'bg-gradient-to-r from-sky-600 to-blue-700 text-white'
                                                    : 'bg-slate-100 text-slate-500'
                                            }`}
                                        >
                                            <Clock className="w-3.5 h-3.5" />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="text-xs font-bold leading-tight">Hẹn giờ giao</div>
                                            <div className="text-[10px] text-slate-400 font-normal">
                                                <span className="sm:hidden">Chọn giờ giao</span>
                                                <span className="hidden sm:inline">Đặt trước theo giờ ăn của bạn</span>
                                            </div>
                                        </div>
                                    </button>
                                </div>

                                {cartDeliveryMode === 'scheduled' && (
                                    <div className="mt-2.5 p-3 bg-amber-50/60 rounded-2xl border border-amber-200/80 space-y-2.5">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="text-[10px] text-slate-500 font-semibold">Chọn nhanh:</span>
                                            {[
                                                { label: '+15 phút', mins: 15 },
                                                { label: '+30 phút', mins: 30 },
                                                { label: '+45 phút', mins: 45 },
                                                { label: '+1 giờ', mins: 60 }
                                            ].map((item) => (
                                                <button
                                                    key={item.label}
                                                    type="button"
                                                    onClick={() => {
                                                        const d = new Date(Date.now() + item.mins * 60 * 1000);
                                                        setCartScheduledDateTime(formatToLocalDateTimeString(d));
                                                    }}
                                                    className="px-2 py-1 rounded-lg bg-white hover:bg-sky-100 border border-slate-200 text-slate-700 text-[10px] font-semibold transition cursor-pointer"
                                                >
                                                    {item.label}
                                                </button>
                                            ))}
                                        </div>

                                        <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
                                            <label className="text-[11px] font-bold text-slate-700 shrink-0">
                                                Thời điểm hẹn giao:
                                            </label>
                                            <input
                                                type="datetime-local"
                                                value={cartScheduledDateTime}
                                                min={formatToLocalDateTimeString(new Date())}
                                                max={(() => {
                                                    const bk = activeBookings.find(
                                                        (b) => String(b.id) === String(cartBookingId) || b.booking_code === cartBookingId
                                                    );
                                                    return bk?.check_out_date ? `${String(bk.check_out_date).split('T')[0]}T23:59` : undefined;
                                                })()}
                                                onChange={(e) => setCartScheduledDateTime(e.target.value)}
                                                className="w-full sm:flex-1 px-3 py-2 sm:py-1.5 bg-white border border-slate-300 rounded-xl text-base sm:text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* 4. Ghi chú chung cho đơn */}
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                    Ghi chú chung cho toàn bộ đơn (Tùy chọn)
                                </label>
                                <input
                                    type="text"
                                    value={cartGeneralNote}
                                    onChange={(e) => setCartGeneralNote(e.target.value)}
                                    placeholder="Ví dụ: Giao cùng lúc khi các món đã nấu xong, mang thêm 2 bộ chén đĩa..."
                                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-xs text-slate-800 placeholder:text-xs placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 shadow-2xs"
                                />
                            </div>

                            {/* 5. Tóm tắt chi phí */}
                            <div className="p-3.5 bg-slate-100 rounded-2xl flex items-center justify-between gap-3 border border-slate-200">
                                <div className="min-w-0">
                                    <span className="text-[11px] text-slate-500 block font-medium">
                                        Tổng cộng ({totalCartCount} phần của {cart.length} món)
                                    </span>
                                    <span className="text-[10px] text-slate-400">
                                        Tự động ghi nhận vào Folio phòng
                                    </span>
                                </div>
                                <div className="text-right shrink-0">
                                    <span className="text-base sm:text-lg font-black text-rose-600 whitespace-nowrap tabular-nums">
                                        {totalCartPrice.toLocaleString('vi-VN')} VND
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Footer */}
                        <div className="px-3.5 sm:px-6 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:py-3.5 bg-slate-50/90 backdrop-blur-xs border-t border-slate-200/80 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
                            <button
                                type="button"
                                onClick={onClose}
                                disabled={isSubmittingCart}
                                className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-3 sm:px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-bold transition cursor-pointer disabled:opacity-50 text-center whitespace-nowrap"
                            >
                                Thêm món
                                <span className="hidden sm:inline"> khác</span>
                            </button>
                            <button
                                type="submit"
                                disabled={isSubmittingCart}
                                className="flex-[1.6] sm:flex-initial min-h-[44px] sm:min-h-0 px-4 sm:px-6 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 active:scale-95 text-white text-xs font-bold shadow-md shadow-sky-900/20 transition flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            >
                                {isSubmittingCart ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        <span>Đang gửi {cart.length} yêu cầu...</span>
                                    </>
                                ) : (
                                    <>
                                        <BellRing className="w-4 h-4" />
                                        <span>Gửi đơn ({totalCartCount} món)</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
}

