import React, { useState, useEffect, useMemo } from 'react';
import {
    Tag,
    Plus,
    Search,
    Trash2,
    RefreshCw,
    X,
    CheckCircle2,
    AlertCircle,
    Calendar,
    Percent,
    DollarSign,
    Check,
    Clock,
    Copy,
    Sparkles,
    Pencil,
    Info,
    Inbox,
    Flame,
    Timer
} from 'lucide-react';
import { promotionService } from '../../../services/promotionService';
import { useHasPermission } from '../../../utils/permission';
import Pagination from '../../../components/common/Pagination';
import { AdminRefreshButton, AdminPrimaryButton } from '../../../components/admin/AdminActionButtons';

export default function PromotionManagement() {
    // 0. PHÂN QUYỀN
    const canCreatePromo = useHasPermission('marketing', 'create');
    const canUpdatePromo = useHasPermission('marketing', 'update');
    const canDeletePromo = useHasPermission('marketing', 'delete');

    // 1. STATE DỮ LIỆU
    const [promotions, setPromotions] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [filterStatus, setFilterStatus] = useState('all'); // 'all' | 'active' | 'expired'

    // Phân trang
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);

    // 2. STATE MODAL THÊM MỚI / CHỈNH SỬA
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [modalMode, setModalMode] = useState('create'); // 'create' | 'edit'
    const [editingItem, setEditingItem] = useState(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [copiedCode, setCopiedCode] = useState(null);

    // Form data state
    const [formData, setFormData] = useState({
        code: '',
        name: '',
        discount_type: 'percentage', // 'percentage' | 'fixed'
        discount_value: '',
        valid_from: '',
        valid_to: '',
        usage_limit: 100,
        min_order_value: 0,
        max_discount_amount: '',
        is_active: true
    });

    // 3. STATE MODAL XÁC NHẬN XÓA
    const [deleteModal, setDeleteModal] = useState({
        isOpen: false,
        item: null,
        isDeleting: false
    });

    // 4. STATE TOAST THÔNG BÁO
    const [toast, setToast] = useState(null);

    const showToast = (type, message) => {
        setToast({ type, message });
        setTimeout(() => setToast(null), 3500);
    };

    // 5. GỌI API LẤY DANH SÁCH KHUYẾN MÃI (GET)
    const fetchPromotions = async (silent = false) => {
        if (!silent) setIsLoading(true);
        try {
            const res = await promotionService.getPromotions();
            if (res.success) {
                setPromotions(res.data || []);
            } else {
                showToast('error', res.message);
            }
        } catch (error) {
            console.error('Lỗi khi tải danh sách khuyến mãi:', error);
            showToast('error', 'Lỗi kết nối máy chủ khi lấy danh sách khuyến mãi.');
        } finally {
            if (!silent) setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchPromotions();
    }, []);

    // 6. KIỂM TRA TRẠNG THÁI (ĐANG DIỄN RA / HẾT HẠN)
    const getPromoStatus = (promo) => {
        const now = new Date();
        const validTo = promo.valid_to ? new Date(promo.valid_to) : null;
        const validFrom = promo.valid_from ? new Date(promo.valid_from) : null;

        if (!promo.is_active) {
            return {
                type: 'inactive',
                label: 'Đã tạm dừng',
                color: 'bg-slate-100 text-slate-700 border-slate-200'
            };
        }

        if (validTo && validTo < now) {
            return {
                type: 'expired',
                label: 'Hết hạn',
                color: 'bg-rose-50 text-rose-700 border-rose-200'
            };
        }

        if (validFrom && validFrom > now) {
            return {
                type: 'upcoming',
                label: 'Sắp diễn ra',
                color: 'bg-amber-50 text-amber-700 border-amber-200'
            };
        }

        if (promo.used_count >= promo.usage_limit) {
            return {
                type: 'depleted',
                label: 'Hết lượt dùng',
                color: 'bg-rose-50 text-rose-700 border-rose-200'
            };
        }

        return {
            type: 'active',
            label: 'Đang diễn ra',
            color: 'bg-emerald-50 text-emerald-700 border-emerald-200'
        };
    };

    // 6.1. TÍNH TOÁN THỐNG KÊ (KPI STATS)
    const stats = useMemo(() => {
        const total = promotions.length;
        let active = 0;
        let upcoming = 0;
        let expiredOrInactive = 0;

        promotions.forEach((p) => {
            const st = getPromoStatus(p);
            if (st.type === 'active') active++;
            else if (st.type === 'upcoming') upcoming++;
            else expiredOrInactive++;
        });

        return { total, active, upcoming, expiredOrInactive };
    }, [promotions]);

    // 7. LỌC VÀ TÌM KIẾM DỮ LIỆU
    const filteredPromotions = useMemo(() => {
        return promotions.filter((item) => {
            const query = searchTerm.toLowerCase().trim();
            const matchesSearch =
                !query ||
                (item.code && item.code.toLowerCase().includes(query)) ||
                (item.name && item.name.toLowerCase().includes(query)) ||
                (item.id && String(item.id).includes(query));

            if (!matchesSearch) return false;

            const status = getPromoStatus(item);
            if (filterStatus === 'active') return status.type === 'active';
            if (filterStatus === 'expired') return status.type === 'expired' || status.type === 'depleted';
            return true;
        });
    }, [promotions, searchTerm, filterStatus]);

    // Reset về trang 1 khi thay đổi bộ lọc hoặc từ khóa tìm kiếm
    useEffect(() => {
        setCurrentPage(1);
    }, [searchTerm, filterStatus]);

    const totalPages = Math.ceil(filteredPromotions.length / pageSize) || 1;
    const safePage = Math.min(Math.max(currentPage, 1), totalPages);

    const paginatedPromotions = useMemo(() => {
        const start = (safePage - 1) * pageSize;
        return filteredPromotions.slice(start, start + pageSize);
    }, [filteredPromotions, safePage, pageSize]);

    // Format ngày giờ hiển thị DD/MM/YYYY
    const formatDate = (dateStr) => {
        if (!dateStr) return '—';
        try {
            const d = new Date(dateStr);
            if (isNaN(d.getTime())) return dateStr;
            return d.toLocaleDateString('vi-VN', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric'
            });
        } catch {
            return dateStr;
        }
    };

    // Helper format datetime cho input datetime-local: YYYY-MM-DDTHH:mm
    const toInputDatetime = (dateStr) => {
        if (!dateStr) return '';
        try {
            const d = new Date(dateStr);
            if (isNaN(d.getTime())) return '';
            const pad = (n) => String(n).padStart(2, '0');
            return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
        } catch {
            return '';
        }
    };

    // Copy mã voucher
    const handleCopyCode = (code) => {
        navigator.clipboard.writeText(code);
        setCopiedCode(code);
        setTimeout(() => setCopiedCode(null), 2000);
    };

    // 8. MỞ MODAL THÊM MỚI
    const handleOpenCreateModal = () => {
        setModalMode('create');
        setEditingItem(null);

        // Mặc định: Bắt đầu từ hôm nay, kết thúc sau 30 ngày
        const now = new Date();
        const nextMonth = new Date();
        nextMonth.setDate(nextMonth.getDate() + 30);

        setFormData({
            code: '',
            name: '',
            discount_type: 'percentage',
            discount_value: '',
            valid_from: toInputDatetime(now.toISOString()),
            valid_to: toInputDatetime(nextMonth.toISOString()),
            usage_limit: 100,
            min_order_value: 0,
            max_discount_amount: '',
            is_active: true
        });
        setIsModalOpen(true);
    };

    // 9. MỞ MODAL CẬP NHẬT
    const handleOpenEditModal = (item) => {
        setModalMode('edit');
        setEditingItem(item);
        setFormData({
            code: item.code || '',
            name: item.name || '',
            discount_type: item.discount_type || 'percentage',
            discount_value: item.discount_value !== undefined ? String(item.discount_value) : '',
            valid_from: toInputDatetime(item.valid_from),
            valid_to: toInputDatetime(item.valid_to),
            usage_limit: item.usage_limit || 100,
            min_order_value: item.min_order_value || 0,
            max_discount_amount: item.max_discount_amount ? String(item.max_discount_amount) : '',
            is_active: item.is_active !== undefined ? item.is_active : true
        });
        setIsModalOpen(true);
    };

    const handleCloseModal = () => {
        if (isSubmitting) return;
        setIsModalOpen(false);
        setEditingItem(null);
    };

    // 10. SUBMIT FORM (POST THÊM MỚI HOẶC PUT CẬP NHẬT)
    const handleSubmitForm = async (e) => {
        e.preventDefault();
        const codeTrimmed = formData.code.trim().toUpperCase();
        if (!codeTrimmed) {
            showToast('error', 'Vui lòng nhập mã Voucher khuyến mãi.');
            return;
        }

        if (!formData.discount_value || Number(formData.discount_value) <= 0) {
            showToast('error', 'Vui lòng nhập mức giảm hợp lệ lớn hơn 0.');
            return;
        }

        if (formData.discount_type === 'percentage' && Number(formData.discount_value) > 100) {
            showToast('error', 'Mức giảm phần trăm không được vượt quá 100%.');
            return;
        }

        if (formData.valid_from && formData.valid_to && new Date(formData.valid_to) <= new Date(formData.valid_from)) {
            showToast('error', 'Ngày hết hạn phải sau ngày bắt đầu áp dụng.');
            return;
        }

        setIsSubmitting(true);
        try {
            const payload = {
                code: codeTrimmed,
                name: formData.name.trim() || `Khuyến mãi ${codeTrimmed}`,
                discount_type: formData.discount_type,
                discount_value: Number(formData.discount_value),
                valid_from: formData.valid_from ? new Date(formData.valid_from).toISOString() : new Date().toISOString(),
                valid_to: formData.valid_to
                    ? new Date(formData.valid_to).toISOString()
                    : new Date(Date.now() + 30 * 86400000).toISOString(),
                usage_limit: Math.max(1, Number(formData.usage_limit) || 100),
                min_order_value: Math.max(0, Number(formData.min_order_value) || 0),
                max_discount_amount:
                    formData.discount_type === 'percentage' && formData.max_discount_amount
                        ? Number(formData.max_discount_amount)
                        : null,
                is_active: Boolean(formData.is_active)
            };

            if (modalMode === 'create') {
                const res = await promotionService.createPromotion(payload);
                if (res.success) {
                    showToast('success', res.message || 'Tạo voucher khuyến mãi thành công!');
                    setIsModalOpen(false);
                    if (res.data) setPromotions((prev) => [res.data, ...prev]);
                    fetchPromotions(true);
                } else {
                    showToast('error', res.message);
                }
            } else if (modalMode === 'edit' && editingItem) {
                const res = await promotionService.updatePromotion(editingItem.id, payload);
                if (res.success) {
                    showToast('success', res.message || 'Cập nhật voucher khuyến mãi thành công!');
                    setIsModalOpen(false);
                    if (res.data) {
                        setPromotions((prev) => prev.map((p) => (p.id === editingItem.id ? res.data : p)));
                    }
                    fetchPromotions(true);
                } else {
                    showToast('error', res.message);
                }
            }
        } catch (error) {
            console.error('Lỗi khi lưu voucher:', error);
            showToast('error', 'Đã xảy ra lỗi khi lưu voucher khuyến mãi.');
        } finally {
            setIsSubmitting(false);
        }
    };

    // 11. XÓA VOUCHER (DELETE)
    const handleOpenDeleteModal = (item) => {
        setDeleteModal({
            isOpen: true,
            item,
            isDeleting: false
        });
    };

    const handleConfirmDelete = async () => {
        if (!deleteModal.item) return;
        setDeleteModal((prev) => ({ ...prev, isDeleting: true }));
        try {
            const res = await promotionService.deletePromotion(deleteModal.item.id);
            setDeleteModal({ isOpen: false, item: null, isDeleting: false });
            if (res.success) {
                showToast('success', `Đã xóa voucher "${deleteModal.item.code}" thành công!`);
                const deletedId = deleteModal.item.id;
                setPromotions((prev) => prev.filter((p) => p.id !== deletedId));
                fetchPromotions(true);
            } else {
                showToast('error', res.message);
            }
        } catch (error) {
            console.error('Lỗi khi xóa voucher:', error);
            setDeleteModal({ isOpen: false, item: null, isDeleting: false });
            showToast('error', 'Lỗi kết nối khi xóa voucher khuyến mãi.');
        }
    };

    return (
        <div className="space-y-4 animate-fadeIn pb-8">
            {/* TOAST THÔNG BÁO NỔI */}
            {toast && (
                <div
                    className={`fixed top-5 right-5 z-[99999] max-w-md flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-2xl border backdrop-blur-md transition-all duration-300 animate-slideInRight ${toast.type === 'success'
                        ? 'bg-emerald-500/95 text-white border-emerald-400 shadow-emerald-500/20'
                        : 'bg-rose-500/95 text-white border-rose-400 shadow-rose-500/20'
                        }`}
                >
                    {toast.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                        <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span className="text-xs font-medium">{toast.message}</span>
                    <button
                        type="button"
                        onClick={() => setToast(null)}
                        className="ml-2 hover:opacity-75 transition cursor-pointer text-white/80 p-0.5"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            {/* HEADER COMPACT */}
            <div className="bg-white rounded-2xl border border-slate-200/80 px-4 py-3.5 sm:px-5 sm:py-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                        <h1 className="text-lg sm:text-xl font-sans font-bold text-slate-900 tracking-tight">
                            Quản Lý Khuyến Mãi
                        </h1>
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-600 border border-blue-100 tabular-nums">
                            {promotions.length} mã ưu đãi
                        </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Quản lý các chương trình ưu đãi, mã giảm giá đặt phòng và sự kiện
                    </p>
                </div>

                <div className="flex items-center gap-2 self-start md:self-auto">
                    <AdminRefreshButton
                        onClick={fetchPromotions}
                        isLoading={isLoading}
                        title="Làm mới danh sách mã giảm giá"
                    />

                    {canCreatePromo ? (
                        <AdminPrimaryButton onClick={handleOpenCreateModal}>
                            Thêm Voucher
                        </AdminPrimaryButton>
                    ) : (
                        <div
                            title="Tài khoản của bạn chỉ có quyền xem"
                            className="h-9 px-3.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-400 font-semibold text-xs inline-flex items-center gap-1.5 cursor-not-allowed select-none whitespace-nowrap shrink-0"
                        >
                            <Plus className="w-3.5 h-3.5 text-slate-300" />
                            <span>Chỉ xem</span>
                        </div>
                    )}
                </div>
            </div>

            {/* 4 THẺ KPI COMPACT */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white rounded-xl p-3.5 border border-slate-200/80 shadow-xs flex items-center justify-between">
                    <div>
                        <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider block">Tổng voucher</span>
                        <div className="text-xl font-black text-slate-900 tabular-nums mt-0.5">{stats.total}</div>
                        <span className="text-[11px] text-slate-400">Chương trình ưu đãi</span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                        <Tag className="w-4 h-4" />
                    </div>
                </div>

                <div className="bg-white rounded-xl p-3.5 border border-slate-200/80 shadow-xs flex items-center justify-between">
                    <div>
                        <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider block">Đang diễn ra</span>
                        <div className="text-xl font-black text-emerald-600 tabular-nums mt-0.5">{stats.active}</div>
                        <span className="text-[11px] text-emerald-700/80">Đang áp dụng</span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                        <Flame className="w-4 h-4" />
                    </div>
                </div>

                <div className="bg-white rounded-xl p-3.5 border border-slate-200/80 shadow-xs flex items-center justify-between">
                    <div>
                        <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider block">Sắp diễn ra</span>
                        <div className="text-xl font-black text-amber-600 tabular-nums mt-0.5">{stats.upcoming}</div>
                        <span className="text-[11px] text-amber-700/80">Đã lên lịch</span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                        <Clock className="w-4 h-4" />
                    </div>
                </div>

                <div className="bg-white rounded-xl p-3.5 border border-slate-200/80 shadow-xs flex items-center justify-between">
                    <div>
                        <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider block">Hết hạn / Dừng</span>
                        <div className="text-xl font-black text-rose-600 tabular-nums mt-0.5">{stats.expiredOrInactive}</div>
                        <span className="text-[11px] text-rose-700/80">Hết lượt / quá hạn</span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                        <Timer className="w-4 h-4" />
                    </div>
                </div>
            </div>

            {!canCreatePromo && (
                <div className="bg-amber-50 border border-amber-200 text-amber-900 px-4 py-2.5 rounded-xl text-xs flex items-center gap-2.5 shadow-2xs">
                    <Info className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                        <strong className="font-bold">Chế độ Chỉ Xem:</strong> Bạn có thể tra cứu mã khuyến mãi để áp dụng cho khách hàng (chỉ Quản lý/Admin mới được tạo/sửa/xóa).
                    </span>
                </div>
            )}

            {/* THANH TÌM KIẾM & BỘ LỌC */}
            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1 max-w-sm">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Tìm mã ưu đãi, tên chương trình..."
                        className="w-full h-9 pl-8 pr-8 rounded-lg border border-slate-200 text-xs text-slate-900 placeholder-slate-400 bg-slate-50/70 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                    />
                    {searchTerm && (
                        <button
                            type="button"
                            onClick={() => setSearchTerm('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                            title="Xóa từ khóa tìm kiếm"
                        >
                            <X className="w-3.5 h-3.5" />
                        </button>
                    )}
                </div>

                <div className="h-9 bg-slate-100 p-0.5 rounded-lg border border-slate-200/80 flex items-center text-xs font-semibold text-slate-600">
                    <button
                        type="button"
                        onClick={() => setFilterStatus('all')}
                        className={`h-full px-2.5 rounded-md transition cursor-pointer whitespace-nowrap ${filterStatus === 'all' ? 'bg-white text-blue-600 font-bold shadow-xs' : 'hover:text-slate-900'}`}
                    >
                        Tất cả ({stats.total})
                    </button>
                    <button
                        type="button"
                        onClick={() => setFilterStatus('active')}
                        className={`h-full px-2.5 rounded-md transition cursor-pointer whitespace-nowrap ${filterStatus === 'active' ? 'bg-white text-emerald-600 font-bold shadow-xs' : 'hover:text-slate-900'}`}
                    >
                        Đang diễn ra ({stats.active})
                    </button>
                    <button
                        type="button"
                        onClick={() => setFilterStatus('expired')}
                        className={`h-full px-2.5 rounded-md transition cursor-pointer whitespace-nowrap ${filterStatus === 'expired' ? 'bg-white text-rose-600 font-bold shadow-xs' : 'hover:text-slate-900'}`}
                    >
                        Hết hạn ({stats.expiredOrInactive})
                    </button>
                </div>
            </div>

            {/* BẢNG DỮ LIỆU COMPACT 6 CỘT (KHÔNG TRÀN NGANG) */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                <th className="py-2.5 px-3 whitespace-nowrap">Mã ưu đãi</th>
                                <th className="py-2.5 px-3">Chương trình & Lượt dùng</th>
                                <th className="py-2.5 px-3 whitespace-nowrap">Mức giảm</th>
                                <th className="py-2.5 px-3 whitespace-nowrap">Thời gian áp dụng</th>
                                <th className="py-2.5 px-3 text-center whitespace-nowrap">Trạng thái</th>
                                <th className="py-2.5 px-3 text-right whitespace-nowrap">Thao tác</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-[13px]">
                            {isLoading ? (
                                <tr>
                                    <td colSpan={6} className="py-12 text-center text-slate-400">
                                        <RefreshCw className="w-7 h-7 animate-spin text-blue-600 mx-auto mb-2" />
                                        <p className="font-semibold text-slate-600 text-xs">Đang tải danh sách khuyến mãi...</p>
                                    </td>
                                </tr>
                            ) : filteredPromotions.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="py-12 text-center text-slate-400">
                                        <div className="w-11 h-11 bg-slate-50 border border-slate-200/80 rounded-xl flex items-center justify-center mx-auto mb-2 text-slate-400">
                                            <Inbox className="w-5 h-5" />
                                        </div>
                                        <p className="font-semibold text-slate-700 text-xs">Không tìm thấy mã khuyến mãi nào</p>
                                        <p className="text-[11px] text-slate-400 mt-0.5">
                                            {searchTerm
                                                ? 'Thử tìm kiếm với từ khóa khác'
                                                : 'Chưa có voucher nào được tạo. Bấm "+ Thêm Voucher" để bắt đầu!'}
                                        </p>
                                    </td>
                                </tr>
                            ) : (
                                paginatedPromotions.map((item) => {
                                    const status = getPromoStatus(item);
                                    const isPercentage = item.discount_type === 'percentage';

                                    return (
                                        <tr key={item.id} className="hover:bg-slate-50/60 transition group">
                                            {/* 1. MÃ ƯU ĐÃI */}
                                            <td className="py-3 px-3 whitespace-nowrap">
                                                <div className="flex items-center gap-1.5">
                                                    <span className="font-mono font-bold text-xs text-blue-700 bg-blue-50 border border-blue-200/80 px-2.5 py-0.5 rounded-md tracking-wider">
                                                        {item.code}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleCopyCode(item.code)}
                                                        className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer shrink-0"
                                                        title={copiedCode === item.code ? 'Đã sao chép mã' : 'Sao chép mã ưu đãi'}
                                                    >
                                                        {copiedCode === item.code ? (
                                                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                                                        ) : (
                                                            <Copy className="w-3.5 h-3.5" />
                                                        )}
                                                    </button>
                                                </div>
                                            </td>

                                            {/* 2. TÊN CHƯƠNG TRÌNH */}
                                            <td className="py-3 px-3 max-w-[280px]">
                                                <strong className="text-slate-900 font-bold block text-[13px] truncate group-hover:text-blue-600 transition-colors" title={item.name || item.code}>
                                                    {item.name || `Khuyến mãi ${item.code}`}
                                                </strong>
                                                <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 tabular-nums">
                                                    <span>Dùng: <strong className="text-slate-600">{item.used_count || 0}</strong>/{item.usage_limit || 100}</span>
                                                    {item.min_order_value > 0 && (
                                                        <span>• Tối thiểu: <strong className="text-slate-600">{Number(item.min_order_value).toLocaleString('vi-VN')} đ</strong></span>
                                                    )}
                                                </div>
                                            </td>

                                            {/* 3. MỨC GIẢM */}
                                            <td className="py-3 px-3 whitespace-nowrap tabular-nums">
                                                <div className="flex items-baseline gap-1.5">
                                                    <span className="text-sm font-black text-rose-600">
                                                        {isPercentage
                                                            ? `-${Number(item.discount_value)}%`
                                                            : `-${Number(item.discount_value).toLocaleString('vi-VN')} đ`}
                                                    </span>
                                                    {!isPercentage && (
                                                        <span className="text-[10.5px] text-slate-400 font-normal">
                                                            (Cố định)
                                                        </span>
                                                    )}
                                                </div>
                                                {isPercentage && item.max_discount_amount && (
                                                    <div className="text-[10.5px] text-slate-400 mt-0.5">
                                                        Tối đa: {Number(item.max_discount_amount).toLocaleString('vi-VN')} đ
                                                    </div>
                                                )}
                                            </td>

                                            {/* 4. THỜI GIAN ÁP DỤNG (2 DÒNG GỌN) */}
                                            <td className="py-3 px-3 whitespace-nowrap tabular-nums">
                                                <div className="text-[11.5px] font-medium text-slate-700">{formatDate(item.valid_from)}</div>
                                                <div className="text-[11px] text-slate-400">→ {formatDate(item.valid_to)}</div>
                                            </td>

                                            {/* 5. TRẠNG THÁI */}
                                            <td className="py-3 px-3 text-center whitespace-nowrap">
                                                <span
                                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${status.color}`}
                                                >
                                                    <span
                                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${status.type === 'active'
                                                            ? 'bg-emerald-500 animate-pulse'
                                                            : status.type === 'upcoming'
                                                                ? 'bg-amber-500'
                                                                : 'bg-rose-500'
                                                            }`}
                                                    />
                                                    <span>{status.label}</span>
                                                </span>
                                            </td>

                                            {/* 6. THAO TÁC */}
                                            <td className="py-3 px-3 text-right whitespace-nowrap">
                                                {canUpdatePromo || canDeletePromo ? (
                                                    <div className="flex items-center justify-end gap-1.5">
                                                        {canUpdatePromo && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleOpenEditModal(item)}
                                                                className="w-8 h-8 rounded-lg bg-white text-slate-400 border border-slate-200 hover:text-blue-600 hover:bg-blue-50 hover:border-blue-200 transition cursor-pointer inline-flex items-center justify-center"
                                                                title="Chỉnh sửa"
                                                                aria-label="Chỉnh sửa mã ưu đãi"
                                                            >
                                                                <Pencil className="w-3.5 h-3.5" />
                                                            </button>
                                                        )}

                                                        {canDeletePromo && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleOpenDeleteModal(item)}
                                                                className="w-8 h-8 rounded-lg bg-white text-slate-400 border border-slate-200 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition cursor-pointer inline-flex items-center justify-center"
                                                                title="Xóa"
                                                                aria-label="Xóa mã ưu đãi"
                                                            >
                                                                <Trash2 className="w-3.5 h-3.5" />
                                                            </button>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <span className="text-[11px] text-slate-400 italic">Chỉ xem</span>
                                                )}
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
                        <div className="p-12 text-center text-slate-400">
                            <RefreshCw className="w-7 h-7 animate-spin text-blue-600 mx-auto mb-2" />
                            <p className="font-semibold text-slate-600 text-xs">Đang tải danh sách khuyến mãi...</p>
                        </div>
                    ) : filteredPromotions.length === 0 ? (
                        <div className="p-12 text-center text-slate-400">
                            <div className="w-10 h-10 bg-slate-50 border border-slate-200/80 rounded-2xl flex items-center justify-center mx-auto mb-2 text-slate-400">
                                <Inbox className="w-5 h-5" />
                            </div>
                            <p className="font-semibold text-slate-700 text-xs">Không tìm thấy mã khuyến mãi nào</p>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                                {searchTerm ? 'Thử tìm kiếm với từ khóa khác' : 'Chưa có voucher nào được tạo.'}
                            </p>
                        </div>
                    ) : (
                        paginatedPromotions.map((item) => {
                            const status = getPromoStatus(item);
                            const isPercentage = item.discount_type === 'percentage';

                            return (
                                <div key={item.id} className="p-4 space-y-2.5 hover:bg-slate-50/50 transition">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-center gap-1.5">
                                            <span className="font-mono font-bold text-xs text-blue-700 bg-blue-50 border border-blue-200/80 px-2.5 py-1 rounded-lg tracking-wider">
                                                {item.code}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => handleCopyCode(item.code)}
                                                className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                                                title={copiedCode === item.code ? 'Đã sao chép mã' : 'Sao chép mã ưu đãi'}
                                            >
                                                {copiedCode === item.code ? (
                                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                                ) : (
                                                    <Copy className="w-3.5 h-3.5" />
                                                )}
                                            </button>
                                        </div>

                                        <span
                                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${status.color}`}
                                        >
                                            <span
                                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${status.type === 'active'
                                                    ? 'bg-emerald-500 animate-pulse'
                                                    : status.type === 'upcoming'
                                                        ? 'bg-amber-500'
                                                        : 'bg-rose-500'
                                                    }`}
                                            />
                                            <span>{status.label}</span>
                                        </span>
                                    </div>

                                    <div>
                                        <strong className="text-slate-900 font-bold block text-xs">
                                            {item.name || `Khuyến mãi ${item.code}`}
                                        </strong>
                                        <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                            <span>Đã dùng: <strong>{item.used_count || 0}</strong>/{item.usage_limit || 100}</span>
                                            {item.min_order_value > 0 && (
                                                <span>• Tối thiểu: <strong>{Number(item.min_order_value).toLocaleString('vi-VN')} đ</strong></span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-100 flex items-center justify-between text-xs">
                                        <div>
                                            <span className="text-[10px] text-slate-400 block uppercase font-bold">Mức giảm</span>
                                            <span className="text-xs font-bold text-rose-600 font-mono tabular-nums">
                                                {isPercentage
                                                    ? `-${Number(item.discount_value)}%`
                                                    : `-${Number(item.discount_value).toLocaleString('vi-VN')} đ`}
                                            </span>
                                            {isPercentage && item.max_discount_amount && (
                                                <span className="text-[10px] text-slate-400 block">
                                                    Tối đa: {Number(item.max_discount_amount).toLocaleString('vi-VN')} đ
                                                </span>
                                            )}
                                        </div>

                                        <div className="text-right">
                                            <span className="text-[10px] text-slate-400 block uppercase font-bold">Hiệu lực</span>
                                            <span className="text-[11px] text-slate-600 font-medium">
                                                {formatDate(item.valid_from)} → {formatDate(item.valid_to)}
                                            </span>
                                        </div>
                                    </div>

                                    {(canUpdatePromo || canDeletePromo) && (
                                        <div className="flex items-center justify-end gap-1.5 pt-1">
                                            {canUpdatePromo && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenEditModal(item)}
                                                    className="px-3 py-1.5 rounded-lg bg-white text-slate-600 border border-slate-200 hover:text-blue-600 hover:bg-blue-50 hover:border-blue-200 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer"
                                                    title="Chỉnh sửa"
                                                >
                                                    <Pencil className="w-3.5 h-3.5" />
                                                    <span>Sửa</span>
                                                </button>
                                            )}
                                            {canDeletePromo && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenDeleteModal(item)}
                                                    className="px-2.5 py-1.5 rounded-lg bg-white text-slate-500 border border-slate-200 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer"
                                                    title="Xóa"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                    <span>Xóa</span>
                                                </button>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })
                    )}
                </div>

                {/* Phân trang (Table Footer) */}
                <Pagination
                    currentPage={safePage}
                    totalPages={totalPages}
                    totalCount={filteredPromotions.length}
                    pageSize={pageSize}
                    onPageChange={(page) => setCurrentPage(page)}
                    onPageSizeChange={(newSize) => {
                        setPageSize(newSize);
                        setCurrentPage(1);
                    }}
                />
            </div>

            {/* MODAL FORM: THÊM MỚI HOẶC CẬP NHẬT VOUCHER KHUYẾN MÃI */}
            {isModalOpen && (
                <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn">
                    <div className="fixed inset-0" onClick={handleCloseModal} aria-hidden="true" />

                    <div
                        className="relative bg-white rounded-2xl shadow-2xl border border-slate-100 max-w-lg w-full overflow-hidden z-10 animate-scaleUp max-h-[88vh] flex flex-col"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Header Modal */}
                        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center font-bold text-lg border border-rose-100 shadow-xs shrink-0">
                                    <Tag className="w-4.5 h-4.5" />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold text-slate-900">
                                        {modalMode === 'create' ? 'Thêm Voucher Khuyến Mãi Mới' : 'Cập Nhật Voucher Khuyến Mãi'}
                                    </h3>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        {modalMode === 'create'
                                            ? 'Tạo mã voucher giảm giá phòng nghỉ và dịch vụ'
                                            : `Chỉnh sửa voucher #${editingItem?.id} (${editingItem?.code})`}
                                    </p>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={handleCloseModal}
                                disabled={isSubmitting}
                                className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition flex items-center justify-center cursor-pointer shrink-0"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Form Body (Scrollable) */}
                        <form onSubmit={handleSubmitForm} className="flex flex-col flex-1 min-h-0">
                            <div className="overflow-y-auto flex-1 p-5 space-y-3.5">
                            {/* 1. MÃ CODE & LOẠI GIẢM */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                        Mã Code Voucher <span className="text-rose-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        value={formData.code}
                                        onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                                        placeholder="Ví dụ: SUMMER2026"
                                        className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-mono font-bold tracking-wider text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition uppercase"
                                    />
                                    <p className="text-[10px] text-slate-400 mt-1">Viết hoa, không dấu, liền nhau</p>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                        Loại Mức Giảm <span className="text-rose-500">*</span>
                                    </label>
                                    <select
                                        value={formData.discount_type}
                                        onChange={(e) => setFormData({ ...formData, discount_type: e.target.value })}
                                        className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition bg-white"
                                    >
                                        <option value="percentage">Giảm theo % (Phần trăm)</option>
                                        <option value="fixed">Giảm số tiền cố định (VNĐ)</option>
                                    </select>
                                </div>
                            </div>

                            {/* 2. TÊN CHƯƠNG TRÌNH */}
                            <div>
                                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                    Tên Chương Trình Khuyến Mãi <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={formData.name}
                                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                    placeholder="Ví dụ: Khuyến Mãi Chào Hè Rực Rỡ 2026"
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                                />
                            </div>

                            {/* 3. MỨC GIẢM & GIỚI HẠN TỐI ĐA */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                        Mức Giảm {formData.discount_type === 'percentage' ? '(%)' : '(VNĐ)'} <span className="text-rose-500">*</span>
                                    </label>
                                    <div className="relative">
                                        <input
                                            type="number"
                                            required
                                            min="1"
                                            max={formData.discount_type === 'percentage' ? '100' : undefined}
                                            value={formData.discount_value}
                                            onChange={(e) => setFormData({ ...formData, discount_value: e.target.value })}
                                            placeholder={formData.discount_type === 'percentage' ? 'Ví dụ: 15' : 'Ví dụ: 200000'}
                                            className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition pr-12"
                                        />
                                        <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                                            {formData.discount_type === 'percentage' ? '%' : 'VNĐ'}
                                        </span>
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                        {formData.discount_type === 'percentage' ? 'Mức Giảm Tối Đa (VNĐ)' : 'Số Lượt Sử Dụng Tối Đa'}
                                    </label>
                                    {formData.discount_type === 'percentage' ? (
                                        <input
                                            type="number"
                                            min="0"
                                            value={formData.max_discount_amount}
                                            onChange={(e) => setFormData({ ...formData, max_discount_amount: e.target.value })}
                                            placeholder="Bỏ trống nếu không giới hạn"
                                            className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                                        />
                                    ) : (
                                        <input
                                            type="number"
                                            required
                                            min="1"
                                            value={formData.usage_limit}
                                            onChange={(e) => setFormData({ ...formData, usage_limit: e.target.value })}
                                            placeholder="Ví dụ: 100"
                                            className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                                        />
                                    )}
                                </div>
                            </div>

                            {/* 4. THỜI GIAN ÁP DỤNG */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                        Ngày Bắt Đầu
                                    </label>
                                    <input
                                        type="datetime-local"
                                        value={formData.valid_from}
                                        onChange={(e) => setFormData({ ...formData, valid_from: e.target.value })}
                                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                        Ngày Hết Hạn
                                    </label>
                                    <input
                                        type="datetime-local"
                                        value={formData.valid_to}
                                        onChange={(e) => setFormData({ ...formData, valid_to: e.target.value })}
                                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                                    />
                                </div>
                            </div>

                            {/* 5. ĐIỀU KIỆN ĐƠN TỐI THIỂU & SỐ LƯỢT SỬ DỤNG (CHO MÃ %) */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                        Đơn Tối Thiểu (VNĐ)
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={formData.min_order_value}
                                        onChange={(e) => setFormData({ ...formData, min_order_value: e.target.value })}
                                        placeholder="0 (Không yêu cầu)"
                                        className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                                    />
                                </div>

                                {formData.discount_type === 'percentage' ? (
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                            Số Lượt Sử Dụng Tối Đa
                                        </label>
                                        <input
                                            type="number"
                                            required
                                            min="1"
                                            value={formData.usage_limit}
                                            onChange={(e) => setFormData({ ...formData, usage_limit: e.target.value })}
                                            placeholder="Ví dụ: 100"
                                            className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                                        />
                                    </div>
                                ) : (
                                    <div className="pt-5">
                                        <label className="flex items-center gap-3 cursor-pointer select-none">
                                            <input
                                                type="checkbox"
                                                checked={formData.is_active}
                                                onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                                                className="w-5 h-5 rounded-md text-blue-600 focus:ring-blue-500 border-slate-300"
                                            />
                                            <span className="text-xs font-bold text-slate-700">
                                                Kích hoạt voucher ngay lập tức
                                            </span>
                                        </label>
                                    </div>
                                )}
                            </div>

                            {formData.discount_type === 'percentage' && (
                                <div className="pt-1">
                                    <label className="flex items-center gap-3 cursor-pointer select-none p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                                        <input
                                            type="checkbox"
                                            checked={formData.is_active}
                                            onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                                            className="w-5 h-5 rounded-md text-blue-600 focus:ring-blue-500 border-slate-300"
                                        />
                                        <span className="text-xs font-bold text-slate-700">
                                            Kích hoạt voucher ngay lập tức
                                        </span>
                                    </label>
                                </div>
                            )}
                            </div>

                            {/* FOOTER NÚT LƯU */}
                            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2.5 shrink-0">
                                <button
                                    type="button"
                                    onClick={handleCloseModal}
                                    disabled={isSubmitting}
                                    className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 font-semibold text-xs transition cursor-pointer"
                                >
                                    Hủy bỏ
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSubmitting}
                                    className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-bold text-xs shadow-md shadow-blue-600/30 transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                                >
                                    {isSubmitting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                                    <span>{modalMode === 'create' ? 'Tạo Voucher' : 'Lưu Thay Đổi'}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL XÁC NHẬN XÓA */}
            {deleteModal.isOpen && (
                <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
                    <div
                        className="fixed inset-0"
                        onClick={() => !deleteModal.isDeleting && setDeleteModal({ isOpen: false, item: null, isDeleting: false })}
                    />
                    <div
                        className="relative bg-white rounded-2xl shadow-2xl border border-slate-100 max-w-md w-full p-6 text-center z-10 animate-scaleUp"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 border border-rose-100 flex items-center justify-center text-2xl mx-auto mb-4">
                            <Trash2 className="w-7 h-7" />
                        </div>
                        <h3 className="text-lg font-bold text-slate-900 mb-2">
                            Xác nhận xóa Voucher?
                        </h3>
                        <p className="text-xs text-slate-500 mb-6 leading-relaxed">
                            Bạn có chắc chắn muốn xóa voucher{' '}
                            <strong className="text-slate-900 font-mono font-bold">
                                "{deleteModal.item?.code}"
                            </strong>{' '}
                            - {deleteModal.item?.name}? Thao tác này không thể hoàn tác.
                        </p>
                        <div className="flex items-center justify-center gap-3">
                            <button
                                type="button"
                                disabled={deleteModal.isDeleting}
                                onClick={() => setDeleteModal({ isOpen: false, item: null, isDeleting: false })}
                                className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-semibold text-xs transition cursor-pointer"
                            >
                                Hủy bỏ
                            </button>
                            <button
                                type="button"
                                disabled={deleteModal.isDeleting}
                                onClick={handleConfirmDelete}
                                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md shadow-rose-600/30 transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                            >
                                {deleteModal.isDeleting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                                <span>Xác nhận Xóa</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
