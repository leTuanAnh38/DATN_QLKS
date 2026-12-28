import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AdminRefreshButton, AdminPrimaryButton } from '../../../components/admin/AdminActionButtons';
import {
    ConciergeBell,
    RotateCw,
    ExternalLink,
    FolderPlus,
    Plus,
    UtensilsCrossed,
    CheckCircle2,
    PauseCircle,
    Layers,
    Search,
    X,
    LayoutGrid,
    List,
    Edit2,
    Trash2,
    AlertTriangle,
    Loader2,
    Camera,
    Link2,
    UploadCloud,
    Sparkles,
    Tag,
    Car,
    Utensils,
    Coffee,
    Shirt
} from 'lucide-react';
import hotelService from '../../../services/hotelService';
import { useAuth } from '../../../store/authStore';
import { useHasPermission } from '../../../utils/permission';
import { useScrollAfterPageChange } from '../../../utils/scrollUtils';

const renderServiceCategoryIcon = (name = '', icon = '', className = 'w-3 h-3 shrink-0') => {
    const txt = `${name || ''} ${icon || ''}`.toLowerCase();
    if (['xe', 'sân bay', 'đưa đón', 'vận chuyển', 'car', 'transport'].some((k) => txt.includes(k))) {
        return <Car className={className} />;
    }
    if (['ẩm thực', 'món', 'ăn', 'dining', 'food', 'buffet'].some((k) => txt.includes(k))) {
        return <Utensils className={className} />;
    }
    if (['đồ uống', 'trà', 'bar', 'drink', 'coffee', 'rượu'].some((k) => txt.includes(k))) {
        return <Coffee className={className} />;
    }
    if (['spa', 'thư giãn', 'massage', 'trị liệu', 'wellness'].some((k) => txt.includes(k))) {
        return <Sparkles className={className} />;
    }
    if (['giặt', 'ủi', 'tiện ích', 'laundry', 'shirt'].some((k) => txt.includes(k))) {
        return <Shirt className={className} />;
    }
    return <Tag className={className} />;
};

