import React, { useState, useEffect, useRef } from 'react';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';
import {
    Building2,
    Banknote,
    Crown,
    Images,
    Camera,
    DoorClosed,
    Maximize2,
    Users,
    BedDouble,
    Edit3,
    Trash2,
    Plus,
    Search,
    Filter,
    Sparkles,
    Check,
    X,
    AlertTriangle,
    Star,
    ArrowUpDown,
    UploadCloud,
    Percent
} from 'lucide-react';
import roomService from '../../../services/roomService';
import { useAuth } from '../../../store/authStore';
import { useHasPermission } from '../../../utils/permission';
import { AdminRefreshButton, AdminPrimaryButton } from '../../../components/admin/AdminActionButtons';

// Cấu hình thanh công cụ (Toolbar) cho Rich Text Editor
const quillModules = {
    toolbar: [
        ['bold', 'italic', 'underline', 'strike'],
        [{ list: 'ordered' }, { list: 'bullet' }],
        [{ align: [] }],
        ['link', 'clean'],
    ],
};

const quillFormats = [
    'bold', 'italic', 'underline', 'strike',
    'list',
    'align',
    'link',
];

export default function CategoryManagement() {
    const { user } = useAuth();
    const canCreateCat = useHasPermission('categories', 'create');
    const canUpdateCat = useHasPermission('categories', 'update');
    const canDeleteCat = useHasPermission('categories', 'delete');

    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [sortBy, setSortBy] = useState('price_asc');
    const [capacityFilter, setCapacityFilter] = useState('all');
    const [promoFilter, setPromoFilter] = useState('all');

    // State cho Modal Thêm/Sửa
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isEditMode, setIsEditMode] = useState(false);
    const [currentCategory, setCurrentCategory] = useState(null);
    const [formSubmitting, setFormSubmitting] = useState(false);
    const [formError, setFormError] = useState('');
    const [formSuccess, setFormSuccess] = useState('');

    // State dữ liệu Form
    const [formData, setFormData] = useState({
        name: '',
        base_price: '',
        promo_price: '',
        capacity: 2,
        size: 35,
        bed_type: '1 Giường Đôi King Size',
        short_description: '',
        description: '',
        cancellation_policy: '',
    });

    // State cho Quản lý Tiện nghi (Amenities)
    const [amenitiesList, setAmenitiesList] = useState([]);
    const [selectedAmenities, setSelectedAmenities] = useState([]);

    // State cho quản lý Upload ảnh
    // selectedFiles: mảng các File object mới được chọn từ máy
    const [selectedFiles, setSelectedFiles] = useState([]);
    // filePreviews: mảng các object { file, previewUrl, id }
    const [filePreviews, setFilePreviews] = useState([]);
    // featureImageIndex: chỉ số của file mới làm ảnh đại diện (mặc định 0)
    const [featureImageIndex, setFeatureImageIndex] = useState(0);

    // Ảnh hiện có trong CSDL (dành cho chế độ Sửa)
    const [existingImages, setExistingImages] = useState([]);
    const [existingFeatureId, setExistingFeatureId] = useState(null);
    const [deletedImageIds, setDeletedImageIds] = useState([]);

    // State cho Modal Xóa
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [categoryToDelete, setCategoryToDelete] = useState(null);
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [deleteError, setDeleteError] = useState('');

    const fileInputRef = useRef(null);

    // Tải danh sách Hạng phòng từ Backend
    const fetchCategories = async (silent = false) => {
        if (!silent) setLoading(true);
        try {
            const res = await roomService.getCategories({ q: searchQuery });
            if (res.success && res.categories) {
                setCategories(res.categories);
            } else if (Array.isArray(res)) {
                setCategories(res);
            } else if (res.results) {
                setCategories(res.results);
            }
        } catch (error) {
            console.error('Error fetching categories:', error);
        } finally {
            if (!silent) setLoading(false);
        }
    };

    // Tải toàn bộ danh sách Tiện nghi từ Backend
    const fetchAmenities = async () => {
        try {
            const res = await roomService.getAmenities();
            if (res.success && res.data) {
                setAmenitiesList(res.data);
            }
        } catch (error) {
            console.error('Error fetching amenities:', error);
        }
    };

    useEffect(() => {
        fetchCategories();
    }, [searchQuery]);

    useEffect(() => {
        fetchAmenities();
    }, []);

    // Xử lý khi chọn file ảnh từ máy tính (hỗ trợ chọn nhiều file)
    const handleFileChange = (e) => {
        const files = Array.from(e.target.files || []);
        if (files.length === 0) return;

        const newFiles = [...selectedFiles, ...files];
        setSelectedFiles(newFiles);

        const newPreviews = files.map((file, idx) => ({
            id: `new-${Date.now()}-${idx}-${Math.random()}`,
            file,
            previewUrl: URL.createObjectURL(file),
            name: file.name,
            size: (file.size / 1024).toFixed(1) + ' KB',
        }));

        setFilePreviews((prev) => [...prev, ...newPreviews]);
        setFormError('');
    };

    // Xóa một file ảnh mới chọn khỏi danh sách tải lên
    const handleRemoveNewFile = (indexToRemove) => {
        // Thu hồi URL tạm để tránh rò rỉ bộ nhớ
        if (filePreviews[indexToRemove]?.previewUrl) {
            URL.revokeObjectURL(filePreviews[indexToRemove].previewUrl);
        }

        const updatedFiles = selectedFiles.filter((_, idx) => idx !== indexToRemove);
        const updatedPreviews = filePreviews.filter((_, idx) => idx !== indexToRemove);

        setSelectedFiles(updatedFiles);
        setFilePreviews(updatedPreviews);

        if (featureImageIndex >= updatedFiles.length) {
            setFeatureImageIndex(Math.max(0, updatedFiles.length - 1));
        }
    };

    // Đánh dấu ảnh cũ trong CSDL để xóa
    const handleToggleDeleteExistingImage = (imageId) => {
        if (deletedImageIds.includes(imageId)) {
            setDeletedImageIds(deletedImageIds.filter((id) => id !== imageId));
        } else {
            setDeletedImageIds([...deletedImageIds, imageId]);
            // Nếu xóa trúng ảnh đang là feature, bỏ chọn
            if (existingFeatureId === imageId) {
                const remaining = existingImages.filter(
                    (img) => img.id !== imageId && !deletedImageIds.includes(img.id)
                );
                if (remaining.length > 0) {
                    setExistingFeatureId(remaining[0].id);
                } else {
                    setExistingFeatureId(null);
                }
            }
        }
    };

    // Đặt một ảnh cũ làm ảnh đại diện
    const handleSetExistingFeature = (imageId) => {
        setExistingFeatureId(imageId);
        setFeatureImageIndex(-1); // Đánh dấu dùng ảnh cũ làm feature
    };

    // Đặt một ảnh mới làm ảnh đại diện
    const handleSetNewFeature = (index) => {
        setFeatureImageIndex(index);
        setExistingFeatureId(null); // Bỏ chọn ảnh cũ
    };

    // Mở modal Thêm mới
    const handleOpenCreateModal = () => {
        setIsEditMode(false);
        setCurrentCategory(null);
        setFormData({
            name: '',
            base_price: '',
            promo_price: '',
            capacity: 2,
            size: 35,
            bed_type: '1 Giường Đôi King Size',
            short_description: '',
            description: '',
            cancellation_policy: '',
        });
        setSelectedAmenities([]);
        setSelectedFiles([]);
        setFilePreviews([]);
        setFeatureImageIndex(0);
        setExistingImages([]);
        setExistingFeatureId(null);
        setDeletedImageIds([]);
        setFormError('');
        setFormSuccess('');
        setIsModalOpen(true);
    };

    // Mở modal Chỉnh sửa
    const handleOpenEditModal = (cat) => {
        setIsEditMode(true);
        setCurrentCategory(cat);
        setFormData({
            name: cat.name || '',
            base_price: cat.base_price || '',
            promo_price: cat.promo_price || '',
            capacity: cat.capacity || 2,
            size: cat.size || 35,
            bed_type: cat.bed_type || '1 Giường Đôi King Size',
            short_description: cat.short_description || '',
            description: cat.description || '',
            cancellation_policy: cat.cancellation_policy || '',
        });

        // Lấy danh sách ID các tiện nghi của hạng phòng
        const initialAmenities = (cat.amenities || []).map((item) =>
            typeof item === 'object' ? item.id : item
        );
        setSelectedAmenities(initialAmenities);

        setSelectedFiles([]);
        setFilePreviews([]);
        setFeatureImageIndex(-1);

        // Lưu danh sách ảnh hiện có
        const currentImgs = cat.images || [];
        setExistingImages(currentImgs);
        const feat = currentImgs.find((img) => img.is_feature) || currentImgs[0];
        setExistingFeatureId(feat ? feat.id : null);
        setDeletedImageIds([]);
        setFormError('');
        setFormSuccess('');
        setIsModalOpen(true);
    };

    // Xử lý chọn/bỏ chọn tiện nghi (Amenities)
    const handleToggleAmenity = (amenityId) => {
        setSelectedAmenities((prev) =>
            prev.includes(amenityId)
                ? prev.filter((id) => id !== amenityId)
                : [...prev, amenityId]
        );
    };

    // Chọn tất cả hoặc bỏ chọn tất cả tiện nghi
    const handleSelectAllAmenities = () => {
        if (selectedAmenities.length === amenitiesList.length) {
            setSelectedAmenities([]);
        } else {
            setSelectedAmenities(amenitiesList.map((a) => a.id));
        }
    };

    // Đóng Modal và dọn dẹp URL tạm
    const handleCloseModal = () => {
        filePreviews.forEach((item) => {
            if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        });
        setSelectedFiles([]);
        setFilePreviews([]);
        setIsModalOpen(false);
    };

    // Gửi Form (bắt buộc dùng FormData và Content-Type: multipart/form-data)
    const handleSubmitForm = async (e) => {
        e.preventDefault();
        setFormError('');
        setFormSuccess('');

        if (!formData.name.trim()) {
            setFormError('Vui lòng nhập tên hạng phòng.');
            return;
        }
        if (!formData.base_price || Number(formData.base_price) <= 0) {
            setFormError('Vui lòng nhập giá gốc hợp lệ (> 0 VND).');
            return;
        }

        setFormSubmitting(true);

        try {
            // Khởi tạo đối tượng FormData theo đúng chuẩn
            const form = new FormData();
            form.append('name', formData.name.trim());
            form.append('base_price', formData.base_price);
            if (formData.promo_price) {
                form.append('promo_price', formData.promo_price);
            } else {
                form.append('promo_price', '');
            }
            form.append('capacity', formData.capacity);
            form.append('size', formData.size);
            form.append('bed_type', formData.bed_type);
            form.append('short_description', formData.short_description || '');
            form.append('description', formData.description || '');
            form.append('cancellation_policy', formData.cancellation_policy || '');

            // Đính kèm các ID tiện nghi đã chọn
            if (selectedAmenities.length === 0) {
                form.append('amenities', '');
            } else {
                selectedAmenities.forEach((amenityId) => {
                    form.append('amenities', amenityId);
                });
            }

            // Đính kèm các file ảnh mới chọn
            selectedFiles.forEach((file) => {
                form.append('images', file);
            });

            // Gắn chỉ số ảnh đại diện nếu có
            if (featureImageIndex >= 0) {
                form.append('feature_image_index', featureImageIndex);
            }

            if (isEditMode && currentCategory) {
                // Nếu đang chỉnh sửa: gửi thêm ID ảnh cần xóa & ảnh đại diện
                if (existingFeatureId) {
                    form.append('feature_image_id', existingFeatureId);
                }
                if (deletedImageIds.length > 0) {
                    form.append('delete_image_ids', deletedImageIds.join(','));
                }

                const res = await roomService.updateCategory(currentCategory.id, form);
                if (res.success) {
                    setFormSuccess(`Cập nhật hạng phòng "${formData.name}" thành công!`);
                    setTimeout(() => {
                        handleCloseModal();
                        fetchCategories(true);
                    }, 1200);
                } else {
                    setFormError(res.message || 'Cập nhật thất bại. Vui lòng kiểm tra lại thông tin.');
                }
            } else {
                // Tạo mới
                const res = await roomService.createCategory(form);
                if (res.success) {
                    setFormSuccess(`Thêm mới hạng phòng "${formData.name}" thành công!`);
                    setTimeout(() => {
                        handleCloseModal();
                        fetchCategories(true);
                    }, 1200);
                } else {
                    setFormError(res.message || 'Thêm hạng phòng thất bại.');
                }
            }
        } catch (error) {
            console.error('Submit error:', error);
            setFormError(error.response?.data?.message || 'Có lỗi xảy ra trong quá trình gửi dữ liệu.');
        } finally {
            setFormSubmitting(false);
        }
    };

    // Mở Modal Xóa Hạng Phòng
    const handleOpenDeleteModal = (cat) => {
        setCategoryToDelete(cat);
        setDeleteError('');
        setIsDeleteModalOpen(true);
    };

    // Thực hiện xóa Hạng Phòng
    const handleConfirmDelete = async () => {
        if (!categoryToDelete) return;
        setDeleteLoading(true);
        setDeleteError('');

        try {
            const res = await roomService.deleteCategory(categoryToDelete.id);
            if (res.success) {
                const deletedId = categoryToDelete.id;
                setIsDeleteModalOpen(false);
                setCategoryToDelete(null);
                setCategories((prev) => prev.filter((c) => c.id !== deletedId));
                fetchCategories(true);
            } else {
                setDeleteError(res.message || 'Không thể xóa hạng phòng này.');
            }
        } catch (error) {
            setDeleteError(error.response?.data?.message || 'Lỗi hệ thống khi xóa.');
        } finally {
            setDeleteLoading(false);
        }
    };

    // Lọc theo capacity & promo
    const filteredCategories = categories.filter((cat) => {
        // Lọc theo sức chứa
        if (capacityFilter === '1-2' && (Number(cat.capacity) < 1 || Number(cat.capacity) > 2)) return false;
        if (capacityFilter === '3-4' && (Number(cat.capacity) < 3 || Number(cat.capacity) > 4)) return false;
        if (capacityFilter === '5+' && Number(cat.capacity) < 5) return false;

        // Lọc theo khuyến mãi
        if (promoFilter === 'promo') {
            const hasPromo = cat.promo_price && Number(cat.promo_price) > 0 && Number(cat.promo_price) < Number(cat.base_price);
            if (!hasPromo) return false;
        }

        return true;
    });

    // Sắp xếp danh sách
    const sortedCategories = [...filteredCategories].sort((a, b) => {
        if (sortBy === 'price_asc') return Number(a.base_price) - Number(b.base_price);
        if (sortBy === 'price_desc') return Number(b.base_price) - Number(a.base_price);
        if (sortBy === 'size_desc') return Number(b.size) - Number(a.size);
        if (sortBy === 'capacity_desc') return Number(b.capacity) - Number(a.capacity);
        return 0;
    });

    // Thống kê tổng hợp (tính toán dynamic từ danh sách hạng phòng)
    const totalCategories = categories.length;
    const totalImagesCount = categories.reduce((acc, cat) => acc + (cat.images?.length || 0), 0);
    
    // Tìm phòng có giá thấp nhất và cao nhất (dynamic)
    const validPricedCategories = categories.filter((c) => Number(c.base_price) > 0);
    const cheapestCat = validPricedCategories.length > 0
        ? [...validPricedCategories].sort((a, b) => Number(a.base_price) - Number(b.base_price))[0]
        : null;
    const expensiveCat = validPricedCategories.length > 0
        ? [...validPricedCategories].sort((a, b) => Number(b.base_price) - Number(a.base_price))[0]
        : null;

    const minPrice = cheapestCat ? Number(cheapestCat.base_price) : 0;
    const maxPrice = expensiveCat ? Number(expensiveCat.base_price) : 0;

    return (
        <div className="space-y-4">
            {/* 1. HEADER & ACTION BUTTONS */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white px-4 py-3.5 sm:px-5 sm:py-4 rounded-2xl border border-slate-200/80 shadow-xs">
                <div className="min-w-0">
                    <h1 className="text-lg sm:text-xl font-sans font-bold text-slate-900 tracking-tight">
                        Quản Lý Hạng Phòng &amp; Bảng Giá
                    </h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Cấu hình diện tích, sức chứa, giá niêm yết theo đêm và bộ sưu tập ảnh hạng phòng.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <AdminRefreshButton
                        onClick={() => fetchCategories(false)}
                        isLoading={loading}
                        title="Làm mới danh sách hạng phòng"
                    />
                    {canCreateCat && (
                        <AdminPrimaryButton onClick={handleOpenCreateModal}>
                            Thêm hạng phòng
                        </AdminPrimaryButton>
                    )}
                </div>
            </div>

            {/* 2. STATS KPI OVERVIEW (ĐỒNG BỘ KÍCH THƯỚC & KIỂU VỚI TIỆN NGHI & MINIBAR) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3.5 hover:border-blue-200 transition">
                    <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                        <Building2 className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block truncate">
                            Tổng Hạng Phòng
                        </span>
                        <span className="text-2xl font-bold text-slate-900 tabular-nums leading-tight mt-0.5 block">
                            {totalCategories}
                        </span>
                        <span className="text-xs text-slate-500 block truncate mt-0.5">Đang mở bán</span>
                    </div>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3.5 hover:border-emerald-200 transition">
                    <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                        <Banknote className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block truncate">
                            Giá Khởi Điểm
                        </span>
                        <span className="text-xl sm:text-2xl font-bold text-emerald-600 tabular-nums leading-tight mt-0.5 block truncate">
                            {minPrice > 0 ? Number(minPrice).toLocaleString('vi-VN') : '0'} đ
                        </span>
                        <span className="text-xs text-slate-500 block truncate mt-0.5" title={cheapestCat ? `Từ ${cheapestCat.name}` : ''}>
                            {cheapestCat ? `Theo đêm (Từ ${cheapestCat.name})` : 'Theo đêm'}
                        </span>
                    </div>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3.5 hover:border-amber-200 transition">
                    <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                        <Crown className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block truncate">
                            Hạng Cao Cấp Nhất
                        </span>
                        <span className="text-xl sm:text-2xl font-bold text-amber-600 tabular-nums leading-tight mt-0.5 block truncate">
                            {maxPrice > 0 ? Number(maxPrice).toLocaleString('vi-VN') : '0'} đ
                        </span>
                        <span className="text-xs text-slate-500 block truncate mt-0.5" title={expensiveCat?.name || ''}>
                            {expensiveCat ? expensiveCat.name : 'Chưa có dữ liệu'}
                        </span>
                    </div>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3.5 hover:border-indigo-200 transition">
                    <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
                        <Images className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block truncate">
                            Bộ Sưu Tập Hình Ảnh
                        </span>
                        <span className="text-2xl font-bold text-indigo-600 tabular-nums leading-tight mt-0.5 block">
                            {totalImagesCount}
                        </span>
                        <span className="text-xs text-slate-500 block truncate mt-0.5">Ảnh hạng phòng đã tải lên</span>
                    </div>
                </div>
            </div>

            {/* 3. BỘ LỌC & TÌM KIẾM (TOOLBAR CAO CẤP) */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
                <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto flex-1">
                    {/* Input search */}
                    <div className="relative w-full sm:w-72">
                        <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                            <Search className="w-4 h-4" />
                        </span>
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Tìm theo tên hạng phòng, loại giường..."
                            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                        />
                    </div>

                    {/* Filter Capacity */}
                    <div className="w-full sm:w-auto">
                        <select
                            value={capacityFilter}
                            onChange={(e) => setCapacityFilter(e.target.value)}
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                        >
                            <option value="all">Tất cả sức chứa</option>
                            <option value="1-2">1 - 2 người lớn</option>
                            <option value="3-4">3 - 4 người lớn</option>
                            <option value="5+">Gia đình (5+ người)</option>
                        </select>
                    </div>

                    {/* Filter Promo */}
                    <button
                        type="button"
                        onClick={() => setPromoFilter(promoFilter === 'promo' ? 'all' : 'promo')}
                        className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                            promoFilter === 'promo'
                                ? 'bg-rose-50 border-rose-300 text-rose-700 shadow-xs ring-1 ring-rose-300'
                                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                    >
                        <Percent className="w-3.5 h-3.5" />
                        <span>Đang giảm giá</span>
                    </button>
                </div>

                {/* Sắp xếp */}
                <div className="flex items-center gap-2 w-full md:w-auto justify-end">
                    <span className="text-xs text-slate-400 whitespace-nowrap flex items-center gap-1">
                        <ArrowUpDown className="w-3.5 h-3.5" /> Sắp xếp:
                    </span>
                    <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value)}
                        className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    >
                        <option value="price_asc">Giá tăng dần (Thấp → Cao)</option>
                        <option value="price_desc">Giá giảm dần (Cao → Thấp)</option>
                        <option value="size_desc">Diện tích lớn nhất</option>
                        <option value="capacity_desc">Sức chứa nhiều nhất</option>
                    </select>
                </div>
            </div>

            {/* 4. GRID DANH SÁCH HẠNG PHÒNG */}
            {loading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 min-[1680px]:grid-cols-3 gap-5">
                    {[1, 2, 3, 4].map((n) => (
                        <div key={n} className="bg-white rounded-2xl border border-slate-200 p-4 animate-pulse space-y-3">
                            <div className="h-44 bg-slate-200 rounded-xl"></div>
                            <div className="h-5 bg-slate-200 rounded w-1/2"></div>
                            <div className="h-4 bg-slate-100 rounded w-3/4"></div>
                            <div className="h-10 bg-slate-100 rounded"></div>
                        </div>
                    ))}
                </div>
            ) : sortedCategories.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
                    <div className="w-16 h-16 mx-auto mb-3 rounded-2xl bg-blue-50 text-blue-500 flex items-center justify-center">
                        <Building2 className="w-8 h-8 stroke-[1.5]" />
                    </div>
                    <h3 className="text-base font-bold text-slate-900">Không tìm thấy hạng phòng nào</h3>
                    <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                        Hãy thử tìm kiếm với từ khóa khác, thay đổi bộ lọc sức chứa hoặc nhấn "+ Thêm hạng phòng" để tạo mới.
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 min-[1680px]:grid-cols-3 gap-5">
                    {sortedCategories.map((cat) => {
                        const featureImg = cat.feature_image || cat.images?.[0]?.image_url || cat.images?.[0]?.image;
                        const hasPromo = cat.promo_price && Number(cat.promo_price) > 0 && Number(cat.promo_price) < Number(cat.base_price);
                        const discountPercent = hasPromo
                            ? Math.round(((Number(cat.base_price) - Number(cat.promo_price)) / Number(cat.base_price)) * 100)
                            : 0;

                        return (
                            <div
                                key={cat.id}
                                className="h-full bg-white rounded-2xl border border-slate-200 shadow-xs hover:shadow-md transition-all duration-300 overflow-hidden flex flex-col group"
                            >
                                {/* Ảnh bìa chính gọn cân đối trên lưới 2 cột (1366-1440px) & 3 cột (1680px+) */}
                                <div className="relative h-44 bg-slate-100 overflow-hidden shrink-0">
                                    {featureImg ? (
                                        <img
                                            src={featureImg}
                                            alt={cat.name}
                                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                            onError={(e) => {
                                                e.target.onerror = null;
                                                e.target.src = 'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80';
                                            }}
                                        />
                                    ) : (
                                        <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 bg-slate-100">
                                            <Images className="w-10 h-10 mb-2 stroke-[1.5] text-slate-300" />
                                            <span className="text-xs font-medium">Chưa có ảnh đại diện</span>
                                        </div>
                                    )}

                                    {/* Gradient overlay sâu ở đáy ảnh để giá bán & tên phòng luôn tương phản sắc nét */}
                                    <div className="absolute inset-0 bg-gradient-to-t from-slate-900/85 via-slate-900/35 to-transparent pointer-events-none"></div>

                                    {/* Badges góc trên trái trên ảnh bìa (sạch sẽ, không còn nút nổi trùng lặp góc phải) */}
                                    <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center gap-2">
                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900/75 backdrop-blur-md text-white text-[11px] font-semibold border border-white/20">
                                            <Camera className="w-3.5 h-3.5 text-slate-200" /> {cat.images?.length || 0} ảnh
                                        </span>
                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-600/90 backdrop-blur-md text-white text-[11px] font-semibold shadow-xs">
                                            <DoorClosed className="w-3.5 h-3.5 text-blue-100" /> {cat.total_rooms_count || 0} phòng thực tế
                                        </span>
                                        {hasPromo && (
                                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-600 text-white text-[11px] font-bold uppercase tracking-wider shadow-xs">
                                                <Percent className="w-3 h-3" /> GIẢM {discountPercent}%
                                            </span>
                                        )}
                                    </div>

                                    {/* Tên & giá bán tương phản cao dưới đáy ảnh */}
                                    <div className="absolute bottom-3 left-4 right-4 text-white">
                                        <h3 className="text-lg sm:text-xl font-bold font-sans drop-shadow-md truncate tracking-tight text-white">
                                            {cat.name}
                                        </h3>
                                        <div className="flex items-baseline gap-2 mt-0.5 tabular-nums">
                                            {hasPromo ? (
                                                <>
                                                    <span className="text-xl sm:text-2xl font-bold text-white drop-shadow">
                                                        {Number(cat.promo_price).toLocaleString('vi-VN')} đ
                                                    </span>
                                                    <span className="text-sm line-through text-white/75 font-medium">
                                                        {Number(cat.base_price).toLocaleString('vi-VN')} đ
                                                    </span>
                                                </>
                                            ) : (
                                                <span className="text-xl sm:text-2xl font-bold text-white drop-shadow">
                                                    {Number(cat.base_price).toLocaleString('vi-VN')} đ
                                                </span>
                                            )}
                                            <span className="text-[11px] text-white/80 uppercase font-semibold">/ đêm</span>
                                        </div>
                                    </div>
                                </div>

                                {/* Body Card: phân tách phần trên & phần chân (dải ảnh + nút thao tác) để thẳng hàng tuyệt đối */}
                                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                                    <div className="space-y-3">
                                        {/* Thông số kỹ thuật */}
                                        <div className="grid grid-cols-3 gap-2 py-2.5 px-3 bg-slate-50/80 rounded-xl border border-slate-100 text-xs">
                                            <div className="flex items-center gap-1.5 text-slate-700">
                                                <Maximize2 className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                                                <span className="font-semibold text-slate-800">{cat.size} m²</span>
                                            </div>
                                            <div className="flex items-center gap-1.5 text-slate-700">
                                                <Users className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                                <span className="font-semibold text-slate-800">{cat.capacity} người lớn</span>
                                            </div>
                                            <div className="flex items-center gap-1.5 text-slate-700 truncate" title={cat.bed_type}>
                                                <BedDouble className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                                <span className="font-semibold text-slate-800 truncate">{cat.bed_type}</span>
                                            </div>
                                        </div>

                                        {/* Mô tả ngắn */}
                                        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                                            {cat.short_description ||
                                                cat.description?.replace(/<[^>]*>?/gm, '').replace(/&nbsp;/g, ' ').trim() ||
                                                'Chưa có mô tả ngắn cho hạng phòng này.'}
                                        </p>

                                        {/* Tiện nghi phòng nổi bật */}
                                        {cat.amenities && cat.amenities.length > 0 && (
                                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                                {cat.amenities.slice(0, 4).map((a, idx) => (
                                                    <span
                                                        key={a.id || idx}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50/70 border border-blue-100 text-blue-800 text-[11px] font-medium"
                                                    >
                                                        {a.icon ? <span>{a.icon}</span> : <Sparkles className="w-3 h-3 text-blue-500" />}
                                                        <span>{a.name}</span>
                                                    </span>
                                                ))}
                                                {cat.amenities.length > 4 && (
                                                    <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-bold">
                                                        +{cat.amenities.length - 4} tiện ích khác
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    {/* Phần đáy cố định: Dải ảnh thu nhỏ + Chân thẻ (Mã/Slug & cụm nút thao tác) */}
                                    <div className="space-y-3">
                                        {cat.images && cat.images.length > 0 && (
                                            <div className="space-y-1.5 pt-2.5 border-t border-slate-100">
                                                <div className="flex items-center justify-between">
                                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                                                        Bộ sưu tập ảnh ({cat.images.length})
                                                    </span>
                                                    <span className="text-[10px] text-slate-400">
                                                        ★ = Ảnh đại diện
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
                                                    {cat.images.map((img) => (
                                                        <div
                                                            key={img.id}
                                                            className={`relative w-14 h-11 rounded-lg overflow-hidden shrink-0 border-2 ${
                                                                img.is_feature ? 'border-amber-500 shadow-xs ring-1 ring-amber-400' : 'border-slate-200'
                                                            }`}
                                                        >
                                                            <img
                                                                src={img.image_url || img.image}
                                                                alt=""
                                                                className="w-full h-full object-cover"
                                                            />
                                                            {img.is_feature && (
                                                                <span className="absolute bottom-0 right-0 bg-amber-500 text-white p-0.5 rounded-tl">
                                                                    <Star className="w-2.5 h-2.5 fill-current" />
                                                                </span>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {/* Chân card: Mã/Slug (có fallback khi trống) + Cụm thao tác gom gọn góc phải */}
                                        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                                            <span className="text-[11px] text-slate-400 font-mono truncate min-w-0">
                                                Mã/Slug:{' '}
                                                {cat.slug && String(cat.slug).trim() ? (
                                                    <span className="text-slate-600">{cat.slug}</span>
                                                ) : (
                                                    <span className="text-slate-400 italic font-sans">Chưa cập nhật</span>
                                                )}
                                            </span>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                {canUpdateCat && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleOpenEditModal(cat)}
                                                        className="h-8 inline-flex items-center gap-1.5 px-3 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/70 text-xs font-semibold rounded-lg transition cursor-pointer whitespace-nowrap"
                                                    >
                                                        <Edit3 className="w-3.5 h-3.5" />
                                                        <span>Sửa &amp; Quản Lý Ảnh</span>
                                                    </button>
                                                )}
                                                {canDeleteCat && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleOpenDeleteModal(cat)}
                                                        className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 transition cursor-pointer shrink-0"
                                                        title="Xóa hạng phòng"
                                                        aria-label="Xóa hạng phòng"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* ========================================================================= */}
            {/* 5. MODAL THÊM / CHỈNH SỬA HẠNG PHÒNG (TIÊU ĐỀ NỀN TRẮNG THANH LỊCH) */}
            {/* ========================================================================= */}
            {isModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
                    <div className="relative w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
                        {/* Tiêu đề nền trắng thanh lịch cố định */}
                        <div className="bg-white border-b border-slate-200 px-5 py-3.5 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
                                    {isEditMode ? <Edit3 className="w-4 h-4" /> : <Building2 className="w-4 h-4" />}
                                </div>
                                <div>
                                    <h3 className="text-sm sm:text-base font-bold text-slate-900">
                                        {isEditMode ? `Chỉnh Sửa Hạng Phòng: ${currentCategory?.name}` : 'Thêm Mới Hạng Phòng & Upload Hình Ảnh'}
                                    </h3>
                                    <p className="text-[11px] text-slate-500">
                                        {isEditMode
                                            ? 'Cập nhật giá, sức chứa, tiện nghi, chính sách, mô tả chi tiết & quản lý ảnh'
                                            : 'Điền thông tin hạng phòng, tiện nghi, mô tả chuẩn SEO & tải lên bộ sưu tập hình ảnh'}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={handleCloseModal}
                                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-900 transition cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Thông báo kết quả / lỗi */}
                        {formError && (
                            <div className="mx-5 mt-3 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-center gap-2 shrink-0">
                                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                                <span>{formError}</span>
                            </div>
                        )}
                        {formSuccess && (
                            <div className="mx-5 mt-3 p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs flex items-center gap-2 shrink-0">
                                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                                <span>{formSuccess}</span>
                            </div>
                        )}

                        {/* Form Body cuộn độc lập + Footer cố định */}
                        <form onSubmit={handleSubmitForm} className="flex flex-col flex-1 min-h-0">
                            <div className="p-5 overflow-y-auto space-y-5 flex-1">
                            {/* Khối 1: Thông tin cơ bản */}
                            <div className="space-y-4">
                                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                                    <span className="w-2 h-2 rounded-full bg-blue-600"></span>
                                    1. Thông tin cơ bản & Giá niêm yết
                                </h4>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="sm:col-span-2">
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                            Tên Hạng Phòng <span className="text-rose-500">*</span>
                                        </label>
                                        <input
                                            type="text"
                                            value={formData.name}
                                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                            placeholder="VD: Deluxe King City View, Premier Oceanfront Suite..."
                                            required
                                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-medium"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                            Giá Gốc / Đêm (VND) <span className="text-rose-500">*</span>
                                        </label>
                                        <input
                                            type="number"
                                            value={formData.base_price}
                                            onChange={(e) => setFormData({ ...formData, base_price: e.target.value })}
                                            placeholder="VD: 2500000"
                                            required
                                            min="1000"
                                            step="1000"
                                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-medium"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                            Giá Khuyến Mãi (VND - Tùy chọn)
                                        </label>
                                        <input
                                            type="number"
                                            value={formData.promo_price}
                                            onChange={(e) => setFormData({ ...formData, promo_price: e.target.value })}
                                            placeholder="Để trống nếu không có KM"
                                            min="0"
                                            step="1000"
                                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                            Diện Tích (m²) <span className="text-rose-500">*</span>
                                        </label>
                                        <input
                                            type="number"
                                            value={formData.size}
                                            onChange={(e) => setFormData({ ...formData, size: e.target.value })}
                                            placeholder="VD: 45.5"
                                            required
                                            min="10"
                                            step="0.5"
                                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                            Sức Chứa Người Lớn <span className="text-rose-500">*</span>
                                        </label>
                                        <input
                                            type="number"
                                            value={formData.capacity}
                                            onChange={(e) => setFormData({ ...formData, capacity: e.target.value })}
                                            placeholder="VD: 2"
                                            required
                                            min="1"
                                            max="10"
                                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                                        />
                                    </div>

                                    <div className="sm:col-span-2">
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                            Loại Giường <span className="text-rose-500">*</span>
                                        </label>
                                        <input
                                            type="text"
                                            value={formData.bed_type}
                                            onChange={(e) => setFormData({ ...formData, bed_type: e.target.value })}
                                            placeholder="VD: 1 Giường Đôi King Size, 2 Giường Đơn Twin..."
                                            required
                                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                                        />
                                    </div>

                                    {/* Mô tả ngắn */}
                                    <div className="sm:col-span-2">
                                        <div className="flex items-center justify-between mb-1">
                                            <label className="block text-xs font-bold text-slate-700">
                                                Mô Tả Ngắn (Short Description)
                                            </label>
                                            <span className="text-[11px] text-slate-400">
                                                Tối đa 255 ký tự (hiển thị trên thẻ card và danh sách tìm kiếm)
                                            </span>
                                        </div>
                                        <input
                                            type="text"
                                            value={formData.short_description}
                                            onChange={(e) => setFormData({ ...formData, short_description: e.target.value })}
                                            maxLength={255}
                                            placeholder="VD: Phòng nghỉ cao cấp với ban công riêng ngắm biển, bồn tắm nằm Jacuzzi và đồ uống chào mừng..."
                                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-medium"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Khối 2: Tiện nghi phòng (Amenities) - Checkbox grid 3 cột */}
                            <div className="space-y-4 pt-4 border-t border-slate-100">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div>
                                        <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                                            <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                                            2. Tiện Nghi Phòng Nghỉ (Amenities)
                                        </h4>
                                        <p className="text-[11px] text-slate-500 mt-0.5">
                                            Tích chọn các tiện nghi, trang thiết bị sẵn có trong hạng phòng này
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                            Đã chọn {selectedAmenities.length}/{amenitiesList.length}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={handleSelectAllAmenities}
                                            className="text-xs text-blue-600 hover:text-blue-800 font-semibold hover:underline"
                                        >
                                            {selectedAmenities.length === amenitiesList.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                                        </button>
                                    </div>
                                </div>

                                {amenitiesList.length === 0 ? (
                                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500 text-center">
                                        Đang tải danh sách tiện nghi...
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                                        {amenitiesList.map((amenity) => {
                                            const isChecked = selectedAmenities.includes(amenity.id);
                                            return (
                                                <label
                                                    key={amenity.id}
                                                    className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition select-none ${
                                                        isChecked
                                                            ? 'bg-blue-50/80 border-blue-500 shadow-xs ring-1 ring-blue-500/20'
                                                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                                                    }`}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={isChecked}
                                                        onChange={() => handleToggleAmenity(amenity.id)}
                                                        className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                                                    />
                                                    {amenity.icon ? (
                                                        <span className="text-base">{amenity.icon}</span>
                                                    ) : (
                                                        <Sparkles className="w-4 h-4 text-slate-400" />
                                                    )}
                                                    <span className="text-xs font-semibold text-slate-800 flex-1 truncate">
                                                        {amenity.name}
                                                    </span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            {/* Khối 3: Mô tả chi tiết (Rich Text Editor) & Chính sách hủy phòng */}
                            <div className="space-y-4 pt-4 border-t border-slate-100">
                                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                                    <span className="w-2 h-2 rounded-full bg-amber-600"></span>
                                    3. Mô Tả Chi Tiết & Chính Sách Hủy Phòng
                                </h4>

                                <div className="space-y-4">
                                    {/* Rich Text Editor */}
                                    <div>
                                        <div className="flex items-center justify-between mb-1.5">
                                            <label className="block text-xs font-bold text-slate-700">
                                                Mô Tả Chi Tiết Hạng Phòng (Rich Text Editor)
                                            </label>
                                            <span className="text-[11px] text-slate-400">
                                                Lưu trữ định dạng HTML từ Editor
                                            </span>
                                        </div>
                                        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-blue-500">
                                            <ReactQuill
                                                theme="snow"
                                                value={formData.description}
                                                onChange={(content) => setFormData({ ...formData, description: content })}
                                                modules={quillModules}
                                                formats={quillFormats}
                                                placeholder="Mô tả không gian, tầm nhìn, trang thiết bị nổi bật, phong cách bài trí của phòng nghỉ..."
                                                className="custom-quill-editor"
                                            />
                                        </div>
                                    </div>

                                    {/* Chính sách hủy phòng */}
                                    <div>
                                        <div className="flex items-center justify-between mb-1">
                                            <label className="block text-xs font-bold text-slate-700">
                                                Chính Sách Hủy Phòng & Đặt Cọc
                                            </label>
                                            <span className="text-[11px] text-slate-400">
                                                Sử dụng thẻ textarea theo chuẩn giao diện
                                            </span>
                                        </div>
                                        <textarea
                                            rows={3}
                                            value={formData.cancellation_policy}
                                            onChange={(e) => setFormData({ ...formData, cancellation_policy: e.target.value })}
                                            placeholder="VD: Miễn phí hủy phòng trước 48 giờ trước ngày nhận phòng. Hủy sau 48 giờ tính phí 100% đêm đầu tiên..."
                                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none font-medium leading-relaxed"
                                        ></textarea>
                                    </div>
                                </div>
                            </div>

                            {/* Khối 4: Quản lý Hình Ảnh (Tải lên nhiều ảnh) */}
                            <div className="space-y-4 pt-4 border-t border-slate-100">
                                <div className="flex items-center justify-between">
                                    <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                                        <span className="w-2 h-2 rounded-full bg-indigo-600"></span>
                                        4. Bộ sưu tập Hình ảnh (Upload File)
                                    </h4>
                                    <span className="text-[11px] text-slate-500">
                                        Hỗ trợ định dạng JPG, PNG, WEBP (Tối đa 10 ảnh)
                                    </span>
                                </div>

                                {/* Drag & Drop / File Input Box */}
                                <div
                                    onClick={() => fileInputRef.current?.click()}
                                    className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-2xl p-6 text-center cursor-pointer bg-slate-50/60 hover:bg-blue-50/30 transition group"
                                >
                                    <input
                                        type="file"
                                        ref={fileInputRef}
                                        onChange={handleFileChange}
                                        multiple
                                        accept="image/*"
                                        className="hidden"
                                    />
                                    <div className="w-12 h-12 mx-auto mb-2 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center group-hover:scale-110 transition">
                                        <UploadCloud className="w-6 h-6 stroke-[1.75]" />
                                    </div>
                                    <p className="text-xs font-bold text-slate-800">
                                        Nhấn để chọn ảnh từ máy tính (Có thể chọn nhiều ảnh cùng lúc)
                                    </p>
                                    <p className="text-[11px] text-slate-400 mt-1">
                                        Hệ thống tự động xử lý và gửi qua chuẩn <strong>FormData (multipart/form-data)</strong>
                                    </p>
                                </div>

                                {/* Danh sách ảnh mới chuẩn bị tải lên */}
                                {filePreviews.length > 0 && (
                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-bold text-slate-700">
                                                Ảnh mới chuẩn bị upload ({filePreviews.length}):
                                            </span>
                                            <span className="text-[11px] text-blue-600">
                                                Click vào nút sao để chọn làm "Ảnh Đại Diện"
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                            {filePreviews.map((item, idx) => {
                                                const isFeat = featureImageIndex === idx;
                                                return (
                                                    <div
                                                        key={item.id}
                                                        className={`relative rounded-xl overflow-hidden border-2 transition ${
                                                            isFeat ? 'border-amber-500 shadow-md ring-2 ring-amber-500/20' : 'border-slate-200'
                                                        }`}
                                                    >
                                                        <img
                                                            src={item.previewUrl}
                                                            alt={item.name}
                                                            className="w-full h-24 object-cover"
                                                        />
                                                        {/* Badge trạng thái */}
                                                        <div className="absolute top-1 left-1">
                                                            {isFeat ? (
                                                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500 text-white text-[9px] font-black uppercase shadow-xs">
                                                                    <Star className="w-2.5 h-2.5 fill-current" /> ẢNH CHÍNH
                                                                </span>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        handleSetNewFeature(idx);
                                                                    }}
                                                                    className="px-1.5 py-0.5 rounded bg-slate-900/70 hover:bg-amber-500 text-white text-[9px] font-semibold transition"
                                                                >
                                                                    Đặt làm chính
                                                                </button>
                                                            )}
                                                        </div>

                                                        {/* Nút xóa ảnh */}
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleRemoveNewFile(idx);
                                                            }}
                                                            className="absolute top-1 right-1 w-5 h-5 rounded-full bg-rose-600 text-white text-xs flex items-center justify-center hover:bg-rose-700 transition shadow-xs"
                                                            title="Bỏ ảnh này"
                                                        >
                                                            <X className="w-3 h-3" />
                                                        </button>

                                                        <div className="p-1.5 bg-white text-[10px] text-slate-500 truncate">
                                                            {item.name}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                {/* Trong chế độ Sửa: Danh sách ảnh hiện có trong CSDL */}
                                {isEditMode && existingImages.length > 0 && (
                                    <div className="space-y-2 pt-2">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-bold text-slate-700">
                                                Ảnh hiện có trong cơ sở dữ liệu ({existingImages.length}):
                                            </span>
                                            <span className="text-[11px] text-slate-400">
                                                Gạch đỏ = sẽ bị xóa khi lưu
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                            {existingImages.map((img) => {
                                                const isMarkedDelete = deletedImageIds.includes(img.id);
                                                const isFeat = existingFeatureId === img.id && !isMarkedDelete;

                                                return (
                                                    <div
                                                        key={img.id}
                                                        className={`relative rounded-xl overflow-hidden border-2 transition ${
                                                            isMarkedDelete
                                                                ? 'border-rose-400 opacity-40 grayscale'
                                                                : isFeat
                                                                ? 'border-amber-500 shadow-md ring-2 ring-amber-500/20'
                                                                : 'border-slate-200'
                                                        }`}
                                                    >
                                                        <img
                                                            src={img.image_url || img.image}
                                                            alt=""
                                                            className="w-full h-24 object-cover"
                                                        />

                                                        {/* Badge ảnh chính */}
                                                        {!isMarkedDelete && (
                                                            <div className="absolute top-1 left-1">
                                                                {isFeat ? (
                                                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500 text-white text-[9px] font-black uppercase shadow-xs">
                                                                        <Star className="w-2.5 h-2.5 fill-current" /> ẢNH CHÍNH
                                                                    </span>
                                                                ) : (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleSetExistingFeature(img.id)}
                                                                        className="px-1.5 py-0.5 rounded bg-slate-900/70 hover:bg-amber-500 text-white text-[9px] font-semibold transition"
                                                                    >
                                                                        Đặt làm chính
                                                                    </button>
                                                                )}
                                                            </div>
                                                        )}

                                                        {/* Nút đánh dấu xóa */}
                                                        <button
                                                            type="button"
                                                            onClick={() => handleToggleDeleteExistingImage(img.id)}
                                                            className={`absolute top-1 right-1 px-1.5 py-0.5 rounded text-[9px] font-bold shadow-xs transition ${
                                                                isMarkedDelete
                                                                    ? 'bg-slate-900 text-white hover:bg-slate-800'
                                                                    : 'bg-rose-600 text-white hover:bg-rose-700'
                                                            }`}
                                                            title={isMarkedDelete ? 'Hủy xóa ảnh này' : 'Đánh dấu xóa ảnh'}
                                                        >
                                                            {isMarkedDelete ? 'Phục hồi' : 'Xóa'}
                                                        </button>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>

                            </div>

                            {/* Footer nút bấm cố định đáy */}
                            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2.5 shrink-0">
                                <button
                                    type="button"
                                    onClick={handleCloseModal}
                                    disabled={formSubmitting}
                                    className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 font-semibold text-xs transition cursor-pointer"
                                >
                                    Hủy bỏ
                                </button>
                                <button
                                    type="submit"
                                    disabled={formSubmitting}
                                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition disabled:opacity-50 cursor-pointer"
                                >
                                    {formSubmitting ? (
                                        <>
                                            <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                                            Đang lưu...
                                        </>
                                    ) : (
                                        <>
                                            <Check className="w-4 h-4" />
                                            <span>{isEditMode ? 'Lưu Thay Đổi' : 'Tạo Hạng Phòng'}</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ========================================================================= */}
            {/* 6. MODAL XÁC NHẬN XÓA HẠNG PHÒNG */}
            {/* ========================================================================= */}
            {isDeleteModalOpen && categoryToDelete && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn"
                    onClick={(e) => { if (e.target === e.currentTarget) setIsDeleteModalOpen(false); }}
                >
                    <div className="relative w-full max-w-md max-h-[90vh] overflow-y-auto bg-white rounded-2xl shadow-2xl border border-slate-200">
                        {/* Header nền trắng thanh lịch */}
                        <div className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
                                    <Trash2 className="w-5 h-5" />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold text-slate-900">Xóa Hạng Phòng</h3>
                                    <p className="text-xs text-slate-500">Thao tác này sẽ gỡ bỏ hạng phòng khỏi hệ thống</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsDeleteModalOpen(false)}
                                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-900 transition"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="p-6 space-y-4">
                            {deleteError && (
                                <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-center gap-2">
                                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                                    <span>{deleteError}</span>
                                </div>
                            )}

                            <p className="text-xs text-slate-600 leading-relaxed">
                                Bạn có chắc chắn muốn xóa hạng phòng{' '}
                                <strong className="text-slate-900">"{categoryToDelete.name}"</strong> không?
                            </p>

                            {categoryToDelete.total_rooms_count > 0 && (
                                <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl text-xs space-y-1">
                                    <div className="font-bold flex items-center gap-1.5">
                                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                        <span>Cảnh báo an toàn:</span>
                                    </div>
                                    <p>
                                        Hạng phòng này hiện đang có{' '}
                                        <strong>{categoryToDelete.total_rooms_count} phòng thực tế</strong> liên kết. Bạn cần chuyển hoặc xóa các phòng thực tế trước khi có thể xóa hạng phòng này.
                                    </p>
                                </div>
                            )}

                            <div className="pt-2 flex items-center justify-end gap-3">
                                <button
                                    type="button"
                                    onClick={() => setIsDeleteModalOpen(false)}
                                    disabled={deleteLoading}
                                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
                                >
                                    Hủy bỏ
                                </button>
                                <button
                                    type="button"
                                    onClick={handleConfirmDelete}
                                    disabled={deleteLoading || categoryToDelete.total_rooms_count > 0}
                                    className="inline-flex items-center gap-1.5 px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-md shadow-rose-600/30 transition disabled:opacity-40"
                                >
                                    {deleteLoading ? (
                                        <>
                                            <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                                            <span>Đang xóa...</span>
                                        </>
                                    ) : (
                                        <>
                                            <Trash2 className="w-3.5 h-3.5" />
                                            <span>Xác Nhận Xóa</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
