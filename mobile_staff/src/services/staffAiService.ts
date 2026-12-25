import * as ImagePicker from 'expo-image-picker';
import apiClient from '../api/client';

export interface MaintenanceAiAnalysis {
  issue_type: 'ac' | 'plumbing' | 'electric' | 'electronics' | 'furniture' | 'other';
  equipment_name: string;
  priority: 'urgent' | 'high' | 'normal';
  description: string;
  parts_replaced?: string;
}

export interface LostFoundAiAnalysis {
  category: 'electronics' | 'valuable' | 'documents' | 'clothing' | 'accessories' | 'other';
  item_name: string;
  description: string;
}

export interface GuestTranslationResult {
  translated_text: string;
  pronunciation_hint: string;
  back_translation_vi: string;
  spoken_text?: string;
}

export async function analyzeStaffPhoto<T = MaintenanceAiAnalysis | LostFoundAiAnalysis>(
  asset: ImagePicker.ImagePickerAsset,
  mode: 'maintenance' | 'lost_found',
  hint?: string
): Promise<{ success: boolean; data?: T; message?: string }> {
  try {
    const formData = new FormData();
    formData.append('mode', mode);
    if (hint && hint.trim()) {
      formData.append('hint', hint.trim());
    }
    const uri = asset.uri;
    const filename = uri.split('/').pop() || 'photo.jpg';
    const extMatch = /\.(\w+)$/.exec(filename);
    const mimeType = asset.mimeType || (extMatch ? `image/${extMatch[1].toLowerCase()}` : 'image/jpeg');
    // @ts-ignore React Native FormData file object
    formData.append('image', {
      uri,
      name: filename,
      type: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
    });

    const res = await apiClient.post('/services/ai-analyze-photo/', formData, {
      timeout: 22000,
    });
    if (res.data?.success && res.data?.data) {
      return { success: true, data: res.data.data as T };
    }
    return {
      success: false,
      message: res.data?.message || 'AI chưa nhận diện được ảnh này.',
    };
  } catch (err: any) {
    const msg =
      err?.response?.data?.message ||
      (!err?.response ? 'Không có kết nối mạng để dùng AI phân tích ảnh.' : 'Lỗi phân tích ảnh bằng AI.');
    return { success: false, message: msg };
  }
}

export async function translateForGuest(
  text: string,
  targetLang: 'en' | 'ko' | 'zh' | 'ja' | 'vi',
  context: 'housekeeping' | 'transport' | 'maintenance' | 'service' | 'general' = 'general'
): Promise<{ success: boolean; data?: GuestTranslationResult; message?: string }> {
  try {
    const res = await apiClient.post(
      '/services/ai-translate/',
      { text, target_lang: targetLang, context },
      { timeout: 18000 }
    );
    if (res.data?.success && res.data?.data) {
      return { success: true, data: res.data.data };
    }
    return {
      success: false,
      message: res.data?.message || 'Không thể dịch nội dung lúc này.',
    };
  } catch (err: any) {
    const msg =
      err?.response?.data?.message ||
      (!err?.response ? 'Mất kết nối mạng — hãy dùng các mẫu câu offline có sẵn bên dưới.' : 'Lỗi dịch AI.');
    return { success: false, message: msg };
  }
}

export async function translateVoiceForGuest(
  audioUri: string,
  targetLang: 'en' | 'ko' | 'zh' | 'ja' | 'vi',
  context: 'housekeeping' | 'transport' | 'maintenance' | 'service' | 'general' = 'general'
): Promise<{ success: boolean; data?: GuestTranslationResult; message?: string }> {
  try {
    const formData = new FormData();
    const filename = audioUri.split('/').pop() || 'voice_note.m4a';
    const extMatch = /\.(\w+)$/.exec(filename);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'm4a';
    const mimeMap: Record<string, string> = {
      m4a: 'audio/mp4',
      mp4: 'audio/mp4',
      aac: 'audio/aac',
      wav: 'audio/wav',
      mp3: 'audio/mpeg',
      webm: 'audio/webm',
      ogg: 'audio/ogg',
      '3gp': 'audio/3gpp',
    };
    // @ts-ignore React Native FormData file object
    formData.append('audio', {
      uri: audioUri,
      name: filename,
      type: mimeMap[ext] || 'audio/mp4',
    });
    formData.append('target_lang', targetLang);
    formData.append('context', context);

    const res = await apiClient.post('/services/ai-voice-translate/', formData, {
      timeout: 26000,
    });
    if (res.data?.success && res.data?.data) {
      return { success: true, data: res.data.data };
    }
    return {
      success: false,
      message: res.data?.message || 'AI chưa nghe rõ giọng nói. Vui lòng thử nói lại.',
    };
  } catch (err: any) {
    const msg =
      err?.response?.data?.message ||
      (!err?.response ? 'Mất kết nối mạng để dịch giọng nói — hãy dùng mẫu câu offline bên dưới.' : 'Lỗi dịch giọng nói AI.');
    return { success: false, message: msg };
  }
}

