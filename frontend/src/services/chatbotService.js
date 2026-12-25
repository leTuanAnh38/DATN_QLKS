import api from './api';

/**
 * Gửi tin nhắn câu hỏi tới Trợ lý ảo AI Concierge (Backend Django /api/chatbot/ask/)
 * @param {string} message - Câu hỏi của khách hàng
 * @param {Array} history - Lịch sử tối đa 8 tin nhắn gần nhất trong phiên trò chuyện [{role: 'user'|'model', text: '...'}]
 * @param {string} lang - Ngôn ngữ giao diện hiện tại ('vi' | 'en' | 'ko' | 'zh')
 * @param {number|null} bookingId - ID đơn đang chọn (nếu đang lưu trú nhiều phòng)
 * @param {Object|null} imageAttachment - Ảnh đính kèm tùy chọn { base64, mime }
 * @returns {Promise<Object>} { success: true, reply: '...', source: '...' }
 */
export const askChatbot = async (message, history = [], lang = 'vi', bookingId = null, imageAttachment = null) => {
    const payload = {
        message,
        history,
        lang,
    };
    if (bookingId) {
        payload.booking_id = bookingId;
    }
    if (imageAttachment && imageAttachment.base64) {
        payload.image_base64 = imageAttachment.base64;
        if (imageAttachment.mime) {
            payload.image_mime = imageAttachment.mime;
        }
    }
    const response = await api.post('/chatbot/ask/', payload);
    return response.data;
};

/**
 * Xác nhận thực thi hành động 2 bước từ AI Concierge (/api/chatbot/confirm-action/)
 * @param {Object} payload - { action_type: 'create_service_request' | 'human_handoff', ... }
 */
export const confirmChatbotAction = async (payload) => {
    const response = await api.post('/chatbot/confirm-action/', payload);
    return response.data;
};

/**
 * Lấy trạng thái lưu trú CHECKED_IN hiện tại để hiện ngay thanh In-House Bar khi mở khung chat
 * @param {string} lang - Ngôn ngữ hiện tại ('vi' | 'en' | 'ko' | 'zh')
 */
export const getChatbotStatus = async (lang = 'vi', bookingId = null) => {
    const params = { lang };
    if (bookingId) {
        params.booking_id = bookingId;
    }
    const response = await api.get('/chatbot/status/', { params });
    return response.data;
};

/**
 * Gửi đánh giá Hữu ích / Chưa hài lòng (👍 / 👎) cho một lượt phản hồi Chatbot
 * @param {number} interactionId
 * @param {'helpful' | 'unhelpful' | ''} feedback
 */
export const submitChatbotFeedback = async (interactionId, feedback) => {
    const response = await api.post('/chatbot/feedback/', {
        interaction_id: interactionId,
        feedback,
    });
    return response.data;
};

export default {
    askChatbot,
    confirmChatbotAction,
    getChatbotStatus,
    submitChatbotFeedback,
};
