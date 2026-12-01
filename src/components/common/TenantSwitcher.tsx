import React, { useState, useRef, useEffect } from 'react';
import { useTenant } from '../../context/TenantContext';
import { useAuth } from '../../context/AuthContext';
import { 
  Building2, 
  Store, 
  ChevronDown, 
  Check, 
  ShieldCheck, 
  Sparkles, 
  Clock, 
  MapPin, 
  AlertCircle,
  Layers,
  ArrowRight,
  RefreshCw
} from 'lucide-react';

interface TenantSwitcherProps {
  variant?: 'navbar' | 'dashboard' | 'compact';
  className?: string;
}

export const TenantSwitcher: React.FC<TenantSwitcherProps> = ({ 
  variant = 'navbar',
  className = '' 
}) => {
  const {
    colleges,
    canteens,
    currentCollege,
    currentCanteen,
    userScope,
    availableColleges,
    availableCanteens,
    isGlobalAdmin,
    isCollegeAdmin,
    canSwitchCollege,
    canSwitchCanteen,
    scopeBadgeText,
    scopeLevelDescription,
    switchCollege,
    switchCanteen,
    switchTenant,
    isLoading,
    refreshTenants,
  } = useTenant();

  const { user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'canteens' | 'colleges'>('canteens');
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectCollege = async (collegeId: string) => {
    await switchCollege(collegeId);
    // If user has multi-canteen access, switch tab to canteens or close
    setActiveTab('canteens');
  };

  const handleSelectCanteen = async (canteenId: string) => {
    await switchCanteen(canteenId);
    setIsOpen(false);
  };

  const badgeColorClass = (color?: string) => {
    switch (color) {
      case 'emerald':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'amber':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'purple':
        return 'bg-purple-50 text-purple-700 border-purple-200';
      case 'blue':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'indigo':
      default:
        return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    }
  };

  if (!currentCollege || !currentCanteen) {
    return (
      <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-400 text-xs ${className}`}>
        <Building2 className="w-3.5 h-3.5 animate-pulse" />
        <span>Loading outlets...</span>
      </div>
    );
  }

  // Dashboard Variant
  if (variant === 'dashboard') {
    return (
      <div className={`bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white rounded-xl p-4 sm:p-5 shadow-sm border border-slate-700/60 ${className}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Left: Active Campus & Canteen Context */}
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-11 h-11 rounded-lg bg-orange-500/20 border border-orange-500/40 text-orange-400 flex items-center justify-center shrink-0">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold tracking-wide uppercase bg-indigo-500/30 text-indigo-300 border border-indigo-500/40">
                  {currentCollege.shortCode}
                </span>
                <span className="text-sm font-semibold text-white">
                  {currentCollege.name}
                </span>
                <span className="hidden sm:inline-block text-slate-400 text-xs">•</span>
                <span className="text-xs text-slate-300 flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-slate-400" />
                  {currentCollege.city}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-300 flex-wrap">
                <span className="font-medium text-orange-400 flex items-center gap-1.5">
                  <Store className="w-3.5 h-3.5" />
                  {currentCanteen.name}
                </span>
                <span className="text-slate-500">•</span>
                <span className="text-slate-400">{currentCanteen.location}</span>
                <span className="text-slate-500">•</span>
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  {currentCanteen.isOpen ? 'Open Today' : 'Closed'}
                </span>
              </div>
            </div>
          </div>

          {/* Right: Tenant Switcher Button & Scope Badge */}
          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
            <div className="hidden sm:flex flex-col text-right">
              <span className="text-[10px] uppercase font-semibold text-slate-400 tracking-wider">
                Access Level
              </span>
              <span className="text-xs font-medium text-indigo-300 flex items-center justify-end gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" />
                {scopeBadgeText}
              </span>
            </div>

            {/* Quick Switch Button */}
            {canSwitchCanteen && (
              <div className="relative" ref={dropdownRef}>
                <button
                  type="button"
                  onClick={() => setIsOpen(!isOpen)}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 active:bg-white/20 text-white text-xs font-medium border border-white/20 transition-all shadow-sm"
                >
                  <Layers className="w-4 h-4 text-orange-400" />
                  <span>Switch Food Outlet</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-slate-300 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>

                {/* Dropdown Menu */}
                {isOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl bg-white text-slate-900 shadow-2xl border border-slate-200 z-50 overflow-hidden animate-in fade-in-50 zoom-in-95 duration-100">
                    {/* Header */}
                    <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-semibold text-slate-800">Campus Outlet Switcher</p>
                        <p className="text-[11px] text-slate-500">Select dining facility in {currentCollege.shortCode}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                        {scopeBadgeText}
                      </span>
                    </div>

                    {/* Scope Info Card */}
                    <div className="p-3 bg-amber-50/60 border-b border-amber-100 flex items-start gap-2 text-xs text-amber-900">
                      <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <p className="text-[11px] leading-tight text-amber-800">{scopeLevelDescription}</p>
                    </div>

                    {/* Content List */}
                    <div className="max-h-72 overflow-y-auto p-2 space-y-1">
                      {activeTab === 'canteens' ? (
                        availableCanteens.map((canteen) => {
                          const isSelected = currentCanteen.id === canteen.id;
                          return (
                            <button
                              key={canteen.id}
                              type="button"
                              onClick={() => handleSelectCanteen(canteen.id)}
                              className={`w-full text-left p-2.5 rounded-lg text-xs transition-colors flex items-start justify-between gap-2 border ${
                                isSelected
                                  ? 'bg-orange-50/80 border-orange-200 text-orange-950 font-medium'
                                  : 'hover:bg-slate-50 border-transparent text-slate-700'
                              }`}
                            >
                              <div className="flex items-start gap-2.5">
                                <div className={`p-1.5 rounded-md mt-0.5 ${isSelected ? 'bg-orange-500 text-white' : 'bg-slate-100 text-slate-500'}`}>
                                  <Store className="w-3.5 h-3.5" />
                                </div>
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-semibold text-slate-900">{canteen.name}</span>
                                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-mono">
                                      {canteen.code}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">{canteen.location}</p>
                                  <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-400">
                                    <span className="flex items-center gap-1">
                                      <Clock className="w-2.5 h-2.5" />
                                      {canteen.openTime} - {canteen.closeTime}
                                    </span>
                                    <span>•</span>
                                    <span>Cutoff: {canteen.lunchCutoffTime}</span>
                                  </div>
                                </div>
                              </div>
                              {isSelected && <Check className="w-4 h-4 text-orange-600 shrink-0 mt-1" />}
                            </button>
                          );
                        })
                      ) : (
                        availableColleges.map((college) => {
                          const isSelected = currentCollege.id === college.id;
                          return (
                            <button
                              key={college.id}
                              type="button"
                              onClick={() => handleSelectCollege(college.id)}
                              className={`w-full text-left p-2.5 rounded-lg text-xs transition-colors flex items-start justify-between gap-2 border ${
                                isSelected
                                  ? 'bg-indigo-50/80 border-indigo-200 text-indigo-950 font-medium'
                                  : 'hover:bg-slate-50 border-transparent text-slate-700'
                              }`}
                            >
                              <div className="flex items-start gap-2.5">
                                <div className={`p-1.5 rounded-md mt-0.5 ${isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'}`}>
                                  <Building2 className="w-3.5 h-3.5" />
                                </div>
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-semibold text-slate-900">{college.name}</span>
                                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 font-bold">
                                      {college.shortCode}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-500 mt-0.5">{college.campus}, {college.city}</p>
                                  <p className="text-[10px] text-slate-400 mt-1">
                                    {college.totalCanteens || 2} Canteens Available • {college.activeStudents || 3000}+ Students
                                  </p>
                                </div>
                              </div>
                              {isSelected && <Check className="w-4 h-4 text-indigo-600 shrink-0 mt-1" />}
                            </button>
                          );
                        })
                      )}
                    </div>

                    {/* Footer */}
                    <div className="bg-slate-50 px-3.5 py-2 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between">
                      <span>Live Scope: {currentCollege.shortCode} / {currentCanteen.code}</span>
                      <button
                        type="button"
                        onClick={refreshTenants}
                        className="text-indigo-600 hover:text-indigo-800 flex items-center gap-1 font-medium"
                      >
                        <RefreshCw className="w-3 h-3" /> Sync
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Navbar & Compact Variant
  return (
    <div className={`relative ${className}`} ref={dropdownRef}>
      <button
        type="button"
        id="tenant-switcher-btn"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/80 active:bg-slate-200 text-slate-800 text-xs font-medium border border-slate-200/80 transition-all shadow-2xs"
        title={`Active Campus: ${currentCollege.name} - ${currentCanteen.name}`}
      >
        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold tracking-tight border ${badgeColorClass(currentCollege.badgeColor)}`}>
          {currentCollege.shortCode}
        </span>
        <div className="flex items-center gap-1.5 max-w-[140px] sm:max-w-[180px] truncate text-left">
          <Store className="w-3.5 h-3.5 text-orange-600 shrink-0" />
          <span className="truncate font-semibold text-slate-800">{currentCanteen.name}</span>
        </div>
        {(canSwitchCanteen) && (
          <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        )}
      </button>

      {/* Dropdown Menu */}
      {isOpen && canSwitchCanteen && (
        <div className="absolute left-0 sm:right-0 sm:left-auto mt-2 w-80 sm:w-96 rounded-xl bg-white text-slate-900 shadow-2xl border border-slate-200 z-50 overflow-hidden animate-in fade-in-50 zoom-in-95 duration-100">
          {/* Header */}
          <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-800">Food Outlet Switcher</p>
              <p className="text-[11px] text-slate-500">{currentCollege.name}</p>
            </div>
            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
              {scopeBadgeText}
            </span>
          </div>

          {/* Scope Info */}
          <div className="p-3 bg-amber-50/60 border-b border-amber-100 flex items-start gap-2 text-xs text-amber-900">
            <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-[11px] leading-tight text-amber-800">{scopeLevelDescription}</p>
          </div>

          {/* List of Canteens or Colleges */}
          <div className="max-h-72 overflow-y-auto p-2 space-y-1">
            {activeTab === 'canteens' ? (
              availableCanteens.map((canteen) => {
                const isSelected = currentCanteen.id === canteen.id;
                return (
                  <button
                    key={canteen.id}
                    type="button"
                    onClick={() => handleSelectCanteen(canteen.id)}
                    className={`w-full text-left p-2.5 rounded-lg text-xs transition-colors flex items-start justify-between gap-2 border ${
                      isSelected
                        ? 'bg-orange-50/80 border-orange-200 text-orange-950 font-medium'
                        : 'hover:bg-slate-50 border-transparent text-slate-700'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div className={`p-1.5 rounded-md mt-0.5 ${isSelected ? 'bg-orange-500 text-white' : 'bg-slate-100 text-slate-500'}`}>
                        <Store className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{canteen.name}</span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-mono">
                            {canteen.code}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">{canteen.location}</p>
                        <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-400">
                          <span className="flex items-center gap-1">
                            <Clock className="w-2.5 h-2.5" />
                            {canteen.openTime} - {canteen.closeTime}
                          </span>
                          <span>•</span>
                          <span className="text-emerald-600 font-medium">{canteen.typeLabel || 'Canteen'}</span>
                        </div>
                      </div>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-orange-600 shrink-0 mt-1" />}
                  </button>
                );
              })
            ) : (
              availableColleges.map((college) => {
                const isSelected = currentCollege.id === college.id;
                return (
                  <button
                    key={college.id}
                    type="button"
                    onClick={() => handleSelectCollege(college.id)}
                    className={`w-full text-left p-2.5 rounded-lg text-xs transition-colors flex items-start justify-between gap-2 border ${
                      isSelected
                        ? 'bg-indigo-50/80 border-indigo-200 text-indigo-950 font-medium'
                        : 'hover:bg-slate-50 border-transparent text-slate-700'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div className={`p-1.5 rounded-md mt-0.5 ${isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'}`}>
                        <Building2 className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{college.name}</span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 font-bold">
                            {college.shortCode}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">{college.campus}, {college.city}</p>
                        <p className="text-[10px] text-slate-400 mt-1">
                          {college.totalCanteens || 2} Canteens • {college.activeStudents || 3000}+ Students
                        </p>
                      </div>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-indigo-600 shrink-0 mt-1" />}
                  </button>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="bg-slate-50 px-3.5 py-2 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between">
            <span>Scope: {currentCollege.shortCode} / {currentCanteen.code}</span>
            <button
              type="button"
              onClick={refreshTenants}
              className="text-indigo-600 hover:text-indigo-800 flex items-center gap-1 font-medium"
            >
              <RefreshCw className="w-3 h-3" /> Refresh
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
