import React from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowUp } from 'lucide-react';
import { useScrolled, prefersReducedMotion } from '../../hooks/useMotion';

/**
 * Nút nổi "Lên đầu trang" cho khu vực khách hàng.
 * Tự động hiện khi cuộn xuống vượt ngưỡng 400px và né gọn nút Trợ lý AI / thanh đặt phòng cố định trên mobile.
 */
export default function ScrollToTopButton() {
    const { pathname } = useLocation();
    const isVisible = useScrolled(400);

    // Ẩn trên trang quản trị /admin và trang đăng nhập /login
    if (pathname.startsWith('/admin') || pathname === '/login') {
        return null;
    }

    const isCorporatePage =
        pathname.startsWith('/corporate-booking') ||
        pathname.startsWith('/group-booking');
    const hasMobileStickyBar =
        pathname.startsWith('/rooms/') ||
        pathname.startsWith('/room/') ||
        pathname.startsWith('/checkout') ||
        isCorporatePage;

    const positionClass = isCorporatePage
        ? 'bottom-[10rem] right-4 xl:bottom-[5.75rem] xl:right-6'
        : hasMobileStickyBar
            ? 'bottom-[9rem] right-4 lg:bottom-[5.75rem] lg:right-6'
            : 'bottom-[5.25rem] right-4 sm:bottom-[5.75rem] sm:right-6';

    const handleScrollToTop = () => {
        window.scrollTo({
            top: 0,
            left: 0,
            behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        });
    };

    return (
        <button
            type="button"
            onClick={handleScrollToTop}
            aria-label="Quay lại đầu trang"
            title="Lên đầu trang"
            tabIndex={isVisible ? 0 : -1}
            aria-hidden={!isVisible}
            className={`print:hidden no-print fixed z-[85] ${positionClass} w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/95 hover:bg-sky-600 text-slate-700 hover:text-white backdrop-blur-lg border border-slate-200/90 hover:border-sky-600 shadow-[0_8px_24px_-6px_rgba(15,23,42,0.22)] hover:shadow-[0_12px_28px_-6px_rgba(2,132,199,0.42)] flex items-center justify-center transition-all duration-300 ease-out cursor-pointer active:scale-95 group ${
                isVisible
                    ? 'opacity-100 translate-y-0 pointer-events-auto'
                    : 'opacity-0 translate-y-4 pointer-events-none'
            }`}
        >
            <ArrowUp className="w-5 h-5 transition-transform duration-200 group-hover:-translate-y-0.5" />
        </button>
    );
}

