import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useSidebar } from '../../context/SidebarContext';
import { useTenant } from '../../context/TenantContext';
import {
  LayoutDashboard,
  Building2,
  ClipboardList,
  Package,
  Users,
  Sliders,
  Settings,
  ShieldCheck,
  History,
  Lock,
  ChevronRight,
  X,
  CreditCard,
  ChefHat,
  QrCode,
  Tv,
  LogOut,
  UserCheck,
  GraduationCap,
  FileText,
  DollarSign,
  PanelLeftClose,
  Store,
} from 'lucide-react';

interface SidebarItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  category?: string;
}

export interface AdminSidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
  className?: string;
}

export const AdminSidebar: React.FC<AdminSidebarProps> = ({
  isOpen: propIsOpen,
  onClose: propOnClose,
  className = '',
}) => {
  const sidebarContext = useSidebar();
  const location = useLocation();
  const { user, logout } = useAuth();
  const { currentCollege } = useTenant();

  // Use props if provided, otherwise fallback to context
  const isOpen = propIsOpen !== undefined ? propIsOpen : sidebarContext.isSidebarOpen;
  const handleClose = propOnClose !== undefined ? propOnClose : sidebarContext.closeSidebar;

  // Prevent background scroll when sidebar is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  const navItems: SidebarItem[] = [
    // 1. Overview
    {
      to: '/admin',
      label: 'Dashboard & Analytics',
      icon: LayoutDashboard,
      category: 'Overview',
    },
    {
      to: '/admin/outlets',
      label: 'Food Outlets Directory',
      icon: Building2,
      badge: '3 Active',
      category: 'Overview',
    },

    // 2. Personnel & Accounts (Sub Admins, Staff, Students)
    {
      to: '/admin/users?role=SUB_ADMIN',
      label: 'Sub Admins',
      icon: ShieldCheck,
      badge: 'Outlet Leads',
      category: 'Personnel & Accounts',
    },
    {
      to: '/admin/users?role=STAFF',
      label: 'Canteen Staff',
      icon: UserCheck,
      category: 'Personnel & Accounts',
    },
    {
      to: '/admin/users?role=STUDENT',
      label: 'Registered Students',
      icon: GraduationCap,
      category: 'Personnel & Accounts',
    },
    {
      to: '/admin/users',
      label: 'All User Accounts (RBAC)',
      icon: Users,
      badge: 'RBAC',
      category: 'Personnel & Accounts',
    },

    // 3. Orders & Commerce
    {
      to: '/admin',
      label: 'Global Orders Overview',
      icon: FileText,
      category: 'Orders & Payments',
    },
    {
      to: '/staff/payments',
      label: 'Global Payments Overview',
      icon: DollarSign,
      category: 'Orders & Payments',
    },
    {
      to: '/admin',
      label: 'College-Wide Reports',
      icon: LayoutDashboard,
      badge: 'CSV',
      category: 'Orders & Payments',
    },

    // 4. Catalog & Stock Control
    {
      to: '/admin/menu',
      label: 'Menu Catalog Management',
      icon: ClipboardList,
      category: 'Catalog & Stock',
    },
    {
      to: '/admin/inventory',
      label: 'Stock & Inventory Control',
      icon: Package,
      badge: 'Live',
      category: 'Catalog & Stock',
    },
    {
      to: '/admin/rules',
      label: '10:30 AM Cutoff Rules',
      icon: Sliders,
      category: 'Catalog & Stock',
    },

    // 5. Security & Governance
    {
      to: '/admin/security',
      label: 'Security & Access Policies',
      icon: ShieldCheck,
      badge: 'Protected',
      category: 'Security & Governance',
    },
    {
      to: '/admin/audit-logs',
      label: 'System Audit Logs',
      icon: History,
      badge: 'Immutable',
      category: 'Security & Governance',
    },

    // 6. Configuration
    {
      to: '/admin/settings',
      label: 'College Settings (CETKR)',
      icon: Settings,
      category: 'Configuration',
    },

    // 7. Operations Hubs
    {
      to: '/admin/pos',
      label: 'Counter POS Terminal',
      icon: Store,
      badge: 'Walk-In',
      category: 'Operations Hubs',
    },
    {
      to: '/staff/payments',
      label: 'Cashier & POS Payments',
      icon: CreditCard,
      category: 'Operations Hubs',
    },
    {
      to: '/staff/kitchen',
      label: 'Kitchen Kanban',
      icon: ChefHat,
      category: 'Operations Hubs',
    },
    {
      to: '/staff/counter',
      label: 'Counter Pickup Scanner',
      icon: QrCode,
      category: 'Operations Hubs',
    },
    {
      to: '/counter/display',
      label: 'TV Calling Board',
      icon: Tv,
      category: 'Operations Hubs',
    },
  ];

  const groupedItems = navItems.reduce((acc, item) => {
    const cat = item.category || 'General';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(item);
    return acc;
  }, {} as Record<string, SidebarItem[]>);

  const handleLogout = async () => {
    handleClose();
    await logout();
  };

  return (
    <>
      {/* 1. Backdrop Overlay (Click to close) */}
      <div
        id="admin-sidebar-backdrop"
        onClick={handleClose}
        aria-hidden="true"
        className={`print:hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs transition-opacity duration-300 ${
          isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* 2. Slide-out Navigation Drawer (Mobile & Desktop) */}
      <aside
        id="admin-sidebar-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Main Admin Navigation Sidebar"
        className={`print:hidden fixed inset-y-0 left-0 z-50 w-80 max-w-[85vw] bg-white text-slate-800 shadow-2xl flex flex-col justify-between border-r border-slate-200 transform transition-transform duration-300 ease-in-out ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        } ${className}`}
      >
        {/* Header Branding & Close Button */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-purple-700 to-indigo-600 text-white flex items-center justify-center font-black shadow-md shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-1.5">
                <h2 className="text-sm font-black text-slate-900 tracking-tight truncate">
                  DigiCanteen Admin
                </h2>
                <span className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-purple-100 text-purple-800 border border-purple-200">
                  {currentCollege?.shortCode || currentCollege?.code || 'CETKR'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 font-medium truncate">
                College-Wide Central Control
              </p>
            </div>
          </div>

          {/* Close button (Click to close) */}
          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-200/70 transition active:scale-95 cursor-pointer ml-1"
            aria-label="Close sidebar"
            title="Close sidebar (Esc)"
            id="close-admin-sidebar-btn"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Navigation Groups */}
        <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-5 scrollbar-thin">
          {Object.entries(groupedItems).map(([category, items]) => (
            <div key={category} className="space-y-1">
              <h3 className="text-[10px] font-black uppercase tracking-wider text-slate-400 px-3 pb-1">
                {category}
              </h3>
              {items.map((item) => {
                const Icon = item.icon;
                const isExactActive = location.pathname === item.to.split('?')[0];

                return (
                  <Link
                    key={`${item.category}-${item.label}`}
                    to={item.to}
                    onClick={handleClose}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition group ${
                      isExactActive
                        ? 'bg-purple-600 text-white shadow-xs font-bold'
                        : 'text-slate-700 hover:bg-purple-50 hover:text-purple-900'
                    }`}
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 transition ${
                          isExactActive
                            ? 'text-white'
                            : 'text-slate-400 group-hover:text-purple-600'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </div>

                    <div className="flex items-center space-x-1.5 shrink-0 ml-2">
                      {item.badge && (
                        <span
                          className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full ${
                            isExactActive
                              ? 'bg-white/20 text-white'
                              : 'bg-purple-100 text-purple-700 border border-purple-200'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                      <ChevronRight
                        className={`w-3.5 h-3.5 transition opacity-0 group-hover:opacity-100 ${
                          isExactActive ? 'text-white opacity-100' : 'text-slate-400'
                        }`}
                      />
                    </div>
                  </Link>
                );
              })}
            </div>
          ))}
        </div>

        {/* Footer Profile & Logout Controls */}
        <div className="p-3.5 border-t border-slate-200 bg-slate-50 space-y-2.5">
          {/* User Info */}
          <div className="flex items-center space-x-2.5 px-2 py-1">
            <div className="w-8 h-8 rounded-full bg-purple-600 text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
              {user?.name?.charAt(0) || 'A'}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-slate-900 truncate">
                {user?.name || 'College Admin'}
              </p>
              <p className="text-[10px] text-purple-600 font-semibold truncate uppercase">
                {user?.role || 'MAIN_ADMIN'} • {currentCollege?.shortCode || 'CETKR'}
              </p>
            </div>
          </div>

          {/* Action buttons */}
          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200/60">
            <button
              type="button"
              onClick={handleClose}
              className="w-full py-2 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center space-x-1.5 transition active:scale-95 cursor-pointer shadow-2xs"
            >
              <PanelLeftClose className="w-3.5 h-3.5 text-slate-500" />
              <span>Close</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="w-full py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold flex items-center justify-center space-x-1.5 transition active:scale-95 cursor-pointer shadow-2xs"
            >
              <LogOut className="w-3.5 h-3.5 text-rose-600" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
