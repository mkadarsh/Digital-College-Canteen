import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSidebar } from '../../context/SidebarContext';
import {
  LayoutDashboard,
  ClipboardList,
  Package,
  Building2,
  ChefHat,
  QrCode,
  Tv,
  Users,
  Sliders,
  Settings,
  History,
  ShieldCheck,
  PanelLeft,
  Store,
} from 'lucide-react';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  badge?: string;
  external?: boolean;
}

export const AdminNavTabs: React.FC<{ activeTab?: string }> = () => {
  const location = useLocation();
  const currentPath = location.pathname;
  const { isSidebarOpen, toggleSidebar } = useSidebar();

  const navItems: NavItem[] = [
    {
      to: '/admin',
      label: 'Analytics & Revenue',
      icon: LayoutDashboard,
      color: 'text-purple-600',
    },
    {
      to: '/admin/outlets',
      label: 'Outlets Directory',
      icon: Building2,
      color: 'text-blue-600',
    },
    {
      to: '/admin/menu',
      label: 'Menu Management',
      icon: ClipboardList,
      color: 'text-orange-600',
    },
    {
      to: '/admin/inventory',
      label: 'Stock & Inventory',
      icon: Package,
      color: 'text-emerald-600',
    },
    {
      to: '/admin/pos',
      label: 'Counter POS',
      icon: Store,
      color: 'text-orange-600',
    },
    {
      to: '/staff/payments',
      label: 'Cashier & POS Payments',
      icon: Building2,
      color: 'text-amber-600',
    },
    {
      to: '/staff/kitchen',
      label: 'Kitchen Kanban',
      icon: ChefHat,
      color: 'text-blue-600',
    },
    {
      to: '/staff/counter',
      label: 'Counter Pickup',
      icon: QrCode,
      color: 'text-cyan-600',
    },
    {
      to: '/staff/scanner',
      label: 'Staff Scanner',
      icon: QrCode,
      color: 'text-indigo-600',
    },
    {
      to: '/counter/display',
      label: 'TV Token Board',
      icon: Tv,
      color: 'text-emerald-600',
      external: true,
      badge: 'Live',
    },
    {
      to: '/admin/users',
      label: 'User Accounts',
      icon: Users,
      color: 'text-indigo-600',
    },
    {
      to: '/admin/rules',
      label: 'Cutoff Rules',
      icon: Sliders,
      color: 'text-pink-600',
    },
    {
      to: '/admin/settings',
      label: 'Settings',
      icon: Settings,
      color: 'text-slate-600',
    },
    {
      to: '/admin/security',
      label: 'Security',
      icon: ShieldCheck,
      color: 'text-rose-600',
    },
    {
      to: '/admin/audit-logs',
      label: 'Audit Logs',
      icon: History,
      color: 'text-purple-600',
    },
  ];

  return (
    <div className="bg-white border-b border-slate-200 shadow-xs sticky top-16 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center space-x-1 overflow-x-auto py-2.5 scrollbar-none no-scrollbar">
            <button
              type="button"
              onClick={toggleSidebar}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center space-x-1.5 shrink-0 transition mr-1.5 active:scale-95 shadow-2xs cursor-pointer ${
                isSidebarOpen
                  ? 'bg-purple-600 text-white border border-purple-700 ring-2 ring-purple-300/40'
                  : 'bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200'
              }`}
              title={isSidebarOpen ? 'Click to close navigation sidebar' : 'Click to open navigation sidebar'}
              id="main-admin-sidebar-toggle-btn"
              aria-expanded={isSidebarOpen}
            >
              <PanelLeft className={`w-3.5 h-3.5 ${isSidebarOpen ? 'text-white' : 'text-purple-600'}`} />
              <span>{isSidebarOpen ? 'Close Menu' : 'Sidebar'}</span>
            </button>

            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-2 shrink-0 hidden lg:inline">
              Operations Hub:
            </span>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentPath === item.to;

            if (item.external) {
              return (
                <a
                  key={item.to}
                  href={item.to}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center space-x-1.5 shrink-0 transition bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-200"
                  title="Open in new window / TV screen"
                >
                  <Icon className={`w-3.5 h-3.5 ${item.color}`} />
                  <span>{item.label}</span>
                  {item.badge && (
                    <span className="px-1.5 py-0.2 text-[9px] font-black uppercase rounded-full bg-emerald-100 text-emerald-700">
                      {item.badge}
                    </span>
                  )}
                </a>
              );
            }

            return (
              <Link
                key={item.to}
                to={item.to}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center space-x-1.5 shrink-0 transition ${
                  isActive
                    ? 'bg-purple-600 text-white shadow-sm'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-200/80'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-white' : item.color}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
};
