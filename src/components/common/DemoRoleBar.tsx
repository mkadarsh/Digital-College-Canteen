import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Clock, ShieldCheck, UserCheck, ChefHat, RefreshCw, Store, Coffee, Sparkles } from 'lucide-react';
import { TimeSimulatorModal } from './TimeSimulatorModal';
import { api } from '../../api/client';

export const DemoRoleBar: React.FC = () => {
  const { user, switchRole, isLoading } = useAuth();
  const navigate = useNavigate();
  const [isTimeModalOpen, setIsTimeModalOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const handlePersonaClick = async (p: typeof personas[0]) => {
    try {
      await switchRole({ personaId: p.id, email: p.email, role: p.role });
      if (p.role === 'MAIN_ADMIN') navigate('/admin');
      else if (p.role === 'SUB_ADMIN') navigate('/outlet-admin');
      else if (p.role === 'STAFF') navigate('/staff');
      else navigate('/');
    } catch (err) {
      console.error('Failed to switch demo persona:', err);
    }
  };

  const handleReset = async () => {
    if (!window.confirm('Reset canteen database back to clean seed data?')) return;
    setResetting(true);
    try {
      await api.resetDatabase();
      window.location.reload();
    } catch (err) {
      console.error(err);
    } finally {
      setResetting(false);
    }
  };

  const personas = [
    {
      id: 'MAIN_ADMIN',
      label: 'Main Admin',
      shortLabel: 'Main Admin',
      role: 'MAIN_ADMIN',
      email: 'mainadmin@cetkr.ac.in',
      icon: ShieldCheck,
      color: 'bg-purple-600 text-white',
      inactiveColor: 'bg-purple-950/40 text-purple-300 hover:bg-purple-900/60 border border-purple-800/50',
    },
    {
      id: 'SUB_ADMIN_MC',
      label: 'Sub Admin — Main Canteen',
      shortLabel: 'Sub: Main',
      role: 'SUB_ADMIN',
      email: 'subadmin.mc@cetkr.ac.in',
      icon: Store,
      color: 'bg-indigo-600 text-white',
      inactiveColor: 'bg-indigo-950/40 text-indigo-300 hover:bg-indigo-900/60 border border-indigo-800/50',
    },
    {
      id: 'SUB_ADMIN_CAFE',
      label: 'Sub Admin — Campus Cafe',
      shortLabel: 'Sub: Cafe',
      role: 'SUB_ADMIN',
      email: 'subadmin.cafe@cetkr.ac.in',
      icon: Coffee,
      color: 'bg-indigo-600 text-white',
      inactiveColor: 'bg-indigo-950/40 text-indigo-300 hover:bg-indigo-900/60 border border-indigo-800/50',
    },
    {
      id: 'SUB_ADMIN_KIOSK',
      label: 'Sub Admin — South Kiosk',
      shortLabel: 'Sub: Kiosk',
      role: 'SUB_ADMIN',
      email: 'subadmin.kiosk@cetkr.ac.in',
      icon: Sparkles,
      color: 'bg-indigo-600 text-white',
      inactiveColor: 'bg-indigo-950/40 text-indigo-300 hover:bg-indigo-900/60 border border-indigo-800/50',
    },
    {
      id: 'STAFF_MC',
      label: 'Staff — Main Canteen',
      shortLabel: 'Staff: Main',
      role: 'STAFF',
      email: 'staff.mc@cetkr.ac.in',
      icon: ChefHat,
      color: 'bg-blue-600 text-white',
      inactiveColor: 'bg-blue-950/40 text-blue-300 hover:bg-blue-900/60 border border-blue-800/50',
    },
    {
      id: 'STAFF_CAFE',
      label: 'Staff — Campus Cafe',
      shortLabel: 'Staff: Cafe',
      role: 'STAFF',
      email: 'staff.cafe@cetkr.ac.in',
      icon: ChefHat,
      color: 'bg-blue-600 text-white',
      inactiveColor: 'bg-blue-950/40 text-blue-300 hover:bg-blue-900/60 border border-blue-800/50',
    },
    {
      id: 'STUDENT',
      label: 'Student',
      shortLabel: 'Student',
      role: 'STUDENT',
      email: 'student@cetkr.ac.in',
      icon: UserCheck,
      color: 'bg-orange-500 text-white',
      inactiveColor: 'bg-orange-950/40 text-orange-300 hover:bg-orange-900/60 border border-orange-800/50',
    },
  ];

  const isPersonaActive = (p: typeof personas[0]) => {
    if (!user) return false;
    if (user.email?.toLowerCase() === p.email.toLowerCase()) return true;
    if (user.role === p.role && !p.id.includes('_')) return true;
    return false;
  };

  return (
    <>
      <div className="print:hidden bg-slate-950 text-slate-200 border-b border-slate-800 text-xs px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 shadow-inner">
        <div className="flex items-center space-x-2">
          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider bg-orange-500 text-white shadow-xs">
            Demo Bar
          </span>
          <span className="text-slate-300 font-medium text-[11px] hidden sm:inline">
            Active:{' '}
            <strong className={user ? 'text-white font-semibold' : 'text-amber-300 font-semibold'}>
              {user?.name || 'Guest'}
            </strong>{' '}
            <span className="text-slate-400">
              ({user ? `${user.role}${user.foodOutletId ? ` • ${user.foodOutletId}` : ''}` : 'Not Signed In'})
            </span>
          </span>
        </div>

        <div className="flex items-center space-x-1 flex-wrap gap-y-1">
          <span className="text-slate-400 text-[10px] font-semibold uppercase tracking-wider hidden lg:inline mr-1">Switch:</span>

          {personas.map((p) => {
            const Icon = p.icon;
            const active = isPersonaActive(p);
            return (
              <button
                key={p.id}
                onClick={() => handlePersonaClick(p)}
                disabled={isLoading || active}
                className={`px-2 py-0.5 rounded-md flex items-center space-x-1 text-[11px] font-semibold transition ${
                  active ? `${p.color} shadow-xs cursor-default font-bold` : p.inactiveColor
                }`}
                title={`Switch to ${p.label} (${p.email})`}
              >
                <Icon className="w-3 h-3 shrink-0" />
                <span className="hidden xl:inline">{p.label}</span>
                <span className="xl:hidden">{p.shortLabel}</span>
              </button>
            );
          })}

          <button
            onClick={() => setIsTimeModalOpen(true)}
            className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 border border-amber-500/40 flex items-center space-x-1 font-medium ml-1 transition text-[11px]"
            title="Simulate Server Time to Test 10:30 AM Cutoff"
          >
            <Clock className="w-3 h-3 text-amber-400" />
            <span className="hidden md:inline">10:30 Cutoff</span>
          </button>

          <button
            onClick={handleReset}
            disabled={resetting}
            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition"
            title="Reset DB to Defaults"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <TimeSimulatorModal
        isOpen={isTimeModalOpen}
        onClose={() => setIsTimeModalOpen(false)}
        onUpdated={() => window.location.reload()}
      />
    </>
  );
};
