import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { NotificationItem } from '../types';
import { api } from '../api/client';
import { useAuth } from './AuthContext';

interface NotificationContextType {
  notifications: NotificationItem[];
  unreadCount: number;
  toast: { title: string; message: string; type?: string } | null;
  dismissToast: () => void;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  fetchNotifications: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [toast, setToast] = useState<{ title: string; message: string; type?: string } | null>(null);

  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.getNotifications();
      if (res.success) {
        // If there's a new unread notification that wasn't previously in state, trigger toast
        if (res.data && res.data.length > 0) {
          const latest = res.data[0];
          if (!latest.isRead) {
            setNotifications((prev) => {
              if (prev.length > 0 && prev[0].id !== latest.id) {
                setToast({ title: latest.title, message: latest.message, type: latest.type });
              }
              return res.data;
            });
          } else {
            setNotifications(res.data);
          }
        } else {
          setNotifications([]);
        }
        setUnreadCount(res.unreadCount || 0);
      }
    } catch {
      // ignore background poll errors
    }
  }, [user]);

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 5000);
    return () => clearInterval(interval);
  }, [fetchNotifications]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 7000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const markAsRead = async (id: string) => {
    try {
      await api.markNotificationsRead(id);
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
        setUnreadCount(next.filter((n) => !n.isRead).length);
        return next;
      });
    } catch (e) {
      console.error(e);
    }
  };

  const markAllAsRead = async () => {
    try {
      await api.markNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (e) {
      console.error(e);
    }
  };

  const dismissToast = () => {
    setToast(null);
  };

  const isLowStockToast = toast?.type === 'LOW_STOCK';
  const isOutOfStockToast = toast?.type === 'OUT_OF_STOCK';

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        toast,
        dismissToast,
        markAsRead,
        markAllAsRead,
        fetchNotifications,
      }}
    >
      {children}
      {/* Global In-App Toast Banner */}
      {toast && (
        <div
          role="alert"
          className={`print:hidden fixed top-20 right-4 z-50 max-w-sm w-full rounded-xl shadow-2xl p-4 border flex items-start space-x-3 transition-all ${
            isOutOfStockToast
              ? 'bg-rose-950 text-white border-rose-500/70'
              : isLowStockToast
              ? 'bg-amber-950 text-white border-amber-400/70'
              : 'bg-slate-900 text-white border-orange-500/40'
          }`}
        >
          <div
            className={`w-9 h-9 rounded-full flex items-center justify-center text-white shrink-0 font-bold ${
              isOutOfStockToast
                ? 'bg-rose-600'
                : isLowStockToast
                ? 'bg-amber-500 text-slate-950'
                : 'bg-orange-500'
            }`}
          >
            {isOutOfStockToast ? '!' : isLowStockToast ? '⚠' : '🔔'}
          </div>
          <div className="flex-1 min-w-0">
            <h4
              className={`font-semibold text-sm ${
                isOutOfStockToast
                  ? 'text-rose-200'
                  : isLowStockToast
                  ? 'text-amber-200'
                  : 'text-orange-200'
              }`}
            >
              {toast.title}
            </h4>
            <p className="text-xs text-slate-200 mt-0.5 leading-relaxed">{toast.message}</p>
          </div>
          <button
            type="button"
            onClick={dismissToast}
            className="text-slate-400 hover:text-white text-xs font-semibold p-1 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}
    </NotificationContext.Provider>
  );
};

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
}
