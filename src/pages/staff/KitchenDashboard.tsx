import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { AdminNavTabs } from '../../components/common/AdminNavTabs';
import {
  ChefHat,
  Clock,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Play,
  Check,
  Flame,
  QrCode,
  Layers,
  Search,
  Volume2,
  VolumeX,
  Eye,
  CheckCheck,
  UtensilsCrossed,
  X,
  CreditCard,
  Maximize,
  Minimize,
  History,
  Printer,
  Sparkles,
  Filter,
  AlertTriangle,
  Package,
} from 'lucide-react';

export const KitchenDashboard: React.FC = () => {
  const [ordersData, setOrdersData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('ALL');
  const [prepDietFilter, setPrepDietFilter] = useState<'ALL' | 'VEG' | 'NON_VEG'>('ALL');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [showPrepSummary, setShowPrepSummary] = useState(true);
  const [showRecentClaimed, setShowRecentClaimed] = useState(false);
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<any | null>(null);
  const [claimSuccessMessage, setClaimSuccessMessage] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'AUTO' | 'GRID' | 'KANBAN'>('AUTO');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showLowStockBanner, setShowLowStockBanner] = useState(true);
  const [currentTime, setCurrentTime] = useState(Date.now());

  const prevOrderCountRef = useRef<number>(0);

  // Update clock every 30s to keep elapsed wait time indicators accurate
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  // Web Audio chime for new incoming orders and claim actions
  const playAudioTone = useCallback((type: 'NEW_ORDER' | 'CLAIM_SUCCESS') => {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      if (type === 'NEW_ORDER') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
        osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12); // A5
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.45);
      } else {
        // High soft chime for successful dispense
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.08); // E5
        osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.16); // G5
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.35);
      }
    } catch (e) {
      console.warn('Audio tone skipped:', e);
    }
  }, [soundEnabled]);

  const fetchKitchenOrders = useCallback(async (isManual: boolean = false) => {
    if (isManual) setIsRefreshing(true);
    try {
      const res = await api.getStaffOrders();
      if (res.success && res.data) {
        setOrdersData(res.data);

        // Ring alert chime if new incoming orders increased
        const currentNewCount = res.data.newOrders?.length || 0;
        if (prevOrderCountRef.current > 0 && currentNewCount > prevOrderCountRef.current) {
          playAudioTone('NEW_ORDER');
        }
        prevOrderCountRef.current = currentNewCount;
      }
    } catch (err) {
      console.error('Failed to load kitchen orders:', err);
    } finally {
      setIsLoading(false);
      if (isManual) setIsRefreshing(false);
    }
  }, [playAudioTone]);

  useEffect(() => {
    fetchKitchenOrders();
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchKitchenOrders();
    }, 5000);
    return () => clearInterval(interval);
  }, [fetchKitchenOrders, autoRefresh]);

  // Keyboard shortcuts for kitchen operators (R = Refresh, S = Sound, F = Fullscreen)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is typing in search input
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        fetchKitchenOrders(true);
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        setSoundEnabled((prev) => !prev);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === 'Escape') {
        setSelectedOrderDetail(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [fetchKitchenOrders]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleStartPreparing = async (orderId: string) => {
    setActionLoadingId(orderId);
    try {
      await api.startPreparingOrder(orderId);
      await fetchKitchenOrders();
    } catch (err: any) {
      alert(err.message || 'Failed to update order status');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleMarkReady = async (orderId: string) => {
    setActionLoadingId(orderId);
    try {
      await api.markOrderReady(orderId);
      await fetchKitchenOrders();
    } catch (err: any) {
      alert(err.message || 'Failed to mark order ready');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDirectClaim = async (order: any) => {
    setActionLoadingId(order.id);
    try {
      const res = await api.claimToken(order.id, 'Kitchen-Counter-1');
      if (res.success) {
        playAudioTone('CLAIM_SUCCESS');
        setClaimSuccessMessage(`Token ${order.token} marked as CLAIMED ✓ (${order.studentName || 'Student'})`);
        setTimeout(() => setClaimSuccessMessage(null), 4500);
        await fetchKitchenOrders();
        if (selectedOrderDetail?.id === order.id) {
          setSelectedOrderDetail(null);
        }
      }
    } catch (err: any) {
      alert(err.message || 'Failed to claim order.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const newOrders: any[] = ordersData?.newOrders || [];
  const preparingOrders: any[] = ordersData?.preparingOrders || [];
  const readyOrders: any[] = ordersData?.readyOrders || [];
  const claimedOrders: any[] = ordersData?.claimedOrders || [];
  const pendingPaymentOrders: any[] = ordersData?.pendingPaymentOrders || [];
  const adminLowStockThreshold: number = Number(ordersData?.lowStockThreshold ?? 10);
  const lowStockItems: any[] = ordersData?.lowStockItems || [];

  const lowStockLookup = useMemo(() => {
    const byId = new Map<string, any>();
    const byName = new Map<string, any>();
    for (const item of lowStockItems) {
      if (item.id) byId.set(item.id, item);
      if (item.name) byName.set(String(item.name).toLowerCase(), item);
    }
    return { byId, byName };
  }, [lowStockItems]);

  // Feature flag check for Live Order Tracking
  const enableLiveOrderTracking: boolean = Boolean(
    ordersData?.features?.enableLiveOrderTracking ?? ordersData?.enableLiveOrderTracking ?? false
  );

  // Active cooking orders list (PLACED + PREPARING + READY)
  const allActiveCookingOrders = useMemo(() => {
    return [...newOrders, ...preparingOrders, ...readyOrders];
  }, [newOrders, preparingOrders, readyOrders]);

  // Aggregate item quantities for cumulative cooking batch summary
  const cumulativePrepSummary = useMemo(() => {
    const itemMap = new Map<string, { name: string; quantity: number; isVegetarian: boolean }>();

    for (const order of [...newOrders, ...preparingOrders]) {
      if (order.items && Array.isArray(order.items)) {
        for (const it of order.items) {
          const key = it.name || it.menuItemId || 'Item';
          const existing = itemMap.get(key);
          if (existing) {
            existing.quantity += it.quantity;
          } else {
            itemMap.set(key, {
              name: it.name || key,
              quantity: it.quantity,
              isVegetarian: it.isVegetarian ?? true,
            });
          }
        }
      }
    }

    let list = Array.from(itemMap.values()).sort((a, b) => b.quantity - a.quantity);
    if (prepDietFilter === 'VEG') {
      list = list.filter((i) => i.isVegetarian);
    } else if (prepDietFilter === 'NON_VEG') {
      list = list.filter((i) => !i.isVegetarian);
    }
    return list;
  }, [newOrders, preparingOrders, prepDietFilter]);

  // Filter helper for orders
  const filterOrders = (list: any[]) => {
    return list.filter((order) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        (order.token && order.token.toLowerCase().includes(q)) ||
        (order.orderNumber && order.orderNumber.toLowerCase().includes(q)) ||
        (order.studentName && order.studentName.toLowerCase().includes(q)) ||
        (order.itemsSummary && order.itemsSummary.toLowerCase().includes(q)) ||
        (order.items && order.items.some((it: any) => it.name?.toLowerCase().includes(q)));

      const matchesCat =
        selectedCategoryFilter === 'ALL' ||
        (order.tokenPrefix &&
          ((selectedCategoryFilter === 'LUNCH' && order.tokenPrefix === 'L') ||
            (selectedCategoryFilter === 'SNACKS' && order.tokenPrefix === 'S') ||
            (selectedCategoryFilter === 'BREAKFAST' && order.tokenPrefix === 'B') ||
            (selectedCategoryFilter === 'MEALS' && order.tokenPrefix === 'M')));

      return matchesSearch && matchesCat;
    });
  };

  const filteredNewOrders = useMemo(() => filterOrders(newOrders), [newOrders, searchQuery, selectedCategoryFilter]);
  const filteredPrepOrders = useMemo(() => filterOrders(preparingOrders), [preparingOrders, searchQuery, selectedCategoryFilter]);
  const filteredReadyOrders = useMemo(() => filterOrders(readyOrders), [readyOrders, searchQuery, selectedCategoryFilter]);
  const filteredAllActive = useMemo(() => filterOrders(allActiveCookingOrders), [allActiveCookingOrders, searchQuery, selectedCategoryFilter]);

  // Active view layout mode: If AUTO, use GRID for MVP (when live tracking is disabled) or KANBAN if enabled
  const effectiveViewMode = viewMode === 'AUTO' ? (enableLiveOrderTracking ? 'KANBAN' : 'GRID') : viewMode;

  // Helper for order wait time indicator
  const getOrderAgeBadge = (createdAt: string) => {
    const elapsedMinutes = Math.floor((currentTime - new Date(createdAt).getTime()) / 60000);
    if (elapsedMinutes < 4) {
      return (
        <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md flex items-center space-x-1">
          <Clock className="w-3 h-3 text-slate-400" />
          <span>{elapsedMinutes <= 0 ? 'Just now' : `${elapsedMinutes}m ago`}</span>
        </span>
      );
    } else if (elapsedMinutes < 10) {
      return (
        <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-md flex items-center space-x-1 border border-amber-200">
          <Clock className="w-3 h-3 text-amber-600" />
          <span>{elapsedMinutes}m waiting</span>
        </span>
      );
    } else {
      return (
        <span className="text-[10px] font-extrabold text-red-700 bg-red-100 px-2 py-0.5 rounded-md flex items-center space-x-1 border border-red-300 animate-pulse">
          <Flame className="w-3 h-3 text-red-600" />
          <span>{elapsedMinutes}m rush!</span>
        </span>
      );
    }
  };

  // Printable KOT / Kitchen Prep List handler
  const handlePrintKitchenSheet = () => {
    window.print();
  };

  return (
    <>
      <AdminNavTabs />
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 space-y-5">
        {/* Top Notification Toast */}
      {claimSuccessMessage && (
        <div className="p-3.5 bg-emerald-600 text-white rounded-2xl shadow-lg flex items-center justify-between transition-all">
          <div className="flex items-center space-x-2 font-bold text-sm">
            <CheckCircle2 className="w-5 h-5 text-emerald-200 shrink-0" />
            <span>{claimSuccessMessage}</span>
          </div>
          <button
            onClick={() => setClaimSuccessMessage(null)}
            className="p-1 rounded-lg hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Modern High-Contrast Kitchen Header */}
      <div className="bg-slate-900 text-white p-5 sm:p-6 rounded-3xl shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-5 border border-slate-800">
        <div className="flex items-center space-x-3.5">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-orange-600 flex items-center justify-center text-white shadow-lg shrink-0">
            <ChefHat className="w-6 h-6 sm:w-7 sm:h-7" />
          </div>
          <div>
            <div className="flex items-center space-x-2 flex-wrap">
              <h1 className="text-lg sm:text-2xl font-black tracking-tight">Kitchen Production Kanban</h1>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold text-[10px] uppercase tracking-wider border border-emerald-500/30">
                Live Kitchen
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Real-time paid order queue for food preparation and rapid counter dispensing
            </p>
          </div>
        </div>

        {/* Header Right Actions & KPIs */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Live Order KPI Badges */}
          <div className="flex items-center space-x-1.5 bg-slate-800/90 p-1.5 rounded-2xl border border-slate-700">
            <div className="px-3 py-1.5 rounded-xl bg-slate-900/80 text-center min-w-[50px]">
              <span className="text-[9px] text-slate-400 uppercase font-bold block">Active</span>
              <span className="text-sm sm:text-base font-black text-amber-400 font-mono">
                {allActiveCookingOrders.length}
              </span>
            </div>
            {enableLiveOrderTracking && (
              <>
                <div className="px-3 py-1.5 rounded-xl bg-slate-900/80 text-center min-w-[50px]">
                  <span className="text-[9px] text-slate-400 uppercase font-bold block">Cooking</span>
                  <span className="text-sm sm:text-base font-black text-blue-400 font-mono">
                    {preparingOrders.length}
                  </span>
                </div>
                <div className="px-3 py-1.5 rounded-xl bg-slate-900/80 text-center min-w-[50px]">
                  <span className="text-[9px] text-slate-400 uppercase font-bold block">Ready</span>
                  <span className="text-sm sm:text-base font-black text-emerald-400 font-mono">
                    {readyOrders.length}
                  </span>
                </div>
              </>
            )}
            <button
              type="button"
              onClick={() => setShowLowStockBanner((prev) => !prev)}
              className={`px-3 py-1.5 rounded-xl text-center min-w-[68px] transition cursor-pointer border ${
                lowStockItems.length > 0
                  ? 'bg-amber-500/20 border-amber-400/50 hover:bg-amber-500/30'
                  : 'bg-slate-900/80 border-slate-700/60 hover:bg-slate-800'
              }`}
              title={`Items below Admin Settings threshold (< ${adminLowStockThreshold} units)`}
            >
              <span className="text-[9px] text-slate-300 uppercase font-bold flex items-center justify-center gap-1">
                {lowStockItems.length > 0 && (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                )}
                <span>Low Stock</span>
              </span>
              <span
                className={`text-sm sm:text-base font-black font-mono ${
                  lowStockItems.length > 0 ? 'text-amber-300' : 'text-emerald-400'
                }`}
              >
                {lowStockItems.length}
              </span>
            </button>
          </div>

          {/* View Mode Switcher (Grid vs Kanban) */}
          <div className="flex items-center bg-slate-800 p-1 rounded-xl border border-slate-700 text-xs font-bold">
            <button
              onClick={() => setViewMode('GRID')}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                effectiveViewMode === 'GRID' ? 'bg-orange-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
              title="High-density ticket cards view"
            >
              Expediter Grid
            </button>
            <button
              onClick={() => setViewMode('KANBAN')}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                effectiveViewMode === 'KANBAN' ? 'bg-orange-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
              title="3-Column Kanban board view"
            >
              Kanban Board
            </button>
          </div>

          {/* Sound Toggle with Test Tone */}
          <button
            onClick={() => {
              setSoundEnabled(!soundEnabled);
              if (!soundEnabled) playAudioTone('NEW_ORDER');
            }}
            className={`p-2 rounded-xl border transition cursor-pointer ${
              soundEnabled
                ? 'bg-slate-800 border-slate-700 text-orange-400 hover:bg-slate-700'
                : 'bg-slate-800/50 border-slate-800 text-slate-500 hover:bg-slate-800'
            }`}
            title={soundEnabled ? 'Chime sound enabled (Click to mute)' : 'Sound muted (Click to enable)'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {/* Fullscreen Button */}
          <button
            onClick={toggleFullscreen}
            className="p-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-700 transition cursor-pointer hidden sm:block"
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen (F)'}
          >
            {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
          </button>

          {/* Auto-Refresh Toggle & Manual Refresh */}
          <div className="flex items-center space-x-1 bg-slate-800 p-1 rounded-xl border border-slate-700">
            <button
              onClick={() => setAutoRefresh(!autoRefresh)}
              className={`px-2 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                autoRefresh ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
              title="Toggle Auto-Refresh every 5s"
            >
              {autoRefresh ? '5s' : 'Paused'}
            </button>
            <button
              onClick={() => fetchKitchenOrders(true)}
              disabled={isRefreshing}
              className="p-1 rounded-lg hover:bg-slate-700 text-slate-300 transition cursor-pointer"
              title="Refresh Queue (Press R)"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing || isLoading ? 'animate-spin text-orange-400' : ''}`} />
            </button>
          </div>

          {/* Link to Counter Pickup */}
          <Link
            to="/staff/counter"
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center space-x-1.5 shadow-md transition"
          >
            <QrCode className="w-4 h-4" />
            <span>Counter Pickup</span>
          </Link>
        </div>
      </div>

      {/* Low-Stock Kitchen Alert Indicator Strip */}
      {lowStockItems.length > 0 && showLowStockBanner && (
        <div className="p-4 bg-amber-50 border-2 border-amber-300 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs text-amber-950 shadow-xs">
          <div className="flex items-start space-x-3">
            <div className="w-9 h-9 rounded-xl bg-amber-200 text-amber-900 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center flex-wrap gap-2">
                <span className="font-extrabold text-sm text-amber-950">
                  Low-Stock Kitchen Indicator: {lowStockItems.length} Item{lowStockItems.length === 1 ? '' : 's'} Below Threshold (&lt; {adminLowStockThreshold} units)
                </span>
                {lowStockItems.some((i) => i.availableQuantity <= 0) && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold">
                    {lowStockItems.filter((i) => i.availableQuantity <= 0).length} Out of Stock
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {lowStockItems.slice(0, 8).map((item) => (
                  <span
                    key={item.id}
                    className={`inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-lg font-bold border ${
                      item.availableQuantity <= 0
                        ? 'bg-rose-100 text-rose-800 border-rose-300'
                        : 'bg-white text-amber-900 border-amber-300'
                    }`}
                  >
                    <span>{item.name}</span>
                    <span className="font-mono text-[11px]">
                      ({item.availableQuantity <= 0 ? 'OUT' : `${item.availableQuantity} left`})
                    </span>
                  </span>
                ))}
                {lowStockItems.length > 8 && (
                  <span className="px-2 py-0.5 font-bold text-amber-800">
                    +{lowStockItems.length - 8} more
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-2 shrink-0 self-end lg:self-center">
            <Link
              to="/staff/inventory"
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center space-x-1.5 shadow-xs transition"
            >
              <Package className="w-3.5 h-3.5" />
              <span>Manage Stock &rarr;</span>
            </Link>
            <button
              type="button"
              onClick={() => setShowLowStockBanner(false)}
              className="p-1.5 rounded-lg text-amber-700 hover:bg-amber-200/60 cursor-pointer"
              title="Dismiss Low-Stock Indicator"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Cumulative Cooking Requirements / Kitchen Batch Preparation Summary */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            onClick={() => setShowPrepSummary(!showPrepSummary)}
            className="flex items-center space-x-2.5 text-left group cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-orange-100 text-orange-700 flex items-center justify-center font-bold shrink-0">
              <UtensilsCrossed className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2 flex-wrap">
                <h3 className="font-extrabold text-sm sm:text-base text-slate-900 group-hover:text-orange-600 transition">
                  Cumulative Item Preparation Summary (What to Cook Now)
                </h3>
                <span className="px-2 py-0.5 rounded-md bg-orange-100 text-orange-800 text-xs font-bold">
                  {cumulativePrepSummary.reduce((sum, it) => sum + it.quantity, 0)} Total Portions
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Aggregated quantities needed across all active cooking and incoming orders
              </p>
            </div>
          </button>

          {/* Diet filters & Print Button */}
          <div className="flex items-center space-x-2 self-end sm:self-center">
            {showPrepSummary && (
              <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl text-xs font-bold">
                <button
                  onClick={() => setPrepDietFilter('ALL')}
                  className={`px-2 py-1 rounded-lg transition cursor-pointer ${
                    prepDietFilter === 'ALL' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  All Items
                </button>
                <button
                  onClick={() => setPrepDietFilter('VEG')}
                  className={`px-2 py-1 rounded-lg transition cursor-pointer ${
                    prepDietFilter === 'VEG' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-500 hover:text-emerald-700'
                  }`}
                >
                  🌱 Pure Veg
                </button>
                <button
                  onClick={() => setPrepDietFilter('NON_VEG')}
                  className={`px-2 py-1 rounded-lg transition cursor-pointer ${
                    prepDietFilter === 'NON_VEG' ? 'bg-rose-700 text-white shadow-xs' : 'text-slate-500 hover:text-rose-700'
                  }`}
                >
                  🍗 Non-Veg
                </button>
              </div>
            )}

            <button
              onClick={handlePrintKitchenSheet}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center space-x-1 transition cursor-pointer"
              title="Print Kitchen Preparation Sheet"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => setShowPrepSummary(!showPrepSummary)}
              className="text-xs font-bold text-orange-600 hover:text-orange-700 cursor-pointer"
            >
              {showPrepSummary ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        {showPrepSummary && (
          <div className="pt-2 border-t border-slate-100">
            {cumulativePrepSummary.length === 0 ? (
              <div className="py-6 text-center space-y-1">
                <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto" />
                <p className="text-xs font-bold text-slate-700">All orders cooked or dispensed!</p>
                <p className="text-[11px] text-slate-400">No pending portions in queue right now.</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                {cumulativePrepSummary.map((item, idx) => {
                  const lowAlert = lowStockLookup.byName.get(item.name.toLowerCase());
                  return (
                    <div
                      key={`${item.name}-${idx}`}
                      className={`p-3 rounded-2xl border transition flex items-center justify-between space-x-2 shadow-xs group ${
                        lowAlert
                          ? lowAlert.availableQuantity <= 0
                            ? 'bg-rose-50/70 border-rose-300'
                            : 'bg-amber-50/70 border-amber-300'
                          : 'bg-slate-50 hover:bg-orange-50/70 border-slate-200/80'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-xs text-slate-900 block truncate" title={item.name}>
                          {item.name}
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                          <span className={`text-[10px] font-semibold flex items-center space-x-1 ${item.isVegetarian ? 'text-emerald-700' : 'text-rose-700'}`}>
                            <span>{item.isVegetarian ? '🌱 Veg' : '🍗 Non-Veg'}</span>
                          </span>
                          {lowAlert && (
                            <span
                              className={`text-[9px] font-extrabold px-1.5 py-0.2 rounded ${
                                lowAlert.availableQuantity <= 0
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-amber-200 text-amber-900'
                              }`}
                              title={`Remaining stock: ${lowAlert.availableQuantity} (below threshold ${adminLowStockThreshold})`}
                            >
                              {lowAlert.availableQuantity <= 0 ? 'OUT' : `${lowAlert.availableQuantity} left`}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="w-8 h-8 rounded-xl bg-orange-600 text-white font-mono font-black text-sm flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
                        {item.quantity}x
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Filter & Quick Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Token (e.g. L-001 or 1), Student Name, or Food Item..."
            className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-orange-500 transition font-medium"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Category Filters */}
        <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 sm:pb-0">
          {(['ALL', 'LUNCH', 'SNACKS', 'BREAKFAST', 'MEALS'] as const).map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                selectedCategoryFilter === cat
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
              }`}
            >
              {cat === 'ALL' ? 'All Tokens' : cat}
            </button>
          ))}
        </div>

        {/* Recent Claimed History Toggle */}
        <button
          onClick={() => setShowRecentClaimed(!showRecentClaimed)}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center space-x-1.5 cursor-pointer ${
            showRecentClaimed ? 'bg-emerald-700 text-white shadow-xs' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
          }`}
          title="Toggle Recently Dispensed Orders history drawer"
        >
          <History className="w-3.5 h-3.5" />
          <span>Recently Dispensed ({claimedOrders.length})</span>
        </button>
      </div>

      {/* Unpaid Counter Orders Banner (if any) */}
      {pendingPaymentOrders.length > 0 && (
        <div className="p-4 bg-amber-50 border-2 border-amber-300 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 rounded-xl bg-amber-200 text-amber-900 flex items-center justify-center font-bold shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <span className="font-bold text-sm block">
                {pendingPaymentOrders.length} Unpaid Pay-at-Counter Orders Waiting for Cashier
              </span>
              <span className="text-[11px] text-amber-800">
                Kitchen does not prepare unpaid orders until payment is confirmed by staff at the counter.
              </span>
            </div>
          </div>
          <Link
            to="/staff/payments"
            className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center space-x-1 shrink-0 shadow-xs"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Open Cashier Screen &rarr;</span>
          </Link>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW MODE 1: EXPEDITER TICKET GRID (OPTIMIZED FOR HIGH-VOLUME DISPENSING) */}
      {/* ========================================================================= */}
      {effectiveViewMode === 'GRID' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <span className="w-3 h-3 rounded-full bg-orange-500 ring-4 ring-orange-100" />
              <h2 className="font-extrabold text-base text-slate-900">
                Active Kitchen Production Queue ({filteredAllActive.length})
              </h2>
            </div>
            <span className="text-xs text-slate-500 font-medium">
              Click <strong>Dispense & Mark Claimed</strong> upon handing food to student
            </span>
          </div>

          {filteredAllActive.length === 0 ? (
            <div className="bg-white rounded-3xl p-16 text-center border border-slate-200 space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <ChefHat className="w-8 h-8" />
              </div>
              <h3 className="font-bold text-slate-700 text-base">Kitchen Queue is Empty</h3>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                {searchQuery || selectedCategoryFilter !== 'ALL'
                  ? 'No orders match your active filter criteria.'
                  : 'All placed orders have been dispensed and marked claimed. Great job!'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredAllActive.map((order: any) => (
                <div
                  key={order.id}
                  className="bg-white rounded-2xl p-4 border-2 border-orange-200/90 shadow-sm hover:shadow-md transition flex flex-col justify-between space-y-3 relative group"
                >
                  {/* Card Header: Token, Wait Time, Order # */}
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                        Pickup Token
                      </span>
                      <span className="text-3xl font-black text-orange-600 font-mono tracking-tight">
                        {order.token}
                      </span>
                    </div>
                    <div className="flex flex-col items-end space-y-1">
                      {getOrderAgeBadge(order.createdAt)}
                      <span className="text-[10px] text-slate-400 font-mono">
                        #{order.orderNumber}
                      </span>
                    </div>
                  </div>

                  {/* Customer Info & Item Details */}
                  <div className="text-xs space-y-2 flex-1">
                    <div className="flex items-center justify-between font-bold text-slate-800">
                      <span className="truncate" title={order.studentName}>{order.studentName}</span>
                      <button
                        onClick={() => setSelectedOrderDetail(order)}
                        className="text-[11px] text-slate-400 hover:text-blue-600 flex items-center space-x-1 cursor-pointer shrink-0"
                        title="View Full Order Details"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Details</span>
                      </button>
                    </div>

                    <div className="bg-slate-50 p-2.5 rounded-xl space-y-1.5 border border-slate-100">
                      {order.items?.map((it: any) => {
                        const lowAlert =
                          lowStockLookup.byId.get(it.menuItemId) ||
                          lowStockLookup.byName.get(String(it.name || '').toLowerCase());
                        return (
                          <div key={it.id} className="flex justify-between items-center gap-1.5 text-xs font-semibold text-slate-800">
                            <span className="flex items-center space-x-2 min-w-0">
                              <span className="w-5 h-5 rounded-md bg-orange-100 text-orange-800 font-mono text-[11px] font-black flex items-center justify-center shrink-0">
                                {it.quantity}x
                              </span>
                              <span className="truncate" title={it.name}>{it.name}</span>
                            </span>
                            {lowAlert && (
                              <span
                                className={`shrink-0 inline-flex items-center space-x-0.5 px-1.5 py-0.5 rounded text-[9px] font-extrabold ${
                                  lowAlert.availableQuantity <= 0
                                    ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                    : 'bg-amber-100 text-amber-800 border border-amber-200'
                                }`}
                                title={`Low stock warning: ${lowAlert.availableQuantity} left (threshold < ${adminLowStockThreshold})`}
                              >
                                <AlertTriangle className="w-2.5 h-2.5" />
                                <span>{lowAlert.availableQuantity <= 0 ? 'OUT' : `${lowAlert.availableQuantity} left`}</span>
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Actions Bar */}
                  <div className="pt-2 border-t border-slate-100 space-y-1.5">
                    {/* Primary Action: 1-Click Dispense / Hand Over */}
                    <button
                      onClick={() => handleDirectClaim(order)}
                      disabled={actionLoadingId === order.id}
                      className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs flex items-center justify-center space-x-1.5 shadow-xs transition cursor-pointer"
                    >
                      <CheckCheck className="w-4 h-4" />
                      <span>{actionLoadingId === order.id ? 'Updating...' : 'Dispense & Mark Claimed ✓'}</span>
                    </button>

                    <div className="flex items-center space-x-1.5">
                      {/* Gated: Start Preparing if Live Tracking is Enabled */}
                      {enableLiveOrderTracking && order.orderStatus === 'PLACED' && (
                        <button
                          onClick={() => handleStartPreparing(order.id)}
                          disabled={actionLoadingId === order.id}
                          className="flex-1 py-1.5 px-2 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 font-semibold text-[11px] flex items-center justify-center space-x-1 transition border border-slate-200 cursor-pointer"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>Start Cooking</span>
                        </button>
                      )}

                      <Link
                        to={`/staff/counter?token=${order.token}`}
                        className="w-full py-1.5 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[11px] flex items-center justify-center space-x-1 transition border border-slate-200"
                        title="Open Counter Verification Screen"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>Verify QR</span>
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW MODE 2: 3-COLUMN KANBAN BOARD */}
      {/* ========================================================================= */}
      {effectiveViewMode === 'KANBAN' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          
          {/* Column 1: PLACED INCOMING ORDERS */}
          <div className="bg-slate-100/90 rounded-3xl p-4 border border-slate-200 flex flex-col min-h-[550px] shadow-xs">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <span className="w-3 h-3 rounded-full bg-amber-500 ring-4 ring-amber-100" />
                <h2 className="font-extrabold text-sm text-slate-900">1. Incoming Orders</h2>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-900 font-mono font-bold text-xs">
                {filteredNewOrders.length}
              </span>
            </div>

            <div className="space-y-3 flex-1 overflow-y-auto pr-1">
              {filteredNewOrders.length === 0 ? (
                <div className="py-20 text-center space-y-2">
                  <UtensilsCrossed className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-xs text-slate-400 font-medium">No incoming orders right now</p>
                </div>
              ) : (
                filteredNewOrders.map((order: any) => (
                  <div
                    key={order.id}
                    className="bg-white rounded-2xl p-4 border-2 border-amber-200 shadow-sm hover:shadow-md transition space-y-3 relative group"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                          Pickup Token
                        </span>
                        <span className="text-2xl font-black text-orange-600 font-mono">
                          {order.token}
                        </span>
                      </div>
                      <div className="flex flex-col items-end space-y-1">
                        {getOrderAgeBadge(order.createdAt)}
                        <span className="text-[10px] text-slate-400 font-mono">
                          #{order.orderNumber}
                        </span>
                      </div>
                    </div>

                    <div className="text-xs space-y-1.5">
                      <div className="flex items-center justify-between font-bold text-slate-800">
                        <span className="truncate">{order.studentName}</span>
                        <button
                          onClick={() => setSelectedOrderDetail(order)}
                          className="text-[11px] text-slate-400 hover:text-blue-600 flex items-center space-x-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Details</span>
                        </button>
                      </div>

                      <div className="bg-slate-50 p-2.5 rounded-xl space-y-1.5 border border-slate-100">
                        {order.items?.map((it: any) => {
                          const lowAlert =
                            lowStockLookup.byId.get(it.menuItemId) ||
                            lowStockLookup.byName.get(String(it.name || '').toLowerCase());
                          return (
                            <div key={it.id} className="flex justify-between items-center gap-1.5 text-xs font-semibold text-slate-800">
                              <span className="flex items-center space-x-2 min-w-0">
                                <span className="w-5 h-5 rounded-md bg-orange-100 text-orange-800 font-mono text-[11px] font-black flex items-center justify-center shrink-0">
                                  {it.quantity}x
                                </span>
                                <span className="truncate">{it.name}</span>
                              </span>
                              {lowAlert && (
                                <span
                                  className={`shrink-0 inline-flex items-center space-x-0.5 px-1.5 py-0.5 rounded text-[9px] font-extrabold ${
                                    lowAlert.availableQuantity <= 0
                                      ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                      : 'bg-amber-100 text-amber-800 border border-amber-200'
                                  }`}
                                >
                                  <AlertTriangle className="w-2.5 h-2.5" />
                                  <span>{lowAlert.availableQuantity <= 0 ? 'OUT' : `${lowAlert.availableQuantity} left`}</span>
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 space-y-1.5">
                      <button
                        onClick={() => handleDirectClaim(order)}
                        disabled={actionLoadingId === order.id}
                        className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs flex items-center justify-center space-x-1.5 shadow-xs transition cursor-pointer"
                      >
                        <CheckCheck className="w-4 h-4" />
                        <span>{actionLoadingId === order.id ? 'Updating...' : 'Dispense & Mark Claimed ✓'}</span>
                      </button>

                      <div className="flex items-center space-x-1.5">
                        {enableLiveOrderTracking && (
                          <button
                            onClick={() => handleStartPreparing(order.id)}
                            disabled={actionLoadingId === order.id}
                            className="flex-1 py-1.5 px-2 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 font-semibold text-[11px] flex items-center justify-center space-x-1 transition border border-slate-200 cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Start Preparing</span>
                          </button>
                        )}

                        <Link
                          to={`/staff/counter?token=${order.token}`}
                          className={`${enableLiveOrderTracking ? 'py-1.5 px-2.5' : 'w-full py-1.5 px-3'} rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[11px] flex items-center justify-center space-x-1 transition border border-slate-200`}
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>QR</span>
                        </Link>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Column 2: IN COOKING & PREPARATION */}
          <div className="bg-slate-100/90 rounded-3xl p-4 border border-slate-200 flex flex-col min-h-[550px] shadow-xs">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <span className="w-3 h-3 rounded-full bg-blue-500 animate-pulse ring-4 ring-blue-100" />
                <h2 className="font-extrabold text-sm text-slate-900">2. In Cooking & Prep</h2>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-blue-200 text-blue-900 font-mono font-bold text-xs">
                {filteredPrepOrders.length}
              </span>
            </div>

            <div className="space-y-3 flex-1 overflow-y-auto pr-1">
              {filteredPrepOrders.length === 0 ? (
                <div className="py-20 text-center space-y-2">
                  <Flame className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-xs text-slate-400 font-medium">No orders in cooking right now</p>
                </div>
              ) : (
                filteredPrepOrders.map((order: any) => (
                  <div
                    key={order.id}
                    className="bg-white rounded-2xl p-4 border-2 border-blue-200 shadow-sm hover:shadow-md transition space-y-3 relative"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                          Pickup Token
                        </span>
                        <span className="text-2xl font-black text-blue-600 font-mono">
                          {order.token}
                        </span>
                      </div>
                      <div className="flex flex-col items-end space-y-1">
                        {getOrderAgeBadge(order.createdAt)}
                        <span className="text-[10px] text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200 font-bold">
                          Cooking
                        </span>
                      </div>
                    </div>

                    <div className="text-xs space-y-1.5">
                      <div className="flex items-center justify-between font-bold text-slate-800">
                        <span>{order.studentName}</span>
                        <button
                          onClick={() => setSelectedOrderDetail(order)}
                          className="text-[11px] text-slate-400 hover:text-blue-600 flex items-center space-x-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Details</span>
                        </button>
                      </div>

                      <div className="bg-blue-50/40 p-2.5 rounded-xl space-y-1.5 border border-blue-100">
                        {order.items?.map((it: any) => {
                          const lowAlert =
                            lowStockLookup.byId.get(it.menuItemId) ||
                            lowStockLookup.byName.get(String(it.name || '').toLowerCase());
                          return (
                            <div key={it.id} className="flex justify-between items-center gap-1.5 text-xs font-semibold text-slate-800">
                              <span className="flex items-center space-x-2 min-w-0">
                                <span className="w-5 h-5 rounded-md bg-blue-100 text-blue-800 font-mono text-[11px] font-black flex items-center justify-center shrink-0">
                                  {it.quantity}x
                                </span>
                                <span className="truncate">{it.name}</span>
                              </span>
                              {lowAlert && (
                                <span
                                  className={`shrink-0 inline-flex items-center space-x-0.5 px-1.5 py-0.5 rounded text-[9px] font-extrabold ${
                                    lowAlert.availableQuantity <= 0
                                      ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                      : 'bg-amber-100 text-amber-800 border border-amber-200'
                                  }`}
                                >
                                  <AlertTriangle className="w-2.5 h-2.5" />
                                  <span>{lowAlert.availableQuantity <= 0 ? 'OUT' : `${lowAlert.availableQuantity} left`}</span>
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 space-y-1.5">
                      <button
                        onClick={() => handleDirectClaim(order)}
                        disabled={actionLoadingId === order.id}
                        className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs flex items-center justify-center space-x-1.5 shadow-xs transition cursor-pointer"
                      >
                        <CheckCheck className="w-4 h-4" />
                        <span>{actionLoadingId === order.id ? 'Updating...' : 'Dispense & Mark Claimed ✓'}</span>
                      </button>

                      {enableLiveOrderTracking && (
                        <button
                          onClick={() => handleMarkReady(order.id)}
                          disabled={actionLoadingId === order.id}
                          className="w-full py-1.5 px-2 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 font-semibold text-[11px] flex items-center justify-center space-x-1 transition border border-slate-200 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>Mark Ready</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Column 3: READY / DISPENSE AT COUNTER */}
          <div className="bg-slate-100/90 rounded-3xl p-4 border border-slate-200 flex flex-col min-h-[550px] shadow-xs">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <span className="w-3 h-3 rounded-full bg-emerald-500 ring-4 ring-emerald-100" />
                <h2 className="font-extrabold text-sm text-slate-900">3. Dispense at Counter</h2>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-200 text-emerald-900 font-mono font-bold text-xs">
                {filteredReadyOrders.length}
              </span>
            </div>

            <div className="space-y-3 flex-1 overflow-y-auto pr-1">
              {filteredReadyOrders.length === 0 ? (
                <div className="py-20 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-xs text-slate-400 font-medium">No prepared orders waiting at counter</p>
                </div>
              ) : (
                filteredReadyOrders.map((order: any) => (
                  <div
                    key={order.id}
                    className="bg-white rounded-2xl p-4 border-2 border-emerald-200 shadow-sm hover:shadow-md transition space-y-3 relative"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                          Pickup Token
                        </span>
                        <span className="text-2xl font-black text-emerald-600 font-mono">
                          {order.token}
                        </span>
                      </div>
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                        Ready for Student
                      </span>
                    </div>

                    <div className="text-xs space-y-1.5">
                      <div className="flex items-center justify-between font-bold text-slate-800">
                        <span>{order.studentName}</span>
                        <button
                          onClick={() => setSelectedOrderDetail(order)}
                          className="text-[11px] text-slate-400 hover:text-blue-600 flex items-center space-x-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Details</span>
                        </button>
                      </div>

                      <div className="bg-emerald-50/40 p-2.5 rounded-xl space-y-1.5 border border-emerald-100">
                        {order.items?.map((it: any) => (
                          <div key={it.id} className="flex justify-between items-center text-xs font-semibold text-slate-800">
                            <span className="flex items-center space-x-2">
                              <span className="w-5 h-5 rounded-md bg-emerald-100 text-emerald-800 font-mono text-[11px] font-black flex items-center justify-center">
                                {it.quantity}x
                              </span>
                              <span>{it.name}</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 space-y-1.5">
                      <button
                        onClick={() => handleDirectClaim(order)}
                        disabled={actionLoadingId === order.id}
                        className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs flex items-center justify-center space-x-1.5 shadow-xs transition cursor-pointer"
                      >
                        <CheckCheck className="w-4 h-4" />
                        <span>{actionLoadingId === order.id ? 'Updating...' : 'Dispense & Mark Claimed ✓'}</span>
                      </button>

                      <Link
                        to={`/staff/counter?token=${order.token}`}
                        className="w-full py-1.5 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[11px] flex items-center justify-center space-x-1 transition border border-slate-200"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>Scan Student QR at Pickup</span>
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* RECENTLY DISPENSED (CLAIMED) ORDERS AUDIT DRAWER */}
      {/* ========================================================================= */}
      {showRecentClaimed && (
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                <History className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-slate-900">
                  Recently Dispensed & Claimed Orders ({claimedOrders.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Verification log of food tokens handed over to students today
                </p>
              </div>
            </div>
            <button
              onClick={() => setShowRecentClaimed(false)}
              className="text-xs font-bold text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              Close Drawer
            </button>
          </div>

          <div className="pt-2 border-t border-slate-100">
            {claimedOrders.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                No orders have been dispensed yet today.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 max-h-72 overflow-y-auto pr-1">
                {claimedOrders.slice(0, 16).map((order: any) => (
                  <div
                    key={order.id}
                    className="p-3 bg-emerald-50/50 rounded-2xl border border-emerald-200/80 space-y-1.5 text-xs"
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-mono font-black text-emerald-800 text-base">{order.token}</span>
                      <span className="text-[10px] text-slate-400 font-mono">#{order.orderNumber}</span>
                    </div>
                    <div className="font-bold text-slate-800 truncate">{order.studentName}</div>
                    <div className="text-[11px] text-slate-600 truncate">
                      {order.itemsSummary || order.items?.map((i: any) => `${i.quantity}x ${i.name}`).join(', ')}
                    </div>
                    <div className="text-[10px] text-emerald-700 font-semibold flex items-center space-x-1 pt-1 border-t border-emerald-100">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Dispensed</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Detailed Order Quick-View Modal */}
      {selectedOrderDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-slate-200 space-y-5 relative">
            <button
              onClick={() => setSelectedOrderDetail(null)}
              className="absolute top-4 right-4 p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Pickup Token
              </span>
              <span className="text-3xl font-black text-orange-600 font-mono">
                {selectedOrderDetail.token}
              </span>
              <p className="text-xs text-slate-500 mt-0.5">
                Order #{selectedOrderDetail.orderNumber} • Placed at{' '}
                {new Date(selectedOrderDetail.createdAt).toLocaleTimeString()}
              </p>
            </div>

            {/* Student Info */}
            <div className="p-3.5 bg-slate-50 rounded-2xl space-y-1 text-xs border border-slate-100">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Student Customer
              </span>
              <div className="font-bold text-slate-900 text-sm">
                {selectedOrderDetail.studentName}
              </div>
              <div className="text-slate-500">
                Payment: <span className="font-bold text-emerald-600">PAID (₹{selectedOrderDetail.total})</span>
              </div>
            </div>

            {/* Items Breakdown */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-slate-800 block">Ordered Food Items:</span>
              <div className="bg-slate-50 rounded-2xl p-3 divide-y divide-slate-200/60 border border-slate-200/60 text-xs">
                {selectedOrderDetail.items?.map((it: any) => (
                  <div key={it.id} className="py-2 first:pt-0 last:pb-0 flex justify-between items-center">
                    <span className="font-medium text-slate-800">
                      <span className="font-bold text-orange-600 font-mono mr-1.5">{it.quantity}x</span>
                      {it.name}
                    </span>
                    <span className="font-mono font-bold text-slate-700">₹{it.subtotal || it.unitPrice * it.quantity}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Actions in Modal */}
            <div className="pt-2 space-y-2">
              <div className="flex items-center space-x-3">
                <button
                  onClick={() => handleDirectClaim(selectedOrderDetail)}
                  className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center space-x-1.5 shadow-md transition cursor-pointer"
                >
                  <CheckCheck className="w-4 h-4" />
                  <span>Dispense & Mark Claimed</span>
                </button>

                <Link
                  to={`/staff/counter?token=${selectedOrderDetail.token}`}
                  className="px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center space-x-1.5 transition"
                >
                  <QrCode className="w-4 h-4" />
                  <span>QR</span>
                </Link>
              </div>

              {enableLiveOrderTracking && selectedOrderDetail.orderStatus === 'PLACED' && (
                <button
                  onClick={() => {
                    handleStartPreparing(selectedOrderDetail.id);
                    setSelectedOrderDetail(null);
                  }}
                  className="w-full py-2.5 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold text-xs flex items-center justify-center space-x-1.5 transition border border-blue-200 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Start Preparing</span>
                </button>
              )}

              {enableLiveOrderTracking && selectedOrderDetail.orderStatus === 'PREPARING' && (
                <button
                  onClick={() => {
                    handleMarkReady(selectedOrderDetail.id);
                    setSelectedOrderDetail(null);
                  }}
                  className="w-full py-2.5 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold text-xs flex items-center justify-center space-x-1.5 transition border border-emerald-200 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Mark Ready</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      </div>
    </>
  );
};

