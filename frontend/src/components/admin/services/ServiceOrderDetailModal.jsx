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
import { formatTimeAgo, formatCurrency } from '../../../utils/formatters';

const STATUS_META = {
    pending: { label: 'Chờ xử lý', pill: 'bg-amber-100 text-amber-800 border-amber-300', icon: Clock },
    in_progress: { label: 'Đang chuẩn bị', pill: 'bg-blue-100 text-blue-800 border-blue-300', icon: ChefHat },
    delivering: { label: 'Đang giao món', pill: 'bg-purple-100 text-purple-800 border-purple-300', icon: BellRing },
    completed: { label: 'Hoàn thành', pill: 'bg-emerald-100 text-emerald-800 border-emerald-300', icon: CheckCircle2 },
    cancelled: { label: 'Đã hủy', pill: 'bg-rose-100 text-rose-800 border-rose-300', icon: XCircle }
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

    return (
        <div
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
            onClick={onClose}
        >
            <div
                className={`bg-white rounded-2xl w-full shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[88vh] ${
                    isTransport ? 'max-w-xl' : 'max-w-lg'
                }`}
                onClick={(e) => e.stopPropagation()}
            >
                {/* Modal Header */}
                <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white shrink-0">
                    <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                            isTransport
                                ? 'bg-sky-50 border-sky-200 text-sky-600'
                                : 'bg-blue-50 border-blue-100 text-blue-600'
                        }`}>
                            {isTransport ? <Car className="w-4.5 h-4.5" /> : <BellRing className="w-4.5 h-4.5" />}
                        </div>
                        <div>
                            <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-bold text-slate-900 text-base">
                                    {isTransport ? `Điều Phối Xe #${item.id}` : `Yêu Cầu Phục Vụ #${item.id}`}
                                </h3>
                                <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[11px] font-bold">
                                    {item.room_number && item.room_number !== 'Chưa gán phòng'
                                        ? `Phòng ${item.room_number}`
                                        : 'Chờ nhận phòng'}
                                </span>
                            </div>
                            <p className="text-xs text-slate-400 mt-0.5">
                                Đơn đặt #{item.booking_code} • Khách: {item.guest_name || 'Khách lưu trú'}
                                {item.guest_phone ? ` (${item.guest_phone})` : ''}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition cursor-pointer shrink-0"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Modal Body */}
                <div className="p-5 overflow-y-auto flex-1 space-y-3.5 text-xs">
                    {/* SLA Overdue Banner if applicable */}
                    {sla && (
                        <div className={`p-3 rounded-2xl border flex items-center gap-2.5 ${sla.pill}`}>
                            <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                            <div>
                                <strong className="font-bold">Cảnh báo SLA:</strong> {sla.label} — Yêu cầu đang vượt thời gian tiêu chuẩn phục vụ phòng.
                            </div>
                        </div>
                    )}

                    {/* Service Item Summary Card */}
                    <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                                    {item.category_name || 'Dịch vụ'}
                                </span>
                                <h4 className="font-bold text-slate-900 text-sm mt-0.5">
                                    {item.service_name}
                                </h4>
                            </div>
                            <span
                                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border inline-flex items-center gap-1.5 ${
                                    STATUS_META[item.status]?.pill || 'bg-slate-100 text-slate-600'
                                }`}
                            >
                                <StatusIcon className="w-3.5 h-3.5" />
                                <span>{statusLabel}</span>
                            </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-200/60 text-center">
                            <div className="bg-white p-2 rounded-xl border border-slate-100">
                                <span className="text-[10px] text-slate-400 block">Số lượng</span>
                                <strong className="text-xs text-slate-800 font-bold">
                                    x{item.quantity || 1} {isTransport ? 'chuyến' : 'suất'}
                                </strong>
                            </div>
                            <div className="bg-white p-2 rounded-xl border border-slate-100">
                                <span className="text-[10px] text-slate-400 block">Đơn giá</span>
                                <strong className="text-xs text-slate-800 font-bold">
                                    {formatCurrency(item.unit_price || 0)}
                                </strong>
                            </div>
                            <div className="bg-white p-2 rounded-xl border border-slate-100">
                                <span className="text-[10px] text-slate-400 block">Thành tiền</span>
                                <strong className="text-xs text-rose-600 font-bold">
                                    {formatCurrency(item.total_price || 0)}
                                </strong>
                            </div>
                        </div>
                    </div>

                    {/* Payment & Room Status */}
                    <div className="grid grid-cols-2 gap-3">
                        <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                            <span className="text-[10px] text-slate-400 block font-semibold uppercase">Trạng thái thanh toán</span>
                            <div className="mt-1 flex items-center gap-1.5">
                                <span className={`w-2 h-2 rounded-full ${item.is_paid ? 'bg-emerald-500' : 'bg-amber-500'}`}></span>
                                <strong className={`text-xs ${item.is_paid ? 'text-emerald-700' : 'text-amber-700'}`}>
                                    {item.is_paid ? 'Đã thanh toán' : 'Chưa thu (Tính vào phòng)'}
                                </strong>
                            </div>
                        </div>
                        <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                            <span className="text-[10px] text-slate-400 block font-semibold uppercase">Thời gian gửi yêu cầu</span>
                            <strong className="text-xs text-slate-800 mt-1 block">
                                {formatTimeAgo(item.created_at)}
                            </strong>
                        </div>
                    </div>

                    {/* Nhân viên phụ trách & Giao việc hiện trường */}
                    <div className="p-3.5 bg-teal-50/60 rounded-2xl border border-teal-200/80 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                                <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                    item.assigned_staff_name
                                        ? 'bg-teal-600 text-white'
                                        : 'bg-slate-200 text-slate-500'
                                }`}>
                                    {item.assigned_staff_name ? (
                                        <UserCheck className="w-3.5 h-3.5" />
                                    ) : (
                                        <UserPlus className="w-3.5 h-3.5" />
                                    )}
                                </div>
                                <div className="min-w-0">
                                    <span className="text-[10px] text-teal-800/80 font-bold uppercase tracking-wider block">
                                        Nhân viên tiếp nhận / phụ trách
                                    </span>
                                    <strong className={`text-xs block truncate ${
                                        item.assigned_staff_name ? 'text-teal-950' : 'text-slate-500 italic font-medium'
                                    }`}>
                                        {item.assigned_staff_name || 'Chưa có nhân viên tiếp nhận'}
                                    </strong>
                                </div>
                            </div>
                            {item.assigned_staff_name && (
                                <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 border border-teal-200 text-[10px] font-bold shrink-0">
                                    Đã phân công
                                </span>
                            )}
                        </div>

                        {canAssignStaff && !isClosedOrder && (
                            <div className="pt-2 border-t border-teal-200/60 space-y-2">
                                {isAssignLocked ? (
                                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-xl">
                                        <Lock className="w-3.5 h-3.5 shrink-0" />
                                        <span>
                                            {lockReason === 'NO_ROOM'
                                                ? 'Cần gán số phòng trước khi giao việc cho nhân viên.'
                                                : 'Cần đợi khách Check-in trước khi giao đơn ăn uống / spa.'}
                                        </span>
                                    </div>
                                ) : assignableStaff.length === 0 ? (
                                    <p className="text-[11px] text-slate-500 italic">
                                        Chưa có nhân viên hiện trường nào đang hoạt động để giao việc.
                                    </p>
                                ) : (
                                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                        <select
                                            value={selectedStaffId}
                                            onChange={(e) => setSelectedStaffId(e.target.value)}
                                            disabled={isAssigningStaff}
                                            className="flex-1 px-2.5 py-2 bg-white border border-teal-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/30 cursor-pointer"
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
                                            className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-45 disabled:cursor-not-allowed shadow-xs active:scale-95"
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
                        )}
                    </div>

                    {/* Scheduled Delivery / Pickup Banner */}
                    {item.is_scheduled && item.request_time && (
                        <div className="p-3 bg-blue-50/80 rounded-2xl border border-blue-200 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                                    <Clock className="w-3.5 h-3.5" />
                                </div>
                                <div>
                                    <span className="text-[10px] text-blue-700 font-bold uppercase tracking-wider block">
                                        {isTransport ? 'Giờ đón khách dự kiến' : 'Lịch hẹn phục vụ khách'}
                                    </span>
                                    <strong className="text-xs font-black text-blue-950">
                                        {new Date(item.request_time).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} • {new Date(item.request_time).toLocaleDateString('vi-VN')}
                                    </strong>
                                </div>
                            </div>
                            <span className="text-[10px] font-bold text-blue-700 bg-white px-2 py-0.5 rounded-lg border border-blue-200">
                                {isTransport ? 'Lịch đón xe' : 'Hẹn giờ giao'}
                            </span>
                        </div>
                    )}

                    {/* THÔNG TIN CHUYẾN XE CỦA KHÁCH & FORM ĐIỀU PHỐI TÀI XẾ */}
                    {isTransport && (
                        <div className="space-y-3">
                            {transportInfo && (transportInfo.trip_type_display || transportInfo.flight_code || transportInfo.pickup_location) && (
                                <div className="p-3.5 bg-sky-50/80 rounded-2xl border border-sky-200 space-y-2">
                                    <div className="flex items-center gap-1.5 text-sky-900 font-bold text-[11px] uppercase tracking-wider">
                                        <Plane className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                        <span>Lịch trình chuyến xe khách cung cấp</span>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-800">
                                        {transportInfo.trip_type_display && (
                                            <div>
                                                <span className="text-slate-500 text-[10px] block">Chiều di chuyển</span>
                                                <strong className="text-sky-950">{transportInfo.trip_type_display}</strong>
                                            </div>
                                        )}
                                        {transportInfo.flight_code && (
                                            <div>
                                                <span className="text-slate-500 text-[10px] block">Mã chuyến bay / tàu</span>
                                                <strong className="font-mono text-indigo-800 bg-white px-2 py-0.5 rounded border border-sky-200 inline-block mt-0.5">
                                                    {transportInfo.flight_code}
                                                </strong>
                                            </div>
                                        )}
                                        {transportInfo.pickup_location && (
                                            <div className="sm:col-span-2">
                                                <span className="text-slate-500 text-[10px] block">Điểm đón / Cổng đón</span>
                                                <strong className="text-slate-900 flex items-center gap-1 mt-0.5">
                                                    <MapPin className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                                    <span>{transportInfo.pickup_location}</span>
                                                </strong>
                                            </div>
                                        )}
                                        {(transportInfo.passengers || transportInfo.luggage) && (
                                            <div className="sm:col-span-2 text-[11px] text-slate-700">
                                                Hành khách: <strong>{transportInfo.passengers || '—'} người</strong>
                                                {transportInfo.luggage ? <> • Hành lý: <strong>{transportInfo.luggage}</strong></> : null}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                            {item.status !== 'cancelled' && (
                                <div className="p-3.5 bg-emerald-50/70 rounded-2xl border border-emerald-200 space-y-2.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 text-emerald-950 font-bold text-[11px] uppercase tracking-wider">
                                            <Car className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                            <span>Điều phối Tài xế &amp; Biển số xe (Gửi về máy khách)</span>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        <div>
                                            <label className="block text-[10px] font-bold text-slate-600 mb-1">Tên tài xế</label>
                                            <input
                                                type="text"
                                                value={driverName}
                                                onChange={(e) => setDriverName(e.target.value)}
                                                disabled={item.status === 'completed'}
                                                placeholder="VD: Nguyễn Văn Tài"
                                                className="w-full px-2.5 py-1.5 bg-white border border-emerald-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-emerald-500 disabled:opacity-60"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] font-bold text-slate-600 mb-1">SĐT tài xế</label>
                                            <div className="relative">
                                                <Phone className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                                <input
                                                    type="text"
                                                    value={driverPhone}
                                                    onChange={(e) => setDriverPhone(e.target.value)}
                                                    disabled={item.status === 'completed'}
                                                    placeholder="0905..."
                                                    className="w-full pl-7 pr-2.5 py-1.5 bg-white border border-emerald-200 rounded-xl text-xs font-mono text-slate-900 focus:outline-none focus:border-emerald-500 disabled:opacity-60"
                                                />
                                            </div>
                                        </div>
                                        <div>
                                            <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                                Biển số xe <span className="text-rose-500">*</span>
                                            </label>
                                            <input
                                                type="text"
                                                value={vehiclePlate}
                                                onChange={(e) => {
                                                    setVehiclePlate(e.target.value.toUpperCase());
                                                    if (dispatchValidationError) setDispatchValidationError('');
                                                }}
                                                disabled={item.status === 'completed'}
                                                placeholder="VD: 43A-567.89"
                                                className={`w-full px-2.5 py-1.5 bg-white border rounded-xl text-xs font-mono font-bold uppercase text-emerald-950 focus:outline-none disabled:opacity-60 ${
                                                    dispatchValidationError && !vehiclePlate.trim()
                                                        ? 'border-rose-400 ring-2 ring-rose-100 focus:border-rose-500'
                                                        : 'border-emerald-200 focus:border-emerald-500'
                                                }`}
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                                Loại xe / Màu xe <span className="text-rose-500">*</span>
                                            </label>
                                            <input
                                                type="text"
                                                value={vehicleType}
                                                onChange={(e) => {
                                                    setVehicleType(e.target.value);
                                                    if (dispatchValidationError) setDispatchValidationError('');
                                                }}
                                                disabled={item.status === 'completed'}
                                                placeholder="VD: Kia Carnival 7 chỗ Đen"
                                                className={`w-full px-2.5 py-1.5 bg-white border rounded-xl text-xs text-slate-900 focus:outline-none disabled:opacity-60 ${
                                                    dispatchValidationError && !vehicleType.trim()
                                                        ? 'border-rose-400 ring-2 ring-rose-100 focus:border-rose-500'
                                                        : 'border-emerald-200 focus:border-emerald-500'
                                                }`}
                                            />
                                        </div>
                                        {dispatchValidationError && (
                                            <div className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold">
                                                {dispatchValidationError}
                                            </div>
                                        )}
                                        {item.status !== 'completed' && (
                                            <div className="sm:col-span-2 flex flex-wrap items-center gap-1.5 pt-0.5">
                                                <span className="text-[10px] font-semibold text-emerald-800/80">Chọn nhanh xe:</span>
                                                {['Sedan 4 chỗ', 'SUV 7 chỗ', 'Limousine 9 chỗ', 'Xe 16 chỗ'].map((preset) => (
                                                    <button
                                                        key={preset}
                                                        type="button"
                                                        onClick={() => setVehicleType(preset)}
                                                        className={`px-2 py-0.5 rounded-lg text-[10.5px] font-bold border transition cursor-pointer ${
                                                            vehicleType === preset
                                                                ? 'bg-emerald-600 text-white border-emerald-600'
                                                                : 'bg-white text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                                                        }`}
                                                    >
                                                        {preset}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                    {item.status !== 'completed' && onSaveTransportDispatch && (
                                        <div className="flex justify-end pt-0.5">
                                            <button
                                                type="button"
                                                disabled={isSavingDispatch}
                                                onClick={handleSaveDispatch}
                                                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer disabled:opacity-50"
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
                                </div>
                            )}
                        </div>
                    )}

                    {/* Guest Special Request Note */}
                    <div className="p-3.5 bg-amber-50/60 rounded-2xl border border-amber-200/70">
                        <div className="flex items-center gap-1.5 text-amber-800 font-bold text-[11px] mb-1">
                            <MessageSquare className="w-3.5 h-3.5 text-amber-700" />
                            <span>Ghi chú của khách hàng</span>
                        </div>
                        <p className="text-xs text-amber-900 italic">
                            {item.note ? `"${item.note}"` : 'Không có ghi chú đặc biệt.'}
                        </p>
                    </div>
                </div>

                {/* Modal Footer Actions */}
                <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
                    <button
                        type="button"
                        onClick={() => onPrintSlip && onPrintSlip(item)}
                        className="px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                        title="In phiếu phục vụ phòng cho bộ phận bếp / điều vận"
                    >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{isTransport ? 'In Lệnh Điều Xe' : 'In Phiếu Order'}</span>
                    </button>

                    <div className="flex items-center gap-2">
                        {item.status === 'pending' && (
                            <button
                                type="button"
                                onClick={() => handleActionWithDispatch('in_progress')}
                                className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-xs flex items-center gap-1.5"
                            >
                                <span>{isTransport ? 'Điều phối xe' : 'Bắt đầu làm'}</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                        )}
                        {item.status === 'in_progress' && (
                            <button
                                type="button"
                                onClick={() => handleActionWithDispatch('delivering')}
                                className="px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-xs flex items-center gap-1.5"
                            >
                                {isTransport ? <Car className="w-3.5 h-3.5" /> : <BellRing className="w-3.5 h-3.5" />}
                                <span>{isTransport ? 'Xe xuất phát đón' : 'Giao phòng'}</span>
                            </button>
                        )}
                        {item.status === 'delivering' && (
                            <button
                                type="button"
                                onClick={() => handleActionWithDispatch('completed')}
                                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-xs flex items-center gap-1.5"
                            >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{isTransport ? 'Hoàn tất chuyến' : 'Hoàn tất'}</span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer"
                        >
                            Đóng
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

