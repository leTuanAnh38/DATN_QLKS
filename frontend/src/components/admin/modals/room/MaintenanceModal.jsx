import React, { useState, useEffect } from 'react';
import {
    Wrench,
    AlertTriangle,
    CheckCircle2,
    X,
    User,
    ShieldAlert,
    Sparkles,
    Clock,
    ArrowRightLeft,
    Plus,
    Snowflake,
    Droplets,
    Zap,
    Tv,
    DoorOpen,
    UserCheck,
    UserPlus,
    Loader2
} from 'lucide-react';

const COMMON_EQUIPMENTS = [
    'Điều hòa / Máy lạnh',
    'Vòi sen / Củ sen tắm',
    'Bồn cầu / Thiết bị vệ sinh',
    'Smart TV / Điều khiển TV',
    'Bình nóng lạnh',
    'Khóa thẻ từ phòng',
    'Két sắt điện tử',
    'Tủ lạnh Mini Bar',
    'Đèn chiếu sáng / Bóng đèn',
    'Ấm đun nước siêu tốc',
    'Gương tắm / Cửa kính',
    'Bàn ghế / Giường nệm'
];

const ISSUE_TYPES = [
    { value: 'ac', label: 'Điều hòa / Thông gió', icon: Snowflake },
    { value: 'plumbing', label: 'Nước & Vệ sinh', icon: Droplets },
    { value: 'electric', label: 'Điện & Chiếu sáng', icon: Zap },
    { value: 'electronics', label: 'Điện tử (TV, Két...)', icon: Tv },
    { value: 'furniture', label: 'Nội thất & Khóa cửa', icon: DoorOpen },
    { value: 'other', label: 'Khác', icon: Wrench },
];

