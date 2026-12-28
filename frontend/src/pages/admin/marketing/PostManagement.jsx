import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';
import {
    FileText,
    CheckCircle2,
    FileEdit,
    Eye,
    RotateCw,
    ExternalLink,
    Plus,
    Search,
    X,
    Inbox,
    Pencil,
    Trash2,
    Image as ImageIcon,
    PenTool,
    AlertTriangle,
    Check,
    Loader2,
    TrendingUp,
    Lightbulb,
    Sparkles
} from 'lucide-react';
import postService from '../../../services/postService';
import Pagination from '../../../components/common/Pagination';
import { AdminRefreshButton, AdminPrimaryButton } from '../../../components/admin/AdminActionButtons';

const quillFormats = [
    'header',
    'bold', 'italic', 'underline', 'strike',
    'list', 'bullet',
    'color', 'background',
    'blockquote', 'code-block',
    'link', 'image',
];

// Bảng màu sắc phân loại chuyên mục bài viết
const getCategoryBadgeStyle = (category) => {
    switch (category) {
        case 'am_thuc':
            return 'bg-amber-50 text-amber-700 border-amber-200/80';
        case 'khach_san':
            return 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
        case 'su_kien':
            return 'bg-purple-50 text-purple-700 border-purple-200/80';
        case 'du_lich':
            return 'bg-sky-50 text-sky-700 border-sky-200/80';
        case 'khuyen_mai':
            return 'bg-rose-50 text-rose-700 border-rose-200/80';
        default:
            return 'bg-slate-100 text-slate-700 border-slate-200/80';
    }
};

// Hàm chuyển đổi tiếng Việt có dấu thành slug không dấu cho SEO
function generateVietnameseSlug(text) {
    if (!text) return '';
    let slug = text.toLowerCase();
    slug = slug.replace(/đ/g, 'd');
    slug = slug.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    slug = slug.replace(/[^a-z0-9\s-]/g, '');
    slug = slug.trim().replace(/\s+/g, '-').replace(/-+/g, '-');
    return slug;
}

