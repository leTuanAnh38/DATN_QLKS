import React, { useMemo, useRef, useState } from 'react';
import {
    AlertTriangle,
    CheckCircle2,
    Download,
    FileSpreadsheet,
    FileText,
    Info,
    Loader2,
    Sparkles,
    Table as TableIcon,
    Trash2,
    Upload,
    Users,
    X,
} from 'lucide-react';
import bookingService from '../../services/bookingService';

const ACCEPTED_EXTENSIONS = '.xlsx,.xls,.csv,.tsv,.txt,.pdf,.jpg,.jpeg,.png,.webp';

/**
 * Tách từng dòng văn bản đã dán/trích xuất thành danh sách khách chuẩn hóa.
 * Hỗ trợ Tab, Phẩy, Dấu | hoặc nhiều khoảng trắng; hỗ trợ thêm cột Quốc tịch tùy chọn.
 */
function parseGuestLines(rawText) {
    const raw = (rawText || '').trim();
    if (!raw) return [];

    const lines = raw.split(/\r?\n/).filter((line) => line.trim().length > 0);
    const parsedGuests = [];

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        let parts = line.includes('|')
            ? line.split('|')
            : line.includes('\t')
                ? line.split('\t')
                : line.includes(',')
                    ? line.split(',')
                    : line.split(/\s{2,}/);

        parts = parts.map((p) => p.trim());
        const fullName = (parts[0] || '').replace(/^\d{1,3}\s*[.)\-:]\s*/, '').trim();
        if (!fullName || /^\d+$/.test(fullName)) continue;

        const idCard = (parts[1] || '').replace(/\s+/g, '').toUpperCase();
        const idType = idCard && /[A-Z]/.test(idCard) ? 'PASSPORT' : 'CCCD';

        const genderRaw = (parts[2] || '').toLowerCase();
        let gender = 'Nam';
        if (genderRaw.includes('nữ') || genderRaw.includes('nu') || genderRaw.includes('female') || genderRaw === 'f') {
            gender = 'Nữ';
        } else if (genderRaw.includes('khác') || genderRaw.includes('khac') || genderRaw.includes('other')) {
            gender = 'Khác';
        }

        const dobRaw = (parts[3] || '').trim();
        const dmyMatch = dobRaw.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
        const isoMatch = dobRaw.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/);
        const dobIso = dmyMatch
            ? `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`
            : isoMatch
                ? `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`
                : '';

        const dobDisplay = dobIso
            ? `${dobIso.slice(8, 10)}/${dobIso.slice(5, 7)}/${dobIso.slice(0, 4)}`
            : dobRaw;

        const nationality = (parts[4] || '').trim() || 'Việt Nam';

        parsedGuests.push({
            _lineIndex: i,
            full_name: fullName,
            id_type: idType,
            id_number: idCard,
            gender,
            date_of_birth: dobIso,
            dob_display: dobDisplay,
            nationality,
            is_primary: false,
        });
    }

    return parsedGuests;
}

function formatGuestsToText(guests) {
    const rows = (guests || []).map((g) => {
        const iso = (g.date_of_birth || '').trim();
        const dmy = /^\d{4}-\d{2}-\d{2}$/.test(iso)
            ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
            : iso;
        const nat = (g.nationality || '').trim();
        return {
            name: (g.full_name || '').trim(),
            id: (g.id_number || '').trim(),
            gender: (g.gender || 'Nam').trim(),
            dob: dmy,
            nat: nat && nat.toLowerCase() !== 'việt nam' ? nat : '',
        };
    });

    if (rows.length === 0) return '';

    const hasForeignNat = rows.some((r) => Boolean(r.nat));
    const maxName = Math.max(...rows.map((r) => r.name.length), 10);
    const maxId = Math.max(...rows.map((r) => r.id.length), 12);
    const maxGender = Math.max(...rows.map((r) => r.gender.length), 4);
    const maxDob = Math.max(...rows.map((r) => r.dob.length), 10);

    return rows
        .map((r) => {
            const cols = [
                r.name.padEnd(maxName, ' '),
                r.id.padEnd(maxId, ' '),
                r.gender.padEnd(maxGender, ' '),
                hasForeignNat ? r.dob.padEnd(maxDob, ' ') : r.dob,
            ];
            if (hasForeignNat) {
                cols.push(r.nat || 'Việt Nam');
            }
            return cols.join(' | ').trimEnd();
        })
        .join('\n');
}

