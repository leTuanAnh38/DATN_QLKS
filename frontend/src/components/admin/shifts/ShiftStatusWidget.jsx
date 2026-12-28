import React from 'react';
import {
    Printer,
    LogOut,
    Plus,
    Lock
} from 'lucide-react';
import { authStore } from '../../../store/authStore';

export default function ShiftStatusWidget({
    activeShift,
    isLoading,
    onOpenShift,
    onCloseShift,
    onViewZReport
}) {
    const formatCurrency = (val) => {
        const num = Number(val) || 0;
        return new Intl.NumberFormat('vi-VN').format(num) + ' đ';
    };

    const formatDateTime = (iso) => {
        if (!iso) return '—';
        const d = new Date(iso);
        return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) + ' ' +
            d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
    };

    if (isLoading) {
        return (
            <div className="flex items-center gap-1.5 shrink-0 animate-pulse">
                <div className="h-9 w-28 bg-slate-200/80 rounded-xl" />
                <div className="h-9 w-24 bg-slate-200/80 rounded-xl" />
            </div>
        );
    }

    const currentUser = authStore.getUser();
    const isManagerRole = Boolean(
        currentUser?.role === 'admin' ||
        currentUser?.role === 'owner' ||
        currentUser?.role === 'manager' ||
        currentUser?.is_superuser
    );

    // Trường hợp 1: Chưa có ca trực nào đang mở (cụm trạng thái + nút gọn cùng hàng tab)
    if (!activeShift) {
        return (
            <div className="flex items-center gap-1.5 shrink-0">
                <span
                    className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 text-xs font-semibold whitespace-nowrap shrink-0"
                    title={
                        isManagerRole
                            ? 'Hiện chưa có nhân viên nào mở ca trực tại quầy. Bạn có thể mở ca trực tiếp hoặc đợi nhân viên nhận ca.'
                            : 'Chưa có ca trực đang mở. Vui lòng mở ca trực để quản lý két tiền mặt và lập Z-Report.'
                    }
                >
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                    <span>Trống ca trực</span>
                </span>

                <button
                    type="button"
                    onClick={onOpenShift}
                    className="h-9 px-3 bg-blue-50 hover:bg-blue-100 text-blue-600 border border-blue-200 text-xs font-bold rounded-xl transition inline-flex items-center justify-center gap-1 cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
                    title="Mở ca trực thu ngân để quản lý quỹ tiền mặt & đối soát Z-Report"
                >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>Mở ca trực</span>
                </button>
            </div>
        );
    }

    // Trường hợp 2: Đang có ca trực mở (badge xanh gọn kèm tooltip chi tiết dòng tiền + nút Z-Report & Chốt ca)
    const summary = activeShift.realtime_summary || activeShift.current_summary || {};
    const openingCash = Number(summary.opening_cash ?? activeShift.opening_cash ?? 0);
    const cashIn = Number(summary.cash_in ?? summary.total_cash_in ?? activeShift.total_cash_in ?? 0);
    const cashOut = Number(summary.cash_out ?? summary.total_cash_out ?? activeShift.total_cash_out ?? 0);
    const expectedCash = Number(summary.expected_cash ?? (openingCash + cashIn - cashOut));
    const transferIn = Number(summary.transfer_in ?? summary.total_transfer_in ?? activeShift.total_transfer_in ?? 0);
    const cardIn = Number(summary.card_in ?? summary.total_card_in ?? activeShift.total_card_in ?? 0);

    const cashierName = activeShift.user_name || 'Thu ngân';
    const shiftTooltip = [
        `${activeShift.shift_type_display || activeShift.shift_type || 'Ca trực'} (#${activeShift.shift_code || activeShift.id})`,
        `Thu ngân: ${activeShift.is_own_shift ? `Bạn (${cashierName})` : cashierName} • Mở lúc ${formatDateTime(activeShift.opened_at)}`,
        `Tiền đầu ca: ${formatCurrency(openingCash)} | Thu tiền mặt: +${formatCurrency(cashIn)}${cashOut > 0 ? ` | Chi tiền mặt: -${formatCurrency(cashOut)}` : ''}`,
        `Tiền trong két: ${formatCurrency(expectedCash)} | VietQR & Thẻ: ${formatCurrency(transferIn + cardIn)}`
    ].join('\n');

    const canCloseShift = Boolean(activeShift.is_own_shift || isManagerRole);

    return (
        <div className="flex items-center gap-1.5 shrink-0">
            <span
                title={shiftTooltip}
                className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold whitespace-nowrap max-w-[230px] cursor-help"
            >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <span className="truncate">
                    Đang mở ca · <strong className="font-bold">{cashierName}</strong>
                </span>
            </span>

            <button
                type="button"
                onClick={() => onViewZReport(activeShift.id)}
                className="h-9 w-9 bg-white hover:bg-slate-50 text-slate-600 hover:text-blue-600 border border-slate-200 hover:border-blue-200 rounded-xl transition inline-flex items-center justify-center cursor-pointer active:scale-95 shrink-0"
                title={`Xem nhanh sổ quỹ & báo cáo Z-Report (Tiền trong két: ${formatCurrency(expectedCash)})`}
            >
                <Printer className="w-3.5 h-3.5" />
            </button>

            {canCloseShift ? (
                <button
                    type="button"
                    onClick={() => onCloseShift(activeShift)}
                    className="h-9 px-3 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-xs font-bold rounded-xl transition inline-flex items-center justify-center gap-1 cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
                    title={
                        isManagerRole && !activeShift.is_own_shift
                            ? 'Quyền Quản lý: Can thiệp đóng ca quầy và lập Z-Report'
                            : 'Kiểm đếm tiền két và chốt ca bàn giao (Z-Report)'
                    }
                >
                    <LogOut className="w-3.5 h-3.5 shrink-0" />
                    <span>Chốt ca</span>
                </button>
            ) : (
                <span
                    className="h-9 px-2.5 inline-flex items-center gap-1 rounded-xl bg-slate-50 text-slate-400 border border-slate-200 text-[11px] font-medium whitespace-nowrap shrink-0"
                    title={`${cashierName} đang phụ trách kết ca này`}
                >
                    <Lock className="w-3 h-3 shrink-0" />
                    <span>Đang trực</span>
                </span>
            )}
        </div>
    );
}
