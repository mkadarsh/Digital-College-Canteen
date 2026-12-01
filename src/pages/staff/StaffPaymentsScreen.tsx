import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { AdminNavTabs } from '../../components/common/AdminNavTabs';
import {
  Search,
  CheckCircle2,
  Clock,
  RefreshCw,
  X,
  Building2,
  Receipt,
  User,
  Check,
  ShieldCheck,
  ChevronRight,
  Smartphone,
  Filter,
  Banknote,
  Eye,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
  Layers,
  SlidersHorizontal,
  Calendar,
  CreditCard,
  Store,
  Printer,
} from 'lucide-react';

type SortField = 'timestamp' | 'amount' | 'orderNumber' | 'token' | 'status';
type SortDirection = 'asc' | 'desc';

const isCounterChannel = (method?: string) =>
  method === 'COUNTER' || method === 'CASH' || method === 'COUNTER_UPI';

export const StaffPaymentsScreen: React.FC = () => {
  const { user } = useAuth();
  const isMainAdmin = user?.role === 'MAIN_ADMIN' || user?.role === 'ADMIN';
  const [allPayments, setAllPayments] = useState<any[]>([]);
  const [pendingPayments, setPendingPayments] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>({
    totalCollectedAmount: 0,
    totalCounterCash: 0,
    totalOnlineRevenue: 0,
    totalPendingAmount: 0,
    successfulPaymentsCount: 0,
    counterSuccessfulCount: 0,
    onlineSuccessfulCount: 0,
    pendingPaymentsCount: 0,
    cancelledPaymentsCount: 0,
    allPaymentsCount: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'ALL_LEDGER' | 'PENDING_QUEUE'>('ALL_LEDGER');
  const [methodFilter, setMethodFilter] = useState<'ALL' | 'COUNTER' | 'ONLINE'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SUCCESS' | 'PENDING' | 'CANCELLED'>('ALL');
  
  // Sorting state
  const [sortField, setSortField] = useState<SortField>('timestamp');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  const [processingId, setProcessingId] = useState<string | null>(null);
  const [confirmedReceipt, setConfirmedReceipt] = useState<any | null>(null);
  const [confirmModalPayment, setConfirmModalPayment] = useState<any | null>(null);
  const [selectedReceiptDetail, setSelectedReceiptDetail] = useState<any | null>(null);
  const [cashierNotes, setCashierNotes] = useState('');
  const [now, setNow] = useState<number>(Date.now());

  // Walk-In POS Quick Order State
  const [isPosModalOpen, setIsPosModalOpen] = useState(false);
  const [menuItems, setMenuItems] = useState<any[]>([]);
  const [posCart, setPosCart] = useState<{ [id: string]: number }>({});
  const [posCustomerName, setPosCustomerName] = useState('Walk-in Student');
  const [posCustomerRoll, setPosCustomerRoll] = useState('');
  const [posNotes, setPosNotes] = useState('');
  const [posSearch, setPosSearch] = useState('');
  const [isSubmittingPos, setIsSubmittingPos] = useState(false);

  const fetchMenuItems = async () => {
    try {
      const res = await api.getMenu();
      if (res.success && res.data) {
        setMenuItems(res.data);
      }
    } catch (e) {
      console.error('Failed to load menu for POS:', e);
    }
  };

  const handleOpenPosModal = () => {
    fetchMenuItems();
    setPosCart({});
    setPosCustomerName('Walk-in Customer');
    setPosCustomerRoll('');
    setPosNotes('');
    setIsPosModalOpen(true);
  };

  const handlePosQuantityChange = (itemId: string, delta: number) => {
    setPosCart((prev) => {
      const current = prev[itemId] || 0;
      const next = current + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: next };
    });
  };

  const posCalculatedTotal = useMemo(() => {
    return (Object.entries(posCart) as [string, number][]).reduce((acc, [itemId, qty]) => {
      const item = menuItems.find((m) => m.id === itemId);
      return acc + (item ? item.price * (qty as number) : 0);
    }, 0);
  }, [posCart, menuItems]);

  const handleCreatePosOrder = async () => {
    const items: { menuItemId: string; quantity: number }[] = (Object.entries(posCart) as [string, number][]).map(([menuItemId, quantity]) => ({
      menuItemId,
      quantity,
    }));

    if (items.length === 0) {
      alert('Please select at least one item.');
      return;
    }

    setIsSubmittingPos(true);
    try {
      const res = await api.createPosOrder({
        items,
        customerName: posCustomerName.trim() || 'Walk-in Customer',
        customerRollNo: posCustomerRoll.trim() || undefined,
        notes: posNotes.trim() || 'Walk-in Counter POS Cash Order',
      });

      if (res.success && res.data) {
        setIsPosModalOpen(false);
        setConfirmedReceipt({
          token: res.data.order?.token || res.data.token,
          orderNumber: res.data.order?.orderNumber,
          studentName: posCustomerName.trim() || 'Walk-in Customer',
          total: posCalculatedTotal,
          order: res.data.order,
        });
        await fetchData();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to place POS order.');
    } finally {
      setIsSubmittingPos(false);
    }
  };

  // 1-second interval to update remaining expiry timers
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const fetchData = useCallback(async () => {
    try {
      const [pendingRes, todayRes] = await Promise.all([
        api.getPendingPayments(),
        api.getTodayPayments(),
      ]);

      if (pendingRes.success) {
        const rawPending = pendingRes.data;
        const list = Array.isArray(rawPending)
          ? rawPending
          : (rawPending as any)?.orders || [];
        setPendingPayments(list);
      }
      if (todayRes.success) {
        const rawToday = todayRes.data;
        const historyList = Array.isArray(rawToday)
          ? rawToday
          : (rawToday as any)?.history || [];
        setAllPayments(historyList);
        if ((rawToday as any)?.summary) {
          setSummary((rawToday as any).summary);
        } else {
          const collected = (todayRes as any).totalCollected ?? 0;
          setSummary((prev: any) => ({ ...prev, totalCollectedAmount: collected }));
        }
      }
    } catch (err) {
      console.error('Failed to load payments data:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 4000);
    return () => clearInterval(interval);
  }, [fetchData]);

  const handleConfirmPayment = async () => {
    if (!confirmModalPayment) return;
    const targetId = confirmModalPayment.paymentId || confirmModalPayment.id || confirmModalPayment.orderId;
    setProcessingId(confirmModalPayment.id);
    try {
      const res = await api.confirmCounterPayment(targetId, {
        notes: cashierNotes || 'Counter Cash/UPI collected',
        counterId: 'Counter-1',
      });

      if (res.success) {
        setConfirmedReceipt(res.data);
        setConfirmModalPayment(null);
        setCashierNotes('');
        await fetchData();
      } else {
        alert((res as any).message || 'Failed to confirm payment.');
      }
    } catch (err: any) {
      alert(err.message || 'Failed to confirm payment.');
    } finally {
      setProcessingId(null);
    }
  };

  const handleQuickConfirm = (payment: any) => {
    setConfirmModalPayment(payment);
    setCashierNotes('');
  };

  const handleSortToggle = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('desc');
    }
  };

  // Processed and sorted all payments list
  const processedPayments = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    // 1. Filter
    const filtered = allPayments.filter((p) => {
      const matchesSearch =
        !q ||
        p.orderNumber?.toLowerCase().includes(q) ||
        p.studentName?.toLowerCase().includes(q) ||
        p.studentNumber?.toLowerCase().includes(q) ||
        p.studentRollNo?.toLowerCase().includes(q) ||
        p.studentEmail?.toLowerCase().includes(q) ||
        p.token?.toLowerCase().includes(q) ||
        p.transactionRef?.toLowerCase().includes(q) ||
        p.verifiedByName?.toLowerCase().includes(q) ||
        String(p.amount).includes(q);

      const matchesMethod =
        methodFilter === 'ALL' ||
        (methodFilter === 'COUNTER' && isCounterChannel(p.method)) ||
        (methodFilter === 'ONLINE' && !isCounterChannel(p.method));

      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'SUCCESS' && p.status === 'SUCCESS') ||
        (statusFilter === 'PENDING' && p.status === 'PENDING') ||
        (statusFilter === 'CANCELLED' && (p.status === 'CANCELLED' || p.status === 'EXPIRED' || p.status === 'FAILED'));

      return matchesSearch && matchesMethod && matchesStatus;
    });

    // 2. Sort
    return filtered.sort((a, b) => {
      let comparison = 0;
      if (sortField === 'timestamp') {
        const timeA = new Date(a.paidAt || a.createdAt || 0).getTime();
        const timeB = new Date(b.paidAt || b.createdAt || 0).getTime();
        comparison = timeA - timeB;
      } else if (sortField === 'amount') {
        const amountA = Number(a.amount ?? a.total ?? 0);
        const amountB = Number(b.amount ?? b.total ?? 0);
        comparison = amountA - amountB;
      } else if (sortField === 'orderNumber') {
        const numA = String(a.orderNumber || '');
        const numB = String(b.orderNumber || '');
        comparison = numA.localeCompare(numB);
      } else if (sortField === 'token') {
        const tokA = String(a.token || '');
        const tokB = String(b.token || '');
        comparison = tokA.localeCompare(tokB);
      } else if (sortField === 'status') {
        const statA = String(a.status || '');
        const statB = String(b.status || '');
        comparison = statA.localeCompare(statB);
      }

      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [allPayments, searchQuery, methodFilter, statusFilter, sortField, sortDirection]);

  // Filtered pending queue for quick-actions tab
  const filteredPending = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return pendingPayments.filter((p) => {
      return (
        !q ||
        p.orderNumber?.toLowerCase().includes(q) ||
        p.studentName?.toLowerCase().includes(q) ||
        p.studentNumber?.toLowerCase().includes(q) ||
        p.studentRollNo?.toLowerCase().includes(q) ||
        p.transactionRef?.toLowerCase().includes(q) ||
        p.token?.toLowerCase().includes(q) ||
        String(p.amount ?? p.total).includes(q)
      );
    });
  }, [pendingPayments, searchQuery]);

  return (
    <>
      <AdminNavTabs />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* 1. Header with Financial Visibility Totals */}
      <div className="bg-slate-900 text-white p-6 rounded-3xl shadow-xl space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-center space-x-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-slate-950 font-black shadow-lg">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h1 className="text-xl font-black tracking-tight">Payments & Cashier Ledger</h1>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-400 text-slate-950 uppercase tracking-wide">
                  Complete Visibility
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5 max-w-xl">
                Unified live ledger of all pending, verified, and historical transactions across Pay-at-Counter cash and online digital gateways.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={isMainAdmin ? '/admin/pos' : '/staff/pos'}
              className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-950 text-xs font-black flex items-center space-x-2 transition shadow-md"
            >
              <Store className="w-4 h-4 text-orange-600" />
              <span>Open Full Counter POS →</span>
            </Link>

            <button
              onClick={handleOpenPosModal}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-500 hover:to-orange-600 text-slate-950 text-xs font-black flex items-center space-x-2 transition shadow-md transform active:scale-98"
            >
              <Banknote className="w-4 h-4" />
              <span>+ Quick Walk-In Cash</span>
            </button>

            <button
              onClick={fetchData}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center space-x-2 transition border border-slate-700 shadow-xs"
              title="Refresh All Records"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh Ledger</span>
            </button>
          </div>
        </div>

        {/* Multi-Channel Financial Metric Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-800">
          {/* Total Collected / Verified Revenue */}
          <div className="p-3.5 rounded-2xl bg-slate-800/90 border border-slate-700/80 text-left space-y-1">
            <span className="text-[10px] text-emerald-400 uppercase font-extrabold tracking-wider block">
              Total Revenue Paid
            </span>
            <div className="text-xl font-black text-emerald-400 font-mono tracking-tight">
              ₹{(summary.totalCollectedAmount ?? 0).toFixed(2)}
            </div>
            <span className="text-[10px] text-slate-400 block font-medium">
              {summary.successfulPaymentsCount ?? allPayments.filter((p) => p.status === 'SUCCESS').length} verified transactions
            </span>
          </div>

          {/* Counter Cash Collected */}
          <div className="p-3.5 rounded-2xl bg-slate-800/90 border border-slate-700/80 text-left space-y-1">
            <span className="text-[10px] text-amber-400 uppercase font-extrabold tracking-wider block flex items-center space-x-1">
              <Banknote className="w-3 h-3 text-amber-400" />
              <span>Counter Cash</span>
            </span>
            <div className="text-xl font-black text-amber-400 font-mono tracking-tight">
              ₹{(summary.totalCounterCash ?? 0).toFixed(2)}
            </div>
            <span className="text-[10px] text-slate-400 block font-medium">
              {summary.counterSuccessfulCount ?? 0} counter orders paid
            </span>
          </div>

          {/* Online Gateway Revenue */}
          <div className="p-3.5 rounded-2xl bg-slate-800/90 border border-slate-700/80 text-left space-y-1">
            <span className="text-[10px] text-indigo-400 uppercase font-extrabold tracking-wider block flex items-center space-x-1">
              <Smartphone className="w-3 h-3 text-indigo-400" />
              <span>Online UPI / Card</span>
            </span>
            <div className="text-xl font-black text-indigo-400 font-mono tracking-tight">
              ₹{(summary.totalOnlineRevenue ?? 0).toFixed(2)}
            </div>
            <span className="text-[10px] text-slate-400 block font-medium">
              {summary.onlineSuccessfulCount ?? 0} online orders paid
            </span>
          </div>

          {/* Pending Counter Due */}
          <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-left space-y-1">
            <span className="text-[10px] text-amber-300 uppercase font-extrabold tracking-wider block flex items-center space-x-1">
              <Clock className="w-3 h-3 text-amber-300" />
              <span>Pending Counter Due</span>
            </span>
            <div className="text-xl font-black text-amber-300 font-mono tracking-tight">
              ₹{(summary.totalPendingAmount ?? pendingPayments.reduce((s, p) => s + (p.amount ?? p.total ?? 0), 0)).toFixed(2)}
            </div>
            <span className="text-[10px] text-amber-200/80 block font-medium">
              {pendingPayments.length} awaiting cashier confirm
            </span>
          </div>

          {/* All Records in Ledger */}
          <div className="p-3.5 rounded-2xl bg-slate-800/90 border border-slate-700/80 text-left space-y-1 col-span-2 sm:col-span-1">
            <span className="text-[10px] text-slate-400 uppercase font-extrabold tracking-wider block flex items-center space-x-1">
              <Layers className="w-3 h-3 text-slate-400" />
              <span>All Ledger Records</span>
            </span>
            <div className="text-xl font-black text-white font-mono tracking-tight">
              {allPayments.length}
            </div>
            <span className="text-[10px] text-slate-400 block font-medium">
              Total historical & live orders
            </span>
          </div>
        </div>
      </div>

      {/* 2. Navigation Tabs, Search & Filters Bar */}
      <div className="space-y-4">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          {/* Main View Tabs */}
          <div className="flex space-x-2 bg-slate-200/80 p-1.5 rounded-2xl w-full sm:w-auto overflow-x-auto">
            <button
              onClick={() => setActiveTab('ALL_LEDGER')}
              className={`px-5 py-2.5 rounded-xl text-xs font-bold transition flex items-center space-x-2 shrink-0 ${
                activeTab === 'ALL_LEDGER'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Receipt className="w-4 h-4 text-emerald-600" />
              <span>All Payments Ledger ({allPayments.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('PENDING_QUEUE')}
              className={`px-5 py-2.5 rounded-xl text-xs font-bold transition flex items-center space-x-2 shrink-0 ${
                activeTab === 'PENDING_QUEUE'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock className="w-4 h-4 text-amber-600" />
              <span>Cashier Verification Queue ({pendingPayments.length})</span>
              {pendingPayments.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 font-black text-[10px]">
                  {pendingPayments.length}
                </span>
              )}
            </button>
          </div>

          {/* Search Input */}
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
            <input
              type="text"
              placeholder="Search student, token, order #, ref, amount..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-amber-500 shadow-xs font-medium"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-3 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Filter & Sorting Controls when in All Ledger tab */}
        {activeTab === 'ALL_LEDGER' && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
            {/* Left: Channel & Status Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-500 flex items-center space-x-1 mr-1">
                <Filter className="w-3.5 h-3.5 text-slate-400" />
                <span>Channel:</span>
              </span>

              <button
                onClick={() => setMethodFilter('ALL')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                  methodFilter === 'ALL'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                All Channels ({allPayments.length})
              </button>

              <button
                onClick={() => setMethodFilter('COUNTER')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 ${
                  methodFilter === 'COUNTER'
                    ? 'bg-amber-500 text-slate-950 font-black shadow-xs'
                    : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
                }`}
              >
                <Banknote className="w-3 h-3" />
                <span>Counter Cash / POS ({allPayments.filter((p) => isCounterChannel(p.method)).length})</span>
              </button>

              <button
                onClick={() => setMethodFilter('ONLINE')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 ${
                  methodFilter === 'ONLINE'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-indigo-50 text-indigo-800 hover:bg-indigo-100 border border-indigo-200'
                }`}
              >
                <Smartphone className="w-3 h-3" />
                <span>Online UPI ({allPayments.filter((p) => !isCounterChannel(p.method)).length})</span>
              </button>

              {/* Status Pills */}
              <div className="h-4 w-px bg-slate-200 mx-1 hidden sm:block" />

              <span className="text-xs font-bold text-slate-500 hidden sm:inline">Status:</span>

              <button
                onClick={() => setStatusFilter('ALL')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  statusFilter === 'ALL' ? 'bg-slate-200 text-slate-900 font-extrabold' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                All
              </button>

              <button
                onClick={() => setStatusFilter('SUCCESS')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition flex items-center space-x-1 ${
                  statusFilter === 'SUCCESS' ? 'bg-emerald-100 text-emerald-900 font-extrabold border border-emerald-300' : 'text-emerald-700 hover:bg-emerald-50'
                }`}
              >
                <Check className="w-3 h-3" />
                <span>Paid / Verified</span>
              </button>

              <button
                onClick={() => setStatusFilter('PENDING')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition flex items-center space-x-1 ${
                  statusFilter === 'PENDING' ? 'bg-amber-100 text-amber-900 font-extrabold border border-amber-300' : 'text-amber-700 hover:bg-amber-50'
                }`}
              >
                <Clock className="w-3 h-3" />
                <span>Pending</span>
              </button>

              <button
                onClick={() => setStatusFilter('CANCELLED')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  statusFilter === 'CANCELLED' ? 'bg-slate-200 text-slate-900 font-extrabold' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Cancelled / Expired
              </button>
            </div>

            {/* Right: Quick Sort Dropdown / Direction */}
            <div className="flex items-center space-x-2 text-xs">
              <span className="text-slate-400 font-medium flex items-center space-x-1">
                <SlidersHorizontal className="w-3 h-3" />
                <span>Sort:</span>
              </span>
              <button
                onClick={() => handleSortToggle('timestamp')}
                className={`px-2.5 py-1 rounded-lg font-bold flex items-center space-x-1 border transition ${
                  sortField === 'timestamp'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>Timestamp</span>
                {sortField === 'timestamp' && (
                  sortDirection === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />
                )}
              </button>

              <button
                onClick={() => handleSortToggle('amount')}
                className={`px-2.5 py-1 rounded-lg font-bold flex items-center space-x-1 border transition ${
                  sortField === 'amount'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>Amount</span>
                {sortField === 'amount' && (
                  sortDirection === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 3. Main Content Views */}
      {activeTab === 'PENDING_QUEUE' ? (
        /* Dedicated Unpaid Cashier Counter Queue */
        <div className="space-y-4">
          {filteredPending.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 shadow-xs space-y-3">
              <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-slate-800 text-base">No Pending Counter Payments</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                All Pay-at-Counter orders have been confirmed by the cashier or no unpaid reservations are currently active.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredPending.map((p, pIdx) => {
                const expiresTimestamp = new Date(p.expiresAt).getTime();
                const remainingSeconds = Math.max(0, Math.floor((expiresTimestamp - now) / 1000));
                const mins = Math.floor(remainingSeconds / 60);
                const secs = remainingSeconds % 60;
                const isExpiringSoon = remainingSeconds < 180;

                return (
                  <div
                    key={p.id || p.orderId || p.orderNumber || p.transactionRef || `pending-${pIdx}`}
                    className="bg-white rounded-3xl p-5 border-2 border-amber-300 shadow-sm flex flex-col justify-between space-y-4 hover:shadow-md transition"
                  >
                    <div>
                      {/* Top Bar: Order Number & Expiration */}
                      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                        <div className="flex items-center space-x-2">
                          <span className="font-mono font-black text-sm text-slate-900">
                            #{p.orderNumber}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 font-extrabold text-[10px]">
                            AWAITING PAYMENT
                          </span>
                        </div>

                        {/* Expiry timer */}
                        <div
                          className={`flex items-center space-x-1 px-2.5 py-1 rounded-lg text-xs font-mono font-bold ${
                            isExpiringSoon
                              ? 'bg-red-100 text-red-700 animate-pulse'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {mins}:{secs < 10 ? `0${secs}` : secs}
                          </span>
                        </div>
                      </div>

                      {/* Student Info */}
                      <div className="pt-2 pb-2">
                        <div className="bg-slate-100/90 rounded-2xl p-2.5 flex items-center justify-between gap-2 border border-slate-200/80">
                          <div className="flex items-center space-x-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-700 flex items-center justify-center font-bold text-xs shrink-0">
                              <User className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-black text-slate-900 truncate">
                                {p.studentName || 'Student'}
                              </div>
                              <div className="text-[10px] font-mono text-slate-500 truncate">
                                {p.studentNumber ? `ID: ${p.studentNumber}` : p.studentEmail ? p.studentEmail : 'Student Customer'}
                              </div>
                            </div>
                          </div>
                          <span className="text-[10px] font-mono text-slate-500 bg-white px-2 py-0.5 rounded-lg border border-slate-200 shrink-0">
                            Ref: {p.transactionRef?.slice(-6) || p.id?.slice(-6)}
                          </span>
                        </div>
                      </div>

                      {/* Items breakdown */}
                      <div className="bg-slate-50 rounded-2xl p-3 space-y-1.5 text-xs text-slate-700 my-2">
                        {p.items?.map((it: any, itIdx: number) => (
                          <div key={it.id || it.itemId || `${it.name || 'item'}-${itIdx}`} className="flex justify-between items-center">
                            <span className="font-medium text-slate-800">
                              {it.quantity}x {it.name}
                            </span>
                            <span className="font-mono text-slate-600">
                              ₹{(((it.price ?? 0) * (it.quantity ?? 1))).toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Amount & Confirm Action */}
                    <div className="pt-2 border-t border-slate-100 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-slate-500 font-semibold uppercase">
                          Amount to Collect:
                        </span>
                        <span className="text-xl font-black text-amber-600 font-mono">
                          ₹{(p.amount ?? p.total ?? 0).toFixed(2)}
                        </span>
                      </div>

                      <button
                        onClick={() => handleQuickConfirm(p)}
                        className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-amber-500 via-amber-600 to-orange-500 hover:from-amber-600 hover:via-orange-500 hover:to-orange-600 text-slate-950 font-black text-xs shadow-md hover:shadow-lg flex items-center justify-center space-x-2 transition transform active:scale-98 border border-amber-300/40"
                      >
                        <ShieldCheck className="w-4 h-4 text-slate-950 shrink-0" />
                        <span>Verify & Collect ₹{(p.amount ?? p.total ?? 0).toFixed(2)}</span>
                        <ChevronRight className="w-3.5 h-3.5 ml-auto text-slate-900/70" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Comprehensive Table / Ledger of ALL Payments Sorted by Timestamp */
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
          {/* Table Header Summary Bar */}
          <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                  Payment Ledger Records ({processedPayments.length} of {allPayments.length})
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-700 font-mono text-[10px] font-bold">
                  Sorted by {sortField.toUpperCase()} ({sortDirection.toUpperCase()})
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Displays all historical and pending payment entries across all channels with full financial audit details.
              </p>
            </div>

            <div className="flex items-center space-x-4 text-xs font-mono">
              <div className="text-slate-600 font-semibold">
                Showing: <span className="font-bold text-slate-900">{processedPayments.length} records</span>
              </div>
              <div className="text-emerald-700 font-black bg-emerald-50 px-3 py-1 rounded-xl border border-emerald-200">
                Sum: ₹{processedPayments.reduce((sum, it) => sum + (it.status === 'SUCCESS' ? (it.amount || 0) : 0), 0).toFixed(2)}
              </div>
            </div>
          </div>

          {/* Ledger Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100/80 text-[11px] font-extrabold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                  <th
                    className="py-3.5 px-4 cursor-pointer hover:bg-slate-200/80 transition select-none"
                    onClick={() => handleSortToggle('timestamp')}
                  >
                    <div className="flex items-center space-x-1.5">
                      <span>Date & Timestamp</span>
                      {sortField === 'timestamp' ? (
                        sortDirection === 'desc' ? <ArrowDown className="w-3.5 h-3.5 text-slate-900" /> : <ArrowUp className="w-3.5 h-3.5 text-slate-900" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      )}
                    </div>
                  </th>

                  <th
                    className="py-3.5 px-4 cursor-pointer hover:bg-slate-200/80 transition select-none"
                    onClick={() => handleSortToggle('orderNumber')}
                  >
                    <div className="flex items-center space-x-1.5">
                      <span>Order & Token</span>
                      {sortField === 'orderNumber' ? (
                        sortDirection === 'desc' ? <ArrowDown className="w-3.5 h-3.5 text-slate-900" /> : <ArrowUp className="w-3.5 h-3.5 text-slate-900" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      )}
                    </div>
                  </th>

                  <th className="py-3.5 px-4">Student Customer</th>
                  <th className="py-3.5 px-4">Channel & Method</th>
                  <th className="py-3.5 px-4">Items / Details</th>

                  <th
                    className="py-3.5 px-4 cursor-pointer hover:bg-slate-200/80 transition select-none"
                    onClick={() => handleSortToggle('amount')}
                  >
                    <div className="flex items-center space-x-1.5">
                      <span>Amount</span>
                      {sortField === 'amount' ? (
                        sortDirection === 'desc' ? <ArrowDown className="w-3.5 h-3.5 text-slate-900" /> : <ArrowUp className="w-3.5 h-3.5 text-slate-900" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      )}
                    </div>
                  </th>

                  <th
                    className="py-3.5 px-4 cursor-pointer hover:bg-slate-200/80 transition select-none"
                    onClick={() => handleSortToggle('status')}
                  >
                    <div className="flex items-center space-x-1.5">
                      <span>Status</span>
                      {sortField === 'status' ? (
                        sortDirection === 'desc' ? <ArrowDown className="w-3.5 h-3.5 text-slate-900" /> : <ArrowUp className="w-3.5 h-3.5 text-slate-900" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      )}
                    </div>
                  </th>

                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 text-xs">
                {processedPayments.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-12 text-center text-slate-400">
                      <Receipt className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                      <div className="font-bold text-slate-600 text-sm">No payment records found</div>
                      <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                        No transactions match your current search or status filters. Try clearing search filters or changing the payment channel.
                      </p>
                    </td>
                  </tr>
                ) : (
                  processedPayments.map((p, pIdx) => {
                    const isSuccess = p.status === 'SUCCESS';
                    const isPending = p.status === 'PENDING';
                    const isCounter = isCounterChannel(p.method);
                    const recordTime = p.paidAt || p.confirmedAt || p.createdAt;
                    const dateObj = recordTime ? new Date(recordTime) : new Date();

                    return (
                      <tr
                        key={p.id || p.orderId || p.orderNumber || p.transactionRef || `row-${pIdx}`}
                        className="hover:bg-slate-50/90 transition group"
                      >
                        {/* 1. Date & Timestamp */}
                        <td className="py-3.5 px-4 font-mono">
                          <div className="font-bold text-slate-900">
                            {dateObj.toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {dateObj.toLocaleDateString([], {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </div>
                        </td>

                        {/* 2. Order & Token */}
                        <td className="py-3.5 px-4">
                          <div className="flex items-center space-x-2">
                            <span className="font-mono font-bold text-slate-900">
                              #{p.orderNumber}
                            </span>
                            {p.token ? (
                              <span
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-black font-mono shadow-2xs ${
                                  isCounter
                                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                    : 'bg-indigo-100 text-indigo-900 border border-indigo-300'
                                }`}
                              >
                                {p.token}
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-400 font-mono">No Token</span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 truncate max-w-[140px] mt-0.5">
                            Ref: {p.transactionRef || p.id}
                          </div>
                        </td>

                        {/* 3. Student Customer */}
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-900 truncate max-w-[150px]">
                            {p.studentName || 'Student Customer'}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono truncate max-w-[150px]">
                            {p.studentNumber ? `ID: ${p.studentNumber}` : p.studentEmail || 'Student'}
                          </div>
                        </td>

                        {/* 4. Channel & Method */}
                        <td className="py-3.5 px-4">
                          {p.method === 'CASH' ? (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-[10px] font-extrabold border border-amber-200 shadow-2xs">
                              <Banknote className="w-3 h-3 text-amber-700" />
                              <span>Counter Cash (POS)</span>
                            </span>
                          ) : p.method === 'COUNTER_UPI' ? (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-extrabold border border-emerald-200 shadow-2xs">
                              <Smartphone className="w-3 h-3 text-emerald-700" />
                              <span>Counter UPI (POS)</span>
                            </span>
                          ) : isCounter ? (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-[10px] font-extrabold border border-amber-200 shadow-2xs">
                              <Banknote className="w-3 h-3 text-amber-700" />
                              <span>Pay at Counter</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-900 text-[10px] font-extrabold border border-indigo-200 shadow-2xs">
                              <Smartphone className="w-3 h-3 text-indigo-700" />
                              <span>Online UPI</span>
                            </span>
                          )}
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {p.verifiedByName || (isCounter ? 'Canteen Cashier' : 'Razorpay Gateway')}
                          </div>
                        </td>

                        {/* 5. Items Summary */}
                        <td className="py-3.5 px-4">
                          <div className="text-slate-700 truncate max-w-[180px] font-medium" title={p.itemsSummary}>
                            {p.itemsSummary || 'Canteen Meal Order'}
                          </div>
                          {p.items && p.items.length > 0 && (
                            <div className="text-[10px] text-slate-400">
                              {p.items.length} item{p.items.length !== 1 ? 's' : ''}
                            </div>
                          )}
                        </td>

                        {/* 6. Amount */}
                        <td className="py-3.5 px-4 font-mono">
                          <div
                            className={`text-sm font-black ${
                              isSuccess
                                ? 'text-emerald-600'
                                : isPending
                                ? 'text-amber-600'
                                : 'text-slate-500'
                            }`}
                          >
                            ₹{(p.amount ?? p.total ?? 0).toFixed(2)}
                          </div>
                          <div className="text-[10px] text-slate-400 uppercase">
                            {p.currency || 'INR'}
                          </div>
                        </td>

                        {/* 7. Status */}
                        <td className="py-3.5 px-4">
                          {isSuccess ? (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-bold border border-emerald-200">
                              <Check className="w-3 h-3 text-emerald-700" />
                              <span>Paid & Verified</span>
                            </span>
                          ) : isPending ? (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold border border-amber-300 animate-pulse">
                              <Clock className="w-3 h-3 text-amber-700" />
                              <span>Pending Cashier</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold border border-slate-200">
                              {p.status}
                            </span>
                          )}
                        </td>

                        {/* 8. Actions */}
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end space-x-2">
                            {isPending && isCounter ? (
                              <button
                                onClick={() => handleQuickConfirm(p)}
                                className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 font-black text-xs shadow-xs flex items-center space-x-1 transition active:scale-95"
                                title="Collect cash and issue token"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>Collect ₹{(p.amount ?? p.total ?? 0).toFixed(0)}</span>
                              </button>
                            ) : (
                              <>
                                {p.orderId && isSuccess && (
                                  <Link
                                    to={`${isMainAdmin ? '/admin/pos/receipt' : '/staff/pos/receipt'}/${p.orderId}`}
                                    className="px-2.5 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 border border-orange-200 text-orange-800 font-bold text-xs flex items-center space-x-1 transition"
                                    title="Open Thermal Print Receipt"
                                  >
                                    <Printer className="w-3.5 h-3.5 text-orange-600" />
                                    <span>Print</span>
                                  </Link>
                                )}
                                <button
                                  onClick={() => setSelectedReceiptDetail(p)}
                                  className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center space-x-1 transition"
                                  title="View Receipt and Transaction Audit"
                                >
                                  <Eye className="w-3.5 h-3.5 text-slate-500" />
                                  <span>Receipt</span>
                                </button>
                              </>
                            )}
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
      )}

      {/* 4. Receipt & Transaction Audit Modal */}
      {selectedReceiptDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150 my-8">
            <div className="bg-slate-900 text-white p-6 relative">
              <button
                onClick={() => setSelectedReceiptDetail(null)}
                className="absolute top-4 right-4 text-slate-400 hover:text-white p-1.5 rounded-xl hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="flex items-center space-x-2">
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 font-black text-[10px] uppercase">
                  Payment Ledger Record
                </span>
                <span className="text-xs font-mono text-slate-400">
                  #{selectedReceiptDetail.orderNumber}
                </span>
              </div>
              <h3 className="font-black text-xl tracking-tight mt-1">
                Receipt & Transaction Audit
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Official payment verification and timestamp audit record
              </p>
            </div>

            <div className="p-6 space-y-4 text-xs">
              {/* Token & Amount Banner */}
              <div className="flex items-center justify-between bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Token Number</span>
                  <span className="text-2xl font-black font-mono text-slate-900">
                    {selectedReceiptDetail.token || '---'}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Amount Paid</span>
                  <span className="text-2xl font-black font-mono text-emerald-600">
                    ₹{(selectedReceiptDetail.amount ?? selectedReceiptDetail.total ?? 0).toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Student & Order metadata */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">Customer Student:</span>
                  <span className="font-bold text-slate-900">{selectedReceiptDetail.studentName}</span>
                </div>
                {selectedReceiptDetail.studentNumber && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Student ID / Roll No:</span>
                    <span className="font-mono font-semibold text-slate-700">{selectedReceiptDetail.studentNumber}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Payment Channel:</span>
                  <span className="font-bold text-slate-900">
                    {selectedReceiptDetail.method === 'COUNTER' ? 'Pay at Counter (Cash / Counter UPI)' : 'Online Digital Payment (Razorpay / UPI)'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Transaction Ref:</span>
                  <span className="font-mono font-bold text-slate-800 text-[11px]">
                    {selectedReceiptDetail.transactionRef || selectedReceiptDetail.id}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Payment Status:</span>
                  <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    {selectedReceiptDetail.status}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Verified By:</span>
                  <span className="font-semibold text-slate-800">{selectedReceiptDetail.verifiedByName || 'Canteen Cashier Desk'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Timestamp Recorded:</span>
                  <span className="font-mono text-slate-700">
                    {new Date(selectedReceiptDetail.paidAt || selectedReceiptDetail.createdAt).toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Items summary */}
              <div className="space-y-1.5 pt-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Items in this order:
                </span>
                {selectedReceiptDetail.items && selectedReceiptDetail.items.length > 0 ? (
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 space-y-1 max-h-36 overflow-y-auto">
                    {selectedReceiptDetail.items.map((it: any, itIdx: number) => (
                      <div key={it.id || it.itemId || `${it.name || 'item'}-${itIdx}`} className="flex justify-between text-xs">
                        <span className="font-medium text-slate-800">
                          {it.quantity}x {it.name}
                        </span>
                        <span className="font-mono font-semibold text-slate-700">
                          ₹{(((it.price ?? 0) * (it.quantity ?? 1))).toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 text-slate-700 font-medium">
                    {selectedReceiptDetail.itemsSummary || 'Canteen Meal Order'}
                  </div>
                )}
              </div>

              <div className="pt-2 flex items-center gap-2.5">
                {selectedReceiptDetail.orderId && (
                  <Link
                    to={`${isMainAdmin ? '/admin/pos/receipt' : '/staff/pos/receipt'}/${selectedReceiptDetail.orderId}`}
                    className="flex-1 py-3 px-4 rounded-2xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs flex items-center justify-center space-x-1.5 transition"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Print Thermal Receipt</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedReceiptDetail(null)}
                  className="flex-1 py-3 px-4 rounded-2xl bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 transition"
                >
                  Close Receipt
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. Verification & Cashier Confirmation Modal */}
      {confirmModalPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150 my-8">
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-amber-500 via-amber-500 to-orange-500 text-slate-950 p-6 relative">
              <button
                onClick={() => setConfirmModalPayment(null)}
                className="absolute top-4 right-4 text-slate-900/70 hover:text-black p-1.5 rounded-xl hover:bg-black/10 transition"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="flex items-center space-x-2">
                <span className="px-2.5 py-0.5 rounded-full bg-slate-950 text-amber-400 font-extrabold text-[10px] uppercase tracking-wider">
                  Counter Verification
                </span>
                <span className="text-xs font-mono font-bold text-slate-900">
                  #{confirmModalPayment.orderNumber}
                </span>
              </div>
              <h3 className="font-black text-xl tracking-tight mt-1.5">
                Verify Counter Payment
              </h3>
              <p className="text-xs text-slate-900 font-medium mt-0.5">
                Confirm student identity & exact cash / UPI collection before issuing pickup token
              </p>
            </div>

            <div className="p-6 space-y-4 text-xs">
              {/* Student Identity Verification Card */}
              <div className="bg-amber-50/70 rounded-2xl p-4 border border-amber-200/80 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold text-amber-900 uppercase tracking-wider flex items-center space-x-1.5">
                    <User className="w-3.5 h-3.5 text-amber-700" />
                    <span>Student Identity</span>
                  </span>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-md flex items-center space-x-1">
                    <Check className="w-3 h-3" />
                    <span>Verified Profile</span>
                  </span>
                </div>

                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-base font-black text-slate-900">
                      {confirmModalPayment.studentName || 'Student Customer'}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 text-xs text-slate-600 font-mono mt-0.5">
                      {confirmModalPayment.studentNumber && (
                        <span>ID: <strong className="text-slate-800">{confirmModalPayment.studentNumber}</strong></span>
                      )}
                      {confirmModalPayment.studentEmail && (
                        <span>• {confirmModalPayment.studentEmail}</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Order Reference & Items Summary */}
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between text-[11px] pb-2 border-b border-slate-200">
                  <span className="text-slate-500 font-medium">Order Reference:</span>
                  <span className="font-mono font-bold text-slate-900">
                    #{confirmModalPayment.orderNumber}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] pb-2 border-b border-slate-200">
                  <span className="text-slate-500 font-medium">Canteen Location:</span>
                  <span className="font-bold text-amber-900 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                    {confirmModalPayment.canteenName || 'Assigned Canteen'}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] pb-2 border-b border-slate-200">
                  <span className="text-slate-500 font-medium">Payment Transaction Ref:</span>
                  <span className="font-mono font-bold text-slate-700 bg-white px-2 py-0.5 rounded border border-slate-200">
                    {confirmModalPayment.transactionRef || confirmModalPayment.id}
                  </span>
                </div>

                {/* Items List */}
                <div className="space-y-1 pt-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Ordered Items:
                  </span>
                  {confirmModalPayment.items && confirmModalPayment.items.length > 0 ? (
                    confirmModalPayment.items.map((it: any, itIdx: number) => (
                      <div key={it.id || it.itemId || `${it.name || 'item'}-${itIdx}`} className="flex justify-between items-center text-xs">
                        <span className="font-medium text-slate-800">
                          {it.quantity}x {it.name}
                        </span>
                        <span className="font-mono font-semibold text-slate-600">
                          ₹{(((it.price ?? 0) * (it.quantity ?? 1))).toFixed(2)}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="text-slate-700 font-medium">
                      {confirmModalPayment.itemsSummary || 'Canteen Meal Order'}
                    </div>
                  )}
                </div>
              </div>

              {/* Amount Due & Collection Highlight */}
              <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-2xl p-4.5 border border-slate-700 space-y-2 shadow-inner">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                    Total Amount to Collect
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-[10px] font-mono font-bold">
                    CASH / COUNTER UPI
                  </span>
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-3xl font-black font-mono text-amber-400">
                    ₹{(confirmModalPayment.amount ?? confirmModalPayment.total ?? 0).toFixed(2)}
                  </span>
                  <span className="text-xs text-slate-400">
                    Exact amount required
                  </span>
                </div>
              </div>

              {/* Cashier Notes & Quick Pre-fills */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700 text-xs">
                    Cashier Notes & Verification Method:
                  </label>
                  <span className="text-[10px] text-slate-400">Optional</span>
                </div>

                <div className="flex flex-wrap gap-1.5 mb-1.5">
                  {[
                    'Exact Cash Received',
                    '₹500 Note (Change Returned)',
                    '₹200 Note (Change Returned)',
                    'Counter UPI QR Verified',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCashierNotes(preset)}
                      className={`text-[10px] font-medium px-2 py-0.5 rounded-lg border transition ${
                        cashierNotes === preset
                          ? 'bg-amber-100 border-amber-400 text-amber-900 font-bold'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      + {preset}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  placeholder="e.g. Received exact cash at counter / GPay ref"
                  value={cashierNotes}
                  onChange={(e) => setCashierNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-hidden bg-slate-50/50"
                />
              </div>

              {/* Action Buttons */}
              <div className="pt-2 flex items-center justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setConfirmModalPayment(null)}
                  disabled={processingId !== null}
                  className="px-4 py-3 rounded-2xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-50 transition"
                >
                  Cancel / Review
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPayment}
                  disabled={processingId !== null}
                  className="flex-1 py-3 px-5 rounded-2xl bg-gradient-to-r from-amber-500 via-amber-600 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 font-black text-xs shadow-lg flex items-center justify-center space-x-2 transition transform active:scale-98 border border-amber-300/40"
                >
                  <Check className="w-4 h-4 text-slate-950 shrink-0" />
                  <span>
                    {processingId
                      ? 'Confirming Payment...'
                      : `Confirm ₹${(confirmModalPayment.amount ?? confirmModalPayment.total ?? 0).toFixed(2)} Received & Issue Token`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5b. POS Walk-In Cash Order Modal */}
      {isPosModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 backdrop-blur-xs p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center font-black">
                  <Banknote className="w-6 h-6 text-slate-950" />
                </div>
                <div>
                  <h3 className="font-black text-base leading-tight">Walk-In POS Cash Register</h3>
                  <p className="text-xs text-slate-900/80 font-medium">Create direct counter ticket with immediate cash payment</p>
                </div>
              </div>
              <button
                onClick={() => setIsPosModalOpen(false)}
                className="p-1 rounded-xl text-slate-950 hover:bg-black/10 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              {/* Customer Info Form */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Customer / Student Name</label>
                  <input
                    type="text"
                    value={posCustomerName}
                    onChange={(e) => setPosCustomerName(e.target.value)}
                    placeholder="e.g. Walk-in Customer"
                    className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Student Roll No (Optional)</label>
                  <input
                    type="text"
                    value={posCustomerRoll}
                    onChange={(e) => setPosCustomerRoll(e.target.value)}
                    placeholder="e.g. CS2026-102"
                    className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Item Selector */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold text-slate-900">Select Menu Items</span>
                  <input
                    type="text"
                    value={posSearch}
                    onChange={(e) => setPosSearch(e.target.value)}
                    placeholder="Search menu..."
                    className="px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs w-44 focus:bg-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                  {menuItems
                    .filter((item) =>
                      posSearch
                        ? item.name.toLowerCase().includes(posSearch.toLowerCase()) ||
                          item.categoryName?.toLowerCase().includes(posSearch.toLowerCase())
                        : true
                    )
                    .map((item) => {
                      const qty = posCart[item.id] || 0;
                      return (
                        <div
                          key={item.id}
                          className={`p-2.5 rounded-xl border flex items-center justify-between transition ${
                            qty > 0 ? 'bg-amber-50/70 border-amber-300' : 'bg-slate-50/70 border-slate-200'
                          }`}
                        >
                          <div>
                            <div className="font-bold text-slate-900 leading-tight">{item.name}</div>
                            <div className="text-[11px] text-slate-500 font-medium">₹{item.price}</div>
                          </div>

                          <div className="flex items-center space-x-1.5">
                            {qty > 0 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handlePosQuantityChange(item.id, -1)}
                                  className="w-6 h-6 rounded-lg bg-slate-200 hover:bg-slate-300 font-black text-slate-800 flex items-center justify-center"
                                >
                                  -
                                </button>
                                <span className="w-5 text-center font-bold text-slate-900">{qty}</span>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => handlePosQuantityChange(item.id, 1)}
                              className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 font-bold text-slate-950 text-xs shadow-xs"
                            >
                              + Add
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Order Summary Box */}
              <div className="p-4 bg-slate-900 text-white rounded-2xl space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400 font-semibold border-b border-slate-800 pb-2">
                  <span>Selected Items ({(Object.values(posCart) as number[]).reduce((a, b) => a + b, 0)})</span>
                  <span>Price</span>
                </div>
                {Object.keys(posCart).length === 0 ? (
                  <div className="text-center py-2 text-slate-500 text-xs">No items selected in cart</div>
                ) : (
                  (Object.entries(posCart) as [string, number][]).map(([itemId, qty]) => {
                    const item = menuItems.find((m) => m.id === itemId);
                    return (
                      <div key={itemId} className="flex justify-between text-xs font-medium text-slate-200">
                        <span>
                          {qty}x {item?.name}
                        </span>
                        <span className="font-mono text-amber-400">₹{(item ? item.price * Number(qty) : 0).toFixed(2)}</span>
                      </div>
                    );
                  })
                )}
                <div className="flex justify-between items-center pt-2 border-t border-slate-800 text-sm font-black">
                  <span className="text-amber-400">Total Cash Due:</span>
                  <span className="font-mono text-lg text-emerald-400">₹{posCalculatedTotal.toFixed(2)}</span>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setIsPosModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-100"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={isSubmittingPos || Object.keys(posCart).length === 0}
                onClick={handleCreatePosOrder}
                className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 font-black text-xs flex items-center space-x-2 shadow-lg disabled:opacity-40 transition"
              >
                {isSubmittingPos ? (
                  <RefreshCw className="w-4 h-4 animate-spin text-slate-950" />
                ) : (
                  <Check className="w-4 h-4 text-slate-950" />
                )}
                <span>Charge ₹{posCalculatedTotal.toFixed(2)} Cash & Issue Token</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. Success Receipt Popup */}
      {confirmedReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 text-center space-y-4 shadow-2xl border border-emerald-200 animate-in fade-in zoom-in-95">
            <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-sm">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900">Payment Confirmed!</h3>
              <p className="text-xs text-slate-500 mt-1">
                Order marked PAID and token issued to student
              </p>
            </div>

            <div className="bg-emerald-50 rounded-2xl p-4 border border-emerald-100 space-y-1">
              <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">
                Pickup Token
              </span>
              <span className="text-3xl font-black font-mono text-emerald-700 block">
                {confirmedReceipt.token || confirmedReceipt.order?.token}
              </span>
              <span className="text-xs font-mono font-bold text-slate-700">
                Order #{confirmedReceipt.orderNumber || confirmedReceipt.order?.orderNumber}
              </span>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl text-left space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Student:</span>
                <span className="font-semibold text-slate-900">
                  {confirmedReceipt.studentName || confirmedReceipt.order?.studentName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total Collected:</span>
                <span className="font-mono font-bold text-emerald-600">
                  ₹{(confirmedReceipt.total || confirmedReceipt.order?.total || 0).toFixed(2)}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {(confirmedReceipt.order?.id || confirmedReceipt.orderId) && (
                <Link
                  to={`${isMainAdmin ? '/admin/pos/receipt' : '/staff/pos/receipt'}/${
                    confirmedReceipt.order?.id || confirmedReceipt.orderId
                  }`}
                  className="w-full py-3 rounded-2xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs flex items-center justify-center space-x-2 transition"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Thermal Receipt</span>
                </Link>
              )}
              <button
                onClick={() => setConfirmedReceipt(null)}
                className="w-full py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition"
              >
                Done & Return to Ledger
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </>
  );
};
