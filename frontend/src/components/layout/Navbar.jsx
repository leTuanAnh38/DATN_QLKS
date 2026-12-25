import React, { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../store/authStore';
import { authService } from '../../services/authService';
import { resolveMediaUrl } from '../../utils/mediaUrl';
import api from '../../services/api';
import ChangePasswordModal from '../auth/ChangePasswordModal';
import LogoutConfirmModal from '../common/LogoutConfirmModal';
import UserAvatar from '../common/UserAvatar';
import NotificationBell from '../common/NotificationBell';
import { isStaffRole, getRoleTitle } from '../../utils/permission';
import { useHotelSettings } from '../../store/hotelSettingStore';
import { useScrolled, prefersReducedMotion } from '../../hooks/useMotion';
import { Phone, CalendarClock, User, KeyRound, LayoutDashboard } from 'lucide-react';

const getAvatarUrl = (avatar) => resolveMediaUrl(avatar, null);

export default function Navbar({
    actionText = 'Đặt phòng ngay',
    actionLink = '/rooms',
    onActionClick = null
}) {
    const location = useLocation();
    const navigate = useNavigate();
    const { user, isAuthenticated, logout } = useAuth();

    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [userMenuOpen, setUserMenuOpen] = useState(false);
    const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
    const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
    const [isLoggingOut, setIsLoggingOut] = useState(false);
    const [drawerTop, setDrawerTop] = useState(64);
    const isScrolled = useScrolled(24);
    const userMenuRef = useRef(null);
    const headerRef = useRef(null);

    // Thông tin thương hiệu & Logo động từ cài đặt hệ thống
    const { settings } = useHotelSettings();
    const hotelNameDisplay = settings?.hotel_name ? `${settings.hotel_name.toUpperCase()} LUXURY COLLECTION` : 'KHÁCH SẠN TA ĐÀ NẴNG LUXURY COLLECTION';
    const hotlineDisplay = settings?.hotline || '1900 8899';

    // Tự động đóng dropdown khi click ra ngoài
    useEffect(() => {
        function handleClickOutside(event) {
            if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
                setUserMenuOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('touchstart', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('touchstart', handleClickOutside);
        };
    }, []);

    // Đồng bộ vị trí top của Mobile Drawer (fixed) ngay sát dưới Header mà không đặt body overflow:hidden (tránh phá hỏng position:sticky khi đang cuộn ở Footer)
    useEffect(() => {
        if (!mobileMenuOpen) return undefined;
        const syncDrawerTop = () => {
            if (headerRef.current) {
                const bottom = Math.round(headerRef.current.getBoundingClientRect().bottom);
                setDrawerTop(bottom > 0 ? bottom : 64);
            }
        };
        syncDrawerTop();
        window.addEventListener('resize', syncDrawerTop);
        window.addEventListener('scroll', syncDrawerTop, { passive: true });
        return () => {
            window.removeEventListener('resize', syncDrawerTop);
            window.removeEventListener('scroll', syncDrawerTop);
        };
    }, [mobileMenuOpen, isScrolled]);

    // Tự động đóng menu khi chuyển trang
    useEffect(() => {
        setMobileMenuOpen(false);
        setUserMenuOpen(false);
    }, [location.pathname]);

    // Lấy ký tự viết tắt của tên để tạo Avatar mặc định
    const getInitials = (name) => {
        if (!name) return 'TA';
        const parts = name.trim().split(/\s+/);
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    };

    const handleRequestLogout = () => {
        setUserMenuOpen(false);
        setMobileMenuOpen(false);
        setIsLogoutModalOpen(true);
    };

    const handleConfirmLogout = async () => {
        try {
            setIsLoggingOut(true);
            await authService.logout();
            setIsLogoutModalOpen(false);
            navigate('/');
        } catch (err) {
            console.error('Logout error:', err);
            setIsLogoutModalOpen(false);
            navigate('/');
        } finally {
            setIsLoggingOut(false);
        }
    };

    const navItems = [
        {
            name: 'Trang chủ',
            path: '/',
            isActive: (path) => path === '/'
        },
        {
            name: 'Phòng nghỉ',
            path: '/rooms',
            isActive: (path) => path === '/rooms' || path.startsWith('/rooms/') || path.startsWith('/room/')
        },
        {
            name: 'Đặt đoàn',
            path: '/corporate-booking',
            isActive: (path) => path.startsWith('/corporate-booking')
        },
        {
            name: 'Dịch vụ',
            path: '/services',
            isActive: (path) => path.startsWith('/services') || path.startsWith('/menu')
        },
        {
            name: 'Ưu đãi',
            path: '/promotions',
            isActive: (path) => path.startsWith('/promotions')
        },
        {
            name: 'Tin tức',
            path: '/news',
            isActive: (path) => path.startsWith('/news')
        },
        {
            name: 'Liên hệ',
            path: '/contact',
            isActive: (path) => path.startsWith('/contact')
        }
    ];

    const handleActionClick = (e) => {
        if (onActionClick) {
            e.preventDefault();
            onActionClick();
        }
    };

    const handleSameRouteScrollTop = (targetPath) => {
        if (location.pathname === targetPath) {
            window.scrollTo({
                top: 0,
                left: 0,
                behavior: prefersReducedMotion() ? 'auto' : 'smooth',
            });
        }
    };

    return (
        <>
            {/* 1. TOP ANNOUNCEMENT BAR (Ẩn trên mobile < sm để tiết kiệm chiều cao & tránh đè Popup Chuông) */}
            <div className="hidden sm:block bg-slate-50 text-slate-600 text-xs py-2 px-4 border-b border-slate-200 overflow-hidden">
                <div className="max-w-7xl mx-auto flex flex-nowrap justify-between items-center gap-2">
                    <div className="flex items-center space-x-2 sm:space-x-4 flex-1 min-w-0">
                        <span className="font-semibold tracking-wider text-amber-600 uppercase text-[10px] sm:text-[11px] truncate block">
                            {hotelNameDisplay}
                        </span>
                        <span className="hidden sm:inline text-slate-300 shrink-0">|</span>
                        <span className="hidden sm:inline-flex items-center gap-1 text-slate-500 shrink-0">
                            <span className="text-amber-500 font-bold">{'★'.repeat(settings?.stars || 3)}</span>
                            Tiêu Chuẩn {settings?.stars || 3} Sao Quốc Tế
                        </span>
                        {isAuthenticated && (
                            <>
                                <span className="hidden md:inline text-slate-300 shrink-0">|</span>
                                <span className="hidden md:inline text-amber-700 font-medium truncate">
                                     Kính chào Quý khách: <strong>{user?.full_name || user?.username}</strong>
                                </span>
                            </>
                        )}
                    </div>
                    <div className="flex items-center space-x-2 sm:space-x-4 text-slate-600 text-[11px] sm:text-xs shrink-0">
                        <a href={`tel:${hotlineDisplay.replace(/\s+/g, '')}`} className="flex items-center gap-1 hover:text-amber-700 cursor-pointer transition whitespace-nowrap">
                            <Phone className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-600 shrink-0" />
                            <span><span className="hidden sm:inline">Hotline: </span><strong className="text-slate-900">{hotlineDisplay}</strong></span>
                        </a>
                        <span className="hidden sm:inline text-slate-300">|</span>
                        <div className="hidden sm:flex items-center space-x-1 sm:space-x-2">
                            <span className="cursor-pointer hover:text-amber-700">🇻🇳 VND</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Backdrop làm mờ nền khi mở Mobile Drawer (dùng touch-none thay vì body overflow:hidden để không làm mất sticky header) */}
            {mobileMenuOpen && (
                <div
                    className="fixed inset-0 z-[54] bg-slate-900/40 backdrop-blur-[2px] touch-none xl:hidden animate-fadeIn"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-hidden="true"
                />
            )}

            {/* 2. HEADER NAVIGATION */}
            <header
                ref={headerRef}
                className={`sticky top-0 z-[55] border-b transition-all duration-300 ease-out ${
                    isScrolled
                        ? 'border-slate-200/75 shadow-[0_10px_30px_-14px_rgba(15,23,42,0.14)]'
                        : 'border-slate-200 shadow-xs'
                }`}
            >
                {/* Lớp nền kính mờ tách riêng để mix-blend-multiply trên Logo hòa tan hoàn toàn, không bị lộ viền trắng khi lướt qua ảnh */}
                <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-0 transition-all duration-300 ease-out ${
                        isScrolled
                            ? 'bg-white/88 backdrop-blur-xl'
                            : 'bg-white'
                    }`}
                />
                <div
                    className={`relative max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4 xl:gap-6 transition-all duration-300 ease-out ${
                        isScrolled ? 'h-14 sm:h-[60px]' : 'h-16 sm:h-[68px]'
                    }`}
                >
                    {/* Brand Logo: Khung huy hiệu tròn sang trọng, không lộ viền vuông trên nền kính mờ */}
                    <Link
                        to="/"
                        onClick={() => handleSameRouteScrollTop('/')}
                        className="flex items-center space-x-2 sm:space-x-3 cursor-pointer group min-w-0 flex-1 xl:flex-none xl:shrink-0"
                    >
                        {settings?.logo_url ? (
                            <div
                                className={`${
                                    isScrolled ? 'w-10 h-10 sm:w-11 sm:h-11' : 'w-10 h-10 sm:w-12 sm:h-12'
                                } rounded-full bg-white flex items-center justify-center overflow-hidden shrink-0 group-hover:scale-105 transition-all duration-300`}
                            >
                                <img
                                    src={resolveMediaUrl(settings.logo_url)}
                                    alt={settings.hotel_name || 'Khách Sạn TA Đà Nẵng'}
                                    className="w-full h-full object-contain object-center scale-[1.08]"
                                />
                            </div>
                        ) : (
                            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-gradient-to-br from-slate-950 via-slate-900 to-amber-950 border border-amber-500/40 flex items-center justify-center shadow-md shadow-slate-900/30 shrink-0 group-hover:scale-105 transition-transform">
                                <span className="text-amber-400 font-serif font-black text-base sm:text-xl tracking-tighter">TA</span>
                            </div>
                        )}
                        <div className="flex flex-col min-w-0">
                            <span className="font-serif font-bold text-slate-900 text-[13px] xs:text-sm sm:text-base xl:text-lg leading-tight tracking-wide truncate sm:whitespace-nowrap group-hover:text-amber-700 transition-colors">
                                {settings?.hotel_name || 'KHÁCH SẠN TA ĐÀ NẴNG'}
                            </span>
                            <span className="text-[9px] sm:text-[10px] xl:text-[11px] font-semibold text-amber-700 tracking-wider sm:tracking-[0.18em] uppercase truncate sm:whitespace-nowrap hidden xs:block sm:block">
                                {settings?.hotel_slogan || `3-STAR LUXURY RESORT & HOTEL`}
                            </span>
                        </div>
                    </Link>

                    {/* Desktop Navigation Links */}
                    <nav className="hidden xl:flex items-center space-x-4 2xl:space-x-6 text-[13px] 2xl:text-sm font-medium shrink-0">
                        {navItems.map((item) => {
                            const active = item.isActive(location.pathname);
                            return (
                                <Link
                                    key={item.path}
                                    to={item.path}
                                    onClick={() => handleSameRouteScrollTop(item.path)}
                                    className={`nav-link-luxury whitespace-nowrap transition-colors duration-200 py-1 ${
                                        active
                                            ? 'nav-link-active text-amber-700 font-bold'
                                            : 'text-slate-700 hover:text-amber-700'
                                    }`}
                                >
                                    {item.name}
                                </Link>
                            );
                        })}
                    </nav>

                    {/* Header Actions */}
                    <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
                        {/* Nút Đặt phòng ngay hiện đại, sang trọng */}
                        <Link
                            to={actionLink}
                            onClick={handleActionClick}
                            className="btn-luxury-shine hidden sm:inline-flex items-center gap-2 px-3.5 xl:px-4.5 py-2.5 bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800 text-white font-bold text-xs xl:text-[13px] rounded-xl shadow-[0_8px_20px_-6px_rgba(2,132,199,0.45)] hover:shadow-[0_12px_24px_-6px_rgba(2,132,199,0.55)] ring-1 ring-inset ring-white/20 hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 whitespace-nowrap shrink-0 group cursor-pointer"
                        >
                            <svg className="w-4 h-4 text-white/95 group-hover:scale-110 transition-transform shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                            </svg>
                            <span className="tracking-wide">{actionText}</span>
                            <span className="w-4 h-4 rounded-full bg-white/20 flex items-center justify-center text-[10px] group-hover:translate-x-0.5 transition-transform shrink-0">
                                →
                            </span>
                        </Link>

                        {/* AUTH SECTION: NÚT ĐĂNG NHẬP HOẶC AVATAR MẶC ĐỊNH KHI ĐÃ ĐĂNG NHẬP */}
                        {!isAuthenticated ? (
                            // Khi CHƯA đăng nhập: Hiển thị Nút Đăng nhập hiện đại
                            <Link
                                to="/login"
                                className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 xl:px-3.5 min-h-[40px] py-2 xl:py-2.5 rounded-xl text-xs xl:text-[13px] font-semibold text-slate-700 hover:text-slate-950 bg-slate-50/90 hover:bg-white border border-slate-200 hover:border-amber-400 shadow-xs hover:shadow-md hover:shadow-amber-900/10 hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 whitespace-nowrap shrink-0 group cursor-pointer"
                            >
                                <div className="w-5 h-5 rounded-lg bg-white border border-slate-200 group-hover:border-amber-400 group-hover:bg-amber-600 text-slate-600 group-hover:text-white flex items-center justify-center transition-all duration-200 shrink-0">
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                                    </svg>
                                </div>
                                <span className="tracking-tight">Đăng nhập</span>
                            </Link>
                        ) : (
                            // Khi ĐÃ đăng nhập thành công: Hiển thị CHUÔNG THÔNG BÁO và AVATAR MẶC ĐỊNH
                            <div className="flex items-center gap-1 sm:gap-3">
                                <NotificationBell />
                                <div className="relative" ref={userMenuRef}>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setMobileMenuOpen(false);
                                            setUserMenuOpen((prev) => !prev);
                                        }}
                                        className="min-w-[40px] min-h-[40px] flex items-center justify-center cursor-pointer hover:scale-105 transition-all duration-200 relative focus:outline-none focus:ring-2 focus:ring-blue-400 rounded-full"
                                        title={`Tài khoản: ${user?.full_name || user?.username}`}
                                    >
                                    <UserAvatar
                                        avatar={user?.avatar}
                                        name={user?.full_name || user?.username}
                                        role={user?.role}
                                        size="md"
                                        border={true}
                                        showOnline={true}
                                    />
                                </button>

                                {/* Dropdown Menu tài khoản */}
                                {userMenuOpen && (
                                    <div className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto bg-white rounded-2xl shadow-2xl border border-slate-200 py-2.5 z-50 animate-popover origin-top-right divide-y divide-slate-100">
                                        {/* Header: Thông tin user */}
                                        <div className="px-4 py-2">
                                            <div className="font-bold text-slate-900 text-sm truncate">
                                                {user?.full_name || user?.username}
                                            </div>
                                            <div className="text-xs text-slate-500 truncate">
                                                {user?.email || user?.phone_number || 'Khách hàng thân thiết'}
                                            </div>
                                            <div className="mt-1.5 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                                ★ {getRoleTitle(user?.role, user?.current_tier?.name || user?.guest_profile?.vip_tier)}
                                            </div>
                                        </div>

                                        {/* 1. Hồ sơ của tôi, 2. Mã giảm giá của tôi, 3. Lịch sử đặt phòng, 4. Đổi mật khẩu */}
                                        <div className="py-1">
                                            {/* Mục quản trị dành cho Ban Quản Lý & Nhân Viên */}
                                            {isStaffRole(user) && (
                                                <Link
                                                    to="/admin"
                                                    onClick={() => setUserMenuOpen(false)}
                                                    className="w-full flex items-center gap-3 px-4 py-2.5 text-sm font-bold text-amber-900 bg-amber-50/90 hover:bg-amber-100/90 transition text-left cursor-pointer border-b border-amber-200/80 mb-1"
                                                >
                                                    <span className="w-5 h-5 flex items-center justify-center shrink-0 text-amber-700">
                                                        <svg className="w-4 h-4 text-amber-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                                        </svg>
                                                    </span>
                                                    <span className="truncate">Cổng Quản Trị & Bàn Làm Việc</span>
                                                </Link>
                                            )}

                                            {/* Nút 1: Hồ sơ của tôi (chuyển sang trang riêng) */}
                                            <Link
                                                to="/profile"
                                                onClick={() => setUserMenuOpen(false)}
                                                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-amber-50/50 hover:text-amber-800 transition text-left cursor-pointer"
                                            >
                                                <span className="w-5 h-5 flex items-center justify-center shrink-0 text-slate-600">
                                                    <svg className="w-4 h-4 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                                                    </svg>
                                                </span>
                                                <span className="truncate">Hồ sơ của tôi</span>
                                            </Link>

                                            {/* Nút 2: Mã giảm giá của tôi */}
                                            <Link
                                                to="/promotions"
                                                onClick={() => setUserMenuOpen(false)}
                                                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-amber-50/50 hover:text-amber-800 transition text-left cursor-pointer"
                                            >
                                                <span className="w-5 h-5 flex items-center justify-center shrink-0 text-slate-600">
                                                    <svg className="w-4 h-4 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z" />
                                                    </svg>
                                                </span>
                                                <span className="truncate">Mã giảm giá của tôi</span>
                                            </Link>

                                            {/* Nút 3: Lịch sử đặt phòng */}
                                            <Link
                                                to="/booking-history"
                                                onClick={() => setUserMenuOpen(false)}
                                                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-amber-50/50 hover:text-amber-800 transition text-left cursor-pointer"
                                            >
                                                <span className="w-5 h-5 flex items-center justify-center shrink-0 text-slate-600">
                                                    <svg className="w-4 h-4 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                                                    </svg>
                                                </span>
                                                <span className="truncate">Lịch sử đặt phòng</span>
                                            </Link>

                                            {/* Nút 4: Đổi mật khẩu */}
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setUserMenuOpen(false);
                                                    setIsChangePasswordOpen(true);
                                                }}
                                                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-amber-50/50 hover:text-amber-800 transition text-left cursor-pointer"
                                            >
                                                <span className="w-5 h-5 flex items-center justify-center shrink-0 text-slate-600">
                                                    <svg className="w-4 h-4 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                                                    </svg>
                                                </span>
                                                <span className="truncate">Đổi mật khẩu</span>
                                            </button>
                                        </div>

                                        {/* Nút 5: Đăng xuất (màu đỏ) */}
                                        <div className="pt-1">
                                            <button
                                                type="button"
                                                onClick={handleRequestLogout}
                                                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50 hover:text-red-700 transition text-left cursor-pointer"
                                            >
                                                <span className="w-5 h-5 flex items-center justify-center shrink-0 text-red-600">
                                                    <svg className="w-4 h-4 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                                                    </svg>
                                                </span>
                                                <span className="truncate">Đăng xuất</span>
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                        {/* Mobile Menu Button */}
                        <button
                            type="button"
                            onClick={() => {
                                setUserMenuOpen(false);
                                if (!mobileMenuOpen && headerRef.current) {
                                    const bottom = Math.round(headerRef.current.getBoundingClientRect().bottom);
                                    setDrawerTop(bottom > 0 ? bottom : 64);
                                }
                                setMobileMenuOpen((prev) => !prev);
                            }}
                            className="xl:hidden min-w-[40px] min-h-[40px] p-2 rounded-lg text-slate-600 sm:hover:text-slate-900 sm:hover:bg-slate-100 active:bg-slate-100 focus:outline-none select-none touch-manipulation flex items-center justify-center cursor-pointer"
                            aria-label="Toggle Menu"
                            aria-expanded={mobileMenuOpen}
                        >
                            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                {mobileMenuOpen ? (
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                                ) : (
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
                                )}
                            </svg>
                        </button>
                    </div>
                </div>
            </header>

            {/* Mobile Navigation Drawer (render fixed ngang hàng header để luôn bám đúng khung nhìn ngay cả khi cuộn xuống Footer) */}
            {mobileMenuOpen && (
                <div
                    className="xl:hidden fixed left-0 right-0 z-[55] border-t border-slate-200 bg-white/98 backdrop-blur-xl px-4 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-2 shadow-xl overflow-y-auto overscroll-contain animate-drawer-down"
                    style={{
                        top: `${drawerTop}px`,
                        maxHeight: `calc(100dvh - ${drawerTop}px)`
                    }}
                >
                        {/* Mobile User Status */}
                        {isAuthenticated && (
                            <div className="p-2.5 sm:p-3.5 bg-slate-50 rounded-2xl mb-2 sm:mb-3 border border-slate-200/90 space-y-2 sm:space-y-2.5 shadow-xs">
                                <div className="flex items-center justify-between gap-2">
                                    <Link
                                        to="/profile"
                                        onClick={() => setMobileMenuOpen(false)}
                                        className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                                    >
                                        <UserAvatar
                                            avatar={user?.avatar}
                                            name={user?.full_name || user?.username}
                                            role={user?.role}
                                            size="md"
                                            border={true}
                                        />
                                        <div className="min-w-0">
                                            <div className="text-xs font-bold text-slate-900 truncate">
                                                {user?.full_name || user?.username}
                                            </div>
                                            <div className="text-[10px] text-slate-500 truncate">
                                                {user?.email || user?.phone_number}
                                            </div>
                                        </div>
                                    </Link>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        <span className="hidden xs:inline-block text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200 max-w-[100px] truncate">
                                            ★ {user?.current_tier?.name || user?.guest_profile?.vip_tier || 'Đồng'}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={handleRequestLogout}
                                            className="px-2.5 sm:px-3 py-1.5 min-h-[34px] sm:min-h-[38px] text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg transition cursor-pointer"
                                        >
                                            Thoát
                                        </button>
                                    </div>
                                </div>

                                {/* Menu tắt trên Mobile dành riêng cho khách hàng (Chỉ tô màu mục đang mở) */}
                                <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-1.5 sm:gap-2 text-xs">
                                    <Link
                                        to="/booking-history"
                                        onClick={() => setMobileMenuOpen(false)}
                                        className={`col-span-2 flex items-center gap-1.5 p-2 sm:p-2.5 min-h-[38px] sm:min-h-[42px] rounded-xl font-bold border transition ${
                                            location.pathname.startsWith('/booking-history')
                                                ? 'bg-amber-50 text-amber-800 border-amber-200/90'
                                                : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200/80'
                                        }`}
                                    >
                                        <CalendarClock className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${location.pathname.startsWith('/booking-history') ? 'text-amber-600' : 'text-sky-600'}`} />
                                        <span className="truncate">Lịch sử đặt phòng</span>
                                    </Link>
                                    <Link
                                        to="/profile"
                                        onClick={() => setMobileMenuOpen(false)}
                                        className={`flex items-center gap-1.5 p-2 sm:p-2.5 min-h-[38px] sm:min-h-[42px] rounded-xl font-bold border transition ${
                                            location.pathname.startsWith('/profile')
                                                ? 'bg-amber-50 text-amber-800 border-amber-200/90'
                                                : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200/80'
                                        }`}
                                    >
                                        <User className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${location.pathname.startsWith('/profile') ? 'text-amber-600' : 'text-slate-600'}`} />
                                        <span className="truncate">Hồ sơ cá nhân</span>
                                    </Link>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setMobileMenuOpen(false);
                                            setIsChangePasswordOpen(true);
                                        }}
                                        className="flex items-center gap-1.5 p-2 sm:p-2.5 min-h-[38px] sm:min-h-[42px] rounded-xl bg-white hover:bg-slate-100 text-slate-700 font-bold border border-slate-200/80 transition text-left cursor-pointer"
                                    >
                                        <KeyRound className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-600 shrink-0" />
                                        <span className="truncate">Đổi mật khẩu</span>
                                    </button>
                                </div>
                            </div>
                        )}

                        <div className="grid grid-cols-2 gap-1.5 sm:block sm:space-y-1">
                            {navItems.map((item) => {
                                const active = item.isActive(location.pathname);
                                return (
                                    <Link
                                        key={item.path}
                                        to={item.path}
                                        onClick={() => {
                                            setMobileMenuOpen(false);
                                            handleSameRouteScrollTop(item.path);
                                        }}
                                        className={`flex items-center min-h-[38px] sm:min-h-[42px] px-3 py-2 sm:py-2.5 rounded-xl sm:rounded-lg text-[13px] sm:text-sm font-medium transition last:odd:col-span-2 ${
                                            active
                                                ? 'bg-amber-50 text-amber-800 font-bold border border-amber-200/90 sm:border-0 sm:border-l-4 sm:border-amber-600'
                                                : 'bg-slate-50/70 sm:bg-transparent text-slate-700 hover:bg-amber-50/50 hover:text-amber-800 border border-slate-100 sm:border-0'
                                        }`}
                                    >
                                        <span className="truncate">{item.name}</span>
                                    </Link>
                                );
                            })}
                        </div>

                        <div className="pt-2.5 sm:pt-3 border-t border-slate-100 flex flex-col gap-1.5 sm:gap-2">
                            <Link
                                to={actionLink}
                                onClick={(e) => {
                                    setMobileMenuOpen(false);
                                    handleActionClick(e);
                                }}
                                className="w-full py-2.5 bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 text-white font-bold text-sm rounded-xl shadow-md shadow-sky-900/20 text-center flex items-center justify-center gap-2"
                            >
                                <svg className="w-4 h-4 text-white/95" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                </svg>
                                <span>{actionText}</span>
                            </Link>

                            {!isAuthenticated ? (
                                <Link
                                    to="/login"
                                    onClick={() => setMobileMenuOpen(false)}
                                    className="w-full min-h-[42px] py-2.5 text-center text-xs font-bold text-slate-800 bg-slate-50 hover:bg-white border border-slate-200 hover:border-amber-400 rounded-xl transition flex items-center justify-center gap-2"
                                >
                                    <div className="w-5 h-5 rounded-md bg-white border border-slate-200 text-slate-600 flex items-center justify-center">
                                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                                        </svg>
                                    </div>
                                    <span>Đăng nhập / Đăng ký</span>
                                </Link>
                            ) : (
                                isStaffRole(user) && (
                                    <Link
                                        to="/admin"
                                        onClick={() => setMobileMenuOpen(false)}
                                        className="w-full min-h-[42px] py-2.5 text-center text-xs font-bold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200/80 rounded-xl transition flex items-center justify-center gap-1.5"
                                    >
                                        <LayoutDashboard className="w-3.5 h-3.5 text-amber-700" />
                                        <span>Cổng Quản Trị & Bàn Làm Việc</span>
                                    </Link>
                                )
                            )}

                            {/* Đường dây nóng nhanh cho Mobile (do Topbar ẩn trên < sm) */}
                            <a
                                href={`tel:${hotlineDisplay.replace(/\s+/g, '')}`}
                                className="sm:hidden w-full min-h-[40px] py-2 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 transition"
                            >
                                <Phone className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                <span>Hotline 24/7: <strong className="text-slate-900">{hotlineDisplay}</strong></span>
                            </a>
                        </div>
                </div>
            )}

            {/* Modal Đổi Mật Khẩu */}
            <ChangePasswordModal
                isOpen={isChangePasswordOpen}
                onClose={() => setIsChangePasswordOpen(false)}
            />

            {/* Modal Xác Nhận Đăng Xuất */}
            <LogoutConfirmModal
                isOpen={isLogoutModalOpen}
                onClose={() => !isLoggingOut && setIsLogoutModalOpen(false)}
                onConfirm={handleConfirmLogout}
                isLoading={isLoggingOut}
                title="Xác Nhận Đăng Xuất"
                userName={user?.full_name || user?.username}
                message="Quý khách có chắc chắn muốn đăng xuất khỏi tài khoản không? Bạn sẽ cần đăng nhập lại để xem lịch sử đặt phòng và quản lý kỳ nghỉ của mình."
            />
        </>
    );
}
