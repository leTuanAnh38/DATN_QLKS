import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import apiClient, { subscribeAuthExpired } from '../api/client';
import {
  UserInfo,
  saveAuthTokens,
  saveUserInfo,
  getUserInfo,
  clearAuthData,
  getAccessToken,
  getPushToken,
  clearPushToken,
} from '../services/authStorage';
import { registerForPushNotifications, unregisterPushNotification } from '../services/notificationService';
import { getApiBaseUrl, setApiBaseUrl } from '../api/config';

interface AuthContextType {
  user: UserInfo | null;
  role: string | null;
  token: string | null;
  isLoading: boolean;
  apiUrl: string;
  login: (username: string, password: string) => Promise<{ success: boolean; message?: string; user?: UserInfo }>;
  logout: () => Promise<void>;
  updateServerUrl: (url: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [apiUrl, setApiUrlState] = useState('');

  useEffect(() => {
    initAuth();
    // Tự động đăng xuất trên UI khi token hết hạn hoàn toàn trong quá trình chạy
    const unsubscribe = subscribeAuthExpired(() => {
      setUser(null);
      setToken(null);
    });
    return unsubscribe;
  }, []);

  const initAuth = async () => {
    try {
      const currentUrl = await getApiBaseUrl();
      setApiUrlState(currentUrl);
      apiClient.defaults.baseURL = currentUrl;

      const savedToken = await getAccessToken();
      const savedUser = await getUserInfo();

      if (savedToken && savedUser) {
        if (savedUser.role === 'guest' && !savedUser.is_superuser) {
          await clearAuthData();
        } else {
          setToken(savedToken);
          setUser(savedUser);
          // Kích hoạt lại push token & âm thầm đồng bộ hồ sơ/quyền mới nhất từ server
          registerForPushNotifications().catch(() => {});
          refreshProfile().catch(() => {});
        }
      }
    } catch (e) {
      console.warn('Lỗi khởi tạo Auth:', e);
    } finally {
      setIsLoading(false);
    }
  };

  const login = async (username: string, password: string) => {
    try {
      const cleanIdentifier = username.trim();
      const res = await apiClient.post('/users/login/', {
        identifier: cleanIdentifier,
        username: cleanIdentifier,
        password: password,
      });

      const data = res.data;
      const accessToken = data.access || data.tokens?.access;
      const refreshToken = data.refresh || data.tokens?.refresh;

      if (accessToken) {
        const u = data.user || data;
        const isSuperuser = Boolean(u.is_superuser);
        const resolvedRole = u.role || 'service_staff';

        // Chặn tài khoản khách hàng (guest) đăng nhập vào ứng dụng nội bộ nhân viên
        if (resolvedRole === 'guest' && !isSuperuser) {
          await clearAuthData();
          return {
            success: false,
            message: 'Ứng dụng này chỉ dành cho nhân sự khách sạn. Quý khách vui lòng sử dụng website khách sạn.',
          };
        }

        await saveAuthTokens(accessToken, refreshToken);
        setToken(accessToken);

        const userData: UserInfo = {
          id: u.id,
          username: u.username || cleanIdentifier,
          email: u.email,
          first_name: u.first_name,
          last_name: u.last_name,
          phone_number: u.phone_number,
          role: resolvedRole,
          is_superuser: isSuperuser,
          avatar: u.avatar,
          department: u.department,
          employee_code: u.employee_code,
          position: u.position,
          shift: u.shift,
          hire_date: u.hire_date,
          address: u.address,
          permissions: u.permissions ?? null,
        };

        await saveUserInfo(userData);
        setUser(userData);

        // Đăng ký nhận push notifications
        registerForPushNotifications().catch(() => {});

        return { success: true, user: userData };
      } else {
        return { success: false, message: data.message || 'Đăng nhập không thành công.' };
      }
    } catch (err: any) {
      console.warn('Lỗi gọi API đăng nhập:', err);
      const msg = err.response?.data?.message || err.response?.data?.detail || 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra địa chỉ IP mạng.';
      return { success: false, message: msg };
    }
  };

  const logout = useCallback(async () => {
    try {
      const pushToken = await getPushToken();
      if (pushToken) {
        await unregisterPushNotification(pushToken);
        await clearPushToken();
      }
    } catch {}
    try {
      await apiClient.post('/users/logout/', {}, { timeout: 4000 });
    } catch {}
    await clearAuthData();
    setUser(null);
    setToken(null);
  }, []);

  const updateServerUrl = async (newUrl: string) => {
    const cleanUrl = newUrl.trim().replace(/\/+$/, '');
    await setApiBaseUrl(cleanUrl);
    apiClient.defaults.baseURL = cleanUrl;
    setApiUrlState(cleanUrl);
  };

  const refreshProfile = async () => {
    try {
      const res = await apiClient.get('/users/me/');
      if (res.data) {
        const u = res.data.user || res.data;
        const isSuperuser = Boolean(u.is_superuser);
        if (u.role === 'guest' && !isSuperuser) {
          await logout();
          return;
        }
        const updated: UserInfo = {
          id: u.id,
          username: u.username,
          email: u.email,
          first_name: u.first_name,
          last_name: u.last_name,
          phone_number: u.phone_number,
          role: u.role,
          is_superuser: isSuperuser,
          avatar: u.avatar,
          department: u.department,
          employee_code: u.employee_code,
          position: u.position,
          shift: u.shift,
          hire_date: u.hire_date,
          address: u.address,
          permissions: u.permissions ?? null,
        };
        await saveUserInfo(updated);
        setUser(updated);
      }
    } catch (e) {
      console.warn('Lỗi refresh profile:', e);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        role: user?.role || null,
        token,
        isLoading,
        apiUrl,
        login,
        logout,
        updateServerUrl,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
