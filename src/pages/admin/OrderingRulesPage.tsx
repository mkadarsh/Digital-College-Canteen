import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../../api/client';
import { Sliders, Clock, CheckCircle2, RefreshCw, X, AlertCircle, Calendar, ToggleLeft, ToggleRight } from 'lucide-react';
import { SystemSettings, CanteenStatus } from '../../types';
import { AdminNavTabs } from '../../components/common/AdminNavTabs';

export const OrderingRulesPage: React.FC = () => {
  const [rules, setRules] = useState<any[]>([]);
  const [systemSettings, setSystemSettings] = useState<SystemSettings | null>(null);
  const [canteenStatus, setCanteenStatus] = useState<CanteenStatus | null>(null);
  const [isTogglingWeekend, setIsTogglingWeekend] = useState(false);
  const [weekendMessage, setWeekendMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [editingCategory, setEditingCategory] = useState<any | null>(null);
  const [formData, setFormData] = useState({
    orderingStartTime: '07:00',
    orderingEndTime: '10:30',
    orderingMode: 'PRE_ORDER',
    isActive: true,
    prefix: 'M',
  });

  const fetchRules = useCallback(async () => {
    try {
      const [res, settingsRes, statusRes] = await Promise.all([
        api.getAdminRules(),
        api.getAdminSettings().catch(() => null),
        api.getCanteenStatus().catch(() => null),
      ]);
      if (res.success) {
        setRules(res.data);
      }
      if (settingsRes?.success) {
        setSystemSettings(settingsRes.data.settings);
        if (settingsRes.data.canteenStatus) {
          setCanteenStatus(settingsRes.data.canteenStatus);
        }
      }
      if (statusRes?.success) {
        setCanteenStatus(statusRes.data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRules();
  }, [fetchRules]);

  const handleToggleWeekendOperation = async () => {
    setIsTogglingWeekend(true);
    try {
      const nextState = !systemSettings?.enableWeekendOperation;
      const res = await api.toggleWeekendOperation(nextState);
      if (res.success) {
        setSystemSettings(res.data.settings);
        if (res.data.canteenStatus) {
          setCanteenStatus(res.data.canteenStatus);
        }
        setWeekendMessage(res.message);
        setTimeout(() => setWeekendMessage(null), 4000);
        await fetchRules();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to toggle weekend operation');
    } finally {
      setIsTogglingWeekend(false);
    }
  };

  const openEdit = (rule: any) => {
    setEditingCategory(rule);
    setFormData({
      orderingStartTime: rule.orderingStartTime || '07:00',
      orderingEndTime: rule.orderingEndTime || '10:30',
      orderingMode: rule.orderingMode || 'PRE_ORDER',
      isActive: rule.isActive ?? true,
      prefix: rule.prefix || 'M',
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategory) return;

    try {
      await api.updateAdminRule(editingCategory.categoryId, formData);
      setEditingCategory(null);
      await fetchRules();
    } catch (err: any) {
      alert(err.message || 'Failed to update rule');
    }
  };

  return (
    <>
      <AdminNavTabs />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <Sliders className="w-6 h-6 text-purple-600" />
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              Category Cutoff & Rule Engine
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure daily order window cutoffs, pre-order vs instant modes, and token prefixes
          </p>
        </div>

        <button
          onClick={fetchRules}
          className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-2xs transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh Rules</span>
        </button>
      </div>

      {/* Weekend Operation & Special Events Override Card */}
      <div
        id="weekend-operation-rules-panel"
        className={`rounded-3xl p-5 border transition-all shadow-xs ${
          systemSettings?.enableWeekendOperation
            ? 'bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-amber-500/5 border-amber-300'
            : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider flex items-center gap-1 ${
                  systemSettings?.enableWeekendOperation
                    ? 'bg-amber-200 text-amber-900 border border-amber-300'
                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                {systemSettings?.enableWeekendOperation
                  ? 'Weekend Override Active'
                  : 'Standard Schedule (Mon–Fri Only)'}
              </span>
              {canteenStatus?.dayOfWeekIST && (
                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 text-[10px] font-mono font-bold">
                  Today: {canteenStatus.dayOfWeekIST}
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                  canteenStatus?.isOpen
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-rose-100 text-rose-800'
                }`}
              >
                Canteen {canteenStatus?.isOpen ? 'OPEN' : 'CLOSED'}
              </span>
            </div>

            <h3 className="font-bold text-sm text-slate-900">
              Weekend Operations & Event Override
            </h3>
            <p className="text-xs text-slate-600 max-w-xl">
              {systemSettings?.enableWeekendOperation
                ? 'Weekend operation is currently enabled. Saturday & Sunday orders are accepted for campus special events.'
                : 'Weekend operation is closed by default. Enable override if the canteen needs to serve during weekend events.'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2.5 shrink-0">
            {weekendMessage && (
              <div className="px-3 py-1 rounded-xl bg-emerald-100 text-emerald-800 text-xs font-semibold animate-fade-in flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>{weekendMessage}</span>
              </div>
            )}

            <button
              type="button"
              id="rules-toggle-weekend-btn"
              onClick={handleToggleWeekendOperation}
              disabled={isTogglingWeekend}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-xs transition shadow-xs active:scale-95 disabled:opacity-50 cursor-pointer ${
                systemSettings?.enableWeekendOperation
                  ? 'bg-amber-600 hover:bg-amber-700 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 text-white'
              }`}
            >
              {isTogglingWeekend ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : systemSettings?.enableWeekendOperation ? (
                <ToggleRight className="w-4 h-4 text-amber-200" />
              ) : (
                <ToggleLeft className="w-4 h-4 text-slate-400" />
              )}
              <span>
                {systemSettings?.enableWeekendOperation ? 'Disable Override' : 'Enable Weekend Operation'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Info Card explaining business rules */}
      <div className="bg-orange-50 border border-orange-200 rounded-3xl p-5 text-xs text-orange-900 space-y-2">
        <div className="flex items-center space-x-2 font-bold text-orange-950">
          <Clock className="w-4 h-4 text-orange-600" />
          <span>About Category Cutoffs:</span>
        </div>
        <p className="leading-relaxed">
          • <strong>Meals Category (Thali, Biryani):</strong> Strict 10:30 AM IST cutoff enables the kitchen to estimate lunch batch cooking accurately.
          <br />
          • <strong>Snacks & Beverages:</strong> Operates in Real-Time mode throughout operating hours with live inventory decrement.
        </p>
      </div>

      {/* Rules Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {rules.map((rule) => (
          <div
            key={rule.categoryId}
            className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4 flex flex-col justify-between"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="w-8 h-8 rounded-xl bg-purple-100 text-purple-700 font-bold font-mono text-sm flex items-center justify-center">
                  {rule.prefix}
                </span>
                <span
                  className={`text-xs font-bold ${
                    rule.isActive ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                >
                  {rule.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>

              <div>
                <h3 className="font-bold text-base text-slate-900">{rule.categoryName}</h3>
                <span className="text-xs text-purple-600 font-semibold uppercase tracking-wider block mt-0.5">
                  Mode: {rule.orderingMode}
                </span>
              </div>

              <div className="bg-slate-50 p-3 rounded-2xl space-y-1.5 text-xs text-slate-600 border border-slate-100">
                <div className="flex justify-between">
                  <span>Start Window:</span>
                  <span className="font-mono font-bold text-slate-900">{rule.orderingStartTime} IST</span>
                </div>
                <div className="flex justify-between">
                  <span>Cutoff Time:</span>
                  <span className="font-mono font-bold text-orange-600">{rule.orderingEndTime} IST</span>
                </div>
                <div className="flex justify-between">
                  <span>Timezone:</span>
                  <span className="font-mono text-slate-500">{rule.timezone}</span>
                </div>
              </div>
            </div>

            <button
              onClick={() => openEdit(rule)}
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition mt-4"
            >
              Edit Cutoff Rules
            </button>
          </div>
        ))}
      </div>

      {/* Edit Modal */}
      {editingCategory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-sm text-slate-900">
                Configure Cutoff: {editingCategory.categoryName}
              </h3>
              <button
                onClick={() => setEditingCategory(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Opening Time (IST):
                  </label>
                  <input
                    type="time"
                    value={formData.orderingStartTime}
                    onChange={(e) => setFormData({ ...formData, orderingStartTime: e.target.value })}
                    required
                    className="w-full px-3 py-2 border rounded-xl font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Cutoff Time (IST):
                  </label>
                  <input
                    type="time"
                    value={formData.orderingEndTime}
                    onChange={(e) => setFormData({ ...formData, orderingEndTime: e.target.value })}
                    required
                    className="w-full px-3 py-2 border rounded-xl font-mono text-xs font-bold text-orange-600"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Ordering Mode:</label>
                <select
                  value={formData.orderingMode}
                  onChange={(e) => setFormData({ ...formData, orderingMode: e.target.value })}
                  className="w-full px-3 py-2 border rounded-xl bg-white text-xs font-semibold"
                >
                  <option value="PRE_ORDER">PRE_ORDER (Daily Cutoff, Lunch Estimator)</option>
                  <option value="REAL_TIME">REAL_TIME (Live Counter Stock Decrement)</option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Token Prefix:</label>
                <input
                  type="text"
                  maxLength={2}
                  value={formData.prefix}
                  onChange={(e) => setFormData({ ...formData, prefix: e.target.value.toUpperCase() })}
                  required
                  className="w-full px-3 py-2 border rounded-xl font-mono font-bold uppercase"
                />
              </div>

              <div className="flex items-center space-x-2 pt-2">
                <input
                  type="checkbox"
                  id="rule-active"
                  checked={formData.isActive}
                  onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                  className="w-4 h-4 text-purple-600 rounded"
                />
                <label htmlFor="rule-active" className="font-semibold text-slate-700">
                  Enable Ordering Window
                </label>
              </div>

              <div className="pt-3 flex justify-end space-x-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingCategory(null)}
                  className="px-4 py-2 border rounded-xl text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold"
                >
                  Save Rules
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </div>
    </>
  );
};
