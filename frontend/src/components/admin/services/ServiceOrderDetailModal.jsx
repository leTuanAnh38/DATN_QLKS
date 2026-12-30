import React, { useState, useEffect } from 'react';
import {
    BellRing,
    X,
    Clock,
    MessageSquare,
    Printer,
    ArrowRight,
    CheckCircle2,
    ChefHat,
    XCircle,
    Car,
    Plane,
    MapPin,
    Phone,
    Save,
    Loader2,
    UserCheck,
    UserPlus,
    Lock
} from 'lucide-react';
import { formatTimeAgo } from '../../../utils/formatters';

const formatMoney = (val) => `${(Number(val) || 0).toLocaleString('vi-VN')} đ`;

const STATUS_META = {
    pending: { label: 'Chờ xử lý', pill: 'bg-amber-50 text-amber-700 border-amber-200', icon: Clock },
    in_progress: { label: 'Đang chuẩn bị', pill: 'bg-blue-50 text-blue-700 border-blue-200', icon: ChefHat },
    delivering: { label: 'Đang giao món', pill: 'bg-indigo-50 text-indigo-700 border-indigo-200', icon: BellRing },
    completed: { label: 'Hoàn thành', pill: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle2 },
    cancelled: { label: 'Đã hủy', pill: 'bg-rose-50 text-rose-700 border-rose-200', icon: XCircle }
};

const TRANSPORT_STATUS_LABEL = {
    pending: 'Chờ điều vận',
    in_progress: 'Đang điều phối xe',
    delivering: 'Xe đang đón / di chuyển',
    completed: 'Hoàn tất chuyến xe',
    cancelled: 'Đã hủy'
};

const isTransportItem = (item) => {
    if (!item) return false;
    if (item.category_type === 'transport') return true;
    const text = `${item.service_name || ''} ${item.category_name || ''}`.toLowerCase();
    return ['sân bay', 'xe', 'đưa đón', 'transfer', 'airport', 'taxi', 'shuttle', 'đón tiễn'].some((k) => text.includes(k));
};

