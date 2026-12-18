import React, { useState, useEffect, useMemo } from 'react';
import {
    ClipboardList,
    X,
    Search,
    RefreshCw,
    Wrench,
    DoorOpen,
    Package,
    AlertTriangle,
    Building2,
    ChevronLeft,
    ChevronRight,
    Camera,
    Image as ImageIcon,
    UserCheck,
    UserPlus,
    Loader2
} from 'lucide-react';
import roomService from '../../../../services/roomService';
import { resolveMediaUrl } from '../../../../utils/mediaUrl';

const resolveImageUrl = (url) => resolveMediaUrl(url, null);


export default function MaintenanceHistoryModal({
    isOpen,
    onClose,
    filterRoomId = null,
    filterRoomNumber = null,
    formatCurrency = (n) => `${Number(n || 0).toLocaleString('vi-VN')} ₫`,
    formatDate = (d) => d ? new Date(d).toLocaleDateString('vi-VN') : '—',
    assignableTechnicians = [],
    canAssignTechnician = false,
    onAssignTechnician,
}) {
    const [tickets, setTickets] = useState([]);
    const [isLoading, setIsLoading] = useState(false);
    const [assigningTicketId, setAssigningTicketId] = useState(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('all'); // 'all', 'fixing', 'completed'
    const [isGuestFaultFilter, setIsGuestFaultFilter] = useState('all'); // 'all', 'guest', 'hotel'
    const [previewPhoto, setPreviewPhoto] = useState(null);

    // Phân trang
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(6);

    useEffect(() => {
        if (isOpen) {
            fetchTickets();
        }
    }, [isOpen, filterRoomId]);

    // Reset về trang 1 khi thay đổi điều kiện lọc hoặc tìm kiếm
    useEffect(() => {
        setCurrentPage(1);
    }, [searchTerm, statusFilter, isGuestFaultFilter, filterRoomId]);

    const fetchTickets = async () => {
        setIsLoading(true);
        try {
            const params = {};
            if (filterRoomId) {
                params.room = filterRoomId;
            }
            const res = await roomService.getMaintenanceTickets(params);
            if (res && res.data) {
                // Hỗ trợ trường hợp phân trang pagination results hoặc mảng
                const list = Array.isArray(res.data) ? res.data : (res.data.results || []);
                setTickets(list);
            }
        } catch (err) {
            console.error('Lỗi tải lịch sử bảo trì:', err);
        } finally {
            setIsLoading(false);
        }
    };

    // Lọc dữ liệu theo search và bộ lọc, đồng thời đưa phiếu Đang sửa chữa lên ĐẦU danh sách
    const filteredTickets = useMemo(() => {
        const filtered = tickets.filter((t) => {
            const matchSearch =
                !searchTerm ||
                (t.ticket_code && t.ticket_code.toLowerCase().includes(searchTerm.toLowerCase())) ||
                (t.room_number && String(t.room_number).includes(searchTerm)) ||
                (t.equipment_name && t.equipment_name.toLowerCase().includes(searchTerm.toLowerCase())) ||
                (t.parts_replaced && t.parts_replaced.toLowerCase().includes(searchTerm.toLowerCase())) ||
                (t.technician_name && t.technician_name.toLowerCase().includes(searchTerm.toLowerCase()));

            const matchStatus =
                statusFilter === 'all' ||
                (statusFilter === 'fixing' && (t.status === 'fixing' || t.status === 'pending' || t.status === 'in_progress')) ||
                (statusFilter === 'completed' && t.status === 'completed');

            const matchFault =
                isGuestFaultFilter === 'all' ||
                (isGuestFaultFilter === 'guest' && t.is_guest_fault) ||
                (isGuestFaultFilter === 'hotel' && !t.is_guest_fault);

            return matchSearch && matchStatus && matchFault;
        });

        // Sắp xếp: Phiếu Đang sửa chữa (fixing / pending / in_progress) lên ĐẦU danh sách, Đã hoàn tất/Hủy xuống dưới
        return [...filtered].sort((a, b) => {
            const getPriority = (status) => {
                if (status === 'fixing' || status === 'pending' || status === 'in_progress') return 0;
                if (status === 'completed') return 1;
                return 2;
            };

            const pA = getPriority(a.status);
            const pB = getPriority(b.status);

            if (pA !== pB) {
                return pA - pB;
            }

            // Nếu cùng trạng thái, phiếu mới nhất lên trước
            const timeA = new Date(a.start_date || a.created_at || 0).getTime();
            const timeB = new Date(b.start_date || b.created_at || 0).getTime();
            if (timeB !== timeA) {
                return timeB - timeA;
            }
            return (b.id || 0) - (a.id || 0);
        });
    }, [tickets, searchTerm, statusFilter, isGuestFaultFilter]);

    // Tính toán phân trang
    const totalPages = Math.max(1, Math.ceil(filteredTickets.length / pageSize));
    const safePage = Math.min(currentPage, totalPages);

    const paginatedTickets = useMemo(() => {
        const start = (safePage - 1) * pageSize;
        return filteredTickets.slice(start, start + pageSize);
    }, [filteredTickets, safePage, pageSize]);

    // Tạo danh sách số trang hiển thị
    const pageNumbers = useMemo(() => {
        if (totalPages <= 7) {
            return Array.from({ length: totalPages }, (_, i) => i + 1);
        }
        const pages = [1];
        if (safePage > 3) pages.push('...');
        const start = Math.max(2, safePage - 1);
        const end = Math.min(totalPages - 1, safePage + 1);
        for (let i = start; i <= end; i++) {
            pages.push(i);
        }
        if (safePage < totalPages - 2) pages.push('...');
        pages.push(totalPages);
        return pages;
    }, [totalPages, safePage]);

    // Thống kê tổng hợp
    const stats = useMemo(() => {
        const totalCount = tickets.length;
        const fixingCount = tickets.filter((t) => t.status === 'fixing' || t.status === 'pending' || t.status === 'in_progress').length;
        const completedCount = tickets.filter((t) => t.status === 'completed').length;
        const totalCost = tickets.reduce((sum, t) => sum + Number(t.cost || 0), 0);
        const guestCost = tickets.filter((t) => t.is_guest_fault).reduce((sum, t) => sum + Number(t.cost || 0), 0);
        const hotelCost = totalCost - guestCost;

        return { totalCount, fixingCount, completedCount, totalCost, guestCost, hotelCost };
    }, [tickets]);

    if (!isOpen) return null;

    return (
        <>
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs animate-fadeIn">
            <div
                className="relative w-full max-w-6xl xl:max-w-7xl bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden max-h-[88vh] flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                {/* 1. Header (Fixed non-scrolling) */}
                <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-white text-slate-900 shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-amber-500/10 border border-amber-300 text-amber-600 flex items-center justify-center text-xl font-bold shadow-xs">
                            <ClipboardList className="w-5 h-5 text-amber-600" />
                        </div>
                        <div>
                            <h3 className="text-lg font-bold tracking-tight text-slate-900 flex items-center gap-2">
                                <span>Lịch Sử Sửa Chữa & Bảo Trì Thiết Bị</span>
                                {filterRoomNumber && (
                                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                                        Phòng {filterRoomNumber}
                                    </span>
                                )}
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Theo dõi chi tiết hỏng hóc, ngày bắt đầu sửa, vật tư thay thế và chi phí bảo trì
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition cursor-pointer font-bold text-sm shrink-0"
                        title="Đóng"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* KPI Metrics Cards */}
                <div className="p-4 sm:p-5 bg-slate-50 border-b border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
                    <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-2xs">
                        <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Tổng số lượt</div>
                        <div className="text-xl font-black text-slate-900 mt-0.5">{stats.totalCount} phiếu</div>
                        <div className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1.5 font-medium">
                            <span className="text-amber-600 font-bold">{stats.fixingCount} đang sửa</span>
                            <span>•</span>
                            <span className="text-emerald-600 font-bold">{stats.completedCount} đã xong</span>
                        </div>
                    </div>

                    <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-2xs">
                        <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Tổng chi phí phát sinh</div>
                        <div className="text-xl font-black text-blue-700 mt-0.5">{formatCurrency(stats.totalCost)}</div>
                        <div className="text-[10px] text-slate-500 mt-0.5">Bao gồm vật tư & công thợ</div>
                    </div>

                    <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-2xs">
                        <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Khách sạn chịu</div>
                        <div className="text-xl font-black text-slate-700 mt-0.5">{formatCurrency(stats.hotelCost)}</div>
                        <div className="text-[10px] text-slate-500 mt-0.5">Bảo dưỡng hao mòn tự nhiên</div>
                    </div>

                    <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-2xs">
                        <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Khách bồi thường</div>
                        <div className="text-xl font-black text-rose-600 mt-0.5">{formatCurrency(stats.guestCost)}</div>
                        <div className="text-[10px] text-slate-500 mt-0.5">Tính vào Hóa đơn Checkout</div>
                    </div>
                </div>

                {/* Filters & Search Toolbar */}
                <div className="p-4 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[280px]">
                        <div className="relative flex-1 min-w-[200px]">
                            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Tìm mã phiếu, số phòng, thiết bị, vật tư, kỹ thuật viên..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                            />
                        </div>

                        {/* Bộ lọc trạng thái */}
                        <select
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                            className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500/30 cursor-pointer"
                        >
                            <option value="all">Tất cả trạng thái</option>
                            <option value="fixing">Đang bảo trì</option>
                            <option value="completed">Đã hoàn tất</option>
                        </select>

                        {/* Bộ lọc bồi thường */}
                        <select
                            value={isGuestFaultFilter}
                            onChange={(e) => setIsGuestFaultFilter(e.target.value)}
                            className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500/30 cursor-pointer"
                        >
                            <option value="all">Tất cả nguồn chi phí</option>
                            <option value="hotel">Khách sạn bảo dưỡng</option>
                            <option value="guest">Khách đền bù</option>
                        </select>
                    </div>

                    <button
                        type="button"
                        onClick={fetchTickets}
                        disabled={isLoading}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                        <span>Làm mới</span>
                    </button>
                </div>

                {/* 2. Body Content (Table & Mobile Cards) */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3">
                    {isLoading ? (
                        <div className="p-16 text-center">
                            <div className="w-8 h-8 border-3 border-amber-600 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
                            <span className="text-xs text-slate-500 font-bold">Đang tải nhật ký bảo trì...</span>
                        </div>
                    ) : filteredTickets.length === 0 ? (
                        <div className="p-16 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                            <Wrench className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                            <h4 className="text-sm font-bold text-slate-800">Không có dữ liệu bảo trì phù hợp</h4>
                            <p className="text-xs text-slate-400 mt-1">Chưa có phiếu bảo trì nào được ghi nhận hoặc không khớp với bộ lọc.</p>
                        </div>
                    ) : (
                        <>
                            <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200 shadow-2xs bg-white">
                                <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                        <tr className="bg-slate-100/80 text-slate-700 border-b border-slate-200 font-bold uppercase text-[10px] tracking-wider">
                                            <th className="py-2.5 px-2.5 whitespace-nowrap">Mã phiếu</th>
                                            <th className="py-2.5 px-2 text-center whitespace-nowrap">Phòng</th>
                                            <th className="py-2.5 px-2.5">Thiết bị & Sự cố</th>
                                            <th className="py-2.5 px-2.5 whitespace-nowrap">Kỹ thuật viên</th>
                                            <th className="py-2.5 px-2.5 whitespace-nowrap">Thời gian</th>
                                            <th className="py-2.5 px-2.5">Vật tư</th>
                                            <th className="py-2.5 px-2 text-center whitespace-nowrap">Ảnh</th>
                                            <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Chi phí</th>
                                            <th className="py-2.5 px-2 text-center whitespace-nowrap">Nguồn</th>
                                            <th className="py-2.5 px-2.5 text-center whitespace-nowrap">Trạng thái</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 bg-white">
                                        {paginatedTickets.map((t) => {
                                            const isDone = t.status === 'completed';
                                            return (
                                                <tr
                                                    key={t.id}
                                                    className={`${!isDone
                                                            ? 'bg-amber-50/30 hover:bg-amber-50/60 border-l-2 border-amber-500'
                                                            : 'hover:bg-slate-50/80'
                                                        } transition`}
                                                >
                                                    {/* Mã phiếu */}
                                                    <td className="py-3 px-3 font-mono font-bold text-slate-800 whitespace-nowrap">
                                                        #{t.ticket_code}
                                                    </td>

                                                    {/* Phòng */}
                                                    <td className="py-3 px-2 text-center whitespace-nowrap">
                                                        <span className="font-black text-sm text-slate-900 bg-slate-100 px-2 py-0.5 rounded-lg border border-slate-200">
                                                            P.{t.room_number}
                                                        </span>
                                                    </td>

                                                    {/* Thiết bị & Sự cố */}
                                                    <td className="py-3 px-3 min-w-[150px]">
                                                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                                            <Wrench className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                                            <span>{t.equipment_name}</span>
                                                        </div>
                                                        <div className="text-[11px] text-slate-500 mt-0.5">
                                                            {t.issue_type_display || t.issue_type}
                                                            {t.description && ` — ${t.description}`}
                                                        </div>
                                                    </td>

                                                    {/* Kỹ thuật viên phụ trách + Đổi/Giao nhanh cho phiếu đang sửa */}
                                                    <td className="py-3 px-2.5 whitespace-nowrap">
                                                        <div className="space-y-1">
                                                            {t.technician_name ? (
                                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200 text-[10.5px] font-bold">
                                                                    <UserCheck className="w-3 h-3 text-teal-600 shrink-0" />
                                                                    <span>{t.technician_name}</span>
                                                                </span>
                                                            ) : (
                                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200 text-[10.5px] font-medium">
                                                                    <UserPlus className="w-3 h-3 text-slate-400 shrink-0" />
                                                                    <span>Chưa giao</span>
                                                                </span>
                                                            )}
                                                            {canAssignTechnician && !isDone && t.status !== 'cancelled' && onAssignTechnician && assignableTechnicians.length > 0 && (
                                                                <div className="flex items-center gap-1">
                                                                    <select
                                                                        value={t.technician ? String(t.technician) : ''}
                                                                        disabled={assigningTicketId === t.id}
                                                                        onChange={async (e) => {
                                                                            const staffId = Number(e.target.value);
                                                                            if (!staffId || staffId === Number(t.technician || 0)) return;
                                                                            setAssigningTicketId(t.id);
                                                                            try {
                                                                                const updated = await onAssignTechnician(t.id, staffId);
                                                                                if (updated && typeof updated === 'object') {
                                                                                    setTickets((prev) => prev.map((row) => (row.id === t.id ? updated : row)));
                                                                                } else if (updated) {
                                                                                    fetchTickets();
                                                                                }
                                                                            } finally {
                                                                                setAssigningTicketId(null);
                                                                            }
                                                                        }}
                                                                        className="px-1.5 py-0.5 bg-white border border-teal-300 rounded-md text-[10px] font-semibold text-slate-700 focus:outline-none cursor-pointer max-w-[140px]"
                                                                        title="Giao hoặc đổi kỹ thuật viên phụ trách"
                                                                    >
                                                                        <option value="">{t.technician ? 'Đổi KTV...' : 'Giao KTV...'}</option>
                                                                        {assignableTechnicians.map((s) => (
                                                                            <option key={s.id} value={s.id}>
                                                                                {s.full_name} ({s.active_tickets_count || 0})
                                                                            </option>
                                                                        ))}
                                                                    </select>
                                                                    {assigningTicketId === t.id && (
                                                                        <Loader2 className="w-3 h-3 animate-spin text-teal-600 shrink-0" />
                                                                    )}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </td>

                                                    {/* Thời gian */}
                                                    <td className="py-3 px-3 whitespace-nowrap text-slate-600 text-[11px]">
                                                        <div>Bắt đầu: {formatDate(t.start_date)}</div>
                                                        {t.completed_date ? (
                                                            <div className="text-emerald-700 font-medium">Xong: {formatDate(t.completed_date)}</div>
                                                        ) : (
                                                            <div className="text-amber-600 font-bold italic animate-pulse">Đang khắc phục...</div>
                                                        )}
                                                    </td>

                                                    {/* Vật tư thay thế */}
                                                    <td className="py-3 px-3 max-w-[160px]">
                                                        {t.parts_replaced ? (
                                                            <span className="font-medium text-slate-800 bg-slate-50 px-2 py-1 rounded-md border border-slate-200 inline-block line-clamp-2" title={t.parts_replaced}>
                                                                {t.parts_replaced}
                                                            </span>
                                                        ) : (
                                                            <span className="text-slate-400 italic">Không thay vật tư</span>
                                                        )}
                                                    </td>

                                                    {/* Ảnh hiện trường Before & After */}
                                                    <td className="py-3 px-2 text-center whitespace-nowrap">
                                                        <div className="flex items-center justify-center gap-1.5">
                                                            {t.image_before ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setPreviewPhoto({
                                                                        url: resolveImageUrl(t.image_before),
                                                                        title: `Hiện trường hư hại - Phòng ${t.room_number}`,
                                                                        subtitle: `Phiếu #${t.ticket_code} • Thiết bị: ${t.equipment_name}`
                                                                    })}
                                                                    className="group relative w-9 h-9 rounded-lg overflow-hidden border border-slate-200 hover:border-amber-500 shadow-2xs transition cursor-pointer"
                                                                    title="Bấm để phóng to ảnh hiện trường trước khi sửa"
                                                                >
                                                                    <img
                                                                        src={resolveImageUrl(t.image_before)}
                                                                        alt="Trước"
                                                                        className="w-full h-full object-cover group-hover:scale-110 transition duration-200"
                                                                    />
                                                                    <span className="absolute bottom-0 inset-x-0 bg-slate-900/75 text-[8.5px] text-amber-300 font-bold leading-tight py-0.5">
                                                                        Trước
                                                                    </span>
                                                                </button>
                                                            ) : null}
                                                            {t.image_after ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setPreviewPhoto({
                                                                        url: resolveImageUrl(t.image_after),
                                                                        title: `Nghiệm thu hoàn tất - Phòng ${t.room_number}`,
                                                                        subtitle: `Phiếu #${t.ticket_code} • Kỹ thuật đã xử lý xong`
                                                                    })}
                                                                    className="group relative w-9 h-9 rounded-lg overflow-hidden border border-slate-200 hover:border-emerald-500 shadow-2xs transition cursor-pointer"
                                                                    title="Bấm để phóng to ảnh nghiệm thu sau sửa chữa"
                                                                >
                                                                    <img
                                                                        src={resolveImageUrl(t.image_after)}
                                                                        alt="Sau"
                                                                        className="w-full h-full object-cover group-hover:scale-110 transition duration-200"
                                                                    />
                                                                    <span className="absolute bottom-0 inset-x-0 bg-emerald-800/80 text-[8.5px] text-emerald-200 font-bold leading-tight py-0.5">
                                                                        Sau
                                                                    </span>
                                                                </button>
                                                            ) : null}
                                                            {!t.image_before && !t.image_after && (
                                                                <span className="text-slate-300 text-[11px]">—</span>
                                                            )}
                                                        </div>
                                                    </td>

                                                    {/* Chi phí */}
                                                    <td className="py-3 px-3 text-right whitespace-nowrap">
                                                        <span className="font-black text-sm text-slate-900">
                                                            {formatCurrency(t.cost)}
                                                        </span>
                                                    </td>

                                                    {/* Nguồn chi phí */}
                                                    <td className="py-3 px-2 text-center whitespace-nowrap">
                                                        {t.is_guest_fault ? (
                                                            <div className="space-y-0.5">
                                                                <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                                                    Khách bồi thường
                                                                </span>
                                                                {t.booking_code && (
                                                                    <div className="text-[10px] font-mono text-slate-400">
                                                                        #{t.booking_code}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                                                Khách sạn chịu
                                                            </span>
                                                        )}
                                                    </td>

                                                    {/* Trạng thái */}
                                                    <td className="py-3 px-2 text-center whitespace-nowrap">
                                                        {isDone ? (
                                                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                                                Đã hoàn thành
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 animate-pulse">
                                                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                                                                Đang sửa chữa
                                                            </span>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {/* DANH SÁCH THẺ PHIẾU BẢO TRÌ DI ĐỘNG (< md) - KHÔNG CẦN CUỘN NGANG */}
                            <div className="block md:hidden space-y-3">
                                {paginatedTickets.map((t) => {
                                    const isDone = t.status === 'completed';
                                    return (
                                        <div
                                            key={t.id}
                                            className={`bg-white rounded-2xl border p-3.5 shadow-2xs space-y-2.5 transition ${!isDone
                                                    ? 'border-amber-400 bg-amber-50/20 ring-1 ring-amber-400/30'
                                                    : 'border-slate-200'
                                                }`}
                                        >
                                            {/* 1. Header Thẻ: Số phòng, Mã phiếu, Trạng thái */}
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    <span className="inline-flex items-center gap-1 font-black text-sm text-slate-900 bg-slate-100 px-2.5 py-1 rounded-xl border border-slate-200">
                                                        <DoorOpen className="w-3.5 h-3.5 text-slate-500" />
                                                        <span>P.{t.room_number}</span>
                                                    </span>
                                                    <span className="font-mono text-xs font-bold text-slate-500">
                                                        #{t.ticket_code}
                                                    </span>
                                                </div>

                                                <div>
                                                    {isDone ? (
                                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                                            Đã xong
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 animate-pulse">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                                                            Đang sửa
                                                        </span>
                                                    )}
                                                </div>
                                            </div>

                                            {/* 2. Thiết bị & Sự cố */}
                                            <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-xs">
                                                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                                    <Wrench className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                                    <span>{t.equipment_name}</span>
                                                    <span className="text-[10px] text-slate-500 font-semibold px-1.5 py-0.2 bg-white rounded border border-slate-200">
                                                        {t.issue_type_display || t.issue_type}
                                                    </span>
                                                </div>
                                                {t.description && (
                                                    <p className="text-[11px] text-slate-600 mt-1 italic">
                                                        {t.description}
                                                    </p>
                                                )}
                                                {t.parts_replaced && (
                                                    <div className="mt-1.5 pt-1.5 border-t border-slate-200/60 text-[11px] text-slate-700 flex items-start gap-1">
                                                        <span className="inline-flex items-center gap-1 font-bold text-slate-800 shrink-0">
                                                            <Package className="w-3 h-3 text-slate-500" />
                                                            <span>Vật tư:</span>
                                                        </span>
                                                        <span className="font-medium">{t.parts_replaced}</span>
                                                    </div>
                                                )}
                                            </div>

                                            {/* 3. Thời gian sửa chữa & Kỹ thuật viên phụ trách */}
                                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                                                {t.technician_name ? (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200 text-[10.5px] font-bold">
                                                        <UserCheck className="w-3 h-3 text-teal-600 shrink-0" />
                                                        <span>KTV: {t.technician_name}</span>
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200 text-[10.5px] font-medium">
                                                        <UserPlus className="w-3 h-3 text-slate-400 shrink-0" />
                                                        <span>Chưa có KTV nhận</span>
                                                    </span>
                                                )}
                                                {canAssignTechnician && !isDone && t.status !== 'cancelled' && onAssignTechnician && assignableTechnicians.length > 0 && (
                                                    <select
                                                        value={t.technician ? String(t.technician) : ''}
                                                        disabled={assigningTicketId === t.id}
                                                        onChange={async (e) => {
                                                            const staffId = Number(e.target.value);
                                                            if (!staffId || staffId === Number(t.technician || 0)) return;
                                                            setAssigningTicketId(t.id);
                                                            try {
                                                                const updated = await onAssignTechnician(t.id, staffId);
                                                                if (updated && typeof updated === 'object') {
                                                                    setTickets((prev) => prev.map((row) => (row.id === t.id ? updated : row)));
                                                                } else if (updated) {
                                                                    fetchTickets();
                                                                }
                                                            } finally {
                                                                setAssigningTicketId(null);
                                                            }
                                                        }}
                                                        className="px-2 py-0.5 bg-white border border-teal-300 rounded-lg text-[10.5px] font-semibold text-slate-700 cursor-pointer"
                                                    >
                                                        <option value="">{t.technician ? 'Đổi KTV...' : 'Giao KTV...'}</option>
                                                        {assignableTechnicians.map((s) => (
                                                            <option key={s.id} value={s.id}>
                                                                {s.full_name} ({s.active_tickets_count || 0})
                                                            </option>
                                                        ))}
                                                    </select>
                                                )}
                                            </div>
                                            <div className="flex items-center justify-between text-[11px] text-slate-500">
                                                <div>
                                                    <span>Bắt đầu: </span>
                                                    <strong className="text-slate-700">{formatDate(t.start_date)}</strong>
                                                </div>
                                                <div>
                                                    {t.completed_date ? (
                                                        <span>Xong: <strong className="text-emerald-700">{formatDate(t.completed_date)}</strong></span>
                                                    ) : (
                                                        <span className="text-amber-600 font-bold italic animate-pulse">Đang khắc phục...</span>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Ảnh hiện trường Before & After */}
                                            {(t.image_before || t.image_after) && (
                                                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                                                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                                                        <Camera className="w-3 h-3 text-slate-400" />
                                                        <span>Ảnh hiện trường:</span>
                                                    </span>
                                                    <div className="flex items-center gap-2">
                                                        {t.image_before && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setPreviewPhoto({
                                                                    url: resolveImageUrl(t.image_before),
                                                                    title: `Hiện trường hư hại - Phòng ${t.room_number}`,
                                                                    subtitle: `Phiếu #${t.ticket_code} • Thiết bị: ${t.equipment_name}`
                                                                })}
                                                                className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[10px] font-bold cursor-pointer transition"
                                                            >
                                                                <img
                                                                    src={resolveImageUrl(t.image_before)}
                                                                    alt="Trước"
                                                                    className="w-4 h-4 rounded object-cover"
                                                                />
                                                                <span>Ảnh ban đầu</span>
                                                            </button>
                                                        )}
                                                        {t.image_after && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setPreviewPhoto({
                                                                    url: resolveImageUrl(t.image_after),
                                                                    title: `Nghiệm thu hoàn tất - Phòng ${t.room_number}`,
                                                                    subtitle: `Phiếu #${t.ticket_code} • Kỹ thuật đã xử lý xong`
                                                                })}
                                                                className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[10px] font-bold cursor-pointer transition"
                                                            >
                                                                <img
                                                                    src={resolveImageUrl(t.image_after)}
                                                                    alt="Sau"
                                                                    className="w-4 h-4 rounded object-cover"
                                                                />
                                                                <span>Ảnh nghiệm thu</span>
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            )}

                                            {/* 4. Chi phí & Nguồn chi phí */}
                                            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                                                <div>
                                                    {t.is_guest_fault ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                                            <AlertTriangle className="w-3 h-3 text-rose-500" />
                                                            <span>Khách bồi thường</span>
                                                            {t.booking_code && <span className="font-mono">#{t.booking_code}</span>}
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                                            <Building2 className="w-3 h-3 text-slate-500" />
                                                            <span>Khách sạn bảo dưỡng</span>
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-right">
                                                    <span className="text-[10px] text-slate-400 block font-semibold">Chi phí:</span>
                                                    <span className="font-black text-sm text-slate-900">
                                                        {formatCurrency(t.cost)}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    )}
                </div>

                {/* 3. Footer với Phân Trang (Sticky Bottom Action Bar) */}
                <div className="p-4 border-t border-slate-100 bg-slate-50/90 backdrop-blur flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
                    {/* Thông tin số lượng & Chọn kích thước trang */}
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                        <span>
                            Hiển thị{' '}
                            <strong className="text-slate-800 font-bold">
                                {filteredTickets.length === 0 ? 0 : (safePage - 1) * pageSize + 1}
                                {' - '}
                                {Math.min(safePage * pageSize, filteredTickets.length)}
                            </strong>{' '}
                            / <strong className="text-slate-800 font-bold">{filteredTickets.length}</strong> phiếu
                        </span>

                        <div className="flex items-center gap-1.5 pl-2 border-l border-slate-200">
                            <span className="text-[11px] text-slate-400 font-medium">Mỗi trang:</span>
                            <select
                                value={pageSize}
                                onChange={(e) => {
                                    setPageSize(Number(e.target.value));
                                    setCurrentPage(1);
                                }}
                                className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer"
                            >
                                <option value={5}>5 phiếu</option>
                                <option value={6}>6 phiếu</option>
                                <option value={10}>10 phiếu</option>
                                <option value={20}>20 phiếu</option>
                            </select>
                        </div>
                    </div>

                    {/* Điều khiển chuyển trang */}
                    <div className="flex flex-wrap items-center gap-1.5">
                        <button
                            type="button"
                            disabled={safePage <= 1}
                            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                            title="Trang trước"
                        >
                            <ChevronLeft className="w-3.5 h-3.5" />
                            <span>Trước</span>
                        </button>

                        {pageNumbers.map((p, idx) => {
                            if (p === '...') {
                                return (
                                    <span key={`dots-${idx}`} className="px-1.5 text-slate-400 text-xs font-bold">
                                        ...
                                    </span>
                                );
                            }
                            const isActive = p === safePage;
                            return (
                                <button
                                    key={p}
                                    type="button"
                                    onClick={() => setCurrentPage(p)}
                                    className={`min-w-[32px] h-8 px-2 text-xs font-bold rounded-lg transition cursor-pointer ${isActive
                                            ? 'bg-amber-600 text-white shadow-xs'
                                            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                                        }`}
                                >
                                    {p}
                                </button>
                            );
                        })}

                        <button
                            type="button"
                            disabled={safePage >= totalPages}
                            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                            title="Trang sau"
                        >
                            <span>Sau</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                        </button>

                        <button
                            type="button"
                            onClick={onClose}
                            className="ml-2 px-4 py-1.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition cursor-pointer shadow-xs"
                        >
                            Đóng
                        </button>
                    </div>
                </div>
            </div>
        </div>

            {/* Modal Phóng to Ảnh Hiện trường (Lightbox) */}
            {previewPhoto && (
                <div
                    className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-fadeIn"
                    onClick={() => setPreviewPhoto(null)}
                >
                    <div
                        className="relative max-w-3xl w-full bg-slate-900 rounded-2xl overflow-hidden shadow-2xl border border-slate-800 flex flex-col max-h-[90vh]"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="p-4 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-white">
                            <div>
                                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                                    <Camera className="w-4 h-4 text-amber-400" />
                                    <span>{previewPhoto.title}</span>
                                </h4>
                                {previewPhoto.subtitle && (
                                    <p className="text-xs text-slate-400 mt-0.5">{previewPhoto.subtitle}</p>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => setPreviewPhoto(null)}
                                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition cursor-pointer font-bold text-sm"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        <div className="flex-1 bg-black flex items-center justify-center p-3 overflow-hidden">
                            <img
                                src={previewPhoto.url}
                                alt={previewPhoto.title}
                                className="max-h-[68vh] w-auto max-w-full object-contain rounded-xl"
                            />
                        </div>
                        <div className="p-3 bg-slate-900 text-center border-t border-slate-800">
                            <a
                                href={previewPhoto.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-amber-400 hover:text-amber-300 font-semibold underline"
                            >
                                Mở ảnh gốc trong tab mới ↗
                            </a>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
