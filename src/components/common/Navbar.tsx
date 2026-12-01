import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useNotifications } from '../../context/NotificationContext';
import { useSidebar } from '../../context/SidebarContext';
import { TenantSwitcher } from './TenantSwitcher';
import { CollegeCrest } from './CollegeCrest';
import {
  Utensils,
  ShoppingBag,
  Bell,
  ChefHat,
  QrCode,
  LayoutDashboard,
  ClipboardList,
  Sliders,
  LogOut,
  Package,
  History,
  CheckCircle2,
  Building2,
  Tv,
  Users,
  Settings,
  Sparkles,
  ShieldCheck,
  PanelLeft,
  Menu as MenuIcon,
  X as CloseIcon,
  ChevronDown,
  Store,
  User as UserIcon,
} from 'lucide-react';

export const Navbar: React.FC = () => {
  const { user, logout, switchRole } = useAuth();
  const { totalCount, setIsCartOpen } = useCart();
  const { notifications, unreadCount, markAllAsRead } = useNotifications();
  const { isSidebarOpen, toggleSidebar } = useSidebar();
  const location = useLocation();
  const navigate = useNavigate();
  const [showNotifs, setShowNotifs] = useState(false);
  const [showFeaturesDropdown, setShowFeaturesDropdown] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isActive = (path: string) => location.pathname === path;

  const allModules = [
    {
      title: 'Main Admin Dashboard',
      to: '/admin',
      role: 'ADMIN' as const,
      icon: LayoutDashboard,
      color: 'text-purple-600',
      badge: 'College Overview',
    },
    {
      title: 'Outlets Management',
      to: '/admin/outlets',
      role: 'ADMIN' as const,
      icon: Building2,
      color: 'text-blue-600',
      badge: 'Multi-Outlet',
    },
    {
      title: 'Outlet Sub Admin Hub',
      to: '/outlet-admin',
      role: 'STAFF' as const,
      icon: LayoutDashboard,
      color: 'text-indigo-600',
      badge: 'Sub Admin',
    },
    {
      title: 'Staff Operations Hub',
      to: '/staff',
      role: 'STAFF' as const,
      icon: ChefHat,
      color: 'text-blue-600',
      badge: 'Staff Operations',
    },
    {
      title: 'Menu Management',
      to: '/admin/menu',
      role: 'ADMIN' as const,
      icon: ClipboardList,
      color: 'text-[#0A66D6]',
      badge: 'Prices & Items',
    },
    {
      title: 'Stock & Inventory',
      to: '/admin/inventory',
      role: 'ADMIN' as const,
      icon: Package,
      color: 'text-emerald-600',
      badge: 'Live Stock',
    },
    {
      title: 'Analytics & Revenue',
      to: '/admin/dashboard',
      role: 'ADMIN' as const,
      icon: LayoutDashboard,
      color: 'text-purple-600',
      badge: 'Sales Charts',
    },
    {
      title: 'Counter POS (Walk-In)',
      to: '/staff/pos',
      role: 'STAFF' as const,
      icon: Store,
      color: 'text-[#0A66D6]',
      badge: 'Cash / UPI POS',
    },
    {
      title: 'Cashier & POS Payments',
      to: '/staff/payments',
      role: 'STAFF' as const,
      icon: Building2,
      color: 'text-amber-600',
      badge: 'Walk-in & Cash',
    },
    {
      title: 'Kitchen Kanban',
      to: '/staff/kitchen',
      role: 'STAFF' as const,
      icon: ChefHat,
      color: 'text-blue-600',
      badge: 'Live Prep',
    },
    {
      title: 'Counter Pickup',
      to: '/staff/counter',
      role: 'STAFF' as const,
      icon: QrCode,
      color: 'text-cyan-600',
      badge: 'Dispense',
    },
    {
      title: 'TV Token Display',
      to: '/counter/display',
      role: 'STAFF' as const,
      icon: Tv,
      color: 'text-emerald-600',
      external: true,
      badge: 'Voice Chime',
    },
    {
      title: 'User Accounts & RBAC',
      to: '/admin/users',
      role: 'ADMIN' as const,
      icon: Users,
      color: 'text-indigo-600',
      badge: 'RBAC',
    },
    {
      title: 'Cutoff Rules',
      to: '/admin/rules',
      role: 'ADMIN' as const,
      icon: Sliders,
      color: 'text-pink-600',
      badge: 'Canteen Rules',
    },
    {
      title: 'System Settings',
      to: '/admin/settings',
      role: 'ADMIN' as const,
      icon: Settings,
      color: 'text-slate-600',
      badge: 'Config',
    },
    {
      title: 'Audit Logs',
      to: '/admin/audit-logs',
      role: 'ADMIN' as const,
      icon: History,
      color: 'text-purple-600',
      badge: 'Trail',
    },
    {
      title: 'Security & Access',
      to: '/admin/security',
      role: 'ADMIN' as const,
      icon: ShieldCheck,
      color: 'text-rose-600',
      badge: 'Protected',
    },
  ];

  const hasTargetRoleAccess = (targetRole: 'ADMIN' | 'STAFF') => {
    const role = user?.role;
    if (role === 'MAIN_ADMIN' || role === 'ADMIN') return true;
    if (targetRole === 'STAFF' && (role === 'STAFF' || role === 'SUB_ADMIN' || role === 'OUTLET_ADMIN')) return true;
    return false;
  };

  const handleModuleClick = async (e: React.MouseEvent, to: string, targetRole: 'ADMIN' | 'STAFF') => {
    setShowFeaturesDropdown(false);
    setMobileMenuOpen(false);
    if (!hasTargetRoleAccess(targetRole)) {
      e.preventDefault();
      try {
        await switchRole(targetRole);
      } catch (err) {
        console.warn('Role switch failed:', err);
      }
      navigate(to);
    }
  };

  return (
    <header className="print:hidden sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E2EAF4]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Brand (CETKR Crest + Institutional Lockup) */}
          <div className="flex items-center space-x-4 lg:space-x-6 min-w-0">
            <Link to="/" className="flex items-center space-x-2.5 shrink-0">
              <CollegeCrest variant="blue" size="md" />
              <div className="min-w-0">
                <span className="font-bold text-slate-900 text-sm sm:text-base leading-tight block tracking-tight truncate">
                  College of Engineering Trikaripur
                </span>
                <span className="text-[10px] font-medium text-slate-500 uppercase tracking-wider block">
                  Canteen Ordering Platform
                </span>
              </div>
            </Link>

            {/* Desktop Navigation */}
            <nav className="hidden lg:flex items-center space-x-1">
              <Link
                to="/"
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  isActive('/')
                    ? 'bg-[#EEF5FD] text-[#0A66D6]'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                Home
              </Link>
              <Link
                to="/menu"
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  isActive('/menu')
                    ? 'bg-[#EEF5FD] text-[#0A66D6]'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                Menu
              </Link>
              <Link
                to="/student/orders"
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  location.pathname.startsWith('/student/orders')
                    ? 'bg-[#EEF5FD] text-[#0A66D6]'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                My Orders
              </Link>
              <Link
                to="/profile"
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  isActive('/profile')
                    ? 'bg-[#EEF5FD] text-[#0A66D6]'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                Profile
              </Link>

              {/* Role-Specific Dashboard Primary Links */}
              {(user?.role === 'MAIN_ADMIN' || user?.role === 'ADMIN') && (
                <>
                  <button
                    type="button"
                    onClick={toggleSidebar}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer shadow-2xs whitespace-nowrap shrink-0 ${
                      isSidebarOpen
                        ? 'bg-purple-600 text-white border border-purple-700'
                        : 'bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200'
                    }`}
                    title={isSidebarOpen ? 'Click to close admin sidebar' : 'Click to open admin sidebar'}
                  >
                    <PanelLeft className={`w-3.5 h-3.5 ${isSidebarOpen ? 'text-white' : 'text-purple-600'}`} />
                    <span>{isSidebarOpen ? 'Close Menu' : 'Sidebar'}</span>
                  </button>
                  <Link
                    to="/admin"
                    className={`px-3 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 ${
                      isActive('/admin') ? 'bg-purple-100 text-purple-800' : 'text-purple-700 hover:bg-purple-50'
                    }`}
                  >
                    Admin Dashboard
                  </Link>
                  <Link
                    to="/admin/outlets"
                    className={`px-3 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                      isActive('/admin/outlets') ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Outlets
                  </Link>
                </>
              )}

              {(user?.role === 'SUB_ADMIN' || user?.role === 'OUTLET_ADMIN') && (
                <Link
                  to="/outlet-admin"
                  className={`px-3 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 ${
                    isActive('/outlet-admin') ? 'bg-indigo-100 text-indigo-800' : 'text-indigo-700 hover:bg-indigo-50'
                  }`}
                >
                  Outlet Admin
                </Link>
              )}

              {user?.role === 'STAFF' && (
                <>
                  <Link
                    to="/staff"
                    className={`px-3 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 ${
                      isActive('/staff') ? 'bg-blue-100 text-blue-800' : 'text-blue-700 hover:bg-blue-50'
                    }`}
                  >
                    Staff Hub
                  </Link>
                  <Link
                    to="/staff/kitchen"
                    className={`px-3 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                      isActive('/staff/kitchen') ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Kitchen
                  </Link>
                  <Link
                    to="/staff/pos"
                    className={`px-3 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 ${
                      isActive('/staff/pos') ? 'bg-[#EEF5FD] text-[#0A66D6]' : 'text-[#0A66D6] hover:bg-[#EEF5FD]'
                    }`}
                  >
                    Counter POS
                  </Link>
                </>
              )}

              {/* All Features Dropdown Menu */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowFeaturesDropdown(!showFeaturesDropdown)}
                  className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition whitespace-nowrap shrink-0 cursor-pointer ${
                    showFeaturesDropdown
                      ? 'bg-[#EEF5FD] text-[#0A66D6]'
                      : 'bg-[#F5F8FC] hover:bg-[#EEF5FD] text-slate-800'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#0A66D6]" />
                  <span>Operations Hub</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition transform ${showFeaturesDropdown ? 'rotate-180' : ''}`}
                  />
                </button>

                {showFeaturesDropdown && (
                  <div className="absolute left-0 mt-2 w-80 bg-white rounded-2xl shadow-2xl border border-[#E2EAF4] py-3 z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-100">
                    <div className="px-4 pb-2 border-b border-slate-100 flex items-center justify-between">
                      <span className="font-bold text-xs text-slate-900">All Operations Modules</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EEF5FD] text-[#0A66D6]">
                        11 Portals
                      </span>
                    </div>
                    <div className="max-h-96 overflow-y-auto p-1.5 space-y-0.5">
                      {allModules.map((mod) => {
                        const Icon = mod.icon;
                        if (mod.external) {
                          return (
                            <a
                              key={mod.to}
                              href={mod.to}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => setShowFeaturesDropdown(false)}
                              className="flex items-center justify-between px-3 py-2 rounded-xl text-xs hover:bg-slate-50 transition group"
                            >
                              <div className="flex items-center space-x-2.5">
                                <Icon className={`w-4 h-4 ${mod.color}`} />
                                <span className="font-semibold text-slate-700 group-hover:text-slate-900">
                                  {mod.title}
                                </span>
                              </div>
                              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                                {mod.badge}
                              </span>
                            </a>
                          );
                        }
                        return (
                          <Link
                            key={mod.to}
                            to={mod.to}
                            onClick={(e) => handleModuleClick(e, mod.to, mod.role)}
                            className="flex items-center justify-between px-3 py-2 rounded-xl text-xs hover:bg-[#EEF5FD] transition group"
                          >
                            <div className="flex items-center space-x-2.5">
                              <Icon className={`w-4 h-4 ${mod.color}`} />
                              <span className="font-semibold text-slate-700 group-hover:text-[#0856B8]">
                                {mod.title}
                              </span>
                            </div>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 group-hover:bg-white group-hover:text-[#0A66D6]">
                              {mod.badge}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </nav>
          </div>

          {/* Right Action Icons */}
          <div className="flex items-center space-x-2 sm:space-x-3 shrink-0">
            <TenantSwitcher variant="navbar" />

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowNotifs(!showNotifs);
                  if (!showNotifs && unreadCount > 0) markAllAsRead();
                }}
                className="relative p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-[#F5F8FC] transition cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-4 h-4 bg-[#0A66D6] text-white text-[10px] font-bold font-mono tabular-nums rounded-full flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {showNotifs && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-xl border border-[#E2EAF4] py-3 z-50 overflow-hidden">
                  <div className="px-4 pb-2 border-b border-slate-100 flex items-center justify-between">
                    <span className="font-bold text-xs text-slate-900">Notifications</span>
                    <button
                      type="button"
                      onClick={() => markAllAsRead()}
                      className="text-[11px] text-[#0A66D6] font-semibold hover:underline cursor-pointer"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-400">No notifications yet</div>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className={`p-3 text-xs ${n.isRead ? 'bg-white' : 'bg-[#EEF5FD]/50'}`}>
                          <div className="font-semibold text-slate-800">{n.title}</div>
                          <div className="text-slate-500 mt-0.5">{n.message}</div>
                          <div className="text-[10px] text-slate-400 mt-1">
                            {new Date(n.createdAt).toLocaleTimeString()}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Cart Button */}
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="relative px-3 py-2 rounded-xl bg-[#0A66D6] hover:bg-[#0856B8] text-white text-xs font-bold flex items-center space-x-1.5 shadow-xs transition active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="hidden sm:inline">Cart</span>
              {totalCount > 0 && (
                <span className="px-1.5 py-0.2 bg-white text-[#0A66D6] rounded-full text-[11px] font-extrabold font-mono tabular-nums ml-1">
                  {totalCount}
                </span>
              )}
            </button>

            {/* User details & Auth Action */}
            {user ? (
              <div className="flex items-center space-x-2 pl-2 border-l border-[#E2EAF4]">
                <div className="hidden sm:block text-right">
                  <div className="text-xs font-bold text-slate-900 leading-tight flex items-center justify-end space-x-1">
                    <span>{user.name}</span>
                    {user.role === 'STUDENT' && user.emailVerified && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" title="Verified College Email" />
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 font-medium">
                    {user.studentId ? `${user.studentId} · ` : ''}
                    {user.role}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => logout()}
                  title="Sign Out"
                  className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center space-x-2 pl-2 border-l border-[#E2EAF4]">
                <Link
                  to="/login"
                  className="px-3.5 py-2 rounded-xl bg-[#0A66D6] hover:bg-[#0856B8] text-white text-xs font-bold transition shadow-xs whitespace-nowrap shrink-0"
                >
                  Get Started
                </Link>
              </div>
            )}

            {/* Mobile Hamburger Menu Toggle */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-[#F5F8FC] transition cursor-pointer"
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? <CloseIcon className="w-6 h-6" /> : <MenuIcon className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-white border-b border-[#E2EAF4] px-4 pt-2 pb-6 space-y-3 shadow-xl">
          <div className="p-3 bg-[#F5F8FC] rounded-xl border border-[#E2EAF4]">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
              Active Campus & Canteen
            </div>
            <TenantSwitcher variant="navbar" className="w-full" />
          </div>

          <div className="text-xs font-bold uppercase tracking-wider text-slate-400 px-2 pt-1">
            Student Navigation
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Link
              to="/"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2.5 rounded-xl bg-[#EEF5FD] text-[#0A66D6] font-bold text-xs flex items-center space-x-2"
            >
              <Utensils className="w-4 h-4" />
              <span>Home</span>
            </Link>
            <Link
              to="/menu"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2.5 rounded-xl bg-[#F5F8FC] text-slate-800 font-bold text-xs flex items-center space-x-2"
            >
              <ClipboardList className="w-4 h-4 text-[#0A66D6]" />
              <span>Today's Menu</span>
            </Link>
            <Link
              to="/student/orders"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2.5 rounded-xl bg-[#F5F8FC] text-slate-800 font-bold text-xs flex items-center space-x-2"
            >
              <ShoppingBag className="w-4 h-4 text-[#0A66D6]" />
              <span>My Orders</span>
            </Link>
            <Link
              to="/profile"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2.5 rounded-xl bg-[#F5F8FC] text-slate-800 font-bold text-xs flex items-center space-x-2"
            >
              <UserIcon className="w-4 h-4 text-[#0A66D6]" />
              <span>Profile</span>
            </Link>
          </div>

          {(user?.role === 'MAIN_ADMIN' || user?.role === 'ADMIN') && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  toggleSidebar();
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-purple-700 to-indigo-700 hover:from-purple-600 hover:to-indigo-600 text-white font-bold text-xs flex items-center justify-between shadow-md transition active:scale-95 cursor-pointer"
              >
                <div className="flex items-center space-x-2">
                  <PanelLeft className="w-4 h-4 text-purple-200" />
                  <span>Main Admin Navigation Sidebar</span>
                </div>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/20 text-white">Open</span>
              </button>
            </div>
          )}

          <div className="text-xs font-bold uppercase tracking-wider text-slate-400 px-2 pt-2">
            All Operations & Management Modules
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {allModules.map((mod) => {
              const Icon = mod.icon;
              if (mod.external) {
                return (
                  <a
                    key={mod.to}
                    href={mod.to}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-[#F5F8FC] hover:bg-[#EEF5FD] text-xs font-semibold text-slate-800"
                  >
                    <div className="flex items-center space-x-2">
                      <Icon className={`w-4 h-4 ${mod.color}`} />
                      <span>{mod.title}</span>
                    </div>
                    <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
                      {mod.badge}
                    </span>
                  </a>
                );
              }
              return (
                <Link
                  key={mod.to}
                  to={mod.to}
                  onClick={(e) => handleModuleClick(e, mod.to, mod.role)}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-[#F5F8FC] hover:bg-[#EEF5FD] text-xs font-semibold text-slate-800"
                >
                  <div className="flex items-center space-x-2">
                    <Icon className={`w-4 h-4 ${mod.color}`} />
                    <span>{mod.title}</span>
                  </div>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                    {mod.badge}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
};