export default function ServiceOrderDetailModal({
    item,
    onClose,
    onUpdateStatus,
    onSaveTransportDispatch,
    onPrintSlip,
    getSlaStatus,
    assignableStaff = [],
    canAssignStaff = false,
    onAssignStaff,
    lockReason = null,
}) {
    const [driverName, setDriverName] = useState('');
    const [driverPhone, setDriverPhone] = useState('');
    const [vehiclePlate, setVehiclePlate] = useState('');
    const [vehicleType, setVehicleType] = useState('');
    const [isSavingDispatch, setIsSavingDispatch] = useState(false);
    const [dispatchValidationError, setDispatchValidationError] = useState('');
    const [selectedStaffId, setSelectedStaffId] = useState('');
    const [isAssigningStaff, setIsAssigningStaff] = useState(false);

    useEffect(() => {
        if (!item) return;
        const ti = item.transport_info || {};
        setDriverName(ti.driver_name || '');
        setDriverPhone(ti.driver_phone || '');
        setVehiclePlate(ti.vehicle_plate || '');
        setVehicleType(ti.vehicle_type || '');
        setDispatchValidationError('');
        setSelectedStaffId(item.assigned_staff ? String(item.assigned_staff) : '');
    }, [item]);

    if (!item) return null;

    const isTransport = isTransportItem(item);
    const transportInfo = item.transport_info || null;
    const StatusIcon = isTransport && item.status === 'in_progress'
        ? Car
        : (STATUS_META[item.status]?.icon || Clock);
    const statusLabel = isTransport
        ? (TRANSPORT_STATUS_LABEL[item.status] || item.status)
        : (STATUS_META[item.status]?.label || item.status);
    const sla = getSlaStatus ? getSlaStatus(item) : null;

    const buildDispatchPayload = () => ({
        transport_info: {
            driver_name: driverName.trim(),
            driver_phone: driverPhone.trim(),
            vehicle_plate: vehiclePlate.trim().toUpperCase(),
            vehicle_type: vehicleType.trim()
        }
    });

    const handleSaveDispatch = async () => {
        if (!onSaveTransportDispatch) return;
        setIsSavingDispatch(true);
        try {
            await onSaveTransportDispatch(item.id, buildDispatchPayload());
        } finally {
            setIsSavingDispatch(false);
        }
    };

    const handleActionWithDispatch = async (targetStatus) => {
        if (!onUpdateStatus) return;
        if (isTransport && ['delivering', 'completed'].includes(targetStatus)) {
            const missing = [];
            if (!vehiclePlate.trim()) missing.push('Biển số xe');
            if (!vehicleType.trim()) missing.push('Loại xe');
            if (missing.length > 0) {
                setDispatchValidationError(`Vui lòng nhập đầy đủ ${missing.join(' và ')} trước khi cho xe xuất phát đón khách.`);
                return;
            }
        }
        setDispatchValidationError('');
        const hasDriverFields = Boolean(isTransport && (driverName.trim() || driverPhone.trim() || vehiclePlate.trim() || vehicleType.trim()));
        await onUpdateStatus(item.id, targetStatus, hasDriverFields ? buildDispatchPayload() : {});
    };

    const handleAssign = async () => {
        if (!onAssignStaff || !selectedStaffId) return;
        setIsAssigningStaff(true);
        try {
            const extraPayload = isTransport && (vehiclePlate.trim() || vehicleType.trim())
                ? {
                    transport_info: {
                        vehicle_plate: vehiclePlate.trim().toUpperCase(),
                        vehicle_type: vehicleType.trim()
                    }
                }
                : {};
            await onAssignStaff(item.id, Number(selectedStaffId), extraPayload);
        } finally {
            setIsAssigningStaff(false);
        }
    };

    const isClosedOrder = item.status === 'completed' || item.status === 'cancelled';
    const isAssignLocked = item.status === 'pending' && Boolean(lockReason);
    const hasScheduledTime = Boolean(item.is_scheduled && item.request_time);
    const formattedScheduledTime = hasScheduledTime
        ? `${new Date(item.request_time).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} • ${new Date(item.request_time).toLocaleDateString('vi-VN')}`
        : null;
    const hasTransportTripInfo = Boolean(
        transportInfo && (
            transportInfo.trip_type_display ||
            transportInfo.flight_code ||
            transportInfo.pickup_location ||
            transportInfo.passengers ||
            transportInfo.luggage
        )
    );
    const hasAnyDriverData = Boolean(
        driverName.trim() || driverPhone.trim() || vehiclePlate.trim() || vehicleType.trim()
    );
    const isDriverSameAsStaff = Boolean(
        isTransport &&
        item.assigned_staff_name &&
        (
            (driverName.trim() && item.assigned_staff_name.trim().toLowerCase() === driverName.trim().toLowerCase()) ||
            (isClosedOrder && !driverName.trim())
        )
    );
    const showDriverSection = isTransport && (item.status !== 'cancelled' || hasAnyDriverData);
    const hideTopStaffBlock = Boolean(isDriverSameAsStaff && showDriverSection);

    const rawNote = (item.note || '').trim();
    const isReceptionistNote = /(lễ tân|tạo tại quầy|tại quầy|đặt giúp|nội bộ|tiếp nhận)/i.test(rawNote);
    const noteHeading = isReceptionistNote ? 'Ghi chú lễ tân / tiếp nhận' : 'Ghi chú yêu cầu';

    const renderStaffAssignControls = () => {
        if (!canAssignStaff || isClosedOrder) return null;
        return (
            <div className="pt-2.5 border-t border-slate-200/70 space-y-2">
                {isAssignLocked ? (
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                            {lockReason === 'NO_ROOM'
                                ? 'Cần gán số phòng trước khi giao việc cho nhân viên.'
                                : 'Cần đợi khách Check-in trước khi giao đơn ăn uống / spa.'}
                        </span>
                    </div>
                ) : assignableStaff.length === 0 ? (
                    <p className="text-[11px] text-slate-500">
                        Chưa có nhân viên hiện trường nào đang hoạt động để giao việc.
                    </p>
                ) : (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <select
                            value={selectedStaffId}
                            onChange={(e) => setSelectedStaffId(e.target.value)}
                            disabled={isAssigningStaff}
                            className="flex-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:border-blue-500 cursor-pointer"
                        >
                            <option value="">-- Chọn nhân viên hiện trường để giao việc --</option>
                            {assignableStaff.map((s) => (
                                <option key={s.id} value={s.id}>
                                    {s.full_name} — {s.role_display}
                                    {s.shift ? ` (${s.shift})` : ''} • Đang nhận {s.active_tasks_count || 0} đơn
                                </option>
                            ))}
                        </select>
                        <button
                            type="button"
                            disabled={
                                isAssigningStaff ||
                                !selectedStaffId ||
                                String(selectedStaffId) === String(item.assigned_staff || '')
                            }
                            onClick={handleAssign}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                            {isAssigningStaff ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                                <UserCheck className="w-3.5 h-3.5" />
                            )}
                            <span>{item.assigned_staff ? 'Chuyển giao' : 'Giao việc'}</span>
                        </button>
                    </div>
                )}
            </div>
        );
    };

    return (
        <div
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
            onClick={onClose}
        >
            <div
                className={`bg-white rounded-2xl w-full shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[90vh] ${
                    isTransport ? 'max-w-xl' : 'max-w-lg'
                }`}
                onClick={(e) => e.stopPropagation()}
            >
                {/* Modal Header */}
                <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-white shrink-0">
                    <div className="flex items-center gap-3">
                        <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                            isTransport
                                ? 'bg-sky-50 border-sky-200/80 text-sky-600'
                                : 'bg-blue-50 border-blue-200/80 text-blue-600'
                        }`}>
                            {isTransport ? <Car className="w-5 h-5" /> : <BellRing className="w-5 h-5" />}
                        </div>
                        <div>
                            <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-bold text-slate-900 text-base tracking-tight">
                                    {isTransport ? `Điều Phối Xe #${item.id}` : `Yêu Cầu Phục Vụ #${item.id}`}
                                </h3>
                                <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/80 text-[11px] font-semibold">
                                    {item.room_number && item.room_number !== 'Chưa gán phòng'
                                        ? `Phòng ${item.room_number}`
                                        : 'Chờ nhận phòng'}
                                </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Đơn đặt #{item.booking_code} • Khách: {item.guest_name || 'Khách lưu trú'}
                                {item.guest_phone ? ` (${item.guest_phone})` : ''}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition cursor-pointer shrink-0"
                        title="Đóng"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Modal Body */}
                <div className="px-5 py-4 overflow-y-auto flex-1 space-y-3 text-xs">
                    {/* SLA Overdue Banner if applicable */}
                    {sla && (
                        <div className={`p-3 rounded-xl border flex items-center gap-2.5 ${sla.pill}`}>
                            <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                            <div>
                                <strong className="font-bold">Cảnh báo SLA:</strong> {sla.label} — Yêu cầu đang vượt thời gian tiêu chuẩn phục vụ phòng.
                            </div>
                        </div>
                    )}

                    {/* Service Item Summary Card */}
                    <div className="p-3.5 bg-slate-50/70 rounded-xl border border-slate-200/80 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                                <span className="text-[10px] uppercase font-semibold text-slate-500 tracking-wider">
                                    {item.category_name || 'Dịch vụ'}
                                </span>
                                <h4 className="font-bold text-slate-900 text-sm mt-0.5">
                                    {item.service_name}
                                </h4>
                            </div>
                            <span
                                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap ${
                                    STATUS_META[item.status]?.pill || 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                            >
                                <StatusIcon className="w-3.5 h-3.5" />
                                <span>{statusLabel}</span>
                            </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-slate-200/70 text-center">
                            <div className="bg-white px-2.5 py-2 rounded-lg border border-slate-200/70">
                                <span className="text-[10px] text-slate-500 block">Số lượng</span>
                                <strong className="text-xs text-slate-800 font-semibold tabular-nums">
                                    x{item.quantity || 1} {isTransport ? 'chuyến' : 'suất'}
                                </strong>
                            </div>
                            <div className="bg-white px-2.5 py-2 rounded-lg border border-slate-200/70">
                                <span className="text-[10px] text-slate-500 block">Đơn giá</span>
                                <strong className="text-xs text-slate-800 font-semibold tabular-nums">
                                    {formatMoney(item.unit_price || 0)}
                                </strong>
                            </div>
                            <div className="bg-white px-2.5 py-2 rounded-lg border border-slate-200/70">
                                <span className="text-[10px] text-slate-500 block">Thành tiền</span>
                                <strong className="text-xs text-slate-900 font-bold tabular-nums">
                                    {formatMoney(item.total_price || 0)}
                                </strong>
                            </div>
                        </div>
                    </div>

                    {/* Payment & Room Status */}
                    <div className="grid grid-cols-2 gap-3">
                        <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-200/80">
                            <span className="text-[10px] text-slate-500 block font-semibold uppercase tracking-wide">Trạng thái thanh toán</span>
                            <div className="mt-1 flex items-center gap-1.5">
                                <span className={`w-2 h-2 rounded-full shrink-0 ${item.is_paid ? 'bg-emerald-500' : 'bg-amber-500'}`}></span>
                                <strong className={`text-xs font-semibold ${item.is_paid ? 'text-emerald-700' : 'text-amber-700'}`}>
                                    {item.is_paid ? 'Đã thanh toán' : 'Chưa thu (Tính vào phòng)'}
                                </strong>
                            </div>
                        </div>
                        <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-200/80">
                            <span className="text-[10px] text-slate-500 block font-semibold uppercase tracking-wide">Thời gian gửi yêu cầu</span>
                            <strong className="text-xs text-slate-800 font-semibold mt-1 block">
                                {formatTimeAgo(item.created_at)}
                            </strong>
                        </div>
                    </div>

                    {/* Nhân viên phụ trách & Giao việc hiện trường (ẩn khi đơn xe đã trùng tên tài xế bên dưới) */}
                    {!hideTopStaffBlock && (
                        <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-200/80 space-y-2.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
                                    item.assigned_staff_name
                                        ? 'bg-teal-50 text-teal-600 border-teal-200/80'
                                        : 'bg-white text-slate-400 border-slate-200'
                                }`}>
                                    {item.assigned_staff_name ? (
                                        <UserCheck className="w-4 h-4" />
                                    ) : (
                                        <UserPlus className="w-4 h-4" />
                                    )}
                                </div>
                                <div className="min-w-0">
                                    <span className="text-[10px] text-slate-500 font-semibold uppercase tracking-wide block">
                                        Nhân viên tiếp nhận / phụ trách
                                    </span>
                                    <strong className={`text-xs block truncate mt-0.5 ${
                                        item.assigned_staff_name ? 'text-slate-900 font-semibold' : 'text-slate-400 font-normal'
                                    }`}>
                                        {item.assigned_staff_name || 'Chưa có nhân viên tiếp nhận'}
                                    </strong>
                                </div>
                            </div>

                            {renderStaffAssignControls()}
                        </div>
                    )}

                    {/* Scheduled Delivery Banner (chỉ hiện riêng với đơn dịch vụ thường; đơn xe gộp vào Lịch trình chuyến xe) */}
                    {!isTransport && hasScheduledTime && (
                        <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-200/80 flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 border border-blue-200/80 flex items-center justify-center shrink-0">
                                <Clock className="w-4 h-4" />
                            </div>
                            <div>
                                <span className="text-[10px] text-slate-500 font-semibold uppercase tracking-wide block">
                                    Lịch hẹn phục vụ khách
                                </span>
                                <strong className="text-xs font-bold text-slate-900 tabular-nums mt-0.5 block">
                                    {formattedScheduledTime}
                                </strong>
                            </div>
                        </div>
                    )}

                    {/* THÔNG TIN CHUYẾN XE CỦA KHÁCH & FORM / THÔNG TIN ĐIỀU PHỐI TÀI XẾ */}
                    {isTransport && (
                        <div className="space-y-3">
                            {(hasTransportTripInfo || hasScheduledTime) && (
                                <div className="p-3.5 bg-slate-50/70 rounded-xl border border-slate-200/80 space-y-2.5">
                                    <div className="flex items-center gap-1.5 text-slate-700 font-bold text-[11px] uppercase tracking-wider">
                                        <Plane className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                        <span>Lịch trình chuyến xe khách cung cấp</span>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-3 gap-y-2 text-xs text-slate-800">
                                        {formattedScheduledTime && (
                                            <div>
                                                <span className="text-slate-500 text-[11px] block">Giờ đón khách dự kiến</span>
                                                <strong className="text-slate-900 font-semibold tabular-nums mt-0.5 inline-flex items-center gap-1">
                                                    <Clock className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                                    <span>{formattedScheduledTime}</span>
                                                </strong>
                                            </div>
                                        )}
                                        {transportInfo?.trip_type_display && (
                                            <div>
                                                <span className="text-slate-500 text-[11px] block">Chiều di chuyển</span>
                                                <strong className="text-slate-900 font-semibold mt-0.5 block">
                                                    {transportInfo.trip_type_display}
                                                </strong>
                                            </div>
                                        )}
                                        {transportInfo?.flight_code && (
                                            <div>
                                                <span className="text-slate-500 text-[11px] block">Mã chuyến bay / tàu</span>
                                                <strong className="font-mono text-slate-800 font-semibold bg-white px-2 py-0.5 rounded border border-slate-200 inline-block mt-0.5">
                                                    {transportInfo.flight_code}
                                                </strong>
                                            </div>
                                        )}
                                        {transportInfo?.pickup_location && (
                                            <div className="sm:col-span-3 pt-1 border-t border-slate-200/60">
                                                <span className="text-slate-500 text-[11px] block">Điểm đón / Cổng đón</span>
                                                <strong className="text-slate-900 font-semibold flex items-center gap-1 mt-0.5">
                                                    <MapPin className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                                    <span>{transportInfo.pickup_location}</span>
                                                </strong>
                                            </div>
                                        )}
                                        {(transportInfo?.passengers || transportInfo?.luggage) && (
                                            <div className="sm:col-span-3 text-[11px] text-slate-600">
                                                Hành khách: <strong className="text-slate-900">{transportInfo.passengers || '—'} người</strong>
                                                {transportInfo.luggage ? <> • Hành lý: <strong className="text-slate-900">{transportInfo.luggage}</strong></> : null}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                            {showDriverSection && (
                                <div className="p-3.5 bg-slate-50/70 rounded-xl border border-slate-200/80 space-y-2.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 text-slate-700 font-bold text-[11px] uppercase tracking-wider">
                                            <Car className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                            <span>
                                                {isClosedOrder
                                                    ? 'Điều phối tài xế & phương tiện'
                                                    : 'Điều phối tài xế & phương tiện (Gửi về máy khách)'}
                                            </span>
                                        </div>
                                    </div>

                                    {isClosedOrder ? (
                                        <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 bg-white p-3 rounded-lg border border-slate-200/70">
                                            <div>
                                                <span className="text-xs text-slate-500 block">Tên tài xế</span>
                                                <strong className="text-sm font-semibold text-slate-800 mt-0.5 block">
                                                    {driverName || item.assigned_staff_name || '—'}
                                                </strong>
                                            </div>
                                            <div>
                                                <span className="text-xs text-slate-500 block">SĐT tài xế</span>
                                                <strong className="text-sm font-semibold text-slate-800 tabular-nums mt-0.5 block">
                                                    {driverPhone || '—'}
                                                </strong>
                                            </div>
                                            <div>
                                                <span className="text-xs text-slate-500 block">Biển số xe</span>
                                                <strong className="text-sm font-semibold font-mono text-slate-800 uppercase mt-0.5 block">
                                                    {vehiclePlate || '—'}
                                                </strong>
                                            </div>
                                            <div>
                                                <span className="text-xs text-slate-500 block">Loại xe / Màu xe</span>
                                                <strong className="text-sm font-semibold text-slate-800 mt-0.5 block">
                                                    {vehicleType || '—'}
                                                </strong>
                                            </div>
                                        </div>
                                    ) : (
                                        <>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                                <div>
                                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tên tài xế</label>
                                                    <input
                                                        type="text"
                                                        value={driverName}
                                                        onChange={(e) => setDriverName(e.target.value)}
                                                        placeholder="VD: Nguyễn Văn Tài"
                                                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">SĐT tài xế</label>
                                                    <div className="relative">
                                                        <Phone className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                                        <input
                                                            type="text"
                                                            value={driverPhone}
                                                            onChange={(e) => setDriverPhone(e.target.value)}
                                                            placeholder="0905..."
                                                            className="w-full pl-7 pr-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:border-blue-500"
                                                        />
                                                    </div>
                                                </div>
                                                <div>
                                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                                        Biển số xe <span className="text-rose-500">*</span>
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={vehiclePlate}
                                                        onChange={(e) => {
                                                            setVehiclePlate(e.target.value.toUpperCase());
                                                            if (dispatchValidationError) setDispatchValidationError('');
                                                        }}
                                                        placeholder="VD: 43A-567.89"
                                                        className={`w-full px-2.5 py-1.5 bg-white border rounded-lg text-xs font-mono font-bold uppercase text-slate-900 focus:outline-none ${
                                                            dispatchValidationError && !vehiclePlate.trim()
                                                                ? 'border-rose-400 ring-2 ring-rose-100 focus:border-rose-500'
                                                                : 'border-slate-200 focus:border-blue-500'
                                                        }`}
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                                        Loại xe / Màu xe <span className="text-rose-500">*</span>
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={vehicleType}
                                                        onChange={(e) => {
                                                            setVehicleType(e.target.value);
                                                            if (dispatchValidationError) setDispatchValidationError('');
                                                        }}
                                                        placeholder="VD: Kia Carnival 7 chỗ Đen"
                                                        className={`w-full px-2.5 py-1.5 bg-white border rounded-lg text-xs text-slate-900 focus:outline-none ${
                                                            dispatchValidationError && !vehicleType.trim()
                                                                ? 'border-rose-400 ring-2 ring-rose-100 focus:border-rose-500'
                                                                : 'border-slate-200 focus:border-blue-500'
                                                        }`}
                                                    />
                                                </div>
                                                {dispatchValidationError && (
                                                    <div className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold">
                                                        {dispatchValidationError}
                                                    </div>
                                                )}
                                                <div className="sm:col-span-2 flex flex-wrap items-center gap-1.5 pt-0.5">
                                                    <span className="text-[11px] font-medium text-slate-500">Chọn nhanh xe:</span>
                                                    {['Sedan 4 chỗ', 'SUV 7 chỗ', 'Limousine 9 chỗ', 'Xe 16 chỗ'].map((preset) => (
                                                        <button
                                                            key={preset}
                                                            type="button"
                                                            onClick={() => setVehicleType(preset)}
                                                            className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition cursor-pointer ${
                                                                vehicleType === preset
                                                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                                            }`}
                                                        >
                                                            {preset}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                            {onSaveTransportDispatch && (
                                                <div className="flex justify-end pt-0.5">
                                                    <button
                                                        type="button"
                                                        disabled={isSavingDispatch}
                                                        onClick={handleSaveDispatch}
                                                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer disabled:opacity-50"
                                                    >
                                                        {isSavingDispatch ? (
                                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                        ) : (
                                                            <Save className="w-3.5 h-3.5" />
                                                        )}
                                                        <span>Lưu thông tin xe &amp; Báo khách</span>
                                                    </button>
                                                </div>
                                            )}
                                            {hideTopStaffBlock && renderStaffAssignControls()}
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Request Note */}
                    <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-200/80">
                        <div className="flex items-center gap-1.5 text-slate-700 font-bold text-[11px] uppercase tracking-wider mb-1">
                            <MessageSquare className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span>{noteHeading}</span>
                        </div>
                        <p className={`text-xs leading-relaxed ${rawNote ? 'text-slate-700' : 'text-slate-400'}`}>
                            {rawNote || 'Không có ghi chú đặc biệt.'}
                        </p>
                    </div>
                </div>

                {/* Modal Footer Actions */}
                <div className="px-5 py-3 bg-slate-50/90 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
                    <button
                        type="button"
                        onClick={() => onPrintSlip && onPrintSlip(item)}
                        className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                        title="In phiếu phục vụ phòng cho bộ phận bếp / điều vận"
                    >
                        <Printer className="w-3.5 h-3.5 text-slate-500" />
                        <span>{isTransport ? 'In Lệnh Điều Xe' : 'In Phiếu Dịch Vụ'}</span>
                    </button>

                    <div className="flex items-center gap-2">
                        {item.status === 'pending' && (
                            <button
                                type="button"
                                onClick={() => handleActionWithDispatch('in_progress')}
                                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition cursor-pointer shadow-xs flex items-center gap-1.5"
                            >
                                <span>{isTransport ? 'Điều phối xe' : 'Bắt đầu làm'}</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                        )}
                        {item.status === 'in_progress' && (
                            <button
                                type="button"
                                onClick={() => handleActionWithDispatch('delivering')}
                                className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold transition cursor-pointer shadow-xs flex items-center gap-1.5"
                            >
                                {isTransport ? <Car className="w-3.5 h-3.5" /> : <BellRing className="w-3.5 h-3.5" />}
                                <span>{isTransport ? 'Xe xuất phát đón' : 'Giao phòng'}</span>
                            </button>
                        )}
                        {item.status === 'delivering' && (
                            <button
                                type="button"
                                onClick={() => handleActionWithDispatch('completed')}
                                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold transition cursor-pointer shadow-xs flex items-center gap-1.5"
                            >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{isTransport ? 'Hoàn tất chuyến' : 'Hoàn tất'}</span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-medium transition cursor-pointer"
                        >
                            Đóng
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

