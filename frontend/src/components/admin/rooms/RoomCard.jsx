import React from 'react';
import {
    Wrench,
    Edit3,
    UserCheck,
    KeyRound,
    Bell,
    Search,
    Check,
    BrushCleaning,
    AlertTriangle,
    ClipboardList,
    User,
    Wine,
    Receipt,
    Eye,
    Luggage,
    UserPlus
} from 'lucide-react';
import { ROOM_STATUSES, ISSUE_TYPE_MAP } from '../../../utils/constants';

// =========================================================================
// THẺ PHÒNG (ROOM CARD) - THIẾT KẾ GRID LAYOUT CHUẨN 5 SAO PMS
// =========================================================================
export default function RoomCard({
    room,
    onStatusChange,
    onEdit,
    onDelete,
    onOpenCheckOut,
    onOpenAssign,
    onViewOccupied,
    onOpenMinibar,
    onOpenLostItem,
    onRequestCleaning,
    onCompleteCleaning,
    onReportMaintenance,
    onCompleteMaintenance,
    onAssignMaintenanceTechnician,
    onViewHistory,
    formatCurrency,
    formatDate,
    isLoading,
    canUpdateRoom = true,
    canDeleteRoom = false,
    isManagerOrAdmin = false,
    userRole = '',
    canManageBookings = false
}) {
    const statusConfig = ROOM_STATUSES[room.status] || ROOM_STATUSES.available;
    const currentBk = room.current_booking;
    const hasCurrentGuest = Boolean(currentBk);
    const hasGuestContext = Boolean(currentBk || room.recent_booking);
    const isCheckMatchCurrentBooking = !room.latest_minibar_check?.booking_id || !currentBk?.id || String(room.latest_minibar_check.booking_id) === String(currentBk.id);
    const isInspectionRequested = hasGuestContext && isCheckMatchCurrentBooking && room.latest_minibar_check?.status === 'requested';
    const isInspectionCompleted = hasGuestContext && isCheckMatchCurrentBooking && room.latest_minibar_check?.status === 'completed' && room.status === 'occupied';

    // Phân quyền chuyên trách theo vai trò vận hành PMS:
    // 1. Minibar: Buồng phòng, Lễ tân, Quản lý, Admin (Kỹ thuật & Phục vụ không có)
    const canAccessMinibar = !['technician', 'service_staff', 'cashier'].includes(userRole);

    // 2. Báo đồ bỏ quên: Buồng phòng, Phục vụ phòng (Room Service), Kỹ thuật viên, Lễ tân, Quản lý, Admin
    const canReportLostItem = !['cashier'].includes(userRole);

    // 3. Đã dọn xong -> Sẵn sàng: CHỈ Buồng phòng, Quản lý, Admin (Lễ tân chỉ theo dõi, không tự ý duyệt phòng sạch)
    const canMarkCleaned = ['housekeeper', 'manager', 'owner', 'admin'].includes(userRole) || isManagerOrAdmin;

    // 4. Báo hỏng thiết bị: Buồng phòng, Phục vụ, Kỹ thuật viên, Lễ tân, Quản lý, Admin
    const canReportMaintenance = !['cashier'].includes(userRole);

    // 5. Sửa xong -> Nghiệm thu & Bàn giao dọn: Kỹ thuật viên, Quản lý, Admin
    const canCompleteMaintenance = ['technician', 'admin', 'owner', 'manager'].includes(userRole);

    // 5b. Quyền phân công / đổi kỹ thuật viên sửa chữa (Chủ KS, Admin, Quản lý, Lễ tân)
    const canAssignTechnician = ['admin', 'owner', 'manager', 'receptionist'].includes(userRole);

    // 6. Dropdown đổi trạng thái phòng thủ công:
    // - Buồng phòng: Chỉ đổi giữa Trống (available) và Đang dọn (cleaning)
    // - Lễ tân, Quản lý, Admin: Toàn quyền
    // - Kỹ thuật viên, Phục vụ, Thu ngân: KHÔNG ĐƯỢC ĐỔI (Không hiển thị dropdown)
    const canUseStatusDropdown = canUpdateRoom && !['technician', 'service_staff', 'cashier'].includes(userRole);

    return (
        <div
            className={`relative h-full rounded-xl border-2 p-3 flex flex-col justify-between transition-all duration-200 group ${statusConfig.cardClass} ${isInspectionRequested ? 'ring-2 ring-amber-500 ring-offset-1 border-amber-500 shadow-md' : ''
                }`}
        >
            {/* Loading Overlay khi đang đổi trạng thái */}
            {isLoading && (
                <div className="absolute inset-0 bg-white/70 backdrop-blur-xs rounded-xl flex items-center justify-center z-20">
                    <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                </div>
            )}

            {/* PHẦN TRÊN: Thông tin phòng & ngữ cảnh theo trạng thái — gom chung 1 khối để phần nút luôn neo sát đáy */}
            <div className="space-y-2">
                {/* Top row: Số phòng gọn sắc nét & Badge tầng / thao tác */}
                <div>
                    <div className="flex items-start justify-between gap-1.5 mb-1">
                        <div className="flex items-baseline gap-0.5">
                            <span className="text-[10.5px] font-bold text-slate-400 uppercase">P.</span>
                            <span className="text-xl font-black font-mono tabular-nums tracking-tight text-slate-900 leading-none">
                                {room.room_number}
                            </span>
                        </div>

                        <div className="flex items-center gap-0.5">
                            <span className="px-1.5 py-0.5 rounded bg-white/80 border border-slate-200/80 text-[10px] font-bold text-slate-600">
                                {room.floor}F
                            </span>
                            {room.status !== 'maintenance' && canReportMaintenance && onReportMaintenance && (
                                <button
                                    type="button"
                                    onClick={() => onReportMaintenance(room)}
                                    className="w-6 h-6 rounded hover:bg-amber-100 text-slate-400 hover:text-amber-700 flex items-center justify-center transition cursor-pointer opacity-80 group-hover:opacity-100"
                                    title="Báo hỏng thiết bị & Đưa vào bảo trì"
                                >
                                    <Wrench className="w-3.5 h-3.5" />
                                </button>
                            )}
                            {isManagerOrAdmin && (
                                <button
                                    type="button"
                                    onClick={() => onEdit(room)}
                                    className="w-6 h-6 rounded hover:bg-blue-50 text-slate-400 hover:text-blue-700 flex items-center justify-center transition cursor-pointer opacity-80 group-hover:opacity-100"
                                    title="Chỉnh sửa thông tin phòng"
                                >
                                    <Edit3 className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Tên hạng phòng */}
                    <div className="min-h-[30px]">
                        <h4
                            className="font-bold text-xs text-slate-800 line-clamp-1 leading-snug"
                            title={`${room.category_name} • ${room.category_bed_type || '1 Giường King'}`}
                        >
                            {room.category_name}
                        </h4>
                        <span className="text-[11px] text-slate-500 font-medium block truncate mt-0.5">
                            {room.category_bed_type || '1 Giường King'}
                        </span>
                    </div>
                </div>

                {/* Giá cơ bản & Trạng thái badge */}
                <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-slate-900 tabular-nums truncate">
                        {formatCurrency(room.category_base_price)}
                    </span>

                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusConfig.badgeClass} flex items-center gap-1 shrink-0`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${statusConfig.indicatorColor}`}></span>
                        <span>{statusConfig.shortLabel}</span>
                    </span>
                </div>

                {/* ========================================================================= */}
                {/* THÔNG TIN KHÁCH LƯU TRÚ (DÀNH CHO PHÒNG OCCUPIED) */}
                {/* ========================================================================= */}
                {room.status === 'occupied' && (
                    <div className="p-2.5 rounded-xl bg-white/95 border border-rose-200/90 shadow-2xs space-y-1">
                        {currentBk ? (
                            <>
                                <div className="flex items-center justify-between gap-1.5">
                                    <span className="font-bold text-xs text-slate-900 truncate flex items-center gap-1.5" title={currentBk.guest_name}>
                                        <UserCheck className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                        <span className="truncate">{currentBk.guest_name}</span>
                                    </span>
                                    <span className="text-[9.5px] font-mono font-bold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200 shrink-0">
                                        #{currentBk.booking_code}
                                    </span>
                                </div>
                                <div className="text-[11px] text-slate-600 flex items-center justify-between pt-0.5">
                                    <span className="text-slate-500">Trả phòng:</span>
                                    <span className="font-semibold text-rose-700 tabular-nums">
                                        {formatDate(currentBk.check_out_date)}
                                    </span>
                                </div>
                            </>
                        ) : (
                            <div className="text-[11px] text-slate-600 italic">
                                Khách lưu trú vãng lai
                            </div>
                        )}
                    </div>
                )}

                {/* THÔNG TIN BỔ SUNG CHO PHÒNG TRỐNG (AVAILABLE) ĐỂ CÂN BẰNG CHIỀU CAO CARD */}
                {room.status === 'available' && (
                    <div className="p-2 px-2.5 rounded-xl bg-emerald-50/50 border border-emerald-200/50 text-[11px] text-emerald-800 flex items-center justify-between font-medium">
                        <span className="flex items-center gap-1.5">
                            <KeyRound className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>Sẵn sàng đón khách</span>
                        </span>
                        <span className="font-bold text-emerald-700 bg-emerald-100/70 px-1.5 py-0.5 rounded text-[10px]">Sạch</span>
                    </div>
                )}

                {/* ========================================================================= */}
                {/* THÔNG BÁO LỄ TÂN ĐỢI KIỂM TRA PHÒNG CHECK-OUT (MINIBAR & HƯ HẠI)           */}
                {/* ========================================================================= */}
                {isInspectionRequested && (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border-2 border-amber-500 shadow-xs space-y-1.5 animate-in fade-in">
                        <div className="flex items-center justify-between text-[10.5px] font-black text-amber-900">
                            <span className="flex items-center gap-1.5"><Bell className="w-3.5 h-3.5 text-amber-600 shrink-0" /> LỄ TÂN ĐỢI KIỂM PHÒNG</span>
                            <span className="px-1.5 py-0.5 bg-amber-500 text-white rounded text-[9px] font-mono tracking-wider animate-pulse shrink-0">CHECK-OUT</span>
                        </div>
                        <p className="text-[10.5px] text-amber-950 font-medium leading-snug">
                            Lễ tân đang đợi kiểm Minibar &amp; Hư hại để quyết toán.
                        </p>
                        {canAccessMinibar && onOpenMinibar && (
                            <button
                                type="button"
                                onClick={() => onOpenMinibar(room)}
                                className="w-full py-1.5 px-2.5 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 text-white text-[11px] font-bold rounded-lg shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                                <Search className="w-3.5 h-3.5" />
                                <span>Kiểm tra phòng Check-out</span>
                            </button>
                        )}
                    </div>
                )}

                {isInspectionCompleted && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 flex items-center justify-between font-semibold">
                        <span className="flex items-center gap-1"><Check className="w-3.5 h-3.5 text-emerald-600" /> Đã kiểm phòng</span>
                        <span className="font-mono font-bold text-emerald-900 tabular-nums">
                            {room.latest_minibar_check.total_amount > 0 ? formatCurrency(room.latest_minibar_check.total_amount) : 'Nguyên vẹn'}
                        </span>
                    </div>
                )}

                {/* THÔNG BÁO KHÁCH ĐANG Ở YÊU CẦU DỌN PHÒNG LƯU TRÚ (MAKE-UP ROOM) */}
                {room.status === 'occupied' && room.is_cleaning_requested && (
                    <div className="p-2.5 rounded-xl bg-blue-500/10 border-2 border-blue-500 shadow-xs space-y-1.5 animate-in fade-in">
                        <div className="flex items-center justify-between text-[10.5px] font-black text-blue-900">
                            <span className="flex items-center gap-1.5"><BrushCleaning className="w-3.5 h-3.5 text-blue-600 shrink-0" /> YÊU CẦU DỌN PHÒNG</span>
                            <span className="px-1.5 py-0.5 bg-blue-600 text-white rounded text-[9px] font-mono tracking-wider animate-pulse shrink-0">MAKE-UP</span>
                        </div>
                        <p className="text-[10.5px] text-blue-950 font-medium leading-snug">
                            {room.cleaning_request_note || 'Khách yêu cầu dọn phòng lưu trú'}
                        </p>
                        <button
                            type="button"
                            onClick={() => onCompleteCleaning && onCompleteCleaning(room)}
                            className="w-full py-1.5 px-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-[11px] font-bold rounded-lg shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
                            title="Xác nhận buồng phòng đã dọn dẹp xong cho khách đang ở"
                        >
                            <Check className="w-3.5 h-3.5" />
                            <span>Xác nhận đã dọn xong</span>
                        </button>
                    </div>
                )}

                {/* THÔNG BÁO KHÁCH ĐANG Ở VỪA BÁO HỎNG THIẾT BỊ (CHỜ KTV TIẾP NHẬN) */}
                {room.status === 'occupied' && room.active_maintenance && (
                    <div className="p-2.5 rounded-xl bg-amber-50/90 border border-amber-300 shadow-2xs space-y-1.5 animate-in fade-in">
                        <div className="flex items-start justify-between gap-1.5">
                            <span
                                className="font-bold text-[11px] text-amber-900 leading-snug flex items-start gap-1.5 min-w-0"
                                title={room.active_maintenance.equipment_name || 'Khách báo hỏng thiết bị'}
                            >
                                <Wrench className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                                <span className="line-clamp-2">{room.active_maintenance.equipment_name || 'Khách báo hỏng thiết bị'}</span>
                            </span>
                            {room.active_maintenance.ticket_code && (
                                <span className="text-[9.5px] font-mono font-bold text-amber-800 bg-white px-1.5 py-0.5 rounded border border-amber-300 shrink-0">
                                    #{room.active_maintenance.ticket_code}
                                </span>
                            )}
                        </div>
                        <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-amber-200/70 text-[10.5px]">
                            <span className="text-amber-800 font-medium truncate">
                                {room.active_maintenance.technician_name
                                    ? `KTV: ${room.active_maintenance.technician_name}`
                                    : 'Chờ KTV nhận sửa'}
                            </span>
                            {canAssignTechnician && onAssignMaintenanceTechnician && (
                                <button
                                    type="button"
                                    onClick={() => onAssignMaintenanceTechnician(room, room.active_maintenance)}
                                    className="px-2 py-0.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-semibold transition cursor-pointer shrink-0"
                                    title="Giao KTV xử lý và chuyển phòng sang Bảo trì"
                                >
                                    {room.active_maintenance.technician_name ? 'Đổi KTV' : 'Giao KTV'}
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {/* ========================================================================= */}
                {/* THÔNG TIN BẢO TRÌ THIẾT BỊ (DÀNH CHO PHÒNG MAINTENANCE) */}
                {/* ========================================================================= */}
                {room.status === 'maintenance' && (
                    <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200 shadow-2xs space-y-1.5">
                        <div className="flex items-start justify-between gap-1.5">
                            <span className="font-bold text-[11.5px] text-amber-900 leading-snug flex items-start gap-1.5 min-w-0" title={room.active_maintenance?.equipment_name || 'Đang bảo trì'}>
                                <Wrench className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                                <span className="line-clamp-2">{room.active_maintenance?.equipment_name || 'Đang bảo trì'}</span>
                            </span>
                            {room.active_maintenance?.ticket_code && (
                                <span className="text-[9.5px] font-mono font-bold text-amber-800 bg-white px-1.5 py-0.5 rounded border border-amber-300 shrink-0">
                                    #{room.active_maintenance.ticket_code}
                                </span>
                            )}
                        </div>
                        {(room.active_maintenance?.issue_type_display || room.active_maintenance?.issue_type) && (
                            <div className="text-[11px] text-slate-600 line-clamp-2 leading-snug" title={room.active_maintenance.issue_type_display || ISSUE_TYPE_MAP[room.active_maintenance.issue_type] || room.active_maintenance.issue_type}>
                                Lỗi: <span className="font-semibold text-slate-800">{room.active_maintenance.issue_type_display || ISSUE_TYPE_MAP[room.active_maintenance.issue_type] || room.active_maintenance.issue_type}</span>
                            </div>
                        )}
                        {room.active_maintenance?.is_guest_fault && (
                            <div className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-100/80 px-1.5 py-0.5 rounded border border-rose-300">
                                <AlertTriangle className="w-3 h-3 shrink-0" /> Khách làm hỏng
                            </div>
                        )}
                        {/* Hiển thị Kỹ thuật viên đang tiếp nhận sửa chữa + nút Giao / Đổi KTV */}
                        {room.active_maintenance && (
                            <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-amber-200/70 text-[11px]">
                                <div className="flex items-center gap-1 min-w-0">
                                    {room.active_maintenance.technician_name ? (
                                        <>
                                            <UserCheck className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                                            <span
                                                className="font-bold text-teal-900 truncate"
                                                title={`Kỹ thuật viên phụ trách: ${room.active_maintenance.technician_name}`}
                                            >
                                                {room.active_maintenance.technician_name}
                                            </span>
                                        </>
                                    ) : (
                                        <>
                                            <UserPlus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                            <span className="text-slate-500 italic truncate">Chưa có KTV nhận</span>
                                        </>
                                    )}
                                </div>
                                {canAssignTechnician && onAssignMaintenanceTechnician && (
                                    <button
                                        type="button"
                                        onClick={() => onAssignMaintenanceTechnician(room, room.active_maintenance)}
                                        className="px-2 py-0.5 rounded-md bg-teal-50 hover:bg-teal-600 text-teal-700 hover:text-white border border-teal-200 text-[10px] font-bold transition cursor-pointer shrink-0"
                                        title={room.active_maintenance.technician_name ? 'Đổi kỹ thuật viên phụ trách' : 'Giao kỹ thuật viên xử lý'}
                                    >
                                        {room.active_maintenance.technician_name ? 'Đổi KTV' : 'Giao KTV'}
                                    </button>
                                )}
                            </div>
                        )}
                        {onViewHistory && (
                            <button
                                type="button"
                                onClick={() => onViewHistory(room)}
                                className="w-full text-center text-[11px] text-amber-800 hover:text-amber-950 font-semibold underline pt-1 cursor-pointer block"
                                title={`Xem toàn bộ lịch sử sửa chữa phòng ${room.room_number}`}
                            >
                                <span className="flex items-center justify-center gap-1"><ClipboardList className="w-3.5 h-3.5 shrink-0" /> Xem nhật ký sửa phòng {room.room_number}</span>
                            </button>
                        )}
                    </div>
                )}

                {/* ========================================================================= */}
                {/* THÔNG TIN PHÒNG ĐANG DỌN (DÀNH CHO PHÒNG CLEANING) */}
                {/* ========================================================================= */}
                {room.status === 'cleaning' && (room.recent_booking || room.latest_minibar_check) && (
                    <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200 shadow-2xs space-y-1.5 text-[11px]">
                        {room.recent_booking && (
                            <div className="flex items-center justify-between gap-1.5 font-bold text-amber-900">
                                <span className="truncate flex items-center gap-1.5 min-w-0" title={room.recent_booking.guest_name}>
                                    <User className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                                    <span className="truncate">{room.recent_booking.guest_name}</span>
                                </span>
                                <span className="font-mono text-[9.5px] text-amber-800 bg-white px-1.5 py-0.5 rounded border border-amber-300 shrink-0">
                                    #{room.recent_booking.booking_code}
                                </span>
                            </div>
                        )}
                        {room.latest_minibar_check && (
                            <div className="flex items-center justify-between gap-1 text-[11px] text-amber-800 font-semibold pt-1 border-t border-amber-200/60">
                                <span className="text-amber-700 flex items-center gap-1"><Wine className="w-3.5 h-3.5 shrink-0" /> Tiêu thụ Minibar:</span>
                                <strong className="text-amber-900 font-bold tabular-nums">{formatCurrency(room.latest_minibar_check.total_amount)}</strong>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* ========================================================================= */}
            {/* PHẦN ĐÁY: CÁC NÚT THAO TÁC NGHIỆP VỤ PMS + DROPDOWN TRẠNG THÁI (NEO ĐÁY) */}
            {/* ========================================================================= */}
            <div className="mt-3 space-y-2">
                {/* 1. Nút cho phòng Occupied: Check-out trực tiếp & Tiện ích buồng phòng */}
                {room.status === 'occupied' && (() => {
                    const showCleaningBtn = !room.is_cleaning_requested && Boolean(onRequestCleaning);
                    const showMinibarBtn = canAccessMinibar && Boolean(onOpenMinibar);
                    const showLostItemBtn = canReportLostItem && Boolean(onOpenLostItem);
                    const activeCount = [Boolean(currentBk), showCleaningBtn, showMinibarBtn, showLostItemBtn].filter(Boolean).length;
                    const gridColsClass = activeCount === 4 ? 'grid-cols-4' : activeCount === 3 ? 'grid-cols-3' : activeCount === 2 ? 'grid-cols-2' : 'grid-cols-1';

                    return (
                        <div className="space-y-1.5">
                            {canManageBookings && (
                                <button
                                    type="button"
                                    onClick={() => onOpenCheckOut(room)}
                                    className="w-full py-2 px-2.5 bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 text-white text-[11px] font-bold rounded-xl shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer active:scale-98"
                                    title="Thực hiện thủ tục Check-out & Lập Hóa Đơn Quyết Toán"
                                >
                                    <Receipt className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate whitespace-nowrap">Trả phòng &amp; Quyết toán</span>
                                </button>
                            )}

                            {/* Hàng 2: Cụm tiện ích phụ thu gọn chuẩn PMS */}
                            {activeCount > 0 && (
                                <div className={`grid ${gridColsClass} gap-1.5`}>
                                    {currentBk && (
                                        <button
                                            type="button"
                                            onClick={() => onViewOccupied(room)}
                                            className="py-1.5 px-1 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-[10px] font-semibold rounded-lg transition flex flex-col items-center justify-center gap-0.5 cursor-pointer shadow-2xs hover:border-slate-300"
                                            title="Xem đầy đủ hồ sơ khách & thông tin lưu trú"
                                        >
                                            <Eye className="w-3.5 h-3.5 text-slate-600" />
                                            <span className="text-[9.5px] font-medium leading-none">Khách</span>
                                        </button>
                                    )}
                                    {showCleaningBtn && (
                                        <button
                                            type="button"
                                            onClick={() => onRequestCleaning(room)}
                                            className="py-1.5 px-1 bg-blue-50/90 hover:bg-blue-100 text-blue-800 border border-blue-200 text-[10px] font-semibold rounded-lg transition flex flex-col items-center justify-center gap-0.5 cursor-pointer shadow-2xs"
                                            title="Khách đang ở yêu cầu dọn phòng lưu trú (Make-up room)"
                                        >
                                            <BrushCleaning className="w-3.5 h-3.5 text-blue-600" />
                                            <span className="text-[9.5px] font-semibold leading-none">Dọn</span>
                                        </button>
                                    )}
                                    {showMinibarBtn && (
                                        <button
                                            type="button"
                                            onClick={() => onOpenMinibar(room)}
                                            className="py-1.5 px-1 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-[10px] font-semibold rounded-lg transition flex flex-col items-center justify-center gap-0.5 cursor-pointer shadow-2xs"
                                            title="Kiểm kê Minibar phòng khách đang ở"
                                        >
                                            <Wine className="w-3.5 h-3.5 text-amber-600" />
                                            <span className="text-[9.5px] font-semibold leading-none">Minibar</span>
                                        </button>
                                    )}
                                    {showLostItemBtn && (
                                        <button
                                            type="button"
                                            onClick={() => onOpenLostItem(room)}
                                            className="py-1.5 px-1 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-[10px] font-semibold rounded-lg transition flex flex-col items-center justify-center gap-0.5 cursor-pointer shadow-2xs"
                                            title="Báo đồ khách bỏ quên (Lost & Found)"
                                        >
                                            <Luggage className="w-3.5 h-3.5 text-purple-600" />
                                            <span className="text-[9.5px] font-semibold leading-none">Đồ rơi</span>
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })()}

                {/* 2. Nút cho phòng Available: Gán phòng đón khách (Check-in) */}
                {room.status === 'available' && canManageBookings && (
                    <button
                        type="button"
                        onClick={() => onOpenAssign(room)}
                        className="w-full py-2 px-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-[11px] font-bold rounded-xl shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer active:scale-98"
                        title="Chọn đơn đặt phòng chờ nhận để Gán phòng & Check-in ngay"
                    >
                        <KeyRound className="w-3.5 h-3.5 shrink-0" />
                        <span>Gán phòng đón khách</span>
                    </button>
                )}

                {/* 3. Nút cho phòng Cleaning: Minibar + Đồ thất lạc (soft/outline) + Xác nhận dọn dẹp xong (solid) */}
                {room.status === 'cleaning' && (
                    <div className="space-y-1.5">
                        {hasGuestContext ? (
                            (canAccessMinibar || canReportLostItem) && (
                                <div className={`grid ${canAccessMinibar && canReportLostItem ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5`}>
                                    {canAccessMinibar && onOpenMinibar && (
                                        <button
                                            type="button"
                                            onClick={() => onOpenMinibar(room)}
                                            className="py-1.5 px-2 bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 text-[11px] font-semibold rounded-lg transition flex items-center justify-center gap-1 cursor-pointer"
                                            title="Kiểm kê đồ Minibar tủ lạnh để tính vào hóa đơn khách"
                                        >
                                            <Wine className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                            <span className="truncate whitespace-nowrap">Minibar</span>
                                        </button>
                                    )}
                                    {canReportLostItem && onOpenLostItem && (
                                        <button
                                            type="button"
                                            onClick={() => onOpenLostItem(room)}
                                            className="py-1.5 px-2 bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100 text-[11px] font-semibold rounded-lg transition flex items-center justify-center gap-1 cursor-pointer"
                                            title="Báo phát hiện đồ khách bỏ quên (Lost & Found)"
                                        >
                                            <Luggage className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                                            <span className="truncate whitespace-nowrap">Đồ thất lạc</span>
                                        </button>
                                    )}
                                </div>
                            )
                        ) : (
                            <div className="py-1.5 px-2 rounded-lg bg-amber-50/80 border border-amber-200/60 text-[10.5px] text-amber-800 flex items-center justify-center gap-1.5 font-medium">
                                <BrushCleaning className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                <span className="truncate">Vệ sinh sau sửa chữa / Phòng trống</span>
                            </div>
                        )}
                        {canMarkCleaned ? (
                            <button
                                type="button"
                                onClick={() => onStatusChange(room.id, hasCurrentGuest ? 'occupied' : 'available', room.room_number)}
                                className={`w-full py-2 px-2.5 text-white text-[11px] font-bold rounded-xl shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer active:scale-98 ${
                                    hasCurrentGuest
                                        ? 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700'
                                        : 'bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-700 hover:to-green-700'
                                }`}
                                title={hasCurrentGuest ? 'Xác nhận dọn xong, phòng trở lại trạng thái Có khách' : 'Xác nhận buồng phòng dọn xong để đưa phòng về trạng thái Sẵn sàng'}
                            >
                                <Check className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{hasCurrentGuest ? 'Dọn xong → Khách ở tiếp' : 'Đã dọn xong → Sẵn sàng'}</span>
                            </button>
                        ) : (
                            <div className="w-full py-2 px-2 bg-amber-100/90 text-amber-800 text-[11px] font-medium rounded-xl border border-amber-300 text-center flex items-center justify-center gap-1.5 shadow-2xs">
                                <BrushCleaning className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                                <span>Đang chờ Buồng phòng dọn dẹp</span>
                            </div>
                        )}
                    </div>
                )}

                {/* 4. Nút cho phòng Maintenance: Nghiệm thu & Bàn giao dọn */}
                {room.status === 'maintenance' && canCompleteMaintenance && (
                    <button
                        type="button"
                        onClick={() => onCompleteMaintenance ? onCompleteMaintenance(room) : onStatusChange(room.id, 'cleaning', room.room_number)}
                        className="w-full py-2 px-2.5 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 text-white text-[11px] font-bold rounded-xl shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer shadow-amber-500/20 active:scale-98"
                        title="Nghiệm thu sửa chữa, nhập vật tư thay thế, chi phí & bàn giao buồng phòng dọn dẹp"
                    >
                        <Wrench className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Nghiệm thu &amp; Dọn</span>
                    </button>
                )}

                {/* Dropdown chỉnh sửa trạng thái thủ công (thuần tiếng Việt):
                    CHỈ hiển thị cho phòng Trống, Đang dọn hoặc Bảo trì.
                    KHÔNG hiển thị cho phòng Đang có khách nhằm bảo vệ dữ liệu lưu trú, chống bấm nhầm làm hỏng luồng Check-out PMS. */}
                {canUseStatusDropdown && room.status !== 'occupied' && (
                    <div className="pt-1.5 border-t border-slate-200/60">
                        <select
                            value={room.status}
                            onChange={(e) => onStatusChange(room.id, e.target.value, room.room_number)}
                            className="w-full px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-semibold text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500 transition cursor-pointer"
                            title="Đổi trạng thái thủ công"
                        >
                            {userRole === 'housekeeper' ? (
                                <>
                                    <option value="available">Trống</option>
                                    <option value="cleaning">Đang dọn</option>
                                </>
                            ) : userRole === 'receptionist' ? (
                                <>
                                    {room.status === 'cleaning' ? (
                                        <option value="available" disabled>Trống (Chờ buồng dọn xong)</option>
                                    ) : room.status === 'maintenance' ? (
                                        <option value="available" disabled>Trống (Phải qua Đang dọn)</option>
                                    ) : (
                                        <option value="available">Trống</option>
                                    )}
                                    <option value="cleaning">Đang dọn</option>
                                    <option value="maintenance">Bảo trì</option>
                                </>
                            ) : (
                                <>
                                    <option value="available">Trống</option>
                                    <option value="cleaning">Đang dọn</option>
                                    <option value="maintenance">Bảo trì</option>
                                </>
                            )}
                        </select>
                    </div>
                )}
            </div>
        </div>
    );
}

