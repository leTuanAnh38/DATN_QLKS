import React from 'react';
import { Award, Crown, Zap, ShieldCheck, CheckCircle2, Lightbulb } from 'lucide-react';

const formatTierShort = (name) => {
    if (!name) return 'Đồng';
    return String(name).replace(/\s*\([^)]*\)\s*/g, '').trim() || 'Đồng';
};

const formatTierLabel = (name) => {
    const short = formatTierShort(name);
    return /^hạng\s+/i.test(short) ? short : `Hạng ${short}`;
};

export default function MembershipCard({ user }) {
    if (!user) return null;

    // Lấy thông tin Hạng thẻ hiện tại và điểm
    const currentTier = user.current_tier || {
        name: user.guest_profile?.vip_tier || 'Đồng (Bronze)',
        code: 'BRONZE',
        min_points: 0,
        discount_percent: 0,
        badge_color: 'from-amber-700 via-amber-800 to-amber-950',
    };

    const totalPoints = Number(user.total_points ?? user.guest_profile?.loyalty_points ?? 0);
    const nextTier = user.next_tier_info;

    // Tính % hoàn thành của thanh tiến trình
    const calculateProgress = () => {
        if (!nextTier) return 100;
        const currentMin = currentTier.min_points || 0;
        const nextMin = nextTier.min_points || 100;
        if (nextMin <= currentMin) return 100;
        const progress = ((totalPoints - currentMin) / (nextMin - currentMin)) * 100;
        return Math.min(Math.max(Math.round(progress), 8), 100);
    };

    // Định dạng giao diện thẻ ATM theo từng hạng
    const getCardTheme = (code) => {
        const c = String(code || '').toUpperCase();
        if (c.includes('DIAMOND') || c.includes('KIM CƯƠNG')) {
            return {
                bg: 'bg-gradient-to-tr from-stone-950 via-slate-900 to-neutral-950 border-amber-400/50 text-amber-50 shadow-2xl shadow-black/80 ring-1 ring-amber-400/20',
                chip: 'from-amber-200 via-yellow-300 to-amber-400 border-amber-300',
                badgeBg: 'bg-amber-400/20 text-amber-300 border-amber-400/40',
                glow: 'bg-amber-400/15',
                tierLabel: 'DIAMOND VIP MEMBER',
                discountColor: 'text-amber-300'
            };
        }
        if (c.includes('GOLD') || c.includes('VÀNG')) {
            return {
                bg: 'bg-gradient-to-tr from-amber-800 via-amber-600 to-yellow-600 border-amber-300/60 text-amber-50 shadow-2xl shadow-amber-950/60 ring-1 ring-amber-300/30',
                chip: 'from-yellow-100 via-amber-200 to-yellow-400 border-yellow-200',
                badgeBg: 'bg-amber-900/40 text-yellow-200 border-yellow-300/50',
                glow: 'bg-yellow-300/25',
                tierLabel: 'GOLD VIP MEMBER',
                discountColor: 'text-yellow-200'
            };
        }
        if (c.includes('SILVER') || c.includes('BẠC')) {
            return {
                bg: 'bg-gradient-to-tr from-slate-800 via-zinc-700 to-slate-900 border-slate-300/50 text-slate-100 shadow-xl shadow-slate-950/60 ring-1 ring-slate-400/20',
                chip: 'from-slate-100 via-zinc-200 to-slate-300 border-slate-300',
                badgeBg: 'bg-white/15 text-slate-100 border-white/30',
                glow: 'bg-white/20',
                tierLabel: 'SILVER MEMBER',
                discountColor: 'text-slate-200'
            };
        }
        // Mặc định: Bronze (Đồng Ánh Kim)
        return {
            bg: 'bg-gradient-to-tr from-stone-900 via-amber-950 to-stone-950 border-amber-700/50 text-amber-100 shadow-xl shadow-amber-950/60 ring-1 ring-amber-600/20',
            chip: 'from-amber-200 via-amber-300 to-amber-500 border-amber-400',
            badgeBg: 'bg-amber-500/20 text-amber-200 border-amber-500/40',
            glow: 'bg-amber-500/20',
            tierLabel: 'BRONZE MEMBER',
            discountColor: 'text-amber-300'
        };
    };

    const theme = getCardTheme(currentTier.code || currentTier.name);
    const progressPercent = calculateProgress();
    const discountVal = Number(currentTier.discount_percent) || 0;
    const pointsNeeded = nextTier ? Math.max(0, Number(nextTier.points_needed || 0)) : 0;
    const spendNeededVND = pointsNeeded * 100000;
    const currentTierShort = formatTierShort(currentTier.name);
    const currentTierLabel = formatTierLabel(currentTier.name);
    const nextTierShort = nextTier ? formatTierShort(nextTier.name) : '';
    const nextTierLabel = nextTier ? formatTierLabel(nextTier.name) : '';
    const nextTierTargetPoints = nextTier
        ? Number(nextTier.min_points || (totalPoints + pointsNeeded))
        : totalPoints;

    return (
        <div className="bg-gradient-to-b from-white via-amber-50/15 to-white rounded-3xl p-4 sm:p-7 shadow-xl border border-amber-100/60 relative overflow-hidden mb-8 sm:mb-10">
            {/* Tiêu đề Box */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-5 border-b border-amber-100/60 mb-6">
                <div className="min-w-0">
                    <div className="flex items-start sm:items-center gap-2.5">
                        <span className="p-2 rounded-xl bg-amber-50 text-amber-700 border border-amber-200/60 shrink-0">
                            <Award className="w-5 h-5" />
                        </span>
                        <h2 className="font-serif text-lg sm:text-2xl font-bold text-slate-900 leading-snug">
                            Thẻ Khách Hàng Thân Thiết
                        </h2>
                    </div>
                    <p className="text-xs text-slate-500 mt-1.5 sm:mt-1 tabular-nums">
                        Tích 1 điểm cho mỗi 100.000 đ thanh toán thành công. Tự động thăng hạng thẻ và nhận chiết khấu phòng.
                    </p>
                </div>
                {discountVal <= 0 && (
                    <div className="flex items-center gap-2 shrink-0">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] sm:text-xs font-semibold bg-amber-50/80 text-amber-800 border border-amber-200/80 whitespace-nowrap">
                            <Award className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span className="sm:hidden">Hội viên khởi đầu • Tích điểm</span>
                            <span className="hidden sm:inline">Hội viên khởi đầu • Tích điểm thăng hạng</span>
                        </span>
                    </div>
                )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-center">
                {/* 1. THẺ THÀNH VIÊN ẢO (VIRTUAL ATM MEMBERSHIP CARD) */}
                <div className="lg:col-span-5 flex justify-center">
                    <div
                        className={`w-full max-w-[370px] min-h-[215px] sm:h-[225px] rounded-2xl p-5 sm:p-6 ${theme.bg} border shadow-2xl relative flex flex-col justify-between overflow-hidden select-none transition-all duration-300 hover:scale-[1.02] hover:shadow-3xl`}
                    >
                        {/* Hiệu ứng tia sáng phản quang kim loại */}
                        <div className={`absolute -right-16 -top-16 w-52 h-52 rounded-full blur-3xl pointer-events-none ${theme.glow}`} />
                        <div className="absolute inset-0 bg-gradient-to-b from-white/10 to-transparent pointer-events-none" />

                        {/* Top: Hotel Brand & Tier Badge */}
                        <div className="flex justify-between items-start gap-2 z-10">
                            <div className="min-w-0 flex-1">
                                <span className="text-[9px] sm:text-[9.5px] tracking-[0.12em] sm:tracking-[0.14em] font-extrabold uppercase opacity-85 block text-white/90 whitespace-nowrap truncate">
                                    <span className="sm:hidden">TA CLUB • ĐÀ NẴNG</span>
                                    <span className="hidden sm:inline">TA ĐÀ NẴNG LUXURY RESORT &amp; HOTEL</span>
                                </span>
                                <h3 className="text-sm sm:text-base font-black tracking-wide sm:tracking-wider flex items-center gap-1.5 mt-0.5 uppercase drop-shadow-sm min-w-0">
                                    <Crown className="w-4 h-4 text-amber-300 shrink-0" />
                                    <span className="truncate">{currentTierLabel}</span>
                                </h3>
                            </div>

                            {/* Chip ATM giả lập mạ kim loại */}
                            <div className="flex items-center gap-2 shrink-0">
                                <div className={`w-10 h-7 sm:w-11 sm:h-8 rounded-md bg-gradient-to-tr ${theme.chip} border flex items-center justify-center shadow-md relative overflow-hidden`}>
                                    <div className="w-6 h-4 sm:w-7 sm:h-5 border border-black/20 rounded-xs grid grid-cols-2 gap-0.5 p-0.5">
                                        <div className="bg-black/10 rounded-xs" />
                                        <div className="bg-black/10 rounded-xs" />
                                    </div>
                                </div>
                                {/* Biểu tượng sóng Contactless (ẩn < xs 384px để thẻ rộng thoáng trên 375px) */}
                                <div className="hidden xs:block text-white/60">
                                    <svg className="w-5 h-5 rotate-90" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M12 2a10 10 0 0 1 10 10" />
                                        <path d="M12 6a6 6 0 0 1 6 6" />
                                        <path d="M12 10a2 2 0 0 1 2 2" />
                                    </svg>
                                </div>
                            </div>
                        </div>

                        {/* Middle: Điểm tích lũy & Mã thẻ dập nổi */}
                        <div className="my-auto z-10">
                            <div className="flex flex-wrap justify-between items-end gap-2">
                                <div className="min-w-0">
                                    <span className="text-[10px] uppercase tracking-widest opacity-75 block">
                                        Tổng điểm tích lũy
                                    </span>
                                    <div className="text-2xl xs:text-3xl font-black tracking-tight flex items-baseline gap-1.5 tabular-nums">
                                        {totalPoints.toLocaleString('vi-VN')}
                                        <span className="text-xs font-semibold tracking-wider opacity-80">ĐIỂM</span>
                                    </div>
                                </div>
                                <div className="text-right shrink-0">
                                    <span className={`text-[11px] sm:text-xs font-bold px-2.5 py-1 rounded-full border backdrop-blur-md inline-block ${theme.badgeBg}`}>
                                        {discountVal > 0 ? `Giảm ${discountVal}% giá phòng` : 'Hội viên tích điểm'}
                                    </span>
                                </div>
                            </div>
                            <div className="font-mono text-[11px] tracking-[0.25em] opacity-60 mt-1">
                                TA-{String(user.id || '0001').padStart(4, '0')} •••• {new Date().getFullYear()}
                            </div>
                        </div>

                        {/* Bottom: Tên chủ thẻ & Loại thẻ */}
                        <div className="flex justify-between items-end gap-2 z-10 border-t border-white/20 pt-2.5">
                            <div className="min-w-0 flex-1">
                                <span className="text-[9px] uppercase tracking-widest opacity-70 block">
                                    Chủ thẻ thành viên
                                </span>
                                <span className="font-bold text-xs sm:text-sm tracking-wider uppercase drop-shadow-sm block truncate">
                                    {user.full_name || `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username}
                                </span>
                            </div>
                            <div className="text-right shrink-0">
                                <span className="text-[10px] font-extrabold tracking-widest opacity-80 whitespace-nowrap">
                                    {theme.tierLabel}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* 2. THANH TIẾN TRÌNH & THÔNG TIN LÊN HẠNG KẾ TIẾP */}
                <div className="lg:col-span-7 space-y-5">
                    {/* Hộp tiến trình */}
                    <div className="bg-slate-50/90 rounded-2xl p-4 sm:p-5 border border-slate-200/70">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                            <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-semibold text-slate-700 text-sm">
                                    Cấp bậc hội viên:
                                </span>
                                <span className="font-bold text-slate-900 text-sm">
                                    {currentTierLabel}
                                </span>
                            </div>

                            {nextTier ? (
                                <span className="text-xs font-semibold px-3 py-1 bg-amber-50 text-amber-800 rounded-full border border-amber-200/80 inline-flex items-center gap-1.5 leading-snug max-w-full tabular-nums">
                                    <Zap className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                    <span>Còn {pointsNeeded.toLocaleString('vi-VN')} điểm lên hạng {nextTierShort}</span>
                                </span>
                            ) : (
                                <span className="text-xs font-semibold px-3 py-1 bg-emerald-50 text-emerald-700 rounded-full border border-emerald-200 inline-flex items-center gap-1 leading-snug max-w-full">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                    <span>Hạng cao nhất ({currentTierShort})</span>
                                </span>
                            )}
                        </div>

                        {/* Chỉ số tiến độ đối xứng phía trên thanh chạy */}
                        <div className="flex items-center justify-between gap-2 text-xs mb-1.5 tabular-nums">
                            <span className="font-medium text-slate-500">{currentTierLabel}</span>
                            <span className="font-medium text-slate-600">
                                {nextTier
                                    ? `${totalPoints.toLocaleString('vi-VN')} / ${nextTierTargetPoints.toLocaleString('vi-VN')} điểm`
                                    : `${totalPoints.toLocaleString('vi-VN')} điểm`}
                            </span>
                            {nextTier && (
                                <span className="font-medium text-amber-700">{nextTierLabel}</span>
                            )}
                        </div>

                        {/* Thanh Progress Bar */}
                        <div className="w-full bg-slate-200 h-3 rounded-full overflow-hidden shadow-inner relative p-0.5">
                            <div
                                className="bg-gradient-to-r from-amber-600 via-amber-500 to-amber-700 h-full rounded-full transition-all duration-700 ease-out shadow-xs"
                                style={{ width: `${progressPercent}%` }}
                            />
                        </div>

                        {/* Câu thông báo tiến trình nổi bật */}
                        <div className="mt-3 text-xs text-slate-600 leading-relaxed tabular-nums">
                            {nextTier ? (
                                <div className="flex items-start gap-1.5">
                                    <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                                    <span>
                                        Quý khách đang có <strong className="text-slate-900 font-bold">{totalPoints.toLocaleString('vi-VN')} điểm</strong>. Cần chi tiêu thêm{' '}
                                        <strong className="text-amber-700 font-bold whitespace-nowrap">{spendNeededVND.toLocaleString('vi-VN')} đ</strong> (tương đương{' '}
                                        <strong className="text-amber-700 font-bold whitespace-nowrap">{pointsNeeded.toLocaleString('vi-VN')} điểm</strong>) để lên hạng{' '}
                                        <strong className="text-slate-900 font-bold">{nextTierShort}</strong> — hưởng ưu đãi giảm {Number(nextTier.discount_percent)}% cho các lần đặt phòng tiếp theo.
                                    </span>
                                </div>
                            ) : (
                                <div className="flex items-start gap-1.5 text-emerald-700">
                                    <Award className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                                    <span>
                                        {discountVal > 0
                                            ? `Chúc mừng quý khách đã đạt mức điểm cao nhất trong hệ thống và nhận toàn bộ quyền lợi giảm giá ${discountVal}% trọn đời!`
                                            : 'Chúc mừng quý khách đã đạt hạng thành viên cao nhất trong hệ thống với đầy đủ đặc quyền trọn đời!'}
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Lưới đặc quyền & Quy tắc */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="p-3.5 rounded-xl border border-slate-200/80 bg-white flex items-start gap-3">
                            <div className="p-2 rounded-lg bg-amber-50 text-amber-700 border border-amber-100 shrink-0">
                                <Zap className="w-4 h-4" />
                            </div>
                            <div>
                                <h4 className="text-xs font-bold text-slate-800 tabular-nums">Tích điểm: 100.000 đ = 1 điểm</h4>
                                <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                                    Cứ mỗi 100.000 đ thanh toán thành công lúc trả phòng sẽ tự động cộng 1 điểm.
                                </p>
                            </div>
                        </div>

                        <div className="p-3.5 rounded-xl border border-slate-200/80 bg-white flex items-start gap-3">
                            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600 shrink-0">
                                <ShieldCheck className="w-4 h-4" />
                            </div>
                            <div>
                                <h4 className="text-xs font-bold text-slate-800">
                                    {discountVal > 0 ? `Giảm trực tiếp ${discountVal}% tiền phòng` : 'Ưu đãi tiền phòng khi thăng hạng'}
                                </h4>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                    {discountVal > 0
                                        ? 'Áp dụng tự động trừ vào tổng tiền phòng tại bước xác nhận thanh toán đặt phòng.'
                                        : (nextTier
                                            ? `Thăng hạng ${nextTierShort} để nhận ngay ưu đãi giảm ${Number(nextTier.discount_percent)}% cho mọi đơn phòng.`
                                            : 'Áp dụng chiết khấu đặc quyền cho mọi đơn đặt phòng.')
                                    }
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
