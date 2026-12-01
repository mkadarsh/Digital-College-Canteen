import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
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
  ArrowRight,
  Sparkles,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

export const QuickOperationsHub: React.FC = () => {
  const { user, switchRole } = useAuth();
  const navigate = useNavigate();
  const [isExpanded, setIsExpanded] = useState(true);

  const features = [
    {
      title: 'Menu Management',
      desc: 'Create food items, categories, pricing, veg/non-veg tags, and availability status.',
      to: '/admin/menu',
      role: 'ADMIN' as const,
      icon: ClipboardList,
      color: 'from-orange-500 to-amber-500',
      badge: 'CRUD & Prices',
    },
    {
      title: 'Stock & Inventory',
      desc: 'Live stock quantities, daily restock quotas, morning resets, and manual adjustments.',
      to: '/admin/inventory',
      role: 'ADMIN' as const,
      icon: Package,
      color: 'from-emerald-500 to-teal-500',
      badge: 'Live Quotas',
    },
    {
      title: 'Analytics & Revenue',
      desc: 'Real-time sales charts, hourly rush surge demand, category splits, and CSV exports.',
      to: '/admin/dashboard',
      role: 'ADMIN' as const,
      icon: LayoutDashboard,
      color: 'from-purple-600 to-indigo-600',
      badge: 'Metrics & Excel',
    },
    {
      title: 'Cashier & POS Payments',
      desc: 'Counter cash payments, receipt verification, direct walk-in order POS, and refunds.',
      to: '/staff/payments',
      role: 'STAFF' as const,
      icon: Building2,
      color: 'from-amber-500 to-orange-600',
      badge: 'Walk-in & Cash',
    },
    {
      title: 'Kitchen Prep Kanban',
      desc: 'Live incoming pre-orders, cooking stages, order ready status, and token call chimes.',
      to: '/staff/kitchen',
      role: 'STAFF' as const,
      icon: ChefHat,
      color: 'from-blue-500 to-cyan-600',
      badge: 'Live Prep',
    },
    {
      title: 'Counter Token Pickup',
      desc: 'Instant token validation, anti-double-claim dispense, and claim undo safeguards.',
      to: '/staff/counter',
      role: 'STAFF' as const,
      icon: QrCode,
      color: 'from-cyan-600 to-blue-600',
      badge: 'Anti-Double-Claim',
    },
    {
      title: 'Public TV Token Board',
      desc: 'Fullscreen kiosk token board with automated text-to-speech audio voice calling.',
      to: '/counter/display',
      role: 'STAFF' as const,
      icon: Tv,
      color: 'from-emerald-600 to-green-600',
      badge: 'TV Kiosk & Voice',
      external: true,
    },
    {
      title: 'User Management',
      desc: 'Student, Staff, and Admin account directory, role assignments, and password resets.',
      to: '/admin/users',
      role: 'ADMIN' as const,
      icon: Users,
      color: 'from-indigo-600 to-violet-600',
      badge: 'RBAC Directory',
    },
    {
      title: 'Cutoff Rules & Timers',
      desc: 'Configure 10:30 AM lunch order cutoffs, canteen hours, and weekend operation flags.',
      to: '/admin/rules',
      role: 'ADMIN' as const,
      icon: Sliders,
      color: 'from-pink-500 to-rose-600',
      badge: '10:30 AM Cutoff',
    },
    {
      title: 'Audit Logs',
      desc: 'Immutable audit trail of price modifications, inventory refills, and sensitive actions.',
      to: '/admin/audit-logs',
      role: 'ADMIN' as const,
      icon: History,
      color: 'from-purple-600 to-violet-700',
      badge: 'Audit Trail',
    },
    {
      title: 'Security & Access',
      desc: 'Token expiration policies, session audit, RBAC enforcement, and domain safeguards.',
      to: '/admin/security',
      role: 'ADMIN' as const,
      icon: ShieldCheck,
      color: 'from-rose-600 to-red-700',
      badge: 'Protected',
    },
    {
      title: 'System Settings',
      desc: 'Multi-canteen college parameters, GST/tax rates, emergency kill switch, and backups.',
      to: '/admin/settings',
      role: 'ADMIN' as const,
      icon: Settings,
      color: 'from-slate-700 to-slate-900',
      badge: 'Config & Backup',
    },
  ];

  const hasTargetRoleAccess = (targetRole: 'ADMIN' | 'STAFF') => {
    const role = user?.role;
    if (role === 'MAIN_ADMIN' || role === 'ADMIN') return true;
    if (targetRole === 'STAFF' && (role === 'STAFF' || role === 'SUB_ADMIN' || role === 'OUTLET_ADMIN')) return true;
    return false;
  };

  const handleNavigate = async (e: React.MouseEvent, to: string, targetRole: 'ADMIN' | 'STAFF') => {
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
    <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white rounded-3xl p-5 sm:p-6 shadow-xl border border-slate-700/60 overflow-hidden mb-8">
      {/* Header bar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-orange-500 to-amber-400 flex items-center justify-center text-slate-950 font-black shadow-md">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-base sm:text-lg font-black tracking-tight text-white">
                All Operations & Management Modules
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-orange-500/20 text-orange-400 border border-orange-500/30">
                12 Active Modules
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Quick access to Menu Management, Stock Control, Analytics, Cashier POS, Kitchen, and Settings.
            </p>
          </div>
        </div>

        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold flex items-center space-x-1 transition"
        >
          <span>{isExpanded ? 'Hide' : 'Show All Modules'}</span>
          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {/* Grid of feature cards */}
      {isExpanded && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5 mt-5">
          {features.map((f) => {
            const Icon = f.icon;

            if (f.external) {
              return (
                <a
                  key={f.to}
                  href={f.to}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group relative bg-slate-800/80 hover:bg-slate-800 p-4 rounded-2xl border border-slate-700/80 hover:border-slate-600 flex flex-col justify-between transition transform hover:-translate-y-0.5 shadow-sm"
                >
                  <div>
                    <div className="flex items-center justify-between mb-2.5">
                      <div className={`w-8 h-8 rounded-xl bg-gradient-to-tr ${f.color} flex items-center justify-center text-white shadow-xs`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-slate-700 text-slate-300 border border-slate-600">
                        {f.badge}
                      </span>
                    </div>
                    <h3 className="font-bold text-sm text-white group-hover:text-amber-400 transition leading-tight">
                      {f.title}
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                      {f.desc}
                    </p>
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-slate-700/60 flex items-center justify-between text-xs font-bold text-emerald-400 group-hover:text-emerald-300">
                    <span>Open TV Kiosk 📺</span>
                    <ArrowRight className="w-3.5 h-3.5 transform group-hover:translate-x-1 transition" />
                  </div>
                </a>
              );
            }

            return (
              <Link
                key={f.to}
                to={f.to}
                onClick={(e) => handleNavigate(e, f.to, f.role)}
                className="group relative bg-slate-800/80 hover:bg-slate-800 p-4 rounded-2xl border border-slate-700/80 hover:border-slate-600 flex flex-col justify-between transition transform hover:-translate-y-0.5 shadow-sm"
              >
                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <div className={`w-8 h-8 rounded-xl bg-gradient-to-tr ${f.color} flex items-center justify-center text-white shadow-xs`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-slate-700 text-slate-300 border border-slate-600">
                      {f.badge}
                    </span>
                  </div>
                  <h3 className="font-bold text-sm text-white group-hover:text-amber-400 transition leading-tight">
                    {f.title}
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                    {f.desc}
                  </p>
                </div>
                <div className="mt-3 pt-2.5 border-t border-slate-700/60 flex items-center justify-between text-xs font-bold text-orange-400 group-hover:text-orange-300">
                  <span>Open Module</span>
                  <ArrowRight className="w-3.5 h-3.5 transform group-hover:translate-x-1 transition" />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
};
