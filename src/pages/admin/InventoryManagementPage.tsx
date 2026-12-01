import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '../../api/client';
import { useTenant } from '../../context/TenantContext';
import {
  Package,
  Plus,
  AlertTriangle,
  ShieldAlert,
  RefreshCw,
  X,
  History,
  Sparkles,
  CheckCircle2,
  Settings,
  Search,
  Store,
} from 'lucide-react';
import { AdminNavTabs } from '../../components/common/AdminNavTabs';

export type InventoryStockLevel = 'OUT_OF_STOCK' | 'LOW_STOCK' | 'HEALTHY';

export interface EvaluatedStockItem<T = any> {
  item: T;
  availableQuantity: number;
  effectiveThreshold: number;
  dailyBaseline: number;
  level: InventoryStockLevel;
  isFlagged: boolean;
  isLow: boolean;
  isOut: boolean;
  shortfall: number;
  fillPercent: number;
  thresholdPercent: number;
}

export function evaluateInventoryItemStock<T extends { availableQuantity?: number; lowStockThreshold?: number; dailyRestockQuantity?: number }>(
  item: T,
  globalThreshold: number = 10
): EvaluatedStockItem<T> {
  const availableQuantity = Math.max(0, Number(item.availableQuantity ?? 0));
  const rawThreshold =
    item.lowStockThreshold !== undefined && Number.isFinite(Number(item.lowStockThreshold))
      ? Number(item.lowStockThreshold)
      : globalThreshold;
  const effectiveThreshold = Math.max(1, rawThreshold);
  const dailyBaseline = Math.max(effectiveThreshold, Number(item.dailyRestockQuantity ?? 50));

  const isOut = availableQuantity <= 0;
  const isLow = !isOut && availableQuantity <= effectiveThreshold;
  const isFlagged = isOut || isLow;
  const level: InventoryStockLevel = isOut ? 'OUT_OF_STOCK' : isLow ? 'LOW_STOCK' : 'HEALTHY';
  const shortfall = isFlagged ? Math.max(1, effectiveThreshold + 1 - availableQuantity) : 0;

  const gaugeMax = Math.max(dailyBaseline, effectiveThreshold * 2, availableQuantity, 1);
  const fillPercent = Math.min(100, Math.max(0, Math.round((availableQuantity / gaugeMax) * 100)));
  const thresholdPercent = Math.min(95, Math.max(5, Math.round((effectiveThreshold / gaugeMax) * 100)));

  return {
    item,
    availableQuantity,
    effectiveThreshold,
    dailyBaseline,
    level,
    isFlagged,
    isLow,
    isOut,
    shortfall,
    fillPercent,
    thresholdPercent,
  };
}

type StatusFilter = 'ALL' | 'WARNINGS' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'HEALTHY';

