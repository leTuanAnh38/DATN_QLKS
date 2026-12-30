import React, { useState } from 'react';
import {
    Clock,
    Banknote,
    AlertCircle,
    CheckCircle2,
    X,
    Sun,
    Sunset,
    Moon,
    Briefcase,
    Loader2
} from 'lucide-react';
import paymentService from '../../../../services/paymentService';

/**
 * Modal Mở Ca Làm Việc (Open Shift)
 * Dành cho Thu ngân / Lễ tân khách sạn
 */
export default function OpenShiftModal({ isOpen, onClose, onShiftOpened }) {
    // Tự động gợi ý loại ca theo giờ hiện tại
    const getSuggestedShiftType = () => {
        const hour = new Date().getHours();
        if (hour >= 6 && hour < 14) return 'MORNING';
        if (hour >= 14 && hour < 22) return 'AFTERNOON';
        return 'NIGHT';
    };

    const [shiftType, setShiftType] = useState(getSuggestedShiftType());
    const [openingCash, setOpeningCash] = useState('2000000'); // Mặc định 2.000.000đ tiền lẻ thối
    const [notes, setNotes] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    if (!isOpen) return null;

    // Danh mục loại ca
    const SHIFT_TYPES = [
        {
            key: 'MORNING',
            name: 'Ca Sáng',
            time: '06:00 - 14:00',
            icon: Sun,
            color: 'text-amber-500 bg-amber-50 border-amber-200'
        },
        {
            key: 'AFTERNOON',
            name: 'Ca Chiều',
            time: '14:00 - 22:00',
            icon: Sunset,
            color: 'text-orange-500 bg-orange-50 border-orange-200'
        },
        {
            key: 'NIGHT',
            name: 'Ca Đêm',
            time: '22:00 - 06:00',
            icon: Moon,
            color: 'text-indigo-500 bg-indigo-50 border-indigo-200'
        },
        {
            key: 'STANDARD',
            name: 'Ca Hành Chính',
            time: '08:00 - 17:00',
            icon: Briefcase,
            color: 'text-emerald-500 bg-emerald-50 border-emerald-200'
        }
    ];

    // Nút chọn nhanh tiền thối ban đầu
    const QUICK_AMOUNTS = [1000000, 2000000, 3000000, 5000000];

    // Format tiền tệ thống nhất đơn vị "đ" có khoảng trắng
    const formatCurrency = (val) => {
        const num = Number(val) || 0;
        return `${num.toLocaleString('vi-VN')} đ`;
    };

    const handleOpeningCashChange = (e) => {
        const raw = e.target.value.replace(/\D/g, '');
        setOpeningCash(raw);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError(null);

        const cashNum = Number(openingCash);
        if (isNaN(cashNum) || cashNum < 0) {
            setError('Vui lòng nhập số tiền mặt đầu ca hợp lệ (tối thiểu 0 đ).');
            return;
        }

        setLoading(true);
        try {
            const res = await paymentService.openShift({
                shift_type: shiftType,
                opening_cash: cashNum,
                notes: notes.trim()
            });

            if (res.success) {
                const newShift = res.shift || res.active_shift || res.data;
                if (onShiftOpened) {
                    onShiftOpened(newShift);
                }
                onClose();
            } else {
                setError(res.message || 'Không thể mở ca làm việc.');
            }
        } catch (err) {
            console.error('Lỗi khi mở ca:', err);
            const msg = err.response?.data?.message || err.response?.data?.detail || err.message || 'Không thể mở ca làm việc.';
            setError(msg);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs transition-opacity animate-in fade-in"
            onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
        >
            <div className="relative w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
                {/* 1. Header (Fixed non-scrolling) */}
                <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200/80 flex items-center justify-center shrink-0">
                            <Clock className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                            <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate">
                                Mở Ca Làm Việc Thu Ngân
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Khởi tạo ca trực &amp; ghi nhận quỹ tiền mặt ban đầu
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={loading}
                        className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-400 hover:text-slate-700 flex items-center justify-center transition shrink-0 cursor-pointer"
                        title="Đóng"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Form Wrapper */}
                <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0 overflow-hidden">
                    {/* 2. Body (gọn trong 1 khung hình trên laptop, dự phòng overflow-y-auto cho màn rất nhỏ) */}
                    <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4 text-xs">
                        {/* Thông báo lỗi nếu có */}
                        {error && (
                            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2 font-medium">
                                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
                                <span>{error}</span>
                            </div>
                        )}

                        {/* 1. Chọn loại ca trực */}
                        <div>
                            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                                1. Chọn Ca Trực
                            </label>
                            <div className="grid grid-cols-2 gap-2.5">
                                {SHIFT_TYPES.map((item) => {
                                    const Icon = item.icon;
                                    const isSelected = shiftType === item.key;
                                    return (
                                        <button
                                            key={item.key}
                                            type="button"
                                            onClick={() => setShiftType(item.key)}
                                            className={`p-2.5 sm:p-3 rounded-xl border text-left transition flex items-center gap-3 cursor-pointer ${
                                                isSelected
                                                    ? 'border-emerald-600 bg-emerald-50/50 ring-2 ring-emerald-500/20'
                                                    : 'border-slate-200 hover:border-slate-300 bg-white'
                                            }`}
                                        >
                                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${item.color}`}>
                                                <Icon className="w-4 h-4" />
                                            </div>
                                            <div className="min-w-0">
                                                <div className="text-xs font-bold text-slate-800 leading-tight">
                                                    {item.name}
                                                </div>
                                                <div className="text-[10.5px] text-slate-400 mt-0.5 font-medium tabular-nums">
                                                    {item.time}
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* 2. Tiền mặt ban đầu trong két (Quỹ tiền lẻ) */}
                        <div>
                            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                                2. Tiền Mặt Bàn Giao Đầu Ca (Quỹ Tiền Lẻ)
                            </label>
                            <div className="relative">
                                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                                    <Banknote className="w-5 h-5 text-emerald-600" />
                                </div>
                                <input
                                    type="text"
                                    value={openingCash ? Number(openingCash).toLocaleString('vi-VN') : ''}
                                    onChange={handleOpeningCashChange}
                                    placeholder="0"
                                    className="w-full pl-11 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base font-black text-slate-900 tabular-nums focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition"
                                />
                                <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-xs font-bold text-slate-400">
                                    đ
                                </div>
                            </div>

                            {/* Chọn nhanh số tiền: xếp gọn 4 mức trên đúng 1 hàng ngang */}
                            <div className="mt-2.5">
                                <span className="text-[11px] text-slate-500 font-medium block mb-1.5">Chọn nhanh:</span>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    {QUICK_AMOUNTS.map((amt) => (
                                        <button
                                            key={amt}
                                            type="button"
                                            onClick={() => setOpeningCash(String(amt))}
                                            className={`text-xs font-semibold px-2 py-1.5 rounded-xl border transition cursor-pointer whitespace-nowrap tabular-nums text-center ${
                                                Number(openingCash) === amt
                                                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                                                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border-slate-200'
                                            }`}
                                        >
                                            {formatCurrency(amt)}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <p className="text-[11px] text-slate-400 mt-1.5 leading-snug">
                                * Quỹ tiền lẻ dự trữ trong két sắt để thối lại cho khách khi thanh toán tiền mặt.
                            </p>
                        </div>

                        {/* 3. Ghi chú tiếp nhận ca */}
                        <div>
                            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                3. Ghi Chú Tiếp Nhận Ca (Tùy chọn)
                            </label>
                            <textarea
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                rows={2}
                                placeholder="VD: Nhận đủ quỹ tiền lẻ từ két sắt, máy POS hoạt động bình thường..."
                                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition resize-none"
                            />
                        </div>
                    </div>

                    {/* 3. Sticky Bottom Action Bar */}
                    <div className="px-5 sm:px-6 py-3.5 bg-slate-50/90 border-t border-slate-200 backdrop-blur flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 shrink-0">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={loading}
                            className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold transition text-center cursor-pointer"
                        >
                            Hủy bỏ
                        </button>
                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-bold shadow-sm shadow-emerald-600/20 transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer active:scale-95"
                        >
                            {loading ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span>Đang mở ca...</span>
                                </>
                            ) : (
                                <>
                                    <CheckCircle2 className="w-4 h-4" />
                                    <span>Bắt đầu ca làm việc</span>
                                </>
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

