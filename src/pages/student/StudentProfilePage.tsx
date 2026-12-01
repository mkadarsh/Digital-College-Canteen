import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  User as UserIcon,
  ClipboardList,
  CreditCard,
  Bell,
  HelpCircle,
  Info,
  ChevronRight,
  LogOut,
  LogIn,
  Clock,
  CheckCircle2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { useTenant } from '../../context/TenantContext';
import { CollegeCrest } from '../../components/common/CollegeCrest';

export const StudentProfilePage: React.FC = () => {
  const { user, logout } = useAuth();
  const { notifications, unreadCount, markAllAsRead } = useNotifications();
  const { currentCanteen } = useTenant();
  const navigate = useNavigate();
  const [activeInfoSheet, setActiveInfoSheet] = useState<'NOTIFS' | 'HELP' | 'ABOUT' | null>(null);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-10 space-y-5">
      {/* Header Row */}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">Student Profile</h1>
        <CollegeCrest variant="blue" size="sm" />
      </div>

      {/* User Identity Card */}
      <div className="bg-white rounded-2xl border border-[#E2EAF4] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-[#EEF5FD] border border-[#CFE1FA] text-[#0A66D6] flex items-center justify-center shrink-0">
            {user?.name ? (
              <span className="text-xl font-extrabold tracking-tight">
                {user.name
                  .split(' ')
                  .slice(0, 2)
                  .map((p) => p[0])
                  .join('')
                  .toUpperCase()}
              </span>
            ) : (
              <UserIcon className="w-7 h-7" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 truncate">
                {user?.name || 'Guest Student'}
              </h2>
              {user?.emailVerified && (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              )}
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              {user?.department || 'College of Engineering Trikaripur'}
              {user?.year ? ` · ${user.year}` : ''}
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
              {user?.studentId
                ? `Register No: ${user.studentId}`
                : user?.email || 'Sign in with your college email to sync orders'}
            </p>
          </div>
        </div>

        {!user && (
          <Link
            to="/login"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0A66D6] hover:bg-[#0856B8] text-white text-xs font-bold transition whitespace-nowrap shrink-0"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In</span>
          </Link>
        )}
      </div>

      {/* Navigation List Rows */}
      <div className="bg-white rounded-2xl border border-[#E2EAF4] divide-y divide-[#EDF2F9] overflow-hidden">
        <Link
          to="/student/orders"
          className="px-5 py-4 flex items-center justify-between hover:bg-[#F8FBFF] transition"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 rounded-xl bg-[#EEF5FD] text-[#0A66D6] flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">My Orders</div>
              <div className="text-xs text-slate-500">Active pickup tokens, QR receipts &amp; order history</div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </Link>

        <Link
          to="/student/orders"
          className="px-5 py-4 flex items-center justify-between hover:bg-[#F8FBFF] transition"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 rounded-xl bg-[#EEF5FD] text-[#0A66D6] flex items-center justify-center shrink-0">
              <CreditCard className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">Payments &amp; Receipts</div>
              <div className="text-xs text-slate-500">UPI, Card, Net Banking &amp; Counter Cash history</div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </Link>

        <button
          type="button"
          onClick={() => {
            setActiveInfoSheet('NOTIFS');
            if (unreadCount > 0) markAllAsRead();
          }}
          className="w-full text-left px-5 py-4 flex items-center justify-between hover:bg-[#F8FBFF] transition cursor-pointer"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 rounded-xl bg-[#EEF5FD] text-[#0A66D6] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Notifications
                {unreadCount > 0 && (
                  <span className="ml-2 text-xs font-mono tabular-nums font-bold text-[#0A66D6]">
                    ({unreadCount} unread)
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500">Order status updates and kitchen ready alerts</div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setActiveInfoSheet('HELP')}
          className="w-full text-left px-5 py-4 flex items-center justify-between hover:bg-[#F8FBFF] transition cursor-pointer"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 rounded-xl bg-[#EEF5FD] text-[#0A66D6] flex items-center justify-center shrink-0">
              <HelpCircle className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">Canteen Hours &amp; Help</div>
              <div className="text-xs text-slate-500">10:30 AM lunch cutoff, self-pickup counter rules</div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setActiveInfoSheet('ABOUT')}
          className="w-full text-left px-5 py-4 flex items-center justify-between hover:bg-[#F8FBFF] transition cursor-pointer"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 rounded-xl bg-[#EEF5FD] text-[#0A66D6] flex items-center justify-center shrink-0">
              <Info className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">About CETKR Canteen Platform</div>
              <div className="text-xs text-slate-500">College of Engineering Trikaripur, Cheemeni</div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
      </div>

      {/* Campus Visual Card ("Good Food Builds Great Minds") */}
      <div className="relative rounded-2xl overflow-hidden border border-[#CFE1FA] h-44 sm:h-52">
        <img
          src="/assets/aistudio/image_dcd758f3.png"
          alt="College of Engineering Trikaripur Campus"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#063A82]/90 via-[#0856B8]/45 to-[#0A66D6]/20 flex flex-col items-center justify-center text-center p-6">
          <h3 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
            Good Food Builds Great Minds
          </h3>
          <p className="text-xs text-blue-100 mt-1">
            {currentCanteen?.name || 'Main Canteen'} · College of Engineering Trikaripur
          </p>
        </div>
      </div>

      {/* Logout Button */}
      {user && (
        <button
          type="button"
          onClick={handleLogout}
          className="w-full py-3.5 px-4 rounded-2xl bg-white hover:bg-rose-50 border border-[#E2EAF4] hover:border-rose-200 text-slate-800 hover:text-rose-700 font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Logout</span>
        </button>
      )}

      {/* Contextual Info Modal Sheet */}
      {activeInfoSheet && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4"
          onClick={() => setActiveInfoSheet(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full p-6 border border-[#E2EAF4] shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-sm text-slate-900">
                {activeInfoSheet === 'NOTIFS'
                  ? 'Recent Notifications'
                  : activeInfoSheet === 'HELP'
                  ? 'Canteen Ordering Rules & Hours'
                  : 'About CETKR Canteen'}
              </h3>
              <button
                type="button"
                onClick={() => setActiveInfoSheet(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {activeInfoSheet === 'NOTIFS' && (
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs">
                {notifications.length === 0 ? (
                  <p className="py-8 text-center text-slate-400">No notifications yet.</p>
                ) : (
                  notifications.slice(0, 12).map((n) => (
                    <div key={n.id} className="py-3 space-y-0.5">
                      <div className="font-bold text-slate-900">{n.title}</div>
                      <div className="text-slate-600">{n.message}</div>
                      <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                        {new Date(n.createdAt).toLocaleTimeString()}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeInfoSheet === 'HELP' && (
              <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
                <div className="p-3 rounded-xl bg-[#EEF5FD] border border-[#CFE1FA] text-[#0856B8] flex items-center gap-2 font-semibold">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>Operating Hours: 8:30 AM – 5:30 PM IST (Mon–Fri)</span>
                </div>
                <p>
                  <strong>10:30 AM Meal Cutoff:</strong> Pre-orders for daily Lunch Meals must be submitted before 10:30 AM IST. Snacks and beverages remain available throughout operating hours while in stock.
                </p>
                <p>
                  <strong>Self-Pickup Counter:</strong> Present your digital token or QR code at {currentCanteen?.name || 'the canteen counter'} once your order status updates to Ready for Pickup.
                </p>
              </div>
            )}

            {activeInfoSheet === 'ABOUT' && (
              <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
                <p className="font-semibold text-slate-900">
                  College of Engineering Trikaripur — Canteen Ordering Platform
                </p>
                <p>
                  Built for students, faculty, and canteen staff at Cheemeni campus to pre-order meals without queues, track kitchen status in real time, and verify digital tokens at pickup.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
