import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
    Search,
    Mail,
    Trash2,
    Check,
    X,
    Inbox,
    AlertTriangle,
    Eye,
    Clock,
    CheckCircle2,
    MessageSquare,
    Loader2,
    Phone,
    Building2
} from 'lucide-react';
import { contactService } from '../../../services/contactService';
import Pagination from '../../../components/common/Pagination';
import { AdminRefreshButton } from '../../../components/admin/AdminActionButtons';

const PAGE_SIZE = 10;

// Giờ:Phút và Ngày/Tháng/Năm tách riêng để hiển thị 2 dòng
const formatTime = (iso) => {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
};
const formatDate = (iso) => {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

// Ký tự viết tắt cho Avatar khách hàng
const getInitials = (name) => {
    if (!name) return 'KH';
    const parts = name.trim().split(' ').filter(Boolean);
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

// Tách lời nhắn chính và metadata đính kèm sau dấu phân tách "---"
const parseContactMessage = (raw) => {
    if (!raw) return { body: '', phone: '', department: '', extras: [] };
    const separatorMatch = raw.match(/\s*---+\s*/);
    if (!separatorMatch) {
        return { body: raw.trim(), phone: '', department: '', extras: [] };
    }

    const splitIdx = separatorMatch.index;
    const body = raw.slice(0, splitIdx).trim();
    const metaRaw = raw.slice(splitIdx + separatorMatch[0].length).trim();

    let phone = '';
    let department = '';
    const extras = [];

    const normalizedLines = metaRaw
        .replace(/(Số điện thoại:|Bộ phận tiếp nhận:|Khách muốn nhận tư vấn)/gi, '\n$1')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

    normalizedLines.forEach((line) => {
        const phoneMatch = line.match(/^Số điện thoại\s*:\s*(.+)$/i);
        if (phoneMatch) {
            phone = phoneMatch[1].trim();
            return;
        }
        const deptMatch = line.match(/^Bộ phận tiếp nhận\s*:\s*(.+)$/i);
        if (deptMatch) {
            department = deptMatch[1].trim();
            return;
        }
        extras.push(line);
    });

    return { body, phone, department, extras };
};

function StatusBadge({ isRead }) {
    return isRead ? (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            Đã xử lý
        </span>
    ) : (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
            Chưa xử lý
        </span>
    );
}

export default function ContactManagement() {
    const [contacts, setContacts] = useState([]);
    const [totalCount, setTotalCount] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const [currentPage, setCurrentPage] = useState(1);
    const [isLoading, setIsLoading] = useState(true);
    const [stats, setStats] = useState({ total: 0, unread: 0, read: 0 });

    // Giá trị đang nhập ở bộ lọc (chưa áp dụng) và giá trị đã áp dụng khi bấm "Lọc"
    const [searchInput, setSearchInput] = useState('');
    const [statusInput, setStatusInput] = useState('');
    const [appliedFilters, setAppliedFilters] = useState({ search: '', is_read: '' });

    // Modal xem chi tiết & xác nhận xóa
    const [selectedContact, setSelectedContact] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [markingId, setMarkingId] = useState(null);

    // Toast
    const [toast, setToast] = useState(null);
    const toastTimer = useRef(null);
    const showToast = (type, text) => {
        setToast({ type, text });
        clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => setToast(null), 3500);
    };
    useEffect(() => () => clearTimeout(toastTimer.current), []);

    const fetchStats = useCallback(async () => {
        try {
            const [allRes, unreadRes] = await Promise.all([
                contactService.getContacts({ page_size: 1 }),
                contactService.getContacts({ is_read: 'false', page_size: 1 }),
            ]);
            const total = allRes.count || 0;
            const unread = unreadRes.count || 0;
            const read = Math.max(0, total - unread);
            setStats({ total, unread, read });
        } catch (e) {
            console.error('Lỗi khi tải thống kê liên hệ:', e);
        }
    }, []);

    useEffect(() => {
        fetchStats();
    }, [fetchStats]);

    const fetchContacts = useCallback(async () => {
        setIsLoading(true);
        const res = await contactService.getContacts({
            page: currentPage,
            page_size: PAGE_SIZE,
            search: appliedFilters.search,
            is_read: appliedFilters.is_read,
        });
        if (res.success) {
            setContacts(res.results);
            setTotalCount(res.count);
            setTotalPages(res.total_pages);
            // Trang hiện tại vượt quá tổng số trang (vd: vừa xóa hết bản ghi trang cuối)
            if (res.total_pages > 0 && currentPage > res.total_pages) {
                setCurrentPage(res.total_pages);
            }
        } else {
            showToast('error', res.message || 'Không thể tải danh sách liên hệ.');
        }
        setIsLoading(false);
    }, [currentPage, appliedFilters]);

    useEffect(() => {
        fetchContacts();
    }, [fetchContacts]);

    // Tự động lọc theo từ khóa sau 300ms khi người dùng gõ
    useEffect(() => {
        const trimmed = searchInput.trim();
        if (trimmed === appliedFilters.search) return;
        const timer = setTimeout(() => {
            setCurrentPage(1);
            setAppliedFilters((prev) => ({ ...prev, search: trimmed }));
        }, 300);
        return () => clearTimeout(timer);
    }, [searchInput, appliedFilters.search]);

    const handleFilterSubmit = (e) => {
        if (e) e.preventDefault();
        setCurrentPage(1);
        setAppliedFilters({ search: searchInput.trim(), is_read: statusInput });
    };

    const handleStatusTabChange = (val) => {
        setStatusInput(val);
        setCurrentPage(1);
        setAppliedFilters({ search: searchInput.trim(), is_read: val });
    };

    const handleResetSearch = () => {
        setSearchInput('');
        setCurrentPage(1);
        setAppliedFilters({ search: '', is_read: statusInput });
    };

    // Cập nhật 1 bản ghi ngay trên bảng sau khi đánh dấu đã xử lý
    const applyReadLocally = (id) => {
        setContacts((prev) => prev.map((c) => (c.id === id ? { ...c, is_read: true } : c)));
        setSelectedContact((prev) => (prev && prev.id === id ? { ...prev, is_read: true } : prev));
    };

    const handleMarkRead = async (contact) => {
        setMarkingId(contact.id);
        const res = await contactService.markAsRead(contact.id);
        setMarkingId(null);
        if (res.success) {
            fetchStats();
            // Đang lọc "Chưa xử lý" thì tải lại để bản ghi biến mất khỏi danh sách
            if (appliedFilters.is_read === 'false') fetchContacts();
            else applyReadLocally(contact.id);
            showToast('success', 'Đã đánh dấu yêu cầu liên hệ là đã xử lý.');
        } else {
            showToast('error', res.message);
        }
    };

    // Mở modal: hiển thị ngay, đồng thời tự gọi API đánh dấu đã đọc
    const handleView = async (contact) => {
        setSelectedContact(contact);
        if (!contact.is_read) {
            const res = await contactService.markAsRead(contact.id);
            if (res.success) {
                applyReadLocally(contact.id);
                fetchStats();
            } else {
                showToast('error', res.message);
            }
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget) return;
        setIsDeleting(true);
        const res = await contactService.deleteContact(deleteTarget.id);
        setIsDeleting(false);
        setDeleteTarget(null);
        if (res.success) {
            fetchStats();
            showToast('success', 'Đã xóa liên hệ thành công.');
            // Xóa bản ghi cuối của trang > 1 thì lùi về trang trước
            if (contacts.length === 1 && currentPage > 1) setCurrentPage(currentPage - 1);
            else fetchContacts();
        } else {
            showToast('error', res.message);
        }
    };

    return (
        <div className="space-y-4">
            {/* Toast - Luôn hiển thị trên cùng (z-[99999]) */}
            {toast && (
                <div
                    className={`fixed top-5 right-5 z-[99999] max-w-md flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-2xl border text-xs font-semibold animate-fadeIn ${
                        toast.type === 'success'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`}
                >
                    {toast.type === 'success' ? <Check className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                    <span>{toast.text}</span>
                </div>
            )}

            {/* Header & Nút Tải Lại */}
            <div className="bg-white rounded-2xl border border-slate-200/80 px-4 py-3.5 sm:px-5 sm:py-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <div className="flex items-center gap-2.5">
                        <h1 className="text-lg sm:text-xl font-sans font-bold text-slate-900 tracking-tight">
                            Quản Lý Liên Hệ
                        </h1>
                        <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                            {stats.total} yêu cầu
                        </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Tiếp nhận và xử lý các yêu cầu phản hồi, đặt phòng đoàn và thắc mắc từ khách hàng.
                    </p>
                </div>

                <AdminRefreshButton
                    onClick={() => {
                        fetchContacts();
                        fetchStats();
                    }}
                    isLoading={isLoading}
                    title="Làm mới danh sách liên hệ"
                    className="self-start sm:self-auto"
                />
            </div>

            {/* 4 THẺ KPI THỐNG KÊ OVERVIEW */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white rounded-xl p-3.5 border border-slate-200/80 shadow-xs flex items-center justify-between">
                    <div>
                        <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider block">Tổng liên hệ</span>
                        <div className="text-xl font-black text-slate-900 tabular-nums mt-0.5">{stats.total}</div>
                        <span className="text-[11px] text-slate-400">Toàn bộ yêu cầu gửi về</span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                        <Mail className="w-4 h-4" />
                    </div>
                </div>

                <div className="bg-white rounded-xl p-3.5 border border-slate-200/80 shadow-xs flex items-center justify-between">
                    <div>
                        <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider block">Chưa xử lý</span>
                        <div className="text-xl font-black text-amber-600 tabular-nums mt-0.5 flex items-center gap-2">
                            <span>{stats.unread}</span>
                            {stats.unread > 0 && (
                                <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping inline-block" />
                            )}
                        </div>
                        <span className="text-[11px] text-amber-700/80">Cần nhân viên tiếp nhận</span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                        <Clock className="w-4 h-4" />
                    </div>
                </div>

                <div className="bg-white rounded-xl p-3.5 border border-slate-200/80 shadow-xs flex items-center justify-between">
                    <div>
                        <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider block">Đã xử lý</span>
                        <div className="text-xl font-black text-emerald-600 tabular-nums mt-0.5">{stats.read}</div>
                        <span className="text-[11px] text-emerald-700/80">Đã xem và phản hồi</span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                    </div>
                </div>

                <div className="bg-white rounded-xl p-3.5 border border-slate-200/80 shadow-xs flex items-center justify-between">
                    <div>
                        <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider block">Tỷ lệ xử lý</span>
                        <div className="text-xl font-black text-indigo-600 tabular-nums mt-0.5">
                            {stats.total > 0 ? Math.round((stats.read / stats.total) * 100) : 100}%
                        </div>
                        <span className="text-[11px] text-slate-500">Hiệu suất CSKH</span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                        <MessageSquare className="w-4 h-4" />
                    </div>
                </div>
            </div>

            {/* BỘ LỌC & TÌM KIẾM (Ô TÌM KIẾM BÊN TRÁI — TAB TRẠNG THÁI BÊN PHẢI) */}
            <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
                <form onSubmit={handleFilterSubmit} className="relative flex-1 min-w-[260px] max-w-[400px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                        type="text"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="Tìm tên, email, chủ đề, nội dung..."
                        className="w-full h-9 pl-8 pr-8 bg-slate-50/70 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:bg-white transition"
                    />
                    {searchInput && (
                        <button
                            type="button"
                            onClick={handleResetSearch}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                            title="Xóa từ khóa tìm kiếm"
                        >
                            <X className="w-3.5 h-3.5" />
                        </button>
                    )}
                </form>

                {/* Tabs Lọc Trạng thái (Tất cả, Chưa xử lý, Đã xử lý) */}
                <div className="h-9 flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg border border-slate-200/80 text-xs font-semibold text-slate-600">
                    {[
                        { key: '', label: `Tất cả (${stats.total})` },
                        { key: 'false', label: `Chưa xử lý (${stats.unread})` },
                        { key: 'true', label: `Đã xử lý (${stats.read})` },
                    ].map((tab) => (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => handleStatusTabChange(tab.key)}
                            className={`h-full px-2.5 rounded-md font-bold transition cursor-pointer whitespace-nowrap ${
                                statusInput === tab.key
                                    ? 'bg-white text-blue-600 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* Bảng dữ liệu Compact */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-[13px] border-collapse">
                        <thead>
                            <tr className="bg-slate-50/80 text-[11px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                                <th className="px-3 py-2.5 w-[23%] min-w-[210px]">Khách hàng</th>
                                <th className="px-3 py-2.5 w-[44%] min-w-[320px]">Chủ đề & Tóm tắt</th>
                                <th className="px-3 py-2.5 w-[12%] whitespace-nowrap">Ngày gửi</th>
                                <th className="px-3 py-2.5 w-[12%] whitespace-nowrap">Trạng thái</th>
                                <th className="px-3 py-2.5 w-[9%] text-right whitespace-nowrap">Thao tác</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {isLoading ? (
                                <tr>
                                    <td colSpan={5} className="px-4 py-12 text-center">
                                        <div className="flex flex-col items-center justify-center gap-2 text-slate-400 text-xs font-medium">
                                            <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
                                            <span>Đang tải danh sách liên hệ...</span>
                                        </div>
                                    </td>
                                </tr>
                            ) : contacts.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="px-4 py-12 text-center">
                                        <div className="w-11 h-11 rounded-xl bg-slate-100 flex items-center justify-center mx-auto mb-2 text-slate-400">
                                            <Inbox className="w-5 h-5" />
                                        </div>
                                        <p className="text-xs text-slate-600 font-bold">Không có yêu cầu liên hệ nào</p>
                                        <p className="text-[11px] text-slate-400 mt-0.5">Danh sách liên hệ hoặc phản hồi từ khách hàng sẽ xuất hiện ở đây.</p>
                                    </td>
                                </tr>
                            ) : (
                                contacts.map((c) => {
                                    const parsed = parseContactMessage(c.message);
                                    const hasMeta = Boolean(parsed.phone || parsed.department || parsed.extras.length > 0);
                                    return (
                                        <tr key={c.id} className="hover:bg-blue-50/30 transition group align-top">
                                            <td className="px-3 py-3 max-w-[240px]">
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-blue-600 to-indigo-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                                                        {getInitials(c.name)}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <div
                                                            className={`text-slate-900 truncate ${c.is_read ? 'font-semibold' : 'font-bold'}`}
                                                            title={c.name}
                                                        >
                                                            {c.name}
                                                        </div>
                                                        <a
                                                            href={`mailto:${c.email}`}
                                                            className="text-[11px] text-slate-500 hover:text-blue-600 transition block truncate"
                                                            title={c.email}
                                                        >
                                                            {c.email}
                                                        </a>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-3 py-3 w-[44%] min-w-[320px] max-w-[460px]">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    <Mail className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                                    <span
                                                        className="text-blue-700 font-bold text-xs truncate"
                                                        title={c.subject}
                                                    >
                                                        {c.subject}
                                                    </span>
                                                </div>
                                                <p
                                                    className="text-xs text-slate-600 line-clamp-1 mt-0.5 cursor-default"
                                                    title={parsed.body || c.message}
                                                >
                                                    {parsed.body || <span className="text-slate-400 italic">Không có lời nhắn kèm theo</span>}
                                                </p>
                                                {hasMeta && (
                                                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 text-[11px] text-slate-500">
                                                        {parsed.phone && (
                                                            <span className="inline-flex items-center gap-1 tabular-nums">
                                                                <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                                                                <span>{parsed.phone}</span>
                                                            </span>
                                                        )}
                                                        {parsed.department && (
                                                            <span className="inline-flex items-center gap-1 truncate max-w-[240px]" title={parsed.department}>
                                                                <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                                                                <span className="truncate">{parsed.department}</span>
                                                            </span>
                                                        )}
                                                        {parsed.extras.length > 0 && !parsed.department && (
                                                            <span className="truncate max-w-[220px]" title={parsed.extras.join(' • ')}>
                                                                {parsed.extras.join(' • ')}
                                                            </span>
                                                        )}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="px-3 py-3 whitespace-nowrap tabular-nums">
                                                <div className="text-slate-800 font-semibold text-xs">{formatTime(c.created_at)}</div>
                                                <div className="text-[11px] text-slate-400">{formatDate(c.created_at)}</div>
                                            </td>
                                            <td className="px-3 py-3 whitespace-nowrap">
                                                <StatusBadge isRead={c.is_read} />
                                            </td>
                                            <td className="px-3 py-3 text-right whitespace-nowrap">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    {!c.is_read && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleMarkRead(c)}
                                                            disabled={markingId === c.id}
                                                            className="w-8 h-8 rounded-lg bg-white text-slate-400 border border-slate-200 hover:text-emerald-600 hover:bg-emerald-50 hover:border-emerald-200 flex items-center justify-center transition cursor-pointer disabled:opacity-50"
                                                            title="Đánh dấu đã xử lý"
                                                            aria-label="Đánh dấu đã xử lý"
                                                        >
                                                            {markingId === c.id ? (
                                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                            ) : (
                                                                <Check className="w-3.5 h-3.5" />
                                                            )}
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => handleView(c)}
                                                        className="w-8 h-8 rounded-lg bg-white text-slate-400 border border-slate-200 hover:text-blue-600 hover:bg-blue-50 hover:border-blue-200 flex items-center justify-center transition cursor-pointer"
                                                        title="Xem & phản hồi"
                                                        aria-label="Xem và phản hồi"
                                                    >
                                                        <Eye className="w-3.5 h-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setDeleteTarget(c)}
                                                        className="w-8 h-8 rounded-lg bg-white text-slate-400 border border-slate-200 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 flex items-center justify-center transition cursor-pointer"
                                                        title="Xóa yêu cầu"
                                                        aria-label="Xóa yêu cầu"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                {/* B. MOBILE CARD VIEW (< md) */}
                <div className="block md:hidden divide-y divide-slate-100">
                    {isLoading ? (
                        <div className="p-12 text-center">
                            <div className="flex flex-col items-center justify-center gap-2 text-slate-400 text-xs font-medium">
                                <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
                                <span>Đang tải danh sách liên hệ...</span>
                            </div>
                        </div>
                    ) : contacts.length === 0 ? (
                        <div className="p-12 text-center">
                            <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-3 text-slate-400">
                                <Inbox className="w-6 h-6" />
                            </div>
                            <p className="text-sm text-slate-600 font-bold">Không có yêu cầu liên hệ nào</p>
                        </div>
                    ) : (
                        contacts.map((c) => {
                            const parsed = parseContactMessage(c.message);
                            return (
                                <div key={c.id} className="p-4 space-y-3 hover:bg-slate-50/50 transition">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                                                {getInitials(c.name)}
                                            </div>
                                            <div className="min-w-0">
                                                <div className={`text-slate-900 truncate ${c.is_read ? 'font-semibold text-xs' : 'font-bold text-sm'}`}>{c.name}</div>
                                                <a href={`mailto:${c.email}`} className="text-[11px] text-blue-600 hover:underline block truncate mt-0.5">{c.email}</a>
                                            </div>
                                        </div>
                                        <StatusBadge isRead={c.is_read} />
                                    </div>

                                    <div className="bg-slate-50/80 p-3 rounded-xl border border-slate-100 space-y-1.5">
                                        <div className="flex items-center gap-1.5 font-bold text-xs text-blue-700">
                                            <Mail className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                            <span className="truncate">{c.subject}</span>
                                        </div>
                                        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                                            {parsed.body || c.message}
                                        </p>
                                        {(parsed.phone || parsed.department) && (
                                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 pt-0.5">
                                                {parsed.phone && (
                                                    <span className="inline-flex items-center gap-1 tabular-nums">
                                                        <Phone className="w-3 h-3 text-slate-400" />
                                                        <span>{parsed.phone}</span>
                                                    </span>
                                                )}
                                                {parsed.department && (
                                                    <span className="inline-flex items-center gap-1">
                                                        <Building2 className="w-3 h-3 text-slate-400" />
                                                        <span>{parsed.department}</span>
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    <div className="flex items-center justify-between text-[11px] pt-1">
                                        <span className="text-slate-400 flex items-center gap-1 tabular-nums">
                                            <Clock className="w-3.5 h-3.5" />
                                            {formatTime(c.created_at)} • {formatDate(c.created_at)}
                                        </span>
                                        <div className="flex items-center gap-1.5">
                                            {!c.is_read && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleMarkRead(c)}
                                                    disabled={markingId === c.id}
                                                    className="px-2.5 py-1.5 rounded-lg bg-white text-slate-600 border border-slate-200 hover:text-emerald-700 hover:bg-emerald-50 hover:border-emerald-200 font-semibold text-xs flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                                                    title="Đánh dấu đã xử lý"
                                                >
                                                    {markingId === c.id ? (
                                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                    ) : (
                                                        <>
                                                            <Check className="w-3.5 h-3.5" />
                                                            <span>Đã xử lý</span>
                                                        </>
                                                    )}
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => handleView(c)}
                                                className="px-2.5 py-1.5 rounded-lg bg-white text-slate-600 border border-slate-200 hover:text-blue-600 hover:bg-blue-50 hover:border-blue-200 font-semibold text-xs flex items-center gap-1 transition cursor-pointer"
                                                title="Xem & phản hồi"
                                            >
                                                <Eye className="w-3.5 h-3.5" />
                                                <span>Xem</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setDeleteTarget(c)}
                                                className="p-1.5 rounded-lg bg-white text-slate-500 border border-slate-200 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 font-semibold text-xs transition cursor-pointer"
                                                title="Xóa yêu cầu"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>

                {!isLoading && totalCount > 0 && (
                    <Pagination
                        currentPage={currentPage}
                        totalPages={totalPages}
                        totalCount={totalCount}
                        pageSize={PAGE_SIZE}
                        onPageChange={setCurrentPage}
                    />
                )}
            </div>

            {/* Modal xem chi tiết */}
            {selectedContact && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn"
                    onClick={() => setSelectedContact(null)}
                >
                    <div
                        className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-hidden flex flex-col"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200">
                            <div className="min-w-0">
                                <span className="text-[11px] font-bold text-blue-600 uppercase tracking-wider">Chi tiết liên hệ</span>
                                <h3 className="text-lg font-sans font-bold text-slate-900 mt-0.5 break-words">
                                    {selectedContact.subject}
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedContact(null)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer shrink-0"
                                aria-label="Đóng"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="px-6 py-5 space-y-4 overflow-y-auto">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                                <div>
                                    <div className="text-[11px] font-bold text-slate-400 uppercase">Khách hàng</div>
                                    <div className="font-bold text-slate-900 mt-0.5">{selectedContact.name}</div>
                                </div>
                                <div>
                                    <div className="text-[11px] font-bold text-slate-400 uppercase">Email</div>
                                    <a href={`mailto:${selectedContact.email}`} className="text-blue-600 hover:underline mt-0.5 inline-block break-all">
                                        {selectedContact.email}
                                    </a>
                                </div>
                                <div>
                                    <div className="text-[11px] font-bold text-slate-400 uppercase">Ngày gửi</div>
                                    <div className="text-slate-800 mt-0.5">
                                        {formatTime(selectedContact.created_at)} • {formatDate(selectedContact.created_at)}
                                    </div>
                                </div>
                                <div>
                                    <div className="text-[11px] font-bold text-slate-400 uppercase mb-1">Trạng thái</div>
                                    <StatusBadge isRead={selectedContact.is_read} />
                                </div>
                            </div>

                            {(() => {
                                const parsedDetail = parseContactMessage(selectedContact.message);
                                return (
                                    <div className="space-y-3">
                                        {(parsedDetail.phone || parsedDetail.department || parsedDetail.extras.length > 0) && (
                                            <div className="flex flex-wrap items-center gap-2 text-xs">
                                                {parsedDetail.phone && (
                                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200/80 font-medium tabular-nums">
                                                        <Phone className="w-3.5 h-3.5 text-slate-500" />
                                                        <span>{parsedDetail.phone}</span>
                                                    </span>
                                                )}
                                                {parsedDetail.department && (
                                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200/80 font-medium">
                                                        <Building2 className="w-3.5 h-3.5 text-slate-500" />
                                                        <span>{parsedDetail.department}</span>
                                                    </span>
                                                )}
                                                {parsedDetail.extras.map((extra, idx) => (
                                                    <span key={idx} className="inline-flex items-center px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200/80 font-medium">
                                                        {extra}
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                        <div>
                                            <div className="text-[11px] font-bold text-slate-400 uppercase mb-1.5">Nội dung</div>
                                            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 text-sm text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
                                                {parsedDetail.body || selectedContact.message}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })()}
                        </div>

                        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-200 bg-slate-50/60">
                            <button
                                type="button"
                                onClick={() => setSelectedContact(null)}
                                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition cursor-pointer"
                            >
                                Đóng
                            </button>
                            <a
                                href={`mailto:${selectedContact.email}?subject=${encodeURIComponent('Re: ' + selectedContact.subject)}`}
                                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition shadow-xs flex items-center gap-1.5"
                            >
                                <Mail className="w-3.5 h-3.5" />
                                <span>Phản hồi qua email</span>
                            </a>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal xác nhận xóa */}
            {deleteTarget && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn"
                    onClick={() => !isDeleting && setDeleteTarget(null)}
                >
                    <div
                        className="bg-white rounded-2xl shadow-2xl w-full max-w-sm max-h-[90vh] overflow-y-auto p-6 text-center"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-3">
                            <Trash2 className="w-6 h-6" />
                        </div>
                        <h3 className="text-base font-bold text-slate-900">Xóa liên hệ này?</h3>
                        <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                            Liên hệ của <strong className="text-slate-800">{deleteTarget.name}</strong> sẽ bị xóa vĩnh viễn và không thể khôi phục.
                        </p>
                        <div className="flex gap-2 mt-5">
                            <button
                                type="button"
                                onClick={() => setDeleteTarget(null)}
                                disabled={isDeleting}
                                className="flex-1 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer disabled:opacity-60"
                            >
                                Hủy
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmDelete}
                                disabled={isDeleting}
                                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition cursor-pointer shadow-xs disabled:opacity-60 flex items-center justify-center gap-1.5"
                            >
                                {isDeleting ? (
                                    <>
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        <span>Đang xóa...</span>
                                    </>
                                ) : (
                                    'Xóa'
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