export default function PostManagement() {
    const [posts, setPosts] = useState([]);
    const [categories, setCategories] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all');

    // Phân trang
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);

    // Modals
    const [isFormModalOpen, setIsFormModalOpen] = useState(false);
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [selectedPost, setSelectedPost] = useState(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [alertMessage, setAlertMessage] = useState(null);
    const showToast = (type, text) => {
        setAlertMessage({ type, text });
        setTimeout(() => setAlertMessage(null), 3500);
    };

    // Form data state
    const [formData, setFormData] = useState({
        title: '',
        slug: '',
        category: 'du_lich',
        author: 'Ban Biên Tập',
        status: 'published',
        summary: '',
        content: '',
        thumbnail: null,
    });
    const [thumbnailPreview, setThumbnailPreview] = useState(null);
    const [isAutoSlug, setIsAutoSlug] = useState(true);
    const fileInputRef = useRef(null);
    const quillRef = useRef(null);
    const [isUploadingImage, setIsUploadingImage] = useState(false);

    // State Trợ lý AI viết bài chuẩn SEO
    const [aiTopic, setAiTopic] = useState('');
    const [aiTone, setAiTone] = useState('luxury');
    const [aiLength, setAiLength] = useState('medium');
    const [isGeneratingAiPost, setIsGeneratingAiPost] = useState(false);
    const [aiSeoKeywords, setAiSeoKeywords] = useState([]);

    const handleAiGeneratePost = async () => {
        const cleanTopic = aiTopic.trim() || formData.title.trim();
        if (cleanTopic.length < 4) {
            showToast('error', 'Vui lòng nhập chủ đề hoặc vài ý chính (tối thiểu 4 ký tự) để AI viết bài.');
            return;
        }
        setIsGeneratingAiPost(true);
        try {
            const res = await postService.aiGenerateArticle({
                topic: cleanTopic,
                category: formData.category,
                tone: aiTone,
                length: aiLength,
            });
            if (res?.success && res.title && res.content_html) {
                setFormData((prev) => ({
                    ...prev,
                    title: res.title,
                    slug: isAutoSlug || !prev.slug ? (res.slug || generateVietnameseSlug(res.title)) : prev.slug,
                    summary: res.summary || prev.summary,
                    content: res.content_html,
                }));
                setAiSeoKeywords(Array.isArray(res.seo_keywords) ? res.seo_keywords : []);
                showToast(
                    'success',
                    `${res.engine === 'gemini' ? 'AI Gemini' : 'AI'} đã soạn xong bài viết chuẩn SEO — bạn có thể chỉnh sửa trực tiếp bên dưới!`
                );
            } else {
                showToast('error', res?.message || 'Không thể tạo bài viết bằng AI.');
            }
        } finally {
            setIsGeneratingAiPost(false);
        }
    };

    // =========================================================================
    // CUSTOM IMAGE HANDLER CHO REACT-QUILL (Tránh lưu ảnh Base64 vào Database)
    // =========================================================================
    const imageHandler = useCallback(() => {
        // 1. Mở hộp thoại chọn file gốc của trình duyệt
        const input = document.createElement('input');
        input.setAttribute('type', 'file');
        input.setAttribute('accept', 'image/png, image/jpeg, image/jpg, image/webp, image/gif');
        input.click();

        input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return;

            // Kiểm tra dung lượng ảnh (tối đa 10MB)
            if (file.size > 10 * 1024 * 1024) {
                showToast('error', 'Dung lượng ảnh vượt quá giới hạn 10MB. Vui lòng chọn ảnh nhỏ hơn.');
                return;
            }

            try {
                setIsUploadingImage(true);
                // 2. Gửi API POST /api/upload-image/ với key là "image"
                const res = await postService.uploadContentImage(file);

                if (res.success && res.url) {
                    // 3. Lấy đối tượng Quill editor từ quillRef
                    const quill = quillRef.current?.getEditor();
                    if (quill) {
                        // Xác định vị trí con trỏ chuột hiện tại
                        const range = quill.getSelection(true);
                        const index = range ? range.index : quill.getLength();

                        // 4. Chèn URL tuyệt đối vào đúng vị trí con trỏ chuột
                        quill.insertEmbed(index, 'image', res.url);

                        // Di chuyển con trỏ ra sau bức ảnh vừa chèn
                        quill.setSelection(index + 1);
                    }
                } else {
                    showToast('error', res.message || 'Tải ảnh lên máy chủ thất bại.');
                }
            } catch (error) {
                console.error('Lỗi khi tải ảnh vào bài viết:', error);
                showToast('error', 'Có lỗi xảy ra khi kết nối máy chủ để tải ảnh lên.');
            } finally {
                setIsUploadingImage(false);
            }
        };
    }, []);

    // Cấu hình Toolbar cho ReactQuill gắn custom imageHandler
    const quillModules = useMemo(() => ({
        toolbar: {
            container: [
                [{ header: [1, 2, 3, false] }],
                ['bold', 'italic', 'underline', 'strike'],
                [{ list: 'ordered' }, { list: 'bullet' }],
                [{ color: [] }, { background: [] }],
                ['blockquote', 'code-block'],
                ['link', 'image'],
                ['clean'],
            ],
            handlers: {
                image: imageHandler,
            },
        },
    }), [imageHandler]);

    // 1. Tải danh sách bài viết & chuyên mục
    const fetchPosts = async (silent = false) => {
        if (!silent) setIsLoading(true);
        const params = { all: 1 };
        if (searchTerm) params.q = searchTerm;
        if (categoryFilter !== 'all') params.category = categoryFilter;
        if (statusFilter !== 'all') params.status = statusFilter;

        const res = await postService.getPosts(params);
        if (res.success) {
            setPosts(res.posts || []);
        }
        if (!silent) setIsLoading(false);
    };

    const fetchCategories = async () => {
        const res = await postService.getCategories();
        if (res.success && res.categories) {
            setCategories(res.categories);
        }
    };

    useEffect(() => {
        fetchCategories();
    }, []);

    useEffect(() => {
        fetchPosts();
    }, [categoryFilter, statusFilter]);

    const handleSearchSubmit = (e) => {
        e.preventDefault();
        fetchPosts();
    };

    // 2. Mở form thêm mới
    const handleOpenCreate = () => {
        setSelectedPost(null);
        setFormData({
            title: '',
            slug: '',
            category: categories.length > 0 ? categories[0].value : 'du_lich',
            author: 'Ban Biên Tập',
            status: 'published',
            summary: '',
            content: '',
            thumbnail: null,
        });
        setThumbnailPreview(null);
        setIsAutoSlug(true);
        setAiTopic('');
        setAiSeoKeywords([]);
        setIsFormModalOpen(true);
    };

    // 3. Mở form chỉnh sửa
    const handleOpenEdit = async (post) => {
        setSelectedPost(post);
        // Tải chi tiết bài viết (đầy đủ nội dung content)
        const res = await postService.getPostDetail(post.id);
        const detail = res.success && res.post ? res.post : post;

        setFormData({
            title: detail.title || '',
            slug: detail.slug || '',
            category: detail.category || 'du_lich',
            author: detail.author || 'Ban Biên Tập',
            status: detail.status || 'published',
            summary: detail.summary || '',
            content: detail.content || '',
            thumbnail: null,
        });
        setThumbnailPreview(detail.thumbnail_url || detail.thumbnail || null);
        setIsAutoSlug(false);
        setAiTopic(detail.title || '');
        setAiSeoKeywords([]);
        setIsFormModalOpen(true);
    };

    // 4. Mở modal xác nhận xóa
    const handleOpenDelete = (post) => {
        setSelectedPost(post);
        setIsDeleteModalOpen(true);
    };

    // 5. Thay đổi tiêu đề -> Tự động sinh Slug nếu isAutoSlug = true
    const handleTitleChange = (e) => {
        const titleVal = e.target.value;
        setFormData((prev) => ({
            ...prev,
            title: titleVal,
            slug: isAutoSlug ? generateVietnameseSlug(titleVal) : prev.slug,
        }));
    };

    // 6. Xử lý tải ảnh preview
    const handleThumbnailChange = (e) => {
        const file = e.target.files[0];
        if (file) {
            setFormData((prev) => ({ ...prev, thumbnail: file }));
            setThumbnailPreview(URL.createObjectURL(file));
        }
    };

    const handleRemoveThumbnail = () => {
        setFormData((prev) => ({ ...prev, thumbnail: null }));
        setThumbnailPreview(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    // 7. Submit Form Thêm / Sửa
    const handleSubmitForm = async (e) => {
        e.preventDefault();
        if (!formData.title.trim()) {
            showToast('error', 'Vui lòng nhập tiêu đề bài viết.');
            return;
        }

        setIsSubmitting(true);
        const postData = new FormData();
        postData.append('title', formData.title.trim());
        postData.append('slug', (formData.slug || generateVietnameseSlug(formData.title)).trim());
        postData.append('category', formData.category);
        postData.append('author', formData.author.trim() || 'Ban Biên Tập');
        postData.append('status', formData.status);
        postData.append('summary', formData.summary.trim());
        postData.append('content', formData.content || '');

        if (formData.thumbnail instanceof File) {
            postData.append('thumbnail', formData.thumbnail);
        }

        let res;
        if (selectedPost) {
            res = await postService.updatePost(selectedPost.id, postData);
        } else {
            res = await postService.createPost(postData);
        }
        setIsSubmitting(false);

        if (res.success) {
            setIsFormModalOpen(false);
            if (selectedPost && res.post) {
                setPosts((prev) => prev.map((p) => (p.id === selectedPost.id ? res.post : p)));
            }
            setAlertMessage({
                type: 'success',
                text: selectedPost
                    ? `Đã cập nhật bài viết "${formData.title}" thành công!`
                    : `Tạo bài viết mới "${formData.title}" thành công!`,
            });
            fetchPosts(true);
            setTimeout(() => setAlertMessage(null), 3500);
        } else {
            setAlertMessage({
                type: 'error',
                text: res.message || 'Thao tác bài viết thất bại. Vui lòng thử lại.',
            });
            setTimeout(() => setAlertMessage(null), 4000);
        }
    };

    // 8. Xác nhận xóa bài viết
    const handleConfirmDelete = async () => {
        if (!selectedPost) return;
        setIsSubmitting(true);
        const res = await postService.deletePost(selectedPost.id);
        setIsSubmitting(false);
        setIsDeleteModalOpen(false);

        if (res.success) {
            const delId = selectedPost.id;
            setPosts((prev) => prev.filter((p) => p.id !== delId));
            setAlertMessage({
                type: 'success',
                text: `Đã xóa bài viết "${selectedPost.title}" khỏi hệ thống!`,
            });
            fetchPosts(true);
            setTimeout(() => setAlertMessage(null), 3500);
        } else {
            setAlertMessage({
                type: 'error',
                text: res.message || 'Không thể xóa bài viết.',
            });
            setTimeout(() => setAlertMessage(null), 3500);
        }
    };

    // Thống kê nhanh
    const totalPosts = posts.length;
    const publishedCount = posts.filter((p) => p.status === 'published').length;
    const draftCount = posts.filter((p) => p.status === 'draft').length;
    const totalViews = posts.reduce((sum, p) => sum + (p.view_count || 0), 0);

    // Lọc danh sách bài viết thời gian thực
    const filteredPosts = useMemo(() => {
        return posts.filter((p) => {
            const query = searchTerm.toLowerCase().trim();
            const matchesSearch = !query ||
                (p.title && p.title.toLowerCase().includes(query)) ||
                (p.author && p.author.toLowerCase().includes(query)) ||
                (p.summary && p.summary.toLowerCase().includes(query));
            const matchesCategory = categoryFilter === 'all' || p.category === categoryFilter;
            const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
            return matchesSearch && matchesCategory && matchesStatus;
        });
    }, [posts, searchTerm, categoryFilter, statusFilter]);

    // Reset về trang 1 khi thay đổi bộ lọc hoặc từ khóa tìm kiếm
    useEffect(() => {
        setCurrentPage(1);
    }, [searchTerm, categoryFilter, statusFilter]);

    const totalPages = Math.ceil(filteredPosts.length / pageSize) || 1;
    const safePage = Math.min(Math.max(currentPage, 1), totalPages);

    const paginatedPosts = useMemo(() => {
        const start = (safePage - 1) * pageSize;
        return filteredPosts.slice(start, start + pageSize);
    }, [filteredPosts, safePage, pageSize]);

    const formatDate = (dateStr) => {
        if (!dateStr) return '—';
        try {
            return new Date(dateStr).toLocaleDateString('vi-VN', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
            });
        } catch {
            return dateStr;
        }
    };

    return (
        <div className="space-y-4">
            {/* Header Banner & Quick Actions */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white px-4 py-3.5 sm:px-5 sm:py-4 rounded-2xl border border-slate-200/80 shadow-xs">
                <div className="min-w-0">
                    <h1 className="text-lg sm:text-xl font-sans font-bold text-slate-900 tracking-tight">
                        Quản Lý Tin Tức & Bài Viết
                    </h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Biên soạn các cẩm nang du lịch, ẩm thực, thông báo sự kiện và các gói khuyến mãi đặc quyền cho khách sạn.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <AdminRefreshButton
                        onClick={fetchPosts}
                        isLoading={isLoading}
                        title="Làm mới danh sách bài viết"
                    />
                    <a
                        href="/news"
                        target="_blank"
                        rel="noreferrer"
                        className="h-9 px-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                        title="Xem trang tin tức ngoài website"
                    >
                        <ExternalLink className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span className="hidden sm:inline">Xem Trang Khách</span>
                    </a>
                    <AdminPrimaryButton onClick={handleOpenCreate}>
                        Viết Bài Mới
                    </AdminPrimaryButton>
                </div>
            </div>

            {/* Alert Message Toast - Luôn hiển thị trên cùng (z-[99999]) */}
            {alertMessage && (
                <div
                    className={`fixed top-5 right-5 z-[99999] max-w-md p-4 rounded-2xl border text-xs font-semibold flex items-center justify-between shadow-2xl transition-all animate-fadeIn ${
                        alertMessage.type === 'success'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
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
                        type="button"
                        onClick={() => setAlertMessage(null)}
                        className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer ml-4"
                    >
                        <X className="w-3.5 h-3.5" />
                    </button>
                </div>
            )}

            {/* Metric KPI Cards Compact */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white rounded-xl p-3.5 border border-slate-200/80 shadow-xs flex items-center justify-between">
                    <div>
                        <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider block">Tổng bài viết</span>
                        <div className="text-xl font-black text-slate-900 tabular-nums mt-0.5">{totalPosts}</div>
                        <span className="text-[11px] text-slate-400">Bản tin & Cẩm nang</span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                    </div>
                </div>

                <div className="bg-white rounded-xl p-3.5 border border-slate-200/80 shadow-xs flex items-center justify-between">
                    <div>
                        <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider block">Đang hiển thị</span>
                        <div className="text-xl font-black text-emerald-600 tabular-nums mt-0.5">{publishedCount}</div>
                        <span className="text-[11px] text-emerald-700/80">Xem công khai</span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                    </div>
                </div>

                <div className="bg-white rounded-xl p-3.5 border border-slate-200/80 shadow-xs flex items-center justify-between">
                    <div>
                        <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider block">Bản nháp</span>
                        <div className="text-xl font-black text-amber-600 tabular-nums mt-0.5">{draftCount}</div>
                        <span className="text-[11px] text-amber-700/80">Đang biên tập</span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                        <FileEdit className="w-4 h-4" />
                    </div>
                </div>

                <div className="bg-white rounded-xl p-3.5 border border-slate-200/80 shadow-xs flex items-center justify-between">
                    <div>
                        <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider block">Lượt đọc tin</span>
                        <div className="text-xl font-black text-purple-600 tabular-nums mt-0.5">{totalViews.toLocaleString('vi-VN')}</div>
                        <span className="text-[11px] text-purple-700/80">Tổng tương tác</span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                        <TrendingUp className="w-4 h-4" />
                    </div>
                </div>
            </div>

            {/* Bộ lọc & Tìm kiếm */}
            <div className="bg-white rounded-xl p-3 border border-slate-200 shadow-xs">
                <form onSubmit={handleSearchSubmit} className="flex flex-col md:flex-row items-center justify-between gap-2.5">
                    <div className="relative w-full md:w-80">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                            type="text"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder="Tìm kiếm theo tiêu đề, tác giả..."
                            className="w-full h-9 pl-8 pr-8 bg-slate-50/70 hover:bg-slate-100/80 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-lg text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition"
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

                    <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto pb-0.5 md:pb-0">
                        <select
                            value={categoryFilter}
                            onChange={(e) => setCategoryFilter(e.target.value)}
                            className="h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 cursor-pointer"
                        >
                            <option value="all">Tất cả Chuyên mục</option>
                            {categories.map((c) => (
                                <option key={c.value} value={c.value}>
                                    {c.label}
                                </option>
                            ))}
                        </select>

                        <select
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                            className="h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 cursor-pointer"
                        >
                            <option value="all">Tất cả Trạng thái</option>
                            <option value="published">Hiển thị</option>
                            <option value="draft">Bản nháp</option>
                        </select>

                        {(searchTerm || categoryFilter !== 'all' || statusFilter !== 'all') && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearchTerm('');
                                    setCategoryFilter('all');
                                    setStatusFilter('all');
                                    fetchPosts();
                                }}
                                className="h-9 px-2.5 text-xs font-bold text-slate-500 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 rounded-lg transition cursor-pointer shrink-0 flex items-center gap-1"
                            >
                                <X className="w-3 h-3" />
                                <span>Đặt lại</span>
                            </button>
                        )}
                    </div>
                </form>
            </div>

            {/* BẢNG DANH SÁCH BÀI VIẾT COMPACT 5 CỘT (KHÔNG TRÀN NGANG) */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                <th className="py-2.5 px-3 w-[44%] min-w-[320px]">Bài viết & Tóm tắt</th>
                                <th className="py-2.5 px-3 whitespace-nowrap">Chuyên mục</th>
                                <th className="py-2.5 px-3 whitespace-nowrap">Tác giả / Ngày đăng</th>
                                <th className="py-2.5 px-3 whitespace-nowrap text-center">Trạng thái & Lượt xem</th>
                                <th className="py-2.5 px-3 text-right whitespace-nowrap">Thao tác</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                            {isLoading ? (
                                <tr>
                                    <td colSpan={5} className="py-10 text-center text-slate-500 font-medium">
                                        <Loader2 className="w-6 h-6 text-blue-600 animate-spin mx-auto mb-2" />
                                        <span>Đang tải dữ liệu bài viết...</span>
                                    </td>
                                </tr>
                            ) : filteredPosts.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="py-10 text-center text-slate-500 font-medium">
                                        <div className="w-11 h-11 bg-slate-50 border border-slate-200/80 rounded-xl flex items-center justify-center mx-auto mb-2 text-slate-400">
                                            <Inbox className="w-5 h-5" />
                                        </div>
                                        <span>Không tìm thấy bài viết nào phù hợp.</span>
                                    </td>
                                </tr>
                            ) : (
                                paginatedPosts.map((post) => (
                                    <tr key={post.id} className="hover:bg-slate-50/60 transition group">
                                        {/* 1. Ảnh + Tiêu đề & Tóm tắt */}
                                        <td className="py-3 px-3 w-[44%] min-w-[320px] max-w-[440px]">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className="w-12 h-9 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                                                    {post.thumbnail_url ? (
                                                        <img
                                                            src={post.thumbnail_url}
                                                            alt={post.title}
                                                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                                                        />
                                                    ) : (
                                                        <ImageIcon className="w-4 h-4 text-slate-400" />
                                                    )}
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <h3
                                                        className="font-bold text-[13px] text-slate-900 line-clamp-1 group-hover:text-blue-600 transition cursor-default"
                                                        title={post.title}
                                                    >
                                                        {post.title}
                                                    </h3>
                                                    <p
                                                        className="text-[11px] text-slate-400 line-clamp-1 mt-0.5 cursor-default"
                                                        title={post.summary || `/${post.slug}`}
                                                    >
                                                        {post.summary || `/${post.slug}`}
                                                    </p>
                                                </div>
                                            </div>
                                        </td>

                                        {/* 2. Chuyên mục */}
                                        <td className="py-3 px-3 whitespace-nowrap">
                                            <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${getCategoryBadgeStyle(post.category)}`}>
                                                {post.category_display || post.category}
                                            </span>
                                        </td>

                                        {/* 3. Tác giả + Ngày đăng */}
                                        <td className="py-3 px-3 whitespace-nowrap">
                                            <div className="font-semibold text-slate-700 flex items-center gap-1">
                                                <PenTool className="w-3 h-3 text-slate-400 shrink-0" />
                                                <span>{post.author || 'Ban Biên Tập'}</span>
                                            </div>
                                            <div className="text-[10.5px] text-slate-400 font-mono mt-0.5 tabular-nums">
                                                {formatDate(post.created_at)}
                                            </div>
                                        </td>

                                        {/* 4. Trạng thái & Lượt xem */}
                                        <td className="py-3 px-3 whitespace-nowrap text-center">
                                            <div className="flex flex-col items-center justify-center gap-1">
                                                {post.status === 'published' ? (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                                        <span>Hiển thị</span>
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                                                        <span>Bản nháp</span>
                                                    </span>
                                                )}
                                                <span
                                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 font-mono tabular-nums"
                                                    title={`${(post.view_count || 0).toLocaleString('vi-VN')} lượt xem`}
                                                >
                                                    <Eye className="w-3 h-3 text-slate-400" />
                                                    <span>{(post.view_count || 0).toLocaleString('vi-VN')}</span>
                                                </span>
                                            </div>
                                        </td>

                                        {/* 5. Thao tác */}
                                        <td className="py-3 px-3 text-right whitespace-nowrap">
                                            <div className="flex items-center justify-end gap-1.5">
                                                {post.status === 'published' && (
                                                    <a
                                                        href={`/news/${post.slug}`}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="w-8 h-8 rounded-lg bg-white text-slate-400 border border-slate-200 hover:text-blue-600 hover:bg-blue-50 hover:border-blue-200 transition inline-flex items-center justify-center cursor-pointer"
                                                        title="Xem chi tiết"
                                                        aria-label="Xem chi tiết bài viết"
                                                    >
                                                        <Eye className="w-3.5 h-3.5" />
                                                    </a>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenEdit(post)}
                                                    className="w-8 h-8 rounded-lg bg-white text-slate-400 border border-slate-200 hover:text-blue-600 hover:bg-blue-50 hover:border-blue-200 transition inline-flex items-center justify-center cursor-pointer"
                                                    title="Chỉnh sửa"
                                                    aria-label="Chỉnh sửa bài viết"
                                                >
                                                    <Pencil className="w-3.5 h-3.5" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenDelete(post)}
                                                    className="w-8 h-8 rounded-lg bg-white text-slate-400 border border-slate-200 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition inline-flex items-center justify-center cursor-pointer"
                                                    title="Xóa"
                                                    aria-label="Xóa bài viết"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                {/* B. MOBILE CARD VIEW (< md) */}
                <div className="block md:hidden divide-y divide-slate-100">
                    {isLoading ? (
                        <div className="py-12 text-center text-slate-500 font-medium">
                            <Loader2 className="w-6 h-6 text-blue-600 border-t-transparent animate-spin mx-auto mb-2" />
                            <span>Đang tải dữ liệu bài viết...</span>
                        </div>
                    ) : filteredPosts.length === 0 ? (
                        <div className="py-12 text-center text-slate-500 font-medium">
                            <div className="w-10 h-10 bg-slate-50 border border-slate-200/80 rounded-2xl flex items-center justify-center mx-auto mb-2 text-slate-400">
                                <Inbox className="w-5 h-5" />
                            </div>
                            <span>Không tìm thấy bài viết nào phù hợp.</span>
                        </div>
                    ) : (
                        paginatedPosts.map((post) => (
                            <div key={post.id} className="p-3.5 space-y-2.5 hover:bg-slate-50/50 transition">
                                <div className="flex items-start gap-3">
                                    <div className="w-16 h-12 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                                        {post.thumbnail_url ? (
                                            <img
                                                src={post.thumbnail_url}
                                                alt={post.title}
                                                className="w-full h-full object-cover"
                                            />
                                        ) : (
                                            <ImageIcon className="w-5 h-5 text-slate-400" />
                                        )}
                                    </div>

                                    <div className="flex-1 min-w-0 space-y-1">
                                        <div className="flex items-start justify-between gap-1.5">
                                            <h4 className="font-bold text-xs text-slate-900 line-clamp-2 leading-snug">
                                                {post.title}
                                            </h4>
                                            {post.status === 'published' ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                                    <span>Hiển thị</span>
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                                                    <span>Bản nháp</span>
                                                </span>
                                            )}
                                        </div>

                                        <div className="flex items-center gap-2 text-[10px] text-slate-400 flex-wrap">
                                            <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${getCategoryBadgeStyle(post.category)}`}>
                                                {post.category_display || post.category}
                                            </span>
                                            <span className="inline-flex items-center gap-1 font-mono">
                                                <Eye className="w-3 h-3 text-slate-400" />
                                                <span>{post.view_count || 0}</span>
                                            </span>
                                            <span>• {formatDate(post.created_at)}</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100">
                                    <span className="text-[10px] text-slate-400 truncate max-w-[150px] flex items-center gap-1">
                                        <PenTool className="w-3 h-3 text-slate-400" />
                                        <span>{post.author || 'Ban Biên Tập'}</span>
                                    </span>

                                    <div className="flex items-center gap-1.5">
                                        {post.status === 'published' && (
                                            <a
                                                href={`/news/${post.slug}`}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="p-1 px-2.5 rounded-lg bg-white text-slate-600 border border-slate-200 hover:text-blue-600 hover:bg-blue-50 hover:border-blue-200 font-semibold text-xs flex items-center gap-1 transition cursor-pointer"
                                                title="Xem chi tiết"
                                            >
                                                <Eye className="w-3.5 h-3.5" />
                                                <span>Xem</span>
                                            </a>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => handleOpenEdit(post)}
                                            className="p-1 px-2.5 rounded-lg bg-white text-slate-600 border border-slate-200 hover:text-blue-600 hover:bg-blue-50 hover:border-blue-200 font-semibold text-xs flex items-center gap-1 transition cursor-pointer"
                                            title="Chỉnh sửa"
                                        >
                                            <Pencil className="w-3.5 h-3.5" />
                                            <span>Sửa</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleOpenDelete(post)}
                                            className="p-1 px-2 rounded-lg bg-white text-slate-500 border border-slate-200 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 font-semibold text-xs flex items-center transition cursor-pointer"
                                            title="Xóa"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))
                    )}
                </div>

                {/* Phân trang (Table Footer) */}
                <Pagination
                    currentPage={safePage}
                    totalPages={totalPages}
                    totalCount={filteredPosts.length}
                    pageSize={pageSize}
                    onPageChange={(page) => setCurrentPage(page)}
                    onPageSizeChange={(newSize) => {
                        setPageSize(newSize);
                        setCurrentPage(1);
                    }}
                />
            </div>

            {/* ========================================================================= */}
            {/* MODAL THÊM / SỬA BÀI VIẾT (FORM CHIA GRID) */}
            {/* ========================================================================= */}
            {isFormModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3">
                    <div className="bg-white rounded-2xl w-full max-w-4xl shadow-2xl border border-slate-100 max-h-[88vh] flex flex-col overflow-hidden">
                        {/* Header Modal cố định */}
                        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 shrink-0 bg-white">
                            <div className="min-w-0 pr-3">
                                <span className="text-[10px] font-bold text-blue-600 uppercase tracking-wider block">
                                    {selectedPost ? 'CHỈNH SỬA BÀI VIẾT' : 'BIÊN SOẠN BÀI VIẾT MỚI'}
                                </span>
                                <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                                    {selectedPost ? `Chỉnh sửa: "${selectedPost.title}"` : 'Thêm Bài Viết Mới'}
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsFormModalOpen(false)}
                                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition cursor-pointer shrink-0"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Form */}
                        <form onSubmit={handleSubmitForm} className="flex flex-col flex-1 min-h-0">
                            <div className="p-5 space-y-4 overflow-y-auto flex-1">
                            {/* KHỐI TRỢ LÝ AI SOẠN BÀI VIẾT CHUẨN SEO */}
                            <div className="rounded-2xl border border-indigo-200/90 bg-gradient-to-br from-indigo-50/70 via-white to-sky-50/60 p-3.5 sm:p-4 space-y-3">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <div className="flex items-center gap-2">
                                        <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                                            <Sparkles className="w-4 h-4" />
                                        </div>
                                        <div>
                                            <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                                                Trợ lý AI Soạn bài viết chuẩn SEO
                                            </h4>
                                            <p className="text-[11px] text-slate-500">
                                                Nhập 1 dòng ý tưởng — AI tự sinh Tiêu đề, Slug SEO, Tóm tắt và Nội dung HTML đẹp đổ thẳng vào trình soạn thảo
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex flex-col sm:flex-row gap-2">
                                    <input
                                        type="text"
                                        value={aiTopic}
                                        disabled={isGeneratingAiPost}
                                        onChange={(e) => setAiTopic(e.target.value)}
                                        placeholder="VD: Ưu đãi lễ 30/4 giảm 20% phòng hướng biển, tặng đưa đón sân bay & bữa sáng..."
                                        className="flex-1 px-3.5 py-2 bg-white border border-indigo-200 focus:border-indigo-500 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-100 transition disabled:opacity-60"
                                    />
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        <select
                                            value={aiTone}
                                            disabled={isGeneratingAiPost}
                                            onChange={(e) => setAiTone(e.target.value)}
                                            className="px-2.5 py-2 bg-white border border-indigo-200 rounded-xl text-xs font-semibold text-slate-700 cursor-pointer focus:outline-none focus:border-indigo-500"
                                            title="Chọn giọng văn"
                                        >
                                            <option value="luxury">Sang trọng</option>
                                            <option value="promotional">Khuyến mãi</option>
                                            <option value="friendly">Gần gũi</option>
                                            <option value="editorial">Cẩm nang</option>
                                        </select>
                                        <select
                                            value={aiLength}
                                            disabled={isGeneratingAiPost}
                                            onChange={(e) => setAiLength(e.target.value)}
                                            className="px-2.5 py-2 bg-white border border-indigo-200 rounded-xl text-xs font-semibold text-slate-700 cursor-pointer focus:outline-none focus:border-indigo-500"
                                            title="Chọn độ dài bài viết"
                                        >
                                            <option value="short">Ngắn gọn</option>
                                            <option value="medium">Vừa phải</option>
                                            <option value="long">Chuyên sâu</option>
                                        </select>
                                        <button
                                            type="button"
                                            disabled={isGeneratingAiPost}
                                            onClick={handleAiGeneratePost}
                                            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-bold text-xs shadow-sm transition inline-flex items-center gap-1.5 cursor-pointer active:scale-95 disabled:opacity-60 whitespace-nowrap"
                                        >
                                            {isGeneratingAiPost ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                                <Sparkles className="w-3.5 h-3.5" />
                                            )}
                                            <span>{isGeneratingAiPost ? 'AI đang viết...' : 'AI viết bài'}</span>
                                        </button>
                                    </div>
                                </div>

                                {aiSeoKeywords.length > 0 && (
                                    <div className="flex items-center gap-1.5 flex-wrap pt-1">
                                        <span className="text-[10.5px] font-bold text-indigo-800">Từ khóa SEO gợi ý:</span>
                                        {aiSeoKeywords.map((kw, idx) => (
                                            <span
                                                key={idx}
                                                className="px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-indigo-700 text-[10.5px] font-semibold"
                                            >
                                                #{kw}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* HÀNG 1: TIÊU ĐỀ VÀ SLUG */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">
                                        Tiêu đề bài viết <span className="text-rose-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        value={formData.title}
                                        onChange={handleTitleChange}
                                        placeholder="Ví dụ: Top 5 Trải Nghiệm Nghỉ Dưỡng Thượng Lưu"
                                        className="w-full px-3.5 py-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 transition"
                                    />
                                </div>

                                <div>
                                    <div className="flex items-center justify-between mb-1">
                                        <label className="text-xs font-bold text-slate-700">
                                            Đường dẫn tĩnh (Slug SEO) <span className="text-rose-500">*</span>
                                        </label>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const auto = generateVietnameseSlug(formData.title);
                                                setFormData((prev) => ({ ...prev, slug: auto }));
                                                setIsAutoSlug(true);
                                            }}
                                            className="text-[10px] text-blue-600 hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                                        >
                                            <RotateCw className="w-3 h-3" />
                                            <span>Tạo lại theo tiêu đề</span>
                                        </button>
                                    </div>
                                    <div className="relative flex items-center">
                                        <span className="absolute left-3 text-xs text-slate-400 font-mono select-none">
                                            /news/
                                        </span>
                                        <input
                                            type="text"
                                            required
                                            value={formData.slug}
                                            onChange={(e) => {
                                                setIsAutoSlug(false);
                                                setFormData({ ...formData, slug: e.target.value });
                                            }}
                                            placeholder="top-5-trai-nghiem-nghi-duong"
                                            className="w-full pl-16 pr-3.5 py-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-xl text-xs font-mono text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 transition"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* HÀNG 2: CHUYÊN MỤC, TÁC GIẢ, TRẠNG THÁI */}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">
                                        Chuyên mục bài viết
                                    </label>
                                    <select
                                        value={formData.category}
                                        onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                                        className="w-full px-3.5 py-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 transition cursor-pointer"
                                    >
                                        {categories.map((c) => (
                                            <option key={c.value} value={c.value}>
                                                {c.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">
                                        Tác giả biên soạn
                                    </label>
                                    <input
                                        type="text"
                                        value={formData.author}
                                        onChange={(e) => setFormData({ ...formData, author: e.target.value })}
                                        placeholder="Ví dụ: Ban Biên Tập, Chef David Trần..."
                                        className="w-full px-3.5 py-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 transition"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">
                                        Trạng thái xuất bản
                                    </label>
                                    <select
                                        value={formData.status}
                                        onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                                        className="w-full px-3.5 py-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 transition cursor-pointer"
                                    >
                                        <option value="published">Hiển thị (Công khai cho khách xem)</option>
                                        <option value="draft">Bản nháp (Chỉ nội bộ xem)</option>
                                    </select>
                                </div>
                            </div>

                            {/* ẢNH BÌA: UPLOAD FILE PREVIEW */}
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                    Ảnh bìa bài viết (Thumbnail)
                                </label>
                                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 rounded-2xl bg-slate-50 border border-dashed border-slate-200">
                                    {thumbnailPreview ? (
                                        <div className="relative w-36 h-24 rounded-xl overflow-hidden border border-slate-200 bg-white shrink-0 group">
                                            <img
                                                src={thumbnailPreview}
                                                alt="Preview"
                                                className="w-full h-full object-cover"
                                            />
                                            <button
                                                type="button"
                                                onClick={handleRemoveThumbnail}
                                                className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-xs font-bold transition cursor-pointer"
                                            >
                                                Xóa ảnh
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="w-36 h-24 rounded-xl border border-slate-200 bg-white flex flex-col items-center justify-center text-slate-400 shrink-0">
                                            <ImageIcon className="w-8 h-8 text-slate-300 mb-1" />
                                            <span className="text-[10px]">Chưa có ảnh</span>
                                        </div>
                                    )}

                                    <div className="space-y-1.5 flex-1">
                                        <input
                                            ref={fileInputRef}
                                            type="file"
                                            accept="image/*"
                                            onChange={handleThumbnailChange}
                                            className="text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer"
                                        />
                                        <p className="text-[11px] text-slate-400">
                                            Hỗ trợ định dạng JPG, PNG, WEBP. Khuyến nghị tỷ lệ 16:9 (khoảng 1200x675px) để bài viết hiển thị đẹp nhất.
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* TÓM TẮT NỘI DUNG: DÙNG TEXTAREA */}
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                    Tóm tắt nội dung bài viết
                                </label>
                                <textarea
                                    rows={2}
                                    value={formData.summary}
                                    onChange={(e) => setFormData({ ...formData, summary: e.target.value })}
                                    placeholder="Tóm tắt ngắn gọn khoảng 1-2 câu để hiển thị trên danh sách bài viết và tối ưu thẻ meta SEO..."
                                    className="w-full px-3.5 py-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 transition"
                                />
                            </div>

                            {/* NỘI DUNG CHI TIẾT: SỬ DỤNG REACT-QUILL */}
                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <label className="text-xs font-bold text-slate-700">
                                        Nội dung chi tiết bài viết (Rich Text Editor)
                                    </label>
                                    <span className="text-[10px] text-slate-400 font-medium inline-flex items-center gap-1">
                                        <Lightbulb className="w-3 h-3 text-amber-500" />
                                        <span>Ảnh chèn sẽ tự động tải lên máy chủ (không dùng chuỗi Base64)</span>
                                    </span>
                                </div>
                                <div className="relative border border-slate-200 rounded-2xl overflow-hidden bg-white">
                                    {isUploadingImage && (
                                        <div className="absolute inset-0 bg-white/85 backdrop-blur-xs flex items-center justify-center gap-2 z-20 text-xs font-bold text-blue-600">
                                            <span className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></span>
                                            <span>Đang tải ảnh lên máy chủ và chèn vào bài viết...</span>
                                        </div>
                                    )}
                                    <ReactQuill
                                        ref={quillRef}
                                        theme="snow"
                                        value={formData.content}
                                        onChange={(val) => setFormData((prev) => ({ ...prev, content: val }))}
                                        modules={quillModules}
                                        formats={quillFormats}
                                        placeholder="Bắt đầu soạn thảo nội dung chi tiết bài viết, chèn ảnh, đề mục, định dạng văn bản tại đây..."
                                        className="h-72 mb-11"
                                    />
                                </div>
                            </div>

                            </div>

                            {/* Modal Actions cố định đáy */}
                            <div className="flex items-center justify-end gap-2.5 px-5 py-3 border-t border-slate-200 bg-slate-50/70 shrink-0">
                                <button
                                    type="button"
                                    disabled={isSubmitting}
                                    onClick={() => setIsFormModalOpen(false)}
                                    className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                                >
                                    Hủy bỏ
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSubmitting}
                                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                    {isSubmitting ? (
                                        <>
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                            <span>Đang lưu...</span>
                                        </>
                                    ) : (
                                        <>
                                            <Check className="w-4 h-4" />
                                            <span>{selectedPost ? 'Lưu Thay Đổi' : 'Đăng Bài Viết'}</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ========================================================================= */}
            {/* MODAL XÁC NHẬN XÓA BÀI VIẾT */}
            {/* ========================================================================= */}
            {isDeleteModalOpen && selectedPost && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-fadeIn"
                    onClick={(e) => { if (e.target === e.currentTarget) setIsDeleteModalOpen(false); }}
                >
                    <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-slate-100 space-y-4 animate-scaleUp">
                        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 border border-rose-100 flex items-center justify-center mx-auto">
                            <Trash2 className="w-7 h-7" />
                        </div>
                        <div className="text-center space-y-1">
                            <h3 className="text-base font-bold text-slate-900">
                                Xác nhận xóa bài viết?
                            </h3>
                            <p className="text-xs text-slate-500 leading-relaxed">
                                Bạn có chắc chắn muốn xóa bài viết{' '}
                                <strong className="text-slate-900">"{selectedPost.title}"</strong>? Thao tác này không thể hoàn tác.
                            </p>
                        </div>
                        <div className="flex items-center gap-3 pt-2">
                            <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={() => setIsDeleteModalOpen(false)}
                                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                            >
                                Hủy bỏ
                            </button>
                            <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={handleConfirmDelete}
                                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 active:scale-95 text-white text-xs font-bold rounded-xl shadow-md shadow-rose-600/30 transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                                {isSubmitting ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                    <span>Xóa vĩnh viễn</span>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
