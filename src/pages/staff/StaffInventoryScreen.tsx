import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { api } from '../../api/client';
import {
  Package,
  AlertTriangle,
  RefreshCw,
  X,
  History,
  Sparkles,
  Settings,
  CheckCircle2,
  Search,
  Layers,
  CheckSquare,
  RotateCcw,
} from 'lucide-react';
import { AdminNavTabs } from '../../components/common/AdminNavTabs';

export interface FlaggedInventoryItem {
  id: string;
  name: string;
  availableQuantity: number;
  isActive?: boolean;
  [key: string]: any;
}

export interface FlaggedLowStockResult<T extends FlaggedInventoryItem> {
  threshold: number;
  flaggedItems: T[];
  lowStockItems: T[];
  soldOutItems: T[];
  flaggedIds: Set<string>;
}

/**
 * Flags inventory items whose available stock is below the threshold defined in Admin Settings.
 */
export function flagLowStockByAdminThreshold<T extends FlaggedInventoryItem>(
  inventoryItems: T[],
  adminThreshold: number
): FlaggedLowStockResult<T> {
  const safeThreshold = Math.max(1, Number(adminThreshold) || 10);
  const activeItems = inventoryItems.filter((item) => item.isActive !== false);
  const flaggedItems = activeItems.filter((item) => item.availableQuantity < safeThreshold);
  const lowStockItems = flaggedItems.filter((item) => item.availableQuantity > 0);
  const soldOutItems = flaggedItems.filter((item) => item.availableQuantity <= 0);
  const flaggedIds = new Set(flaggedItems.map((item) => item.id));

  return {
    threshold: safeThreshold,
    flaggedItems,
    lowStockItems,
    soldOutItems,
    flaggedIds,
  };
}

type BulkModalMode = 'PER_ITEM' | 'UNIFORM_DELTA' | 'UNIFORM_EXACT';
type PerItemMode = 'DELTA' | 'EXACT';

