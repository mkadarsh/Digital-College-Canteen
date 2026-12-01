import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { api } from '../../api/client';
import {
  ChefHat,
  QrCode,
  Building2,
  Package,
  Tv,
  Clock,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  BellRing,
  RefreshCw,
  ArrowRight,
  TrendingUp,
  ShoppingBag,
  Store,
  DollarSign,
  Utensils,
  Sparkles,
  Sliders,
  Plus,
  Check,
} from 'lucide-react';
import { QRScannerModal } from '../../components/common/QRScannerModal';

export const StaffDashboard: React.FC = () => {
  const { user, isLoading: authLoading } = useAuth();
  const { notifications, markAsRead, markAllAsRead, fetchNotifications } = useNotifications();
  const [orders, setOrders] = useState<any[]>([]);
  const [lowStockItems, setLowStockItems] = useState<any[]>([]);
  const [lowStockThreshold, setLowStockThreshold] = useState<number>(10);
  const [thresholdInput, setThresholdInput] = useState<number>(10);
  const [isSavingThreshold, setIsSavingThreshold] = useState(false);
  const [isEditingThreshold, setIsEditingThreshold] = useState(false);
  const [restockingItemId, setRestockingItemId] = useState<string | null>(null);
  const [alertFeedback, setAlertFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  const loadData = useCallback(async (signal?: AbortSignal) => {
    if (authLoading || !user) return;
    setIsRefreshing(true);
    try {
      const res = await api.getStaffOrders(signal);
      if (signal?.aborted) return;
      if (res.success) {
        const orderList = (res as any).orders || res.data?.all || (Array.isArray(res.data) ? res.data : []);
        setOrders(orderList);
        if (Array.isArray(res.data?.lowStockItems)) {
          setLowStockItems(res.data.lowStockItems);
        }
        if (typeof res.data?.lowStockThreshold === 'number') {
          setLowStockThreshold(res.data.lowStockThreshold);
          setThresholdInput((prev) => (isEditingThreshold ? prev : res.data.lowStockThreshold));
        }
        setError(null);
      }
    } catch (err: any) {
      if (signal?.aborted || err?.code === 'ABORTED' || err?.name === 'AbortError') return;
      console.warn('Staff orders sync warning:', err?.message || err);
      setError(err?.message || 'Could not load staff operations data.');
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [authLoading, user, isEditingThreshold]);

  const handleSaveThreshold = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = Math.max(1, Math.min(500, Math.round(Number(thresholdInput) || 10)));
    setIsSavingThreshold(true);
    setAlertFeedback(null);
    try {
      const res = await api.updateStaffLowStockThreshold(clean);
      if (res.success) {
        setLowStockThreshold(res.data.threshold);
        setThresholdInput(res.data.threshold);
        setIsEditingThreshold(false);
        setAlertFeedback({ type: 'success', text: res.message });
        await Promise.all([loadData(), fetchNotifications()]);
      }
    } catch (err: any) {
      setAlertFeedback({ type: 'error', text: err?.message || 'Failed to update threshold.' });
    } finally {
      setIsSavingThreshold(false);
    }
  };

  const handleQuickRestock = async (item: any) => {
    setRestockingItemId(item.id);
    setAlertFeedback(null);
    try {
      const res = await api.adjustStaffInventory({
        menuItemId: item.id,
        delta: 10,
        reason: 'Quick +10 restock from Staff Dashboard low-stock alert',
      });
      if (res.success) {
        setAlertFeedback({
          type: 'success',
          text: res.message || `Added +10 units to "${item.name}".`,
        });
        await Promise.all([loadData(), fetchNotifications()]);
      }
    } catch (err: any) {
      setAlertFeedback({ type: 'error', text: err?.message || `Failed to restock ${item.name}.` });
    } finally {
      setRestockingItemId(null);
    }
  };

  const inventoryNotifications = notifications.filter(
    (n) => n.type === 'LOW_STOCK' || n.type === 'OUT_OF_STOCK'
  );
  const unreadInventoryAlerts = inventoryNotifications.filter((n) => !n.isRead);

  useEffect(() => {
    if (authLoading || !user) return;
    const controller = new AbortController();
    loadData(controller.signal);
    const interval = setInterval(() => loadData(controller.signal), 15000);
    return () => {
      controller.abort();
      clearInterval(interval);
    };
  }, [authLoading, user, loadData]);

  // Metrics calculation
  const pendingCashOrders = orders.filter((o) => o.paymentStatus === 'PENDING');
  const placedOrders = orders.filter((o) => o.orderStatus === 'PLACED');
  const preparingOrders = orders.filter((o) => o.orderStatus === 'PREPARING');
  const readyOrders = orders.filter((o) => o.orderStatus === 'READY_FOR_PICKUP');
  const claimedOrders = orders.filter((o) => o.orderStatus === 'CLAIMED');

  const operationsModules = [
    {
      title: 'Kitchen Kanban',
      description: 'Active cooking queue, prep timers, item category tickets, and audio chimes.',
      to: '/staff/kitchen',
      icon: ChefHat,
      badge: `${preparingOrders.length} Cooking`,
      color: 'bg-blue-600',
      badgeColor: 'bg-blue-100 text-blue-800',
    },
    {
      title: 'Counter Pickup',
      description: 'Verify digital QR tokens, call student names, and dispense ready meals.',
      to: '/staff/counter',
      icon: QrCode,
      badge: `${readyOrders.length} Ready`,
      color: 'bg-cyan-600',
      badgeColor: 'bg-cyan-100 text-cyan-800',
    },
    {
      title: 'Staff QR Scanner',
      description: 'Dedicated camera scanner with live order validation & instant success/error toasts.',
      to: '/staff/scanner',
      icon: QrCode,
      badge: 'Camera Verify',
      color: 'bg-indigo-600',
      badgeColor: 'bg-indigo-100 text-indigo-800',
    },
    {
      title: 'Counter POS Terminal',
      description: 'Fast-tap walk-in order terminal for Cash & Counter UPI with instant thermal slip.',
      to: '/staff/pos',
      icon: Store,
      badge: 'Walk-In POS',
      color: 'bg-orange-600',
      badgeColor: 'bg-orange-100 text-orange-800',
    },
    {
      title: 'Cashier & POS Payments',
      description: 'Confirm Pay-at-Counter cash, register walk-in offline orders, and view drawer cash.',
      to: '/staff/payments',
      icon: Building2,
      badge: `${pendingCashOrders.length} Cash Pending`,
      color: 'bg-amber-600',
      badgeColor: 'bg-amber-100 text-amber-800',
    },
    {
      title: 'Stock & Inventory',
      description: 'Emergency out-of-stock toggles, low stock indicators, and restock counts.',
      to: '/staff/inventory',
      icon: Package,
      badge: lowStockItems.length > 0 ? `${lowStockItems.length} Low Stock` : 'Live Stock',
      color: lowStockItems.length > 0 ? 'bg-amber-600' : 'bg-emerald-600',
      badgeColor:
        lowStockItems.length > 0
          ? 'bg-rose-100 text-rose-800'
          : 'bg-emerald-100 text-emerald-800',
    },
    {
      title: 'TV Token Board',
      description: 'Full-screen public kiosk display with voice calling and ready tokens.',
      to: '/counter/display',
      icon: Tv,
      badge: 'Public Display',
      color: 'bg-purple-600',
      badgeColor: 'bg-purple-100 text-purple-800',
      external: true,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 pb-16">
      {/* Top Header */}
      <div className="bg-white border-b border-slate-200 sticky top-16 z-20 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center space-x-3">
              <div className="w-12 h-12 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
                <ChefHat className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <h1 className="text-xl font-bold text-slate-900 tracking-tight">Staff Operations Hub</h1>
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                    Role: STAFF
                  </span>
                </div>
                <p className="text-xs text-slate-500 flex items-center space-x-2 mt-0.5">
                  <span>Signed in: <strong className="text-slate-700">{user?.name}</strong> ({user?.email})</span>
                  {user?.foodOutletId && (
                    <>
                      <span>•</span>
                      <span>Assigned Outlet: <strong className="text-slate-700">{user.foodOutletId}</strong></span>
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-2.5">
              <Link
                to="/staff/pos"
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center space-x-1.5 shadow-xs transition"
              >
                <Store className="w-4 h-4 text-orange-400" />
                <span>Open Counter POS</span>
              </Link>

              <button
                type="button"
                onClick={() => setIsScannerOpen(true)}
                className="px-3.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold flex items-center space-x-1.5 shadow-xs transition cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                <span>Scan Token QR</span>
              </button>

              <button
                type="button"
                onClick={() => loadData()}
                disabled={isRefreshing}
                className="px-3.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center space-x-1.5 transition cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>Sync Live Queue</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6 space-y-6">
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 text-xs font-medium flex items-center justify-between gap-3">
            <div className="flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => loadData()}
              disabled={isRefreshing}
              className="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 font-semibold shrink-0 transition cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Live Operational KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Link
            to="/staff/payments"
            className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs hover:border-amber-300 hover:shadow-md transition block"
          >
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-xs font-semibold">Pending Cash</span>
              <DollarSign className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-extrabold text-amber-600">{pendingCashOrders.length}</div>
            <div className="text-[11px] text-slate-400 mt-1">Awaiting counter cashier</div>
          </Link>

          <Link
            to="/staff/kitchen"
            className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs hover:border-blue-300 hover:shadow-md transition block"
          >
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-xs font-semibold">Kitchen Queue</span>
              <ChefHat className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-2xl font-extrabold text-blue-600">
              {placedOrders.length + preparingOrders.length}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              {placedOrders.length} placed • {preparingOrders.length} in-prep
            </div>
          </Link>

          <Link
            to="/staff/counter"
            className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs hover:border-cyan-300 hover:shadow-md transition block"
          >
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-xs font-semibold">Ready at Counter</span>
              <QrCode className="w-4 h-4 text-cyan-600" />
            </div>
            <div className="text-2xl font-extrabold text-cyan-600">{readyOrders.length}</div>
            <div className="text-[11px] text-slate-400 mt-1">Awaiting student pickup</div>
          </Link>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-xs font-semibold">Claimed Today</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-extrabold text-emerald-600">{claimedOrders.length}</div>
            <div className="text-[11px] text-slate-400 mt-1">Successfully fulfilled</div>
          </div>
        </div>

        {/* Automated Low-Stock Notification & Alert Center */}
        <div
          className={`rounded-2xl border p-5 space-y-4 transition ${
            lowStockItems.length > 0 || unreadInventoryAlerts.length > 0
              ? 'bg-amber-50/80 border-amber-300 shadow-xs'
              : 'bg-white border-slate-200 shadow-xs'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start space-x-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  lowStockItems.some((i) => i.availableQuantity <= 0)
                    ? 'bg-rose-600 text-white'
                    : lowStockItems.length > 0 || unreadInventoryAlerts.length > 0
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                {lowStockItems.length > 0 || unreadInventoryAlerts.length > 0 ? (
                  <BellRing className="w-5 h-5" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
              </div>
              <div>
                <div className="flex items-center flex-wrap gap-2">
                  <h2 className="text-sm font-extrabold text-slate-900">
                    Automated Inventory Alert Center
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-900 text-white font-mono">
                    Threshold: &lt; {lowStockThreshold} units
                  </span>
                  {unreadInventoryAlerts.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-600 text-white">
                      {unreadInventoryAlerts.length} Unread Alert{unreadInventoryAlerts.length === 1 ? '' : 's'}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  {lowStockItems.length > 0
                    ? `${lowStockItems.length} menu item${lowStockItems.length === 1 ? '' : 's'} currently below the ${lowStockThreshold}-unit alert threshold.`
                    : `All active menu items are stocked at or above ${lowStockThreshold} units.`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isEditingThreshold ? (
                <form onSubmit={handleSaveThreshold} className="flex items-center gap-1.5 bg-white border border-amber-300 rounded-xl p-1">
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={thresholdInput}
                    onChange={(e) => setThresholdInput(Number(e.target.value))}
                    className="w-20 px-2 py-1 text-xs font-mono font-bold text-slate-900 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                    aria-label="Low-stock threshold units"
                  />
                  <button
                    type="submit"
                    disabled={isSavingThreshold}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {isSavingThreshold ? 'Saving...' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingThreshold(false);
                      setThresholdInput(lowStockThreshold);
                    }}
                    className="px-2 py-1 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setThresholdInput(lowStockThreshold);
                    setIsEditingThreshold(true);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Sliders className="w-3.5 h-3.5 text-amber-600" />
                  <span>Configure Threshold</span>
                </button>
              )}

              {unreadInventoryAlerts.length > 0 && (
                <button
                  type="button"
                  onClick={() => markAllAsRead()}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Acknowledge Alerts</span>
                </button>
              )}

              <Link
                to="/staff/inventory"
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1"
              >
                <span>Open Inventory</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {alertFeedback && (
            <div
              className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between ${
                alertFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <span>{alertFeedback.text}</span>
              <button
                type="button"
                onClick={() => setAlertFeedback(null)}
                className="text-slate-500 hover:text-slate-800 font-bold ml-3 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {lowStockItems.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {lowStockItems.slice(0, 6).map((item) => {
                const isOut = item.availableQuantity <= 0;
                return (
                  <div
                    key={item.id}
                    className={`p-3 rounded-xl border bg-white flex items-center justify-between gap-2 ${
                      isOut ? 'border-rose-300' : 'border-amber-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <AlertTriangle
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isOut ? 'text-rose-600' : 'text-amber-600'
                          }`}
                        />
                        <span className="font-bold text-xs text-slate-900 truncate">
                          {item.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-[11px]">
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono font-extrabold ${
                            isOut
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {isOut ? 'OUT OF STOCK' : `${item.availableQuantity} left`}
                        </span>
                        <span className="text-slate-500 truncate">{item.categoryName}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleQuickRestock(item)}
                      disabled={restockingItemId === item.id}
                      className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                      title="Quickly add 10 units"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{restockingItemId === item.id ? '...' : '10'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {inventoryNotifications.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-amber-200/70">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Recent Automated Threshold Notifications
              </p>
              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {inventoryNotifications.slice(0, 6).map((notif) => (
                  <div
                    key={notif.id}
                    className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-3 ${
                      !notif.isRead
                        ? notif.type === 'OUT_OF_STOCK'
                          ? 'bg-rose-50 border-rose-300 text-rose-950'
                          : 'bg-white border-amber-300 text-slate-900 shadow-2xs'
                        : 'bg-white/60 border-slate-200 text-slate-500'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {!notif.isRead && (
                          <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0" />
                        )}
                        <span className="font-bold">{notif.title}</span>
                        <span className="text-[10px] text-slate-400">
                          {new Date(notif.createdAt).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: true,
                          })}
                        </span>
                      </div>
                      <p className="text-[11px] mt-0.5 truncate">{notif.message}</p>
                    </div>
                    {!notif.isRead && (
                      <button
                        type="button"
                        onClick={() => markAsRead(notif.id)}
                        className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold shrink-0 cursor-pointer"
                      >
                        Mark Read
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Operational Modules Launchpad */}
        <div>
          <h2 className="text-sm font-bold text-slate-900 mb-3 flex items-center space-x-2">
            <Sparkles className="w-4 h-4 text-blue-600" />
            <span>Operational Portals</span>
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {operationsModules.map((mod) => {
              const Icon = mod.icon;
              return (
                <Link
                  key={mod.title}
                  to={mod.to}
                  target={mod.external ? '_blank' : undefined}
                  className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs hover:border-blue-400 hover:shadow-md transition flex flex-col justify-between group"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className={`w-10 h-10 rounded-xl ${mod.color} text-white flex items-center justify-center shadow-xs`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${mod.badgeColor}`}>
                        {mod.badge}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition flex items-center space-x-1">
                        <span>{mod.title}</span>
                        <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transform group-hover:translate-x-1 transition" />
                      </h3>
                      <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                        {mod.description}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-blue-600">
                    <span>Open Module</span>
                    <span className="text-slate-400 text-[11px]">Click to launch →</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Live Active Orders Preview */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
              <ShoppingBag className="w-4 h-4 text-blue-600" />
              <span>Active Orders In Kitchen Queue</span>
            </h2>

            <Link
              to="/staff/kitchen"
              className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center space-x-1"
            >
              <span>View Full Kitchen Kanban</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {isLoading ? (
            <div className="py-8 text-center text-xs text-slate-400">Loading orders...</div>
          ) : orders.filter((o) => ['PLACED', 'PREPARING', 'READY_FOR_PICKUP'].includes(o.orderStatus)).length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Kitchen queue is currently empty. Ready for new student orders!
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5">Token</th>
                    <th className="px-3 py-2.5">Order #</th>
                    <th className="px-3 py-2.5">Student</th>
                    <th className="px-3 py-2.5">Items</th>
                    <th className="px-3 py-2.5">Amount</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Quick Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders
                    .filter((o) => ['PLACED', 'PREPARING', 'READY_FOR_PICKUP'].includes(o.orderStatus))
                    .slice(0, 6)
                    .map((o) => (
                      <tr key={o.id} className="hover:bg-slate-50/80 transition">
                        <td className="px-3 py-2.5">
                          <span className="px-2 py-0.5 rounded font-extrabold text-xs bg-indigo-100 text-indigo-800">
                            {o.token || 'Pending'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-bold text-slate-900">{o.orderNumber}</td>
                        <td className="px-3 py-2.5 text-slate-700">{o.studentName || 'Student'}</td>
                        <td className="px-3 py-2.5 text-slate-600 max-w-xs truncate">{o.itemsSummary}</td>
                        <td className="px-3 py-2.5 font-bold text-slate-900">₹{o.total}</td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                              o.orderStatus === 'PLACED'
                                ? 'bg-blue-100 text-blue-700'
                                : o.orderStatus === 'PREPARING'
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {o.orderStatus}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <Link
                            to="/staff/kitchen"
                            className="px-2.5 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 text-[11px] font-bold inline-block"
                          >
                            Manage →
                          </Link>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <QRScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onVerified={() => loadData()}
      />
    </div>
  );
};
