import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { AdminRefreshButton } from '../../../components/admin/AdminActionButtons';
import {
    ResponsiveContainer,
    AreaChart,
    Area,
    BarChart,
    Bar,
    PieChart,
    Pie,
    Cell,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend
} from 'recharts';
import {
    TrendingUp,
    TrendingDown,
    Calendar,
    BedDouble,
    Users,
    Award,
    RefreshCw,
    PieChart as PieIcon,
    BarChart3,
    Phone,
    Mail,
    ArrowUpRight,
    CheckCircle2,
    Clock,
    Layers,
    ChevronDown,
    ChevronRight,
    Building2,
    Crown,
    ExternalLink,
    Download,
    Printer,
    FileSpreadsheet,
    CreditCard,
    Briefcase,
    Percent,
    Banknote,
    ShieldCheck,
    AlertTriangle,
    Wallet,
    Tag,
    Bot,
    MessageSquare,
    Sparkles,
    Headphones,
    ThumbsUp,
    ThumbsDown,
    Loader2,
    Target,
    X
} from 'lucide-react';
import { reportService } from '../../../services/reportService';
import UserAvatar from '../../../components/common/UserAvatar';
import CorporatePartnerHistoryModal from '../../../components/admin/modals/shared/CorporatePartnerHistoryModal';

// Format tiền tệ thống nhất đơn vị "đ" có khoảng trắng (ví dụ: 15.000.000 đ)
const formatVND = (value) => {
    if (value === undefined || value === null || isNaN(value)) return '0 đ';
    return `${Number(value).toLocaleString('vi-VN')} đ`;
};

// Format số tiền rút gọn cho trục Y biểu đồ (ví dụ: 5 tr, 10 tr, 500 k)
const formatShortVND = (value) => {
    if (!value) return '0';
    if (value >= 1_000_000_000) {
        return `${(value / 1_000_000_000).toFixed(1)} tỷ`;
    }
    if (value >= 1_000_000) {
        return `${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)} tr`;
    }
    if (value >= 1_000) {
        return `${(value / 1_000).toFixed(0)} k`;
    }
    return String(value);
};

// Bảng màu cho Biểu đồ tròn Loại phòng
const CATEGORY_COLORS = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#db2777', '#0891b2', '#4f46e5'];

// Custom Tooltip cho Biểu đồ Doanh thu
const CustomRevenueTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
        const data = payload[0].payload;
        return (
            <div className="bg-slate-900/95 text-white p-3.5 rounded-xl shadow-2xl border border-slate-700/80 backdrop-blur-md text-xs min-w-[200px] animate-fadeIn">
                <div className="font-semibold text-slate-300 pb-2 mb-2 border-b border-slate-800 flex items-center justify-between">
                    <span>{data.full_date || label}</span>
                    <span className="text-[10px] bg-blue-500/20 text-blue-300 px-1.5 py-0.5 rounded border border-blue-400/20 font-bold">
                        Doanh thu
                    </span>
                </div>
                <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                        <span className="text-slate-400">Doanh thu:</span>
                        <span className="font-bold text-emerald-400 text-sm">
                            {formatVND(data.revenue)}
                        </span>
                    </div>
                    <div className="flex items-center justify-between">
                        <span className="text-slate-400">Lượt đặt phòng:</span>
                        <span className="font-bold text-amber-300">
                            {data.booking_count} đơn
                        </span>
                    </div>
                </div>
            </div>
        );
    }
    return null;
};

// Custom Tooltip cho Biểu đồ Tròn
const CustomPieTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
        const item = payload[0];
        return (
            <div className="bg-slate-900/95 text-white p-3 rounded-xl shadow-xl border border-slate-700 text-xs">
                <div className="font-bold text-white mb-1">{item.name}</div>
                <div className="text-emerald-400 font-semibold">
                    {item.payload.revenue !== undefined ? formatVND(item.payload.revenue) : `${item.value} phòng`}
                </div>
                <div className="text-slate-400 text-[11px] mt-0.5">
                    Tỷ trọng: <strong className="text-white">{item.payload.percentage}%</strong>
                    {item.payload.booking_count !== undefined && ` (${item.payload.booking_count} đơn)`}
                </div>
            </div>
        );
    }
    return null;
};

// Custom Tooltip cho Biểu đồ Hiệu quả Khuyến mãi
const CustomPromoBarTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
        const item = payload[0].payload;
        return (
            <div className="bg-slate-900/95 text-white p-3.5 rounded-xl shadow-2xl border border-slate-700/80 backdrop-blur-md text-xs min-w-[220px]">
                <div className="font-bold text-white pb-2 mb-2 border-b border-slate-800">
                    <span className="font-mono text-blue-300">{item.code}</span>
                    {item.name && item.name !== item.code && (
                        <div className="text-[11px] font-normal text-slate-400 truncate mt-0.5">{item.name}</div>
                    )}
                </div>
                <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-400">Doanh thu mang lại:</span>
                        <span className="font-bold text-emerald-400 tabular-nums">{formatVND(item.revenue)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-400">Tổng tiền đã giảm:</span>
                        <span className="font-bold text-amber-300 tabular-nums">{formatVND(item.discount)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-400">Số đơn áp dụng:</span>
                        <span className="font-bold text-white">{item.bookings} đơn</span>
                    </div>
                    {item.roi_ratio > 0 && (
                        <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-800">
                            <span className="text-slate-400">Hiệu suất (ROI):</span>
                            <span className="font-bold text-sky-300">{item.roi_ratio}x doanh thu / 1 đ giảm</span>
                        </div>
                    )}
                </div>
            </div>
        );
    }
    return null;
};

