import React from 'react';
import {
    Calendar,
    LogIn,
    LogOut,
    Bell,
    ChevronDown,
    Search,
    X,
    ArrowUpDown
} from 'lucide-react';

/**
 * THANH FILTER DROPDOWN & TÌM KIẾM NHANH CHO QUẢN LÝ ĐẶT PHÒNG
 */
export default function BookingFilterToolbar({
    quickFilterMode = 'all',
    onQuickFilterChange,
    statusFilter = 'all',
    onStatusFilterChange,
    sortBy = 'pms_priority',
    onSortByChange,
    stats = {},
    searchKeyword = '',
    onSearchKeywordChange,
    isSendingReminders = false,
    onTriggerDailyReminders
}) {
    return (
        <div className="p-3 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 bg-slate-50/50">
            {/* 1. Ô tìm kiếm cố định bên TRÁI — khớp hoàn toàn với tab Khách đoàn (B2B) */}
            <div className="relative flex-1 min-w-[200px] lg:max-w-[300px] xl:max-w-[340px]">
                <input
                    type="text"
                    placeholder="Tìm mã, khách, CCCD, SĐT, phòng..."
                    value={searchKeyword}
                    onChange={(e) => onSearchKeywordChange && onSearchKeywordChange(e.target.value)}
                    className="w-full h-9 pl-9 pr-7 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition shadow-2xs hover:border-slate-300"
                />
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                {searchKeyword && (
                    <button
                        type="button"
                        onClick={() => onSearchKeywordChange && onSearchKeywordChange('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                        title="Xóa tìm kiếm"
                    >
                        <X className="w-3.5 h-3.5" />
                    </button>
                )}
            </div>

            {/* 2. Cụm lọc nhanh + trạng thái + sắp xếp bên PHẢI */}
            <div className="flex flex-wrap items-center gap-1.5 lg:justify-end shrink-0">
                {/* Các nút lọc nhanh: nền trắng viền xám nhẹ khi chưa chọn, chỉ tô màu cho nút đang kích hoạt */}
                <button
                    type="button"
                    onClick={() => onQuickFilterChange && onQuickFilterChange('all')}
                    className={`h-9 px-2.5 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                        quickFilterMode === 'all'
                            ? 'bg-blue-50 text-blue-700 border-blue-300 shadow-2xs font-bold'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                >
                    <Calendar className={`w-3.5 h-3.5 shrink-0 ${quickFilterMode === 'all' ? 'text-blue-600' : 'text-slate-400'}`} />
                    <span>Tất cả</span>
                </button>
                <button
                    type="button"
                    onClick={() => onQuickFilterChange && onQuickFilterChange('check-in-today')}
                    className={`h-9 px-2.5 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                        quickFilterMode === 'check-in-today'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-300 shadow-2xs font-bold'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                >
                    <LogIn className={`w-3.5 h-3.5 shrink-0 ${quickFilterMode === 'check-in-today' ? 'text-emerald-600' : 'text-slate-400'}`} />
                    <span>Check-in nay</span>
                </button>
                <button
                    type="button"
                    onClick={() => onQuickFilterChange && onQuickFilterChange('check-out-today')}
                    className={`h-9 px-2.5 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                        quickFilterMode === 'check-out-today'
                            ? 'bg-purple-50 text-purple-700 border-purple-300 shadow-2xs font-bold'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                >
                    <LogOut className={`w-3.5 h-3.5 shrink-0 ${quickFilterMode === 'check-out-today' ? 'text-purple-600' : 'text-slate-400'}`} />
                    <span>Check-out nay</span>
                </button>

                {/* Nút gửi thông báo Check-in / Check-out hôm nay */}
                {onTriggerDailyReminders && (
                    <button
                        type="button"
                        onClick={onTriggerDailyReminders}
                        disabled={isSendingReminders}
                        title="Quét và gửi thông báo nhắc nhở đến Khách hàng và Nhân viên/Quản lý về lịch Check-in và Check-out hôm nay"
                        className={`h-9 px-2.5 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 border shadow-2xs cursor-pointer whitespace-nowrap shrink-0 ${
                            isSendingReminders
                                ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200'
                        }`}
                    >
                        <Bell className={`w-3.5 h-3.5 shrink-0 ${isSendingReminders ? 'animate-spin text-slate-400' : 'text-slate-400'}`} />
                        <span>{isSendingReminders ? 'Đang gửi...' : 'Nhắc lịch hôm nay'}</span>
                    </button>
                )}

                {/* Dropdown Trạng thái (nhãn rõ nghĩa, tránh trùng chữ "Tất cả") */}
                <div className="relative">
                    <select
                        value={statusFilter}
                        onChange={(e) => onStatusFilterChange && onStatusFilterChange(e.target.value)}
                        className={`h-9 pl-2.5 pr-7 rounded-xl text-xs font-semibold border shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer transition appearance-none ${
                            statusFilter !== 'all'
                                ? 'bg-blue-50 text-blue-700 border-blue-300 font-bold'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                        }`}
                    >
                        <option value="all">Trạng thái: Tất cả ({stats.total || 0})</option>
                        <option value="pending">Chờ duyệt ({stats.pending || 0})</option>
                        <option value="confirmed">Đã xác nhận ({stats.confirmed || 0})</option>
                        <option value="checked_in">Đang ở ({stats.checkedIn || 0})</option>
                        <option value="checked_out">Đã trả phòng ({stats.checkedOut || 0})</option>
                        <option value="no_show">No-show ({stats.noShow || 0})</option>
                        <option value="cancelled">Đã hủy ({stats.cancelled || 0})</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>

                {/* Dropdown Sắp xếp thông minh */}
                {onSortByChange && (
                    <div className="relative" title="Chọn thứ tự sắp xếp danh sách đơn đặt phòng">
                        <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <select
                            value={sortBy}
                            onChange={(e) => onSortByChange(e.target.value)}
                            className="h-9 pl-7 pr-7 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer hover:border-slate-300 transition appearance-none"
                        >
                            <option value="pms_priority">Ưu tiên xử lý (PMS)</option>
                            <option value="newest">Mới đặt nhất</option>
                            <option value="check_in_asc">Check-in gần nhất</option>
                            <option value="check_out_asc">Check-out gần nhất</option>
                            <option value="amount_desc">Giá trị cao nhất</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                )}

                {(statusFilter !== 'all' || sortBy !== 'pms_priority') && (
                    <button
                        type="button"
                        onClick={() => {
                            onStatusFilterChange && onStatusFilterChange('all');
                            onSortByChange && onSortByChange('pms_priority');
                        }}
                        className="h-9 px-2.5 bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 text-xs font-bold rounded-xl cursor-pointer shrink-0 transition"
                    >
                        Đặt lại
                    </button>
                )}
            </div>
        </div>
    );
}

