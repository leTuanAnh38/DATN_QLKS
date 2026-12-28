import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { AdminRefreshButton, AdminPrimaryButton } from '../../../components/admin/AdminActionButtons';
import {
    Package,
    Archive,
    PhoneCall,
    CheckCircle2,
    Target,
    Search,
    X,
    Plus,
    Trash2,
    Handshake,
    AlertTriangle,
    Loader2,
    MapPin,
    UserCheck,
    Phone,
    ZoomIn,
    Sparkles,
    Smartphone,
    FileText,
    Shirt,
    Glasses,
    Luggage,
    Clock,
    FileCheck,
    PackageSearch,
    ArrowUpDown,
    Copy,
    Mail,
    Check
} from 'lucide-react';
import roomService from '../../../services/roomService';
import ReportLostItemModal from '../../../components/admin/modals/shared/ReportLostItemModal';
import { useHasPermission } from '../../../utils/permission';
import { useAuth } from '../../../store/authStore';

export default function LostAndFoundManagement() {
    const { user } = useAuth();
    const isManagerOrAdmin = Boolean(user?.is_superuser || ['admin', 'owner', 'manager'].includes(user?.role));
    const canDelete = useHasPermission('rooms', 'delete') || isManagerOrAdmin;

    const [items, setItems] = useState([]);
    const [stats, setStats] = useState({
        total: 0,
        stored: 0,
        contacted: 0,
        returned: 0,
        disposed: 0,
        return_rate: 0
    });
    const [isLoading, setIsLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [categoryFilter, setCategoryFilter] = useState('all');
    const [sortBy, setSortBy] = useState('priority'); // 'priority' | 'newest' | 'oldest'

    // Phân trang
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(6);

    // Modals
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [selectedItemForReturn, setSelectedItemForReturn] = useState(null);
    const [returnModalData, setReturnModalData] = useState({
        returned_to: '',
        return_note: '',
        isSubmitting: false,
        error: ''
    });
    const [previewImage, setPreviewImage] = useState(null);
    const [alertMessage, setAlertMessage] = useState(null);

    // Delete Modal
    const [deletingItem, setDeletingItem] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);

    // AI Match Owner Modal
    const [aiMatchItem, setAiMatchItem] = useState(null);
    const [aiMatchResult, setAiMatchResult] = useState(null);
    const [isMatchingOwner, setIsMatchingOwner] = useState(false);
    const [aiMatchError, setAiMatchError] = useState('');
    const [applyingMatchIdx, setApplyingMatchIdx] = useState(null);
    const [copiedDraftIdx, setCopiedDraftIdx] = useState(null);
    const [copiedBookingId, setCopiedBookingId] = useState(null);

    const handleCopyBookingCode = async (code, itemId) => {
        if (!code) return;
        try {
            await navigator.clipboard.writeText(code);
            setCopiedBookingId(itemId);
            setTimeout(() => setCopiedBookingId(null), 1800);
        } catch {
            // ignore clipboard permission issues
        }
    };

    const capitalizeFirst = (text) => {
        const s = String(text || '').trim();
        if (!s) return '';
        return s.charAt(0).toUpperCase() + s.slice(1);
    };

    const handleOpenAiMatch = async (item) => {
        setAiMatchItem(item);
        setAiMatchResult(null);
        setAiMatchError('');
        setCopiedDraftIdx(null);
        setIsMatchingOwner(true);
        try {
            const res = await roomService.aiMatchLostAndFoundOwner(item.id);
            if (res?.success) {
                setAiMatchResult(res);
            } else {
                setAiMatchError(res?.message || 'Không thể chạy AI đối chiếu chủ nhân.');
            }
        } finally {
            setIsMatchingOwner(false);
        }
    };

    const handleCopyDraftMessage = async (msg, idx) => {
        try {
            await navigator.clipboard.writeText(msg);
            setCopiedDraftIdx(idx);
            setTimeout(() => setCopiedDraftIdx(null), 2200);
        } catch {
            // ignore clipboard permission issues
        }
    };

    const handleAssignMatchedOwner = async (match, idx) => {
        if (!aiMatchItem) return;
        setApplyingMatchIdx(idx);
        try {
            const payload = {
                guest_name: match.guest_name || aiMatchItem.guest_name || '',
                guest_phone: match.guest_phone || aiMatchItem.guest_phone || '',
                status: 'contacted',
            };
            if (match.booking_id) {
                payload.booking = match.booking_id;
            }
            const res = await roomService.updateLostAndFoundItem(aiMatchItem.id, payload);
            if (res?.success) {
                setAlertMessage({
                    type: 'success',
                    text: `Đã gán khách "${match.guest_name}" cho phiếu #${aiMatchItem.tracking_code} và chuyển trạng thái Đã liên hệ.`
                });
                setTimeout(() => setAlertMessage(null), 4000);
                setAiMatchItem(null);
                setAiMatchResult(null);
                loadData(true);
            } else {
                setAiMatchError(res?.message || 'Không thể cập nhật chủ nhân cho phiếu đồ thất lạc.');
            }
        } finally {
            setApplyingMatchIdx(null);
        }
    };

    const loadData = useCallback(async (silent = false) => {
        if (!silent) setIsLoading(true);
        try {
            const params = {};
            if (statusFilter !== 'all') params.status = statusFilter;
            if (categoryFilter !== 'all') params.category = categoryFilter;
            if (searchTerm.trim()) params.search = searchTerm.trim();

            const [itemsRes, statsRes] = await Promise.all([
                roomService.getLostAndFoundItems(params),
                roomService.getLostAndFoundStats()
            ]);

            if (itemsRes.success) {
                setItems(itemsRes.data);
            }
            if (statsRes.success) {
                setStats(statsRes);
            }
        } catch (error) {
            console.error('Error fetching lost & found items:', error);
        } finally {
            if (!silent) setIsLoading(false);
        }
    }, [statusFilter, categoryFilter, searchTerm]);

    useEffect(() => {
        const timer = setTimeout(() => {
            loadData();
        }, 300);
        return () => clearTimeout(timer);
    }, [loadData]);

    useEffect(() => {
        setCurrentPage(1);
    }, [statusFilter, categoryFilter, searchTerm, sortBy]);

    const handleOpenReturnModal = (item) => {
        setSelectedItemForReturn(item);
        setReturnModalData({
            returned_to: item.guest_name ? `${item.guest_name} (${item.guest_phone || 'Khách lưu trú'})` : '',
            return_note: '',
            isSubmitting: false,
            error: ''
        });
    };

    const handleConfirmReturn = async (e) => {
        e.preventDefault();
        if (!returnModalData.returned_to.trim()) {
            setReturnModalData((prev) => ({ ...prev, error: 'Vui lòng nhập thông tin người nhận lại đồ.' }));
            return;
        }

        setReturnModalData((prev) => ({ ...prev, isSubmitting: true, error: '' }));
        try {
            const res = await roomService.returnLostAndFoundItem(selectedItemForReturn.id, {
                returned_to: returnModalData.returned_to.trim(),
                return_note: returnModalData.return_note.trim()
            });

            if (res && res.success) {
                const returnedId = selectedItemForReturn.id;
                const returnedToName = returnModalData.returned_to.trim();
                setAlertMessage({
                    type: 'success',
                    text: `Đã bàn giao trao trả món đồ #${selectedItemForReturn.tracking_code} thành công!`
                });
                setSelectedItemForReturn(null);
                setItems((prev) =>
                    prev.map((i) =>
                        i.id === returnedId ? { ...i, status: 'returned', returned_to: returnedToName } : i
                    )
                );
                loadData(true);
                setTimeout(() => setAlertMessage(null), 3500);
            } else {
                setReturnModalData((prev) => ({
                    ...prev,
                    isSubmitting: false,
                    error: res?.message || 'Bàn giao thất bại.'
                }));
            }
        } catch (error) {
            setReturnModalData((prev) => ({
                ...prev,
                isSubmitting: false,
                error: 'Đã có lỗi xảy ra khi thực hiện bàn giao.'
            }));
        }
    };

    const handleConfirmDelete = async () => {
        if (!deletingItem || !canDelete) return;
        setIsDeleting(true);
        try {
            const res = await roomService.deleteLostAndFoundItem(deletingItem.id);
            setDeletingItem(null);
            if (res && res.success) {
                const delId = deletingItem.id;
                setAlertMessage({
                    type: 'success',
                    text: `Đã xóa vĩnh viễn phiếu đồ thất lạc #${deletingItem.tracking_code} (${deletingItem.item_name}) thành công!`
                });
                setItems((prev) => prev.filter((i) => i.id !== delId));
                loadData(true);
                setTimeout(() => setAlertMessage(null), 3500);
            } else {
                setAlertMessage({
                    type: 'error',
                    text: res?.message || 'Xóa phiếu đồ thất lạc thất bại.'
                });
                setTimeout(() => setAlertMessage(null), 3500);
            }
        } catch {
            setDeletingItem(null);
            setAlertMessage({
                type: 'error',
                text: 'Đã có lỗi xảy ra khi xóa phiếu đồ thất lạc.'
            });
            setTimeout(() => setAlertMessage(null), 3500);
        } finally {
            setIsDeleting(false);
        }
    };

    const statusConfig = {
        stored: {
            label: 'Đang lưu kho',
            badge: 'bg-amber-50 text-amber-700 border-amber-200',
            dot: 'bg-amber-500'
        },
        contacted: {
            label: 'Đã liên hệ khách',
            badge: 'bg-blue-50 text-blue-700 border-blue-200',
            dot: 'bg-blue-500'
        },
        returned: {
            label: 'Đã trao trả khách',
            badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
            dot: 'bg-emerald-500'
        },
        disposed: {
            label: 'Đã thanh lý / Hủy',
            badge: 'bg-slate-100 text-slate-600 border-slate-200',
            dot: 'bg-slate-400'
        }
    };

    const categoryConfig = {
        electronics: {
            label: 'Thiết bị điện tử',
            icon: Smartphone,
            bg: 'bg-blue-50 text-blue-600 border-blue-100'
        },
        valuable: {
            label: 'Đồ giá trị / Trang sức',
            icon: Sparkles,
            bg: 'bg-amber-50 text-amber-600 border-amber-100'
        },
        documents: {
            label: 'Giấy tờ / Ví tiền',
            icon: FileText,
            bg: 'bg-indigo-50 text-indigo-600 border-indigo-100'
        },
        clothing: {
            label: 'Quần áo / Giày dép',
            icon: Shirt,
            bg: 'bg-violet-50 text-violet-600 border-violet-100'
        },
        accessories: {
            label: 'Phụ kiện / Mỹ phẩm',
            icon: Glasses,
            bg: 'bg-pink-50 text-pink-600 border-pink-100'
        },
        other: {
            label: 'Khác',
            icon: Package,
            bg: 'bg-slate-50 text-slate-600 border-slate-200'
        }
    };

    const formatDateTime = (dtStr) => {
        if (!dtStr) return '-';
        const d = new Date(dtStr);
        if (Number.isNaN(d.getTime())) return '-';
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        const mo = String(d.getMonth() + 1).padStart(2, '0');
        const yyyy = d.getFullYear();
        return `${hh}:${mm} ${dd}/${mo}/${yyyy}`;
    };

    // Sắp xếp vận hành: ưu tiên đồ đang lưu kho -> đã liên hệ -> đã trao trả -> đã thanh lý
    const sortedItems = useMemo(() => {
        const statusPriority = { stored: 1, contacted: 2, returned: 3, disposed: 4 };
        const getTime = (item) => new Date(item.found_date || item.created_at || 0).getTime();

        return [...items].sort((a, b) => {
            if (sortBy === 'newest') return getTime(b) - getTime(a);
            if (sortBy === 'oldest') return getTime(a) - getTime(b);

            const pA = statusPriority[a.status] || 99;
            const pB = statusPriority[b.status] || 99;
            if (pA !== pB) return pA - pB;
            return getTime(b) - getTime(a);
        });
    }, [items, sortBy]);

    const totalItems = sortedItems.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const startIndex = (currentPage - 1) * pageSize;
    const endIndex = Math.min(startIndex + pageSize, totalItems);
    const paginatedItems = sortedItems.slice(startIndex, endIndex);

    return (
        <div className="space-y-4 animate-fadeIn pb-12">
            {/* Alert Floating - Luôn hiển thị trên cùng (z-[99999]) */}
            {alertMessage && (
                <div
                    className={`fixed top-5 right-5 z-[99999] max-w-md p-4 border rounded-2xl text-xs sm:text-sm font-semibold flex items-center justify-between shadow-2xl animate-fadeIn ${
                        alertMessage.type === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                >
                    <div className="flex items-center gap-2">
                        {alertMessage.type === 'success' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                        )}
                        <span>{alertMessage.text}</span>
                    </div>
                    <button
                        onClick={() => setAlertMessage(null)}
                        className={`p-1 rounded-lg hover:bg-black/5 transition cursor-pointer ml-3 ${
                            alertMessage.type === 'success' ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            {/* Header Title */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white px-4 py-3.5 sm:px-5 sm:py-4 rounded-2xl border border-slate-200/80 shadow-xs">
                <div className="min-w-0">
                    <h2 className="text-lg sm:text-xl font-sans font-bold text-slate-900 tracking-tight">
                        Quản Lý Đồ Thất Lạc
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Tiếp nhận, lưu kho bảo quản và trao trả tài sản khách bỏ quên tại phòng hoặc khu vực khách sạn
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <AdminRefreshButton
                        onClick={() => loadData(false)}
                        isLoading={isLoading}
                        title="Làm mới danh sách đồ thất lạc"
                    />
                    <AdminPrimaryButton onClick={() => setIsCreateModalOpen(true)}>
                        Báo Đồ Thất Lạc Mới
                    </AdminPrimaryButton>
                </div>
            </div>

            {/* 5 Thẻ KPI — Đồng bộ nền trắng viền xám mảnh & icon ô vuông bên trái */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-xs flex items-center gap-3 hover:border-slate-300 transition">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center border border-slate-200/70 shrink-0">
                        <Package className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                            Tổng tiếp nhận
                        </div>
                        <div className="text-xl sm:text-2xl font-bold text-slate-900 tabular-nums leading-tight mt-0.5">
                            {stats.total}
                        </div>
                    </div>
                </div>

                <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-xs flex items-center gap-3 hover:border-slate-300 transition">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-100 shrink-0">
                        <Archive className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                            Đang lưu kho
                        </div>
                        <div className="text-xl sm:text-2xl font-bold text-amber-600 tabular-nums leading-tight mt-0.5">
                            {stats.stored}
                        </div>
                    </div>
                </div>

                <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-xs flex items-center gap-3 hover:border-slate-300 transition">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100 shrink-0">
                        <PhoneCall className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                            Đã liên hệ khách
                        </div>
                        <div className="text-xl sm:text-2xl font-bold text-blue-600 tabular-nums leading-tight mt-0.5">
                            {stats.contacted}
                        </div>
                    </div>
                </div>

                <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-xs flex items-center gap-3 hover:border-slate-300 transition">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100 shrink-0">
                        <CheckCircle2 className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                            Đã trao trả
                        </div>
                        <div className="text-xl sm:text-2xl font-bold text-emerald-600 tabular-nums leading-tight mt-0.5">
                            {stats.returned}
                        </div>
                    </div>
                </div>

                <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-xs flex items-center gap-3 col-span-2 lg:col-span-1 hover:border-slate-300 transition">
                    <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100 shrink-0">
                        <Target className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                            Tỷ lệ trao trả
                        </div>
                        <div className="text-xl sm:text-2xl font-bold text-indigo-600 tabular-nums leading-tight mt-0.5">
                            {stats.return_rate}%
                        </div>
                    </div>
                </div>
            </div>

            {/* Filter & Search Bar — Gọn chiều cao để hiện nhiều nội dung thẻ hơn trên màn hình laptop */}
            <div className="px-3.5 py-2.5 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-2">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                    {/* Search Input */}
                    <div className="relative flex-1">
                        <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
                            <Search className="w-4 h-4" />
                        </span>
                        <input
                            type="text"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder="Tìm mã phiếu, tên đồ, số phòng, tên khách, SĐT..."
                            className="w-full h-9 pl-9 pr-8 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                        />
                        {searchTerm && (
                            <button
                                type="button"
                                onClick={() => setSearchTerm('')}
                                className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-600 transition cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>

                    {/* Category Filter & Sort */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <select
                            value={categoryFilter}
                            onChange={(e) => setCategoryFilter(e.target.value)}
                            className="h-9 px-3 bg-slate-50 hover:bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
                        >
                            <option value="all">Tất cả phân loại</option>
                            <option value="electronics">Thiết bị điện tử</option>
                            <option value="valuable">Đồ giá trị / Trang sức</option>
                            <option value="documents">Giấy tờ / Ví tiền</option>
                            <option value="clothing">Quần áo / Giày dép</option>
                            <option value="accessories">Phụ kiện / Mỹ phẩm</option>
                            <option value="other">Khác</option>
                        </select>

                        <div className="h-9 flex items-center gap-1.5 bg-slate-50 hover:bg-white border border-slate-200 rounded-xl px-2.5">
                            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <select
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value)}
                                aria-label="Sắp xếp đồ thất lạc"
                                className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none cursor-pointer"
                            >
                                <option value="priority">Ưu tiên chưa trả trước</option>
                                <option value="newest">Mới nhặt gần nhất</option>
                                <option value="oldest">Cũ nhất trước</option>
                            </select>
                        </div>
                    </div>
                </div>

                {/* Status Tabs — Dùng màu xanh dương chủ đạo đồng bộ toàn hệ thống */}
                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-1.5 border-t border-slate-100">
                    {[
                        { key: 'all', label: 'Tất cả', count: stats.total },
                        { key: 'stored', label: 'Đang lưu kho', count: stats.stored },
                        { key: 'contacted', label: 'Đã liên hệ', count: stats.contacted },
                        { key: 'returned', label: 'Đã trao trả', count: stats.returned },
                        { key: 'disposed', label: 'Đã thanh lý', count: stats.disposed }
                    ].map((tab) => (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => setStatusFilter(tab.key)}
                            className={`h-8 px-3 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 ${
                                statusFilter === tab.key
                                    ? 'bg-blue-600 text-white shadow-xs'
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                        >
                            <span>{tab.label}</span>
                            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums ${
                                statusFilter === tab.key ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-700'
                            }`}>
                                {tab.count}
                            </span>
                        </button>
                    ))}
                </div>
            </div>

            {/* Main Items Grid / List */}
            {isLoading ? (
                <div className="py-20 text-center text-slate-400 text-sm flex flex-col items-center justify-center gap-3">
                    <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
                    <span>Đang tải danh sách đồ thất lạc...</span>
                </div>
            ) : items.length === 0 ? (
                <div className="py-16 text-center bg-white rounded-2xl border border-dashed border-slate-300 p-6">
                    <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3 border border-blue-100 shadow-2xs">
                        <Luggage className="w-7 h-7" />
                    </div>
                    <h4 className="text-base font-bold text-slate-800">Không có đồ thất lạc nào</h4>
                    <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                        Không tìm thấy tài sản nào phù hợp với bộ lọc hiện tại. Bấm "Báo Đồ Thất Lạc Mới" nếu bạn vừa nhặt được đồ khách để quên.
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {paginatedItems.map((item) => {
                        const statusObj = statusConfig[item.status] || statusConfig.stored;
                        const catObj = categoryConfig[item.category] || categoryConfig.other;
                        const CategoryIcon = catObj.icon;
                        const isReturned = item.status === 'returned';
                        const displayItemName = capitalizeFirst(item.item_name);
                        const bookingRef = item.booking_code || (item.booking ? String(item.booking) : '');

                        return (
                            <div
                                key={item.id}
                                className="h-full rounded-2xl border border-slate-200 hover:border-blue-200 bg-white shadow-2xs hover:shadow-md transition-all flex flex-col overflow-hidden"
                            >
                                {/* Card Header */}
                                <div className="p-3.5 bg-slate-50/70 border-b border-slate-100 flex items-start justify-between gap-2.5">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border shadow-2xs ${catObj.bg}`}>
                                            <CategoryIcon className="w-5 h-5" />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-1.5">
                                                <span className="font-mono text-[11px] font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200/80">
                                                    #{item.tracking_code}
                                                </span>
                                                {item.room_number && (
                                                    <span className="text-[10.5px] font-bold text-slate-700 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                                                        P.{item.room_number}
                                                    </span>
                                                )}
                                            </div>
                                            <h4 className="font-bold text-sm text-slate-900 truncate mt-0.5" title={displayItemName}>
                                                {displayItemName}
                                            </h4>
                                        </div>
                                    </div>

                                    {/* Status Badge */}
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex items-center gap-1.5 shrink-0 whitespace-nowrap ${statusObj.badge}`}>
                                        <span className={`w-1.5 h-1.5 rounded-full ${statusObj.dot}`}></span>
                                        <span>{statusObj.label}</span>
                                    </span>
                                </div>

                                {/* Card Body */}
                                <div className="p-3.5 flex-1 flex flex-col space-y-2.5 text-xs text-slate-600">
                                    {/* Ảnh vật phẩm hiển thị trọn vẹn (object-contain) + xem phóng to Lightbox */}
                                    {item.image_url && (
                                        <div
                                            onClick={() => setPreviewImage({ url: item.image_url, title: displayItemName })}
                                            className="relative h-40 rounded-lg overflow-hidden border border-slate-100 group/img cursor-pointer bg-slate-50 flex items-center justify-center p-1.5"
                                            title="Bấm để phóng to xem chi tiết ảnh vật phẩm"
                                        >
                                            <img
                                                src={item.image_url}
                                                alt={displayItemName}
                                                className="w-full h-full object-contain group-hover/img:scale-[1.03] transition duration-300"
                                            />
                                            <div className="absolute bottom-2 right-2 px-2 py-1 rounded-lg bg-slate-900/75 text-white text-[11px] font-medium inline-flex items-center gap-1 opacity-0 group-hover/img:opacity-100 transition backdrop-blur-2xs shadow-xs">
                                                <ZoomIn className="w-3.5 h-3.5" />
                                                <span>Phóng to</span>
                                            </div>
                                        </div>
                                    )}

                                    {/* Vị trí tìm thấy */}
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                                            <MapPin className="w-3.5 h-3.5 text-slate-400" />
                                            <span>Vị trí nhặt:</span>
                                        </span>
                                        <strong className="text-slate-800 text-right truncate">
                                            {item.location_found}
                                        </strong>
                                    </div>

                                    {/* Nơi cất giữ */}
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                                            <Archive className="w-3.5 h-3.5 text-slate-400" />
                                            <span>Nơi lưu kho:</span>
                                        </span>
                                        <span className="font-semibold text-slate-800 text-right truncate">
                                            {item.storage_location}
                                        </span>
                                    </div>

                                    {/* Người tìm thấy & Thời gian (ngăn cách dấu chấm gọn gàng) */}
                                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 text-[11px]">
                                        <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                                            <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                                            <span>Người nhặt:</span>
                                        </span>
                                        <span className="font-medium text-slate-700 truncate tabular-nums">
                                            {item.finder_name || 'Nhân viên buồng'} · {formatDateTime(item.found_date)}
                                        </span>
                                    </div>

                                    {/* Khách hàng liên quan & Mã Booking nghiệp vụ (#BK-...) */}
                                    {(item.guest_name || item.guest_phone || bookingRef) && (
                                        <div className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 text-slate-800 space-y-1.5">
                                            {(item.guest_name || item.guest_phone) && (
                                                <div className="font-semibold flex items-center justify-between gap-2 text-xs">
                                                    <span className="truncate text-slate-900">
                                                        Khách: {item.guest_name || 'Khách lưu trú'}
                                                    </span>
                                                    {item.guest_phone && (
                                                        <a
                                                            href={`tel:${item.guest_phone}`}
                                                            className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-semibold text-[11px] hover:underline shrink-0 tabular-nums"
                                                        >
                                                            <Phone className="w-3 h-3" />
                                                            {item.guest_phone}
                                                        </a>
                                                    )}
                                                </div>
                                            )}
                                            {bookingRef && (
                                                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 pt-1 border-t border-slate-200/60">
                                                    <span>Đơn phòng liên quan:</span>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleCopyBookingCode(bookingRef, item.id)}
                                                        className="inline-flex items-center gap-1 font-mono font-medium text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                                                        title="Bấm để sao chép mã đặt phòng"
                                                    >
                                                        <span>#{bookingRef}</span>
                                                        {copiedBookingId === item.id ? (
                                                            <Check className="w-3 h-3 text-emerald-600" />
                                                        ) : (
                                                            <Copy className="w-3 h-3 text-blue-400" />
                                                        )}
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* Description */}
                                    {item.description && (
                                        <div className="text-[11px] text-slate-500 bg-slate-50 p-2 rounded-xl italic border border-slate-100">
                                            "{item.description}"
                                        </div>
                                    )}

                                    {/* Return Details if already returned */}
                                    {isReturned && (
                                        <div className="p-2.5 rounded-xl bg-emerald-50/75 border border-emerald-200/80 text-emerald-950 text-[11px] space-y-1">
                                            <div className="font-bold flex items-center gap-1.5 text-emerald-800">
                                                <FileCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                                <span className="truncate">Đã bàn giao cho: {item.returned_to}</span>
                                            </div>
                                            <div className="text-[10.5px] text-emerald-700 flex items-center gap-1 tabular-nums">
                                                <Clock className="w-3 h-3 shrink-0" />
                                                <span className="truncate">Xử lý bởi: {item.handled_by_name || 'Lễ tân'} · {formatDateTime(item.returned_date)}</span>
                                            </div>
                                            {item.return_note && (
                                                <div className="text-[10.5px] text-emerald-700 italic bg-white/75 p-1.5 rounded-lg border border-emerald-100">
                                                    Ghi chú: {item.return_note}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {/* Card Footer Actions — Luôn neo sát đáy thẻ, nút Xóa tiết chế trung tính */}
                                <div className="mt-auto px-3.5 py-3 bg-slate-50/70 border-t border-slate-100 flex items-center gap-2">
                                    {!isReturned ? (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => handleOpenAiMatch(item)}
                                                className="h-9 px-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold text-xs rounded-xl transition inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                                                title="AI đối chiếu lịch sử phòng, Chatbot và Liên hệ để tìm chủ nhân món đồ"
                                            >
                                                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                                                <span>AI Tìm chủ</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleOpenReturnModal(item)}
                                                className="h-9 flex-1 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-2xs transition inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap min-w-0"
                                            >
                                                <Handshake className="w-3.5 h-3.5 shrink-0" />
                                                <span className="truncate">Bàn Giao Trả Khách</span>
                                            </button>
                                        </>
                                    ) : (
                                        <div className="h-9 flex-1 px-3 bg-emerald-50 text-emerald-700 text-xs font-semibold rounded-xl border border-emerald-200/70 flex items-center justify-center gap-1.5">
                                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                            <span>Đã hoàn tất trao trả</span>
                                        </div>
                                    )}

                                    {canDelete && (
                                        <button
                                            type="button"
                                            onClick={() => setDeletingItem(item)}
                                            className="w-9 h-9 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 transition cursor-pointer inline-flex items-center justify-center shrink-0"
                                            title="Xóa phiếu đồ thất lạc"
                                            aria-label="Xóa phiếu đồ thất lạc"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Pagination Controls */}
            {!isLoading && totalItems > 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xs">
                    <div className="flex items-center gap-3 text-xs text-slate-500">
                        <span>
                            Hiển thị <strong className="text-slate-800">{startIndex + 1} - {endIndex}</strong> trên tổng <strong className="text-slate-800">{totalItems}</strong> đồ thất lạc
                        </span>
                        <div className="flex items-center gap-1.5 pl-3 border-l border-slate-200">
                            <span className="text-slate-400">Hiển thị:</span>
                            <select
                                value={pageSize}
                                onChange={(e) => {
                                    setPageSize(Number(e.target.value));
                                    setCurrentPage(1);
                                }}
                                className="px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
                            >
                                <option value={6}>6 món / trang</option>
                                <option value={9}>9 món / trang</option>
                                <option value={12}>12 món / trang</option>
                                <option value={24}>24 món / trang</option>
                            </select>
                        </div>
                    </div>

                    {totalPages > 1 && (
                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                disabled={currentPage === 1}
                                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                                    currentPage === 1
                                        ? 'bg-slate-50 text-slate-300 border-slate-200 cursor-not-allowed'
                                        : 'bg-white text-slate-700 hover:bg-slate-100 border-slate-200 cursor-pointer'
                                }`}
                            >
                                ← Trước
                            </button>

                            {Array.from({ length: totalPages }, (_, i) => i + 1)
                                .filter((p) => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1)
                                .reduce((acc, p, idx, arr) => {
                                    if (idx > 0 && p - arr[idx - 1] > 1) {
                                        acc.push('...');
                                    }
                                    acc.push(p);
                                    return acc;
                                }, [])
                                .map((p, idx) =>
                                    p === '...' ? (
                                        <span key={`ellipsis-${idx}`} className="px-2 py-1 text-slate-400 text-xs">
                                            ...
                                        </span>
                                    ) : (
                                        <button
                                            key={p}
                                            type="button"
                                            onClick={() => setCurrentPage(p)}
                                            className={`min-w-8 h-8 px-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                                                currentPage === p
                                                    ? 'bg-blue-600 text-white shadow-xs'
                                                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                                            }`}
                                        >
                                            {p}
                                        </button>
                                    )
                                )}

                            <button
                                type="button"
                                disabled={currentPage === totalPages}
                                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                                    currentPage === totalPages
                                        ? 'bg-slate-50 text-slate-300 border-slate-200 cursor-not-allowed'
                                        : 'bg-white text-slate-700 hover:bg-slate-100 border-slate-200 cursor-pointer'
                                }`}
                            >
                                Sau →
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* Modal 1: Báo đồ thất lạc mới */}
            <ReportLostItemModal
                isOpen={isCreateModalOpen}
                onClose={() => setIsCreateModalOpen(false)}
                onSuccess={(res) => {
                    setAlertMessage({
                        type: 'success',
                        text: res.message || 'Đã ghi nhận đồ thất lạc mới thành công!'
                    });
                    loadData(true);
                    setTimeout(() => setAlertMessage(null), 3500);
                }}
            />

            {/* Modal 2: Bàn giao trả khách */}
            {selectedItemForReturn && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs animate-fadeIn">
                    <div className="bg-white w-full max-w-md max-h-[88vh] flex flex-col rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
                        <div className="px-5 py-3.5 bg-white border-b border-slate-200 text-slate-900 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shadow-2xs shrink-0">
                                    <Handshake className="w-5 h-5" />
                                </div>
                                <div>
                                    <h3 className="font-bold text-sm text-slate-900">Xác Nhận Bàn Giao Trả Khách</h3>
                                    <p className="text-[11px] text-slate-500">Ghi nhận thông tin người nhận đồ thất lạc</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedItemForReturn(null)}
                                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition cursor-pointer shrink-0"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleConfirmReturn} className="flex flex-col flex-1 min-h-0 text-xs">
                            <div className="p-5 space-y-3.5 overflow-y-auto flex-1">
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                                <div className="font-bold text-slate-800 text-sm">
                                    {selectedItemForReturn.item_name}
                                </div>
                                <div className="text-slate-500 font-mono text-[11px]">
                                    Mã phiếu: #{selectedItemForReturn.tracking_code} | Vị trí: {selectedItemForReturn.location_found}
                                </div>
                            </div>

                            {returnModalData.error && (
                                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 flex items-center gap-2">
                                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                                    <span>{returnModalData.error}</span>
                                </div>
                            )}

                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">
                                    Người nhận lại (Họ tên & SĐT / CCCD) <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={returnModalData.returned_to}
                                    onChange={(e) =>
                                        setReturnModalData((prev) => ({ ...prev, returned_to: e.target.value }))
                                    }
                                    placeholder="VD: Anh Nguyễn Văn A - 0901234567 (CCCD: 00120000xxxx)"
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                            </div>

                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">
                                    Ghi chú biên bản bàn giao
                                </label>
                                <textarea
                                    rows={2}
                                    value={returnModalData.return_note}
                                    onChange={(e) =>
                                        setReturnModalData((prev) => ({ ...prev, return_note: e.target.value }))
                                    }
                                    placeholder="Khách đã kiểm tra đầy đủ tài sản nguyên vẹn, đã ký biên bản bàn giao tại quầy Lễ tân..."
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                            </div>
                            </div>

                            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => setSelectedItemForReturn(null)}
                                    disabled={returnModalData.isSubmitting}
                                    className="px-4 py-2 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-semibold rounded-xl transition cursor-pointer"
                                >
                                    Đóng
                                </button>
                                <button
                                    type="submit"
                                    disabled={returnModalData.isSubmitting}
                                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-md transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                    {returnModalData.isSubmitting ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                    )}
                                    <span>Xác nhận đã trả khách</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Modal 3: Xác nhận xóa phiếu đồ thất lạc (Chỉ Quản lý/Admin) */}
            {deletingItem && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-fadeIn"
                    onClick={(e) => { if (e.target === e.currentTarget && !isDeleting) setDeletingItem(null); }}
                >
                    <div className="bg-white w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl shadow-2xl border border-slate-200">
                        <div className="p-6 text-center">
                            <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto mb-4">
                                <Trash2 className="w-6 h-6" />
                            </div>
                            <h3 className="text-lg font-bold text-slate-900 mb-1">
                                Xác Nhận Xóa Phiếu Đồ Thất Lạc?
                            </h3>
                            <p className="text-xs text-slate-500 mb-4">
                                Hành động này sẽ xóa vĩnh viễn phiếu <strong className="text-slate-800">#{deletingItem.tracking_code} - {deletingItem.item_name}</strong> khỏi hệ thống.
                            </p>
                            <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-800 text-[11px] text-left mb-5 flex items-start gap-2">
                                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                <div>
                                    <strong>Lưu ý:</strong> Thao tác này chỉ dành cho Quản trị viên hoặc Quản lý để loại bỏ các phiếu lập sai hoặc kiểm thử.
                                </div>
                            </div>
                            <div className="flex items-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => setDeletingItem(null)}
                                    disabled={isDeleting}
                                    className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-50 transition cursor-pointer"
                                >
                                    Hủy Bỏ
                                </button>
                                <button
                                    type="button"
                                    onClick={handleConfirmDelete}
                                    disabled={isDeleting}
                                    className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md shadow-rose-600/30 transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                    {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    <span>Xác Nhận Xóa</span>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal 4: AI Đối chiếu chủ nhân đồ thất lạc */}
            {aiMatchItem && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs animate-fadeIn"
                    onClick={(e) => {
                        if (e.target === e.currentTarget && !isMatchingOwner && applyingMatchIdx === null) {
                            setAiMatchItem(null);
                        }
                    }}
                >
                    <div className="bg-white w-full max-w-2xl max-h-[90vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
                        {/* Header */}
                        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-gradient-to-r from-indigo-50/80 via-white to-purple-50/60 shrink-0">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                                    <Sparkles className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                    <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                                        AI Đối chiếu Chủ nhân — #{aiMatchItem.tracking_code}
                                    </h3>
                                    <p className="text-[11px] text-slate-500 truncate">
                                        {aiMatchItem.item_name} • Nhặt tại: {aiMatchItem.location_found}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                disabled={isMatchingOwner || applyingMatchIdx !== null}
                                onClick={() => setAiMatchItem(null)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Body */}
                        <div className="p-5 space-y-4 overflow-y-auto flex-1">
                            {isMatchingOwner ? (
                                <div className="py-10 flex flex-col items-center justify-center gap-2.5 text-center">
                                    <Loader2 className="w-7 h-7 text-indigo-600 animate-spin" />
                                    <div className="text-xs font-bold text-slate-800">
                                        AI đang đối chiếu lịch sử phòng, Chatbot AI &amp; Hộp thư Liên hệ...
                                    </div>
                                    <p className="text-[11px] text-slate-500 max-w-md">
                                        Hệ thống tự động quét khách đang ở, khách vừa check-out và các tin nhắn báo mất đồ gần đây.
                                    </p>
                                </div>
                            ) : aiMatchError ? (
                                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                                    <AlertTriangle className="w-4 h-4 shrink-0" />
                                    <span>{aiMatchError}</span>
                                </div>
                            ) : aiMatchResult ? (
                                <>
                                    {/* Tóm tắt & Số liệu quét */}
                                    <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200/80 space-y-2">
                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                            <span className="text-[11px] font-bold text-indigo-900">
                                                {aiMatchResult.engine === 'gemini' ? 'Kết quả phân tích từ Gemini AI' : 'Kết quả đối chiếu tự động'}
                                            </span>
                                            {aiMatchResult.stats && (
                                                <span className="text-[10.5px] font-semibold text-indigo-700 bg-white px-2 py-0.5 rounded-full border border-indigo-200">
                                                    Quét {aiMatchResult.stats.bookings_scanned} lượt phòng • {aiMatchResult.stats.chatbot_scanned} Chatbot • {aiMatchResult.stats.contacts_scanned} Liên hệ
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-xs text-slate-700 leading-relaxed">
                                            {aiMatchResult.summary}
                                        </p>
                                    </div>

                                    {/* Danh sách ứng viên khớp */}
                                    {aiMatchResult.matches?.length > 0 ? (
                                        <div className="space-y-3">
                                            {aiMatchResult.matches.map((m, idx) => {
                                                const sourceLabels = {
                                                    room_history: 'Lịch sử phòng',
                                                    chatbot_inquiry: 'Tin nhắn Chatbot',
                                                    contact_message: 'Hộp thư Liên hệ',
                                                    combined: 'Khớp đa nguồn',
                                                };
                                                const badgeCls =
                                                    m.match_level === 'high'
                                                        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                                        : m.match_level === 'medium'
                                                            ? 'bg-amber-100 text-amber-800 border-amber-200'
                                                            : 'bg-slate-100 text-slate-700 border-slate-200';
                                                return (
                                                    <div
                                                        key={`${m.guest_name}-${idx}`}
                                                        className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs"
                                                    >
                                                        <div className="flex items-start justify-between gap-2 flex-wrap">
                                                            <div className="min-w-0">
                                                                <div className="flex items-center gap-2 flex-wrap">
                                                                    <span className="font-bold text-sm text-slate-900">
                                                                        {m.guest_name}
                                                                    </span>
                                                                    <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-extrabold border ${badgeCls}`}>
                                                                        Khớp {m.confidence}%
                                                                    </span>
                                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                                                        {sourceLabels[m.source] || 'Lịch sử phòng'}
                                                                    </span>
                                                                </div>
                                                                <div className="flex items-center gap-3 flex-wrap text-[11px] text-slate-500 mt-1">
                                                                    {m.room_number && (
                                                                        <span className="font-semibold text-slate-700">
                                                                            Phòng {m.room_number}
                                                                        </span>
                                                                    )}
                                                                    {m.booking_code && (
                                                                        <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                                                                            #{m.booking_code}
                                                                        </span>
                                                                    )}
                                                                    {m.guest_phone && (
                                                                        <a
                                                                            href={`tel:${m.guest_phone}`}
                                                                            className="inline-flex items-center gap-1 text-blue-600 hover:underline font-semibold"
                                                                        >
                                                                            <Phone className="w-3 h-3" />
                                                                            <span>{m.guest_phone}</span>
                                                                        </a>
                                                                    )}
                                                                    {m.guest_email && (
                                                                        <span className="inline-flex items-center gap-1 text-slate-500">
                                                                            <Mail className="w-3 h-3" />
                                                                            <span>{m.guest_email}</span>
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>

                                                        <div className="text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-xl px-3 py-2">
                                                            <strong className="text-slate-900">Cơ sở đối chiếu:</strong> {m.reason}
                                                        </div>

                                                        {m.draft_message && (
                                                            <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-3 space-y-1.5">
                                                                <div className="flex items-center justify-between gap-2">
                                                                    <span className="text-[11px] font-bold text-amber-900">
                                                                        Tin nhắn thông báo mẫu (Zalo / SMS / Email):
                                                                    </span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleCopyDraftMessage(m.draft_message, idx)}
                                                                        className="px-2 py-0.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
                                                                    >
                                                                        {copiedDraftIdx === idx ? (
                                                                            <>
                                                                                <Check className="w-3 h-3 text-emerald-600" />
                                                                                <span>Đã sao chép</span>
                                                                            </>
                                                                        ) : (
                                                                            <>
                                                                                <Copy className="w-3 h-3" />
                                                                                <span>Sao chép</span>
                                                                            </>
                                                                        )}
                                                                    </button>
                                                                </div>
                                                                <p className="text-xs text-slate-800 leading-relaxed">
                                                                    {m.draft_message}
                                                                </p>
                                                            </div>
                                                        )}

                                                        <div className="flex items-center justify-end gap-2 pt-1">
                                                            <button
                                                                type="button"
                                                                disabled={applyingMatchIdx !== null}
                                                                onClick={() => handleAssignMatchedOwner(m, idx)}
                                                                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                                            >
                                                                {applyingMatchIdx === idx ? (
                                                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                                ) : (
                                                                    <PhoneCall className="w-3.5 h-3.5" />
                                                                )}
                                                                <span>Gán chủ nhân &amp; Đánh dấu Đã liên hệ</span>
                                                            </button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <div className="p-6 text-center rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                                            Chưa tìm thấy hồ sơ lưu trú hoặc tin nhắn tìm đồ nào khớp trực tiếp. Bạn có thể bấm <strong>Đối chiếu lại</strong> sau khi có thêm thông tin.
                                        </div>
                                    )}
                                </>
                            ) : null}
                        </div>

                        {/* Footer */}
                        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
                            <button
                                type="button"
                                disabled={isMatchingOwner}
                                onClick={() => handleOpenAiMatch(aiMatchItem)}
                                className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                                <span>Đối chiếu lại</span>
                            </button>
                            <button
                                type="button"
                                disabled={isMatchingOwner || applyingMatchIdx !== null}
                                onClick={() => setAiMatchItem(null)}
                                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                            >
                                Đóng
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal Preview Image (Lightbox) */}
            {previewImage && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-fadeIn"
                    onClick={() => setPreviewImage(null)}
                >
                    <div
                        className="relative max-w-3xl max-h-[88vh] rounded-2xl overflow-hidden shadow-2xl bg-slate-950 border border-white/10 flex flex-col"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <img
                            src={typeof previewImage === 'string' ? previewImage : previewImage.url}
                            alt={typeof previewImage === 'string' ? 'Ảnh vật phẩm' : previewImage.title}
                            className="max-h-[80vh] w-auto object-contain bg-slate-950"
                        />
                        {typeof previewImage !== 'string' && previewImage.title && (
                            <div className="px-4 py-2.5 bg-slate-900/95 text-white text-xs font-semibold flex items-center justify-between border-t border-white/10">
                                <span className="truncate">{previewImage.title}</span>
                                <span className="text-[11px] text-slate-400 shrink-0 ml-3">Bấm ra ngoài để đóng</span>
                            </div>
                        )}
                        <button
                            type="button"
                            onClick={() => setPreviewImage(null)}
                            className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/50 hover:bg-black/75 text-white flex items-center justify-center transition cursor-pointer"
                            title="Đóng xem ảnh"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
