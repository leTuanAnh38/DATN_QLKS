import api from './api';

export const reportService = {
    /**
     * Lấy dữ liệu báo cáo & thống kê chuyên sâu từ API /api/reports/
     * @param {Object} params - { filter: 'day' | 'week' | 'month' | 'year' }
     */
    async getReports(params = {}) {
        try {
            const response = await api.get('/reports/', { params });
            return response.data;
        } catch (error) {
            console.error('Lỗi khi tải dữ liệu báo cáo thống kê:', error);
            throw error;
        }
    },

    /**
     * AI Cố vấn Điều hành: Phân tích số liệu kinh doanh & đề xuất chiến lược
     * POST /api/reports/ai-insights/
     */
    async getAiExecutiveInsights(filter = 'month') {
        try {
            const response = await api.post(
                '/reports/ai-insights/',
                { filter },
                { timeout: 35000 }
            );
            return response.data;
        } catch (error) {
            console.error('Lỗi khi AI phân tích báo cáo doanh thu:', error);
            return {
                success: false,
                message: error.response?.data?.message || error.response?.data?.detail || 'Không thể chạy phân tích AI cho báo cáo.'
            };
        }
    }
};

export default reportService;