export default function GroupGuestImportModal({
    isOpen,
    onClose,
    onApply,
    title,
    mobileTitle,
    subtitle,
    maxCapacity = 0,
    accent = 'indigo', // 'emerald' (Client) | 'indigo' (Admin)
    text,
    onTextChange,
    error,
    onErrorChange,
}) {
    const fileInputRef = useRef(null);
    const [isDragging, setIsDragging] = useState(false);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [viewMode, setViewMode] = useState('text'); // 'text' | 'table'
    const [aiMeta, setAiMeta] = useState(null); // { engine, filename, warnings }

    const parsedGuests = useMemo(() => parseGuestLines(text), [text]);

    const liveStats = useMemo(() => {
        const total = parsedGuests.length;
        let male = 0;
        let female = 0;
        let other = 0;
        let withId = 0;
        const seen = new Set();
        const duplicateIds = [];

        parsedGuests.forEach((g) => {
            if (g.gender === 'Nữ') female += 1;
            else if (g.gender === 'Khác') other += 1;
            else male += 1;

            if (g.id_number) {
                withId += 1;
                if (seen.has(g.id_number) && !duplicateIds.includes(g.id_number)) {
                    duplicateIds.push(g.id_number);
                }
                seen.add(g.id_number);
            }
        });

        return {
            total,
            male,
            female,
            other,
            withId,
            missingId: total - withId,
            duplicateIds,
        };
    }, [parsedGuests]);

    if (!isOpen) return null;

    const isEmerald = accent === 'emerald';
    const isOverCapacity = maxCapacity > 0 && liveStats.total > maxCapacity;

    const handleDownloadSampleCsv = () => {
        const bom = '\uFEFF';
        const rows = [
            ['STT', 'Họ và tên', 'Số CCCD / Hộ chiếu', 'Giới tính', 'Ngày sinh'],
            ['1', 'Nguyễn Văn An', '048095001234', 'Nam', '20/05/1995'],
            ['2', 'Trần Thị Lan', '048198005678', 'Nữ', '20/10/1998'],
            ['3', 'Lê Minh Hoàng', '048092003456', 'Nam', '12/02/1992'],
            ['4', 'Phạm Thu Hà', '048196007890', 'Nữ', '18/06/1996'],
        ];
        const csvContent = bom + rows.map((r) => r.map((v) => `"${v}"`).join(',')).join('\r\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'mau_danh_sach_khach_doan.csv';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const runAiAnalysis = async ({ file = null, rawText = '' }) => {
        if (onErrorChange) onErrorChange('');
        setIsAnalyzing(true);
        try {
            const res = await bookingService.aiParseGroupGuestList({ file, rawText });
            if (!res?.success) {
                if (onErrorChange) {
                    onErrorChange(res?.message || 'Không thể phân tích danh sách khách.');
                }
                return;
            }

            const formatted = res.guests?.length
                ? formatGuestsToText(res.guests)
                : (res.formatted_text || '');

            onTextChange(formatted);
            setAiMeta({
                engine: res.engine || 'heuristic',
                filename: res.filename || (file ? file.name : 'Văn bản đã dán'),
                warnings: Array.isArray(res.warnings) ? res.warnings : [],
                totalExtracted: res.summary?.total_guests ?? (res.guests?.length || 0),
            });
            if (file && formatted) {
                setViewMode('table');
            }
        } finally {
            setIsAnalyzing(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const handleFileSelected = (file) => {
        if (!file || isAnalyzing) return;
        if (file.size > 8 * 1024 * 1024) {
            if (onErrorChange) onErrorChange('Tệp vượt quá dung lượng tối đa 8MB. Vui lòng chọn tệp nhẹ hơn.');
            return;
        }
        runAiAnalysis({ file });
    };

    const handleDrop = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
        const droppedFile = e.dataTransfer?.files?.[0];
        if (droppedFile) handleFileSelected(droppedFile);
    };

    const handleRemovePreviewRow = (lineIndex) => {
        const lines = (text || '').split(/\r?\n/).filter((l) => l.trim().length > 0);
        const nextLines = lines.filter((_, idx) => idx !== lineIndex);
        onTextChange(nextLines.join('\n'));
    };

    const handleSubmit = () => {
        if (onErrorChange) onErrorChange('');
        if (parsedGuests.length === 0) {
            if (onErrorChange) onErrorChange('Vui lòng tải file Excel hoặc dán ít nhất 1 dòng tên khách hợp lệ.');
            return;
        }
        const cleanGuests = parsedGuests.map((item) => ({
            full_name: item.full_name,
            id_type: item.id_type,
            id_number: item.id_number,
            gender: item.gender,
            date_of_birth: item.date_of_birth,
            nationality: item.nationality,
            is_primary: item.is_primary,
        }));
        onApply(cleanGuests, text);
    };

    const handleClose = () => {
        if (isAnalyzing) return;
        if (onErrorChange) onErrorChange('');
        setAiMeta(null);
        setViewMode('text');
        onClose();
    };

    return (
        <div className="fixed inset-0 z-[999999] bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
            <div className="bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[92dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
                {/* HEADER */}
                <div className="flex items-center justify-between px-4 py-3.5 sm:px-6 sm:py-4 border-b border-slate-100 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div
                            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl border flex items-center justify-center shrink-0 shadow-2xs ${
                                isEmerald
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-indigo-50 text-indigo-600 border-indigo-200'
                            }`}
                        >
                            <FileSpreadsheet className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                            <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight truncate">
                                {mobileTitle ? (
                                    <>
                                        <span className="sm:hidden">{mobileTitle}</span>
                                        <span className="hidden sm:inline">{title}</span>
                                    </>
                                ) : (
                                    title
                                )}
                            </h3>
                            {subtitle && (
                                <p className="text-[11px] text-slate-500 line-clamp-1">{subtitle}</p>
                            )}
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleClose}
                        disabled={isAnalyzing}
                        className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-600 transition rounded-xl hover:bg-slate-100 cursor-pointer shrink-0 disabled:opacity-50"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* BODY */}
                <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4">
                    {/* 1. KHU VỰC TẢI FILE AI (KÉO THẢ HOẶC CHỌN FILE) */}
                    <div
                        onDragOver={(e) => {
                            e.preventDefault();
                            setIsDragging(true);
                        }}
                        onDragLeave={() => setIsDragging(false)}
                        onDrop={handleDrop}
                        className={`relative rounded-2xl border-2 border-dashed p-3.5 sm:p-4 transition ${
                            isDragging
                                ? isEmerald
                                    ? 'border-emerald-500 bg-emerald-50/80'
                                    : 'border-indigo-500 bg-indigo-50/80'
                                : isEmerald
                                    ? 'border-emerald-200 bg-emerald-50/40 hover:border-emerald-400'
                                    : 'border-indigo-200 bg-indigo-50/40 hover:border-indigo-400'
                        }`}
                    >
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept={ACCEPTED_EXTENSIONS}
                            className="hidden"
                            onChange={(e) => handleFileSelected(e.target.files?.[0])}
                        />

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0">
                                <div
                                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                        isEmerald
                                            ? 'bg-emerald-100 text-emerald-700'
                                            : 'bg-indigo-100 text-indigo-700'
                                    }`}
                                >
                                    {isAnalyzing ? (
                                        <Loader2 className="w-5 h-5 animate-spin" />
                                    ) : (
                                        <Sparkles className="w-5 h-5" />
                                    )}
                                </div>
                                <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="text-xs sm:text-sm font-bold text-slate-900">
                                            {isAnalyzing
                                                ? 'AI đang đọc tệp & trích xuất danh sách khách...'
                                                : 'Tải file Excel / CSV / Ảnh chụp / PDF để AI tự đọc'}
                                        </span>
                                    </div>
                                    <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                                        AI tự bỏ cột thừa (STT, Phòng ban, SĐT...) và tự nhận diện đúng Họ tên, CCCD/Hộ chiếu, Giới tính, Ngày sinh dù bố cục bảng thế nào.
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                                <button
                                    type="button"
                                    disabled={isAnalyzing}
                                    onClick={handleDownloadSampleCsv}
                                    title="Tải file Excel mẫu chuẩn (.csv)"
                                    className="px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                                >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>File mẫu</span>
                                </button>
                                <button
                                    type="button"
                                    disabled={isAnalyzing}
                                    onClick={() => fileInputRef.current?.click()}
                                    className={`px-3.5 py-2 rounded-xl text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer active:scale-95 disabled:opacity-60 ${
                                        isEmerald
                                            ? 'bg-emerald-600 hover:bg-emerald-700'
                                            : 'bg-indigo-600 hover:bg-indigo-700'
                                    }`}
                                >
                                    {isAnalyzing ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                        <Upload className="w-3.5 h-3.5" />
                                    )}
                                    <span>{isAnalyzing ? 'Đang xử lý...' : 'Chọn tệp'}</span>
                                </button>
                            </div>
                        </div>

                        {aiMeta && !isAnalyzing && (
                            <div className="mt-2.5 pt-2.5 border-t border-slate-200/70 flex items-center justify-between flex-wrap gap-2 text-[11px]">
                                <div className="flex items-center gap-1.5 text-emerald-700 font-semibold min-w-0">
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">
                                        {aiMeta.engine === 'gemini' ? 'AI Gemini' : 'Bộ đọc bảng thông minh'} đã trích xuất{' '}
                                        <strong>{aiMeta.totalExtracted} khách</strong> từ <span className="underline">{aiMeta.filename}</span>
                                    </span>
                                </div>
                                <span className="text-[10px] text-slate-500">
                                    Bạn có thể kiểm tra hoặc chỉnh sửa trực tiếp bên dưới
                                </span>
                            </div>
                        )}
                    </div>

                    {/* 2. THANH THỐNG KÊ TỔNG SỐ NGƯỜI ĐÃ LẤY RA */}
                    <div
                        className={`rounded-2xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                            liveStats.total === 0
                                ? 'bg-slate-50 border-slate-200 text-slate-600'
                                : isOverCapacity
                                    ? 'bg-amber-50/80 border-amber-300 text-amber-950'
                                    : 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                        }`}
                    >
                        <div className="flex items-center gap-2.5">
                            <div
                                className={`w-9 h-9 rounded-xl flex items-center justify-center font-extrabold text-sm shrink-0 ${
                                    liveStats.total === 0
                                        ? 'bg-slate-200 text-slate-600'
                                        : isOverCapacity
                                            ? 'bg-amber-500 text-white'
                                            : 'bg-emerald-600 text-white'
                                }`}
                            >
                                {liveStats.total}
                            </div>
                            <div>
                                <div className="text-xs font-bold flex items-center gap-1.5 flex-wrap">
                                    <Users className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                        Tổng số người đã lấy ra: <strong>{liveStats.total} khách</strong>
                                    </span>
                                    {maxCapacity > 0 && (
                                        <span
                                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                isOverCapacity
                                                    ? 'bg-amber-200 text-amber-900'
                                                    : 'bg-white/90 text-emerald-800 border border-emerald-200'
                                            }`}
                                        >
                                            {isOverCapacity
                                                ? `Vượt sức chứa ${maxCapacity} chỗ (+${liveStats.total - maxCapacity} dư)`
                                                : `Sức chứa: ${liveStats.total}/${maxCapacity} chỗ`}
                                        </span>
                                    )}
                                </div>
                                {liveStats.total > 0 ? (
                                    <div className="text-[11px] opacity-85 mt-0.5 flex items-center gap-2 flex-wrap">
                                        <span>Nam: <strong>{liveStats.male}</strong></span>
                                        <span>•</span>
                                        <span>Nữ: <strong>{liveStats.female}</strong></span>
                                        {liveStats.other > 0 && (
                                            <>
                                                <span>•</span>
                                                <span>Khác: <strong>{liveStats.other}</strong></span>
                                            </>
                                        )}
                                        <span>•</span>
                                        <span>Có CCCD/HC: <strong>{liveStats.withId}/{liveStats.total}</strong></span>
                                    </div>
                                ) : (
                                    <p className="text-[11px] text-slate-500 mt-0.5">
                                        Tải file Excel ở trên hoặc dán danh sách bên dưới để xem tổng số khách tự động.
                                    </p>
                                )}
                            </div>
                        </div>

                        {/* CHUYỂN TAB VĂN BẢN / XEM BẢNG */}
                        <div className="flex items-center bg-white rounded-xl p-0.5 border border-slate-200 shrink-0 self-start sm:self-center">
                            <button
                                type="button"
                                onClick={() => setViewMode('text')}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                                    viewMode === 'text'
                                        ? 'bg-slate-900 text-white shadow-2xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                <FileText className="w-3.5 h-3.5" />
                                <span>Danh sách dán</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode('table')}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                                    viewMode === 'table'
                                        ? 'bg-slate-900 text-white shadow-2xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                <TableIcon className="w-3.5 h-3.5" />
                                <span>Xem bảng ({liveStats.total})</span>
                            </button>
                        </div>
                    </div>

                    {/* CẢNH BÁO TRÙNG CCCD / THIẾU CCCD */}
                    {(liveStats.duplicateIds.length > 0 || (liveStats.total > 0 && liveStats.missingId > 0)) && (
                        <div className="space-y-1.5">
                            {liveStats.duplicateIds.length > 0 && (
                                <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
                                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                                    <span>
                                        Phát hiện <strong>{liveStats.duplicateIds.length}</strong> số CCCD/Hộ chiếu bị trùng lặp:{' '}
                                        <span className="font-mono font-bold">{liveStats.duplicateIds.slice(0, 5).join(', ')}</span>
                                    </span>
                                </div>
                            )}
                            {liveStats.missingId > 0 && (
                                <div className="px-3 py-2 rounded-xl bg-sky-50/80 border border-sky-200 text-sky-900 text-[11px] flex items-start gap-2">
                                    <Info className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                                    <span>
                                        Có <strong>{liveStats.missingId}</strong> khách chưa có số CCCD/Hộ chiếu — bạn có thể điền thêm ngay bây giờ hoặc cập nhật sau.
                                    </span>
                                </div>
                            )}
                        </div>
                    )}

                    {/* 3. NỘI DUNG DANH SÁCH (TEXTAREA HOẶC BẢNG PREVIEW) */}
                    {viewMode === 'text' ? (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="text-[11px] font-semibold text-slate-600">
                                    Định dạng mỗi dòng: <code className="px-1.5 py-0.5 bg-slate-100 rounded text-slate-800">Họ tên | CCCD | Giới tính | Ngày sinh</code> (hoặc dán Tab/Phẩy từ Excel)
                                </span>
                                <div className="flex items-center gap-1.5">
                                    {text?.trim() && (
                                        <>
                                            <button
                                                type="button"
                                                disabled={isAnalyzing}
                                                onClick={() => runAiAnalysis({ rawText: text })}
                                                title="Nhờ AI tự dọn rác, lọc STT/SĐT và chuẩn hóa nội dung bạn vừa dán từ Zalo/Excel"
                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 border transition cursor-pointer disabled:opacity-50 ${
                                                    isEmerald
                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                                        : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                                                }`}
                                            >
                                                <Sparkles className="w-3 h-3" />
                                                <span>AI chuẩn hóa</span>
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isAnalyzing}
                                                onClick={() => {
                                                    onTextChange('');
                                                    setAiMeta(null);
                                                    if (onErrorChange) onErrorChange('');
                                                }}
                                                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                            >
                                                Xóa hết
                                            </button>
                                        </>
                                    )}
                                </div>
                            </div>

                            <textarea
                                rows={7}
                                value={text}
                                disabled={isAnalyzing}
                                onChange={(e) => {
                                    onTextChange(e.target.value);
                                    if (error && onErrorChange) onErrorChange('');
                                }}
                                placeholder={
                                    'Dán nội dung từ Excel / Zalo vào đây hoặc chọn tệp Excel ở phía trên...\n' +
                                    'Trần Thị Lan      | 048198005678 | Nữ  | 20/10/1995\n' +
                                    'Lê Văn Hoàng      | 048092003456 | Nam | 12/02/1988\n' +
                                    'Phạm Minh Tuấn    | 048095007890 | Nam | 18/06/1992'
                                }
                                wrap="off"
                                className={`w-full min-h-[160px] p-3 bg-slate-50 border border-slate-200 rounded-2xl text-sm sm:text-xs font-mono leading-relaxed whitespace-pre overflow-x-auto text-slate-900 focus:bg-white focus:outline-none focus:ring-2 transition placeholder:text-slate-400 disabled:opacity-60 ${
                                    isEmerald
                                        ? 'focus:ring-emerald-500/20 focus:border-emerald-500'
                                        : 'focus:ring-indigo-500/20 focus:border-indigo-500'
                                }`}
                            />
                        </div>
                    ) : (
                        <div className="border border-slate-200 rounded-2xl overflow-hidden">
                            {parsedGuests.length === 0 ? (
                                <div className="p-8 text-center text-xs text-slate-500">
                                    Chưa có dữ liệu khách nào để xem trước. Hãy tải file Excel hoặc chuyển sang tab Danh sách dán.
                                </div>
                            ) : (
                                <div className="max-h-[260px] overflow-auto">
                                    <table className="w-full text-left border-collapse text-xs">
                                        <thead className="bg-slate-50 text-slate-600 sticky top-0 z-10 border-b border-slate-200">
                                            <tr>
                                                <th className="py-2 px-3 font-bold w-10">#</th>
                                                <th className="py-2 px-3 font-bold">Họ và tên</th>
                                                <th className="py-2 px-3 font-bold">CCCD / Hộ chiếu</th>
                                                <th className="py-2 px-3 font-bold">Giới tính</th>
                                                <th className="py-2 px-3 font-bold">Ngày sinh</th>
                                                <th className="py-2 px-2 font-bold w-9 text-center"></th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {parsedGuests.map((g, idx) => {
                                                const isDup = g.id_number && liveStats.duplicateIds.includes(g.id_number);
                                                return (
                                                    <tr key={`${g._lineIndex}-${idx}`} className="hover:bg-slate-50/70">
                                                        <td className="py-2 px-3 text-slate-400 font-semibold">{idx + 1}</td>
                                                        <td className="py-2 px-3 font-semibold text-slate-900">{g.full_name}</td>
                                                        <td className="py-2 px-3 font-mono">
                                                            {g.id_number ? (
                                                                <span className={isDup ? 'text-amber-700 font-bold bg-amber-100 px-1.5 py-0.5 rounded' : 'text-slate-700'}>
                                                                    {g.id_number}
                                                                </span>
                                                            ) : (
                                                                <span className="text-slate-400 italic">Chưa có</span>
                                                            )}
                                                        </td>
                                                        <td className="py-2 px-3">
                                                            <span
                                                                className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                                    g.gender === 'Nữ'
                                                                        ? 'bg-pink-50 text-pink-700'
                                                                        : g.gender === 'Khác'
                                                                            ? 'bg-slate-100 text-slate-700'
                                                                            : 'bg-sky-50 text-sky-700'
                                                                }`}
                                                            >
                                                                {g.gender}
                                                            </span>
                                                        </td>
                                                        <td className="py-2 px-3 text-slate-600">{g.dob_display || '—'}</td>
                                                        <td className="py-2 px-2 text-center">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleRemovePreviewRow(g._lineIndex)}
                                                                title="Bỏ khách này khỏi danh sách"
                                                                className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                                            >
                                                                <Trash2 className="w-3.5 h-3.5" />
                                                            </button>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    )}

                    {error && (
                        <p className="text-xs text-rose-600 font-semibold flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                            <span>{error}</span>
                        </p>
                    )}
                </div>

                {/* FOOTER */}
                <div className="flex items-center justify-end gap-2 sm:gap-2.5 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-4 border-t border-slate-100 bg-slate-50/70 shrink-0">
                    <button
                        type="button"
                        disabled={isAnalyzing}
                        onClick={handleClose}
                        className="min-h-[42px] sm:min-h-0 px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs rounded-xl transition cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                        Hủy bỏ
                    </button>
                    <button
                        type="button"
                        disabled={isAnalyzing || liveStats.total === 0}
                        onClick={handleSubmit}
                        className={`flex-1 sm:flex-initial min-h-[42px] sm:min-h-0 px-4 sm:px-5 py-2.5 text-white font-bold text-xs rounded-xl shadow-md transition cursor-pointer active:scale-95 flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${
                            isEmerald
                                ? 'bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-700 hover:from-sky-700 hover:via-blue-700 hover:to-cyan-800'
                                : 'bg-indigo-600 hover:bg-indigo-700'
                        }`}
                    >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                            {liveStats.total > 0
                                ? `Nạp ${liveStats.total} khách vào Rooming List`
                                : 'Phân tích & Nạp vào Rooming List'}
                        </span>
                    </button>
                </div>
            </div>
        </div>
    );
}