export const InventoryManagementPage: React.FC = () => {
  const { canteens } = useTenant();
  const [items, setItems] = useState<any[]>([]);
  const [adjustments, setAdjustments] = useState<any[]>([]);
  const [globalThreshold, setGlobalThreshold] = useState<number>(10);
  const [isLoading, setIsLoading] = useState(true);
  const [isRestocking, setIsRestocking] = useState(false);
  const [quickRestockingId, setQuickRestockingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOutletId, setSelectedOutletId] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  // Stock Adjustment Modal
  const [adjustItem, setAdjustItem] = useState<any | null>(null);
  const [mode, setMode] = useState<'DELTA' | 'EXACT'>('DELTA');
  const [delta, setDelta] = useState<number>(10);
  const [exactQuantity, setExactQuantity] = useState<number>(50);
  const [reason, setReason] = useState<string>('Morning stock replenishment');

  // Daily Restock Baseline Config Modal
  const [configItem, setConfigItem] = useState<any | null>(null);
  const [dailyBaseline, setDailyBaseline] = useState<number>(50);
  const [autoRestockActive, setAutoRestockActive] = useState<boolean>(true);
  const [lowThreshold, setLowThreshold] = useState<number>(10);

  const [activeTab, setActiveTab] = useState<'STOCK' | 'AUDIT'>('STOCK');

  const fetchInventory = useCallback(async () => {
    try {
      const [menuRes, adjRes, settingsRes] = await Promise.all([
        api.getAdminMenu(),
        api.getAdminInventoryAdjustments().catch(() => ({ success: true, data: [] })),
        api.getAdminSettings().catch(() => ({ success: false, data: null })),
      ]);

      if (menuRes.success) {
        setItems(menuRes.data);
      }
      if (adjRes.success) {
        setAdjustments(adjRes.data);
      }
      if (settingsRes.success && settingsRes.data?.lowStockThreshold) {
        setGlobalThreshold(Math.max(1, Number(settingsRes.data.lowStockThreshold)));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInventory();
  }, [fetchInventory]);

  const canteenMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of canteens) {
      map.set(c.id, c.name);
    }
    return map;
  }, [canteens]);

  // Evaluate every menu item against its threshold level
  const evaluatedItems = useMemo(
    () => items.map((item) => evaluateInventoryItemStock(item, globalThreshold)),
    [items, globalThreshold]
  );

  // Outlet-scoped summary counts
  const outletScopedEvaluated = useMemo(() => {
    if (selectedOutletId === 'ALL') return evaluatedItems;
    return evaluatedItems.filter((ev) => ev.item.canteenId === selectedOutletId);
  }, [evaluatedItems, selectedOutletId]);

  const stockStats = useMemo(() => {
    const lowStock = outletScopedEvaluated.filter((ev) => ev.isLow);
    const outOfStock = outletScopedEvaluated.filter((ev) => ev.isOut);
    const healthy = outletScopedEvaluated.filter((ev) => !ev.isFlagged);
    const warnings = outletScopedEvaluated
      .filter((ev) => ev.isFlagged)
      .sort((a, b) => a.availableQuantity - b.availableQuantity);

    return {
      total: outletScopedEvaluated.length,
      lowStock,
      outOfStock,
      healthy,
      warnings,
    };
  }, [outletScopedEvaluated]);

  const visibleEvaluatedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return outletScopedEvaluated
      .filter((ev) => {
        if (statusFilter === 'WARNINGS' && !ev.isFlagged) return false;
        if (statusFilter === 'LOW_STOCK' && !ev.isLow) return false;
        if (statusFilter === 'OUT_OF_STOCK' && !ev.isOut) return false;
        if (statusFilter === 'HEALTHY' && ev.isFlagged) return false;

        if (q) {
          const name = (ev.item.name || '').toLowerCase();
          const cat = (ev.item.categoryName || '').toLowerCase();
          const outlet = (canteenMap.get(ev.item.canteenId) || '').toLowerCase();
          if (!name.includes(q) && !cat.includes(q) && !outlet.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Surface Out of Stock and Low Stock warnings first when viewing All
        if (statusFilter === 'ALL') {
          const rank = (lvl: InventoryStockLevel) =>
            lvl === 'OUT_OF_STOCK' ? 0 : lvl === 'LOW_STOCK' ? 1 : 2;
          const diff = rank(a.level) - rank(b.level);
          if (diff !== 0) return diff;
        }
        return (a.item.name || '').localeCompare(b.item.name || '');
      });
  }, [outletScopedEvaluated, statusFilter, searchQuery, canteenMap]);

  const handleTriggerDailyRestock = async () => {
    setIsRestocking(true);
    setNotice(null);
    try {
      const res = await api.triggerDailyRestock({
        force: true,
        reason: 'Admin triggered immediate daily restock',
      });
      if (res.success) {
        setNotice({
          type: 'success',
          message: res.message || 'Daily restock completed successfully.',
        });
        await fetchInventory();
      }
    } catch (err: any) {
      setNotice({
        type: 'error',
        message: err?.message || 'Failed to execute daily restock.',
      });
    } finally {
      setIsRestocking(false);
    }
  };

  const handleQuickRestock = async (item: any, addQty: number = 10) => {
    setQuickRestockingId(item.id);
    setNotice(null);
    try {
      await api.adjustInventory({
        menuItemId: item.id,
        delta: addQty,
        reason: `Quick low-stock replenishment (+${addQty} units)`,
      });
      setNotice({
        type: 'success',
        message: `Added +${addQty} units to "${item.name}".`,
      });
      await fetchInventory();
    } catch (err: any) {
      setNotice({
        type: 'error',
        message: err?.message || `Failed to restock "${item.name}".`,
      });
    } finally {
      setQuickRestockingId(null);
    }
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustItem) return;

    try {
      if (mode === 'DELTA') {
        await api.adjustInventory({
          menuItemId: adjustItem.id,
          delta,
          reason,
        });
      } else {
        await api.adjustInventory({
          menuItemId: adjustItem.id,
          exactQuantity,
          reason,
        });
      }
      setNotice({
        type: 'success',
        message: `Updated stock for "${adjustItem.name}".`,
      });
      setAdjustItem(null);
      await fetchInventory();
    } catch (err: any) {
      setNotice({
        type: 'error',
        message: err?.message || 'Failed to adjust stock.',
      });
    }
  };

  const handleConfigSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configItem) return;

    try {
      await api.updateItemRestockConfig(configItem.id, {
        dailyRestockQuantity: dailyBaseline,
        autoRestockEnabled: autoRestockActive,
        lowStockThreshold: lowThreshold,
      });
      setNotice({
        type: 'success',
        message: `Saved restock baseline & low-stock threshold (≤ ${lowThreshold}) for "${configItem.name}".`,
      });
      setConfigItem(null);
      await fetchInventory();
    } catch (err: any) {
      setNotice({
        type: 'error',
        message: err?.message || 'Failed to update baseline configuration.',
      });
    }
  };

  const openAdjustModal = (item: any, suggestedDelta: number = 10) => {
    setAdjustItem(item);
    setMode('DELTA');
    setDelta(suggestedDelta);
    setExactQuantity(item.dailyRestockQuantity ?? 50);
    setReason('Low-stock threshold replenishment');
  };

  return (
    <>
      <AdminNavTabs />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Page Header & Primary Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2.5">
              <Package className="w-6 h-6 text-purple-600 shrink-0" />
              <h1 className="text-2xl font-black text-slate-900 tracking-tight">
                Real-Time Stock &amp; Next-Day Restock
              </h1>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Monitor live unit counts against per-item low-stock thresholds, restock baselines, and adjustment audit logs
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTriggerDailyRestock}
              disabled={isRestocking}
              className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-xs transition disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className={`w-3.5 h-3.5 ${isRestocking ? 'animate-spin' : ''}`} />
              <span>{isRestocking ? 'Restocking...' : 'Run Daily Restock Now'}</span>
            </button>

            <button
              type="button"
              onClick={fetchInventory}
              className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-2xs transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh Stock</span>
            </button>
          </div>
        </div>

        {/* Inline Feedback Notice */}
        {notice && (
          <div
            role="status"
            className={`p-4 rounded-xl border text-xs flex items-center justify-between ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-center space-x-2">
              {notice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span className="font-semibold">{notice.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="p-1 rounded hover:bg-black/5 cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 4-Column Inventory Health Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={() => {
              setActiveTab('STOCK');
              setStatusFilter('ALL');
            }}
            className={`text-left p-4 rounded-xl border transition cursor-pointer ${
              statusFilter === 'ALL'
                ? 'bg-white border-slate-900 shadow-2xs'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="text-xs font-semibold text-slate-500">Total Tracked Items</div>
            <div className="text-2xl font-black font-mono tabular-nums text-slate-900 mt-1">
              {stockStats.total}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Default alert fallback: ≤ {globalThreshold} units
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('STOCK');
              setStatusFilter(statusFilter === 'LOW_STOCK' ? 'ALL' : 'LOW_STOCK');
            }}
            className={`text-left p-4 rounded-xl border transition cursor-pointer ${
              stockStats.lowStock.length > 0
                ? statusFilter === 'LOW_STOCK'
                  ? 'bg-amber-100/80 border-amber-500'
                  : 'bg-amber-50/70 border-amber-300 hover:bg-amber-100/60'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-semibold text-amber-800">
              <span>Low Stock Warnings</span>
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-amber-700 mt-1">
              {stockStats.lowStock.length}
            </div>
            <div className="text-[11px] text-amber-800/80 mt-0.5">
              {stockStats.lowStock.length > 0
                ? 'At or below threshold · Click to filter'
                : 'No items below threshold'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('STOCK');
              setStatusFilter(statusFilter === 'OUT_OF_STOCK' ? 'ALL' : 'OUT_OF_STOCK');
            }}
            className={`text-left p-4 rounded-xl border transition cursor-pointer ${
              stockStats.outOfStock.length > 0
                ? statusFilter === 'OUT_OF_STOCK'
                  ? 'bg-rose-100/80 border-rose-500'
                  : 'bg-rose-50/70 border-rose-300 hover:bg-rose-100/60'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-semibold text-rose-800">
              <span>Out of Stock</span>
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-rose-700 mt-1">
              {stockStats.outOfStock.length}
            </div>
            <div className="text-[11px] text-rose-800/80 mt-0.5">
              {stockStats.outOfStock.length > 0
                ? '0 units remaining · Restock needed'
                : 'Zero stockouts'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('STOCK');
              setStatusFilter(statusFilter === 'HEALTHY' ? 'ALL' : 'HEALTHY');
            }}
            className={`text-left p-4 rounded-xl border transition cursor-pointer ${
              statusFilter === 'HEALTHY'
                ? 'bg-emerald-50 border-emerald-500'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
              <span>Healthy Stock</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-emerald-700 mt-1">
              {stockStats.healthy.length}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Above warning threshold
            </div>
          </button>
        </div>

        {/* Low Stock Warning Alert Banner */}
        {stockStats.warnings.length > 0 && (
          <div
            role="region"
            aria-label="Low stock threshold warnings"
            className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-amber-200/80 border border-amber-300 text-amber-900 flex items-center justify-center shrink-0 mt-0.5">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1.5">
                <div className="text-sm font-bold text-slate-900">
                  Low Stock Warning: {stockStats.warnings.length} item
                  {stockStats.warnings.length === 1 ? '' : 's'} below threshold
                </div>
                <p className="text-xs text-amber-900">
                  {stockStats.outOfStock.length > 0
                    ? `${stockStats.outOfStock.length} out of stock and ${stockStats.lowStock.length} running below configured threshold levels.`
                    : `${stockStats.lowStock.length} item${stockStats.lowStock.length === 1 ? ' is' : 's are'} at or below configured low-stock warning thresholds.`}
                </p>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {stockStats.warnings.slice(0, 6).map((ev) => (
                    <button
                      key={ev.item.id}
                      type="button"
                      onClick={() => openAdjustModal(ev.item, Math.max(10, ev.shortfall))}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5 ${
                        ev.isOut
                          ? 'bg-rose-100 border-rose-300 text-rose-900 hover:bg-rose-200'
                          : 'bg-white border-amber-300 text-amber-950 hover:bg-amber-100'
                      }`}
                      title={`Click to restock ${ev.item.name}`}
                    >
                      {ev.isOut ? (
                        <ShieldAlert className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      )}
                      <span>{ev.item.name}</span>
                      <span className="font-mono tabular-nums font-bold">
                        {ev.availableQuantity}/{ev.effectiveThreshold}
                      </span>
                    </button>
                  ))}
                  {stockStats.warnings.length > 6 && (
                    <span className="px-2 py-1 text-xs font-semibold text-amber-900">
                      +{stockStats.warnings.length - 6} more
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('STOCK');
                  setStatusFilter(statusFilter === 'WARNINGS' ? 'ALL' : 'WARNINGS');
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                  statusFilter === 'WARNINGS'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white hover:bg-amber-100 text-amber-950 border-amber-400'
                }`}
              >
                {statusFilter === 'WARNINGS'
                  ? 'Show All Items'
                  : `View All Warnings (${stockStats.warnings.length})`}
              </button>
            </div>
          </div>
        )}

        {/* Auto-Restock Info Strip */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-700">
          <div>
            <span className="font-bold text-slate-900">Automatic Next-Day Restocking Active</span>
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            <span>
              Eligible items replenish automatically at 8:30 AM IST to their Daily Restock Target.
            </span>
          </div>
        </div>

        {/* Navigation Tabs & Filter Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setActiveTab('STOCK')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'STOCK'
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Package className="w-4 h-4" />
              <span>Stock Table &amp; Thresholds</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('AUDIT')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'AUDIT'
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <History className="w-4 h-4" />
              <span>Inventory Audit Log ({adjustments.length})</span>
            </button>
          </div>

          {activeTab === 'STOCK' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search item or category..."
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-purple-500 w-48"
                />
              </div>

              {canteens.length > 0 && (
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs">
                  <Store className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <select
                    value={selectedOutletId}
                    onChange={(e) => setSelectedOutletId(e.target.value)}
                    aria-label="Filter inventory by outlet"
                    className="bg-transparent text-xs font-semibold text-slate-700 focus:outline-hidden cursor-pointer"
                  >
                    <option value="ALL">All Outlets</option>
                    {canteens.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'ALL', label: 'All' },
                    { id: 'WARNINGS', label: `Warnings (${stockStats.warnings.length})` },
                    { id: 'HEALTHY', label: 'Healthy' },
                  ] as { id: StatusFilter; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      statusFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {activeTab === 'STOCK' ? (
          /* Inventory Table */
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="p-4">Item &amp; Outlet</th>
                    <th className="p-4">Available vs Threshold</th>
                    <th className="p-4">Daily Target</th>
                    <th className="p-4">Auto-Restock</th>
                    <th className="p-4">Sold</th>
                    <th className="p-4">Warning Status</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleEvaluatedItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-10 text-center text-slate-500">
                        <div className="font-semibold text-slate-700 text-sm">
                          No matching inventory items
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                          Adjust your search query, outlet filter, or status filter to view items.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    visibleEvaluatedItems.map((ev) => {
                      const { item, availableQuantity, effectiveThreshold, isLow, isOut, isFlagged, fillPercent, thresholdPercent } = ev;
                      const outletName = canteenMap.get(item.canteenId) || 'Main Canteen';

                      return (
                        <tr
                          key={item.id}
                          data-stock-warning={ev.level}
                          className={`transition ${
                            isOut
                              ? 'bg-rose-50/75 hover:bg-rose-50'
                              : isLow
                              ? 'bg-amber-50/75 hover:bg-amber-50'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="p-4">
                            <div className="flex items-center gap-2">
                              {isOut ? (
                                <ShieldAlert
                                  className="w-4 h-4 text-rose-600 shrink-0"
                                  aria-label="Out of stock warning"
                                />
                              ) : isLow ? (
                                <AlertTriangle
                                  className="w-4 h-4 text-amber-600 shrink-0"
                                  aria-label="Low stock warning"
                                />
                              ) : null}
                              <span className="font-bold text-slate-900 text-sm">{item.name}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                              <span>{item.categoryName}</span>
                              <span aria-hidden="true">·</span>
                              <span>{outletName}</span>
                            </div>
                          </td>

                          <td className="p-4">
                            <div className="space-y-1.5 min-w-[140px]">
                              <div className="flex items-baseline justify-between gap-2">
                                <span
                                  className={`font-mono tabular-nums font-bold text-sm ${
                                    isOut
                                      ? 'text-rose-700'
                                      : isLow
                                      ? 'text-amber-700'
                                      : 'text-emerald-700'
                                  }`}
                                >
                                  {availableQuantity} units
                                </span>
                                <span className="font-mono tabular-nums text-[11px] text-slate-500">
                                  Min: {effectiveThreshold}
                                </span>
                              </div>
                              {/* Visual Stock vs Threshold Bar */}
                              <div
                                className="relative h-2 w-36 rounded-full bg-slate-200 overflow-hidden"
                                title={`${availableQuantity} available (low-stock threshold: ≤ ${effectiveThreshold})`}
                              >
                                <div
                                  className={`h-full transition-all ${
                                    isOut
                                      ? 'bg-rose-600'
                                      : isLow
                                      ? 'bg-amber-500'
                                      : 'bg-emerald-600'
                                  }`}
                                  style={{ width: `${fillPercent}%` }}
                                />
                                <div
                                  className="absolute top-0 bottom-0 w-0.5 bg-slate-900/60"
                                  style={{ left: `${thresholdPercent}%` }}
                                  aria-hidden="true"
                                />
                              </div>
                            </div>
                          </td>

                          <td className="p-4 font-mono tabular-nums font-bold text-purple-700">
                            {item.dailyRestockQuantity ?? 50} units
                          </td>

                          <td className="p-4">
                            <span
                              className={`text-xs font-semibold ${
                                item.autoRestockEnabled !== false ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              {item.autoRestockEnabled !== false ? 'Enabled' : 'Manual Only'}
                            </span>
                          </td>

                          <td className="p-4 font-mono tabular-nums font-semibold text-slate-800">
                            {item.soldQuantity ?? 0}
                          </td>

                          <td className="p-4">
                            {isOut ? (
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-rose-300 bg-rose-100 text-rose-800 font-bold text-[11px] whitespace-nowrap">
                                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                                <span>Out of Stock (0 / ≤{effectiveThreshold})</span>
                              </div>
                            ) : isLow ? (
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-amber-300 bg-amber-100 text-amber-900 font-bold text-[11px] whitespace-nowrap">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-700" />
                                <span>Low Stock (≤{effectiveThreshold})</span>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800 font-semibold text-[11px] whitespace-nowrap">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                                <span>Healthy</span>
                              </div>
                            )}
                          </td>

                          <td className="p-4 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {isFlagged && (
                                <button
                                  type="button"
                                  disabled={quickRestockingId === item.id}
                                  onClick={() => handleQuickRestock(item, 10)}
                                  className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold text-xs transition inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                  title="Add 10 units immediately"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>{quickRestockingId === item.id ? '...' : '+10'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setConfigItem(item);
                                  setDailyBaseline(item.dailyRestockQuantity ?? 50);
                                  setAutoRestockActive(item.autoRestockEnabled !== false);
                                  setLowThreshold(effectiveThreshold);
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs transition inline-flex items-center space-x-1 cursor-pointer whitespace-nowrap"
                                title="Configure Auto-Restock Baseline & Low-Stock Threshold"
                              >
                                <Settings className="w-3.5 h-3.5" />
                                <span>Baseline</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openAdjustModal(item, 10)}
                                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition cursor-pointer whitespace-nowrap"
                              >
                                Adjust
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* Audit Log */
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="p-4">Time (IST)</th>
                    <th className="p-4">Item Name</th>
                    <th className="p-4">Adjustment Type</th>
                    <th className="p-4">Delta</th>
                    <th className="p-4">Stock Transition</th>
                    <th className="p-4">Performed By</th>
                    <th className="p-4">Reason / Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {adjustments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400">
                        No adjustments logged yet
                      </td>
                    </tr>
                  ) : (
                    adjustments.map((adj) => {
                      const isRestock = adj.adjustmentType === 'DAILY_RESTOCK';
                      const rawDelta = adj.adjustmentQuantity ?? adj.delta;
                      const isAdd = rawDelta > 0;
                      const isSub = rawDelta < 0;

                      return (
                        <tr key={adj.id} className="hover:bg-slate-50">
                          <td className="p-4 font-mono tabular-nums text-slate-500">
                            {new Date(adj.adjustedAt || adj.timestamp).toLocaleTimeString()}
                          </td>
                          <td className="p-4 font-bold text-slate-900">{adj.menuItemName}</td>
                          <td className="p-4">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                isRestock
                                  ? 'bg-purple-100 text-purple-800'
                                  : adj.adjustmentType === 'ORDER_RESERVATION'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {adj.adjustmentType || 'STOCK_ADJUSTMENT'}
                            </span>
                          </td>
                          <td className="p-4">
                            <span
                              className={`px-2 py-0.5 rounded font-mono tabular-nums font-bold text-[11px] ${
                                isAdd
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : isSub
                                  ? 'bg-red-100 text-red-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {isAdd ? `+${rawDelta}` : rawDelta}
                            </span>
                          </td>
                          <td className="p-4 font-mono tabular-nums text-slate-600">
                            {adj.previousQuantity} →{' '}
                            <strong className="text-slate-900 font-bold">{adj.newQuantity}</strong>
                          </td>
                          <td className="p-4 text-slate-700">
                            <span className="font-semibold">
                              {adj.adjustedByName || adj.performedByName}
                            </span>{' '}
                            <span className="text-[10px] text-slate-400">
                              ({adj.adjustedByUserRole || adj.performedByRole})
                            </span>
                          </td>
                          <td className="p-4 text-slate-600">{adj.reason}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Adjust Stock Modal */}
        {adjustItem && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <h3 className="font-bold text-sm text-slate-900">
                  Manual Stock Adjustment: {adjustItem.name}
                </h3>
                <button
                  type="button"
                  onClick={() => setAdjustItem(null)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl text-xs space-y-1">
                <div className="flex justify-between text-slate-600">
                  <span>Current Available Stock:</span>
                  <span className="font-bold text-slate-900 font-mono tabular-nums">
                    {adjustItem.availableQuantity} units
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Low Stock Threshold:</span>
                  <span className="font-bold text-amber-700 font-mono tabular-nums">
                    ≤ {adjustItem.lowStockThreshold ?? globalThreshold} units
                  </span>
                </div>
              </div>

              <div className="flex space-x-2">
                <button
                  type="button"
                  onClick={() => setMode('DELTA')}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    mode === 'DELTA' ? 'bg-purple-600 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  Relative Delta (+/-)
                </button>
                <button
                  type="button"
                  onClick={() => setMode('EXACT')}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    mode === 'EXACT' ? 'bg-purple-600 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  Set Exact Quantity
                </button>
              </div>

              <form onSubmit={handleAdjustSubmit} className="space-y-3 text-xs">
                {mode === 'DELTA' ? (
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Delta (+ to add, - to remove):
                    </label>
                    <input
                      type="number"
                      value={delta}
                      onChange={(e) => setDelta(Number(e.target.value))}
                      required
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono text-sm font-bold"
                    />
                    <span className="text-[11px] text-slate-400 mt-1 block">
                      Resulting Stock:{' '}
                      <strong className="text-slate-900 font-mono tabular-nums">
                        {Math.max(0, adjustItem.availableQuantity + delta)}
                      </strong>
                    </span>
                  </div>
                ) : (
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Exact Stock Count:
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={exactQuantity}
                      onChange={(e) => setExactQuantity(Math.max(0, Number(e.target.value)))}
                      required
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono text-sm font-bold text-purple-600"
                    />
                  </div>
                )}

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Reason / Note for Audit Log:
                  </label>
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    required
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>

                <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setAdjustItem(null)}
                    className="px-4 py-2 border border-slate-200 rounded-xl text-slate-600 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold cursor-pointer"
                  >
                    Apply Stock Change
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Auto-Restock Baseline Config Modal */}
        {configItem && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <h3 className="font-bold text-sm text-slate-900">
                  Configure Daily Restock Baseline: {configItem.name}
                </h3>
                <button
                  type="button"
                  onClick={() => setConfigItem(null)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleConfigSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Daily Restock Baseline Quantity:
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={dailyBaseline}
                    onChange={(e) => setDailyBaseline(Math.max(0, Number(e.target.value)))}
                    required
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono text-sm font-bold text-purple-700"
                  />
                  <span className="text-[11px] text-slate-500 mt-1 block">
                    Every morning on next day opening, stock will be automatically set to this target quantity.
                  </span>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Low Stock Threshold Warning:
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={lowThreshold}
                    onChange={(e) => setLowThreshold(Math.max(1, Number(e.target.value)))}
                    required
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono text-sm font-bold"
                  />
                </div>

                <div className="p-3 rounded-xl bg-slate-50 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-slate-900">Enable Automatic Next-Day Restock</div>
                    <div className="text-[11px] text-slate-500">
                      Automatically restock this item each morning
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoRestockActive}
                    onChange={(e) => setAutoRestockActive(e.target.checked)}
                    className="w-4 h-4 rounded text-purple-600"
                  />
                </div>

                <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setConfigItem(null)}
                    className="px-4 py-2 border border-slate-200 rounded-xl text-slate-600 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold cursor-pointer"
                  >
                    Save Baseline Settings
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