export const StaffInventoryScreen: React.FC = () => {
  const [items, setItems] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [adminThreshold, setAdminThreshold] = useState<number>(10);
  const [thresholdDraft, setThresholdDraft] = useState<number>(10);
  const [isUpdatingThreshold, setIsUpdatingThreshold] = useState<boolean>(false);
  const [showFlaggedOnly, setShowFlaggedOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [adjustments, setAdjustments] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRestocking, setIsRestocking] = useState(false);
  const [showDailyRestockConfirm, setShowDailyRestockConfirm] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Single-item Stock Adjustment Modal
  const [adjustItem, setAdjustItem] = useState<any | null>(null);
  const [mode, setMode] = useState<'DELTA' | 'EXACT'>('DELTA');
  const [delta, setDelta] = useState<number>(10);
  const [exactQuantity, setExactQuantity] = useState<number>(50);
  const [reason, setReason] = useState<string>('Kitchen batch preparation');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Daily Restock Baseline Config Modal
  const [configItem, setConfigItem] = useState<any | null>(null);
  const [dailyBaseline, setDailyBaseline] = useState<number>(50);
  const [autoRestockActive, setAutoRestockActive] = useState<boolean>(true);
  const [lowThreshold, setLowThreshold] = useState<number>(10);

  // Multi-select & Bulk Stock Intake State
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [isBulkQuickUpdating, setIsBulkQuickUpdating] = useState<boolean>(false);
  const [isBulkModalOpen, setIsBulkModalOpen] = useState<boolean>(false);
  const [bulkMode, setBulkMode] = useState<BulkModalMode>('PER_ITEM');
  const [perItemMode, setPerItemMode] = useState<PerItemMode>('DELTA');
  const [perItemValues, setPerItemValues] = useState<Record<string, number>>({});
  const [uniformDelta, setUniformDelta] = useState<number>(20);
  const [uniformExact, setUniformExact] = useState<number>(50);
  const [bulkReason, setBulkReason] = useState<string>('Daily canteen stock intake');
  const [isBulkSubmitting, setIsBulkSubmitting] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<'STOCK' | 'AUDIT'>('STOCK');
  const selectAllCheckboxRef = useRef<HTMLInputElement | null>(null);

  const fetchStaffInventory = useCallback(async () => {
    try {
      const [invRes, adjRes] = await Promise.all([
        api.getStaffInventory(),
        api.getStaffInventoryAdjustments().catch(() => ({ success: true, data: [] })),
      ]);

      if (invRes.success) {
        setItems(invRes.data.items);
        setSummary(invRes.data.summary);
        const serverThreshold =
          invRes.data.adminLowStockThreshold ??
          invRes.data.summary?.adminLowStockThreshold;
        if (typeof serverThreshold === 'number' && serverThreshold > 0) {
          setAdminThreshold(serverThreshold);
          setThresholdDraft(serverThreshold);
        }
      }
      if (adjRes.success) {
        setAdjustments(adjRes.data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStaffInventory();
    const interval = setInterval(fetchStaffInventory, 8000);
    return () => clearInterval(interval);
  }, [fetchStaffInventory]);

  // Prune selected IDs if items were removed/deleted on refresh
  useEffect(() => {
    if (items.length === 0) return;
    const validIds = new Set(items.map((item) => item.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [items]);

  const flaggedStockReport = useMemo(
    () => flagLowStockByAdminThreshold(items, adminThreshold),
    [items, adminThreshold]
  );

  const categories = useMemo(() => {
    const names = new Set<string>();
    for (const item of items) {
      if (item.categoryName) names.add(item.categoryName);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (showFlaggedOnly && !flaggedStockReport.flaggedIds.has(item.id)) {
        return false;
      }
      if (selectedCategory !== 'ALL' && item.categoryName !== selectedCategory) {
        return false;
      }
      if (q) {
        const nameMatch = (item.name || '').toLowerCase().includes(q);
        const catMatch = (item.categoryName || '').toLowerCase().includes(q);
        if (!nameMatch && !catMatch) return false;
      }
      return true;
    });
  }, [items, showFlaggedOnly, flaggedStockReport.flaggedIds, selectedCategory, searchQuery]);

  const selectedItems = useMemo(
    () => items.filter((item) => selectedIds.has(item.id)),
    [items, selectedIds]
  );

  const visibleSelectedCount = useMemo(
    () => visibleItems.filter((item) => selectedIds.has(item.id)).length,
    [visibleItems, selectedIds]
  );

  const allVisibleSelected = visibleItems.length > 0 && visibleSelectedCount === visibleItems.length;
  const someVisibleSelected = visibleSelectedCount > 0 && !allVisibleSelected;

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const toggleItemSelection = (itemId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
  };

  const handleToggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const item of visibleItems) {
          next.delete(item.id);
        }
      } else {
        for (const item of visibleItems) {
          next.add(item.id);
        }
      }
      return next;
    });
  };

  const handleSelectFlagged = () => {
    const next = new Set<string>(flaggedStockReport.flaggedItems.map((i) => i.id));
    setSelectedIds(next);
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  const openBulkModal = (initialMode: BulkModalMode = 'PER_ITEM') => {
    if (selectedItems.length === 0) return;
    setBulkMode(initialMode);
    setPerItemMode('DELTA');
    const initialMap: Record<string, number> = {};
    for (const item of selectedItems) {
      initialMap[item.id] = 10;
    }
    setPerItemValues(initialMap);
    setUniformDelta(20);
    setUniformExact(50);
    setBulkReason('Daily canteen stock intake');
    setIsBulkModalOpen(true);
  };

  const handlePerItemModeSwitch = (nextPerMode: PerItemMode) => {
    setPerItemMode(nextPerMode);
    const updatedMap: Record<string, number> = {};
    for (const item of selectedItems) {
      if (nextPerMode === 'EXACT') {
        updatedMap[item.id] = item.dailyRestockQuantity ?? 50;
      } else {
        updatedMap[item.id] = 10;
      }
    }
    setPerItemValues(updatedMap);
  };

  const handleQuickBulkPreset = async (presetType: 'DELTA' | 'BASELINE', value?: number) => {
    if (selectedItems.length === 0) return;
    setIsBulkQuickUpdating(true);
    setNotice(null);
    try {
      const updates =
        presetType === 'BASELINE'
          ? selectedItems.map((item) => ({
              menuItemId: item.id,
              exactQuantity: Math.max(0, Number(item.dailyRestockQuantity ?? 50)),
            }))
          : selectedItems.map((item) => ({
              menuItemId: item.id,
              delta: value ?? 10,
            }));

      const presetReason =
        presetType === 'BASELINE'
          ? 'Bulk intake: reset selected items to daily baseline'
          : `Bulk intake: ${(value ?? 10) > 0 ? `+${value ?? 10}` : value} units across ${selectedItems.length} items`;

      const res = await api.bulkAdjustStaffInventory({
        updates,
        reason: presetReason,
      });

      if (res.success) {
        setNotice({
          type: 'success',
          message: res.message || `Updated ${res.data.updatedCount} items successfully.`,
        });
        setSelectedIds(new Set());
        await fetchStaffInventory();
      }
    } catch (err: any) {
      setNotice({
        type: 'error',
        message: err?.message || 'Failed to apply bulk stock update.',
      });
    } finally {
      setIsBulkQuickUpdating(false);
    }
  };

  const bulkPreview = useMemo(() => {
    let netDelta = 0;
    let changedCount = 0;
    const rows = selectedItems.map((item) => {
      const current = Number(item.availableQuantity ?? 0);
      let nextQty = current;

      if (bulkMode === 'UNIFORM_DELTA') {
        nextQty = Math.max(0, current + Math.round(Number(uniformDelta) || 0));
      } else if (bulkMode === 'UNIFORM_EXACT') {
        nextQty = Math.max(0, Math.round(Number(uniformExact) || 0));
      } else if (perItemMode === 'DELTA') {
        const d = Math.round(Number(perItemValues[item.id] ?? 0));
        nextQty = Math.max(0, current + d);
      } else {
        const ex = Math.round(Number(perItemValues[item.id] ?? current));
        nextQty = Math.max(0, ex);
      }

      const itemDelta = nextQty - current;
      netDelta += itemDelta;
      if (itemDelta !== 0 || bulkMode === 'UNIFORM_EXACT' || (bulkMode === 'PER_ITEM' && perItemMode === 'EXACT')) {
        changedCount++;
      }

      return {
        item,
        current,
        nextQty,
        delta: itemDelta,
      };
    });

    return { rows, netDelta, changedCount };
  }, [selectedItems, bulkMode, perItemMode, perItemValues, uniformDelta, uniformExact]);

  const handleBulkModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedItems.length === 0) return;

    setIsBulkSubmitting(true);
    setNotice(null);
    try {
      const updates = selectedItems.map((item) => {
        if (bulkMode === 'UNIFORM_DELTA') {
          return { menuItemId: item.id, delta: Math.round(Number(uniformDelta) || 0) };
        }
        if (bulkMode === 'UNIFORM_EXACT') {
          return { menuItemId: item.id, exactQuantity: Math.max(0, Math.round(Number(uniformExact) || 0)) };
        }
        if (perItemMode === 'DELTA') {
          return { menuItemId: item.id, delta: Math.round(Number(perItemValues[item.id] ?? 0)) };
        }
        return {
          menuItemId: item.id,
          exactQuantity: Math.max(0, Math.round(Number(perItemValues[item.id] ?? item.availableQuantity ?? 0))),
        };
      });

      const res = await api.bulkAdjustStaffInventory({
        updates,
        reason: bulkReason.trim() || 'Daily canteen stock intake',
      });

      if (res.success) {
        setIsBulkModalOpen(false);
        setSelectedIds(new Set());
        setNotice({
          type: 'success',
          message: res.message || `Updated stock for ${res.data.updatedCount} items.`,
        });
        await fetchStaffInventory();
      }
    } catch (err: any) {
      setNotice({
        type: 'error',
        message: err?.message || 'Failed to apply bulk stock intake.',
      });
    } finally {
      setIsBulkSubmitting(false);
    }
  };

  const handleUpdateGlobalThreshold = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = Math.max(1, Math.min(500, Math.round(Number(thresholdDraft) || 10)));
    setIsUpdatingThreshold(true);
    try {
      const res = await api.updateStaffLowStockThreshold(clean);
      if (res.success) {
        setAdminThreshold(res.data.threshold);
        setThresholdDraft(res.data.threshold);
        setNotice({ type: 'success', message: res.message });
        await fetchStaffInventory();
      }
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Failed to update threshold.' });
    } finally {
      setIsUpdatingThreshold(false);
    }
  };

  const handleTriggerDailyRestock = async () => {
    setShowDailyRestockConfirm(false);
    setIsRestocking(true);
    setNotice(null);
    try {
      const res = await api.triggerStaffDailyRestock({ force: true, reason: 'Staff triggered daily restock' });
      if (res.success) {
        setNotice({ type: 'success', message: res.message || 'Daily restock completed.' });
        await fetchStaffInventory();
      }
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Failed to execute daily restock.' });
    } finally {
      setIsRestocking(false);
    }
  };

  const handleQuickDelta = async (item: any, deltaAmount: number) => {
    try {
      await api.adjustStaffInventory({
        menuItemId: item.id,
        delta: deltaAmount,
        reason: `Quick staff bump (${deltaAmount > 0 ? `+${deltaAmount}` : deltaAmount})`,
      });
      await fetchStaffInventory();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Failed to adjust stock' });
    }
  };

  const handleToggleActive = async (item: any) => {
    try {
      await api.toggleStaffItem(item.id);
      await fetchStaffInventory();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Failed to toggle availability' });
    }
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustItem) return;

    setIsSubmitting(true);
    try {
      if (mode === 'DELTA') {
        await api.adjustStaffInventory({
          menuItemId: adjustItem.id,
          delta,
          reason,
        });
      } else {
        await api.adjustStaffInventory({
          menuItemId: adjustItem.id,
          exactQuantity,
          reason,
        });
      }
      setAdjustItem(null);
      setNotice({ type: 'success', message: `Stock updated for "${adjustItem.name}".` });
      await fetchStaffInventory();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Failed to adjust stock' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfigSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configItem) return;

    try {
      await api.updateStaffItemRestockConfig(configItem.id, {
        dailyRestockQuantity: dailyBaseline,
        autoRestockEnabled: autoRestockActive,
        lowStockThreshold: lowThreshold,
      });
      setConfigItem(null);
      setNotice({ type: 'success', message: `Updated baseline configuration for "${configItem.name}".` });
      await fetchStaffInventory();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Failed to update baseline config.' });
    }
  };

  return (
    <>
      <AdminNavTabs />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-5">
        {/* Title Header */}
        <div className="bg-slate-900 text-white rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <Package className="w-6 h-6 text-blue-400 shrink-0" />
              <h1 className="text-xl font-black tracking-tight">Kitchen &amp; Counter Live Inventory</h1>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Select multiple items for fast daily stock intake, monitor low-stock alerts, and audit adjustments
            </p>
          </div>

          {/* Live Metrics & Actions */}
          <div className="flex flex-wrap items-center gap-3">
            {summary && (
              <div className="flex items-center space-x-2">
                <div className="px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-center">
                  <span className="text-[11px] text-slate-400 font-semibold block">Total Items</span>
                  <span className="text-base font-black text-white font-mono tabular-nums">{summary.totalItems}</span>
                </div>
                <div className="px-3 py-1.5 rounded-xl bg-slate-800 border border-amber-500/40 text-center">
                  <span className="text-[11px] text-amber-300 font-semibold block">
                    Below &lt;{flaggedStockReport.threshold}
                  </span>
                  <span className="text-base font-black text-amber-400 font-mono tabular-nums">
                    {flaggedStockReport.lowStockItems.length}
                  </span>
                </div>
                <div className="px-3 py-1.5 rounded-xl bg-slate-800 border border-red-500/40 text-center">
                  <span className="text-[11px] text-rose-300 font-semibold block">Sold Out</span>
                  <span className="text-base font-black text-red-400 font-mono tabular-nums">
                    {flaggedStockReport.soldOutItems.length}
                  </span>
                </div>
              </div>
            )}

            {showDailyRestockConfirm ? (
              <div className="flex items-center gap-1.5 bg-slate-800 border border-slate-600 rounded-xl p-1">
                <button
                  type="button"
                  onClick={handleTriggerDailyRestock}
                  disabled={isRestocking}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                >
                  Confirm Reset All
                </button>
                <button
                  type="button"
                  onClick={() => setShowDailyRestockConfirm(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowDailyRestockConfirm(true)}
                disabled={isRestocking}
                className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Sparkles className={`w-3.5 h-3.5 ${isRestocking ? 'animate-spin' : ''}`} />
                <span>{isRestocking ? 'Restocking...' : 'Daily Restock'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={fetchStaffInventory}
              className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition cursor-pointer"
              title="Refresh Inventory"
              aria-label="Refresh Inventory"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Inline Status Notification Banner */}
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

        {/* Admin Threshold Low-Stock Flag Banner */}
        {flaggedStockReport.flaggedItems.length > 0 && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start space-x-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-sm flex items-center flex-wrap gap-2">
                  <span>
                    {flaggedStockReport.flaggedItems.length} Item{flaggedStockReport.flaggedItems.length === 1 ? '' : 's'} Below Stock Threshold (&lt; {flaggedStockReport.threshold} units)
                  </span>
                  {flaggedStockReport.soldOutItems.length > 0 && (
                    <span className="text-xs font-bold text-rose-700">
                      · {flaggedStockReport.soldOutItems.length} Sold Out
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-amber-900 mt-1 flex flex-wrap gap-x-3 gap-y-1">
                  {flaggedStockReport.flaggedItems.slice(0, 6).map((fi) => (
                    <span key={fi.id} className="font-semibold font-mono tabular-nums">
                      {fi.name}:{' '}
                      <span className={fi.availableQuantity <= 0 ? 'text-rose-700' : 'text-amber-900'}>
                        {fi.availableQuantity <= 0 ? '0 left' : `${fi.availableQuantity} left`}
                      </span>
                    </span>
                  ))}
                  {flaggedStockReport.flaggedItems.length > 6 && (
                    <span className="font-semibold text-amber-800">
                      +{flaggedStockReport.flaggedItems.length - 6} more
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <form onSubmit={handleUpdateGlobalThreshold} className="flex items-center gap-1.5 bg-white border border-amber-300 rounded-xl px-2.5 py-1">
                <span className="text-[11px] font-bold text-slate-600">Alert &lt;</span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={thresholdDraft}
                  onChange={(e) => setThresholdDraft(Number(e.target.value))}
                  className="w-14 px-1.5 py-0.5 text-xs font-mono tabular-nums font-bold border border-slate-200 rounded-md"
                  aria-label="Global low-stock threshold"
                />
                <button
                  type="submit"
                  disabled={isUpdatingThreshold}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isUpdatingThreshold ? '...' : 'Set'}
                </button>
              </form>

              <button
                type="button"
                onClick={handleSelectFlagged}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white transition cursor-pointer whitespace-nowrap shrink-0"
              >
                Select All Flagged ({flaggedStockReport.flaggedItems.length})
              </button>

              <button
                type="button"
                onClick={() => setShowFlaggedOnly((prev) => !prev)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 transition cursor-pointer whitespace-nowrap ${
                  showFlaggedOnly
                    ? 'bg-slate-900 text-white'
                    : 'bg-white hover:bg-amber-100 text-amber-900 border border-amber-300'
                }`}
              >
                {showFlaggedOnly ? 'Show All Items' : `Filter Flagged (${flaggedStockReport.flaggedItems.length})`}
              </button>
            </div>
          </div>
        )}

        {/* Tabs & Search / Category Filter Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setActiveTab('STOCK')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'STOCK'
                  ? 'bg-blue-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Package className="w-4 h-4" />
              <span>Live Stock &amp; Intake</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('AUDIT')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'AUDIT'
                  ? 'bg-blue-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <History className="w-4 h-4" />
              <span>Adjustments Audit Log ({adjustments.length})</span>
            </button>
          </div>

          {activeTab === 'STOCK' ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search menu item..."
                  aria-label="Search menu item"
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500 w-48"
                />
              </div>

              {categories.length > 0 && (
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  aria-label="Filter by category"
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-hidden cursor-pointer"
                >
                  <option value="ALL">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              )}

              <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
                Alert &lt; <strong className="font-mono tabular-nums text-slate-800">{flaggedStockReport.threshold}</strong>
              </span>
            </div>
          ) : (
            <span className="text-xs font-medium text-slate-500">
              Showing latest {adjustments.length} inventory updates
            </span>
          )}
        </div>

        {/* Contextual Bulk Stock Intake Bar */}
        {activeTab === 'STOCK' && (
          <div
            role="region"
            aria-label="Bulk stock intake controls"
            className={`rounded-xl border px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition ${
              selectedIds.size > 0
                ? 'bg-blue-50/90 border-blue-300 text-slate-900'
                : 'bg-slate-50 border-slate-200 text-slate-600'
            }`}
          >
            {selectedIds.size > 0 ? (
              <>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <div className="flex items-center gap-2 font-bold text-blue-900">
                    <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" />
                    <span className="font-mono tabular-nums">{selectedIds.size}</span>
                    <span>item{selectedIds.size === 1 ? '' : 's'} selected for bulk update</span>
                  </div>
                  <span className="text-slate-300" aria-hidden="true">|</span>
                  <span className="text-slate-600 font-mono tabular-nums">
                    Current combined stock:{' '}
                    <strong className="text-slate-900">
                      {selectedItems.reduce((sum, i) => sum + Number(i.availableQuantity ?? 0), 0)} units
                    </strong>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBulkQuickUpdating}
                    onClick={() => handleQuickBulkPreset('DELTA', 10)}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-blue-100 border border-blue-200 text-blue-800 font-mono tabular-nums font-bold text-xs transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    +10 All
                  </button>
                  <button
                    type="button"
                    disabled={isBulkQuickUpdating}
                    onClick={() => handleQuickBulkPreset('DELTA', 25)}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-blue-100 border border-blue-200 text-blue-800 font-mono tabular-nums font-bold text-xs transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    +25 All
                  </button>
                  <button
                    type="button"
                    disabled={isBulkQuickUpdating}
                    onClick={() => handleQuickBulkPreset('DELTA', 50)}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-blue-100 border border-blue-200 text-blue-800 font-mono tabular-nums font-bold text-xs transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    +50 All
                  </button>
                  <button
                    type="button"
                    disabled={isBulkQuickUpdating}
                    onClick={() => handleQuickBulkPreset('BASELINE')}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-semibold text-xs transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Set to Baseline</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBulkQuickUpdating}
                    onClick={() => openBulkModal('PER_ITEM')}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Bulk Intake Sheet ({selectedIds.size})</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleClearSelection}
                    className="px-2.5 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-blue-100/70 font-semibold text-xs transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Clear
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 w-full text-xs">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>
                    Select checkboxes below to update stock quantities across multiple items in a single bulk intake batch.
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {visibleItems.length > 0 && (
                    <button
                      type="button"
                      onClick={handleToggleSelectAllVisible}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Select Visible ({visibleItems.length})
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'STOCK' ? (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="p-4 w-10">
                      <input
                        ref={selectAllCheckboxRef}
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={handleToggleSelectAllVisible}
                        disabled={visibleItems.length === 0}
                        aria-label="Select all visible inventory items"
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                    </th>
                    <th className="p-4">Item &amp; Category</th>
                    <th className="p-4">Available Stock</th>
                    <th className="p-4">Daily Baseline</th>
                    <th className="p-4">Auto-Restock</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Quick Adjust (+ / -)</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleItems.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-10 text-center text-slate-500">
                        <div className="font-semibold text-slate-700 text-sm">
                          No matching inventory items
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                          Clear your search or category filter to view canteen stock items.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    visibleItems.map((item) => {
                      const isFlagged = flaggedStockReport.flaggedIds.has(item.id);
                      const isOut = item.availableQuantity <= 0;
                      const isLow = isFlagged && !isOut;
                      const isSelected = selectedIds.has(item.id);

                      return (
                        <tr
                          key={item.id}
                          data-selected={isSelected ? 'true' : 'false'}
                          className={`transition ${
                            isSelected
                              ? 'bg-blue-50/75 hover:bg-blue-50'
                              : isOut
                              ? 'bg-rose-50/40 hover:bg-rose-50/70'
                              : isLow
                              ? 'bg-amber-50/40 hover:bg-amber-50/70'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="p-4 w-10">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleItemSelection(item.id)}
                              aria-label={`Select ${item.name}`}
                              className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                          </td>
                          <td className="p-4">
                            <div className="flex items-center space-x-2">
                              <span className="font-bold text-slate-900 text-sm">{item.name}</span>
                              {isFlagged && (
                                <span
                                  className={`inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    isOut
                                      ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                      : 'bg-amber-100 text-amber-800 border border-amber-200'
                                  }`}
                                  title={`Stock is below Admin Settings threshold (${flaggedStockReport.threshold})`}
                                >
                                  <AlertTriangle className="w-2.5 h-2.5" />
                                  <span>{isOut ? 'OUT' : 'LOW'}</span>
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                              {item.categoryName} · <span className="font-mono tabular-nums">₹{item.price}</span>
                            </div>
                          </td>
                          <td className="p-4">
                            <span
                              className={`font-mono tabular-nums font-bold text-base ${
                                isOut ? 'text-red-600' : isLow ? 'text-amber-600' : 'text-emerald-700'
                              }`}
                            >
                              {item.availableQuantity}
                            </span>
                            <span className="text-[11px] text-slate-400 font-mono tabular-nums block">
                              Sold today: {item.soldQuantity}
                            </span>
                          </td>
                          <td className="p-4 font-mono tabular-nums font-bold text-blue-700">
                            {item.dailyRestockQuantity ?? 50} units
                          </td>
                          <td className="p-4">
                            <span
                              className={`text-xs font-semibold ${
                                item.autoRestockEnabled !== false ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              {item.autoRestockEnabled !== false ? 'Enabled' : 'Manual'}
                            </span>
                          </td>
                          <td className="p-4">
                            {!item.isAvailable ? (
                              <span className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-slate-200 text-slate-700 whitespace-nowrap">
                                Disabled
                              </span>
                            ) : isOut ? (
                              <span className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-red-100 text-red-700 whitespace-nowrap">
                                Sold Out
                              </span>
                            ) : isLow ? (
                              <span className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200 whitespace-nowrap">
                                Low (&lt;{flaggedStockReport.threshold})
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-emerald-100 text-emerald-700 whitespace-nowrap">
                                Available
                              </span>
                            )}
                          </td>
                          <td className="p-4">
                            <div className="flex items-center space-x-1.5">
                              <button
                                type="button"
                                onClick={() => handleQuickDelta(item, -5)}
                                disabled={item.availableQuantity <= 0}
                                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold font-mono tabular-nums transition disabled:opacity-40 cursor-pointer"
                              >
                                -5
                              </button>
                              <button
                                type="button"
                                onClick={() => handleQuickDelta(item, 5)}
                                className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-bold font-mono tabular-nums transition cursor-pointer"
                              >
                                +5
                              </button>
                              <button
                                type="button"
                                onClick={() => handleQuickDelta(item, 10)}
                                className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-bold font-mono tabular-nums transition cursor-pointer"
                              >
                                +10
                              </button>
                              <button
                                type="button"
                                onClick={() => handleQuickDelta(item, 25)}
                                className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-bold font-mono tabular-nums transition cursor-pointer"
                              >
                                +25
                              </button>
                            </div>
                          </td>
                          <td className="p-4 text-right">
                            <div className="flex items-center justify-end space-x-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfigItem(item);
                                  setDailyBaseline(item.dailyRestockQuantity ?? 50);
                                  setAutoRestockActive(item.autoRestockEnabled !== false);
                                  setLowThreshold(item.lowStockThreshold ?? 10);
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold text-xs transition inline-flex items-center space-x-1 cursor-pointer whitespace-nowrap"
                                title="Configure Baseline"
                              >
                                <Settings className="w-3 h-3" />
                                <span>Target</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleActive(item)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                                  item.isAvailable
                                    ? 'bg-amber-100 hover:bg-amber-200 text-amber-800'
                                    : 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800'
                                }`}
                              >
                                {item.isAvailable ? 'Disable' : 'Enable'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustItem(item);
                                  setMode('DELTA');
                                  setDelta(10);
                                  setExactQuantity(item.availableQuantity);
                                  setReason('Kitchen stock update');
                                }}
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
          /* Audit log */
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="p-4">Time (IST)</th>
                    <th className="p-4">Item Name</th>
                    <th className="p-4">Type</th>
                    <th className="p-4">Delta</th>
                    <th className="p-4">Stock Transition</th>
                    <th className="p-4">Updated By</th>
                    <th className="p-4">Reason / Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {adjustments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400">
                        No stock adjustments recorded yet today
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
                                isRestock ? 'bg-purple-100 text-purple-800' : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {adj.adjustmentType || 'MANUAL'}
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
                            {adj.previousQuantity} → <strong className="text-slate-900 font-bold">{adj.newQuantity}</strong>
                          </td>
                          <td className="p-4 text-slate-700">
                            <span className="font-semibold">{adj.adjustedByName || adj.performedByName}</span>{' '}
                            <span className="text-[11px] text-slate-400">({adj.adjustedByUserRole || adj.performedByRole})</span>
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

        {/* Bulk Stock Intake & Update Modal */}
        {isBulkModalOpen && selectedItems.length > 0 && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="bulk-intake-modal-title"
              className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
                <div>
                  <h3 id="bulk-intake-modal-title" className="font-bold text-base text-slate-900">
                    Bulk Stock Intake &amp; Update ({selectedItems.length} item{selectedItems.length === 1 ? '' : 's'})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Update stock quantities atomically across all selected items with a single audit log batch.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsBulkModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
                  aria-label="Close bulk update modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleBulkModalSubmit} className="flex flex-col flex-1 overflow-hidden">
                <div className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
                  {/* Bulk Mode Segmented Control */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setBulkMode('PER_ITEM')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                          bulkMode === 'PER_ITEM'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Per-Item Quantities
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkMode('UNIFORM_DELTA')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                          bulkMode === 'UNIFORM_DELTA'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Same Delta (+ / -)
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkMode('UNIFORM_EXACT')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                          bulkMode === 'UNIFORM_EXACT'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Same Exact Count
                      </button>
                    </div>

                    {bulkMode === 'PER_ITEM' && (
                      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                        <button
                          type="button"
                          onClick={() => handlePerItemModeSwitch('DELTA')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                            perItemMode === 'DELTA'
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Add / Adjust (+/-)
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePerItemModeSwitch('EXACT')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                            perItemMode === 'EXACT'
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Set Exact Count
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Uniform Controls */}
                  {bulkMode === 'UNIFORM_DELTA' && (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="font-bold text-slate-800">
                          Quantity to Add (+) or Deduct (-) for All {selectedItems.length} Items:
                        </label>
                        <div className="flex items-center gap-1.5">
                          {[-10, 10, 20, 30, 50].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setUniformDelta(preset)}
                              className={`px-2.5 py-1 rounded-lg font-mono tabular-nums font-bold text-xs border transition cursor-pointer ${
                                uniformDelta === preset
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {preset > 0 ? `+${preset}` : preset}
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        type="number"
                        value={uniformDelta}
                        onChange={(e) => setUniformDelta(Number(e.target.value))}
                        required
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-mono tabular-nums text-sm font-bold text-slate-900"
                      />
                    </div>
                  )}

                  {bulkMode === 'UNIFORM_EXACT' && (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="font-bold text-slate-800">
                          Exact Stock Count for All {selectedItems.length} Items:
                        </label>
                        <div className="flex items-center gap-1.5">
                          {[0, 25, 50, 75, 100].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setUniformExact(preset)}
                              className={`px-2.5 py-1 rounded-lg font-mono tabular-nums font-bold text-xs border transition cursor-pointer ${
                                uniformExact === preset
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        type="number"
                        min={0}
                        value={uniformExact}
                        onChange={(e) => setUniformExact(Math.max(0, Number(e.target.value)))}
                        required
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-mono tabular-nums text-sm font-bold text-blue-700"
                      />
                    </div>
                  )}

                  {/* Per-Item Intake Table / Preview List */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                        <tr>
                          <th className="p-3">Menu Item</th>
                          <th className="p-3 text-right">Current</th>
                          <th className="p-3 text-right">Baseline</th>
                          {bulkMode === 'PER_ITEM' && (
                            <th className="p-3 w-40">
                              {perItemMode === 'DELTA' ? 'Add / Deduct' : 'New Count'}
                            </th>
                          )}
                          <th className="p-3 text-right">Resulting Stock</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bulkPreview.rows.map(({ item, current, nextQty, delta: itemDelta }) => (
                          <tr key={item.id} className="hover:bg-slate-50">
                            <td className="p-3">
                              <div className="font-bold text-slate-900">{item.name}</div>
                              <div className="text-[11px] text-slate-500">{item.categoryName}</div>
                            </td>
                            <td className="p-3 text-right font-mono tabular-nums text-slate-700 font-semibold">
                              {current}
                            </td>
                            <td className="p-3 text-right font-mono tabular-nums text-slate-500">
                              {item.dailyRestockQuantity ?? 50}
                            </td>
                            {bulkMode === 'PER_ITEM' && (
                              <td className="p-3">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min={perItemMode === 'EXACT' ? 0 : undefined}
                                    value={perItemValues[item.id] ?? (perItemMode === 'EXACT' ? current : 0)}
                                    onChange={(e) => {
                                      const val = Number(e.target.value);
                                      setPerItemValues((prev) => ({
                                        ...prev,
                                        [item.id]: perItemMode === 'EXACT' ? Math.max(0, val) : val,
                                      }));
                                    }}
                                    aria-label={`${perItemMode === 'DELTA' ? 'Delta' : 'Exact quantity'} for ${item.name}`}
                                    className="w-24 px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono tabular-nums font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const target = item.dailyRestockQuantity ?? 50;
                                      setPerItemValues((prev) => ({
                                        ...prev,
                                        [item.id]: perItemMode === 'EXACT' ? target : Math.max(0, target - current),
                                      }));
                                    }}
                                    className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                                    title={`Fill to daily baseline (${item.dailyRestockQuantity ?? 50})`}
                                  >
                                    Base
                                  </button>
                                </div>
                              </td>
                            )}
                            <td className="p-3 text-right font-mono tabular-nums">
                              <span
                                className={`font-bold ${
                                  itemDelta > 0
                                    ? 'text-emerald-700'
                                    : itemDelta < 0
                                    ? 'text-amber-700'
                                    : 'text-slate-700'
                                }`}
                              >
                                {nextQty}
                              </span>
                              <span className="text-[11px] text-slate-500 ml-1.5">
                                ({itemDelta > 0 ? `+${itemDelta}` : itemDelta})
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Audit Reason */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="font-semibold text-slate-700">
                        Reason / Note for Audit Log:
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          'Daily canteen stock intake',
                          'Morning vendor delivery',
                          'Afternoon batch replenishment',
                          'Physical stock verification',
                        ].map((presetReason) => (
                          <button
                            key={presetReason}
                            type="button"
                            onClick={() => setBulkReason(presetReason)}
                            className={`px-2 py-0.5 rounded-md border text-[11px] transition cursor-pointer ${
                              bulkReason === presetReason
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {presetReason}
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      type="text"
                      value={bulkReason}
                      onChange={(e) => setBulkReason(e.target.value)}
                      required
                      placeholder="e.g. Morning canteen delivery intake"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-900"
                    />
                  </div>
                </div>

                {/* Modal Footer */}
                <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-600 font-mono tabular-nums">
                    <span>
                      <strong className="text-slate-900">{selectedItems.length}</strong> items · Net change:{' '}
                      <strong className={bulkPreview.netDelta >= 0 ? 'text-emerald-700' : 'text-amber-700'}>
                        {bulkPreview.netDelta >= 0 ? `+${bulkPreview.netDelta}` : bulkPreview.netDelta} units
                      </strong>
                    </span>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsBulkModalOpen(false)}
                      className="px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 rounded-xl text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isBulkSubmitting}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {isBulkSubmitting
                        ? 'Applying Updates...'
                        : `Apply Bulk Update (${selectedItems.length})`}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Custom Single-Item Stock Adjustment Modal */}
        {adjustItem && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <h3 className="font-bold text-sm text-slate-900">
                  Adjust Stock: {adjustItem.name}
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
              </div>

              {/* Mode selection */}
              <div className="flex space-x-2">
                <button
                  type="button"
                  onClick={() => setMode('DELTA')}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    mode === 'DELTA' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  Relative Delta (+/-)
                </button>
                <button
                  type="button"
                  onClick={() => setMode('EXACT')}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    mode === 'EXACT' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  Set Exact Quantity
                </button>
              </div>

              <form onSubmit={handleAdjustSubmit} className="space-y-3 text-xs">
                {mode === 'DELTA' ? (
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Delta (+ to add, - to deduct):
                    </label>
                    <input
                      type="number"
                      value={delta}
                      onChange={(e) => setDelta(Number(e.target.value))}
                      required
                      className="w-full px-3 py-2 border rounded-xl font-mono tabular-nums text-sm font-bold"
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
                      Exact Quantity Count:
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={exactQuantity}
                      onChange={(e) => setExactQuantity(Math.max(0, Number(e.target.value)))}
                      required
                      className="w-full px-3 py-2 border rounded-xl font-mono tabular-nums text-sm font-bold text-blue-600"
                    />
                  </div>
                )}

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Reason / Note for Audit:</label>
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    required
                    placeholder="e.g. Afternoon kitchen restock"
                    className="w-full px-3 py-2 border rounded-xl"
                  />
                </div>

                <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setAdjustItem(null)}
                    className="px-4 py-2 border rounded-xl text-slate-600 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer"
                  >
                    {isSubmitting ? 'Saving...' : 'Apply Stock Change'}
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
                    className="w-full px-3 py-2 border rounded-xl font-mono tabular-nums text-sm font-bold text-blue-700"
                  />
                  <span className="text-[11px] text-slate-500 mt-1 block">
                    Every morning at opening, stock will automatically reset to this quantity.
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
                    className="w-full px-3 py-2 border rounded-xl font-mono tabular-nums text-sm font-bold"
                  />
                </div>

                <div className="p-3 rounded-xl bg-slate-50 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-slate-900">Enable Automatic Next-Day Restock</div>
                    <div className="text-[11px] text-slate-500">Automatically restock this item each morning</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoRestockActive}
                    onChange={(e) => setAutoRestockActive(e.target.checked)}
                    className="w-4 h-4 rounded text-blue-600"
                  />
                </div>

                <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setConfigItem(null)}
                    className="px-4 py-2 border rounded-xl text-slate-600 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer"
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
