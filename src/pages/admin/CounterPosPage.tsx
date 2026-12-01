import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useTenant } from '../../context/TenantContext';
import { AdminNavTabs } from '../../components/common/AdminNavTabs';
import { MenuItem, Category, CanteenStatus } from '../../types';
import {
  QueuedPosOrder,
  discardQueuedPosOrder,
  enqueuePosOfflineOrder,
  getOfflineReservedQuantities,
  isPosConnectivityError,
  loadPosCatalogCache,
  recoverStuckSyncingOrders,
  retryQueuedPosOrder,
  savePosCatalogCache,
  syncPosOfflineQueue,
} from '../../utils/posOfflineQueue';
import {
  PosReceiptData,
  PosThermalReceipt,
  ThermalPaperWidth,
} from '../../components/pos/PosThermalReceipt';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Lock,
  Unlock,
  AlertTriangle,
  CheckCircle2,
  Printer,
  RotateCcw,
  Banknote,
  Smartphone,
  QrCode,
  RefreshCw,
  ShoppingBag,
  ShieldAlert,
  Clock,
  Store,
  User,
  Hash,
  Sparkles,
  ChefHat,
  ArrowLeft,
  X,
  Wifi,
  WifiOff,
  CloudUpload,
} from 'lucide-react';

export const CounterPosPage: React.FC = () => {
  const { user } = useAuth();
  const { canteens, currentCanteen, switchCanteen } = useTenant();

  const isMainAdmin = user?.role === 'MAIN_ADMIN' || user?.role === 'ADMIN';
  const canUseEmergencyOverride =
    user?.role === 'MAIN_ADMIN' ||
    user?.role === 'ADMIN' ||
    user?.role === 'SUB_ADMIN' ||
    user?.role === 'OUTLET_ADMIN';

  const activeCanteenId = useMemo(() => {
    if (!isMainAdmin && (user?.foodOutletId || user?.canteenId)) {
      return user.foodOutletId || user.canteenId || 'can_main';
    }
    return currentCanteen?.id || canteens[0]?.id || 'can_main';
  }, [isMainAdmin, user, currentCanteen, canteens]);

  const activeCanteen = useMemo(
    () => canteens.find((c) => c.id === activeCanteenId) || currentCanteen || canteens[0],
    [canteens, activeCanteenId, currentCanteen]
  );

  // Menu & Categories state
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [canteenStatus, setCanteenStatus] = useState<CanteenStatus | null>(null);
  const [serverTimeIST, setServerTimeIST] = useState<string>('');
  const [taxRatePercent, setTaxRatePercent] = useState<number>(0);
  const [serviceFee, setServiceFee] = useState<number>(0);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Left Panel filters
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [vegOnly, setVegOnly] = useState<boolean>(false);

  // Emergency / Extra Plates Override switch (10:30 AM Cutoff bypass for Admin)
  const [emergencyOverride, setEmergencyOverride] = useState<boolean>(false);

  // Right Panel Cart & Checkout state
  const [cart, setCart] = useState<Record<string, number>>({});
  const [customerName, setCustomerName] = useState<string>('');
  const [rollNumber, setRollNumber] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'COUNTER_UPI'>('CASH');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Post-Order Thermal Receipt Modal state
  const [receiptData, setReceiptData] = useState<PosReceiptData | null>(null);
  const [paperWidth, setPaperWidth] = useState<ThermalPaperWidth>('80mm');
  const [showThermalPreview, setShowThermalPreview] = useState<boolean>(false);

  // Offline Caching & Auto-Sync State
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [usingCachedCatalog, setUsingCachedCatalog] = useState<boolean>(false);
  const [lastCachedAt, setLastCachedAt] = useState<string | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<QueuedPosOrder[]>(() =>
    recoverStuckSyncingOrders()
  );
  const [isSyncingQueue, setIsSyncingQueue] = useState<boolean>(false);
  const [isQueueDrawerOpen, setIsQueueDrawerOpen] = useState<boolean>(false);
  const [syncNotice, setSyncNotice] = useState<{
    type: 'success' | 'warning';
    message: string;
  } | null>(null);
  const isSyncingRef = useRef<boolean>(false);

  const fetchPosData = useCallback(
    async (silent: boolean = false) => {
      if (!activeCanteenId) return;
      if (silent) setIsRefreshing(true);
      else setIsLoading(true);
      setLoadError(null);

      try {
        const [catRes, menuRes] = await Promise.all([
          api.getCategories(activeCanteenId),
          api.getMenu({ canteenId: activeCanteenId }),
        ]);

        const nextCategories = catRes.success ? catRes.data || [] : categories;
        const nextMenuItems = menuRes.success ? menuRes.data || [] : menuItems;
        const nextStatus = menuRes.canteenStatus || catRes.canteenStatus || canteenStatus;
        const nextServerTime = menuRes.serverTimeIST || catRes.serverTimeIST || serverTimeIST;
        let nextTaxRate = taxRatePercent;
        let nextServiceFee = serviceFee;

        if (catRes.success) {
          setCategories(nextCategories);
          if (catRes.canteenStatus) setCanteenStatus(catRes.canteenStatus);
          if (catRes.serverTimeIST) setServerTimeIST(catRes.serverTimeIST);
        }

        if (menuRes.success) {
          setMenuItems(nextMenuItems);
          if (menuRes.canteenStatus) setCanteenStatus(menuRes.canteenStatus);
          if (menuRes.serverTimeIST) setServerTimeIST(menuRes.serverTimeIST);
        }

        // Fetch tax/service fee config if admin (non-blocking for staff)
        if (isMainAdmin) {
          try {
            const settingsRes = await api.getAdminSettings();
            if (settingsRes.success && settingsRes.data) {
              nextTaxRate = Number(settingsRes.data.taxRatePercent || 0);
              nextServiceFee = Number(settingsRes.data.serviceFee || 0);
              setTaxRatePercent(nextTaxRate);
              setServiceFee(nextServiceFee);
            }
          } catch {
            // Optional settings fallback
          }
        }

        // Persist latest live menu & outlet status snapshot to localStorage for momentary drops
        const cachedAt = new Date().toISOString();
        savePosCatalogCache({
          canteenId: activeCanteenId,
          menuItems: nextMenuItems,
          categories: nextCategories,
          canteenStatus: nextStatus,
          serverTimeIST: nextServerTime,
          taxRatePercent: nextTaxRate,
          serviceFee: nextServiceFee,
          cachedAt,
        });
        setUsingCachedCatalog(false);
        setLastCachedAt(cachedAt);
        setIsOnline(true);
      } catch (err: any) {
        if (isPosConnectivityError(err)) {
          setIsOnline(false);
          const cached = loadPosCatalogCache(activeCanteenId);
          if (cached) {
            setMenuItems(cached.menuItems);
            setCategories(cached.categories);
            setCanteenStatus(cached.canteenStatus);
            setServerTimeIST(cached.serverTimeIST);
            setTaxRatePercent(cached.taxRatePercent);
            setServiceFee(cached.serviceFee);
            setUsingCachedCatalog(true);
            setLastCachedAt(cached.cachedAt);
            setLoadError(null);
            return;
          }
        }
        setLoadError(err?.message || 'Failed to load outlet menu & live stock.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [activeCanteenId, isMainAdmin]
  );

  useEffect(() => {
    fetchPosData(false);
  }, [fetchPosData]);

  // Reserved stock currently held in offline queue for this outlet
  const offlineReservedByItem = useMemo(
    () => getOfflineReservedQuantities(offlineQueue, activeCanteenId),
    [offlineQueue, activeCanteenId]
  );

  const getEffectiveAvailableQty = useCallback(
    (item: MenuItem): number =>
      Math.max(0, item.availableQuantity - (offlineReservedByItem[item.id] || 0)),
    [offlineReservedByItem]
  );

  const offlineQueueRef = useRef<QueuedPosOrder[]>(offlineQueue);
  offlineQueueRef.current = offlineQueue;

  // Sync queued offline walk-in orders FIFO once connectivity is restored
  const runOfflineSync = useCallback(async () => {
    if (isSyncingRef.current) return;
    const current = recoverStuckSyncingOrders();
    const hasQueued = current.some((o) => o.status === 'QUEUED');
    if (!hasQueued) {
      const prev = offlineQueueRef.current;
      const changed =
        current.length !== prev.length ||
        current.some((o, idx) => o.localId !== prev[idx]?.localId || o.status !== prev[idx]?.status);
      if (changed) {
        setOfflineQueue(current);
      }
      return;
    }

    isSyncingRef.current = true;
    setIsSyncingQueue(true);

    try {
      const result = await syncPosOfflineQueue(async (entry) => {
        const res = entry.useAdminEndpoint
          ? await api.createAdminPosOrder(entry.payload)
          : await api.createPosOrder(entry.payload);
        return res;
      });

      setOfflineQueue(result.remaining);

      if (result.synced.length > 0) {
        const tokensList = result.synced.map((s) => `#${s.serverToken}`).join(', ');
        setSyncNotice({
          type: result.failed.length > 0 ? 'warning' : 'success',
          message: `Synced ${result.synced.length} offline order${result.synced.length > 1 ? 's' : ''} → Tokens ${tokensList}${
            result.failed.length > 0 ? ` (${result.failed.length} need cashier review)` : ''
          }`,
        });
        await fetchPosData(true);
      } else if (result.failed.length > 0) {
        setSyncNotice({
          type: 'warning',
          message: `${result.failed.length} queued offline order(s) failed validation and require review in the Offline Queue drawer.`,
        });
      }

      if (result.stoppedByNetwork) {
        setIsOnline(false);
      } else {
        setIsOnline(true);
      }
    } finally {
      isSyncingRef.current = false;
      setIsSyncingQueue(false);
    }
  }, [fetchPosData]);

  // Listen for browser connectivity restoration / drops + periodic retry
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      runOfflineSync();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    if (typeof navigator === 'undefined' || navigator.onLine) {
      runOfflineSync();
    }

    const syncTimer = setInterval(() => {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        const pending = offlineQueueRef.current.some((o) => o.status === 'QUEUED');
        if (pending) {
          runOfflineSync();
        }
      }
    }, 15000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(syncTimer);
    };
  }, [runOfflineSync]);

  // Clear cart when switching outlets
  const handleOutletSwitch = (newCanteenId: string) => {
    if (newCanteenId === activeCanteenId) return;
    setCart({});
    setSubmitError(null);
    setSelectedCategoryId('ALL');
    switchCanteen(newCanteenId);
  };

  // Determine whether an item is locked by 10:30 AM cutoff
  const isItemCutoffLocked = useCallback(
    (item: MenuItem): boolean => {
      return item.availabilityStatus === 'PRE_ORDER_CLOSED' && !emergencyOverride;
    },
    [emergencyOverride]
  );

  // Determine whether an item can be added to the POS cart right now
  const canAddItem = useCallback(
    (item: MenuItem): boolean => {
      if (!item.isAvailable || item.isActive === false) return false;
      if (getEffectiveAvailableQty(item) <= 0) return false;
      if (item.availabilityStatus === 'CANTEEN_CLOSED') return false;
      if (item.availabilityStatus === 'PRE_ORDER_CLOSED' && !emergencyOverride) return false;
      return true;
    },
    [emergencyOverride, getEffectiveAvailableQty]
  );

  const handleTapItem = (item: MenuItem) => {
    setSubmitError(null);

    if (item.availabilityStatus === 'PRE_ORDER_CLOSED' && !emergencyOverride) {
      setSubmitError(
        canUseEmergencyOverride
          ? `"${item.name}" is locked past the ${canteenStatus?.lunchCutoffTime || '10:30'} AM cutoff. Toggle "Emergency / Extra Plates Override" above to sell extra plates.`
          : `"${item.name}" is locked past the ${canteenStatus?.lunchCutoffTime || '10:30'} AM Meals cutoff. Ask an Admin to enable Emergency Override.`
      );
      return;
    }

    if (item.availabilityStatus === 'CANTEEN_CLOSED') {
      setSubmitError(
        item.availabilityReason || canteenStatus?.message || 'This food outlet is currently closed.'
      );
      return;
    }

    const effectiveAvail = getEffectiveAvailableQty(item);
    if (!item.isAvailable || effectiveAvail <= 0) {
      setSubmitError(`"${item.name}" is currently sold out (including offline-queued items).`);
      return;
    }

    setCart((prev) => {
      const currentQty = prev[item.id] || 0;
      if (currentQty >= effectiveAvail) {
        setSubmitError(`Maximum available stock reached for "${item.name}" (${effectiveAvail} left).`);
        return prev;
      }
      return { ...prev, [item.id]: currentQty + 1 };
    });
  };

  const handleStepQuantity = (itemId: string, delta: number) => {
    setSubmitError(null);
    const menuItem = menuItems.find((m) => m.id === itemId);
    setCart((prev) => {
      const currentQty = prev[itemId] || 0;
      const nextQty = currentQty + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      const effectiveAvail = menuItem ? getEffectiveAvailableQty(menuItem) : Infinity;
      if (menuItem && nextQty > effectiveAvail) {
        setSubmitError(`Only ${effectiveAvail} unit(s) of "${menuItem.name}" available in stock.`);
        return prev;
      }
      return { ...prev, [itemId]: nextQty };
    });
  };

  const handleRemoveFromCart = (itemId: string) => {
    setCart((prev) => {
      const copy = { ...prev };
      delete copy[itemId];
      return copy;
    });
  };

  const handleClearCart = () => {
    setCart({});
    setSubmitError(null);
  };

  // When emergency override is turned OFF, automatically remove any cutoff-locked items from cart
  const handleToggleEmergencyOverride = () => {
    if (!canUseEmergencyOverride) return;
    const nextValue = !emergencyOverride;
    setEmergencyOverride(nextValue);
    setSubmitError(null);

    if (!nextValue) {
      setCart((prev) => {
        const cleaned: Record<string, number> = {};
        for (const [itemId, qty] of Object.entries(prev) as [string, number][]) {
          const item = menuItems.find((m) => m.id === itemId);
          if (item && item.availabilityStatus !== 'PRE_ORDER_CLOSED') {
            cleaned[itemId] = Number(qty);
          }
        }
        return cleaned;
      });
    }
  };

  // Filtered & grouped menu items for the Left Panel
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (selectedCategoryId !== 'ALL' && item.categoryId !== selectedCategoryId) return false;
      if (vegOnly && !item.isVegetarian) return false;
      if (q) {
        const nameMatch = item.name.toLowerCase().includes(q);
        const descMatch = (item.description || '').toLowerCase().includes(q);
        const catMatch = (item.categoryName || '').toLowerCase().includes(q);
        if (!nameMatch && !descMatch && !catMatch) return false;
      }
      return true;
    });
  }, [menuItems, selectedCategoryId, vegOnly, searchQuery]);

  const groupedItems = useMemo(() => {
    const groups: { category: Category | { id: string; name: string; prefix: string; ruleStatus?: any }; items: MenuItem[] }[] = [];
    const byCategory = new Map<string, MenuItem[]>();

    for (const item of filteredItems) {
      const list = byCategory.get(item.categoryId) || [];
      list.push(item);
      byCategory.set(item.categoryId, list);
    }

    for (const cat of categories) {
      const items = byCategory.get(cat.id);
      if (items && items.length > 0) {
        groups.push({ category: cat, items });
        byCategory.delete(cat.id);
      }
    }

    for (const [catId, items] of byCategory.entries()) {
      groups.push({
        category: {
          id: catId,
          name: items[0]?.categoryName || 'Menu Items',
          prefix: items[0]?.categoryPrefix || 'C',
        },
        items,
      });
    }

    return groups;
  }, [filteredItems, categories]);

  // Cart items & totals
  const cartEntries = useMemo(() => {
    return Object.entries(cart)
      .map(([menuItemId, quantity]) => {
        const menuItem = menuItems.find((m) => m.id === menuItemId);
        if (!menuItem) return null;
        return { menuItem, quantity };
      })
      .filter((entry): entry is { menuItem: MenuItem; quantity: number } => Boolean(entry));
  }, [cart, menuItems]);

  const totalUnits = useMemo(
    () => cartEntries.reduce((sum, entry) => sum + entry.quantity, 0),
    [cartEntries]
  );

  const subtotal = useMemo(
    () => cartEntries.reduce((sum, entry) => sum + entry.menuItem.price * entry.quantity, 0),
    [cartEntries]
  );

  const taxAmount = useMemo(() => Math.round(subtotal * (taxRatePercent / 100)), [subtotal, taxRatePercent]);
  const effectiveServiceFee = cartEntries.length > 0 ? serviceFee : 0;
  const grandTotal = subtotal + taxAmount + effectiveServiceFee;

  // Enqueue order locally in localStorage when offline or connection drops
  const queueOrderForOfflineSync = (
    payload: {
      items: { menuItemId: string; quantity: number }[];
      paymentMethod: 'CASH' | 'COUNTER_UPI';
      customerName?: string;
      rollNumber?: string;
      canteenId: string;
      emergencyOverride?: boolean;
      notes?: string;
    }
  ) => {
    const itemSnapshots = cartEntries.map(({ menuItem, quantity }) => ({
      menuItemId: menuItem.id,
      name: menuItem.name,
      unitPrice: menuItem.price,
      quantity,
      subtotal: menuItem.price * quantity,
    }));

    const { queuedOrder, queue } = enqueuePosOfflineOrder({
      canteenId: activeCanteenId,
      canteenName: activeCanteen?.name || activeCanteenId,
      useAdminEndpoint: isMainAdmin,
      payload,
      itemSnapshots,
      subtotal,
      taxAmount,
      serviceFee: effectiveServiceFee,
      total: grandTotal,
    });

    setOfflineQueue(queue);
    setIsOnline(false);
    setUsingCachedCatalog(true);
    setReceiptData({
      order: {
        id: queuedOrder.localId,
        orderNumber: queuedOrder.tempToken,
        canteenName: queuedOrder.canteenName,
        businessDate: new Date().toISOString().slice(0, 10),
        studentName: payload.customerName || 'Walk-in Student',
        rollNumber: payload.rollNumber,
        paymentMethod: payload.paymentMethod,
        tax: taxAmount,
        serviceFee: effectiveServiceFee,
        total: grandTotal,
      },
      items: itemSnapshots,
      payment: { method: payload.paymentMethod, status: 'QUEUED_OFFLINE' },
      token: queuedOrder.tempToken,
      emergencyOverrideUsed: Boolean(payload.emergencyOverride),
      isOfflineQueued: true,
    });
    setCart({});
  };

  // Submit Counter POS Order -> Generate Token (with seamless Offline Queue fallback)
  const handleGenerateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (cartEntries.length === 0) {
      setSubmitError('Please tap at least one menu item to add it to the POS cart.');
      return;
    }

    const payload = {
      items: cartEntries.map(({ menuItem, quantity }) => ({
        menuItemId: menuItem.id,
        quantity,
      })),
      paymentMethod,
      customerName: customerName.trim() || undefined,
      rollNumber: rollNumber.trim() || undefined,
      canteenId: activeCanteenId,
      emergencyOverride: canUseEmergencyOverride ? emergencyOverride : false,
      notes: emergencyOverride
        ? `Counter POS (${paymentMethod}) · Extra Plates Cutoff Override`
        : `Counter POS (${paymentMethod}) Walk-In Order`,
    };

    // If already offline, immediately queue into localStorage without waiting for network timeout
    if (!isOnline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      queueOrderForOfflineSync(payload);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = isMainAdmin
        ? await api.createAdminPosOrder(payload)
        : await api.createPosOrder(payload);

      if (res.success && res.data) {
        setReceiptData({
          order: res.data.order,
          items: res.data.items || [],
          payment: res.data.payment,
          token: res.data.token || res.data.order?.token,
          qrDataUrl: res.data.qrDataUrl,
          qrPayload: res.data.qrPayload,
          emergencyOverrideUsed: Boolean(res.data.emergencyOverrideUsed),
          isOfflineQueued: false,
        });
        setCart({});
        await fetchPosData(true);
      } else {
        setSubmitError(res.message || 'Failed to generate Counter POS token.');
      }
    } catch (err: any) {
      if (isPosConnectivityError(err)) {
        queueOrderForOfflineSync(payload);
        return;
      }
      setSubmitError(err?.message || 'Could not process Counter POS order.');
      // Refresh live stock in case another cashier/student purchased concurrently
      fetchPosData(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePrintSlip = () => {
    window.print();
  };

  const handleNewOrder = () => {
    setReceiptData(null);
    setShowThermalPreview(false);
    setCart({});
    setCustomerName('');
    setRollNumber('');
    setSubmitError(null);
    fetchPosData(true);
  };

  const handleRetryQueuedOrder = (localId: string) => {
    const next = retryQueuedPosOrder(localId);
    setOfflineQueue(next);
    if (typeof navigator === 'undefined' || navigator.onLine) {
      runOfflineSync();
    }
  };

  const handleDiscardQueuedOrder = (localId: string) => {
    const next = discardQueuedPosOrder(localId);
    setOfflineQueue(next);
  };

  const queuedCount = offlineQueue.length;
  const failedQueuedCount = offlineQueue.filter((o) => o.status === 'FAILED').length;

  const lockedMealItemsCount = useMemo(
    () => menuItems.filter((m) => m.availabilityStatus === 'PRE_ORDER_CLOSED').length,
    [menuItems]
  );

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      {/* Screen-Only Workspace */}
      <div className="print:hidden pb-12">
        {isMainAdmin && <AdminNavTabs />}

        {/* Top Operational POS Header Bar */}
        <div className="bg-slate-900 text-white border-b border-slate-800 shadow-md">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <Link
                to={isMainAdmin ? '/admin' : '/staff/payments'}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                title="Back"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-orange-500 to-amber-400 text-slate-950 flex items-center justify-center font-black shadow-sm shrink-0">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base sm:text-lg font-black tracking-tight">
                    Counter POS · Walk-In Terminal
                  </h1>
                  <span className="px-2 py-0.5 rounded-md bg-orange-500/20 border border-orange-400/40 text-orange-300 text-[10px] font-extrabold uppercase tracking-wider">
                    Unified Queue & Stock
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 mt-0.5">
                  <span className="flex items-center space-x-1">
                    <Clock className="w-3 h-3 text-amber-400" />
                    <span className="font-mono text-slate-200">{serverTimeIST || '--:--'} IST</span>
                  </span>
                  <span>•</span>
                  <span
                    className={`font-bold ${
                      canteenStatus?.isOpen ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {canteenStatus?.isOpen
                      ? `OPEN until ${canteenStatus.closeTime}`
                      : canteenStatus?.message || 'Canteen Closed'}
                  </span>
                  <span>•</span>
                  <span>
                    Meals Cutoff:{' '}
                    <strong className="text-amber-300 font-mono">
                      {canteenStatus?.lunchCutoffTime || '10:30'} AM
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Outlet Selector for MAIN_ADMIN */}
              {isMainAdmin && canteens.length > 0 ? (
                <div className="flex items-center space-x-1.5 bg-slate-800 border border-slate-700 rounded-xl px-2.5 py-1.5">
                  <Store className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                  <select
                    value={activeCanteenId}
                    onChange={(e) => handleOutletSwitch(e.target.value)}
                    className="bg-transparent text-xs font-bold text-white focus:outline-hidden cursor-pointer pr-2"
                    aria-label="Select Food Outlet for Counter POS"
                  >
                    {canteens
                      .filter((c) => c.isActive !== false)
                      .map((c) => (
                        <option key={c.id} value={c.id} className="bg-slate-900 text-white">
                          {c.name} ({c.code})
                        </option>
                      ))}
                  </select>
                </div>
              ) : (
                <div className="px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 flex items-center space-x-1.5">
                  <Store className="w-3.5 h-3.5 text-orange-400" />
                  <span>{activeCanteen?.name || activeCanteenId}</span>
                </div>
              )}

              {/* Emergency / Extra Plates Cutoff Override Toggle */}
              <button
                type="button"
                onClick={handleToggleEmergencyOverride}
                disabled={!canUseEmergencyOverride}
                title={
                  canUseEmergencyOverride
                    ? 'Bypass 10:30 AM Meals cutoff for emergency or extra plates at the counter'
                    : 'Only Admins or Outlet Admins can enable Emergency Cutoff Override'
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border flex items-center space-x-2 transition ${
                  !canUseEmergencyOverride
                    ? 'bg-slate-800/60 border-slate-700 text-slate-500 cursor-not-allowed'
                    : emergencyOverride
                      ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-md shadow-amber-500/20 cursor-pointer'
                      : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-amber-500/40 cursor-pointer'
                }`}
              >
                {emergencyOverride ? (
                  <Unlock className="w-3.5 h-3.5 text-slate-950" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                )}
                <span>
                  {emergencyOverride
                    ? 'Extra Plates Override: ON'
                    : 'Emergency / Extra Plates Override'}
                </span>
              </button>

              {/* Kitchen Queue Shortcut */}
              <Link
                to="/staff/kitchen"
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center space-x-1.5 transition"
              >
                <ChefHat className="w-3.5 h-3.5 text-blue-400" />
                <span>Kitchen Queue</span>
              </Link>

              {/* Print Receipts View Shortcut */}
              <Link
                to={isMainAdmin ? '/admin/pos/receipt' : '/staff/pos/receipt'}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center space-x-1.5 transition"
              >
                <Printer className="w-3.5 h-3.5 text-orange-400" />
                <span>Print Receipts</span>
              </Link>

              {/* Network / Offline Cache Indicator Pill */}
              <div
                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold flex items-center space-x-1.5 ${
                  isOnline && !usingCachedCatalog
                    ? 'bg-emerald-950/70 border-emerald-600/50 text-emerald-300'
                    : 'bg-amber-500/20 border-amber-400 text-amber-200'
                }`}
                title={
                  lastCachedAt
                    ? `Menu cached locally at ${new Date(lastCachedAt).toLocaleTimeString()}`
                    : 'Network status'
                }
              >
                {isOnline && !usingCachedCatalog ? (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Live Online</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-amber-300 animate-pulse" />
                    <span>Offline · Cached Menu</span>
                  </>
                )}
              </div>

              {/* Offline Queue Drawer Button */}
              {queuedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setIsQueueDrawerOpen(true)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border flex items-center space-x-1.5 transition cursor-pointer ${
                    failedQueuedCount > 0
                      ? 'bg-rose-600 text-white border-rose-400 shadow-md animate-pulse'
                      : 'bg-amber-500 text-slate-950 border-amber-300 shadow-md'
                  }`}
                >
                  <CloudUpload className={`w-3.5 h-3.5 ${isSyncingQueue ? 'animate-bounce' : ''}`} />
                  <span>
                    {isSyncingQueue
                      ? 'Syncing...'
                      : failedQueuedCount > 0
                        ? `${queuedCount} Offline (${failedQueuedCount} Error)`
                        : `${queuedCount} Queued Offline`}
                  </span>
                </button>
              )}

              {/* Sync Live Stock Button */}
              <button
                type="button"
                onClick={() => {
                  fetchPosData(true);
                  if (queuedCount > 0) runOfflineSync();
                }}
                disabled={isRefreshing}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center space-x-1.5 transition cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-orange-400' : ''}`} />
                <span>Sync Stock</span>
              </button>
            </div>
          </div>
        </div>

        {/* Offline Mode / Cached Menu Active Banner */}
        {(!isOnline || usingCachedCatalog) && (
          <div className="bg-slate-800 text-amber-200 border-b border-amber-500/40">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
              <div className="flex items-center space-x-2">
                <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Momentary Disconnect Mode — Serving cached menu catalog
                  {lastCachedAt ? ` (saved ${new Date(lastCachedAt).toLocaleTimeString()})` : ''}. New orders are queued in browser storage and will sync automatically when connectivity returns.
                </span>
              </div>
              {queuedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setIsQueueDrawerOpen(true)}
                  className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-black cursor-pointer"
                >
                  View {queuedCount} Queued
                </button>
              )}
            </div>
          </div>
        )}

        {/* Sync Completion Banner */}
        {syncNotice && (
          <div
            className={`border-b ${
              syncNotice.type === 'success'
                ? 'bg-emerald-600 text-white border-emerald-700'
                : 'bg-amber-500 text-slate-950 border-amber-600'
            }`}
          >
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2 flex items-center justify-between gap-3 text-xs font-extrabold">
              <div className="flex items-center space-x-2">
                <CloudUpload className="w-4 h-4 shrink-0" />
                <span>{syncNotice.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setSyncNotice(null)}
                className="p-1 rounded hover:bg-black/15 cursor-pointer"
                aria-label="Dismiss sync notice"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Emergency Override Active Banner */}
        {emergencyOverride && (
          <div className="bg-amber-500 text-slate-950 border-b border-amber-600">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
              <div className="flex items-center space-x-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>
                  EMERGENCY / EXTRA PLATES OVERRIDE ACTIVE — 10:30 AM Meals cutoff is temporarily bypassed for Counter POS orders and logged to Audit Trail. Live inventory limits still apply.
                </span>
              </div>
              <button
                type="button"
                onClick={handleToggleEmergencyOverride}
                className="px-2.5 py-0.5 rounded-lg bg-slate-950 text-amber-400 text-[11px] font-black cursor-pointer hover:bg-slate-800"
              >
                Disable Override
              </button>
            </div>
          </div>
        )}

        {/* Canteen Closed Warning Banner */}
        {canteenStatus && !canteenStatus.isOpen && (
          <div className="bg-rose-600 text-white border-b border-rose-700">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
              <div className="flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Outlet Ordering Closed: {canteenStatus.message} (Hours: {canteenStatus.openTime} – {canteenStatus.closeTime}).
                </span>
              </div>
              {isMainAdmin && (
                <Link
                  to="/admin/settings"
                  className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-extrabold"
                >
                  Hours / Time Simulation Settings →
                </Link>
              )}
            </div>
          </div>
        )}

        {/* Main Two-Panel POS Workspace */}
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-5">
          {loadError ? (
            <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center space-y-3 shadow-xs">
              <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
              <p className="text-sm font-bold text-slate-800">{loadError}</p>
              <button
                type="button"
                onClick={() => fetchPosData(false)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                Retry Loading POS Menu
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* LEFT PANEL: Fast-Tap Menu Grid (Grouped by Category) */}
              <div className="lg:col-span-7 xl:col-span-8 space-y-4">
                {/* Search + Category Filter Strip */}
                <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs space-y-3">
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Quick search items (e.g. Meals, Masala Dosa, Chai, Puffs)..."
                        className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-900 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-orange-500 focus:bg-white"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setVegOnly(!vegOnly)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition flex items-center justify-center space-x-2 shrink-0 cursor-pointer ${
                        vegOnly
                          ? 'bg-emerald-600 text-white border-emerald-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          vegOnly ? 'bg-white' : 'bg-emerald-600'
                        }`}
                      />
                      <span>Pure Veg Only</span>
                    </button>
                  </div>

                  {/* Category Tabs */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    <button
                      type="button"
                      onClick={() => setSelectedCategoryId('ALL')}
                      className={`px-3.5 py-2 rounded-xl text-xs font-extrabold shrink-0 transition cursor-pointer ${
                        selectedCategoryId === 'ALL'
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      All Items ({menuItems.length})
                    </button>
                    {categories.map((cat) => {
                      const count = menuItems.filter((m) => m.categoryId === cat.id).length;
                      const isLockedCat =
                        cat.ruleStatus && !cat.ruleStatus.isOpen && cat.orderingMode === 'PRE_ORDER' && !emergencyOverride;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setSelectedCategoryId(cat.id)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-extrabold shrink-0 flex items-center space-x-1.5 transition cursor-pointer ${
                            selectedCategoryId === cat.id
                              ? 'bg-orange-600 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          <span className="font-mono text-[10px] opacity-75">[{cat.prefix}]</span>
                          <span>{cat.name}</span>
                          <span className="text-[10px] opacity-75">({count})</span>
                          {isLockedCat && <Lock className="w-3 h-3 text-amber-400" />}
                        </button>
                      );
                    })}
                  </div>

                  {lockedMealItemsCount > 0 && !emergencyOverride && (
                    <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center justify-between gap-2">
                      <span className="flex items-center space-x-1.5 font-semibold">
                        <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>
                          {lockedMealItemsCount} meal item(s) are locked past the {canteenStatus?.lunchCutoffTime || '10:30'} AM cutoff.
                        </span>
                      </span>
                      {canUseEmergencyOverride && (
                        <button
                          type="button"
                          onClick={handleToggleEmergencyOverride}
                          className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-[10px] shrink-0 cursor-pointer"
                        >
                          Unlock Extra Plates
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Fast-Tap Grid Content */}
                {isLoading ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
                    <RefreshCw className="w-8 h-8 text-orange-500 animate-spin mx-auto" />
                    <p className="text-xs font-semibold text-slate-500">
                      Loading live menu & inventory counts...
                    </p>
                  </div>
                ) : groupedItems.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2">
                    <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-sm font-bold text-slate-700">No menu items match your filters</p>
                    <p className="text-xs text-slate-400">Try clearing search or switching categories.</p>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {groupedItems.map(({ category, items }) => (
                      <section key={category.id} className="space-y-2.5">
                        <div className="flex items-center justify-between px-1">
                          <div className="flex items-center space-x-2">
                            <span className="w-6 h-6 rounded-lg bg-slate-900 text-white font-mono text-xs font-black flex items-center justify-center">
                              {category.prefix || 'C'}
                            </span>
                            <h2 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                              {category.name}
                            </h2>
                            <span className="text-xs font-semibold text-slate-400">
                              ({items.length})
                            </span>
                          </div>
                          {'ruleStatus' in category && category.ruleStatus && (
                            <span
                              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                                category.ruleStatus.isOpen
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : emergencyOverride
                                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              {category.ruleStatus.isOpen
                                ? `Open until ${category.ruleStatus.orderingEndTime}`
                                : emergencyOverride
                                  ? 'Cutoff Overridden (Admin)'
                                  : `Locked (${category.ruleStatus.orderingEndTime} cutoff)`}
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
                          {items.map((item) => {
                            const inCartQty = cart[item.id] || 0;
                            const offlineHeldQty = offlineReservedByItem[item.id] || 0;
                            const effectiveQty = getEffectiveAvailableQty(item);
                            const isSoldOut = effectiveQty <= 0 || !item.isAvailable;
                            const isLowStock =
                              !isSoldOut && effectiveQty <= (item.lowStockThreshold || 10);
                            const cutoffLocked = isItemCutoffLocked(item);
                            const cutoffOverridden =
                              item.availabilityStatus === 'PRE_ORDER_CLOSED' && emergencyOverride;
                            const canteenClosed = item.availabilityStatus === 'CANTEEN_CLOSED';
                            const tapEnabled = canAddItem(item);

                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => handleTapItem(item)}
                                disabled={!tapEnabled && !cutoffLocked}
                                className={`relative text-left p-3.5 rounded-2xl border-2 min-h-[136px] flex flex-col justify-between transition select-none ${
                                  inCartQty > 0
                                    ? 'bg-orange-50/90 border-orange-500 shadow-md ring-2 ring-orange-500/20'
                                    : tapEnabled
                                      ? 'bg-white border-slate-200 hover:border-orange-300 hover:shadow-md active:scale-[0.97] cursor-pointer'
                                      : 'bg-slate-100/90 border-slate-200 opacity-75 cursor-not-allowed'
                                }`}
                              >
                                {/* Top Row: Veg badge + Quantity in Cart */}
                                <div className="flex items-start justify-between gap-2 w-full">
                                  <div className="flex items-center space-x-1.5">
                                    <span
                                      className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center shrink-0 ${
                                        item.isVegetarian
                                          ? 'border-emerald-600'
                                          : 'border-rose-600'
                                      }`}
                                      title={item.isVegetarian ? 'Vegetarian' : 'Non-Vegetarian'}
                                    >
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full ${
                                          item.isVegetarian ? 'bg-emerald-600' : 'bg-rose-600'
                                        }`}
                                      />
                                    </span>
                                    {cutoffOverridden && (
                                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-black uppercase">
                                        Extra Plates
                                      </span>
                                    )}
                                  </div>

                                  {inCartQty > 0 ? (
                                    <span className="px-2 py-0.5 rounded-lg bg-orange-600 text-white font-mono text-xs font-black shadow-xs">
                                      {inCartQty}×
                                    </span>
                                  ) : cutoffLocked ? (
                                    <span className="px-1.5 py-0.5 rounded-md bg-slate-800 text-amber-300 text-[9px] font-black flex items-center space-x-1">
                                      <Lock className="w-2.5 h-2.5" />
                                      <span>10:30 LOCK</span>
                                    </span>
                                  ) : null}
                                </div>

                                {/* Middle: Item Name */}
                                <div className="my-2">
                                  <div className="font-extrabold text-sm text-slate-900 leading-snug line-clamp-2">
                                    {item.name}
                                  </div>
                                </div>

                                {/* Bottom Row: Price + Live Stock Badge */}
                                <div className="flex items-center justify-between gap-1 pt-2 border-t border-slate-100 w-full">
                                  <span className="font-mono font-black text-base text-slate-900">
                                    ₹{item.price}
                                  </span>

                                  {cutoffLocked ? (
                                    <span className="text-[10px] font-extrabold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-md">
                                      Cutoff Locked
                                    </span>
                                  ) : canteenClosed ? (
                                    <span className="text-[10px] font-extrabold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-md">
                                      Closed
                                    </span>
                                  ) : isSoldOut ? (
                                    <span className="text-[10px] font-black text-rose-700 bg-rose-100 px-2 py-0.5 rounded-md uppercase">
                                      Sold Out
                                    </span>
                                  ) : isLowStock ? (
                                    <span
                                      className="text-[10px] font-black text-amber-800 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-md font-mono"
                                      title={offlineHeldQty > 0 ? `${offlineHeldQty} held in offline queue` : undefined}
                                    >
                                      {effectiveQty} left
                                    </span>
                                  ) : (
                                    <span
                                      className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md font-mono"
                                      title={offlineHeldQty > 0 ? `${offlineHeldQty} held in offline queue` : undefined}
                                    >
                                      {effectiveQty} left
                                    </span>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    ))}
                  </div>
                )}
              </div>

              {/* RIGHT PANEL: Quick Cart, Student Info & Payment Checkout */}
              <div className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-20">
                <form
                  onSubmit={handleGenerateToken}
                  className="bg-white rounded-3xl border border-slate-200 shadow-lg overflow-hidden flex flex-col"
                >
                  {/* Cart Header */}
                  <div className="p-4 sm:p-5 bg-slate-900 text-white flex items-center justify-between">
                    <div className="flex items-center space-x-2.5">
                      <div className="w-9 h-9 rounded-xl bg-orange-500 text-white flex items-center justify-center font-black">
                        <ShoppingBag className="w-4 h-4" />
                      </div>
                      <div>
                        <h2 className="text-sm font-black tracking-tight">Walk-In Order Cart</h2>
                        <p className="text-[11px] text-slate-400">
                          {totalUnits === 0
                            ? 'Tap items on the left to add'
                            : `${totalUnits} unit${totalUnits > 1 ? 's' : ''} · Instant Kitchen Queue`}
                        </p>
                      </div>
                    </div>

                    {cartEntries.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearCart}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-rose-300 text-[11px] font-bold transition cursor-pointer"
                      >
                        Clear All
                      </button>
                    )}
                  </div>

                  {/* Cart Items List with Touch Steppers */}
                  <div className="p-4 space-y-2.5 max-h-[280px] overflow-y-auto divide-y divide-slate-100 border-b border-slate-200">
                    {cartEntries.length === 0 ? (
                      <div className="py-8 text-center space-y-2">
                        <Sparkles className="w-7 h-7 text-slate-300 mx-auto" />
                        <p className="text-xs font-bold text-slate-500">POS Cart is Empty</p>
                        <p className="text-[11px] text-slate-400">
                          Tap any available dish card to build a walk-in order.
                        </p>
                      </div>
                    ) : (
                      cartEntries.map(({ menuItem, quantity }) => (
                        <div
                          key={menuItem.id}
                          className="pt-2.5 first:pt-0 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-extrabold text-slate-900 truncate">
                              {menuItem.name}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              ₹{menuItem.price} × {quantity} ={' '}
                              <strong className="text-slate-800">
                                ₹{(menuItem.price * quantity).toFixed(2)}
                              </strong>
                            </div>
                          </div>

                          <div className="flex items-center space-x-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStepQuantity(menuItem.id, -1)}
                              className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center transition active:scale-95 cursor-pointer"
                              aria-label={`Decrease quantity of ${menuItem.name}`}
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-7 text-center font-mono text-xs font-black text-slate-900">
                              {quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleStepQuantity(menuItem.id, 1)}
                              disabled={quantity >= getEffectiveAvailableQty(menuItem)}
                              className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-orange-100 hover:text-orange-700 disabled:opacity-40 text-slate-800 flex items-center justify-center transition active:scale-95 cursor-pointer"
                              aria-label={`Increase quantity of ${menuItem.name}`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveFromCart(menuItem.id)}
                              className="w-8 h-8 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition cursor-pointer"
                              aria-label={`Remove ${menuItem.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Walk-In Customer Info + Payment Mode + Generate Token CTA */}
                  <div className="p-4 sm:p-5 space-y-4">
                    {/* Optional Student Name / Roll Number */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block mb-1">
                          Student Name (Optional)
                        </label>
                        <div className="relative">
                          <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                          <input
                            type="text"
                            value={customerName}
                            onChange={(e) => setCustomerName(e.target.value)}
                            placeholder="Walk-in Student"
                            className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-orange-500 focus:bg-white"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block mb-1">
                          Roll Number (Optional)
                        </label>
                        <div className="relative">
                          <Hash className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                          <input
                            type="text"
                            value={rollNumber}
                            onChange={(e) => setRollNumber(e.target.value)}
                            placeholder="e.g. CETKR-24-042"
                            className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-semibold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-orange-500 focus:bg-white"
                          />
                        </div>
                      </div>
                    </div>

                    {/* 1-Tap Payment Mode Toggle: Cash vs Counter UPI */}
                    <div className="space-y-2">
                      <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block">
                        Counter Payment Mode (Instant Paid)
                      </label>
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('CASH')}
                          className={`p-3 rounded-2xl border-2 flex items-center justify-center space-x-2 text-xs font-black transition cursor-pointer ${
                            paymentMethod === 'CASH'
                              ? 'bg-emerald-600 text-white border-emerald-700 shadow-md'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <Banknote className="w-4 h-4 shrink-0" />
                          <span>Cash</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setPaymentMethod('COUNTER_UPI')}
                          className={`p-3 rounded-2xl border-2 flex items-center justify-center space-x-2 text-xs font-black transition cursor-pointer ${
                            paymentMethod === 'COUNTER_UPI'
                              ? 'bg-indigo-600 text-white border-indigo-700 shadow-md'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <Smartphone className="w-4 h-4 shrink-0" />
                          <span>Counter UPI</span>
                        </button>
                      </div>

                      {paymentMethod === 'COUNTER_UPI' && (
                        <div className="p-3 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center space-x-3">
                          <div className="w-11 h-11 rounded-xl bg-white border border-indigo-200 flex items-center justify-center shrink-0">
                            <QrCode className="w-7 h-7 text-indigo-700" />
                          </div>
                          <div className="text-[11px] text-indigo-950 leading-snug">
                            <div className="font-extrabold">Static Counter UPI Standee</div>
                            <div className="text-indigo-700 font-mono text-[10px]">
                              VPA: canteen.{activeCanteen?.code?.toLowerCase() || 'main'}@sbi
                            </div>
                            <div className="text-indigo-600 text-[10px]">
                              Verify student's UPI payment confirmation before generating token.
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Price Summary */}
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                      <div className="flex justify-between text-slate-600">
                        <span>Subtotal</span>
                        <span className="font-mono font-bold">₹{subtotal.toFixed(2)}</span>
                      </div>
                      {taxAmount > 0 && (
                        <div className="flex justify-between text-slate-600">
                          <span>Tax ({taxRatePercent}%)</span>
                          <span className="font-mono font-bold">₹{taxAmount.toFixed(2)}</span>
                        </div>
                      )}
                      {effectiveServiceFee > 0 && (
                        <div className="flex justify-between text-slate-600">
                          <span>Service Fee</span>
                          <span className="font-mono font-bold">₹{effectiveServiceFee.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="pt-2 border-t border-slate-200 flex justify-between items-center">
                        <span className="text-sm font-black text-slate-900">Payable Total</span>
                        <span className="text-xl font-black font-mono text-orange-600">
                          ₹{grandTotal.toFixed(2)}
                        </span>
                      </div>
                    </div>

                    {/* Inline Validation / Server Error */}
                    {submitError && (
                      <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start space-x-2">
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <span>{submitError}</span>
                      </div>
                    )}

                    {/* High-Contrast Generate Token / Queue Offline Button */}
                    <button
                      type="submit"
                      disabled={isSubmitting || cartEntries.length === 0}
                      className={`w-full py-4 px-5 rounded-2xl disabled:from-slate-300 disabled:to-slate-300 disabled:text-slate-500 font-black text-sm sm:text-base shadow-lg transition transform active:scale-[0.98] flex items-center justify-center space-x-2 cursor-pointer ${
                        isOnline
                          ? 'bg-gradient-to-r from-orange-600 to-amber-500 hover:from-orange-700 hover:to-amber-600 text-white'
                          : 'bg-slate-900 hover:bg-slate-800 text-amber-300 border border-amber-500/40'
                      }`}
                    >
                      {isSubmitting ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Issuing Token...</span>
                        </>
                      ) : !isOnline ? (
                        <>
                          <CloudUpload className="w-5 h-5" />
                          <span>
                            Queue Offline {cartEntries.length > 0 ? `· ₹${grandTotal.toFixed(2)}` : ''}
                          </span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-5 h-5" />
                          <span>
                            Generate Token {cartEntries.length > 0 ? `· ₹${grandTotal.toFixed(2)}` : ''}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Offline Queue Management Drawer Modal */}
      {isQueueDrawerOpen && (
        <div className="print:hidden fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[85vh] flex flex-col">
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black">
                  <CloudUpload className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-black tracking-tight">
                    Offline Counter POS Sync Queue ({offlineQueue.length})
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Orders saved locally in browser storage; flushed FIFO upon reconnection.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsQueueDrawerOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 flex-1 bg-slate-50">
              {offlineQueue.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 font-semibold">
                  All queued offline orders have been synced.
                </div>
              ) : (
                offlineQueue.map((entry) => (
                  <div
                    key={entry.localId}
                    className={`bg-white rounded-2xl p-4 border-2 space-y-2.5 shadow-2xs ${
                      entry.status === 'FAILED'
                        ? 'border-rose-300'
                        : 'border-amber-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <span className="font-mono font-black text-sm text-slate-900">
                          #{entry.tempToken}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            entry.status === 'FAILED'
                              ? 'bg-rose-100 text-rose-800'
                              : entry.status === 'SYNCING'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {entry.status}
                        </span>
                      </div>
                      <span className="font-mono text-xs font-black text-emerald-700">
                        ₹{entry.total.toFixed(2)} · {entry.payload.paymentMethod}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 space-y-0.5">
                      {entry.itemSnapshots.map((it) => (
                        <div key={it.menuItemId} className="flex justify-between">
                          <span>
                            <strong>{it.quantity}×</strong> {it.name}
                          </span>
                          <span className="font-mono">₹{it.subtotal.toFixed(2)}</span>
                        </div>
                      ))}
                    </div>

                    <div className="text-[10px] text-slate-400 font-mono flex items-center justify-between pt-1 border-t border-slate-100">
                      <span>{entry.payload.customerName || 'Walk-in Student'}</span>
                      <span>Queued {new Date(entry.queuedAt).toLocaleTimeString()}</span>
                    </div>

                    {entry.lastError && (
                      <div className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-800">
                        {entry.lastError}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-1">
                      {entry.status === 'FAILED' && (
                        <button
                          type="button"
                          onClick={() => handleRetryQueuedOrder(entry.localId)}
                          className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-[11px] font-black cursor-pointer"
                        >
                          Retry Sync
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDiscardQueuedOrder(entry.localId)}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-rose-100 hover:text-rose-800 text-slate-600 text-[11px] font-bold cursor-pointer"
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="p-4 border-t border-slate-200 bg-white flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-500 font-medium">
                {isOnline ? 'Connection available' : 'Waiting for network connection'}
              </span>
              <button
                type="button"
                onClick={() => runOfflineSync()}
                disabled={isSyncingQueue || !isOnline}
                className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-black flex items-center space-x-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingQueue ? 'animate-spin' : ''}`} />
                <span>{isSyncingQueue ? 'Syncing Queue...' : 'Sync All Now'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Post-Order Modal (Screen View) */}
      {receiptData && (
        <div className="print:hidden fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150 my-auto">
            <div
              className={`p-5 text-white text-center space-y-1 ${
                receiptData.isOfflineQueued ? 'bg-amber-600' : 'bg-emerald-600'
              }`}
            >
              <div className="w-11 h-11 rounded-2xl bg-white/20 flex items-center justify-center mx-auto mb-2">
                {receiptData.isOfflineQueued ? (
                  <CloudUpload className="w-6 h-6 text-white" />
                ) : (
                  <CheckCircle2 className="w-6 h-6 text-white" />
                )}
              </div>
              <h2 className="text-lg font-black tracking-tight">
                {receiptData.isOfflineQueued ? 'Queued Offline (Pending Sync)' : 'Token Issued & Paid!'}
              </h2>
              <p className="text-xs text-white/90 font-medium">
                {receiptData.isOfflineQueued
                  ? 'Saved locally in POS cache · Will auto-sync to Kitchen Queue on reconnect'
                  : 'Sent to unified Kitchen Queue · Stock updated atomically'}
              </p>
            </div>

            <div className="p-5 sm:p-6 space-y-4 text-center">
              {/* View Switcher: Summary vs Thermal Slip Preview */}
              <div className="flex items-center justify-between gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setShowThermalPreview(false)}
                  className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    !showThermalPreview
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Token Summary
                </button>
                <button
                  type="button"
                  onClick={() => setShowThermalPreview(true)}
                  className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    showThermalPreview
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Thermal Preview ({paperWidth})
                </button>
              </div>

              {showThermalPreview ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-center gap-1.5">
                    {(['80mm', '58mm'] as ThermalPaperWidth[]).map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => setPaperWidth(w)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition cursor-pointer ${
                          paperWidth === w
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {w} Roll
                      </button>
                    ))}
                  </div>
                  <div className="bg-slate-200/80 p-3 rounded-xl border border-slate-300 max-h-80 overflow-y-auto">
                    <div className="bg-white shadow-sm inline-block text-left">
                      <PosThermalReceipt
                        id="pos-modal-thermal-preview"
                        data={receiptData}
                        paperWidth={paperWidth}
                        fallbackCanteenName={activeCanteen?.name || 'Main Canteen'}
                        cashierName={user?.name}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* Large Token Number */}
                  <div className="bg-slate-50 rounded-2xl p-4 border-2 border-slate-900 space-y-1">
                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 block">
                      {receiptData.isOfflineQueued ? 'Temporary Offline Slip' : 'Walk-In Pickup Token'}
                    </span>
                    <div className="text-5xl font-black font-mono text-orange-600 tracking-tight">
                      #{receiptData.token}
                    </div>
                    <div className="text-[11px] font-bold text-slate-700 pt-1">
                      {receiptData.isOfflineQueued ? 'PENDING SYNC' : 'PAID'} ·{' '}
                      {receiptData.order?.paymentMethod === 'COUNTER_UPI' ? 'COUNTER UPI' : 'CASH'}
                      {receiptData.emergencyOverrideUsed ? ' · OVERRIDE' : ''}
                    </div>
                  </div>

                  {/* Scannable QR Code */}
                  {receiptData.qrDataUrl && (
                    <div className="flex flex-col items-center space-y-1">
                      <img
                        src={receiptData.qrDataUrl}
                        alt={`QR Code for Token ${receiptData.token}`}
                        className="w-32 h-32 rounded-xl border border-slate-200 p-1 bg-white"
                      />
                      <span className="text-[10px] font-mono text-slate-500">
                        {receiptData.order?.orderNumber}
                      </span>
                    </div>
                  )}

                  {/* Order Summary */}
                  <div className="bg-slate-50 rounded-2xl p-3.5 border border-slate-200 text-left text-xs space-y-2">
                    <div className="flex justify-between text-slate-600">
                      <span>Customer:</span>
                      <strong className="text-slate-900">
                        {receiptData.order?.studentName || 'Walk-in Student'}
                        {receiptData.order?.rollNumber ? ` (${receiptData.order.rollNumber})` : ''}
                      </strong>
                    </div>
                    <div className="border-t border-slate-200 pt-2 space-y-1">
                      {(receiptData.items || []).map((it: any, idx: number) => (
                        <div key={it.id || it.menuItemId || idx} className="flex justify-between text-slate-700">
                          <span>
                            <strong className="font-mono">{it.quantity}×</strong> {it.name}
                          </span>
                          <span className="font-mono font-bold">
                            ₹{Number(it.subtotal ?? it.unitPrice * it.quantity).toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="border-t border-slate-200 pt-2 flex justify-between font-black text-sm text-slate-900">
                      <span>{receiptData.isOfflineQueued ? 'Collected (Pending Sync)' : 'Total Paid'}</span>
                      <span className="font-mono text-emerald-700">
                        ₹{Number(receiptData.order?.total || 0).toFixed(2)}
                      </span>
                    </div>
                  </div>
                </>
              )}

              {/* Modal Action Buttons */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handlePrintSlip}
                  className="py-3 px-3 rounded-xl bg-white hover:bg-slate-50 border-2 border-slate-900 text-slate-900 text-xs font-black flex items-center justify-center space-x-1.5 transition cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Slip</span>
                </button>
                <button
                  type="button"
                  onClick={handleNewOrder}
                  className="py-3 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black flex items-center justify-center space-x-1.5 shadow-md transition cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>New Order</span>
                </button>
              </div>

              <Link
                to={`${isMainAdmin ? '/admin/pos/receipt' : '/staff/pos/receipt'}/${
                  receiptData.order?.id || receiptData.order?.orderNumber || ''
                }`}
                state={{ receiptData }}
                className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold flex items-center justify-center space-x-1.5 transition"
              >
                <Printer className="w-3.5 h-3.5 text-orange-600" />
                <span>Open Full Print Receipt View</span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Thermal Receipt Print View (@media print via Tailwind print: utilities & CSS rules) */}
      {receiptData && (
        <div className="hidden print:block">
          <PosThermalReceipt
            id="pos-thermal-receipt"
            data={receiptData}
            paperWidth={paperWidth}
            fallbackCanteenName={activeCanteen?.name || 'Main Canteen'}
            cashierName={user?.name}
          />
        </div>
      )}
    </div>
  );
};