export default function MaintenanceModal({
    isOpen,
    onClose,
    room,
    mode = 'create', // 'create' | 'complete'
    ticket = null,
    onSuccess,
    onOpenChangeRoom,
    assignableTechnicians = [],
    canAssignTechnician = false,
    onAssignTechnician
}) {
    const [equipmentName, setEquipmentName] = useState('');
    const [issueType, setIssueType] = useState('ac');
    const [description, setDescription] = useState('');
    const [partsReplaced, setPartsReplaced] = useState('');
    const [cost, setCost] = useState('');
    const [isGuestFault, setIsGuestFault] = useState(false);
    const [note, setNote] = useState('');
    const [selectedTechId, setSelectedTechId] = useState('');
    const [isAssigningTech, setIsAssigningTech] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');

    // Pre-fill form khi mở modal
    useEffect(() => {
        if (!isOpen) return;

        setErrorMessage('');
        setIsSubmitting(false);

        if (mode === 'complete' && ticket) {
            setEquipmentName(ticket.equipment_name || '');
            setIssueType(ticket.issue_type || 'ac');
            setDescription(ticket.description || '');
            setPartsReplaced(ticket.parts_replaced || '');
            setCost(ticket.cost ? String(ticket.cost) : '');
            setIsGuestFault(Boolean(ticket.is_guest_fault));
            setNote(ticket.note || '');
            setSelectedTechId(ticket.technician ? String(ticket.technician) : '');
        } else {
            // Mode create
            setEquipmentName('');
            setIssueType('ac');
            setDescription('');
            setPartsReplaced('');
            setCost('');
            setIsGuestFault(Boolean(room?.status === 'occupied'));
            setNote('');
            setSelectedTechId('');
        }
    }, [isOpen, mode, ticket, room]);

    if (!isOpen || !room) return null;

    const currentBooking = room.current_booking;
    const isOccupied = Boolean(currentBooking || room?.status === 'occupied');
    const parsedCost = parseInt(String(cost).replace(/\D/g, ''), 10) || 0;
    const isMissingGuestFaultCost = isGuestFault && parsedCost <= 0;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setErrorMessage('');

        if (mode === 'create' && !equipmentName.trim()) {
            setErrorMessage('Vui lòng nhập tên thiết bị bị hư hỏng.');
            return;
        }

        const numCost = parseInt(String(cost).replace(/\D/g, ''), 10) || 0;
        if (isGuestFault && numCost <= 0) {
            setErrorMessage('Vui lòng nhập chi phí bồi thường lớn hơn 0 đ hoặc bỏ tích mục khách hàng bồi thường trước khi gửi phiếu.');
            return;
        }

        setIsSubmitting(true);
        try {
            if (mode === 'create') {
                const payload = {
                    room_id: room.id,
                    equipment_name: equipmentName.trim(),
                    issue_type: issueType,
                    description: description.trim(),
                    parts_replaced: partsReplaced.trim(),
                    cost: numCost,
                    is_guest_fault: isGuestFault,
                    booking_id: isGuestFault && currentBooking ? currentBooking.id : null,
                    ...(canAssignTechnician && selectedTechId ? { technician_id: Number(selectedTechId) } : {})
                };
                await onSuccess(payload, 'create');
            } else {
                // Mode complete
                const payload = {
                    ticket_id: ticket?.id,
                    parts_replaced: partsReplaced.trim(),
                    cost: numCost,
                    is_guest_fault: isGuestFault,
                    note: note.trim()
                };
                await onSuccess(payload, 'complete');
            }
            onClose();
        } catch (err) {
            setErrorMessage(err.message || 'Thao tác bảo trì thất bại.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const formatCurrencyInput = (val) => {
        const numbersOnly = String(val).replace(/\D/g, '');
        if (!numbersOnly) return '';
        return Number(numbersOnly).toLocaleString('vi-VN');
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn"
            onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
        >
            <div
                className="relative w-full max-w-[600px] bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden max-h-[90vh] flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                {/* 1. Header (Fixed non-scrolling) */}
                <div className={`px-5 py-4 border-b shrink-0 flex items-center justify-between ${mode === 'create'
                        ? 'bg-white border-slate-100'
                        : 'bg-gradient-to-r from-blue-50/70 to-indigo-50/60 border-blue-200/80'
                    }`}>
                    <div className="flex items-center gap-3">
                        <div className={`w-11 h-11 rounded-xl flex items-center justify-center border shrink-0 ${mode === 'create'
                                ? 'bg-amber-50 text-amber-600 border-amber-200/80'
                                : 'bg-blue-50 text-blue-600 border-blue-200/80'
                            }`}>
                            <Wrench className="w-5 h-5" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-bold text-base sm:text-lg text-slate-900 tracking-tight">
                                    {mode === 'create'
                                        ? `Bảo Trì Phòng ${room.room_number}`
                                        : `Hoàn Tất Sửa Chữa P.${room.room_number}`}
                                </h3>
                                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${mode === 'create'
                                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                                        : 'bg-blue-50 text-blue-700 border-blue-200'
                                    }`}>
                                    {mode === 'create' ? (
                                        <>
                                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                                            <span>Báo sự cố</span>
                                        </>
                                    ) : (
                                        <>
                                            <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
                                            <span>Nghiệm thu</span>
                                        </>
                                    )}
                                </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Tầng {room.floor} • Hạng phòng: {room.category_name}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition cursor-pointer font-bold text-sm shrink-0"
                        title="Đóng"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Form wrapper */}
                <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0 overflow-hidden">
                    {/* 2. Scrollable Body */}
                    <div className="p-4 sm:px-5 sm:py-4 space-y-4 text-xs text-slate-800 overflow-y-auto flex-1">
                        {errorMessage && (
                            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl flex items-center gap-2 font-medium">
                                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
                                <span>{errorMessage}</span>
                            </div>
                        )}

                        {/* Hướng dẫn vận hành khi phòng đang có khách lưu trú */}
                        {currentBooking && (
                            <div className="p-3.5 bg-amber-50/40 border border-amber-200 rounded-xl flex items-start gap-3">
                                <div className="w-8 h-8 rounded-lg bg-amber-100/80 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                                    <User className="w-4 h-4" />
                                </div>
                                <div className="flex-1 text-xs">
                                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                                        <span className="font-bold text-slate-900">
                                            Phòng có khách đang ở: <span className="text-amber-900">{currentBooking.guest_name}</span>
                                        </span>
                                        <span className="font-mono text-[11px] font-semibold text-amber-800 bg-white px-2 py-0.5 rounded border border-amber-200">
                                            #{currentBooking.booking_code}
                                        </span>
                                    </div>
                                    <div className="text-[11px] text-slate-600 mt-1 space-y-0.5 leading-relaxed">
                                        <p>
                                            • <strong>Sửa nhanh tại chỗ:</strong> Kỹ thuật vào xử lý. Sau khi dọn dẹp xong, hệ thống tự động giữ nguyên trạng thái <strong>Đang ở</strong>.
                                        </p>
                                        <p>
                                            • <strong>Sự cố nặng:</strong> Vui lòng sử dụng tính năng <strong>Đổi phòng</strong> cho khách trước khi cách ly phòng dài ngày.
                                        </p>
                                    </div>
                                    {onOpenChangeRoom && (
                                        <div className="pt-2.5">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    onClose();
                                                    onOpenChangeRoom({
                                                        room,
                                                        booking: currentBooking,
                                                        reason: equipmentName ? `Hỏng thiết bị: ${equipmentName}` : 'Sự cố thiết bị phòng cần bảo trì',
                                                        issueType: issueType,
                                                        equipment: equipmentName
                                                    });
                                                }}
                                                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs shadow-2xs transition inline-flex items-center gap-1.5 cursor-pointer"
                                            >
                                                <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
                                                <span>Sự cố nặng? Đổi phòng cho khách ngay</span>
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Mode Create: Chọn thiết bị hỏng */}
                        {mode === 'create' ? (
                            <>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">
                                        Tên thiết bị hư hỏng <span className="text-rose-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="Ví dụ: Điều hòa Daikin, Củ sen tắm, Smart TV..."
                                        value={equipmentName}
                                        onChange={(e) => setEquipmentName(e.target.value)}
                                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-amber-500 focus:bg-white font-bold text-slate-900 text-sm"
                                    />

                                    {/* Gợi ý nhanh các thiết bị thông dụng */}
                                    <div className="mt-2 flex flex-wrap gap-1.5">
                                        <span className="text-[10px] text-slate-400 py-0.5 mr-1 font-semibold">Gợi ý nhanh:</span>
                                        {COMMON_EQUIPMENTS.slice(0, 8).map((eq) => (
                                            <button
                                                type="button"
                                                key={eq}
                                                onClick={() => setEquipmentName(eq)}
                                                className="inline-flex items-center gap-1 text-[10px] bg-slate-100 hover:bg-amber-100 hover:text-amber-800 text-slate-600 px-2 py-0.5 rounded-lg border border-slate-200 transition cursor-pointer font-medium"
                                            >
                                                <Plus className="w-2.5 h-2.5" />
                                                <span>{eq}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Phân loại sự cố */}
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1.5">
                                        Phân loại sự cố kỹ thuật
                                    </label>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                        {ISSUE_TYPES.map((t) => {
                                            const IconComp = t.icon;
                                            const isSelected = issueType === t.value;
                                            return (
                                                <button
                                                    type="button"
                                                    key={t.value}
                                                    onClick={() => setIssueType(t.value)}
                                                    className={`px-2.5 py-2.5 rounded-xl border text-left flex items-center gap-2 transition cursor-pointer ${isSelected
                                                            ? 'bg-amber-50 border-amber-300 text-amber-900 font-semibold ring-2 ring-amber-400/20'
                                                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                                                        }`}
                                                >
                                                    <IconComp className={`w-4 h-4 shrink-0 ${isSelected ? 'text-amber-700' : 'text-slate-500'}`} />
                                                    <span className="text-[11.5px] leading-snug sm:whitespace-nowrap">{t.label}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Mô tả chi tiết lỗi */}
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">
                                        Mô tả hiện trạng sự cố
                                    </label>
                                    <textarea
                                        rows={2}
                                        placeholder="Chi tiết biểu hiện hỏng (VD: Điều hòa không phả hơi lạnh, quạt gió kêu to, vòi sen bị nứt cần gạt...)"
                                        value={description}
                                        onChange={(e) => setDescription(e.target.value)}
                                        className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-amber-500 focus:bg-white text-slate-800"
                                    />
                                </div>

                                {/* Giao sẵn cho Kỹ thuật viên khi lập phiếu (Chỉ Lễ tân / Quản lý / Admin) */}
                                {canAssignTechnician && assignableTechnicians.length > 0 && (
                                    <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-1.5">
                                        <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                                            <UserPlus className="w-3.5 h-3.5 text-slate-500" />
                                            <span>Phân công Kỹ thuật viên xử lý (Tùy chọn)</span>
                                        </label>
                                        <select
                                            value={selectedTechId}
                                            onChange={(e) => setSelectedTechId(e.target.value)}
                                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:bg-white focus:border-amber-500 cursor-pointer"
                                        >
                                            <option value="">-- Để trống (Kỹ thuật viên tự tiếp nhận trên App) --</option>
                                            {assignableTechnicians.map((s) => (
                                                <option key={s.id} value={s.id}>
                                                    {s.full_name} — {s.role_display}
                                                    {s.shift ? ` (${s.shift})` : ''} • Đang sửa {s.active_tickets_count || 0} phiếu
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                            </>
                        ) : (
                            /* Mode Complete: Hiển thị tóm tắt phiếu bảo trì */
                            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2.5">
                                <div className="flex items-center justify-between text-xs">
                                    <span className="text-slate-500 font-medium">Phiếu bảo trì:</span>
                                    <span className="font-mono font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded border border-blue-200">
                                        #{ticket?.ticket_code || 'MT-ACTIVE'}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between text-xs">
                                    <span className="text-slate-500 font-medium">Thiết bị cần sửa:</span>
                                    <span className="font-bold text-slate-900 text-sm">
                                        {ticket?.equipment_name || equipmentName}
                                    </span>
                                </div>
                                {ticket?.description && (
                                    <p className="text-[11px] text-slate-600 bg-white p-2.5 rounded-xl border border-slate-200/80 italic">
                                        "{ticket.description}"
                                    </p>
                                )}

                                {/* Kỹ thuật viên tiếp nhận + Giao / Chuyển giao KTV */}
                                <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                                    <div className="flex items-center justify-between gap-2 text-xs">
                                        <span className="text-slate-700 font-semibold flex items-center gap-1.5">
                                            {ticket?.technician_name ? (
                                                <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                            ) : (
                                                <UserPlus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                            )}
                                            <span>Kỹ thuật viên tiếp nhận:</span>
                                        </span>
                                        <strong className={ticket?.technician_name ? 'text-slate-900 font-bold' : 'text-slate-500 italic font-medium'}>
                                            {ticket?.technician_name || 'Chưa có KTV nhận'}
                                        </strong>
                                    </div>
                                    {canAssignTechnician && ticket?.id && onAssignTechnician && assignableTechnicians.length > 0 && (
                                        <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                                            <select
                                                value={selectedTechId}
                                                onChange={(e) => setSelectedTechId(e.target.value)}
                                                disabled={isAssigningTech}
                                                className="flex-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-medium text-slate-800 focus:outline-none focus:bg-white focus:border-blue-500 cursor-pointer"
                                            >
                                                <option value="">-- Chọn KTV để giao / đổi người --</option>
                                                {assignableTechnicians.map((s) => (
                                                    <option key={s.id} value={s.id}>
                                                        {s.full_name} — {s.role_display} ({s.active_tickets_count || 0} phiếu)
                                                    </option>
                                                ))}
                                            </select>
                                            <button
                                                type="button"
                                                disabled={
                                                    isAssigningTech ||
                                                    !selectedTechId ||
                                                    String(selectedTechId) === String(ticket?.technician || '')
                                                }
                                                onClick={async () => {
                                                    setIsAssigningTech(true);
                                                    try {
                                                        await onAssignTechnician(ticket.id, Number(selectedTechId));
                                                    } finally {
                                                        setIsAssigningTech(false);
                                                    }
                                                }}
                                                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold transition cursor-pointer inline-flex items-center gap-1 shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
                                            >
                                                {isAssigningTech ? <Loader2 className="w-3 h-3 animate-spin" /> : <UserCheck className="w-3 h-3" />}
                                                <span>{ticket?.technician ? 'Đổi KTV' : 'Giao KTV'}</span>
                                            </button>
                                        </div>
                                    )}
                                </div>

                                <div className="flex items-center gap-1.5 text-[10px] text-slate-400 pt-1">
                                    <Clock className="w-3 h-3" />
                                    <span>Thời gian tiếp nhận: {ticket?.start_date ? new Date(ticket.start_date).toLocaleString('vi-VN') : 'Hôm nay'}</span>
                                </div>
                            </div>
                        )}

                        {/* Vật tư thay thế */}
                        <div>
                            <label className="block font-bold text-slate-700 mb-1">
                                Vật tư thay thế / Phụ tùng lắp mới
                            </label>
                            <input
                                type="text"
                                placeholder="Ví dụ: 1 Củ sen Inax, 1 Tụ kích 35uF, 2 Bóng led âm trần..."
                                value={partsReplaced}
                                onChange={(e) => setPartsReplaced(e.target.value)}
                                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 focus:bg-white text-slate-900"
                            />
                        </div>

                        {/* Chi phí & Trách nhiệm đền bù */}
                        <div className="p-4 bg-slate-50/80 rounded-xl border border-slate-200 space-y-3">
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex-1">
                                    <label className="block font-bold text-slate-700 mb-1">
                                        Chi phí thay thế / Sửa chữa (đ)
                                    </label>
                                    <div className="relative">
                                        <input
                                            type="text"
                                            placeholder="0"
                                            value={formatCurrencyInput(cost)}
                                            onChange={(e) => {
                                                setCost(e.target.value);
                                                if (errorMessage) setErrorMessage('');
                                            }}
                                            className={`w-full pl-3.5 pr-9 py-2 bg-white border rounded-xl font-bold text-slate-900 text-sm tabular-nums focus:outline-none ${isMissingGuestFaultCost
                                                    ? 'border-amber-400 focus:border-amber-500'
                                                    : 'border-slate-200 focus:border-blue-600'
                                                }`}
                                        />
                                        <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-semibold pointer-events-none">
                                            đ
                                        </span>
                                    </div>
                                    {isMissingGuestFaultCost && (
                                        <p className="mt-1.5 text-[11px] font-medium text-amber-700 flex items-center gap-1">
                                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                            <span>Vui lòng nhập chi phí bồi thường lớn hơn 0 đ.</span>
                                        </p>
                                    )}
                                </div>
                            </div>

                            {/* Tùy chọn trách nhiệm chi trả: Khách đền bù hay Khách sạn chịu phí */}
                            <div className="pt-2 border-t border-slate-200/60">
                                <label className="flex items-start gap-2.5 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={isGuestFault}
                                        onChange={(e) => setIsGuestFault(e.target.checked)}
                                        className="mt-0.5 rounded text-rose-600 focus:ring-rose-500 w-4 h-4 cursor-pointer"
                                    />
                                    <div>
                                        <span className="font-bold text-rose-700 block">
                                            Do khách hàng làm hư hỏng (Khách bồi thường)
                                        </span>
                                        <p className="text-[10px] text-slate-500 mt-0.5 leading-relaxed">
                                            Nếu tích chọn, số tiền này sẽ được <strong>tự động thêm vào hóa đơn thanh toán phòng</strong> của khách khi làm thủ tục Check-out.
                                        </p>
                                    </div>
                                </label>

                                {/* Thông tin đơn đặt phòng nếu khách làm hỏng */}
                                {isGuestFault && currentBooking && (
                                    <div className="mt-2.5 p-2.5 bg-rose-50/80 rounded-xl border border-rose-200 flex items-center justify-between text-xs">
                                        <div className="flex items-center gap-2">
                                            <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                                            <span className="font-bold text-slate-800">
                                                Khách đang ở: {currentBooking.guest_name}
                                            </span>
                                        </div>
                                        <span className="font-mono text-[10px] font-bold text-rose-700 bg-white px-2 py-0.5 rounded border border-rose-200">
                                            #{currentBooking.booking_code}
                                        </span>
                                    </div>
                                )}

                                {/* Cảnh báo khi phòng trống nhưng lại tích lỗi do khách */}
                                {isGuestFault && !currentBooking && (
                                    <div className="mt-2.5 p-2.5 bg-amber-50 rounded-xl border border-amber-300 text-xs text-amber-900 flex items-start gap-2.5 animate-fadeIn">
                                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                        <div>
                                            <span className="font-bold block text-amber-950">
                                                Phòng hiện đang trống (Không có khách lưu trú):
                                            </span>
                                            <p className="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                                                • Nếu đây là sự cố do <strong>khách vừa trả phòng</strong> gây ra: Hệ thống sẽ ghi nhận phiếu bồi thường để truy cứu/phạt cọc, nhưng <em>không thể tự động đẩy vào hóa đơn Check-out</em> vì khách đã thanh toán xong.<br />
                                                • Nếu hỏng do <strong>hao mòn tự nhiên / kỹ thuật</strong>: Vui lòng <strong>bỏ tích</strong> ô này để tính vào chi phí bảo dưỡng định kỳ của khách sạn.
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Mode Complete: Ghi chú nghiệm thu */}
                        {mode === 'complete' && (
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">
                                    Ghi chú nghiệm thu kỹ thuật
                                </label>
                                <input
                                    type="text"
                                    placeholder="Ví dụ: Đã test chạy 30 phút ổn định, bàn giao Buồng phòng vệ sinh..."
                                    value={note}
                                    onChange={(e) => setNote(e.target.value)}
                                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 focus:bg-white text-slate-900"
                                />
                            </div>
                        )}

                        {/* Thông báo quy trình chuẩn */}
                        <div className="p-3 bg-blue-50/70 border border-blue-200/80 rounded-xl text-[11px] text-blue-800 leading-relaxed flex items-start gap-2">
                            {mode === 'create' ? (
                                isOccupied ? (
                                    <>
                                        <ShieldAlert className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                                        <span>
                                            <strong>Quy trình xử lý phòng đang có khách:</strong> Phòng {room.room_number} sẽ chuyển sang trạng thái <strong>Bảo trì</strong> để kỹ thuật sửa chữa → hoàn tất tự chuyển sang <strong>Đang dọn dẹp</strong> cho Buồng phòng vệ sinh → dọn xong tự trả về <strong>Đang ở</strong> để khách tiếp tục lưu trú.
                                        </span>
                                    </>
                                ) : (
                                    <>
                                        <ShieldAlert className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                                        <span>
                                            <strong>Cách ly phòng:</strong> Sau khi xác nhận, phòng {room.room_number} sẽ tự động chuyển sang trạng thái <strong>Bảo trì</strong> và bị loại trừ khỏi quỹ phòng bán để tránh khách đặt nhầm.
                                        </span>
                                    </>
                                )
                            ) : (
                                <>
                                    <Sparkles className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                                    <span>
                                        <strong>Quy trình bàn giao:</strong> Sau khi hoàn tất, phòng {room.room_number} sẽ tự động chuyển sang trạng thái <strong>Đang dọn dẹp</strong> để nhân viên Buồng phòng vệ sinh bụi bẩn trước khi mở bán trở lại.
                                    </span>
                                </>
                            )}
                        </div>
                    </div>

                    {/* 3. Sticky Bottom Action Bar */}
                    <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/90 backdrop-blur shrink-0 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
                        <button
                            type="button"
                            onClick={onClose}
                            className="w-full sm:w-auto px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl font-medium transition cursor-pointer text-xs text-center"
                        >
                            Hủy bỏ
                        </button>
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className={`w-full sm:w-auto px-5 py-2 text-white font-semibold rounded-xl shadow-sm transition disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2 text-xs text-center ${mode === 'create'
                                    ? 'bg-amber-600 hover:bg-amber-700'
                                    : 'bg-blue-600 hover:bg-blue-700'
                                }`}
                        >
                            {isSubmitting ? (
                                <span>Đang xử lý...</span>
                            ) : mode === 'create' ? (
                                <>
                                    <Wrench className="w-4 h-4 shrink-0" />
                                    <span>
                                        {isOccupied ? 'Xác nhận & Gửi phiếu kỹ thuật' : 'Xác nhận & Chuyển sang Bảo trì'}
                                    </span>
                                </>
                            ) : (
                                <>
                                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                                    <span>Hoàn tất & Bàn giao Buồng phòng</span>
                                </>
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

