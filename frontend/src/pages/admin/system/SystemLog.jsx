import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from '../../../store/authStore';
import { auditLogService } from '../../../services/auditLogService';
import { AdminRefreshButton } from '../../../components/admin/AdminActionButtons';
import { resolveMediaUrl } from '../../../utils/mediaUrl';
import {
  ShieldAlert,
  Search,
  RefreshCw,
  Clock,
  Layers,
  FileText,
  AlertCircle,
  PlusCircle,
  Pencil,
  Trash2,
  LogIn,
  LogOut,
  Download,
  Mail,
  Info,
  X,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';

// Ánh xạ mã vai trò sang tên tiếng Việt thuần nghĩa
const ROLE_DISPLAY_MAP = {
  ADMIN: 'Quản trị viên Hệ thống',
  OWNER: 'Chủ khách sạn',
  MANAGER: 'Quản lý Khách sạn',
  CASHIER: 'Thu ngân / Kế toán',
  RECEPTIONIST: 'Lễ tân',
  HOUSEKEEPER: 'Nhân viên Buồng phòng',
  SERVICE_STAFF: 'Nhân viên Dịch vụ',
  TECHNICIAN: 'Kỹ thuật viên',
};

// Ánh xạ phân hệ sang tên tiếng Việt (không để lộ nhãn thô OTHER)
const MODULE_DISPLAY_MAP = {
  BOOKING: 'Đặt phòng',
  INVOICE: 'Hóa đơn & Thu ngân',
  USER: 'Nhân sự & Người dùng',
  ROOM: 'Buồng phòng',
  SERVICE: 'Dịch vụ',
  PROMOTION: 'Khuyến mãi',
  SYSTEM: 'Cài đặt Hệ thống',
  REVIEW: 'Đánh giá',
  OTHER: 'Khác',
};

// Trích 2 chữ cái đầu từ tên hiển thị thật (từ đầu + từ cuối): "Quản Trị Hệ Thống" -> "QT", "Đỗ Minh An" -> "DA"
const getDisplayInitials = (name) => {
  if (!name || typeof name !== 'string') return 'HT';
  const cleaned = name.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'HT';
  const parts = cleaned.split(' ');
  const raw =
    parts.length === 1
      ? parts[0].slice(0, 2)
      : `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`;
  return raw
    .toUpperCase()
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
};

// Bảng màu Avatar pastel nhẹ đồng bộ theo vai trò ở trang Quản Lý Nhân Sự
const getRoleAvatarStyle = (role) => {
  switch ((role || '').toLowerCase()) {
    case 'admin':
      return 'bg-purple-50 text-purple-700 border-purple-200';
    case 'owner':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'manager':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'receptionist':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'cashier':
      return 'bg-cyan-50 text-cyan-700 border-cyan-200';
    case 'housekeeper':
      return 'bg-orange-50 text-orange-700 border-orange-200';
    case 'service_staff':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'technician':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
};

// Chuẩn hóa tiền tệ trong mô tả log cũ (vd: "4,318,500 VND" -> "4.318.500 đ", "0 VND" -> "0 đ")
const normalizeLogDescription = (text) => {
  if (!text) return '';
  return String(text)
    .replace(/([+-]?\d{1,3}(?:,\d{3})+)\s*(?:VND|VNĐ|₫|đ)/gi, (_, num) => `${num.replace(/,/g, '.')} đ`)
    .replace(/([+-]?\d+)\s*(?:VND|VNĐ)/gi, (_, num) => `${Number(num).toLocaleString('vi-VN')} đ`);
};

// Lược bỏ chú thích tiếng Anh thừa trong ngoặc của vai trò (vd: "Chủ Khách Sạn (Owner)" -> "Chủ Khách Sạn")
const formatRoleSubtitle = (roleCode, roleDisplay) => {
  if (roleDisplay) {
    return String(roleDisplay).replace(/\s*\([A-Za-z0-9\s/&.-]+\)\s*$/, '').trim() || roleDisplay;
  }
  const code = (roleCode || '').toUpperCase();
  return ROLE_DISPLAY_MAP[code] || 'Hệ thống';
};

// Ánh xạ phân hệ hiển thị (xử lý cả bản ghi cũ module='OTHER' thuộc về Đánh giá)
const resolveModuleLabel = (moduleCode, moduleDisplay, description) => {
  const code = (moduleCode || '').toUpperCase().trim();
  const desc = (description || '').toLowerCase();
  if (code === 'REVIEW' || (code === 'OTHER' && desc.includes('đánh giá'))) {
    return 'Đánh giá';
  }
  if (moduleDisplay && String(moduleDisplay).toUpperCase() !== 'OTHER') {
    return moduleDisplay;
  }
  return MODULE_DISPLAY_MAP[code] || 'Khác';
};

const LogActorAvatar = ({ avatar, displayName, role }) => {
  const [imgError, setImgError] = useState(false);
  const avatarUrl = resolveMediaUrl(avatar, null);

  if (avatarUrl && !imgError) {
    return (
      <img
        src={avatarUrl}
        alt={displayName}
        onError={() => setImgError(true)}
        className="w-8 h-8 rounded-full object-cover border border-slate-200 bg-white shrink-0"
      />
    );
  }

  return (
    <div
      className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold border shrink-0 select-none ${getRoleAvatarStyle(role)}`}
    >
      {getDisplayInitials(displayName)}
    </div>
  );
};

export default function SystemLog() {
  const { user: currentUser } = useAuth();

  // State danh sách log, phân trang và trạng thái
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // State các bộ lọc
  const [searchTerm, setSearchTerm] = useState('');
  const [dateRange, setDateRange] = useState(''); // '' | 'today' | '7days' | '30days'
  const [selectedRole, setSelectedRole] = useState('');
  const [selectedModule, setSelectedModule] = useState('');
  const [selectedAction, setSelectedAction] = useState('');

  // Chuẩn hóa role của người đăng nhập hiện tại
  const currentRole = useMemo(() => {
    if (currentUser?.is_superuser) return 'ADMIN';
    return (currentUser?.role || '').toUpperCase();
  }, [currentUser]);

  const currentRoleDisplay = ROLE_DISPLAY_MAP[currentRole] || currentRole || 'Quản trị viên';

  // Kiểm tra phân quyền truy cập: Chỉ ADMIN, OWNER, MANAGER mới có quyền xem Audit Log
  const hasAccess = useMemo(() => {
    return Boolean(currentUser?.is_superuser || ['ADMIN', 'OWNER', 'MANAGER'].includes(currentRole));
  }, [currentUser, currentRole]);

  // Hàm tải dữ liệu log từ Backend
  const fetchLogs = useCallback(async () => {
    if (!hasAccess) return;
    setLoading(true);
    setErrorMsg(null);

    try {
      const params = {
        page: page,
        page_size: pageSize,
      };
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (dateRange) params.date_range = dateRange;
      if (selectedRole) params.role = selectedRole;
      if (selectedModule) params.module = selectedModule;
      if (selectedAction) params.action = selectedAction;

      const res = await auditLogService.getLogs(params);
      if (res && Array.isArray(res.results)) {
        setLogs(res.results);
        setTotalCount(res.count || res.results.length);
      } else if (Array.isArray(res)) {
        setLogs(res);
        setTotalCount(res.length);
      } else {
        setLogs([]);
        setTotalCount(0);
      }
    } catch (err) {
      if (err.response?.status === 403) {
        setErrorMsg('Bạn không có thẩm quyền truy cập Nhật ký kiểm toán hệ thống.');
      } else {
        setErrorMsg('Không thể tải dữ liệu nhật ký. Vui lòng kiểm tra lại kết nối!');
      }
    } finally {
      setLoading(false);
    }
  }, [hasAccess, page, pageSize, searchTerm, dateRange, selectedRole, selectedModule, selectedAction]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  // Xử lý đổi trang
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize) || 1);
  const fromIndex = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const toIndex = Math.min(page * pageSize, totalCount);

  // Tính dải số trang hiển thị (hỗ trợ dấu ...)
  const paginationRange = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const delta = 1;
    const range = [];
    for (
      let i = Math.max(2, page - delta);
      i <= Math.min(totalPages - 1, page + delta);
      i++
    ) {
      range.push(i);
    }

    if (page - delta > 2) {
      range.unshift('...');
    }
    if (page + delta < totalPages - 1) {
      range.push('...');
    }

    range.unshift(1);
    range.push(totalPages);
    return range;
  }, [page, totalPages]);

  // Render Badge Hành động thuần Việt & icon đúng ngữ nghĩa
  const renderActionBadge = (action) => {
    const act = (action || '').toUpperCase();
    switch (act) {
      case 'CREATE':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
            <PlusCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            Tạo mới
          </span>
        );
      case 'UPDATE':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">
            <Pencil className="w-3 h-3 text-blue-600 shrink-0" />
            Cập nhật
          </span>
        );
      case 'DELETE':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
            <Trash2 className="w-3 h-3 text-rose-600 shrink-0" />
            Xóa
          </span>
        );
      case 'LOGIN':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
            <LogIn className="w-3 h-3 text-slate-500 shrink-0" />
            Đăng nhập
          </span>
        );
      case 'LOGOUT':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
            <LogOut className="w-3 h-3 text-slate-500 shrink-0" />
            Đăng xuất
          </span>
        );
      case 'EXPORT':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap">
            <Download className="w-3 h-3 text-indigo-600 shrink-0" />
            Xuất dữ liệu
          </span>
        );
      case 'SEND_EMAIL':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200 whitespace-nowrap">
            <Mail className="w-3 h-3 text-sky-600 shrink-0" />
            Gửi email
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
            <Info className="w-3 h-3 text-slate-500 shrink-0" />
            Khác
          </span>
        );
    }
  };

  // Render Module Badge
  const renderModuleBadge = (module, moduleDisplay, description) => {
    const label = resolveModuleLabel(module, moduleDisplay, description);
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-100 whitespace-nowrap">
        <Layers className="w-3 h-3 text-blue-500 shrink-0" />
        {label}
      </span>
    );
  };

  // Định dạng ngày giờ chuẩn Việt Nam
  const formatDateTime = (isoString) => {
    if (!isoString) return '--';
    const date = new Date(isoString);
    return date.toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  // Màn hình 403 Forbidden nếu không đủ cấp bậc
  if (!hasAccess) {
    return (
      <div className="min-h-[420px] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-sm border border-rose-100 p-8 text-center">
          <div className="w-16 h-16 bg-rose-50 text-rose-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold text-slate-800 mb-2">Truy cập bị từ chối (403)</h2>
          <p className="text-sm text-slate-500 leading-relaxed">
            Bạn không có thẩm quyền truy cập Nhật ký thao tác hệ thống (Separation of Duties). Chỉ Admin IT, Chủ khách sạn (Owner) và Quản lý (Manager) mới có thể xem trang này.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white px-4 py-3.5 sm:px-5 sm:py-4 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-sans font-bold text-slate-900 tracking-tight">
            Nhật Ký Thao Tác Hệ Thống
          </h1>
          <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5 flex-wrap">
            <span>Theo dõi lịch sử thao tác và phân tách trách nhiệm — Vai trò hiện tại:</span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-100">
              {currentRoleDisplay}
            </span>
          </p>
        </div>

        <AdminRefreshButton
          onClick={() => {
            setPage(1);
            fetchLogs();
          }}
          isLoading={loading}
          title="Làm mới nhật ký hệ thống"
        />
      </div>

      {/* Thông báo lỗi nếu có */}
      {errorMsg && (
        <div className="flex items-center gap-3 p-4 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Bộ Lọc Thông Minh Compact 1 Hàng (Tìm kiếm + Thời gian + Chức vụ + Phân hệ + Hành động) */}
      <div className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* 1. Thanh tìm kiếm */}
          <div className="relative flex-1 min-w-[210px]">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Tìm tên nhân viên, mô tả..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 pl-8 pr-8 bg-slate-50/70 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 focus:bg-white transition placeholder:text-slate-400"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setPage(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                title="Xóa từ khóa tìm kiếm"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* 2. Dropdown Lọc Khoảng thời gian */}
          <div className="relative w-full sm:w-auto lg:w-[145px]">
            <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={dateRange}
              onChange={(e) => {
                setDateRange(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo khoảng thời gian"
              className="w-full h-9 pl-8 pr-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition cursor-pointer"
            >
              <option value="">Tất cả thời gian</option>
              <option value="today">Hôm nay</option>
              <option value="7days">7 ngày qua</option>
              <option value="30days">30 ngày qua</option>
            </select>
          </div>

          {/* 3. Dropdown Lọc Chức vụ */}
          <select
            value={selectedRole}
            onChange={(e) => {
              setSelectedRole(e.target.value);
              setPage(1);
            }}
            aria-label="Lọc theo chức vụ"
            className="h-9 w-full sm:w-auto lg:w-[155px] px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition cursor-pointer"
          >
            <option value="">Tất cả Chức vụ</option>
            {currentRole === 'ADMIN' && <option value="admin">Quản trị viên Hệ thống</option>}
            {(currentRole === 'ADMIN' || currentRole === 'OWNER') && <option value="owner">Chủ khách sạn</option>}
            <option value="manager">Quản lý Khách sạn</option>
            <option value="cashier">Thu ngân / Kế toán</option>
            <option value="receptionist">Lễ tân</option>
            <option value="housekeeper">Nhân viên Buồng phòng</option>
            <option value="service_staff">Nhân viên Dịch vụ</option>
            <option value="technician">Kỹ thuật viên</option>
          </select>

          {/* 4. Dropdown Lọc Phân hệ */}
          <select
            value={selectedModule}
            onChange={(e) => {
              setSelectedModule(e.target.value);
              setPage(1);
            }}
            aria-label="Lọc theo phân hệ"
            className="h-9 w-full sm:w-auto lg:w-[165px] px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition cursor-pointer"
          >
            <option value="">Tất cả Phân hệ</option>
            <option value="BOOKING">Đặt phòng</option>
            <option value="INVOICE">Hóa đơn &amp; Thu ngân</option>
            <option value="USER">Nhân sự &amp; Người dùng</option>
            <option value="ROOM">Buồng phòng</option>
            <option value="SERVICE">Dịch vụ</option>
            <option value="REVIEW">Đánh giá</option>
            <option value="PROMOTION">Khuyến mãi</option>
            <option value="SYSTEM">Cài đặt Hệ thống</option>
            <option value="OTHER">Khác</option>
          </select>

          {/* 5. Dropdown Lọc Hành động (Thuần Việt) */}
          <select
            value={selectedAction}
            onChange={(e) => {
              setSelectedAction(e.target.value);
              setPage(1);
            }}
            aria-label="Lọc theo hành động"
            className="h-9 w-full sm:w-auto lg:w-[140px] px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition cursor-pointer"
          >
            <option value="">Tất cả Hành động</option>
            <option value="CREATE">Tạo mới</option>
            <option value="UPDATE">Cập nhật</option>
            <option value="DELETE">Xóa</option>
            <option value="LOGIN">Đăng nhập</option>
            <option value="LOGOUT">Đăng xuất</option>
            <option value="EXPORT">Xuất dữ liệu</option>
          </select>
        </div>
      </div>

      {/* Bảng Dữ Liệu (Compact 5 Cột) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-3 whitespace-nowrap">Thời Gian & IP</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Người Thực Hiện</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Hành Động</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Phân Hệ</th>
                <th className="py-2.5 px-3">Chi Tiết Mô Tả</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan="5" className="py-10 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-500" />
                    Đang nạp nhật ký kiểm toán...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan="5" className="py-10 text-center text-slate-400">
                    <FileText className="w-9 h-9 mx-auto mb-2 text-slate-300 stroke-1" />
                    Không tìm thấy thao tác nào phù hợp.
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const displayName = log.user_full_name || log.username || 'Hệ thống';
                  const normalizedDesc = normalizeLogDescription(log.description);

                  return (
                    <tr
                      key={log.id}
                      className="hover:bg-slate-50/60 transition-colors duration-150"
                    >
                      {/* Cột 1: Thời gian + IP */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-[11px] text-slate-600 font-mono tabular-nums">
                        <div className="font-semibold text-slate-700">{formatDateTime(log.created_at)}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">{log.ip_address || '127.0.0.1'}</div>
                      </td>

                      {/* Cột 2: Người thực hiện */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <LogActorAvatar
                            key={`${log.id}-${log.user_avatar || ''}`}
                            avatar={log.user_avatar}
                            displayName={displayName}
                            role={log.user_role}
                          />
                          <div>
                            <p className="font-bold text-slate-800 leading-tight text-xs">
                              {displayName}
                            </p>
                            <p className="text-[10.5px] text-slate-400 mt-0.5">
                              {formatRoleSubtitle(log.user_role, log.user_role_display)}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Cột 3: Hành động */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {renderActionBadge(log.action)}
                      </td>

                      {/* Cột 4: Module */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {renderModuleBadge(log.module, log.module_display, log.description)}
                      </td>

                      {/* Cột 5: Chi tiết mô tả */}
                      <td className="py-2.5 px-3 text-slate-700 min-w-[300px] max-w-[460px]">
                        <p className="text-xs leading-relaxed line-clamp-2 tabular-nums" title={normalizedDesc}>
                          {normalizedDesc}
                        </p>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards View (< md) */}
        <div className="block md:hidden divide-y divide-slate-100">
          {loading ? (
            <div className="py-12 text-center text-slate-400">
              <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-500" />
              <p className="text-xs font-semibold">Đang nạp nhật ký kiểm toán...</p>
            </div>
          ) : logs.length === 0 ? (
            <div className="py-12 text-center text-slate-400 p-4">
              <FileText className="w-10 h-10 mx-auto mb-2 text-slate-300 stroke-1" />
              <p className="text-xs font-semibold">Không tìm thấy thao tác nào phù hợp.</p>
            </div>
          ) : (
            logs.map((log) => {
              const displayName = log.user_full_name || log.username || 'Hệ thống';
              const normalizedDesc = normalizeLogDescription(log.description);

              return (
                <div key={log.id} className="p-3.5 space-y-2 hover:bg-slate-50/60 transition">
                  {/* Header: User & Action */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <LogActorAvatar
                        key={`m-${log.id}-${log.user_avatar || ''}`}
                        avatar={log.user_avatar}
                        displayName={displayName}
                        role={log.user_role}
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-xs text-slate-800 truncate">
                          {displayName}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {formatRoleSubtitle(log.user_role, log.user_role_display)}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0">
                      {renderActionBadge(log.action)}
                    </div>
                  </div>

                  {/* Module & Time */}
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                    <div>
                      {renderModuleBadge(log.module, log.module_display, log.description)}
                    </div>
                    <div className="flex items-center gap-1 font-mono text-[10px] text-slate-400 tabular-nums">
                      <Clock className="w-3 h-3 text-slate-400" />
                      <span>{formatDateTime(log.created_at)}</span>
                    </div>
                  </div>

                  {/* Description */}
                  {normalizedDesc && (
                    <p className="text-xs text-slate-700 bg-slate-50 p-2 rounded-lg border border-slate-100 leading-relaxed tabular-nums">
                      {normalizedDesc}
                    </p>
                  )}

                  {/* IP Address */}
                  <div className="text-right text-[10px] text-slate-400 font-mono">
                    IP: {log.ip_address || '127.0.0.1'}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Phân Trang Nâng Cao */}
        <div className="py-3.5 px-4 bg-slate-50 border-t border-slate-100 flex flex-col md:flex-row items-center justify-between gap-3.5 text-xs text-slate-500">
          {/* Thông tin số lượng & Lựa chọn số bản ghi / trang */}
          <div className="flex flex-wrap items-center gap-3">
            <div>
              Hiển thị <strong className="text-slate-700">{fromIndex}</strong> – <strong className="text-slate-700">{toIndex}</strong> trong tổng số <strong className="text-slate-700">{totalCount}</strong> bản ghi
            </div>

            <div className="flex items-center gap-1.5 pl-3 border-l border-slate-200">
              <span className="text-slate-400">Số dòng:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer shadow-2xs"
              >
                <option value={5}>5 / trang</option>
                <option value={10}>10 / trang</option>
                <option value={20}>20 / trang</option>
                <option value={30}>30 / trang</option>
                <option value={50}>50 / trang</option>
              </select>
            </div>
          </div>

          {/* Cụm nút chuyển trang linh hoạt */}
          <div className="flex items-center gap-1.5">
            {/* Về trang đầu */}
            <button
              onClick={() => setPage(1)}
              disabled={page <= 1 || loading}
              title="Trang đầu"
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-white cursor-pointer transition shadow-2xs"
            >
              <ChevronsLeft className="w-4 h-4" />
            </button>

            {/* Trang trước */}
            <button
              onClick={() => setPage((prev) => Math.max(prev - 1, 1))}
              disabled={page <= 1 || loading}
              title="Trang trước"
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-white cursor-pointer transition shadow-2xs"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {/* Các nút số trang */}
            <div className="flex items-center gap-1">
              {paginationRange.map((item, idx) => {
                if (item === '...') {
                  return (
                    <span
                      key={`ellipsis-${idx}`}
                      className="px-2 py-1 text-slate-400 select-none text-xs"
                    >
                      ...
                    </span>
                  );
                }

                const isCurrent = item === page;
                return (
                  <button
                    key={`page-${item}`}
                    onClick={() => setPage(item)}
                    disabled={loading}
                    className={`min-w-[32px] h-8 px-2.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center justify-center ${
                      isCurrent
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 shadow-2xs'
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>

            {/* Trang kế tiếp */}
            <button
              onClick={() => setPage((prev) => Math.min(prev + 1, totalPages))}
              disabled={page >= totalPages || loading}
              title="Trang tiếp"
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-white cursor-pointer transition shadow-2xs"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            {/* Đến trang cuối */}
            <button
              onClick={() => setPage(totalPages)}
              disabled={page >= totalPages || loading}
              title="Trang cuối"
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-white cursor-pointer transition shadow-2xs"
            >
              <ChevronsRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
