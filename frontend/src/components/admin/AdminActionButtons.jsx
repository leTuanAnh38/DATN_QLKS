import React from 'react';
import { RefreshCw, Plus } from 'lucide-react';

export const ADMIN_HEADER_BTN_BASE =
    'h-9 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0';

export const ADMIN_REFRESH_BTN_CLASS = `${ADMIN_HEADER_BTN_BASE} px-3.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 hover:border-slate-300 shadow-2xs`;

export const ADMIN_PRIMARY_BTN_CLASS = `${ADMIN_HEADER_BTN_BASE} px-4 bg-blue-600 hover:bg-blue-700 text-white shadow-sm shadow-blue-600/20`;

export function AdminRefreshButton({
    onClick,
    isLoading = false,
    disabled = false,
    title = 'Làm mới dữ liệu',
    className = '',
    label = 'Làm mới',
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled || isLoading}
            title={title}
            className={`${ADMIN_REFRESH_BTN_CLASS} ${className}`.trim()}
        >
            <RefreshCw
                className={`w-3.5 h-3.5 shrink-0 ${
                    isLoading ? 'animate-spin text-blue-600' : 'text-slate-500'
                }`}
            />
            <span>{label}</span>
        </button>
    );
}

export function AdminPrimaryButton({
    onClick,
    children,
    icon: Icon = Plus,
    disabled = false,
    title,
    className = '',
    type = 'button',
}) {
    return (
        <button
            type={type}
            onClick={onClick}
            disabled={disabled}
            title={title}
            className={`${ADMIN_PRIMARY_BTN_CLASS} ${className}`.trim()}
        >
            {Icon && <Icon className="w-4 h-4 shrink-0" />}
            <span>{children}</span>
        </button>
    );
}

