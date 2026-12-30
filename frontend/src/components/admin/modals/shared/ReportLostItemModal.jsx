import React, { useState, useEffect } from 'react';
import {
    Luggage,
    X,
    AlertTriangle,
    Camera,
    Bell,
    Loader2,
    Check
} from 'lucide-react';
import roomService from '../../../../services/roomService';

export default function ReportLostItemModal({ isOpen, onClose, room, initialData = {}, onSuccess }) {
    const [itemName, setItemName] = useState('');
    const [category, setCategory] = useState('electronics');
    const [locationFound, setLocationFound] = useState('');
    const [storageLocation, setStorageLocation] = useState('Két an toàn Lễ tân');
    const [guestName, setGuestName] = useState('');
    const [guestPhone, setGuestPhone] = useState('');
    const [description, setDescription] = useState('');
    const [imageFile, setImageFile] = useState(null);
    const [imagePreview, setImagePreview] = useState(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');

    const booking = room?.current_booking || room?.recent_booking || null;

    useEffect(() => {
        if (isOpen) {
            setItemName(initialData.item_name || '');
            setCategory(initialData.category || 'electronics');
            setLocationFound(initialData.location_found || (room ? `Phòng ${room.room_number}` : ''));
            setStorageLocation(initialData.storage_location || 'Két an toàn Lễ tân');
            setGuestName(initialData.guest_name || booking?.guest_name || '');
            setGuestPhone(initialData.guest_phone || booking?.guest_phone || '');
            setDescription(initialData.description || '');
            setImageFile(null);
            setImagePreview(null);
            setErrorMessage('');
        }
    }, [isOpen, room?.id]);

    if (!isOpen) return null;

    const handleImageChange = (e) => {
        const file = e.target.files?.[0];
        if (file) {
            setImageFile(file);
            const previewUrl = URL.createObjectURL(file);
            setImagePreview(previewUrl);
        }
    };

    const categories = [
        { key: 'electronics', label: 'Thiết bị điện tử (ĐT, Laptop...)' },
        { key: 'valuable', label: 'Đồ giá trị (Tiền, Trang sức...)' },
        { key: 'documents', label: 'Giấy tờ tùy thân (CCCD, Hộ chiếu...)' },
        { key: 'clothing', label: 'Quần áo / Giày dép / Túi xách' },
        { key: 'accessories', label: 'Phụ kiện / Kính mắt / Mỹ phẩm' },
        { key: 'other', label: 'Khác' },
    ];

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!itemName.trim()) {
            setErrorMessage('Vui lòng nhập tên đồ vật nhặt được.');
            return;
        }

        setIsSubmitting(true);
        setErrorMessage('');

        try {
            const formData = new FormData();
            if (room?.id) formData.append('room_id', room.id);
            formData.append('item_name', itemName.trim());
            formData.append('category', category);
            formData.append('location_found', locationFound.trim() || (room ? `Phòng ${room.room_number}` : 'Khu vực khách sạn'));
            formData.append('storage_location', storageLocation.trim() || 'Két an toàn Lễ tân');
            formData.append('guest_name', guestName.trim());
            formData.append('guest_phone', guestPhone.trim());
            formData.append('description', description.trim());
            if (imageFile) {
                formData.append('image', imageFile);
            }

            const res = await roomService.createLostAndFoundItem(formData);
            if (res && res.success) {
                if (onSuccess) {
                    onSuccess(res);
                }
                onClose();
            } else {
                setErrorMessage(res?.message || 'Không thể lưu thông tin đồ thất lạc.');
            }
        } catch (error) {
            console.error('Error reporting lost item:', error);
            setErrorMessage('Đã xảy ra lỗi khi gửi dữ liệu.');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn"
            onClick={(e) => { if (e.target === e.currentTarget && !isSubmitting) onClose?.(); }}
        >
            <div
                className="bg-white w-full max-w-xl rounded-2xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[92vh]"
                onClick={(e) => e.stopPropagation()}
            >
                {/* 1. Header (Fixed non-scrolling) */}
                <div className="px-5 py-3.5 bg-white border-b border-slate-100 text-slate-900 flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-200/80 flex items-center justify-center shrink-0">
                            <Luggage className="w-5 h-5" />
                        </div>
                        <div>
                            <h3 className="font-bold text-base sm:text-lg text-slate-900 tracking-tight">
                                Báo Đồ Khách Thất Lạc
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                                {room ? `Ghi nhận đồ bỏ quên tại Phòng ${room.room_number}` : 'Tiếp nhận tài sản thất lạc tại khách sạn'}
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

                {/* Form Wrapper */}
                <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0 overflow-hidden">
                    {/* 2. Scrollable Body */}
                    <div className="flex-1 overflow-y-auto px-5 py-3.5 space-y-3 text-xs">
                        {errorMessage && (
                            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 flex items-center gap-2 font-medium">
                                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                                <span>{errorMessage}</span>
                            </div>
                        )}

                        {/* Tên vật phẩm */}
                        <div>
                            <label className="block font-bold text-slate-700 mb-1">
                                Tên vật phẩm nhặt được <span className="text-rose-500">*</span>
                            </label>
                            <input
                                type="text"
                                required
                                value={itemName}
                                onChange={(e) => setItemName(e.target.value)}
                                placeholder="VD: Ví da nam Montblanc, Đồng hồ Apple Watch, Củ sạc iPhone 20W..."
                                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                            />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                            {/* Phân loại */}
                            <div className="sm:col-span-7">
                                <label className="block font-bold text-slate-700 mb-1">
                                    Phân loại tài sản
                                </label>
                                <select
                                    value={category}
                                    onChange={(e) => setCategory(e.target.value)}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer"
                                >
                                    {categories.map((c) => (
                                        <option key={c.key} value={c.key}>
                                            {c.label}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {/* Vị trí tìm thấy */}
                            <div className="sm:col-span-5">
                                <label className="block font-bold text-slate-700 mb-1">
                                    Vị trí tìm thấy
                                </label>
                                <input
                                    type="text"
                                    value={locationFound}
                                    onChange={(e) => setLocationFound(e.target.value)}
                                    placeholder="VD: Phòng 302 - Tủ quần áo"
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {/* Thông tin khách (nếu có) */}
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">
                                    Tên khách liên quan (nếu biết)
                                </label>
                                <input
                                    type="text"
                                    value={guestName}
                                    onChange={(e) => setGuestName(e.target.value)}
                                    placeholder="Họ tên khách"
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                                />
                            </div>

                            <div>
                                <label className="block font-bold text-slate-700 mb-1">
                                    Số điện thoại khách
                                </label>
                                <input
                                    type="text"
                                    value={guestPhone}
                                    onChange={(e) => setGuestPhone(e.target.value)}
                                    placeholder="0901234567"
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 tabular-nums focus:outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                                />
                            </div>
                        </div>

                        {/* Nơi cất giữ / Lưu kho */}
                        <div>
                            <label className="block font-bold text-slate-700 mb-1">
                                Nơi lưu kho bảo quản
                            </label>
                            <select
                                value={storageLocation}
                                onChange={(e) => setStorageLocation(e.target.value)}
                                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer"
                            >
                                <option value="Két an toàn Lễ tân">Két an toàn Lễ tân</option>
                                <option value="Kho Buồng phòng tầng 1">Kho Buồng phòng tầng 1</option>
                                <option value="Tủ Lost & Found sảnh chính">Tủ Lost & Found sảnh chính</option>
                                <option value="Phòng Bảo vệ an ninh">Phòng Bảo vệ an ninh</option>
                            </select>
                        </div>

                        {/* Mô tả chi tiết */}
                        <div>
                            <label className="block font-bold text-slate-700 mb-1">
                                Đặc điểm nhận dạng / Mô tả chi tiết
                            </label>
                            <textarea
                                rows={2}
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="Màu sắc, kích thước, vết trầy xước, ốp lưng, tình trạng pin..."
                                className="w-full min-h-[60px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 resize-none"
                            />
                        </div>

                        {/* Ảnh chụp đồ vật */}
                        <div>
                            <label className="block font-bold text-slate-700 mb-1">
                                Ảnh chụp đồ vật (nếu có)
                            </label>
                            <label className="w-full border border-dashed border-slate-300 hover:border-indigo-400 bg-slate-50/70 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition">
                                <div className="flex items-center gap-3 min-w-0">
                                    {imagePreview ? (
                                        <div className="relative w-10 h-10 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0">
                                            <img
                                                src={imagePreview}
                                                alt="Ảnh đồ vật thất lạc"
                                                className="w-full h-full object-cover"
                                            />
                                        </div>
                                    ) : (
                                        <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 text-slate-500 flex items-center justify-center shrink-0">
                                            <Camera className="w-4 h-4" />
                                        </div>
                                    )}
                                    <div className="min-w-0">
                                        {imageFile ? (
                                            <>
                                                <p className="text-xs font-semibold text-slate-800 truncate">
                                                    {imageFile.name}
                                                </p>
                                                <p className="text-[11px] text-slate-500">
                                                    Đã chọn ảnh • Bấm để thay đổi
                                                </p>
                                            </>
                                        ) : (
                                            <>
                                                <p className="text-xs font-medium text-slate-700">
                                                    Tải lên hoặc chụp ảnh đồ vật thất lạc
                                                </p>
                                                <p className="text-[11px] text-slate-400">
                                                    Giúp Lễ tân & khách đối chiếu nhanh chóng
                                                </p>
                                            </>
                                        )}
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                    {imagePreview && (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                setImageFile(null);
                                                setImagePreview(null);
                                            }}
                                            className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 transition cursor-pointer"
                                            title="Gỡ ảnh"
                                        >
                                            <X className="w-3.5 h-3.5" />
                                        </button>
                                    )}
                                    <span className="px-3 py-1.5 bg-white border border-slate-200 hover:border-indigo-300 text-slate-700 font-semibold rounded-lg text-xs shadow-2xs">
                                        {imageFile ? 'Đổi ảnh' : 'Chọn ảnh'}
                                    </span>
                                </div>

                                <input
                                    type="file"
                                    accept="image/*"
                                    onChange={handleImageChange}
                                    className="hidden"
                                />
                            </label>
                        </div>

                        {/* Notification info */}
                        <div className="px-3.5 py-2.5 bg-indigo-50/70 border border-indigo-200/80 rounded-xl text-[11px] text-indigo-900 flex items-start gap-2.5">
                            <Bell className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                            <div className="leading-relaxed">
                                <strong>Thông báo tự động:</strong> Khi gửi phiếu, hệ thống sẽ tự động thông báo đến bộ phận <strong>Lễ tân & Quản lý</strong> để đối soát với khách hàng và hỗ trợ khách nhận lại đồ sớm nhất.
                            </div>
                        </div>
                    </div>

                    {/* 3. Sticky Bottom Action Bar */}
                    <div className="px-5 py-3 bg-slate-50/90 border-t border-slate-100 backdrop-blur flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 shrink-0">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isSubmitting}
                            className="w-full sm:w-auto px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-medium rounded-xl transition cursor-pointer text-xs text-center"
                        >
                            Hủy bỏ
                        </button>
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className="w-full sm:w-auto px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl shadow-sm transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 text-xs text-center"
                        >
                            {isSubmitting ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span>Đang lưu...</span>
                                </>
                            ) : (
                                <>
                                    <Check className="w-4 h-4" />
                                    <span>Lập phiếu lưu kho & Báo Lễ tân</span>
                                </>
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