export default function Analytics({ onNavigateToCustomer }) {
    const navigate = useNavigate();
    const location = useLocation();

    // State Bộ lọc thời gian: 'day' | 'week' | 'month' | 'year'
    const [timeFilter, setTimeFilter] = useState('month');
    const [chartType, setChartType] = useState('area'); // 'area' | 'bar'
    const [pieTab, setPieTab] = useState('category'); // 'category' | 'room_status'

    // Data states
    const [reportData, setReportData] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [errorMessage, setErrorMessage] = useState(null);
    const [lastUpdated, setLastUpdated] = useState(null);

    const [isExportOpen, setIsExportOpen] = useState(false);
    const [activeSection, setActiveSection] = useState(() => {
        const params = new URLSearchParams(location.search || '');
        const sectionParam = params.get('section');
        if (['business', 'customers', 'promotions', 'chatbot'].includes(sectionParam)) {
            return sectionParam;
        }
        return 'business';
    }); // 'business' | 'customers' | 'promotions' | 'chatbot'
    const [chatbotLogFilter, setChatbotLogFilter] = useState('all'); // 'all' | 'handoff' | 'fallback'
    const [promoTableFilter, setPromoTableFilter] = useState('all'); // 'all' | 'active' | 'used_in_period' | 'expired'
    const [selectedPartnerForHistory, setSelectedPartnerForHistory] = useState(null);

    // State AI Cố vấn Điều hành
    const [aiInsights, setAiInsights] = useState(null);
    const [isLoadingAiInsights, setIsLoadingAiInsights] = useState(false);
    const [aiInsightsError, setAiInsightsError] = useState('');
    const [showAiInsightsPanel, setShowAiInsightsPanel] = useState(false);

    const handleRunAiInsights = async () => {
        setShowAiInsightsPanel(true);
        setAiInsightsError('');
        setIsLoadingAiInsights(true);
        try {
            const res = await reportService.getAiExecutiveInsights(timeFilter);
            if (res?.success) {
                setAiInsights(res);
            } else {
                setAiInsightsError(res?.message || 'Không thể chạy phân tích AI cho báo cáo.');
            }
        } finally {
            setIsLoadingAiInsights(false);
        }
    };

    const handleToggleAiInsightsDrawer = () => {
        if (showAiInsightsPanel) {
            setShowAiInsightsPanel(false);
            return;
        }
        if (aiInsights && aiInsights.filter === timeFilter) {
            setShowAiInsightsPanel(true);
        } else {
            handleRunAiInsights();
        }
    };

    // Đóng Drawer AI Cố vấn khi nhấn phím Escape
    useEffect(() => {
        if (!showAiInsightsPanel) return;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') setShowAiInsightsPanel(false);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [showAiInsightsPanel]);

    useEffect(() => {
        const params = new URLSearchParams(location.search || '');
        const sectionParam = params.get('section');
        if (['business', 'customers', 'promotions', 'chatbot'].includes(sectionParam)) {
            setActiveSection(sectionParam);
        }
    }, [location.search]);

    const handleOpenCustomerDetail = useCallback((customerId) => {
        if (!customerId) return;
        const navState = {
            backTo: `/admin/analytics?section=${activeSection || 'customers'}`,
            backLabel: 'Báo cáo & Top VIP',
        };
        if (typeof onNavigateToCustomer === 'function') {
            onNavigateToCustomer(customerId, navState);
        } else {
            navigate(`/admin/customers/${customerId}`, { state: navState });
        }
    }, [onNavigateToCustomer, navigate, activeSection]);

    // Fetch dữ liệu báo cáo
    const loadReportData = useCallback(async (showRefreshing = false) => {
        if (showRefreshing) setIsRefreshing(true);
        else setIsLoading(true);
        setErrorMessage(null);

        try {
            const data = await reportService.getReports({ filter: timeFilter });
            setReportData(data);
            setLastUpdated(new Date());
        } catch (error) {
            console.error('Không thể lấy báo cáo:', error);
            setErrorMessage('Không thể tải dữ liệu báo cáo thống kê. Vui lòng kiểm tra kết nối máy chủ.');
        } finally {
            setIsLoading(false);
            setIsRefreshing(false);
        }
    }, [timeFilter]);

    useEffect(() => {
        loadReportData(false);
    }, [loadReportData]);

    // Xử lý xuất file CSV tương thích Excel (UTF-8 BOM)
    const handleExportCSV = () => {
        if (!reportData) return;
        const sum = reportData.summary || {};
        const revChart = reportData.revenue_chart || [];
        const topR = reportData.top_rooms || [];
        const topC = reportData.top_vip_customers || [];

        let csv = '\uFEFF'; // UTF-8 BOM cho Excel
        csv += 'BÁO CÁO THỐNG KÊ DOANH THU & HOẠT ĐỘNG KHÁCH SẠN\n';
        csv += `Kỳ báo cáo:,${reportData.filter_label || timeFilter}\n`;
        csv += `Thời gian xuất:,${new Date().toLocaleString('vi-VN')}\n\n`;

        csv += '1. TỔNG QUAN CHỈ SỐ CHÍNH (HOTEL PMS KEY METRICS)\n';
        csv += `Tổng doanh thu trong kỳ:,${sum.total_revenue || 0} VND\n`;
        csv += `Tăng trưởng so với kỳ trước:,${sum.growth_rate || 0}%\n`;
        csv += `Tổng số lượt đặt phòng (Bookings):,${sum.total_bookings || 0} lượt\n`;
        csv += `Tỉ lệ lấp đầy phòng (Occupancy):,${sum.occupancy_rate || 0}%\n`;
        csv += `Giá bán phòng bình quân (ADR):,${sum.adr || 0} VND/đêm\n`;
        csv += `Doanh thu trên mỗi phòng sẵn có (RevPAR):,${sum.revpar || 0} VND/phòng\n`;
        csv += `Thời gian lưu trú trung bình (ALOS):,${sum.alos || 1.0} đêm\n`;
        csv += `Số đêm phòng đã bán:,${sum.sold_room_nights || 0} đêm\n`;
        csv += `Giá trị đơn trung bình (AOV):,${sum.average_order_value || 0} VND\n\n`;

        // Cơ cấu Kênh thanh toán
        const pMethods = reportData?.payment_methods || [];
        if (pMethods.length > 0) {
            csv += '2. CƠ CẤU KÊNH THANH TOÁN (PAYMENT METHODS)\n';
            csv += 'Kênh thanh toán,Số tiền (VND),Số giao dịch,Tỷ trọng (%)\n';
            pMethods.forEach((pm) => {
                csv += `"${pm.name}",${pm.amount || 0},${pm.count || 0},${pm.percentage || 0}%\n`;
            });
            csv += '\n';
        }

        // Top Doanh nghiệp Đối tác B2B
        const topCorp = reportData?.top_corporate_partners || [];
        if (topCorp.length > 0) {
            csv += '3. TOP DOANH NGHIỆP ĐỐI TÁC B2B\n';
            csv += 'Hạng,Tên doanh nghiệp,Mã đối tác,MST,Người liên hệ,Số đoàn,Tổng doanh thu (VND)\n';
            topCorp.forEach((cp, idx) => {
                csv += `${idx + 1},"${cp.company_name}","${cp.corporate_code}","${cp.tax_code}","${cp.contact_person}",${cp.total_groups || 0},${cp.total_revenue || 0}\n`;
            });
            csv += '\n';
        }

        csv += '4. CHI TIẾT DOANH THU THEO MỐC THỜI GIAN\n';
        csv += 'Thời gian,Doanh thu (VND),Số lượt đặt\n';
        revChart.forEach((item) => {
            csv += `"${item.full_date || item.label}",${item.revenue || 0},${item.booking_count || 0}\n`;
        });
        csv += '\n';

        csv += '5. TOP 5 PHÒNG ĐƯỢC ĐẶT NHIỀU NHẤT\n';
        csv += 'Hạng,Số phòng,Loại phòng,Số lượt đặt,Doanh thu mang lại (VND)\n';
        topR.forEach((r, idx) => {
            csv += `${idx + 1},"${r.room_number}","${r.category_name || ''}",${r.booking_count || 0},${r.total_revenue ?? r.revenue ?? 0}\n`;
        });
        csv += '\n';

        csv += '6. TOP 5 KHÁCH HÀNG VIP CHI TIÊU CAO NHẤT\n';
        csv += 'Hạng,Tên khách hàng,Email,Hạng VIP,Số đơn đặt,Tổng chi tiêu (VND)\n';
        topC.forEach((c, idx) => {
            csv += `${idx + 1},"${c.full_name || c.username}","${c.email || ''}","${c.vip_tier || ''}",${c.booking_count || 0},${c.total_spent || 0}\n`;
        });

        const cbSum = reportData?.chatbot_analytics?.summary;
        if (cbSum) {
            csv += '\n7. HIỆU QUẢ TRỢ LÝ AI CONCIERGE\n';
            csv += `Tổng lượt tư vấn AI:,${cbSum.total_interactions || 0}\n`;
            csv += `Tỷ lệ trả lời Gemini AI:,${cbSum.ai_success_rate || 0}%\n`;
            csv += `Nghiệp vụ In-house tự động:,${cbSum.inhouse_actions_count || 0}\n`;
            csv += `Tỷ lệ chuyển tiếp Lễ tân (Handoff):,${cbSum.handoff_rate || 0}%\n`;
            csv += `Độ trễ trung bình:,${cbSum.avg_latency_ms || 0} ms\n`;
        }

        const promoAn = reportData?.promotion_analytics;
        if (promoAn?.summary) {
            const ps = promoAn.summary;
            csv += '\n8. HIỆU QUẢ CHƯƠNG TRÌNH KHUYẾN MÃI\n';
            csv += `Số đơn áp dụng mã trong kỳ:,${ps.promo_bookings_count || 0} đơn (${ps.promo_booking_share || 0}% tổng booking)\n`;
            csv += `Doanh thu từ đơn có khuyến mãi:,${ps.promo_revenue || 0} VND\n`;
            csv += `Tổng chi phí giảm giá trong kỳ:,${ps.total_discount_given || 0} VND\n`;
            csv += `Hệ số hiệu quả (ROI):,${ps.roi_ratio || 0}x\n`;
            csv += `Tỷ lệ sử dụng hạn mức toàn hệ thống:,${ps.overall_redemption_rate || 0}% (${ps.total_used_count || 0}/${ps.total_usage_limit || 0})\n`;
            const topP = promoAn.top_promotions || [];
            if (topP.length > 0) {
                csv += 'Hạng,Mã KM,Tên chương trình,Trạng thái,Đã dùng/Hạn mức,Đơn trong kỳ,Tiền giảm trong kỳ (VND),Doanh thu trong kỳ (VND),ROI\n';
                topP.forEach((p) => {
                    csv += `${p.rank},"${p.code}","${(p.name || '').replace(/"/g, '""')}","${p.status_label}","${p.used_count}/${p.usage_limit}",${p.period_bookings || 0},${p.period_discount || 0},${p.period_revenue || 0},${p.roi_ratio || 0}x\n`;
                });
            }
        }

        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.setAttribute('href', url);
        link.setAttribute('download', `Bao_cao_doanh_thu_${timeFilter}_${new Date().toISOString().slice(0, 10)}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        setIsExportOpen(false);
    };

    const handlePrint = () => {
        setIsExportOpen(false);
        window.print();
    };

    const summary = reportData?.summary || {};

    // Tổng đêm phòng khả dụng trong kỳ báo cáo (ưu tiên số chính xác từ API, fallback theo kỳ lọc)
    const totalRoomNights = useMemo(() => {
        if (summary.available_room_nights !== undefined && summary.available_room_nights !== null) {
            return Number(summary.available_room_nights);
        }
        const sellableRooms = Math.max(0, (summary.total_rooms || 0) - (summary.maintenance_rooms || 0));
        if (sellableRooms === 0) return 0;
        const now = new Date();
        let days = 30;
        if (timeFilter === 'day') days = 1;
        else if (timeFilter === 'week') days = 7;
        else if (timeFilter === 'year') {
            const y = now.getFullYear();
            days = (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 366 : 365;
        } else {
            days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        }
        return sellableRooms * days;
    }, [summary.available_room_nights, summary.total_rooms, summary.maintenance_rooms, timeFilter]);
    const revenueChart = reportData?.revenue_chart || [];
    const roomStatus = reportData?.room_status || [];
    const revenueByCategory = reportData?.revenue_by_category || [];
    const topRooms = reportData?.top_rooms || [];
    const topVip = reportData?.top_vip_customers || [];
    const paymentMethods = reportData?.payment_methods || [];
    const revenueMix = reportData?.revenue_mix || [];
    const customerSegments = reportData?.customer_segments || [];
    const topCorporatePartners = reportData?.top_corporate_partners || [];
    const chatbotAnalytics = reportData?.chatbot_analytics || {};
    const chatbotSummary = chatbotAnalytics.summary || {};
    const chatbotIntents = chatbotAnalytics.intent_breakdown || [];
    const chatbotLangs = chatbotAnalytics.language_breakdown || [];
    const chatbotLogs = useMemo(() => chatbotAnalytics.recent_logs || [], [chatbotAnalytics.recent_logs]);

    const promotionAnalytics = reportData?.promotion_analytics || {};
    const promoSummary = promotionAnalytics.summary || {};
    const promoByType = useMemo(() => promotionAnalytics.by_discount_type || [], [promotionAnalytics.by_discount_type]);
    const promoChartData = useMemo(() => promotionAnalytics.chart_promotions || [], [promotionAnalytics.chart_promotions]);
    const topPromotions = useMemo(() => promotionAnalytics.top_promotions || [], [promotionAnalytics.top_promotions]);

    const filteredTopPromotions = useMemo(() => {
        if (promoTableFilter === 'active') {
            return topPromotions.filter((p) => p.status === 'active');
        }
        if (promoTableFilter === 'used_in_period') {
            return topPromotions.filter((p) => (p.period_bookings || 0) > 0);
        }
        if (promoTableFilter === 'expired') {
            return topPromotions.filter((p) => ['expired', 'depleted', 'inactive'].includes(p.status));
        }
        return topPromotions;
    }, [topPromotions, promoTableFilter]);

    const activePromoTypePieData = useMemo(
        () => promoByType.filter((item) => (item.revenue || 0) > 0 || (item.bookings_count || 0) > 0),
        [promoByType]
    );

    const filteredChatbotLogs = useMemo(() => {
        if (chatbotLogFilter === 'handoff') {
            return chatbotLogs.filter(
                (l) => l.intent_category === 'human_handoff' || l.action_triggered?.includes('handoff')
            );
        }
        if (chatbotLogFilter === 'fallback') {
            return chatbotLogs.filter((l) => l.response_source === 'local_smart_fallback');
        }
        if (chatbotLogFilter === 'unhelpful') {
            return chatbotLogs.filter((l) => l.user_feedback === 'unhelpful');
        }
        return chatbotLogs;
    }, [chatbotLogs, chatbotLogFilter]);

    // Tính toán dữ liệu PieChart theo tab được chọn
    const activePieData = useMemo(() => {
        if (pieTab === 'category') {
            return revenueByCategory.map((c, idx) => ({
                name: c.name || c.category_name,
                value: c.revenue,
                revenue: c.revenue,
                percentage: c.percentage,
                booking_count: c.booking_count,
                color: c.color || CATEGORY_COLORS[idx % CATEGORY_COLORS.length]
            }));
        } else {
            return roomStatus.map((s) => ({
                name: s.name || s.label,
                value: s.count,
                percentage: s.percentage,
                color: s.color
            }));
        }
    }, [pieTab, revenueByCategory, roomStatus]);

    // Dữ liệu Top Phòng cho BarChart ngang
    const topRoomsChartData = useMemo(() => {
        return topRooms.map((r) => ({
            name: r.room_number || `P.${r.room_id}`,
            booking_count: r.booking_count,
            revenue: r.total_revenue,
            category: r.category_name,
            floor: r.floor
        }));
    }, [topRooms]);

    return (
        <div className="space-y-4 print:w-full print:m-0 print:p-0">
            {/* ========================================================================= */}
            {/* PHẦN 1: HEADER & BỘ LỌC THỜI GIAN                                          */}
            {/* ========================================================================= */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white px-4 py-3.5 sm:px-5 sm:py-4 rounded-2xl border border-slate-200/80 shadow-xs print:mb-4">
                <div className="min-w-0">
                    <h1 className="text-lg sm:text-xl font-sans font-bold text-slate-900 tracking-tight">
                        Báo Cáo &amp; Phân Tích Chuyên Sâu
                    </h1>
                    <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                        <span>Giám sát thời gian thực dòng tiền, công suất buồng phòng & hành vi chi tiêu</span>
                        {lastUpdated && (
                            <span className="hidden sm:inline text-slate-400 font-mono">
                                • Cập nhật: {lastUpdated.toLocaleTimeString('vi-VN')}
                            </span>
                        )}
                        <span className="hidden print:inline text-slate-600 font-semibold font-mono">
                            • Kỳ báo cáo: {reportData?.filter_label || timeFilter}
                        </span>
                    </p>
                </div>

                {/* Bộ lọc thời gian + Làm mới + AI Cố vấn + Xuất báo cáo (đồng bộ chiều cao h-9) */}
                <div className="flex flex-wrap items-center gap-2 print:hidden">
                    {/* Dropdown Bộ lọc thời gian (nền trắng, h-9 đồng bộ toàn hệ thống) */}
                    <div className="relative inline-flex items-center">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
                        <select
                            id="reports-time-filter"
                            value={timeFilter}
                            onChange={(e) => setTimeFilter(e.target.value)}
                            disabled={isLoading}
                            className="h-9 appearance-none bg-white text-slate-700 font-semibold text-xs pl-8 pr-8 rounded-xl border border-slate-200 shadow-2xs hover:bg-slate-50 hover:border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer transition disabled:opacity-50"
                        >
                            <option value="day">Hôm nay</option>
                            <option value="week">Tuần này (7 ngày)</option>
                            <option value="month">Tháng này (30 ngày)</option>
                            <option value="year">Năm nay (12 tháng)</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 pointer-events-none" />
                    </div>

                    {/* Nút Làm mới */}
                    <AdminRefreshButton
                        onClick={() => loadReportData(true)}
                        isLoading={isRefreshing}
                        disabled={isLoading || isRefreshing}
                        title="Làm mới dữ liệu báo cáo"
                    />

                    {/* Nút AI Cố vấn Điều hành (mở Drawer trượt từ cạnh phải, không đẩy tụt KPI) */}
                    <button
                        type="button"
                        onClick={handleToggleAiInsightsDrawer}
                        disabled={isLoading || isLoadingAiInsights}
                        aria-pressed={showAiInsightsPanel}
                        className={`h-9 inline-flex items-center justify-center gap-1.5 px-3.5 font-bold text-xs rounded-xl shadow-2xs transition cursor-pointer active:scale-95 disabled:opacity-50 whitespace-nowrap shrink-0 border ${
                            showAiInsightsPanel
                                ? 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600'
                                : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200/90'
                        }`}
                        title={
                            showAiInsightsPanel
                                ? 'Đóng ngăn phân tích AI Cố vấn'
                                : 'AI phân tích số liệu kinh doanh hiện tại & đề xuất chiến lược tăng doanh thu'
                        }
                    >
                        {isLoadingAiInsights ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                            <Sparkles
                                className={`w-3.5 h-3.5 shrink-0 ${
                                    showAiInsightsPanel ? 'text-white' : 'text-indigo-600'
                                }`}
                            />
                        )}
                        <span>
                            {isLoadingAiInsights
                                ? 'AI đang phân tích...'
                                : showAiInsightsPanel
                                    ? 'Ẩn AI Cố vấn'
                                    : 'AI Cố vấn'}
                        </span>
                    </button>

                    {/* Nút Xuất Báo Cáo (hành động chính bên phải ngoài cùng) */}
                    <div className="relative inline-block text-left">
                        <button
                            type="button"
                            onClick={() => setIsExportOpen(!isExportOpen)}
                            disabled={isLoading}
                            className="h-9 inline-flex items-center justify-center gap-1.5 px-3.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-sm shadow-blue-600/20 transition cursor-pointer active:scale-95 disabled:opacity-50 whitespace-nowrap shrink-0"
                            title="Xuất báo cáo dưới dạng Excel / CSV hoặc In"
                        >
                            <Download className="w-4 h-4 shrink-0" />
                            <span>Xuất báo cáo</span>
                            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExportOpen ? 'rotate-180' : ''}`} />
                        </button>

                        {isExportOpen && (
                            <div className="absolute right-0 mt-2 w-52 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-50 animate-fadeIn">
                                <button
                                    type="button"
                                    onClick={handleExportCSV}
                                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition text-left cursor-pointer"
                                >
                                    <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                                    <span>Tải file Excel / CSV</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={handlePrint}
                                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition text-left cursor-pointer"
                                >
                                    <Printer className="w-4 h-4 text-blue-600" />
                                    <span>In báo cáo / Lưu PDF</span>
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Thông báo lỗi nếu có */}
            {errorMessage && (
                <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-rose-700 text-xs flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>{errorMessage}</span>
                    </div>
                    <button
                        onClick={() => loadReportData(false)}
                        className="px-3 py-1 bg-rose-600 text-white font-bold rounded-lg hover:bg-rose-700 transition"
                    >
                        Thử lại
                    </button>
                </div>
            )}

            {/* DRAWER AI CỐ VẤN ĐIỀU HÀNH TRƯỢT TỪ CẠNH PHẢI (KHÔNG ĐẨY TỤT KPI & BIỂU ĐỒ) */}
            {showAiInsightsPanel && (
                <div
                    className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex justify-end print:hidden animate-in fade-in duration-150"
                    onClick={() => setShowAiInsightsPanel(false)}
                >
                    <div
                        className="w-full max-w-[760px] sm:w-[92vw] h-full bg-white shadow-2xl border-l border-slate-200 flex flex-col animate-in slide-in-from-right duration-200"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Drawer Header cố định */}
                        <div className="px-5 py-4 border-b border-slate-200 bg-gradient-to-r from-indigo-50/70 via-white to-violet-50/50 flex items-start justify-between gap-3 shrink-0">
                            <div className="flex items-start gap-3 min-w-0">
                                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shrink-0 shadow-sm mt-0.5">
                                    <Sparkles className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <h2 className="text-sm sm:text-base font-bold text-slate-900">
                                            AI Cố vấn Doanh thu &amp; Điều hành
                                        </h2>
                                        {aiInsights?.filter_label && (
                                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                                                {aiInsights.filter_label}
                                            </span>
                                        )}
                                        {aiInsights?.engine && (
                                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white text-violet-700 border border-violet-200">
                                                {aiInsights.engine === 'gemini' ? 'Gemini AI' : 'Phân tích thông minh'}
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        Đọc trực tiếp số liệu doanh thu, công suất, hạng phòng &amp; khuyến mãi để gợi ý hành động thực chiến
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                    type="button"
                                    onClick={handleRunAiInsights}
                                    disabled={isLoadingAiInsights}
                                    className="h-8 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                                    title="Chạy lại phân tích theo kỳ đang chọn"
                                >
                                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingAiInsights ? 'animate-spin' : ''}`} />
                                    <span>Phân tích lại</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setShowAiInsightsPanel(false)}
                                    className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer transition"
                                    title="Đóng"
                                    aria-label="Đóng AI Cố vấn"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>

                        {/* Drawer Body cuộn độc lập */}
                        <div className="flex-1 overflow-y-auto p-5 space-y-4">
                            {isLoadingAiInsights ? (
                                <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs font-semibold text-indigo-700 text-center">
                                    <Loader2 className="w-6 h-6 animate-spin" />
                                    <span>AI đang tổng hợp số liệu kỳ &quot;{reportData?.filter_label || timeFilter}&quot; và xây dựng đề xuất điều hành...</span>
                                </div>
                            ) : aiInsightsError ? (
                                <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-semibold flex items-center gap-2">
                                    <AlertTriangle className="w-4 h-4 shrink-0" />
                                    <span>{aiInsightsError}</span>
                                </div>
                            ) : aiInsights ? (
                                <>
                                    {/* Điểm sức khỏe kinh doanh & cảnh báo đổi kỳ */}
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div
                                            className={`px-3 py-1.5 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 ${
                                                aiInsights.health_score >= 80
                                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                                    : aiInsights.health_score >= 60
                                                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                                                        : 'bg-amber-50 text-amber-800 border-amber-200'
                                            }`}
                                        >
                                            <span>Sức khỏe KD: {aiInsights.health_score}/100</span>
                                            <span className="font-semibold opacity-80">• {aiInsights.health_label}</span>
                                        </div>
                                    </div>

                                    {aiInsights.filter && aiInsights.filter !== timeFilter && (
                                        <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-center justify-between gap-2">
                                            <span>
                                                Bản phân tích hiện tại đang của kỳ <strong>{aiInsights.filter_label}</strong>. Bấm <strong>Phân tích lại</strong> để cập nhật theo kỳ mới chọn.
                                            </span>
                                            <button
                                                type="button"
                                                onClick={handleRunAiInsights}
                                                className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold text-[11px] cursor-pointer shrink-0"
                                            >
                                                Cập nhật ngay
                                            </button>
                                        </div>
                                    )}

                                    <p className="text-xs sm:text-[13px] text-slate-800 leading-relaxed bg-indigo-50/40 p-3.5 rounded-xl border border-indigo-100">
                                        {aiInsights.executive_summary}
                                    </p>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div className="bg-emerald-50/40 rounded-xl border border-emerald-200/80 p-3.5 space-y-2">
                                            <div className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                                <span>Phát hiện nổi bật từ số liệu</span>
                                            </div>
                                            <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                                                {(aiInsights.key_findings || []).map((f, idx) => (
                                                    <li key={idx} className="flex items-start gap-2">
                                                        <span className="text-emerald-600 font-black mt-0.5">•</span>
                                                        <span>{f}</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>

                                        <div className="bg-amber-50/40 rounded-xl border border-amber-200/80 p-3.5 space-y-2">
                                            <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                                                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                                                <span>Điểm cần lưu ý / Rủi ro</span>
                                            </div>
                                            <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                                                {(aiInsights.risks || []).map((r, idx) => (
                                                    <li key={idx} className="flex items-start gap-2">
                                                        <span className="text-amber-600 font-black mt-0.5">•</span>
                                                        <span>{r}</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    </div>

                                    {aiInsights.action_recommendations?.length > 0 && (
                                        <div className="space-y-2.5">
                                            <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                                <Target className="w-4 h-4 text-indigo-600" />
                                                <span>Đề xuất hành động ưu tiên</span>
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                                {aiInsights.action_recommendations.map((rec, idx) => {
                                                    const prioBadge =
                                                        rec.priority === 'high'
                                                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                            : rec.priority === 'low'
                                                                ? 'bg-slate-100 text-slate-600 border-slate-200'
                                                                : 'bg-amber-50 text-amber-700 border-amber-200';
                                                    const prioLabel =
                                                        rec.priority === 'high'
                                                            ? 'Ưu tiên cao'
                                                            : rec.priority === 'low'
                                                                ? 'Nên làm'
                                                                : 'Trung bình';
                                                    return (
                                                        <div
                                                            key={idx}
                                                            className="h-full bg-white rounded-xl border border-slate-200/90 p-3.5 flex flex-col justify-between gap-2.5 shadow-2xs"
                                                        >
                                                            <div className="space-y-1.5">
                                                                <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${prioBadge}`}>
                                                                    {prioLabel}
                                                                </span>
                                                                <h4 className="text-xs font-bold text-slate-900 leading-snug">
                                                                    {rec.title}
                                                                </h4>
                                                                <p className="text-[11.5px] text-slate-600 leading-relaxed">
                                                                    {rec.detail}
                                                                </p>
                                                            </div>
                                                            {rec.expected_impact && (
                                                                <div className="mt-auto pt-2.5 border-t border-slate-100 text-[11px] font-semibold text-indigo-700 flex items-start gap-1.5 leading-snug">
                                                                    <TrendingUp className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                                                    <span>{rec.expected_impact}</span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                </>
                            ) : null}
                        </div>
                    </div>
                </div>
            )}

            {/* THANH CHUYỂN 4 PHÂN KHU BÁO CÁO (CẮT GIẢM CUỘN DỌC) */}
            <div className="bg-white p-1 rounded-xl border border-slate-200 shadow-xs inline-flex flex-wrap items-center gap-1 print:hidden">
                {[
                    { id: 'business', label: 'Kinh doanh & Công suất', icon: BarChart3 },
                    { id: 'customers', label: 'Top VIP & Doanh nghiệp B2B', icon: Crown },
                    { id: 'promotions', label: 'Hiệu quả Khuyến mãi', icon: Tag },
                    { id: 'chatbot', label: 'Trợ lý AI Concierge', icon: Bot }
                ].map((tab) => {
                    const Icon = tab.icon;
                    const active = activeSection === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveSection(tab.id)}
                            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                                active
                                    ? 'bg-slate-900 text-white shadow-xs'
                                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                            }`}
                        >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{tab.label}</span>
                        </button>
                    );
                })}
            </div>

            {/* ========================================================================= */}
            {/* PHẦN 2: THẺ KPI CHUYÊN SÂU (6 CHỈ SỐ VÀNG HOTEL BUSINESS INTELLIGENCE)      */}
            {/* ========================================================================= */}
            <div className={`${activeSection === 'business' ? 'space-y-4' : 'hidden print:block print:space-y-4'}`}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* KPI 1: TỔNG DOANH THU TRONG KỲ */}
                <div
                    className="h-full flex flex-col justify-between bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs relative overflow-hidden group hover:border-blue-400/60 hover:shadow-md transition"
                    title="Doanh thu kế toán ghi nhận từ các hóa đơn đã thanh toán & hoàn tất trả phòng trong kỳ chọn"
                >
                    <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-br from-blue-500/10 to-indigo-500/5 rounded-bl-full pointer-events-none -mr-4 -mt-4 transition group-hover:scale-110"></div>
                    <div>
                        <div className="flex items-start justify-between gap-2 mb-2.5">
                            <div>
                                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                                    Doanh Thu Trong Kỳ
                                </span>
                                <span className="text-[10.5px] text-slate-400 font-normal">Hóa đơn đã quyết toán</span>
                            </div>
                            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200/60 flex items-center justify-center text-blue-600 shrink-0">
                                <Wallet className="w-4.5 h-4.5" />
                            </div>
                        </div>
                        <div className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight font-sans tabular-nums">
                            {isLoading ? (
                                <div className="h-7 w-32 bg-slate-200 animate-pulse rounded"></div>
                            ) : (
                                formatVND(summary.total_revenue)
                            )}
                        </div>
                        <div className="flex items-center gap-2 mt-1.5 text-xs">
                            {summary.growth_rate >= 0 ? (
                                <span className="inline-flex items-center gap-1 font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 text-[11px] tabular-nums">
                                    <TrendingUp className="w-3 h-3" />
                                    +{summary.growth_rate}%
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-1 font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200 text-[11px] tabular-nums">
                                    <TrendingDown className="w-3 h-3" />
                                    {summary.growth_rate}%
                                </span>
                            )}
                            <span className="text-slate-400 text-[11px] truncate">
                                {summary.prev_label || 'so với kỳ trước'}
                            </span>
                        </div>
                    </div>
                    <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                        <span>Lũy kế toàn thời gian:</span>
                        <strong className="text-slate-700 font-semibold font-sans tabular-nums">
                            {formatVND(summary.all_time_revenue)}
                        </strong>
                    </div>
                </div>

                {/* KPI 2: GIÁ BÁN PHÒNG BÌNH QUÂN (ADR - AVERAGE DAILY RATE) */}
                <div
                    className="h-full flex flex-col justify-between bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs relative overflow-hidden group hover:border-cyan-400/60 hover:shadow-md transition"
                    title="Giá bán phòng bình quân mỗi ngày (ADR = Tổng tiền phòng / Số đêm phòng đã bán)"
                >
                    <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-br from-cyan-500/10 to-blue-500/5 rounded-bl-full pointer-events-none -mr-4 -mt-4 transition group-hover:scale-110"></div>
                    <div>
                        <div className="flex items-start justify-between gap-2 mb-2.5">
                            <div>
                                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                                    Giá Bán TB (ADR)
                                </span>
                                <span className="inline-block mt-0.5 text-[10px] text-cyan-700 bg-cyan-50 font-bold px-1.5 py-0.5 rounded border border-cyan-200/60">
                                    Average Daily Rate
                                </span>
                            </div>
                            <div className="w-9 h-9 rounded-xl bg-cyan-50 border border-cyan-200/60 flex items-center justify-center text-cyan-600 shrink-0">
                                <Banknote className="w-4.5 h-4.5" />
                            </div>
                        </div>
                        <div className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight font-sans tabular-nums">
                            {isLoading ? (
                                <div className="h-7 w-32 bg-slate-200 animate-pulse rounded"></div>
                            ) : (
                                formatVND(summary.adr)
                            )}
                        </div>
                        <div className="mt-1.5 text-[11px] text-slate-500">
                            Bình quân giá bán trên mỗi đêm
                        </div>
                    </div>
                    <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                        <span>Đêm phòng đã bán:</span>
                        <strong className="text-cyan-700 font-bold font-sans tabular-nums">
                            {summary.sold_room_nights ?? 0} đêm
                        </strong>
                    </div>
                </div>

                {/* KPI 3: DOANH THU TRÊN MỖI PHÒNG SẴN CÓ (RevPAR) */}
                <div
                    className="h-full flex flex-col justify-between bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs relative overflow-hidden group hover:border-indigo-400/60 hover:shadow-md transition"
                    title="Doanh thu trên mỗi phòng sẵn có (RevPAR = Doanh thu phòng / Tổng số đêm phòng khả dụng)"
                >
                    <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-br from-indigo-500/10 to-purple-500/5 rounded-bl-full pointer-events-none -mr-4 -mt-4 transition group-hover:scale-110"></div>
                    <div>
                        <div className="flex items-start justify-between gap-2 mb-2.5">
                            <div>
                                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                                    Doanh Thu / Phòng (RevPAR)
                                </span>
                                <span className="inline-block mt-0.5 text-[10px] text-indigo-700 bg-indigo-50 font-bold px-1.5 py-0.5 rounded border border-indigo-200/60">
                                    Rev. Per Avail. Room
                                </span>
                            </div>
                            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200/60 flex items-center justify-center text-indigo-600 shrink-0">
                                <TrendingUp className="w-4.5 h-4.5" />
                            </div>
                        </div>
                        <div className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight font-sans tabular-nums">
                            {isLoading ? (
                                <div className="h-7 w-32 bg-slate-200 animate-pulse rounded"></div>
                            ) : (
                                formatVND(summary.revpar)
                            )}
                        </div>
                        <div className="mt-1.5 text-[11px] text-slate-500">
                            Chỉ số hiệu quả khai thác buồng phòng
                        </div>
                    </div>
                    <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                        <span>Lưu trú TB (ALOS):</span>
                        <strong className="text-indigo-700 font-bold font-sans tabular-nums">
                            {summary.alos ?? 1.0} đêm/khách
                        </strong>
                    </div>
                </div>

                {/* KPI 4: TỔNG SỐ LƯỢT ĐẶT PHÒNG (BOOKINGS) */}
                <div className="h-full flex flex-col justify-between bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs relative overflow-hidden group hover:border-amber-400/60 hover:shadow-md transition">
                    <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-br from-amber-500/10 to-orange-500/5 rounded-bl-full pointer-events-none -mr-4 -mt-4 transition group-hover:scale-110"></div>
                    <div>
                        <div className="flex items-start justify-between gap-2 mb-2.5">
                            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                Số Lượng Booking
                            </span>
                            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/60 flex items-center justify-center text-amber-600 shrink-0">
                                <Calendar className="w-4.5 h-4.5" />
                            </div>
                        </div>
                        <div className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight font-sans tabular-nums">
                            {isLoading ? (
                                <div className="h-7 w-24 bg-slate-200 animate-pulse rounded"></div>
                            ) : (
                                `${summary.total_bookings ?? 0} đơn`
                            )}
                        </div>
                        <div className="flex items-center gap-1.5 mt-1.5 text-[11px] text-slate-500">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            <span>Đã ghi nhận trong kỳ lọc</span>
                        </div>
                    </div>
                    <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                        <span>Tổng đơn toàn hệ thống:</span>
                        <strong className="text-slate-700 font-semibold font-sans tabular-nums">
                            {summary.all_time_bookings ?? 0} đơn
                        </strong>
                    </div>
                </div>

                {/* KPI 5: CÔNG SUẤT PHÒNG TRONG KỲ (OCCUPANCY RATE) */}
                <div
                    className="h-full flex flex-col justify-between bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs relative overflow-hidden group hover:border-emerald-400/60 hover:shadow-md transition"
                    title="Công suất bán phòng trong kỳ = Đêm phòng đã bán / Tổng đêm phòng khả dụng"
                >
                    <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-br from-emerald-500/10 to-teal-500/5 rounded-bl-full pointer-events-none -mr-4 -mt-4 transition group-hover:scale-110"></div>
                    <div>
                        <div className="flex items-start justify-between gap-2 mb-2.5">
                            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                Công Suất Phòng
                            </span>
                            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/60 flex items-center justify-center text-emerald-600 shrink-0">
                                <BedDouble className="w-4.5 h-4.5" />
                            </div>
                        </div>
                        <div className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight font-sans tabular-nums flex items-baseline gap-2 flex-wrap">
                            {isLoading ? (
                                <div className="h-7 w-28 bg-slate-200 animate-pulse rounded"></div>
                            ) : (
                                <>
                                    <span>{Number(summary.occupancy_rate ?? 0).toFixed(1)}%</span>
                                    <span className="text-xs font-normal text-slate-400">
                                        ({summary.sold_room_nights ?? 0}/{totalRoomNights} đêm phòng)
                                    </span>
                                </>
                            )}
                        </div>
                        {/* Progress bar */}
                        <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2.5">
                            <div
                                className="bg-gradient-to-r from-emerald-500 to-teal-500 h-full rounded-full transition-all duration-700"
                                style={{ width: `${Math.min(summary.occupancy_rate || 0, 100)}%` }}
                            ></div>
                        </div>
                    </div>
                    <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums flex-wrap">
                        <span>
                            Đang ở: <strong className="text-blue-600">{summary.occupied_rooms ?? 0}</strong>
                        </span>
                        <span className="text-slate-300">·</span>
                        <span>
                            Trống: <strong className="text-emerald-600">{summary.available_rooms ?? 0}</strong>
                        </span>
                        <span className="text-slate-300">·</span>
                        <span>
                            Dọn/Bảo trì: <strong className="text-amber-600">{(summary.cleaning_rooms || 0) + (summary.maintenance_rooms || 0)}</strong>
                        </span>
                    </div>
                </div>

                {/* KPI 6: GIÁ TRỊ ĐƠN TRUNG BÌNH (AOV) */}
                <div
                    className="h-full flex flex-col justify-between bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs relative overflow-hidden group hover:border-purple-400/60 hover:shadow-md transition"
                    title="Giá trị đơn trung bình (AOV = Doanh thu trong kỳ / Số lượng booking trong kỳ)"
                >
                    <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-br from-purple-500/10 to-pink-500/5 rounded-bl-full pointer-events-none -mr-4 -mt-4 transition group-hover:scale-110"></div>
                    <div>
                        <div className="flex items-start justify-between gap-2 mb-2.5">
                            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                Giá Trị Đơn TB (AOV)
                            </span>
                            <div className="w-9 h-9 rounded-xl bg-purple-50 border border-purple-200/60 flex items-center justify-center text-purple-600 shrink-0">
                                <Award className="w-4.5 h-4.5" />
                            </div>
                        </div>
                        <div className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight font-sans tabular-nums">
                            {isLoading ? (
                                <div className="h-7 w-32 bg-slate-200 animate-pulse rounded"></div>
                            ) : (
                                formatVND(summary.average_order_value)
                            )}
                        </div>
                        <div className="mt-1.5 text-[11px] text-slate-500">
                            Bình quân trên mỗi lượt đặt phòng
                        </div>
                    </div>
                    <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                        <span>Tổng đơn tính bình quân:</span>
                        <strong className="text-purple-700 font-semibold font-sans tabular-nums">
                            {summary.total_bookings ?? 0} đơn
                        </strong>
                    </div>
                </div>
            </div>

            {/* ========================================================================= */}
            {/* PHẦN 3: BIỂU ĐỒ CHÍNH (MAIN CHART: DOANH THU THEO THỜI GIAN)               */}
            {/* ========================================================================= */}
            <div className="bg-white rounded-2xl sm:rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-slate-100">
                    <div>
                        <div className="flex items-center gap-2">
                            <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                                Biểu Đồ Doanh Thu Trực Quan
                            </h2>
                            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                {reportData?.filter_label || 'Theo thời gian'}
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                            Biến động doanh thu thực thu theo ngày trong kỳ báo cáo (đơn vị: đ)
                        </p>
                    </div>

                    {/* Toggle giữa AreaChart và BarChart */}
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl self-start sm:self-auto border border-slate-200/60 print:hidden">
                        <button
                            type="button"
                            onClick={() => setChartType('area')}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                                chartType === 'area'
                                    ? 'bg-white text-blue-600 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <TrendingUp className="w-3.5 h-3.5" />
                            <span>Đường Vùng</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setChartType('bar')}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                                chartType === 'bar'
                                    ? 'bg-white text-blue-600 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <BarChart3 className="w-3.5 h-3.5" />
                            <span>Cột</span>
                        </button>
                    </div>
                </div>

                {/* Khung vẽ Recharts */}
                <div className="w-full h-64 sm:h-72">
                    {isLoading ? (
                        <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-2">
                            <RefreshCw className="w-6 h-6 animate-spin text-blue-600" />
                            <span className="text-xs font-semibold">Đang tổng hợp dữ liệu doanh thu...</span>
                        </div>
                    ) : revenueChart.length === 0 ? (
                        <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-1">
                            <Calendar className="w-8 h-8 text-slate-300" />
                            <span className="text-xs font-semibold text-slate-600">Chưa có giao dịch trong mốc thời gian này</span>
                            <span className="text-[11px] text-slate-400">Vui lòng chọn mốc thời gian khác để xem biểu đồ</span>
                        </div>
                    ) : (
                        <ResponsiveContainer width="100%" height="100%">
                            {chartType === 'area' ? (
                                <AreaChart data={revenueChart} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                                    <defs>
                                        <linearGradient id="revenueGradient" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#2563eb" stopOpacity={0.4} />
                                            <stop offset="95%" stopColor="#2563eb" stopOpacity={0.0} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                                    <XAxis
                                        dataKey="date"
                                        stroke="#94a3b8"
                                        fontSize={11}
                                        tickLine={false}
                                        axisLine={{ stroke: '#e2e8f0' }}
                                    />
                                    <YAxis
                                        stroke="#94a3b8"
                                        fontSize={11}
                                        tickLine={false}
                                        axisLine={false}
                                        tickFormatter={formatShortVND}
                                        width={48}
                                    />
                                    <Tooltip content={<CustomRevenueTooltip />} />
                                    <Area
                                        type="monotone"
                                        dataKey="revenue"
                                        name="Doanh thu (đ)"
                                        stroke="#2563eb"
                                        strokeWidth={3}
                                        fillOpacity={1}
                                        fill="url(#revenueGradient)"
                                        activeDot={{ r: 6, fill: '#1d4ed8', stroke: '#fff', strokeWidth: 2 }}
                                    />
                                </AreaChart>
                            ) : (
                                <BarChart data={revenueChart} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                                    <XAxis
                                        dataKey="date"
                                        stroke="#94a3b8"
                                        fontSize={11}
                                        tickLine={false}
                                        axisLine={{ stroke: '#e2e8f0' }}
                                    />
                                    <YAxis
                                        stroke="#94a3b8"
                                        fontSize={11}
                                        tickLine={false}
                                        axisLine={false}
                                        tickFormatter={formatShortVND}
                                        width={48}
                                    />
                                    <Tooltip content={<CustomRevenueTooltip />} />
                                    <Bar
                                        dataKey="revenue"
                                        name="Doanh thu (đ)"
                                        fill="#2563eb"
                                        radius={[6, 6, 0, 0]}
                                        maxBarSize={48}
                                    />
                                </BarChart>
                            )}
                        </ResponsiveContainer>
                    )}
                </div>
            </div>

            {/* ========================================================================= */}
            {/* PHẦN 4: KHỐI BIỂU ĐỒ PHỤ (GRID 2 CỘT)                                      */}
            {/* Cột 1: PieChart (Doanh thu theo Loại phòng / Trạng thái phòng)             */}
            {/* Cột 2: BarChart (Top phòng được đặt nhiều nhất)                           */}
            {/* ========================================================================= */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* CỘT 1: BIỂU ĐỒ TRÒN (PIECHART) */}
                <div className="lg:col-span-6 bg-white rounded-2xl sm:rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs flex flex-col justify-between">
                    <div>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100">
                            <div>
                                <h3 className="text-base font-bold text-slate-900 tracking-tight">
                                    Cơ Cấu Tỷ Trọng
                                </h3>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    {pieTab === 'category' ? 'Phân bổ doanh thu theo từng hạng phòng' : 'Hiện trạng buồng phòng thực tế'}
                                </p>
                            </div>

                            {/* Toggle tab giữa Loại phòng và Trạng thái */}
                            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl self-start sm:self-auto border border-slate-200/60 print:hidden">
                                <button
                                    type="button"
                                    onClick={() => setPieTab('category')}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                                        pieTab === 'category'
                                            ? 'bg-white text-blue-600 shadow-xs'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    Loại phòng
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPieTab('room_status')}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                                        pieTab === 'room_status'
                                            ? 'bg-white text-blue-600 shadow-xs'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    Trạng thái
                                </button>
                            </div>
                        </div>

                        {/* PieChart Canvas */}
                        <div className="h-60 sm:h-64 relative flex items-center justify-center">
                            {isLoading ? (
                                <div className="text-slate-400 text-xs font-semibold flex items-center gap-2">
                                    <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                                    <span>Đang vẽ biểu đồ tròn...</span>
                                </div>
                            ) : activePieData.length === 0 ? (
                                <div className="text-slate-400 text-xs">Không có dữ liệu hiển thị</div>
                            ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                        <Pie
                                            data={activePieData}
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={55}
                                            outerRadius={85}
                                            paddingAngle={3}
                                            dataKey="value"
                                        >
                                            {activePieData.map((entry, index) => (
                                                <Cell key={`cell-${index}`} fill={entry.color} stroke="#ffffff" strokeWidth={2} />
                                            ))}
                                        </Pie>
                                        <Tooltip content={<CustomPieTooltip />} />
                                    </PieChart>
                                </ResponsiveContainer>
                            )}
                        </div>
                    </div>

                    {/* Danh sách chú giải chi tiết bên dưới */}
                    <div className="space-y-2 pt-3 border-t border-slate-100 text-xs">
                        {activePieData.map((item, idx) => (
                            <div key={idx} className="flex items-center justify-between py-1">
                                <div className="flex items-center gap-2 min-w-0 flex-1">
                                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: item.color }}></span>
                                    <span className="truncate text-slate-700 font-medium">{item.name}</span>
                                </div>
                                <div className="flex items-center gap-3 shrink-0 ml-2">
                                    <span className="font-bold text-slate-900">
                                        {pieTab === 'category' ? formatVND(item.value) : `${item.value} phòng`}
                                    </span>
                                    <span className="text-[11px] font-semibold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">
                                        {item.percentage}%
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* CỘT 2: BARCHART TOP PHÒNG ĐƯỢC ĐẶT NHIỀU NHẤT */}
                <div className="lg:col-span-6 bg-white rounded-2xl sm:rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs flex flex-col justify-between">
                    <div>
                        <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
                            <div>
                                <h3 className="text-base font-bold text-slate-900 tracking-tight">
                                    Top 5 Phòng Được Đặt Nhiều Nhất
                                </h3>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Thống kê tần suất buồng phòng có hiệu suất khai thác cao nhất
                                </p>
                            </div>
                            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                                Top 5
                            </span>
                        </div>

                        {/* BarChart Canvas (Cột nằm ngang) */}
                        <div className="h-60 sm:h-64">
                            {isLoading ? (
                                <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs font-semibold gap-2">
                                    <RefreshCw className="w-4 h-4 animate-spin text-indigo-600" />
                                    <span>Đang xếp hạng buồng phòng...</span>
                                </div>
                            ) : topRoomsChartData.length === 0 ? (
                                <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">
                                    Chưa có dữ liệu phòng được đặt
                                </div>
                            ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart
                                        layout="vertical"
                                        data={topRoomsChartData}
                                        margin={{ top: 5, right: 30, left: 10, bottom: 5 }}
                                    >
                                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                                        <XAxis
                                            type="number"
                                            stroke="#94a3b8"
                                            fontSize={11}
                                            tickLine={false}
                                            axisLine={{ stroke: '#e2e8f0' }}
                                        />
                                        <YAxis
                                            type="category"
                                            dataKey="name"
                                            stroke="#475569"
                                            fontSize={12}
                                            fontWeight={600}
                                            tickLine={false}
                                            axisLine={false}
                                            width={60}
                                        />
                                        <Tooltip
                                            formatter={(value, name, props) => [
                                                `${value} lượt đặt (${formatVND(props.payload.revenue)})`,
                                                'Hiệu suất'
                                            ]}
                                            contentStyle={{
                                                backgroundColor: '#0f172a',
                                                border: '1px solid #334155',
                                                borderRadius: '0.75rem',
                                                fontSize: '12px',
                                                color: '#fff'
                                            }}
                                        />
                                        <Bar
                                            dataKey="booking_count"
                                            name="Lượt đặt"
                                            fill="#4f46e5"
                                            radius={[0, 8, 8, 0]}
                                            barSize={20}
                                        />
                                    </BarChart>
                                </ResponsiveContainer>
                            )}
                        </div>
                    </div>

                    {/* Danh sách tóm tắt Top Phòng bên dưới */}
                    <div className="space-y-2 pt-3 border-t border-slate-100 text-xs">
                        {topRooms.slice(0, 3).map((r, idx) => (
                            <div key={idx} className="flex items-center justify-between py-1 bg-slate-50/70 px-3 rounded-xl border border-slate-100">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="w-5 h-5 rounded-md bg-indigo-600 text-white font-bold flex items-center justify-center text-[10px]">
                                        #{idx + 1}
                                    </span>
                                    <div className="min-w-0">
                                        <strong className="text-slate-900 block truncate">{r.name} - Tầng {r.floor}</strong>
                                        <span className="text-[10px] text-slate-500 block truncate">{r.category_name}</span>
                                    </div>
                                </div>
                                <div className="text-right shrink-0">
                                    <div className="font-bold text-emerald-600">{formatVND(r.total_revenue)}</div>
                                    <span className="text-[10px] text-slate-400 font-medium">{r.booking_count} lượt đặt</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* ========================================================================= */}
            {/* PHẦN 4.5: CƠ CẤU KÊNH THANH TOÁN & PHÂN KHÚC KHÁCH HÀNG (B2C VS B2B)       */}
            {/* ========================================================================= */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* CỘT 1: CƠ CẤU KÊNH THANH TOÁN */}
                <div className="bg-white rounded-2xl sm:rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs flex flex-col justify-between">
                    <div>
                        <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-100">
                            <div>
                                <div className="flex items-center gap-2">
                                    <div className="p-1.5 rounded-lg bg-blue-50 text-blue-600 border border-blue-200/60">
                                        <Wallet className="w-4 h-4" />
                                    </div>
                                    <h2 className="text-base font-bold text-slate-900 tracking-tight">
                                        Cơ Cấu Kênh Thanh Toán
                                    </h2>
                                </div>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Phân bổ dòng tiền thu qua VietQR SePay, tiền mặt & thẻ
                                </p>
                            </div>
                            <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                                Cổng thanh toán
                            </span>
                        </div>

                        {isLoading ? (
                            <div className="py-12 text-center text-slate-400">
                                <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
                                <span className="text-xs">Đang tổng hợp kênh thanh toán...</span>
                            </div>
                        ) : paymentMethods.length === 0 ? (
                            <div className="py-10 text-center text-slate-400 text-xs">
                                Chưa có giao dịch thanh toán trong kỳ
                            </div>
                        ) : (
                            <div className="space-y-4">
                                {paymentMethods.map((pm, idx) => {
                                    const iconBg =
                                        pm.code === 'VIETQR' ? 'bg-blue-50 text-blue-600 border-blue-200' :
                                        pm.code === 'CASH' ? 'bg-emerald-50 text-emerald-600 border-emerald-200' :
                                        pm.code === 'CARD' ? 'bg-purple-50 text-purple-600 border-purple-200' :
                                        'bg-pink-50 text-pink-600 border-pink-200';

                                    const barGradient =
                                        pm.code === 'VIETQR' ? 'from-blue-600 to-indigo-600' :
                                        pm.code === 'CASH' ? 'from-emerald-500 to-teal-500' :
                                        pm.code === 'CARD' ? 'from-purple-600 to-indigo-600' :
                                        'from-pink-500 to-rose-500';

                                    return (
                                        <div key={idx} className="p-3.5 rounded-2xl bg-slate-50/60 border border-slate-100 hover:border-slate-200 transition">
                                            <div className="flex items-center justify-between mb-2">
                                                <div className="flex items-center gap-2.5">
                                                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center border ${iconBg}`}>
                                                        {pm.code === 'VIETQR' && <ShieldCheck className="w-4 h-4" />}
                                                        {pm.code === 'CASH' && <Banknote className="w-4 h-4" />}
                                                        {pm.code === 'CARD' && <CreditCard className="w-4 h-4" />}
                                                        {pm.code === 'EWALLET' && <Wallet className="w-4 h-4" />}
                                                    </div>
                                                    <div>
                                                        <span className="text-xs font-bold text-slate-900 block">
                                                            {pm.name}
                                                        </span>
                                                        <span className="text-[10px] text-slate-400">
                                                            {pm.count} giao dịch
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="text-right">
                                                    <div className="text-xs font-black text-slate-900">
                                                        {formatVND(pm.amount)}
                                                    </div>
                                                    <span className="text-[10px] font-bold text-slate-500 bg-white px-2 py-0.5 rounded-full border border-slate-200">
                                                        {pm.percentage}%
                                                    </span>
                                                </div>
                                            </div>

                                            {/* Progress bar */}
                                            <div className="w-full bg-slate-200/70 h-2 rounded-full overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full bg-gradient-to-r ${barGradient} transition-all duration-700`}
                                                    style={{ width: `${Math.min(pm.percentage || 0, 100)}%` }}
                                                ></div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                        <span className="flex items-center gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                            Đối soát SePay Webhook tự động
                        </span>
                        <span className="font-bold text-slate-800">
                            {formatVND(paymentMethods.reduce((acc, curr) => acc + (curr.amount || 0), 0))}
                        </span>
                    </div>
                </div>

                {/* CỘT 2: PHÂN KHÚC KHÁCH HÀNG & CƠ CẤU NGUỒN THU */}
                <div className="bg-white rounded-2xl sm:rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs flex flex-col justify-between">
                    <div>
                        <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-100">
                            <div>
                                <div className="flex items-center gap-2">
                                    <div className="p-1.5 rounded-lg bg-amber-50 text-amber-600 border border-amber-200/60">
                                        <Briefcase className="w-4 h-4" />
                                    </div>
                                    <h2 className="text-base font-bold text-slate-900 tracking-tight">
                                        Phân Khúc Khách & Nguồn Thu
                                    </h2>
                                </div>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Tỷ trọng B2C vs B2B và Phân bổ Tiền phòng vs Tiện ích F&B
                                </p>
                            </div>
                            <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200/80">
                                Phân bổ doanh số
                            </span>
                        </div>

                        {/* SUB-SECTION 1: KHÁCH LẺ (B2C) VS ĐOÀN DOANH NGHIỆP (B2B) */}
                        <div className="mb-5">
                            <div className="flex items-center justify-between mb-2.5">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                    Phân khúc Khách hàng (B2C vs B2B)
                                </span>
                                <span className="text-[10px] text-slate-500">
                                    {customerSegments.reduce((sum, s) => sum + (s.count || 0), 0)} lượt đoàn/khách
                                </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                                {customerSegments.map((seg, idx) => (
                                    <div
                                        key={idx}
                                        className={`p-3 rounded-2xl border ${
                                            seg.code === 'B2B'
                                                ? 'bg-amber-50/50 border-amber-200/80'
                                                : 'bg-blue-50/50 border-blue-200/80'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between mb-1">
                                            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                                {seg.code === 'B2B' ? (
                                                    <Briefcase className="w-3.5 h-3.5 text-amber-600" />
                                                ) : (
                                                    <Users className="w-3.5 h-3.5 text-blue-600" />
                                                )}
                                                {seg.name}
                                            </span>
                                            <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full ${
                                                seg.code === 'B2B' ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-800'
                                            }`}>
                                                {seg.percentage}%
                                            </span>
                                        </div>
                                        <div className="text-base font-bold text-slate-900 font-sans tabular-nums">
                                            {formatVND(seg.amount)}
                                        </div>
                                        <span className="text-[10px] text-slate-500">
                                            {seg.count} {seg.code === 'B2B' ? 'đoàn hội nghị/tour' : 'lượt đặt phòng lẻ'}
                                        </span>
                                    </div>
                                ))}
                            </div>

                            {/* Stacked bar B2C vs B2B */}
                            <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden flex">
                                {customerSegments.map((seg, idx) => (
                                    <div
                                        key={idx}
                                        style={{ width: `${seg.percentage || 0}%`, backgroundColor: seg.color }}
                                        title={`${seg.name}: ${seg.percentage}%`}
                                        className="h-full transition-all duration-700"
                                    ></div>
                                ))}
                            </div>
                        </div>

                        {/* SUB-SECTION 2: TIỀN PHÒNG VS DỊCH VỤ F&B */}
                        <div className="pt-4 border-t border-slate-100">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                    Cơ cấu Nguồn thu (Phòng & Dịch vụ)
                                </span>
                                <span className="text-[10px] text-slate-500">
                                    Tổng thực thu kỳ
                                </span>
                            </div>

                            <div className="space-y-2">
                                {revenueMix.map((mix, idx) => (
                                    <div key={idx} className="flex items-center justify-between text-xs">
                                        <div className="flex items-center gap-2">
                                            <span
                                                className="w-2.5 h-2.5 rounded-full"
                                                style={{ backgroundColor: mix.color }}
                                            ></span>
                                            <span className="font-semibold text-slate-700">{mix.name}</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <span className="font-bold text-slate-900">{formatVND(mix.amount)}</span>
                                            <span className="text-[10px] font-bold text-slate-400 w-10 text-right">
                                                {mix.percentage}%
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* Stacked bar Room vs Service */}
                            <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden flex mt-2.5">
                                {revenueMix.map((mix, idx) => (
                                    <div
                                        key={idx}
                                        style={{ width: `${mix.percentage || 0}%`, backgroundColor: mix.color }}
                                        title={`${mix.name}: ${mix.percentage}%`}
                                        className="h-full transition-all duration-700"
                                    ></div>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                        <span className="text-[11px]">Định hướng: Mở rộng hợp đồng B2B gia tăng RevPAR</span>
                        <span className="font-bold text-emerald-600">
                            {formatVND(revenueMix.reduce((acc, curr) => acc + (curr.amount || 0), 0))}
                        </span>
                    </div>
                </div>
            </div>
            </div>

            {/* ========================================================================= */}
            {/* PHẦN 5 & 6: BẢNG XẾP HẠNG TOP KHÁCH HÀNG VIP & DOANH NGHIỆP B2B          */}
            {/* ========================================================================= */}
            <div className={`${activeSection === 'customers' ? 'space-y-4' : 'hidden print:block print:space-y-4'}`}>
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <div className="flex items-center gap-2">
                            <Crown className="w-5 h-5 text-amber-500" />
                            <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                                Bảng Xếp Hạng Khách Hàng VIP
                            </h2>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                            Top 5 khách hàng có tổng chi tiêu cao nhất và đóng góp doanh thu lớn nhất cho khách sạn
                        </p>
                    </div>
                    <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200/80 self-start sm:self-auto flex items-center gap-1.5">
                        <Award className="w-3.5 h-3.5 text-amber-600" />
                        Hạng Thành Viên Cao Cấp
                    </span>
                </div>

                {/* Table Top VIP */}
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                        <thead>
                            <tr className="bg-slate-50/70 border-b border-slate-200/70 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                <th className="py-3 px-5 text-center w-16">THỨ HẠNG</th>
                                <th className="py-3 px-5">KHÁCH HÀNG</th>
                                <th className="py-3 px-5">LIÊN HỆ</th>
                                <th className="py-3 px-5">HẠNG THẺ VIP</th>
                                <th className="py-3 px-5 text-center">LƯỢT ĐẶT</th>
                                <th className="py-3 px-5 text-right">TỔNG CHI TIÊU (đ)</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {isLoading ? (
                                <tr>
                                    <td colSpan="6" className="py-12 text-center text-slate-400">
                                        <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
                                        <span>Đang tải danh sách VIP...</span>
                                    </td>
                                </tr>
                            ) : topVip.length === 0 ? (
                                <tr>
                                    <td colSpan="6" className="py-10 text-center text-slate-400">
                                        Chưa có dữ liệu chi tiêu khách hàng
                                    </td>
                                </tr>
                            ) : (
                                topVip.map((customer) => {
                                    // Rank styling
                                    const rankBadge =
                                        customer.rank === 1
                                            ? 'bg-amber-400 text-slate-950 font-black shadow-md shadow-amber-400/30 ring-2 ring-amber-300'
                                            : customer.rank === 2
                                                ? 'bg-slate-300 text-slate-900 font-black shadow-xs'
                                                : customer.rank === 3
                                                    ? 'bg-amber-700/80 text-white font-black'
                                                    : 'bg-slate-100 text-slate-600 font-bold';

                                    // VIP Tier Badge
                                    const tierBadge =
                                        customer.vip_tier === 'Diamond'
                                            ? 'bg-purple-100 text-purple-800 border-purple-200'
                                            : customer.vip_tier === 'Platinum'
                                                ? 'bg-blue-100 text-blue-800 border-blue-200'
                                                : customer.vip_tier === 'Gold'
                                                    ? 'bg-amber-100 text-amber-800 border-amber-200'
                                                    : 'bg-slate-100 text-slate-700 border-slate-200';

                                    return (
                                        <tr
                                            key={customer.id}
                                            onClick={() => handleOpenCustomerDetail(customer.id)}
                                            title="Bấm để xem hồ sơ chi tiết & lịch sử lưu trú của khách hàng"
                                            className="hover:bg-blue-50/40 transition group cursor-pointer"
                                        >
                                            {/* Thứ hạng */}
                                            <td className="py-3.5 px-5 text-center">
                                                <span className={`inline-flex items-center justify-center w-7 h-7 rounded-xl text-xs ${rankBadge}`}>
                                                    {customer.rank}
                                                </span>
                                            </td>

                                            {/* Khách hàng Avatar + Name */}
                                            <td className="py-3.5 px-5">
                                                <div className="flex items-center gap-3">
                                                    <UserAvatar
                                                        avatar={customer.avatar}
                                                        name={customer.full_name}
                                                        role="guest"
                                                        size="md"
                                                    />
                                                    <div className="min-w-0">
                                                        <strong className="text-slate-900 text-xs font-bold block truncate group-hover:text-blue-600 transition">
                                                            {customer.full_name}
                                                        </strong>
                                                        <span className="text-[11px] text-slate-400 block truncate font-mono">
                                                            @{customer.username}
                                                        </span>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* Liên hệ Phone + Email */}
                                            <td className="py-3.5 px-5">
                                                <div className="space-y-0.5 text-[11px]">
                                                    <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                                                        <Phone className="w-3 h-3 text-slate-400" />
                                                        <span>{customer.phone_number || '—'}</span>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 text-slate-400">
                                                        <Mail className="w-3 h-3 text-slate-400" />
                                                        <span className="truncate max-w-[150px]">{customer.email || '—'}</span>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* Hạng thẻ VIP */}
                                            <td className="py-3.5 px-5">
                                                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border ${tierBadge}`}>
                                                    <Crown className="w-3 h-3" />
                                                    {customer.vip_tier}
                                                </span>
                                            </td>

                                            {/* Lượt đặt phòng */}
                                            <td className="py-3.5 px-5 text-center">
                                                <span className="font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-lg text-xs">
                                                    {customer.booking_count} đơn
                                                </span>
                                            </td>

                                            {/* Tổng chi tiêu */}
                                            <td className="py-3.5 px-5 text-right">
                                                <div className="inline-flex items-center justify-end gap-2">
                                                    <div>
                                                        <div className="font-bold text-emerald-600 text-sm font-sans tabular-nums">
                                                            {formatVND(customer.total_spent)}
                                                        </div>
                                                        <span className="text-[10px] text-slate-400 group-hover:text-blue-600 transition">
                                                            Đã thanh toán • Xem hồ sơ
                                                        </span>
                                                    </div>
                                                    <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-blue-600 group-hover:translate-x-0.5 transition shrink-0" />
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* ========================================================================= */}
            {/* PHẦN 6: BẢNG XẾP HẠNG TOP DOANH NGHIỆP ĐỐI TÁC (B2B CORPORATE PARTNERS)   */}
            {/* ========================================================================= */}
            <div className="bg-white rounded-2xl sm:rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <div className="flex items-center gap-2">
                            <Building2 className="w-5 h-5 text-indigo-600" />
                            <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                                Top Doanh Nghiệp Đối Tác (B2B Corporate Partners)
                            </h2>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                            Các công ty, tập đoàn lữ hành & đối tác sự kiện M.I.C.E có đóng góp doanh thu lớn nhất
                        </p>
                    </div>
                    <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200/80 self-start sm:self-auto flex items-center gap-1.5">
                        <Briefcase className="w-3.5 h-3.5 text-indigo-600" />
                        Hợp Đồng Đoàn & Sự Kiện
                    </span>
                </div>

                {/* Table Top B2B Partners */}
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                        <thead>
                            <tr className="bg-slate-50/70 border-b border-slate-200/70 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                <th className="py-3 px-5 text-center w-16">THỨ HẠNG</th>
                                <th className="py-3 px-5">DOANH NGHIỆP / CÔNG TY</th>
                                <th className="py-3 px-5">MÃ HỢP ĐỒNG & ƯU ĐÃI</th>
                                <th className="py-3 px-5">ĐẠI DIỆN LIÊN HỆ</th>
                                <th className="py-3 px-5 text-center">SỐ ĐOÀN ĐÃ TỔ CHỨC</th>
                                <th className="py-3 px-5 text-right">TỔNG DOANH THU ĐÓNG GÓP</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {isLoading ? (
                                <tr>
                                    <td colSpan="6" className="py-12 text-center text-slate-400">
                                        <div className="w-5 h-5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
                                        <span>Đang tải danh sách doanh nghiệp đối tác...</span>
                                    </td>
                                </tr>
                            ) : topCorporatePartners.length === 0 ? (
                                <tr>
                                    <td colSpan="6" className="py-10 text-center text-slate-400">
                                        Chưa có dữ liệu đặt phòng đoàn doanh nghiệp
                                    </td>
                                </tr>
                            ) : (
                                topCorporatePartners.map((partner) => {
                                    const rankBadge =
                                        partner.rank === 1
                                            ? 'bg-amber-400 text-slate-950 font-black shadow-md shadow-amber-400/30 ring-2 ring-amber-300'
                                            : partner.rank === 2
                                                ? 'bg-slate-300 text-slate-900 font-black shadow-xs'
                                                : partner.rank === 3
                                                    ? 'bg-amber-700/80 text-white font-black'
                                                    : 'bg-slate-100 text-slate-600 font-bold';

                                    return (
                                        <tr
                                            key={partner.id}
                                            onClick={() => setSelectedPartnerForHistory(partner)}
                                            title="Bấm để xem lịch sử các đơn đặt đoàn của doanh nghiệp này"
                                            className="hover:bg-indigo-50/40 transition group cursor-pointer"
                                        >
                                            {/* Thứ hạng */}
                                            <td className="py-3.5 px-5 text-center">
                                                <span className={`inline-flex items-center justify-center w-7 h-7 rounded-xl text-xs ${rankBadge}`}>
                                                    {partner.rank}
                                                </span>
                                            </td>

                                            {/* Tên công ty & Mã số thuế */}
                                            <td className="py-3.5 px-5">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white font-bold flex items-center justify-center text-xs shadow-xs shrink-0">
                                                        <Building2 className="w-4 h-4" />
                                                    </div>
                                                    <div className="min-w-0">
                                                        <strong className="text-slate-900 text-xs font-bold block truncate group-hover:text-indigo-600 transition">
                                                            {partner.company_name}
                                                        </strong>
                                                        <span className="text-[11px] text-slate-400 block truncate font-mono">
                                                            MST: {partner.tax_code}
                                                        </span>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* Mã Hợp đồng & Ưu đãi */}
                                            <td className="py-3.5 px-5">
                                                <div className="space-y-1">
                                                    <span className="inline-flex items-center gap-1 font-mono font-bold text-[11px] bg-slate-100 text-slate-800 px-2 py-0.5 rounded-lg border border-slate-200">
                                                        <Tag className="w-3 h-3 text-indigo-500" />
                                                        {partner.corporate_code}
                                                    </span>
                                                    <div className="text-[10px] text-emerald-600 font-semibold flex items-center gap-1">
                                                        <Percent className="w-3 h-3" />
                                                        Chiết khấu {partner.discount_percent}%
                                                    </div>
                                                </div>
                                            </td>

                                            {/* Người đại diện liên hệ */}
                                            <td className="py-3.5 px-5">
                                                <div className="space-y-0.5 text-[11px]">
                                                    <div className="font-semibold text-slate-800 truncate max-w-[160px]">
                                                        {partner.contact_person}
                                                    </div>
                                                    <div className="flex items-center gap-1.5 text-slate-500">
                                                        <Phone className="w-3 h-3 text-slate-400" />
                                                        <span>{partner.contact_phone}</span>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* Số đoàn đã tổ chức */}
                                            <td className="py-3.5 px-5 text-center">
                                                <span className="font-bold text-indigo-700 bg-indigo-50 border border-indigo-200/60 px-2.5 py-1 rounded-lg text-xs">
                                                    {partner.total_groups} đoàn
                                                </span>
                                            </td>

                                            {/* Tổng doanh thu */}
                                            <td className="py-3.5 px-5 text-right">
                                                <div className="inline-flex items-center justify-end gap-2">
                                                    <div>
                                                        <div className="font-bold text-indigo-700 text-sm font-sans tabular-nums">
                                                            {formatVND(partner.total_revenue)}
                                                        </div>
                                                        <span className="text-[10px] text-slate-400 group-hover:text-indigo-600 transition">
                                                            Hóa đơn tổng đoàn • Xem lịch sử
                                                        </span>
                                                    </div>
                                                    <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-indigo-600 group-hover:translate-x-0.5 transition shrink-0" />
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
            </div>

            {/* ========================================================================= */}
            {/* PHẦN 6.5: THỐNG KÊ HIỆU QUẢ CHƯƠNG TRÌNH KHUYẾN MÃI                       */}
            {/* ========================================================================= */}
            <div className={`${activeSection === 'promotions' ? 'space-y-4' : 'hidden print:block print:space-y-4'}`}>
                {/* 4 THẺ KPI HIỆU QUẢ KHUYẾN MÃI */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                    {/* KPI 1: SỐ ĐƠN ÁP DỤNG MÃ */}
                    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs relative overflow-hidden">
                        <div className="flex items-center justify-between mb-2.5">
                            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                Đơn Áp Dụng Mã KM
                            </span>
                            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200/60 flex items-center justify-center text-blue-600 shrink-0">
                                <Tag className="w-4 h-4" />
                            </div>
                        </div>
                        <div className="text-xl sm:text-2xl font-extrabold text-slate-900 font-sans tabular-nums">
                            {isLoading ? (
                                <div className="h-7 w-20 bg-slate-200 animate-pulse rounded"></div>
                            ) : (
                                `${promoSummary.promo_bookings_count ?? 0} đơn`
                            )}
                        </div>
                        <div className="flex items-center gap-1.5 mt-1.5 text-[11px] flex-wrap">
                            {(promoSummary.bookings_growth_rate ?? 0) >= 0 ? (
                                <span className="inline-flex items-center gap-0.5 font-bold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded-full border border-emerald-200">
                                    <TrendingUp className="w-3 h-3" />
                                    +{promoSummary.bookings_growth_rate ?? 0}%
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-0.5 font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded-full border border-rose-200">
                                    <TrendingDown className="w-3 h-3" />
                                    {promoSummary.bookings_growth_rate ?? 0}%
                                </span>
                            )}
                            <span className="text-slate-400">
                                Chiếm <strong className="text-slate-700">{promoSummary.promo_booking_share ?? 0}%</strong> tổng booking
                            </span>
                        </div>
                    </div>

                    {/* KPI 2: DOANH THU TỪ ĐƠN CÓ KHUYẾN MÃI */}
                    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs relative overflow-hidden">
                        <div className="flex items-center justify-between mb-2.5">
                            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                Doanh Thu Khuyến Mãi
                            </span>
                            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/60 flex items-center justify-center text-emerald-600 shrink-0">
                                <DollarSign className="w-4 h-4" />
                            </div>
                        </div>
                        <div className="text-xl sm:text-2xl font-extrabold text-slate-900 font-sans tabular-nums">
                            {isLoading ? (
                                <div className="h-7 w-28 bg-slate-200 animate-pulse rounded"></div>
                            ) : (
                                formatVND(promoSummary.promo_revenue)
                            )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1.5 flex items-center justify-between gap-1">
                            <span>TB / đơn dùng mã:</span>
                            <strong className="text-emerald-700 font-bold tabular-nums">
                                {formatVND(promoSummary.avg_revenue_per_booking)}
                            </strong>
                        </div>
                    </div>

                    {/* KPI 3: TỔNG CHI PHÍ GIẢM GIÁ & ROI */}
                    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs relative overflow-hidden">
                        <div className="flex items-center justify-between mb-2.5">
                            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                Chi Phí Giảm Giá
                            </span>
                            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/60 flex items-center justify-center text-amber-600 shrink-0">
                                <Percent className="w-4 h-4" />
                            </div>
                        </div>
                        <div className="text-xl sm:text-2xl font-extrabold text-slate-900 font-sans tabular-nums">
                            {isLoading ? (
                                <div className="h-7 w-28 bg-slate-200 animate-pulse rounded"></div>
                            ) : (
                                formatVND(promoSummary.total_discount_given)
                            )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1.5 flex items-center justify-between gap-1">
                            <span>Hiệu suất ROI:</span>
                            <strong className="text-indigo-700 font-bold tabular-nums">
                                {promoSummary.roi_ratio > 0 ? `${promoSummary.roi_ratio}x doanh thu` : '—'}
                            </strong>
                        </div>
                    </div>

                    {/* KPI 4: TỶ LỆ SỬ DỤNG HẠN MỨC */}
                    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs relative overflow-hidden">
                        <div className="flex items-center justify-between mb-2.5">
                            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                Tỷ Lệ Dùng Hạn Mức
                            </span>
                            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200/60 flex items-center justify-center text-indigo-600 shrink-0">
                                <Award className="w-4 h-4" />
                            </div>
                        </div>
                        <div className="text-xl sm:text-2xl font-extrabold text-slate-900 font-sans tabular-nums flex items-baseline gap-2">
                            {isLoading ? (
                                <div className="h-7 w-20 bg-slate-200 animate-pulse rounded"></div>
                            ) : (
                                <>
                                    <span>{promoSummary.overall_redemption_rate ?? 0}%</span>
                                    <span className="text-xs font-normal text-slate-400">
                                        ({promoSummary.total_used_count ?? 0}/{promoSummary.total_usage_limit ?? 0})
                                    </span>
                                </>
                            )}
                        </div>
                        <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2">
                            <div
                                className="bg-gradient-to-r from-indigo-500 to-blue-500 h-full rounded-full transition-all duration-700"
                                style={{ width: `${Math.min(promoSummary.overall_redemption_rate || 0, 100)}%` }}
                            ></div>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1.5 flex items-center justify-between">
                            <span>Mã đang chạy:</span>
                            <strong className="text-emerald-600 font-bold">
                                {promoSummary.active_promotions ?? 0}/{promoSummary.total_promotions ?? 0} mã
                            </strong>
                        </div>
                    </div>
                </div>

                {/* BIỂU ĐỒ SO SÁNH DOANH THU VS CHI PHÍ GIẢM GIÁ & CƠ CẤU LOẠI ƯU ĐÃI */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    {/* Biểu đồ cột: Doanh thu vs Chi phí giảm giá theo Mã KM */}
                    <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100">
                            <div>
                                <h3 className="text-base font-bold text-slate-900 tracking-tight">
                                    So Sánh Doanh Thu &amp; Chi Phí Giảm Giá Theo Mã
                                </h3>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Đối chiếu doanh thu tạo ra và chi phí khuyến mãi của các mã phát sinh trong kỳ ({reportData?.filter_label || timeFilter})
                                </p>
                            </div>
                            <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 self-start sm:self-auto">
                                Top {promoChartData.length} mã trong kỳ
                            </span>
                        </div>

                        <div className="h-64 sm:h-72 w-full">
                            {isLoading ? (
                                <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs font-semibold gap-2">
                                    <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                                    <span>Đang tổng hợp dữ liệu khuyến mãi...</span>
                                </div>
                            ) : promoChartData.length === 0 ? (
                                <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-1.5 text-center px-4">
                                    <Tag className="w-8 h-8 text-slate-300" />
                                    <span className="text-xs font-semibold text-slate-600">
                                        Chưa có đơn đặt phòng nào áp dụng mã khuyến mãi trong kỳ này
                                    </span>
                                    <span className="text-[11px] text-slate-400">
                                        Hãy thử mở rộng mốc thời gian (Tháng này / Năm nay) hoặc xem bảng lũy kế bên dưới
                                    </span>
                                </div>
                            ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={promoChartData} margin={{ top: 10, right: 12, left: 0, bottom: 5 }}>
                                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                                        <XAxis
                                            dataKey="code"
                                            stroke="#64748b"
                                            fontSize={11}
                                            fontWeight={600}
                                            tickLine={false}
                                            axisLine={{ stroke: '#e2e8f0' }}
                                        />
                                        <YAxis
                                            stroke="#94a3b8"
                                            fontSize={11}
                                            tickLine={false}
                                            axisLine={false}
                                            tickFormatter={formatShortVND}
                                            width={50}
                                        />
                                        <Tooltip content={<CustomPromoBarTooltip />} />
                                        <Legend
                                            wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                                        />
                                        <Bar
                                            dataKey="revenue"
                                            name="Doanh thu mang lại"
                                            fill="#2563eb"
                                            radius={[6, 6, 0, 0]}
                                            maxBarSize={36}
                                        />
                                        <Bar
                                            dataKey="discount"
                                            name="Tổng tiền đã giảm"
                                            fill="#f59e0b"
                                            radius={[6, 6, 0, 0]}
                                            maxBarSize={36}
                                        />
                                    </BarChart>
                                </ResponsiveContainer>
                            )}
                        </div>
                    </div>

                    {/* Biểu đồ tròn: Cơ cấu theo Loại ưu đãi (% vs Cố định) */}
                    <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs flex flex-col justify-between">
                        <div>
                            <div className="mb-4 pb-3 border-b border-slate-100">
                                <h3 className="text-base font-bold text-slate-900 tracking-tight">
                                    Cơ Cấu Loại Khuyến Mãi
                                </h3>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    So sánh hiệu quả mã Giảm % và Giảm tiền cố định
                                </p>
                            </div>

                            <div className="h-52 relative flex items-center justify-center">
                                {isLoading ? (
                                    <div className="text-slate-400 text-xs font-semibold flex items-center gap-2">
                                        <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                                        <span>Đang vẽ biểu đồ...</span>
                                    </div>
                                ) : activePromoTypePieData.length === 0 ? (
                                    <div className="text-slate-400 text-xs text-center">
                                        Chưa có dữ liệu phát sinh trong kỳ
                                    </div>
                                ) : (
                                    <ResponsiveContainer width="100%" height="100%">
                                        <PieChart>
                                            <Pie
                                                data={activePromoTypePieData.map((d) => ({
                                                    ...d,
                                                    value: d.revenue > 0 ? d.revenue : d.bookings_count,
                                                    booking_count: d.bookings_count,
                                                }))}
                                                cx="50%"
                                                cy="50%"
                                                innerRadius={48}
                                                outerRadius={76}
                                                paddingAngle={3}
                                                dataKey="value"
                                            >
                                                {activePromoTypePieData.map((entry) => (
                                                    <Cell key={entry.code} fill={entry.color} stroke="#ffffff" strokeWidth={2} />
                                                ))}
                                            </Pie>
                                            <Tooltip content={<CustomPieTooltip />} />
                                        </PieChart>
                                    </ResponsiveContainer>
                                )}
                            </div>
                        </div>

                        <div className="space-y-2.5 pt-3 border-t border-slate-100 text-xs">
                            {promoByType.map((item) => (
                                <div key={item.code} className="p-2.5 rounded-xl bg-slate-50/80 border border-slate-100">
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span
                                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                                style={{ backgroundColor: item.color }}
                                            ></span>
                                            <span className="font-semibold text-slate-700 truncate">{item.name}</span>
                                        </div>
                                        <span className="text-[11px] font-bold text-slate-500 bg-white px-2 py-0.5 rounded-full border border-slate-200 shrink-0">
                                            {item.percentage}%
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1.5">
                                        <span>{item.bookings_count} đơn • Giảm {formatVND(item.discount)}</span>
                                        <strong className="text-slate-900 tabular-nums">{formatVND(item.revenue)}</strong>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* BẢNG XẾP HẠNG HIỆU QUẢ TỪNG CHƯƠNG TRÌNH KHUYẾN MÃI */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                    <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div>
                            <div className="flex items-center gap-2">
                                <Tag className="w-5 h-5 text-blue-600" />
                                <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                                    Bảng Hiệu Quả Chi Tiết Từng Mã Khuyến Mãi
                                </h2>
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Theo dõi tỷ lệ sử dụng hạn mức, số đơn áp dụng, chi phí giảm giá và doanh thu mang lại của từng chương trình
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 print:hidden">
                            {[
                                { id: 'all', label: `Tất cả (${topPromotions.length})` },
                                { id: 'active', label: 'Đang diễn ra' },
                                { id: 'used_in_period', label: 'Có đơn trong kỳ' },
                                { id: 'expired', label: 'Hết hạn / Dừng' },
                            ].map((f) => (
                                <button
                                    key={f.id}
                                    type="button"
                                    onClick={() => setPromoTableFilter(f.id)}
                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                                        promoTableFilter === f.id
                                            ? 'bg-blue-600 text-white shadow-2xs'
                                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                >
                                    {f.label}
                                </button>
                            ))}

                            <button
                                type="button"
                                onClick={() => navigate('/admin/promotions')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-slate-900 text-white hover:bg-slate-800 transition cursor-pointer"
                            >
                                <span>Quản lý mã</span>
                                <ExternalLink className="w-3 h-3" />
                            </button>
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="bg-slate-50/70 border-b border-slate-200/70 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                    <th className="py-3 px-4 text-center w-14">HẠNG</th>
                                    <th className="py-3 px-4">MÃ &amp; CHƯƠNG TRÌNH</th>
                                    <th className="py-3 px-4">ƯU ĐÃI &amp; ĐIỀU KIỆN</th>
                                    <th className="py-3 px-4">TRẠNG THÁI</th>
                                    <th className="py-3 px-4">LƯỢT DÙNG / HẠN MỨC</th>
                                    <th className="py-3 px-4 text-center">ĐƠN TRONG KỲ</th>
                                    <th className="py-3 px-4 text-right">TIỀN ĐÃ GIẢM</th>
                                    <th className="py-3 px-4 text-right">DOANH THU &amp; ROI</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {isLoading ? (
                                    <tr>
                                        <td colSpan="8" className="py-12 text-center text-slate-400">
                                            <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
                                            <span>Đang tải bảng hiệu quả khuyến mãi...</span>
                                        </td>
                                    </tr>
                                ) : filteredTopPromotions.length === 0 ? (
                                    <tr>
                                        <td colSpan="8" className="py-10 text-center text-slate-400">
                                            Không có chương trình khuyến mãi nào phù hợp bộ lọc
                                        </td>
                                    </tr>
                                ) : (
                                    filteredTopPromotions.map((promo) => {
                                        const statusStyle =
                                            promo.status === 'active'
                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                : promo.status === 'upcoming'
                                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                : promo.status === 'inactive'
                                                ? 'bg-slate-100 text-slate-600 border-slate-200'
                                                : 'bg-rose-50 text-rose-700 border-rose-200';

                                        const rankBadge =
                                            promo.rank === 1
                                                ? 'bg-amber-400 text-slate-950 font-black'
                                                : promo.rank === 2
                                                ? 'bg-slate-300 text-slate-900 font-black'
                                                : promo.rank === 3
                                                ? 'bg-amber-700/80 text-white font-black'
                                                : 'bg-slate-100 text-slate-600 font-bold';

                                        return (
                                            <tr key={promo.id} className="hover:bg-slate-50/80 transition">
                                                <td className="py-3.5 px-4 text-center">
                                                    <span className={`inline-flex items-center justify-center w-6 h-6 rounded-lg text-[11px] ${rankBadge}`}>
                                                        {promo.rank}
                                                    </span>
                                                </td>
                                                <td className="py-3.5 px-4">
                                                    <div className="min-w-[160px]">
                                                        <span className="inline-flex items-center gap-1 font-mono font-bold text-xs text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200/80">
                                                            {promo.code}
                                                        </span>
                                                        <div className="font-semibold text-slate-800 mt-1 truncate max-w-[220px]" title={promo.name}>
                                                            {promo.name}
                                                        </div>
                                                        <div className="text-[10px] text-slate-400 mt-0.5">
                                                            {promo.valid_from} → {promo.valid_to}
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="py-3.5 px-4">
                                                    <div className="font-bold text-slate-900">
                                                        {promo.discount_type === 'percentage'
                                                            ? `Giảm ${promo.discount_value}%`
                                                            : `Giảm ${formatVND(promo.discount_value)}`}
                                                    </div>
                                                    <div className="text-[10px] text-slate-500 mt-0.5 space-y-0.5">
                                                        {promo.min_order_value > 0 && (
                                                            <div>Đơn tối thiểu: {formatVND(promo.min_order_value)}</div>
                                                        )}
                                                        {promo.discount_type === 'percentage' && promo.max_discount_amount > 0 && (
                                                            <div>Tối đa: {formatVND(promo.max_discount_amount)}</div>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="py-3.5 px-4 whitespace-nowrap">
                                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${statusStyle}`}>
                                                        {promo.status_label}
                                                    </span>
                                                </td>
                                                <td className="py-3.5 px-4 min-w-[140px]">
                                                    <div className="flex items-center justify-between text-[11px] mb-1">
                                                        <span className="font-bold text-slate-800 tabular-nums">
                                                            {promo.used_count}/{promo.usage_limit}
                                                        </span>
                                                        <span className="text-slate-400 font-semibold tabular-nums">
                                                            {promo.redemption_rate}%
                                                        </span>
                                                    </div>
                                                    <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                                                        <div
                                                            className={`h-full rounded-full ${
                                                                promo.redemption_rate >= 90
                                                                    ? 'bg-rose-500'
                                                                    : promo.redemption_rate >= 50
                                                                    ? 'bg-amber-500'
                                                                    : 'bg-blue-500'
                                                            }`}
                                                            style={{ width: `${Math.min(promo.redemption_rate || 0, 100)}%` }}
                                                        ></div>
                                                    </div>
                                                </td>
                                                <td className="py-3.5 px-4 text-center whitespace-nowrap">
                                                    <span className="font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded-lg">
                                                        {promo.period_bookings} đơn
                                                    </span>
                                                    <div className="text-[10px] text-slate-400 mt-0.5">
                                                        Lũy kế: {promo.all_time_bookings} đơn
                                                    </div>
                                                </td>
                                                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                                    <div className="font-bold text-amber-600 tabular-nums">
                                                        {formatVND(promo.period_discount)}
                                                    </div>
                                                    {promo.all_time_discount > 0 && promo.all_time_discount !== promo.period_discount && (
                                                        <div className="text-[10px] text-slate-400 tabular-nums">
                                                            Lũy kế: {formatVND(promo.all_time_discount)}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                                    <div className="font-bold text-emerald-600 text-sm tabular-nums">
                                                        {formatVND(promo.period_revenue)}
                                                    </div>
                                                    <div className="text-[10px] text-slate-500">
                                                        {promo.roi_ratio > 0 ? (
                                                            <span className="text-indigo-600 font-semibold">ROI: {promo.roi_ratio}x</span>
                                                        ) : (
                                                            <span>Lũy kế: {formatVND(promo.all_time_revenue)}</span>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            {/* ========================================================================= */}
            {/* PHẦN 7: HIỆU QUẢ & NHẬT KÝ TRỢ LÝ AI CONCIERGE                           */}
            {/* ========================================================================= */}
            <div className={`${activeSection === 'chatbot' ? 'block' : 'hidden print:block'}`}>
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <div className="flex items-center gap-2">
                            <Bot className="w-5 h-5 text-sky-600" />
                            <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                                Hiệu Quả & Nhật Ký Trợ Lý AI Concierge
                            </h2>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                            Giám sát lưu lượng hỏi đáp, phân bố ngôn ngữ, tỷ lệ Gemini AI và các yêu cầu chuyển tiếp Lễ tân
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                        {typeof chatbotSummary.satisfaction_rate === 'number' && (
                            <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200/80 flex items-center gap-1.5">
                                <ThumbsUp className="w-3.5 h-3.5 text-emerald-600" />
                                Hài lòng: {chatbotSummary.satisfaction_rate}% ({chatbotSummary.helpful_count || 0}/{chatbotSummary.feedback_total || 0})
                            </span>
                        )}
                        <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-sky-50 text-sky-800 border border-sky-200/80 flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-sky-600" />
                            Độ trễ TB: {chatbotSummary.avg_latency_ms || 0} ms
                        </span>
                    </div>
                </div>

                <div className="p-5 sm:p-6 space-y-6">
                    {/* 4 thẻ KPI Chatbot */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="p-4 rounded-2xl bg-sky-50/60 border border-sky-100">
                            <div className="flex items-center justify-between text-xs text-sky-800 font-semibold">
                                <span>Tổng lượt tư vấn AI</span>
                                <MessageSquare className="w-4 h-4 text-sky-600" />
                            </div>
                            <div className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">
                                {chatbotSummary.total_interactions || 0}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-1">
                                Đã đăng nhập: <strong className="text-slate-700">{chatbotSummary.authenticated_count || 0}</strong> lượt
                                {typeof chatbotSummary.growth_rate === 'number' && (
                                    <span className={`ml-2 font-semibold ${chatbotSummary.growth_rate >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                        ({chatbotSummary.growth_rate >= 0 ? '+' : ''}{chatbotSummary.growth_rate}%)
                                    </span>
                                )}
                            </div>
                        </div>

                        <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-100">
                            <div className="flex items-center justify-between text-xs text-emerald-800 font-semibold">
                                <span>Phản hồi Gemini AI</span>
                                <Sparkles className="w-4 h-4 text-emerald-600" />
                            </div>
                            <div className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">
                                {chatbotSummary.ai_success_rate || 0}%
                            </div>
                            <div className="text-[11px] text-slate-500 mt-1">
                                AI: <strong className="text-emerald-700">{chatbotSummary.ai_responses || 0}</strong> • Fallback:{' '}
                                <strong className="text-amber-700">{chatbotSummary.fallback_responses || 0}</strong>
                            </div>
                        </div>

                        <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-100">
                            <div className="flex items-center justify-between text-xs text-amber-900 font-semibold">
                                <span>Nghiệp vụ tự động xử lý</span>
                                <CheckCircle2 className="w-4 h-4 text-amber-600" />
                            </div>
                            <div className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">
                                {chatbotSummary.inhouse_actions_count || 0}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-1">
                                Dọn phòng, kỹ thuật, đồ thất lạc & đặt món
                            </div>
                        </div>

                        <div className="p-4 rounded-2xl bg-rose-50/60 border border-rose-100">
                            <div className="flex items-center justify-between text-xs text-rose-900 font-semibold">
                                <span>Tỷ lệ chuyển tiếp Lễ tân</span>
                                <Headphones className="w-4 h-4 text-rose-600" />
                            </div>
                            <div className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">
                                {chatbotSummary.handoff_rate || 0}%
                            </div>
                            <div className="text-[11px] text-slate-500 mt-1">
                                Tổng yêu cầu gặp nhân viên: <strong className="text-rose-700">{chatbotSummary.handoff_count || 0}</strong>
                            </div>
                        </div>
                    </div>

                    {/* 2 Biểu đồ: Chủ đề & Ngôn ngữ */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        <div className="lg:col-span-2 p-4 rounded-2xl border border-slate-200/80 bg-slate-50/40">
                            <div className="flex items-center justify-between mb-3">
                                <h3 className="text-sm font-bold text-slate-800">Top Chủ Đề Khách Hàng Quan Tâm</h3>
                                <span className="text-[11px] text-slate-400">Phân loại theo ý định (Intent)</span>
                            </div>
                            {chatbotIntents.length === 0 ? (
                                <div className="h-56 flex items-center justify-center text-xs text-slate-400">
                                    Chưa có dữ liệu tương tác chatbot trong kỳ này
                                </div>
                            ) : (
                                <div className="h-64 w-full">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={chatbotIntents.slice(0, 8)} layout="vertical" margin={{ top: 4, right: 20, left: 10, bottom: 4 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                                            <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                                            <YAxis dataKey="name" type="category" width={165} tick={{ fontSize: 11, fill: '#334155' }} />
                                            <Tooltip
                                                formatter={(val) => [`${val} lượt`, 'Số câu hỏi']}
                                                contentStyle={{ borderRadius: '12px', fontSize: '12px', borderColor: '#cbd5e1' }}
                                            />
                                            <Bar dataKey="count" radius={[0, 6, 6, 0]} barSize={18}>
                                                {chatbotIntents.slice(0, 8).map((entry) => (
                                                    <Cell key={entry.code} fill={entry.color} />
                                                ))}
                                            </Bar>
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            )}
                        </div>

                        <div className="p-4 rounded-2xl border border-slate-200/80 bg-slate-50/40">
                            <div className="flex items-center justify-between mb-3">
                                <h3 className="text-sm font-bold text-slate-800">Ngôn Ngữ Giao Tiếp</h3>
                                <span className="text-[11px] text-slate-400">VI / EN / KO / ZH</span>
                            </div>
                            {chatbotLangs.length === 0 ? (
                                <div className="h-56 flex items-center justify-center text-xs text-slate-400">
                                    Chưa có dữ liệu ngôn ngữ
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    <div className="h-44 w-full">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <PieChart>
                                                <Pie
                                                    data={chatbotLangs}
                                                    dataKey="count"
                                                    nameKey="name"
                                                    cx="50%"
                                                    cy="50%"
                                                    innerRadius={42}
                                                    outerRadius={68}
                                                    paddingAngle={3}
                                                >
                                                    {chatbotLangs.map((entry) => (
                                                        <Cell key={entry.code} fill={entry.color} />
                                                    ))}
                                                </Pie>
                                                <Tooltip formatter={(val) => [`${val} lượt`, 'Số câu hỏi']} />
                                            </PieChart>
                                        </ResponsiveContainer>
                                    </div>
                                    <div className="space-y-1.5">
                                        {chatbotLangs.map((lg) => (
                                            <div key={lg.code} className="flex items-center justify-between text-xs">
                                                <span className="flex items-center gap-2 text-slate-700 font-medium">
                                                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: lg.color }} />
                                                    {lg.name}
                                                </span>
                                                <span className="font-bold text-slate-800 tabular-nums">
                                                    {lg.count} ({lg.percentage}%)
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Bảng Nhật ký câu hỏi gần nhất */}
                    <div>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                            <h3 className="text-sm font-bold text-slate-800">Nhật Ký Tương Tác Gần Nhất</h3>
                            <div className="flex flex-wrap items-center gap-1.5">
                                {[
                                    { id: 'all', label: 'Tất cả' },
                                    { id: 'handoff', label: 'Chuyển Lễ tân (Handoff)' },
                                    { id: 'fallback', label: 'Dùng Fallback' },
                                    { id: 'unhelpful', label: 'Chưa hài lòng (👎)' }
                                ].map((tab) => (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setChatbotLogFilter(tab.id)}
                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                                            chatbotLogFilter === tab.id
                                                ? 'bg-sky-600 text-white shadow-2xs'
                                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                        }`}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="bg-slate-50/80 border-b border-slate-200/70 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                        <th className="py-2.5 px-4">Thời gian</th>
                                        <th className="py-2.5 px-4">Khách hàng</th>
                                        <th className="py-2.5 px-4">Ngôn ngữ</th>
                                        <th className="py-2.5 px-4">Chủ đề</th>
                                        <th className="py-2.5 px-4">Câu hỏi (đã che SĐT)</th>
                                        <th className="py-2.5 px-4">Nguồn / Độ trễ</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {filteredChatbotLogs.length === 0 ? (
                                        <tr>
                                            <td colSpan="6" className="py-8 text-center text-slate-400">
                                                Không có bản ghi nhật ký phù hợp bộ lọc
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredChatbotLogs.map((log) => (
                                            <tr key={log.id} className="hover:bg-slate-50/80 transition">
                                                <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                                                    {log.created_at}
                                                </td>
                                                <td className="py-2.5 px-4 font-medium text-slate-800 whitespace-nowrap">
                                                    {log.user_display}
                                                </td>
                                                <td className="py-2.5 px-4">
                                                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px] uppercase">
                                                        {log.detected_lang}
                                                    </span>
                                                </td>
                                                <td className="py-2.5 px-4 whitespace-nowrap">
                                                    <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200/80 text-[10px] font-semibold">
                                                        {log.intent_label}
                                                    </span>
                                                </td>
                                                <td className="py-2.5 px-4 text-slate-700 max-w-xs truncate" title={log.user_message}>
                                                    {log.user_message}
                                                </td>
                                                <td className="py-2.5 px-4 whitespace-nowrap">
                                                    <span
                                                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                                            log.response_source.startsWith('gemini')
                                                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                                : log.response_source === 'confirm_action'
                                                                ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                                                        }`}
                                                    >
                                                        {log.response_source === 'local_smart_fallback'
                                                            ? 'Fallback'
                                                            : log.response_source === 'confirm_action'
                                                            ? 'Xác nhận'
                                                            : 'Gemini AI'}
                                                    </span>
                                                    {log.latency_ms > 0 && (
                                                        <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                                                            {log.latency_ms}ms
                                                        </span>
                                                    )}
                                                    {log.user_feedback === 'helpful' && (
                                                        <span
                                                            className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]"
                                                            title="Khách đánh giá hữu ích"
                                                        >
                                                            <ThumbsUp className="w-3 h-3" />
                                                        </span>
                                                    )}
                                                    {log.user_feedback === 'unhelpful' && (
                                                        <span
                                                            className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px]"
                                                            title="Khách chưa hài lòng"
                                                        >
                                                            <ThumbsDown className="w-3 h-3" />
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </div>
            </div>

            {/* MODAL LỊCH SỬ ĐƠN ĐẶT ĐOÀN CỦA DOANH NGHIỆP B2B (DRILL-DOWN TỪ TOP DOANH NGHIỆP) */}
            <CorporatePartnerHistoryModal
                isOpen={Boolean(selectedPartnerForHistory)}
                partner={selectedPartnerForHistory}
                onClose={() => setSelectedPartnerForHistory(null)}
            />
        </div>
    );
}