export default function ServiceManagement() {
    const { user } = useAuth();
    const canCreateService = useHasPermission('services', 'create');
    const canUpdateService = useHasPermission('services', 'update');
    const canDeleteService = useHasPermission('services', 'delete');
    const isManagerOrAdmin = canUpdateService;

    const [services, setServices] = useState([]);
    const [categories, setCategories] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCategory, setSelectedCategory] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all'); // 'all', 'active', 'inactive'
    const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'table'

    // Phân trang danh sách dịch vụ
    const [currentPage, setCurrentPage] = useState(1);

    // State cho Modal Thêm / Sửa
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isEditMode, setIsEditMode] = useState(false);
    const [editingServiceId, setEditingServiceId] = useState(null);
    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState('');

    // Form data
    const [formData, setFormData] = useState({
        name: '',
        category: '',
        price: '',
        description: '',
        ingredients: '',
        duration: '',
        is_active: true,
        image_url: '',
    });

    // Image upload handling
    const [imageType, setImageType] = useState('url'); // 'file' | 'url'
    const [selectedFile, setSelectedFile] = useState(null);
    const [filePreview, setFilePreview] = useState('');
    const fileInputRef = useRef(null);

    // State cho Modal Quản Lý Nhóm Danh Mục (Thêm / Sửa / Xóa an toàn)
    const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
    const [newCatData, setNewCatData] = useState({ name: '', icon: '', description: '' });
    const [editingCategoryId, setEditingCategoryId] = useState(null);
    const [submittingCat, setSubmittingCat] = useState(false);
    const [deletingCategory, setDeletingCategory] = useState(null);
    const [reassignTargetId, setReassignTargetId] = useState('');
    const [deletingCatSubmitting, setDeletingCatSubmitting] = useState(false);

    // State cho Modal Xóa
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [serviceToDelete, setServiceToDelete] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const [togglingId, setTogglingId] = useState(null);

    // Toast alert state
    const [toast, setToast] = useState(null);
    const showToast = (type, message) => {
        setToast({ type, message });
        setTimeout(() => setToast(null), 3500);
    };

    // Tải dữ liệu toàn bộ Dịch vụ và Nhóm danh mục
    const loadAllData = async (showLoading = true) => {
        if (showLoading) setIsLoading(true);
        try {
            const [catRes, itemsRes] = await Promise.all([
                hotelService.getServiceCategories(),
                hotelService.getAllServiceItems({ status: 'all' })
            ]);

            if (catRes.success) setCategories(catRes.categories || []);
            if (itemsRes.success) setServices(itemsRes.items || []);
        } catch (error) {
            console.error('Lỗi khi tải dữ liệu dịch vụ:', error);
            showToast('error', 'Không thể kết nối máy chủ để tải danh sách dịch vụ.');
        } finally {
            if (showLoading) setIsLoading(false);
        }
    };

    useEffect(() => {
        loadAllData(true);

        // Lắng nghe sự kiện thay đổi danh mục từ tab khác
        const handleCatalogChanged = () => loadAllData(false);
        const handleStorage = (e) => {
            if (e.key === 'pms_service_catalog_changed') loadAllData(false);
        };

        window.addEventListener('pms_service_catalog_changed', handleCatalogChanged);
        window.addEventListener('storage', handleStorage);

        return () => {
            window.removeEventListener('pms_service_catalog_changed', handleCatalogChanged);
            window.removeEventListener('storage', handleStorage);
        };
    }, []);

    // Thống kê nhanh
    const stats = useMemo(() => {
        const total = services.length;
        const active = services.filter((s) => s.is_active).length;
        const inactive = total - active;
        const catCount = categories.length;
        return { total, active, inactive, catCount };
    }, [services, categories]);

    // Lọc danh sách dịch vụ
    const filteredServices = useMemo(() => {
        return services.filter((s) => {
            const matchCategory =
                selectedCategory === 'all' || String(s.category_id) === String(selectedCategory);
            const matchStatus =
                statusFilter === 'all' ||
                (statusFilter === 'active' && s.is_active) ||
                (statusFilter === 'inactive' && !s.is_active);
            const matchSearch =
                !searchQuery.trim() ||
                s.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                s.description?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                s.ingredients?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                s.category_name?.toLowerCase().includes(searchQuery.toLowerCase());
            return matchCategory && matchStatus && matchSearch;
        });
    }, [services, selectedCategory, statusFilter, searchQuery]);

    // Phân trang: Grid 8 thẻ/trang, Table 10 dòng/trang
    const itemsPerPage = viewMode === 'grid' ? 8 : 10;
    const totalPages = Math.max(1, Math.ceil(filteredServices.length / itemsPerPage));
    const safePage = Math.min(currentPage, totalPages);
    const pageStartIndex = (safePage - 1) * itemsPerPage;
    const paginatedServices = useMemo(
        () => filteredServices.slice(pageStartIndex, pageStartIndex + itemsPerPage),
        [filteredServices, pageStartIndex, itemsPerPage]
    );

    // Về trang 1 khi đổi bộ lọc, từ khóa hoặc chế độ xem
    useEffect(() => {
        setCurrentPage(1);
    }, [selectedCategory, statusFilter, searchQuery, viewMode]);

    const requestPageScroll = useScrollAfterPageChange(safePage, 'admin-services-list', {
        offset: 80,
        fallbackTop: 0,
    });

    const handlePageChange = (page) => {
        if (page < 1 || page > totalPages || page === safePage) return;
        requestPageScroll();
        setCurrentPage(page);
    };

    // Số trang hiển thị (có dấu … khi quá nhiều trang)
    const pageNumbers = useMemo(() => {
        if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
        const pages = [1];
        const start = Math.max(2, safePage - 1);
        const end = Math.min(totalPages - 1, safePage + 1);
        if (start > 2) pages.push('ellipsis-left');
        for (let p = start; p <= end; p++) pages.push(p);
        if (end < totalPages - 1) pages.push('ellipsis-right');
        pages.push(totalPages);
        return pages;
    }, [totalPages, safePage]);

    // Xử lý mở Modal Thêm mới
    const handleOpenCreateModal = () => {
        setIsEditMode(false);
        setEditingServiceId(null);
        setFormData({
            name: '',
            category: categories[0]?.id || '',
            price: '',
            description: '',
            ingredients: '',
            duration: '',
            is_active: true,
            image_url: '',
        });
        setImageType('url');
        setSelectedFile(null);
        setFilePreview('');
        setFormError('');
        setIsModalOpen(true);
    };

    // Xử lý mở Modal Chỉnh sửa
    const handleOpenEditModal = (service) => {
        setIsEditMode(true);
        setEditingServiceId(service.id);
        setFormData({
            name: service.name || '',
            category: service.category_id || service.category || categories[0]?.id || '',
            price: String(Math.round(service.price || 0)),
            description: service.description || '',
            ingredients: service.ingredients || '',
            duration: service.duration || '',
            is_active: service.is_active ?? true,
            image_url: service.image_url || '',
        });
        setSelectedFile(null);
        setFilePreview(service.display_image || service.image || service.image_url || '');
        setImageType(service.image && !service.image_url ? 'file' : 'url');
        setFormError('');
        setIsModalOpen(true);
    };

    // Xử lý chọn file ảnh từ máy
    const handleFileChange = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        // Kiểm tra dung lượng (< 5MB)
        if (file.size > 5 * 1024 * 1024) {
            setFormError('File ảnh vượt quá 5MB. Vui lòng chọn ảnh nhỏ hơn.');
            return;
        }

        setSelectedFile(file);
        setFilePreview(URL.createObjectURL(file));
        setFormError('');
    };

    // Xử lý Submit Form Thêm / Sửa
    const handleSubmitService = async (e) => {
        e.preventDefault();
        setFormError('');

        if (!formData.name.trim()) {
            setFormError('Vui lòng nhập tên dịch vụ / món ăn.');
            return;
        }
        if (!formData.category) {
            setFormError('Vui lòng chọn nhóm danh mục cho dịch vụ.');
            return;
        }
        const priceNum = Number(formData.price);
        if (isNaN(priceNum) || priceNum < 0) {
            setFormError('Đơn giá không hợp lệ. Vui lòng nhập số tiền hợp lệ (>= 0).');
            return;
        }

        setSubmitting(true);
        try {
            let res;
            if (imageType === 'file' && selectedFile) {
                // Sử dụng FormData nếu có file tải lên
                const data = new FormData();
                data.append('name', formData.name.trim());
                data.append('category', formData.category);
                data.append('category_id', formData.category);
                data.append('price', Math.round(priceNum));
                data.append('description', formData.description.trim());
                data.append('ingredients', formData.ingredients.trim());
                data.append('duration', formData.duration.trim());
                data.append('is_active', formData.is_active ? 'true' : 'false');
                data.append('image', selectedFile);
                if (formData.image_url.trim()) {
                    data.append('image_url', formData.image_url.trim());
                }

                if (isEditMode) {
                    res = await hotelService.updateServiceItem(editingServiceId, data);
                } else {
                    res = await hotelService.createServiceItem(data);
                }
            } else {
                // Gửi payload JSON
                const payload = {
                    name: formData.name.trim(),
                    category: Number(formData.category),
                    category_id: Number(formData.category),
                    price: Math.round(priceNum),
                    description: formData.description.trim(),
                    ingredients: formData.ingredients.trim(),
                    duration: formData.duration.trim(),
                    is_active: Boolean(formData.is_active),
                    image_url: formData.image_url.trim(),
                };

                if (isEditMode) {
                    res = await hotelService.updateServiceItem(editingServiceId, payload);
                } else {
                    res = await hotelService.createServiceItem(payload);
                }
            }

            if (res.success) {
                showToast('success', res.message || (isEditMode ? 'Cập nhật thành công!' : 'Thêm dịch vụ mới thành công!'));
                setIsModalOpen(false);
                loadAllData(false);
            } else {
                setFormError(res.message || 'Không thể lưu dịch vụ. Vui lòng kiểm tra lại dữ liệu.');
            }
        } catch (error) {
            console.error('Lỗi khi lưu dịch vụ:', error);
            setFormError('Có lỗi xảy ra khi lưu thông tin. Vui lòng thử lại.');
        } finally {
            setSubmitting(false);
        }
    };

    // Xử lý bật/tắt nhanh trạng thái phục vụ
    const handleToggleActive = async (service) => {
        if (!canUpdateService || togglingId === service.id) return;
        setTogglingId(service.id);
        try {
            const res = await hotelService.toggleServiceItemStatus(service.id);
            if (res.success) {
                showToast('success', res.message || `Đã ${res.is_active ? 'mở phục vụ' : 'tạm ngưng'} "${service.name}".`);
                setServices((prev) =>
                    prev.map((item) =>
                        item.id === service.id ? { ...item, is_active: res.is_active } : item
                    )
                );
            } else {
                showToast('error', res.message || 'Không thể thay đổi trạng thái dịch vụ.');
            }
        } catch (error) {
            console.error('Lỗi khi đổi trạng thái:', error);
            showToast('error', 'Không thể thay đổi trạng thái dịch vụ.');
        } finally {
            setTogglingId(null);
        }
    };

    // Xử lý mở Modal xác nhận xóa
    const handleOpenDeleteModal = (service) => {
        setServiceToDelete(service);
        setIsDeleteModalOpen(true);
    };

    // Thực hiện xóa dịch vụ
    const handleConfirmDelete = async () => {
        if (!serviceToDelete) return;
        setDeleting(true);
        try {
            const res = await hotelService.deleteServiceItem(serviceToDelete.id);
            setIsDeleteModalOpen(false);
            setServiceToDelete(null);
            if (res.success) {
                showToast('success', res.message);
                setServices((prev) => prev.filter((item) => item.id !== serviceToDelete.id));
            } else {
                showToast('error', res.message);
            }
        } catch (error) {
            console.error('Lỗi khi xóa dịch vụ:', error);
            setIsDeleteModalOpen(false);
            setServiceToDelete(null);
            showToast('error', 'Có lỗi xảy ra khi xóa dịch vụ.');
        } finally {
            setDeleting(false);
        }
    };

    // Mở Modal Quản Lý Nhóm Danh Mục
    const handleOpenCategoryManager = () => {
        setEditingCategoryId(null);
        setNewCatData({ name: '', icon: '', description: '' });
        setDeletingCategory(null);
        setReassignTargetId('');
        setIsCategoryModalOpen(true);
    };

    const handleStartEditCategory = (cat) => {
        setDeletingCategory(null);
        setEditingCategoryId(cat.id);
        setNewCatData({
            name: cat.name || '',
            icon: cat.icon || '',
            description: cat.description || '',
        });
    };

    const handleCancelEditCategory = () => {
        setEditingCategoryId(null);
        setNewCatData({ name: '', icon: '', description: '' });
    };

    // Thêm mới hoặc cập nhật nhóm danh mục
    const handleSaveCategory = async (e) => {
        e.preventDefault();
        if (!newCatData.name.trim()) return;

        setSubmittingCat(true);
        try {
            const payload = {
                name: newCatData.name.trim(),
                icon: newCatData.icon.trim(),
                description: newCatData.description.trim(),
            };
            const res = editingCategoryId
                ? await hotelService.updateServiceCategory(editingCategoryId, payload)
                : await hotelService.createServiceCategory(payload);

            if (res.success) {
                showToast('success', res.message);
                setEditingCategoryId(null);
                setNewCatData({ name: '', icon: '', description: '' });
                loadAllData(false);
            } else {
                showToast('error', res.message);
            }
        } catch (error) {
            console.error('Lỗi khi lưu nhóm dịch vụ:', error);
            showToast('error', 'Không thể lưu nhóm dịch vụ.');
        } finally {
            setSubmittingCat(false);
        }
    };

    // Bắt đầu xác nhận xóa nhóm (tự động chọn sẵn nhóm đích nếu nhóm đang có dịch vụ)
    const handleStartDeleteCategory = (cat) => {
        setEditingCategoryId(null);
        setNewCatData({ name: '', icon: '', description: '' });
        setDeletingCategory(cat);
        const firstOther = categories.find((c) => c.id !== cat.id);
        setReassignTargetId(firstOther ? String(firstOther.id) : '');
    };

    // Thực hiện xóa nhóm dịch vụ an toàn
    const handleConfirmDeleteCategory = async () => {
        if (!deletingCategory) return;
        const totalInCat =
            deletingCategory.total_services_count ??
            services.filter((s) => String(s.category_id) === String(deletingCategory.id)).length;

        if (totalInCat > 0 && !reassignTargetId) {
            showToast('error', 'Vui lòng chọn nhóm đích để chuyển các dịch vụ hiện có trước khi xóa.');
            return;
        }

        setDeletingCatSubmitting(true);
        try {
            const deletedId = deletingCategory.id;
            const res = await hotelService.deleteServiceCategory(
                deletedId,
                totalInCat > 0 ? reassignTargetId : null
            );

            if (res.success) {
                showToast('success', res.message);
                if (String(selectedCategory) === String(deletedId)) {
                    setSelectedCategory('all');
                }
                setDeletingCategory(null);
                setReassignTargetId('');
                loadAllData(false);
            } else {
                showToast('error', res.message);
            }
        } catch (error) {
            console.error('Lỗi khi xóa nhóm dịch vụ:', error);
            showToast('error', 'Có lỗi xảy ra khi xóa nhóm dịch vụ.');
        } finally {
            setDeletingCatSubmitting(false);
        }
    };

    return (
        <div className="space-y-4">
            {/* TOAST THÔNG BÁO NỔI - Luôn hiển thị trên cùng (z-[99999]) */}
            {toast && (
                <div className="fixed top-6 right-6 z-[99999] max-w-md animate-fade-in">
                    <div
                        className={`flex items-center gap-2.5 px-5 py-3 rounded-2xl shadow-2xl text-white text-xs font-bold border ${
                            toast.type === 'success'
                                ? 'bg-emerald-600 border-emerald-400'
                                : toast.type === 'error'
                                ? 'bg-rose-600 border-rose-400'
                                : 'bg-blue-600 border-blue-400'
                        }`}
                    >
                        {toast.type === 'success' ? (
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                        ) : (
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                        )}
                        <span>{toast.message}</span>
                    </div>
                </div>
            )}

            {/* BANNER HEADER & QUICK ACTIONS */}
            <div className="bg-white rounded-2xl border border-slate-200/80 px-4 py-3.5 sm:px-5 sm:py-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="min-w-0">
                    <h1 className="text-lg sm:text-xl font-sans font-bold text-slate-900 tracking-tight">
                        Quản Lý Danh Mục Dịch Vụ
                    </h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Quản lý bảng giá, hình ảnh và trạng thái phục vụ các món ăn, tiện ích hiển thị cho khách lưu trú.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <AdminRefreshButton
                        onClick={loadAllData}
                        isLoading={isLoading}
                        title="Làm mới danh sách dịch vụ"
                    />

                    <a
                        href="/services"
                        target="_blank"
                        rel="noreferrer"
                        className="h-9 px-3.5 bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 text-slate-700 font-bold text-xs rounded-xl transition inline-flex items-center justify-center gap-1.5 shadow-2xs whitespace-nowrap shrink-0"
                    >
                        <span>Xem Menu Khách</span>
                        <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </a>

                    {(canCreateService || canUpdateService || canDeleteService) && (
                        <button
                            type="button"
                            onClick={handleOpenCategoryManager}
                            className="h-9 px-3.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 hover:border-slate-300 font-bold text-xs rounded-xl transition inline-flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
                            title="Thêm, chỉnh sửa hoặc xóa nhóm danh mục dịch vụ"
                        >
                            <FolderPlus className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <span>Quản Lý Nhóm</span>
                        </button>
                    )}

                    {canCreateService && (
                        <AdminPrimaryButton onClick={handleOpenCreateModal}>
                            Thêm Dịch Vụ Mới
                        </AdminPrimaryButton>
                    )}
                </div>
            </div>

            {/* 4 STATS CARDS */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex items-center justify-between hover:border-slate-300 transition">
                    <div>
                        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                            TỔNG DỊCH VỤ
                        </span>
                        <span className="text-2xl font-black text-slate-900 mt-0.5 block">
                            {stats.total}
                        </span>
                        <span className="text-[11px] text-slate-500">Món & Tiện ích trong menu</span>
                    </div>
                    <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100 shadow-2xs">
                        <UtensilsCrossed className="w-5 h-5" />
                    </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex items-center justify-between hover:border-slate-300 transition">
                    <div>
                        <span className="text-[11px] font-bold text-emerald-600 uppercase tracking-wider block">
                            ĐANG PHỤC VỤ
                        </span>
                        <span className="text-2xl font-black text-emerald-700 mt-0.5 block">
                            {stats.active}
                        </span>
                        <span className="text-[11px] text-emerald-600/80 font-medium">Hiển thị cho khách gọi</span>
                    </div>
                    <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100 shadow-2xs">
                        <CheckCircle2 className="w-5 h-5" />
                    </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex items-center justify-between hover:border-slate-300 transition">
                    <div>
                        <span className="text-[11px] font-bold text-amber-600 uppercase tracking-wider block">
                            TẠM NGƯNG
                        </span>
                        <span className="text-2xl font-black text-amber-600 mt-0.5 block">
                            {stats.inactive}
                        </span>
                        <span className="text-[11px] text-amber-600/80 font-medium">Ẩn khỏi thực đơn khách</span>
                    </div>
                    <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-100 shadow-2xs">
                        <PauseCircle className="w-5 h-5" />
                    </div>
                </div>

                <button
                    type="button"
                    onClick={() => (canCreateService || canUpdateService || canDeleteService) && handleOpenCategoryManager()}
                    className={`bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex items-center justify-between text-left transition ${
                        (canCreateService || canUpdateService || canDeleteService)
                            ? 'hover:border-purple-300 hover:shadow-xs cursor-pointer'
                            : 'cursor-default'
                    }`}
                    title="Bấm để quản lý (thêm / sửa / xóa) nhóm dịch vụ"
                >
                    <div>
                        <span className="text-[11px] font-bold text-purple-600 uppercase tracking-wider block">
                            NHÓM DANH MỤC
                        </span>
                        <span className="text-2xl font-black text-purple-700 mt-0.5 block">
                            {stats.catCount}
                        </span>
                        <span className="text-[11px] text-purple-600/80 font-medium">
                            {(canCreateService || canUpdateService || canDeleteService)
                                ? 'Bấm để thêm / sửa / xóa'
                                : 'Ẩm thực, Spa, Bar, Giặt ủi...'}
                        </span>
                    </div>
                    <div className="w-11 h-11 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center border border-purple-100 shadow-2xs shrink-0">
                        <Layers className="w-5 h-5" />
                    </div>
                </button>
            </div>

            {/* BỘ LỌC, TÌM KIẾM & CHẾ ĐỘ XEM */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
                {/* Search */}
                <div className="relative flex-1 min-w-[240px]">
                    <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Search className="w-4 h-4" />
                    </span>
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Tìm theo tên dịch vụ, món ăn, mô tả..."
                        className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition"
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 transition cursor-pointer"
                        >
                            <X className="w-3.5 h-3.5" />
                        </button>
                    )}
                </div>

                {/* Categories dropdown */}
                <div className="flex items-center gap-2 overflow-x-auto">
                    <select
                        value={selectedCategory}
                        onChange={(e) => setSelectedCategory(e.target.value)}
                        className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500 cursor-pointer"
                    >
                        <option value="all">Tất cả nhóm ({categories.length})</option>
                        {categories.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                                {cat.name} ({cat.services_count || 0})
                            </option>
                        ))}
                    </select>

                    {/* Status filter */}
                    <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500 cursor-pointer"
                    >
                        <option value="all">Tất cả trạng thái</option>
                        <option value="active">Đang phục vụ</option>
                        <option value="inactive">Tạm ngưng</option>
                    </select>

                    {/* View mode toggle */}
                    <div className="bg-slate-100 p-1 rounded-xl flex items-center text-xs font-semibold text-slate-600">
                        <button
                            type="button"
                            onClick={() => setViewMode('grid')}
                            className={`px-2.5 py-1 rounded-lg transition flex items-center gap-1.5 cursor-pointer ${
                                viewMode === 'grid'
                                    ? 'bg-white text-blue-600 shadow-xs font-bold'
                                    : 'text-slate-500 hover:text-slate-800'
                            }`}
                            title="Hiển thị dạng thẻ ảnh"
                        >
                            <LayoutGrid className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Lưới</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode('table')}
                            className={`px-2.5 py-1 rounded-lg transition flex items-center gap-1.5 cursor-pointer ${
                                viewMode === 'table'
                                    ? 'bg-white text-blue-600 shadow-xs font-bold'
                                    : 'text-slate-500 hover:text-slate-800'
                            }`}
                            title="Hiển thị dạng bảng chi tiết"
                        >
                            <List className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Bảng</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* DANH SÁCH DỊCH VỤ */}
            {isLoading ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center shadow-xs">
                    <Loader2 className="w-10 h-10 text-blue-600 animate-spin mx-auto mb-3" />
                    <p className="text-slate-700 font-bold text-sm">Đang tải danh mục dịch vụ PMS...</p>
                    <p className="text-xs text-slate-400 mt-1">Vui lòng chờ trong giây lát.</p>
                </div>
            ) : filteredServices.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center shadow-xs">
                    <div className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center text-slate-400 mx-auto mb-3">
                        <Search className="w-7 h-7" />
                    </div>
                    <h3 className="text-base font-bold text-slate-800">Không tìm thấy dịch vụ nào</h3>
                    <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                        Không có dịch vụ nào khớp với từ khóa tìm kiếm hoặc bộ lọc nhóm của bạn.
                    </p>
                    {canCreateService && (
                        <button
                            type="button"
                            onClick={handleOpenCreateModal}
                            className="mt-5 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-md shadow-blue-500/20 transition inline-flex items-center gap-2 cursor-pointer"
                        >
                            <Plus className="w-4 h-4" />
                            <span>Thêm dịch vụ mới ngay</span>
                        </button>
                    )}
                </div>
            ) : viewMode === 'grid' ? (
                /* CHẾ ĐỘ XEM GRID CARDS — 4 CỘT CÂN ĐỐI, THẲNG HÀNG TỪ TRÊN XUỐNG DƯỚI */
                <div id="admin-services-list" className="scroll-mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {paginatedServices.map((service) => {
                        const isTogglingThis = togglingId === service.id;
                        return (
                            <div
                                key={service.id}
                                className={`group h-full bg-white rounded-2xl border transition duration-200 flex flex-col overflow-hidden ${
                                    service.is_active
                                        ? 'border-slate-200 hover:border-blue-300 hover:shadow-md'
                                        : 'border-slate-200 bg-slate-50/70 opacity-85 hover:opacity-100'
                                }`}
                            >
                                {/* Card Image */}
                                <div className="relative h-44 w-full bg-slate-100 overflow-hidden shrink-0">
                                    {service.display_image || service.image || service.image_url ? (
                                        <img
                                            src={service.display_image || service.image || service.image_url}
                                            alt={service.name}
                                            className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                                            onError={(e) => {
                                                e.target.src =
                                                    'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=600&auto=format&fit=crop&q=80';
                                            }}
                                        />
                                    ) : (
                                        <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 bg-slate-100">
                                            <UtensilsCrossed className="w-8 h-8 text-slate-300 mb-1" />
                                            <span className="text-[11px]">Chưa có ảnh</span>
                                        </div>
                                    )}

                                    {/* Category Badge */}
                                    <div className="absolute top-2.5 left-2.5 max-w-[54%]">
                                        <span className="px-2.5 py-1 rounded-full bg-slate-900/80 backdrop-blur-md text-white text-[10px] font-bold shadow-sm inline-flex items-center gap-1 max-w-full">
                                            {renderServiceCategoryIcon(service.category_name, service.category_icon, 'w-3 h-3 text-amber-400 shrink-0')}
                                            <span className="truncate">{service.category_name}</span>
                                        </span>
                                    </div>

                                    {/* Status Quick Toggle Badge */}
                                    <div className="absolute top-2.5 right-2.5">
                                        {canUpdateService ? (
                                            <button
                                                type="button"
                                                disabled={isTogglingThis}
                                                onClick={() => handleToggleActive(service)}
                                                className={`px-2.5 py-1 rounded-full text-[10px] font-bold shadow-sm border backdrop-blur-md transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-70 whitespace-nowrap ${
                                                    service.is_active
                                                        ? 'bg-emerald-600/90 hover:bg-emerald-700 text-white border-emerald-400/80'
                                                        : 'bg-amber-600/90 hover:bg-amber-700 text-white border-amber-400/80'
                                                }`}
                                                title={service.is_active ? 'Bấm để tạm ngưng phục vụ' : 'Bấm để mở phục vụ lại'}
                                            >
                                                {isTogglingThis ? (
                                                    <Loader2 className="w-2.5 h-2.5 animate-spin shrink-0" />
                                                ) : (
                                                    <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0"></span>
                                                )}
                                                <span>{service.is_active ? 'Đang phục vụ' : 'Tạm ngưng'}</span>
                                            </button>
                                        ) : (
                                            <span
                                                className={`px-2.5 py-1 rounded-full text-[10px] font-bold shadow-sm border backdrop-blur-md inline-flex items-center gap-1.5 whitespace-nowrap ${
                                                    service.is_active
                                                        ? 'bg-emerald-600/90 text-white border-emerald-400/80'
                                                        : 'bg-amber-600/90 text-white border-amber-400/80'
                                                }`}
                                            >
                                                <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0"></span>
                                                <span>{service.is_active ? 'Đang phục vụ' : 'Tạm ngưng'}</span>
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Card Body: cố định chiều cao tên (2 dòng) + mô tả (2 dòng), neo giá & nút sát đáy */}
                                <div className="p-4 flex-1 flex flex-col">
                                    <div>
                                        <h3
                                            className="font-bold text-slate-900 text-sm leading-snug line-clamp-2 min-h-[2.75rem] group-hover:text-blue-600 transition"
                                            title={service.name}
                                        >
                                            {service.name}
                                        </h3>
                                        <p
                                            className="text-xs text-slate-500 leading-relaxed line-clamp-2 min-h-[2.5rem] mt-1 mb-3"
                                            title={service.description || undefined}
                                        >
                                            {service.description || 'Chưa có mô tả chi tiết cho dịch vụ này.'}
                                        </p>
                                    </div>

                                    <div className="mt-auto pt-3 border-t border-slate-100 space-y-3">
                                        <div className="flex items-baseline justify-between gap-2">
                                            <span className="text-[10.5px] font-semibold text-slate-400 uppercase tracking-wide">
                                                ĐƠN GIÁ
                                            </span>
                                            <span className="text-base font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                                {Number(service.price || 0).toLocaleString('vi-VN')} đ
                                            </span>
                                        </div>

                                        {/* Action Buttons: Chỉnh sửa chiếm phần lớn, Xóa thu gọn thành icon vuông nhỏ */}
                                        {(canUpdateService || canDeleteService) && (
                                            <div className="flex items-center gap-2">
                                                {canUpdateService && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleOpenEditModal(service)}
                                                        className="h-9 flex-1 px-3 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/70 font-semibold text-xs rounded-xl transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                                    >
                                                        <Edit2 className="w-3.5 h-3.5 shrink-0" />
                                                        <span>Chỉnh sửa</span>
                                                    </button>
                                                )}
                                                {canDeleteService && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleOpenDeleteModal(service)}
                                                        className="w-9 h-9 shrink-0 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 transition inline-flex items-center justify-center cursor-pointer"
                                                        title="Xóa dịch vụ"
                                                        aria-label="Xóa dịch vụ"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            ) : (
                /* CHẾ ĐỘ XEM TABLE VIEW COMPACT */
                <div id="admin-services-list" className="scroll-mt-4 bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-[13px] border-collapse">
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[10.5px] tracking-wider">
                                    <th className="py-2.5 px-3">Dịch vụ / Món ăn</th>
                                    <th className="py-2.5 px-3 whitespace-nowrap">Nhóm danh mục</th>
                                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Đơn giá</th>
                                    <th className="py-2.5 px-3">Mô tả tóm tắt</th>
                                    <th className="py-2.5 px-3 text-center whitespace-nowrap">Trạng thái</th>
                                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Thao tác</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {paginatedServices.map((service) => {
                                    const isTogglingThis = togglingId === service.id;
                                    return (
                                        <tr key={service.id} className="hover:bg-slate-50/70 transition">
                                            <td className="py-2 px-3">
                                                <div className="flex items-center gap-2.5">
                                                    <img
                                                        src={
                                                            service.display_image ||
                                                            service.image ||
                                                            service.image_url ||
                                                            'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=200&auto=format&fit=crop&q=80'
                                                        }
                                                        alt={service.name}
                                                        className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                                                    />
                                                    <div className="min-w-0">
                                                        <strong className="text-slate-900 font-bold block text-[13px] truncate max-w-[200px]" title={service.name}>
                                                            {service.name}
                                                        </strong>
                                                        <span className="text-[10.5px] text-slate-400 font-mono">#{service.id}</span>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="py-2 px-3 whitespace-nowrap">
                                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[11px]">
                                                    {renderServiceCategoryIcon(service.category_name, service.category_icon, 'w-3 h-3 text-slate-500 shrink-0')}
                                                    <span>{service.category_name}</span>
                                                </span>
                                            </td>
                                            <td className="py-2 px-3 text-right whitespace-nowrap tabular-nums">
                                                <span className="font-bold text-slate-900 text-[13px] tabular-nums">
                                                    {Number(service.price || 0).toLocaleString('vi-VN')} đ
                                                </span>
                                            </td>
                                            <td className="py-2 px-3 max-w-[260px] text-slate-500 text-xs truncate" title={service.description}>
                                                {service.description || 'Chưa có mô tả'}
                                            </td>
                                            <td className="py-2 px-3 text-center whitespace-nowrap">
                                                <button
                                                    type="button"
                                                    disabled={!canUpdateService || isTogglingThis}
                                                    onClick={() => canUpdateService && handleToggleActive(service)}
                                                    title={
                                                        canUpdateService
                                                            ? service.is_active
                                                                ? 'Bấm để tạm ngưng phục vụ'
                                                                : 'Bấm để mở phục vụ lại'
                                                            : undefined
                                                    }
                                                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition ${
                                                        !canUpdateService ? 'cursor-default opacity-85' : 'cursor-pointer'
                                                    } ${
                                                        service.is_active
                                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                                            : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                                                    }`}
                                                >
                                                    {isTogglingThis ? (
                                                        <Loader2 className="w-3 h-3 animate-spin" />
                                                    ) : (
                                                        <span className={`w-1.5 h-1.5 rounded-full ${service.is_active ? 'bg-emerald-500' : 'bg-amber-500'}`}></span>
                                                    )}
                                                    <span>{service.is_active ? 'Đang phục vụ' : 'Tạm ngưng'}</span>
                                                </button>
                                            </td>
                                            <td className="py-2 px-3 text-right whitespace-nowrap">
                                                {(canUpdateService || canDeleteService) ? (
                                                    <div className="flex items-center justify-end gap-1.5">
                                                        {canUpdateService && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleOpenEditModal(service)}
                                                                className="w-7 h-7 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200/70 inline-flex items-center justify-center transition cursor-pointer"
                                                                title="Chỉnh sửa dịch vụ"
                                                            >
                                                                <Edit2 className="w-3.5 h-3.5" />
                                                            </button>
                                                        )}
                                                        {canDeleteService && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleOpenDeleteModal(service)}
                                                                className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 inline-flex items-center justify-center transition cursor-pointer"
                                                                title="Xóa dịch vụ"
                                                                aria-label="Xóa dịch vụ"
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
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* PHÂN TRANG */}
            {!isLoading && filteredServices.length > itemsPerPage && (
                <nav
                    aria-label="Phân trang dịch vụ"
                    className="bg-white rounded-2xl border border-slate-200 px-4 py-3 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3"
                >
                    <p className="text-xs text-slate-500">
                        Hiển thị{' '}
                        <strong className="text-slate-800">
                            {pageStartIndex + 1}–{Math.min(pageStartIndex + itemsPerPage, filteredServices.length)}
                        </strong>{' '}
                        trong tổng số{' '}
                        <strong className="text-slate-800">{filteredServices.length}</strong> dịch vụ
                    </p>

                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => handlePageChange(safePage - 1)}
                            disabled={safePage === 1}
                            aria-label="Trang trước"
                            className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 text-sm font-bold flex items-center justify-center transition cursor-pointer hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white"
                        >
                            ‹
                        </button>

                        {pageNumbers.map((p) =>
                            typeof p === 'string' ? (
                                <span key={p} className="w-8 h-8 flex items-center justify-center text-slate-400 text-xs select-none">
                                    …
                                </span>
                            ) : (
                                <button
                                    key={p}
                                    type="button"
                                    onClick={() => handlePageChange(p)}
                                    aria-current={p === safePage ? 'page' : undefined}
                                    className={`w-8 h-8 rounded-lg text-xs font-bold transition cursor-pointer border ${
                                        p === safePage
                                            ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-600/25'
                                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                    }`}
                                >
                                    {p}
                                </button>
                            )
                        )}

                        <button
                            type="button"
                            onClick={() => handlePageChange(safePage + 1)}
                            disabled={safePage === totalPages}
                            aria-label="Trang sau"
                            className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 text-sm font-bold flex items-center justify-center transition cursor-pointer hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white"
                        >
                            ›
                        </button>
                    </div>
                </nav>
            )}

            {/* MODAL THÊM / SỬA DỊCH VỤ */}
            {isModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
                    <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl border border-slate-100 animate-scale-up">
                        {/* Modal Header cố định */}
                        <div className="bg-white px-5 py-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                                    {isEditMode ? <Edit2 className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                                </div>
                                <div>
                                    <h3 className="font-black text-slate-900 text-sm sm:text-base">
                                        {isEditMode ? 'Chỉnh Sửa Dịch Vụ' : 'Thêm Dịch Vụ Mới'}
                                    </h3>
                                    <p className="text-[11px] text-slate-400">
                                        {isEditMode
                                            ? 'Cập nhật giá, ảnh và thông tin hiển thị trên menu phòng'
                                            : 'Dịch vụ sau khi tạo sẽ lập tức hiển thị trên Menu /services'}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsModalOpen(false)}
                                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 font-bold flex items-center justify-center transition cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Modal Body */}
                        <form onSubmit={handleSubmitService} className="flex flex-col flex-1 min-h-0">
                            <div className="p-5 space-y-4 overflow-y-auto flex-1">
                            {formError && (
                                <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
                                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                                    <span>{formError}</span>
                                </div>
                            )}

                            {/* Tên dịch vụ */}
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                    Tên Dịch Vụ / Món Ăn <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    value={formData.name}
                                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                    placeholder="VD: Bò Wagyu A5 Nướng Than Hoa, Trà Chiều Hoàng Gia..."
                                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white transition"
                                    required
                                />
                            </div>

                            {/* Nhóm danh mục & Đơn giá */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">
                                        Thuộc Nhóm Danh Mục <span className="text-rose-500">*</span>
                                    </label>
                                    <select
                                        value={formData.category}
                                        onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white transition cursor-pointer"
                                        required
                                    >
                                        <option value="">-- Chọn nhóm danh mục --</option>
                                        {categories.map((cat) => (
                                            <option key={cat.id} value={cat.id}>
                                                {cat.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">
                                        Đơn Giá (VND) <span className="text-rose-500">*</span>
                                    </label>
                                    <div className="relative">
                                        <input
                                            type="number"
                                            value={formData.price}
                                            onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                                            placeholder="VD: 450000"
                                            min="0"
                                            step="1000"
                                            className="w-full pl-3.5 pr-12 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white transition font-bold"
                                            required
                                        />
                                        <span className="absolute inset-y-0 right-0 pr-3 flex items-center text-xs font-bold text-slate-400 pointer-events-none">
                                            VND
                                        </span>
                                    </div>
                                    {formData.price && !isNaN(Number(formData.price)) && (
                                        <span className="text-[10px] text-blue-600 font-semibold mt-1 block">
                                            = {Number(formData.price).toLocaleString('vi-VN')} đ
                                        </span>
                                    )}
                                </div>
                            </div>

                            {/* Trạng thái phục vụ (Toggle) */}
                            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between">
                                <div>
                                    <span className="text-xs font-bold text-slate-800 block">
                                        Trạng thái hiển thị & phục vụ
                                    </span>
                                    <span className="text-[11px] text-slate-500">
                                        {formData.is_active
                                            ? 'Dịch vụ đang hoạt động và khách có thể đặt tại phòng.'
                                            : 'Dịch vụ tạm ngưng và sẽ được ẩn khỏi Menu của khách.'}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setFormData({ ...formData, is_active: !formData.is_active })}
                                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                        formData.is_active ? 'bg-emerald-600' : 'bg-slate-300'
                                    }`}
                                >
                                    <span
                                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                                            formData.is_active ? 'translate-x-5' : 'translate-x-0'
                                        }`}
                                    />
                                </button>
                            </div>

                            {/* Mô tả chi tiết */}
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                    Mô Tả Chi Tiết
                                </label>
                                <textarea
                                    rows="3"
                                    value={formData.description}
                                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                    placeholder="Mô tả hương vị, trải nghiệm hoặc thông tin chi tiết để khách hàng lựa chọn..."
                                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white transition resize-none"
                                />
                            </div>

                            {/* Thành phần / Bao gồm & Thời lượng / Khẩu phần */}
                            <div className="grid grid-cols-1 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">
                                        Thành Phần / Hạng Mục Bao Gồm
                                    </label>
                                    <textarea
                                        rows="3"
                                        value={formData.ingredients}
                                        onChange={(e) => setFormData({ ...formData, ingredients: e.target.value })}
                                        placeholder={"Mỗi thành phần xuống 1 dòng (VD:\nThăn bò Wagyu Úc 250g\nKhoai tây nghiền nấm truffle\nSốt tiêu rừng Tây Nguyên)"}
                                        className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white transition resize-y"
                                    />
                                    <span className="text-[10px] text-slate-400 mt-1 block">
                                        Hiển thị dạng danh sách gạch đầu dòng trong Modal Chi tiết dịch vụ của khách.
                                    </span>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">
                                        Thời Lượng / Khẩu Phần
                                    </label>
                                    <input
                                        type="text"
                                        value={formData.duration}
                                        onChange={(e) => setFormData({ ...formData, duration: e.target.value })}
                                        placeholder="VD: Chế biến 20 - 30 phút • 1-2 khách, hoặc 90 phút liệu trình"
                                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white transition"
                                    />
                                </div>
                            </div>

                            {/* HÌNH ẢNH DỊCH VỤ (Upload File / URL) */}
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <label className="text-xs font-bold text-slate-700">Hình Ảnh Dịch Vụ</label>
                                    <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-[11px] font-semibold text-slate-600">
                                        <button
                                            type="button"
                                            onClick={() => setImageType('url')}
                                            className={`px-2.5 py-1 rounded-md transition flex items-center gap-1 cursor-pointer ${
                                                imageType === 'url' ? 'bg-white text-blue-600 shadow-xs' : ''
                                            }`}
                                        >
                                            <Link2 className="w-3.5 h-3.5" />
                                            <span>Link Ảnh Trực Tuyến</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setImageType('file')}
                                            className={`px-2.5 py-1 rounded-md transition flex items-center gap-1 cursor-pointer ${
                                                imageType === 'file' ? 'bg-white text-blue-600 shadow-xs' : ''
                                            }`}
                                        >
                                            <UploadCloud className="w-3.5 h-3.5" />
                                            <span>Tải Ảnh Lên Máy</span>
                                        </button>
                                    </div>
                                </div>

                                {imageType === 'url' ? (
                                    <div>
                                        <input
                                            type="url"
                                            value={formData.image_url}
                                            onChange={(e) => {
                                                setFormData({ ...formData, image_url: e.target.value });
                                                setFilePreview(e.target.value);
                                            }}
                                            placeholder="https://images.unsplash.com/photo-..."
                                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white transition"
                                        />
                                        <span className="text-[10px] text-slate-400 mt-1 block">
                                            Dán link ảnh độ phân giải cao từ Unsplash hoặc CDN.
                                        </span>
                                    </div>
                                ) : (
                                    <div>
                                        <input
                                            type="file"
                                            ref={fileInputRef}
                                            onChange={handleFileChange}
                                            accept="image/*"
                                            className="hidden"
                                        />
                                        <div
                                            onClick={() => fileInputRef.current?.click()}
                                            className="border-2 border-dashed border-slate-300 hover:border-blue-500 bg-slate-50 hover:bg-blue-50/40 rounded-2xl p-5 text-center cursor-pointer transition"
                                        >
                                            <Camera className="w-6 h-6 text-slate-400 mx-auto mb-1.5" />
                                            <span className="text-xs font-bold text-slate-700 block">
                                                Bấm để chọn ảnh từ máy tính
                                            </span>
                                            <span className="text-[10px] text-slate-400 mt-0.5 block">
                                                Hỗ trợ JPG, PNG, WEBP tối đa 5MB
                                            </span>
                                        </div>
                                    </div>
                                )}

                                {/* Image Preview */}
                                {filePreview && (
                                    <div className="relative mt-2 rounded-2xl overflow-hidden border border-slate-200 h-36 bg-slate-100 flex items-center justify-center">
                                        <img
                                            src={filePreview}
                                            alt="Preview"
                                            className="w-full h-full object-cover"
                                            onError={() => setFilePreview('')}
                                        />
                                        <div className="absolute top-2 right-2">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setFilePreview('');
                                                    setSelectedFile(null);
                                                    setFormData({ ...formData, image_url: '' });
                                                }}
                                                className="w-6 h-6 rounded-full bg-slate-900/80 text-white text-xs flex items-center justify-center hover:bg-rose-600 transition cursor-pointer"
                                                title="Gỡ ảnh"
                                            >
                                                <X className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>

                            </div>

                            {/* Modal Footer Buttons cố định đáy */}
                            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2.5 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => setIsModalOpen(false)}
                                    className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs rounded-xl transition cursor-pointer"
                                >
                                    Hủy Bỏ
                                </button>
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="px-5 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-xs rounded-xl shadow-sm transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                    {submitting && (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    )}
                                    <span>{isEditMode ? 'Lưu Thay Đổi' : 'Thêm Dịch Vụ'}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL QUẢN LÝ NHÓM DANH MỤC (THÊM / SỬA / XÓA AN TOÀN) */}
            {isCategoryModalOpen && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in"
                    onClick={() => !submittingCat && !deletingCatSubmitting && setIsCategoryModalOpen(false)}
                >
                    <div
                        className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] shadow-2xl border border-slate-100 overflow-hidden flex flex-col animate-scale-up"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Header */}
                        <div className="px-5 py-4 sm:px-6 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center border border-purple-100 shrink-0">
                                    <Layers className="w-5 h-5" />
                                </div>
                                <div>
                                    <h3 className="font-black text-slate-900 text-base">Quản Lý Nhóm Danh Mục Dịch Vụ</h3>
                                    <p className="text-[11px] text-slate-500">
                                        Thêm mới, đổi tên hoặc xóa an toàn (chuyển dịch vụ sang nhóm khác nếu nhóm đang có món)
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsCategoryModalOpen(false)}
                                disabled={submittingCat || deletingCatSubmitting}
                                className="w-9 h-9 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 flex items-center justify-center transition cursor-pointer shrink-0 disabled:opacity-50"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Body */}
                        <div className="flex-1 overflow-y-auto p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
                            {/* Cột trái: Danh sách các nhóm hiện có */}
                            <div className="lg:col-span-7 space-y-3">
                                <div className="flex items-center justify-between">
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                                        Danh sách nhóm hiện có ({categories.length})
                                    </h4>
                                </div>

                                {categories.length === 0 ? (
                                    <div className="p-6 rounded-2xl border border-dashed border-slate-200 text-center text-xs text-slate-400">
                                        Chưa có nhóm danh mục nào. Hãy tạo nhóm đầu tiên ở cột bên cạnh.
                                    </div>
                                ) : (
                                    <div className="space-y-2.5">
                                        {categories.map((cat) => {
                                            const totalInCat =
                                                cat.total_services_count ??
                                                services.filter((s) => String(s.category_id) === String(cat.id)).length;
                                            const activeInCat = cat.services_count ?? 0;
                                            const isEditingThis = editingCategoryId === cat.id;
                                            const isDeletingThis = deletingCategory?.id === cat.id;
                                            const otherCategories = categories.filter((c) => c.id !== cat.id);

                                            return (
                                                <div
                                                    key={cat.id}
                                                    className={`rounded-2xl border p-3.5 transition ${
                                                        isDeletingThis
                                                            ? 'border-rose-300 bg-rose-50/40'
                                                            : isEditingThis
                                                            ? 'border-blue-400 bg-blue-50/40'
                                                            : 'border-slate-200 bg-slate-50/50 hover:bg-white'
                                                    }`}
                                                >
                                                    <div className="flex items-start justify-between gap-2.5">
                                                        <div className="min-w-0 flex-1">
                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                <span className="font-bold text-slate-900 text-xs sm:text-sm">
                                                                    {cat.name}
                                                                </span>
                                                                <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-bold text-slate-600 tabular-nums">
                                                                    {totalInCat} dịch vụ
                                                                    {totalInCat !== activeInCat ? ` (${activeInCat} đang mở)` : ''}
                                                                </span>
                                                            </div>
                                                            {cat.description && (
                                                                <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                                                                    {cat.description}
                                                                </p>
                                                            )}
                                                            {cat.icon && (
                                                                <span className="inline-block text-[10px] font-mono text-slate-400 mt-1">
                                                                    icon: {cat.icon}
                                                                </span>
                                                            )}
                                                        </div>

                                                        <div className="flex items-center gap-1.5 shrink-0">
                                                            {canUpdateService && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleStartEditCategory(cat)}
                                                                    className="px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                                                                    title="Chỉnh sửa nhóm"
                                                                >
                                                                    <Edit2 className="w-3 h-3" />
                                                                    <span>Sửa</span>
                                                                </button>
                                                            )}
                                                            {canDeleteService && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleStartDeleteCategory(cat)}
                                                                    className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                                                                    title="Xóa nhóm"
                                                                >
                                                                    <Trash2 className="w-3 h-3" />
                                                                    <span>Xóa</span>
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {/* Khung xác nhận xóa an toàn ngay trong dòng */}
                                                    {isDeletingThis && (
                                                        <div className="mt-3 pt-3 border-t border-rose-200/80 space-y-2.5">
                                                            {totalInCat > 0 ? (
                                                                otherCategories.length > 0 ? (
                                                                    <>
                                                                        <div className="flex items-start gap-2 text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                                                                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                                                            <span>
                                                                                Nhóm này đang chứa <strong>{totalInCat} dịch vụ</strong>. Chọn nhóm đích bên dưới để chuyển toàn bộ dịch vụ trước khi xóa (giữ nguyên toàn bộ món & lịch sử doanh thu):
                                                                            </span>
                                                                        </div>
                                                                        <select
                                                                            value={reassignTargetId}
                                                                            onChange={(e) => setReassignTargetId(e.target.value)}
                                                                            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:border-blue-500 cursor-pointer"
                                                                        >
                                                                            {otherCategories.map((target) => (
                                                                                <option key={target.id} value={target.id}>
                                                                                    Chuyển sang: {target.name}
                                                                                </option>
                                                                            ))}
                                                                        </select>
                                                                    </>
                                                                ) : (
                                                                    <div className="flex items-start gap-2 text-[11px] text-rose-800 bg-rose-100/70 border border-rose-200 rounded-xl p-2.5">
                                                                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                                                        <span>
                                                                            Không thể xóa nhóm cuối cùng khi vẫn còn <strong>{totalInCat} dịch vụ</strong> bên trong. Hãy tạo thêm ít nhất 1 nhóm khác để chuyển dịch vụ sang trước.
                                                                        </span>
                                                                    </div>
                                                                )
                                                            ) : (
                                                                <p className="text-[11px] text-rose-700 font-medium">
                                                                    Nhóm này đang trống (0 dịch vụ). Bạn có chắc chắn muốn xóa vĩnh viễn nhóm <strong>"{cat.name}"</strong>?
                                                                </p>
                                                            )}

                                                            <div className="flex items-center justify-end gap-2">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setDeletingCategory(null);
                                                                        setReassignTargetId('');
                                                                    }}
                                                                    disabled={deletingCatSubmitting}
                                                                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-bold transition cursor-pointer"
                                                                >
                                                                    Hủy
                                                                </button>
                                                                {!(totalInCat > 0 && otherCategories.length === 0) && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={handleConfirmDeleteCategory}
                                                                        disabled={deletingCatSubmitting}
                                                                        className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer disabled:opacity-50"
                                                                    >
                                                                        {deletingCatSubmitting && (
                                                                            <Loader2 className="w-3 h-3 animate-spin" />
                                                                        )}
                                                                        <span>
                                                                            {totalInCat > 0 ? 'Chuyển & Xóa Nhóm' : 'Xác Nhận Xóa'}
                                                                        </span>
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            {/* Cột phải: Form Thêm mới / Chỉnh sửa nhóm */}
                            {(canCreateService || (editingCategoryId && canUpdateService)) && (
                                <div className="lg:col-span-5">
                                    <div className="bg-slate-50 rounded-2xl border border-slate-200/90 p-4 sm:p-5 lg:sticky lg:top-0">
                                        <div className="flex items-center justify-between gap-2 mb-3.5 pb-2.5 border-b border-slate-200/80">
                                            <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                                                <FolderPlus className="w-4 h-4 text-purple-600" />
                                                <span>{editingCategoryId ? 'Chỉnh Sửa Nhóm' : 'Thêm Nhóm Mới'}</span>
                                            </h4>
                                            {editingCategoryId && (
                                                <button
                                                    type="button"
                                                    onClick={handleCancelEditCategory}
                                                    className="text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                                                >
                                                    Hủy sửa
                                                </button>
                                            )}
                                        </div>

                                        <form onSubmit={handleSaveCategory} className="space-y-3.5">
                                            <div>
                                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                                    Tên Nhóm Dịch Vụ <span className="text-rose-500">*</span>
                                                </label>
                                                <input
                                                    type="text"
                                                    value={newCatData.name}
                                                    onChange={(e) => setNewCatData({ ...newCatData, name: e.target.value })}
                                                    placeholder="VD: Tour & Trải Nghiệm, Xe Đưa Đón..."
                                                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-500 transition"
                                                    required
                                                />
                                            </div>

                                            <div>
                                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                                    Mã định danh nhóm (Tùy chọn)
                                                </label>
                                                <input
                                                    type="text"
                                                    value={newCatData.icon}
                                                    onChange={(e) => setNewCatData({ ...newCatData, icon: e.target.value })}
                                                    placeholder="VD: am-thuc, spa, transport..."
                                                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-500 transition"
                                                />
                                            </div>

                                            <div>
                                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                                    Mô Tả Nhóm
                                                </label>
                                                <textarea
                                                    rows="3"
                                                    value={newCatData.description}
                                                    onChange={(e) => setNewCatData({ ...newCatData, description: e.target.value })}
                                                    placeholder="Mô tả ngắn gọn nhóm dịch vụ..."
                                                    className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-500 transition resize-none"
                                                />
                                            </div>

                                            <div className="pt-2 flex items-center justify-end gap-2">
                                                {editingCategoryId && (
                                                    <button
                                                        type="button"
                                                        onClick={handleCancelEditCategory}
                                                        className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs rounded-xl transition cursor-pointer"
                                                    >
                                                        Hủy
                                                    </button>
                                                )}
                                                <button
                                                    type="submit"
                                                    disabled={submittingCat}
                                                    className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                                                >
                                                    {submittingCat && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                                    <span>{editingCategoryId ? 'Lưu Cập Nhật' : 'Tạo Nhóm Mới'}</span>
                                                </button>
                                            </div>
                                        </form>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL XÁC NHẬN XÓA DỊCH VỤ */}
            {isDeleteModalOpen && serviceToDelete && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in"
                    onClick={(e) => { if (e.target === e.currentTarget) setIsDeleteModalOpen(false); }}
                >
                    <div className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-100 p-6 animate-scale-up text-center">
                        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
                            <Trash2 className="w-7 h-7" />
                        </div>
                        <h3 className="font-black text-slate-900 text-base">Xác Nhận Xóa Dịch Vụ?</h3>
                        <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                            Bạn có chắc chắn muốn xóa dịch vụ{' '}
                            <strong className="text-slate-900">"{serviceToDelete.name}"</strong> khỏi hệ thống?
                        </p>
                        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-800 text-left mt-4 flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                            <span><strong>Lưu ý:</strong> Nếu dịch vụ đang có yêu cầu phục vụ chưa hoàn tất, hệ thống sẽ yêu cầu bạn tạm ngưng phục vụ thay vì xóa bỏ.</span>
                        </div>

                        <div className="mt-6 flex items-center justify-center gap-3">
                            <button
                                type="button"
                                onClick={() => setIsDeleteModalOpen(false)}
                                className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition cursor-pointer"
                            >
                                Hủy Bỏ
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmDelete}
                                disabled={deleting}
                                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-md shadow-rose-600/25 transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                            >
                                {deleting && (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                )}
                                <span>Xác Nhận Xóa</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
