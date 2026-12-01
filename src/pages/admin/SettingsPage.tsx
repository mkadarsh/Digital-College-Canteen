import React, { useState, useEffect } from 'react';
import { api } from '../../api/client';
import { AdminNavTabs } from '../../components/common/AdminNavTabs';
import {
  Sliders,
  Clock,
  Calendar,
  AlertTriangle,
  Save,
  RefreshCw,
  CheckCircle2,
  Download,
  RotateCcw,
  Zap,
  ShieldAlert,
  IndianRupee,
  Package,
  Layers,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Sun,
  Moon,
  Coffee,
  Utensils,
  AlertOctagon,
  Building2,
} from 'lucide-react';

export const SettingsPage: React.FC = () => {
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // College State
  const [collegeName, setCollegeName] = useState('College of Engineering Trikaripur');
  const [collegeCode, setCollegeCode] = useState('CETKR');
  const [allowedEmailDomains, setAllowedEmailDomains] = useState('cetkr.ac.in, student.cetkr.ac.in');

  // Settings State
  const [canteenName, setCanteenName] = useState('Campus Central Canteen');
  const [canteenOpenTime, setCanteenOpenTime] = useState('08:30');
  const [canteenCloseTime, setCanteenCloseTime] = useState('17:30');
  const [lunchCutoffTime, setLunchCutoffTime] = useState('10:30');
  const [defaultPickupExpiryMinutes, setDefaultPickupExpiryMinutes] = useState(120);
  const [taxRatePercent, setTaxRatePercent] = useState(5);
  const [serviceFee, setServiceFee] = useState(0);
  const [enableWeekendOperation, setEnableWeekendOperation] = useState(false);
  const [autoExpireUnclaimed, setAutoExpireUnclaimed] = useState(true);
  const [autoRestockNextDayEnabled, setAutoRestockNextDayEnabled] = useState(true);
  const [lowStockThreshold, setLowStockThreshold] = useState(10);
  const [isDisposingEod, setIsDisposingEod] = useState(false);
  const [confirmEodDispose, setConfirmEodDispose] = useState(false);

  // Time Simulation State
  const [enableTimeSimulation, setEnableTimeSimulation] = useState(false);
  const [simulatedTimeOffsetMinutes, setSimulatedTimeOffsetMinutes] = useState(0);
  const [actualTimeIST, setActualTimeIST] = useState('');
  const [effectiveTimeIST, setEffectiveTimeIST] = useState('');
  const [businessDate, setBusinessDate] = useState('');

  // Emergency Pause State
  const [emergencyPause, setEmergencyPause] = useState(false);
  const [emergencyMessage, setEmergencyMessage] = useState('');
  const [isUpdatingEmergency, setIsUpdatingEmergency] = useState(false);

  // DB Export & Reset State
  const [isExporting, setIsExporting] = useState(false);
  const [isResettingDb, setIsResettingDb] = useState(false);

  const fetchSettings = async () => {
    setIsLoading(true);
    try {
      const res = await api.getAdminSettings();
      if (res.success && res.data) {
        if (res.data.college) {
          setCollegeName(res.data.college.name || 'College of Engineering Trikaripur');
          setCollegeCode(res.data.college.code || 'CETKR');
          if (Array.isArray(res.data.college.allowedEmailDomains)) {
            setAllowedEmailDomains(res.data.college.allowedEmailDomains.join(', '));
          }
        }
        const s = res.data.settings;
        setCanteenName(s.canteenName || 'Campus Central Canteen');
        setCanteenOpenTime(s.canteenOpenTime || '08:30');
        setCanteenCloseTime(s.canteenCloseTime || '17:30');
        setLunchCutoffTime(s.lunchCutoffTime || '10:30');
        setDefaultPickupExpiryMinutes(s.defaultPickupExpiryMinutes ?? 120);
        setTaxRatePercent(s.taxRatePercent ?? 5);
        setServiceFee(s.serviceFee ?? 0);
        setEnableWeekendOperation(Boolean(s.enableWeekendOperation));
        setAutoExpireUnclaimed(s.autoExpireUnclaimed !== false);
        setAutoRestockNextDayEnabled(Boolean(s.autoRestockNextDayEnabled));
        setLowStockThreshold(s.lowStockThreshold ?? 10);
        setEnableTimeSimulation(Boolean(s.enableTimeSimulation));
        setSimulatedTimeOffsetMinutes(s.simulatedTimeOffsetMinutes ?? 0);

        setActualTimeIST(res.data.actualTimeIST || '');
        setEffectiveTimeIST(res.data.effectiveTimeIST || '');
        setBusinessDate(res.data.businessDate || '');

        setEmergencyPause(Boolean(s.features?.emergencyPauseOrdering));
        setEmergencyMessage(s.features?.emergencyNoticeMessage || '');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to load system settings.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  const showNotification = (msg: string, isError = false) => {
    if (isError) {
      setErrorMessage(msg);
      setTimeout(() => setErrorMessage(null), 4500);
    } else {
      setSuccessMessage(msg);
      setTimeout(() => setSuccessMessage(null), 4000);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const payload = {
        collegeName,
        collegeCode,
        allowedEmailDomains: allowedEmailDomains
          .split(',')
          .map((d) => d.trim().replace(/^@/, '').toLowerCase())
          .filter(Boolean),
        canteenName,
        canteenOpenTime,
        canteenCloseTime,
        lunchCutoffTime,
        defaultPickupExpiryMinutes: Number(defaultPickupExpiryMinutes),
        taxRatePercent: Number(taxRatePercent),
        serviceFee: Number(serviceFee),
        enableWeekendOperation,
        autoExpireUnclaimed,
        autoRestockNextDayEnabled,
        lowStockThreshold: Math.max(1, Number(lowStockThreshold) || 10),
        enableTimeSimulation,
        simulatedTimeOffsetMinutes: Number(simulatedTimeOffsetMinutes),
      };

      const res = await api.updateAdminSettings(payload);
      if (res.success) {
        showNotification(res.message || 'College and system settings saved successfully!');
        if (res.data?.effectiveTimeIST) setEffectiveTimeIST(res.data.effectiveTimeIST);
        if (res.data?.businessDate) setBusinessDate(res.data.businessDate);
      }
    } catch (err: any) {
      showNotification(err.message || 'Failed to save settings.', true);
    } finally {
      setIsSaving(false);
    }
  };

  // Quick Preset Helper for Time Simulation
  const applyTimePreset = (targetHour: number, targetMinute: number, label: string) => {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const [hRaw, mRaw] = formatter.format(now).split(':').map(Number);
    const currentTotalMinutes = ((hRaw || 0) % 24) * 60 + (mRaw || 0);
    const targetTotalMinutes = targetHour * 60 + targetMinute;
    const diff = targetTotalMinutes - currentTotalMinutes;

    setEnableTimeSimulation(true);
    setSimulatedTimeOffsetMinutes(diff);
    showNotification(`Simulation set to ${label}. Don't forget to click "Save Settings" below.`);
  };

  const handleToggleEmergencyPause = async () => {
    setIsUpdatingEmergency(true);
    try {
      const targetState = !emergencyPause;
      const res = await api.adminEmergencyPause(targetState, emergencyMessage);
      if (res.success) {
        setEmergencyPause(targetState);
        showNotification(
          targetState
            ? 'Emergency ordering pause ACTIVATED. Student pre-orders are locked.'
            : 'Emergency pause lifted. Normal canteen ordering resumed.'
        );
      }
    } catch (err: any) {
      showNotification(err.message || 'Failed to update emergency pause.', true);
    } finally {
      setIsUpdatingEmergency(false);
    }
  };

  const handleExportDatabase = async () => {
    setIsExporting(true);
    try {
      const res = await api.adminExportDatabase();
      if (res.success && res.data) {
        const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(res.data, null, 2));
        const downloadAnchor = document.createElement('a');
        downloadAnchor.setAttribute('href', dataStr);
        downloadAnchor.setAttribute('download', `canteen_backup_${new Date().toISOString().slice(0, 10)}.json`);
        document.body.appendChild(downloadAnchor);
        downloadAnchor.click();
        downloadAnchor.remove();
        showNotification('Database backup JSON exported successfully.');
      }
    } catch (err: any) {
      showNotification(err.message || 'Failed to export backup.', true);
    } finally {
      setIsExporting(false);
    }
  };

  const handleDisposeEodTokensNow = async () => {
    setIsDisposingEod(true);
    try {
      const res = await api.disposeEodTokens({ forceSameDay: true });
      setConfirmEodDispose(false);
      if (res.success) {
        showNotification(res.message || 'Active EOD tokens disposed cleanly.');
      }
    } catch (err: any) {
      showNotification(err.message || 'Failed to dispose EOD tokens.', true);
    } finally {
      setIsDisposingEod(false);
    }
  };

  const handleResetDatabase = async () => {
    if (
      !window.confirm(
        'Are you sure you want to reset the database to initial demo state? All test orders created today will be reset.'
      )
    ) {
      return;
    }

    setIsResettingDb(true);
    try {
      const res = await api.resetDatabase();
      if (res.success) {
        showNotification('Database reset to fresh catalog and accounts.');
        await fetchSettings();
      }
    } catch (err: any) {
      showNotification(err.message || 'Failed to reset database.', true);
    } finally {
      setIsResettingDb(false);
    }
  };

  return (
    <>
      <AdminNavTabs />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center">
            <Sliders className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">System & Canteen Settings</h1>
            <p className="text-xs text-slate-500">
              Configure operating hours, cutoff rules, emergency lockdown, time simulator, and system backups
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={fetchSettings}
            disabled={isLoading}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center space-x-2 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Notifications */}
      {successMessage && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center space-x-2 animate-fadeIn">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2 animate-fadeIn">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Emergency Kill Switch Banner */}
      <div
        className={`p-5 rounded-2xl border transition-all ${
          emergencyPause
            ? 'bg-rose-50 border-rose-300 text-rose-900 shadow-sm'
            : 'bg-white border-slate-200 text-slate-900 shadow-sm'
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start space-x-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                emergencyPause ? 'bg-rose-200 text-rose-800' : 'bg-slate-100 text-slate-600'
              }`}
            >
              <AlertOctagon className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="font-bold text-sm">Emergency Canteen Ordering Kill-Switch</h3>
                {emergencyPause && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white animate-pulse">
                    ORDERING PAUSED
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Temporarily pause all student order placements during unexpected kitchen rushes, maintenance, or stock outages.
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={handleToggleEmergencyPause}
              disabled={isUpdatingEmergency}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 shadow-xs ${
                emergencyPause
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-rose-600 hover:bg-rose-700 text-white'
              }`}
            >
              {emergencyPause ? (
                <>
                  <Zap className="w-3.5 h-3.5" />
                  <span>Resume Ordering</span>
                </>
              ) : (
                <>
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Pause All Ordering</span>
                </>
              )}
            </button>
          </div>
        </div>

        {emergencyPause && (
          <div className="mt-4 pt-4 border-t border-rose-200/60">
            <label className="block text-xs font-semibold text-rose-800 mb-1">
              Custom Student Notice Message
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={emergencyMessage}
                onChange={(e) => setEmergencyMessage(e.target.value)}
                placeholder="e.g. Kitchen undergoing emergency maintenance. Ordering resumes at 1:30 PM."
                className="w-full px-3 py-1.5 bg-white border border-rose-300 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
              <button
                type="button"
                onClick={() => api.adminEmergencyPause(true, emergencyMessage).then(() => showNotification('Banner updated.'))}
                className="px-3 py-1.5 rounded-xl bg-rose-700 text-white font-semibold text-xs whitespace-nowrap hover:bg-rose-800"
              >
                Update Banner
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Settings Form */}
      <form onSubmit={handleSaveSettings} className="space-y-8">
        {/* Section 0: College Profile & Architecture */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center space-x-2">
              <Building2 className="w-5 h-5 text-indigo-600" />
              <div>
                <h2 className="font-bold text-slate-900 text-sm">College Deployment & Identity</h2>
                <p className="text-[11px] text-slate-400">Single deployment scoped strictly to this educational institution</p>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200">
              One College • Multiple Outlets
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block font-semibold text-xs text-slate-700 mb-1">
                College Name
              </label>
              <input
                type="text"
                value={collegeName}
                onChange={(e) => setCollegeName(e.target.value)}
                placeholder="e.g. College of Engineering Trikaripur"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 font-semibold"
                required
              />
              <span className="text-[10px] text-slate-400 mt-1 block">Full institutional name displayed to students and staff</span>
            </div>

            <div>
              <label className="block font-semibold text-xs text-slate-700 mb-1">
                College Code / Abbreviation
              </label>
              <input
                type="text"
                value={collegeCode}
                onChange={(e) => setCollegeCode(e.target.value.toUpperCase())}
                placeholder="e.g. CETKR"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 font-mono font-bold uppercase"
                required
              />
              <span className="text-[10px] text-slate-400 mt-1 block">Short institutional identifier (e.g. CETKR)</span>
            </div>

            <div>
              <label className="block font-semibold text-xs text-slate-700 mb-1">
                Authorized Student Email Domains
              </label>
              <input
                type="text"
                value={allowedEmailDomains}
                onChange={(e) => setAllowedEmailDomains(e.target.value)}
                placeholder="e.g. cetkr.ac.in, student.cetkr.ac.in"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 font-mono"
                required
              />
              <span className="text-[10px] text-slate-400 mt-1 block">Comma-separated email domains authorized for passwordless student login</span>
            </div>
          </div>

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-2 text-slate-600">
              <span className="font-semibold text-slate-800">Deployment Architecture:</span>
              <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-mono text-[11px]">
                ONE COLLEGE ({collegeCode || 'CETKR'}) → MULTIPLE OUTLETS
              </span>
            </div>
            <div className="flex items-center space-x-3 text-slate-500 text-[11px]">
              <span>Timezone: <strong className="text-slate-700">Asia/Kolkata (IST)</strong></span>
              <span>•</span>
              <span>Currency: <strong className="text-slate-700">INR (₹)</strong></span>
            </div>
          </div>
        </div>

        {/* Section 1: Operating Schedule & Cutoffs */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex items-center space-x-2 border-b border-slate-100 pb-3">
            <Clock className="w-5 h-5 text-purple-600" />
            <h2 className="font-bold text-slate-900 text-sm">Operating Hours & Pre-Order Rules</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block font-semibold text-xs text-slate-700 mb-1">
                Canteen Name
              </label>
              <input
                type="text"
                value={canteenName}
                onChange={(e) => setCanteenName(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-xs text-slate-700 mb-1">
                Canteen Opening Time
              </label>
              <input
                type="time"
                value={canteenOpenTime}
                onChange={(e) => setCanteenOpenTime(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">Standard: 08:30 AM</span>
            </div>

            <div>
              <label className="block font-semibold text-xs text-slate-700 mb-1">
                Canteen Closing Time
              </label>
              <input
                type="time"
                value={canteenCloseTime}
                onChange={(e) => setCanteenCloseTime(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">Standard: 17:30 (05:30 PM)</span>
            </div>

            <div>
              <label className="block font-semibold text-xs text-slate-700 mb-1">
                Lunch Pre-Order Cutoff Time
              </label>
              <input
                type="time"
                value={lunchCutoffTime}
                onChange={(e) => setLunchCutoffTime(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">Standard: 10:30 AM</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
            <div>
              <label className="block font-semibold text-xs text-slate-700 mb-1">
                Food Pickup Expiry (Minutes after Ready)
              </label>
              <input
                type="number"
                min="10"
                max="360"
                value={defaultPickupExpiryMinutes}
                onChange={(e) => setDefaultPickupExpiryMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">
                Orders not claimed within this window expire automatically.
              </span>
            </div>

            <div>
              <label className="block font-semibold text-xs text-slate-700 mb-1">
                Tax Rate (%)
              </label>
              <input
                type="number"
                min="0"
                max="28"
                step="0.5"
                value={taxRatePercent}
                onChange={(e) => setTaxRatePercent(Number(e.target.value))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">Campus GST / Canteen Tax percentage.</span>
            </div>

            <div>
              <label className="block font-semibold text-xs text-slate-700 mb-1">
                Packaging / Service Fee (₹)
              </label>
              <input
                type="number"
                min="0"
                max="50"
                value={serviceFee}
                onChange={(e) => setServiceFee(Number(e.target.value))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-purple-500 focus:outline-none"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">Flat fee added per cart order.</span>
            </div>

            <div>
              <label className="block font-semibold text-xs text-slate-700 mb-1">
                Low-Stock Alert Threshold (Units)
              </label>
              <input
                type="number"
                min="1"
                max="500"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 bg-amber-50/70 border border-amber-200 rounded-xl text-xs font-mono font-bold text-amber-900 focus:bg-white focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">
                Flags staff inventory items &amp; displays alerts on Kitchen Dashboard when stock falls below this limit.
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
              <div>
                <span className="font-bold text-xs text-slate-900 block">Weekend Operation Override</span>
                <span className="text-[11px] text-slate-500 block">
                  Allow ordering on Saturday & Sunday for campus events/fests.
                </span>
              </div>
              <input
                type="checkbox"
                checked={enableWeekendOperation}
                onChange={(e) => setEnableWeekendOperation(e.target.checked)}
                className="w-4 h-4 text-purple-600 rounded-sm focus:ring-purple-500 cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
              <div>
                <span className="font-bold text-xs text-slate-900 block">Automatic Next-Day Restock</span>
                <span className="text-[11px] text-slate-500 block">
                  Automatically replenish stock to baseline at 00:00 IST daily.
                </span>
              </div>
              <input
                type="checkbox"
                checked={autoRestockNextDayEnabled}
                onChange={(e) => setAutoRestockNextDayEnabled(e.target.checked)}
                className="w-4 h-4 text-purple-600 rounded-sm focus:ring-purple-500 cursor-pointer"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200 md:col-span-2">
              <div className="flex items-center justify-between flex-1 gap-3">
                <div>
                  <span className="font-bold text-xs text-slate-900 block">Auto-Dispose Unclaimed Tokens at EOD</span>
                  <span className="text-[11px] text-slate-500 block">
                    Automatically expire all pending, preparing, or uncollected tokens once an outlet reaches closing time or rolls over to a new day.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={autoExpireUnclaimed}
                  onChange={(e) => setAutoExpireUnclaimed(e.target.checked)}
                  className="w-4 h-4 text-purple-600 rounded-sm focus:ring-purple-500 cursor-pointer shrink-0"
                />
              </div>

              <div className="flex items-center gap-2 sm:pl-3 sm:border-l border-slate-200">
                {!confirmEodDispose ? (
                  <button
                    type="button"
                    onClick={() => setConfirmEodDispose(true)}
                    className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold transition whitespace-nowrap cursor-pointer"
                  >
                    Run EOD Token Disposal Now
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleDisposeEodTokensNow}
                      disabled={isDisposingEod}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      {isDisposingEod ? 'Disposing...' : 'Confirm Dispose All'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmEodDispose(false)}
                      disabled={isDisposingEod}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Section 2: Interactive Time Simulation & Test Playground */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center space-x-2">
              <Sparkles className="w-5 h-5 text-amber-500" />
              <div>
                <h2 className="font-bold text-slate-900 text-sm">Time Simulation & Test Clock</h2>
                <p className="text-xs text-slate-500">
                  Simulate different times of day to test Breakfast, Lunch cutoffs, and evening closures live in the preview!
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <span className="text-xs font-semibold text-slate-600">Enable Simulation:</span>
              <input
                type="checkbox"
                checked={enableTimeSimulation}
                onChange={(e) => setEnableTimeSimulation(e.target.checked)}
                className="w-4 h-4 text-amber-500 rounded-sm focus:ring-amber-400 cursor-pointer"
              />
            </div>
          </div>

          {/* Current Live Comparison Box */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-amber-50/50 rounded-xl border border-amber-200">
            <div>
              <span className="text-[11px] font-semibold text-slate-500 block">Actual Real Time (IST)</span>
              <span className="text-sm font-mono font-bold text-slate-800">{actualTimeIST || 'Syncing...'}</span>
            </div>
            <div>
              <span className="text-[11px] font-semibold text-amber-700 block">Effective System Clock (IST)</span>
              <span className="text-sm font-mono font-bold text-amber-800">{effectiveTimeIST || 'Syncing...'}</span>
            </div>
            <div>
              <span className="text-[11px] font-semibold text-slate-500 block">Business Date</span>
              <span className="text-sm font-mono font-bold text-slate-800">{businessDate || 'Today'}</span>
            </div>
          </div>

          {/* Offset Controls */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                Clock Offset (Minutes): <span className="font-mono text-purple-700 font-bold">{simulatedTimeOffsetMinutes} min</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setSimulatedTimeOffsetMinutes(0);
                  setEnableTimeSimulation(false);
                }}
                className="text-xs text-slate-500 hover:text-slate-800 underline"
              >
                Reset to Live Real Time
              </button>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSimulatedTimeOffsetMinutes((prev) => prev - 60)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50"
              >
                -1 Hour
              </button>
              <button
                type="button"
                onClick={() => setSimulatedTimeOffsetMinutes((prev) => prev - 15)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50"
              >
                -15 Min
              </button>

              <input
                type="range"
                min="-720"
                max="720"
                step="5"
                value={simulatedTimeOffsetMinutes}
                onChange={(e) => {
                  setSimulatedTimeOffsetMinutes(Number(e.target.value));
                  setEnableTimeSimulation(true);
                }}
                className="flex-1 accent-amber-500"
              />

              <button
                type="button"
                onClick={() => setSimulatedTimeOffsetMinutes((prev) => prev + 15)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50"
              >
                +15 Min
              </button>
              <button
                type="button"
                onClick={() => setSimulatedTimeOffsetMinutes((prev) => prev + 60)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50"
              >
                +1 Hour
              </button>
            </div>
          </div>

          {/* Quick Simulation Presets */}
          <div>
            <span className="text-xs font-bold text-slate-700 block mb-2">1-Click Test Scenarios:</span>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              <button
                type="button"
                onClick={() => applyTimePreset(8, 45, '08:45 AM (Breakfast Rush)')}
                className="p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-300 text-left transition"
              >
                <div className="flex items-center space-x-1 text-amber-600 mb-1">
                  <Sun className="w-3.5 h-3.5" />
                  <span className="text-[10px] font-bold">08:45 AM</span>
                </div>
                <div className="text-[11px] font-semibold text-slate-800">Breakfast Rush</div>
              </button>

              <button
                type="button"
                onClick={() => applyTimePreset(10, 15, '10:15 AM (Lunch Pre-Order Active)')}
                className="p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-300 text-left transition"
              >
                <div className="flex items-center space-x-1 text-emerald-600 mb-1">
                  <Utensils className="w-3.5 h-3.5" />
                  <span className="text-[10px] font-bold">10:15 AM</span>
                </div>
                <div className="text-[11px] font-semibold text-slate-800">Pre-Order Open</div>
              </button>

              <button
                type="button"
                onClick={() => applyTimePreset(10, 35, '10:35 AM (Lunch Cutoff Passed)')}
                className="p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-rose-50 hover:border-rose-300 text-left transition"
              >
                <div className="flex items-center space-x-1 text-rose-600 mb-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span className="text-[10px] font-bold">10:35 AM</span>
                </div>
                <div className="text-[11px] font-semibold text-slate-800">Lunch Cutoff</div>
              </button>

              <button
                type="button"
                onClick={() => applyTimePreset(12, 45, '12:45 PM (Lunch Pickup Peak)')}
                className="p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-left transition"
              >
                <div className="flex items-center space-x-1 text-blue-600 mb-1">
                  <Utensils className="w-3.5 h-3.5" />
                  <span className="text-[10px] font-bold">12:45 PM</span>
                </div>
                <div className="text-[11px] font-semibold text-slate-800">Lunch Peak</div>
              </button>

              <button
                type="button"
                onClick={() => applyTimePreset(16, 15, '04:15 PM (Evening Snacks)')}
                className="p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-300 text-left transition"
              >
                <div className="flex items-center space-x-1 text-orange-600 mb-1">
                  <Coffee className="w-3.5 h-3.5" />
                  <span className="text-[10px] font-bold">04:15 PM</span>
                </div>
                <div className="text-[11px] font-semibold text-slate-800">Evening Tea</div>
              </button>

              <button
                type="button"
                onClick={() => applyTimePreset(19, 0, '07:00 PM (Canteen Closed)')}
                className="p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 hover:border-slate-400 text-left transition"
              >
                <div className="flex items-center space-x-1 text-slate-600 mb-1">
                  <Moon className="w-3.5 h-3.5" />
                  <span className="text-[10px] font-bold">07:00 PM</span>
                </div>
                <div className="text-[11px] font-semibold text-slate-800">Closed State</div>
              </button>
            </div>
          </div>
        </div>

        {/* Submit Button Bar */}
        <div className="flex items-center justify-end space-x-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <button
            type="submit"
            disabled={isSaving}
            className="px-6 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center space-x-2 shadow-sm transition disabled:opacity-50"
          >
            {isSaving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Save All Settings</span>
          </button>
        </div>
      </form>

      {/* Section 3: Database Tools, Backup & Factory Reset */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center space-x-2 border-b border-slate-100 pb-3">
          <Package className="w-5 h-5 text-slate-700" />
          <div>
            <h2 className="font-bold text-slate-900 text-sm">Database Tools & Snapshot Export</h2>
            <p className="text-xs text-slate-500">Download complete database backup or reset demo orders</p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-xs text-slate-600">
            <span>Export complete orders, menu items, inventory logs, and system audit trails as a JSON backup.</span>
          </div>

          <div className="flex items-center space-x-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleExportDatabase}
              disabled={isExporting}
              className="flex-1 sm:flex-none px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center justify-center space-x-2 transition disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExporting ? 'Exporting...' : 'Export Backup JSON'}</span>
            </button>

            <button
              type="button"
              onClick={handleResetDatabase}
              disabled={isResettingDb}
              className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-semibold text-xs flex items-center justify-center space-x-2 transition disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isResettingDb ? 'Resetting...' : 'Reset to Demo State'}</span>
            </button>
          </div>
        </div>
      </div>
      </div>
    </>
  );
};
