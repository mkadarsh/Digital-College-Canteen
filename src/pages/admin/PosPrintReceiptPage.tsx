import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Printer,
  RefreshCw,
  Search,
  AlertTriangle,
  Store,
  ReceiptText,
  SlidersHorizontal,
} from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { AdminNavTabs } from '../../components/common/AdminNavTabs';
import {
  PosReceiptData,
  PosThermalReceipt,
  ThermalPaperWidth,
} from '../../components/pos/PosThermalReceipt';
import { loadPosOfflineQueue } from '../../utils/posOfflineQueue';

interface LocationState {
  receiptData?: PosReceiptData;
}

export const PosPrintReceiptPage: React.FC = () => {
  const { orderId } = useParams<{ orderId?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const isMainAdmin = user?.role === 'MAIN_ADMIN' || user?.role === 'ADMIN';
  const basePosPath = isMainAdmin ? '/admin/pos' : '/staff/pos';
  const baseReceiptPath = isMainAdmin ? '/admin/pos/receipt' : '/staff/pos/receipt';

  const stateReceipt = (location.state as LocationState | null)?.receiptData || null;

  const [receiptData, setReceiptData] = useState<PosReceiptData | null>(stateReceipt);
  const [recentOrders, setRecentOrders] = useState<any[]>([]);
  const [historySearch, setHistorySearch] = useState<string>('');
  const [isLoadingOrder, setIsLoadingOrder] = useState<boolean>(Boolean(orderId && !stateReceipt));
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Thermal printer configuration controls
  const [paperWidth, setPaperWidth] = useState<ThermalPaperWidth>('80mm');
  const [copyLabel, setCopyLabel] = useState<string>('CUSTOMER COPY');
  const [showUnitRate, setShowUnitRate] = useState<boolean>(true);

  const loadOrderById = useCallback(
    async (targetId: string) => {
      setIsLoadingOrder(true);
      setError(null);

      // 1. Check offline local queue first if localId matches
      const offlineEntry = loadPosOfflineQueue().find(
        (entry) => entry.localId === targetId || entry.tempToken === targetId
      );
      if (offlineEntry) {
        setReceiptData({
          order: {
            id: offlineEntry.localId,
            orderNumber: offlineEntry.tempToken,
            canteenId: offlineEntry.canteenId,
            canteenName: offlineEntry.canteenName,
            businessDate: new Date(offlineEntry.queuedAt).toISOString().slice(0, 10),
            studentName: offlineEntry.payload.customerName || 'Walk-in Student',
            rollNumber: offlineEntry.payload.rollNumber,
            paymentMethod: offlineEntry.payload.paymentMethod,
            tax: offlineEntry.taxAmount,
            serviceFee: offlineEntry.serviceFee,
            subtotal: offlineEntry.subtotal,
            total: offlineEntry.total,
            orderSource: 'COUNTER_POS',
            createdAt: offlineEntry.queuedAt,
          },
          items: offlineEntry.itemSnapshots,
          payment: {
            method: offlineEntry.payload.paymentMethod,
            status: 'QUEUED_OFFLINE',
          },
          token: offlineEntry.tempToken,
          emergencyOverrideUsed: Boolean(offlineEntry.payload.emergencyOverride),
          isOfflineQueued: true,
        });
        setIsLoadingOrder(false);
        return;
      }

      // 2. Fetch authoritative order record & QR code from backend
      try {
        const res = await api.getOrderById(targetId);
        if (res.success && res.data?.order) {
          const ord = res.data.order;
          setReceiptData({
            order: ord,
            items: res.data.items || [],
            payment: res.data.payment || null,
            token: ord.token || 'PENDING',
            qrDataUrl: res.data.qrDataUrl || null,
            qrPayload: ord.qrPayload || null,
          });
        } else {
          setError('Receipt record could not be found.');
        }
      } catch (err: any) {
        setError(err?.message || 'Failed to load order details for receipt printing.');
      } finally {
        setIsLoadingOrder(false);
      }
    },
    []
  );

  // Sync router state / orderId param changes
  useEffect(() => {
    if (stateReceipt && (!orderId || stateReceipt.order?.id === orderId || stateReceipt.order?.orderNumber === orderId)) {
      setReceiptData(stateReceipt);
      setIsLoadingOrder(false);
      setError(null);
      return;
    }

    if (orderId) {
      loadOrderById(orderId);
    }
  }, [orderId, stateReceipt, loadOrderById]);

  // Load recent POS / paid counter orders for quick reprinting
  const fetchRecentReceipts = useCallback(async () => {
    setIsLoadingHistory(true);
    try {
      const res = await api.getTodayPayments();
      if (res.success) {
        const raw: any = res.data;
        const history: any[] = Array.isArray(raw) ? raw : raw?.history || [];
        const paidWithOrder = history.filter((item) => item.orderId && item.status === 'SUCCESS');
        setRecentOrders(paidWithOrder);

        // If user opened /pos/receipt directly with no orderId and no state, auto-select latest order
        if (!orderId && !stateReceipt && paidWithOrder.length > 0) {
          loadOrderById(paidWithOrder[0].orderId);
        }
      }
    } catch {
      // Non-fatal; direct state receipts still render offline
    } finally {
      setIsLoadingHistory(false);
    }
  }, [orderId, stateReceipt, loadOrderById]);

  useEffect(() => {
    fetchRecentReceipts();
  }, [fetchRecentReceipts]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const list = recentOrders.slice(0, 40);
    if (!q) return list;
    return list.filter(
      (entry) =>
        (entry.token || '').toLowerCase().includes(q) ||
        (entry.orderNumber || '').toLowerCase().includes(q) ||
        (entry.studentName || '').toLowerCase().includes(q) ||
        (entry.itemsSummary || '').toLowerCase().includes(q)
    );
  }, [recentOrders, historySearch]);

  const handleSelectOrder = (selectedOrderId: string) => {
    navigate(`${baseReceiptPath}/${selectedOrderId}`);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white text-slate-900">
      {/* Screen-Only Navigation & Thermal Printer Workspace Toolbar */}
      <div className="print:hidden">
        {isMainAdmin && <AdminNavTabs />}

        <div className="bg-slate-900 text-white border-b border-slate-800">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <Link
                to={basePosPath}
                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition shrink-0"
                title="Back to Counter POS"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <div className="w-9 h-9 rounded-lg bg-orange-500 text-slate-950 flex items-center justify-center shrink-0">
                <Printer className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">
                  POS Print Receipt
                </h1>
                <p className="text-xs text-slate-400 truncate">
                  Thermal printer layout · {paperWidth} roll format · CSS print media enabled
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <Link
                to={basePosPath}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
              >
                <Store className="w-3.5 h-3.5 text-orange-400" />
                <span>Counter POS</span>
              </Link>
              <button
                type="button"
                onClick={handlePrint}
                disabled={!receiptData}
                className="px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:bg-slate-700 disabled:text-slate-500 text-slate-950 text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Receipt ({paperWidth})</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Container */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 print:max-w-none print:p-0">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start print:block">
          {/* Left Panel (Screen Only): Thermal Roll Settings & Recent POS Orders */}
          <aside className="print:hidden lg:col-span-4 space-y-4">
            {/* Printer Format Controls */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-slate-500" />
                  <span>Thermal Roll Settings</span>
                </h2>
                <span className="text-xs font-mono text-slate-500">ESC/POS CSS</span>
              </div>

              {/* Paper Width Segmented Control */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Printer Paper Width
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setPaperWidth('80mm')}
                    className={`py-2 px-3 rounded-md text-xs font-semibold transition cursor-pointer ${
                      paperWidth === '80mm'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    80mm Standard
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaperWidth('58mm')}
                    className={`py-2 px-3 rounded-md text-xs font-semibold transition cursor-pointer ${
                      paperWidth === '58mm'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    58mm Compact
                  </button>
                </div>
              </div>

              {/* Copy Type Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Receipt Copy Header
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { value: 'CUSTOMER COPY', label: 'Customer Copy' },
                    { value: 'KITCHEN COPY', label: 'Kitchen Copy' },
                    { value: 'DUPLICATE REPRINT', label: 'Duplicate Reprint' },
                    { value: '', label: 'No Banner' },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setCopyLabel(opt.value)}
                      className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                        copyLabel === opt.value
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Unit Rate Toggle (80mm only) */}
              {paperWidth === '80mm' && (
                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <div>
                    <div className="text-xs font-semibold text-slate-800">Show Item Unit Rate</div>
                    <div className="text-[11px] text-slate-500">
                      Display per-unit price column on 80mm slips
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowUnitRate((prev) => !prev)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                      showUnitRate
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {showUnitRate ? 'Shown' : 'Hidden'}
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handlePrint}
                disabled={!receiptData}
                className="w-full py-2.5 px-4 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Receipt</span>
              </button>
            </div>

            {/* Recent POS / Counter Receipts List */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ReceiptText className="w-4 h-4 text-slate-500" />
                  <span>Recent Paid Orders</span>
                </h2>
                <button
                  type="button"
                  onClick={fetchRecentReceipts}
                  disabled={isLoadingHistory}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingHistory ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Filter by token, order #, student..."
                  className="w-full pl-8 pr-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-900 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {isLoadingHistory && recentOrders.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500">
                    Loading recent orders...
                  </div>
                ) : filteredHistory.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500">
                    No matching paid orders found.
                  </div>
                ) : (
                  filteredHistory.map((entry) => {
                    const isSelected =
                      receiptData?.order?.id === entry.orderId ||
                      receiptData?.order?.orderNumber === entry.orderNumber;
                    return (
                      <button
                        key={entry.id || entry.orderId}
                        type="button"
                        onClick={() => handleSelectOrder(entry.orderId)}
                        className={`w-full text-left px-3 py-2.5 transition flex items-center justify-between gap-2 cursor-pointer ${
                          isSelected ? 'bg-orange-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                            <span className="font-mono text-orange-700">
                              #{entry.token || '---'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{entry.studentName || 'Walk-in'}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            #{entry.orderNumber} · {entry.method || 'CASH'}
                          </div>
                        </div>
                        <div className="text-right shrink-0 font-mono text-xs font-bold text-slate-900">
                          ₹{Number(entry.amount || 0).toFixed(2)}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </aside>

          {/* Right Panel: Thermal Receipt Print Stage (Prints exclusively on @media print) */}
          <section className="lg:col-span-8 print:w-full">
            <div className="bg-slate-200/80 print:bg-white rounded-xl border border-slate-300 print:border-none p-6 sm:p-10 print:p-0 min-h-[520px] print:min-h-0 flex flex-col items-center justify-center">
              {isLoadingOrder ? (
                <div className="print:hidden text-center space-y-3 py-12">
                  <RefreshCw className="w-7 h-7 text-orange-600 animate-spin mx-auto" />
                  <p className="text-xs font-semibold text-slate-600">
                    Preparing thermal receipt & verification QR code...
                  </p>
                </div>
              ) : error ? (
                <div className="print:hidden bg-white rounded-xl border border-rose-200 p-8 max-w-md text-center space-y-3">
                  <AlertTriangle className="w-8 h-8 text-rose-600 mx-auto" />
                  <h2 className="text-sm font-bold text-slate-900">Unable to Load Receipt</h2>
                  <p className="text-xs text-slate-600">{error}</p>
                  <Link
                    to={basePosPath}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Return to Counter POS</span>
                  </Link>
                </div>
              ) : !receiptData ? (
                <div className="print:hidden bg-white rounded-xl border border-slate-200 p-8 max-w-md text-center space-y-3">
                  <Printer className="w-8 h-8 text-slate-400 mx-auto" />
                  <h2 className="text-sm font-bold text-slate-900">No Order Selected</h2>
                  <p className="text-xs text-slate-600">
                    Select a paid order from Recent Paid Orders on the left or create a walk-in order in Counter POS.
                  </p>
                  <Link
                    to={basePosPath}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-orange-600 text-white text-xs font-semibold"
                  >
                    <Store className="w-3.5 h-3.5" />
                    <span>Open Counter POS</span>
                  </Link>
                </div>
              ) : (
                <div className="space-y-3 print:space-y-0 w-full flex flex-col items-center">
                  <div className="print:hidden text-xs text-slate-600 font-medium flex items-center gap-2">
                    <span>Thermal Print Preview</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-semibold text-slate-800">{paperWidth} Roll</span>
                    <span aria-hidden="true">·</span>
                    <span>Token #{receiptData.token}</span>
                  </div>

                  {/* Actual Thermal Paper Sheet */}
                  <div className="bg-white shadow-lg print:shadow-none border border-slate-300 print:border-none">
                    <PosThermalReceipt
                      id="pos-print-receipt-sheet"
                      data={receiptData}
                      paperWidth={paperWidth}
                      copyLabel={copyLabel || undefined}
                      showUnitRate={showUnitRate}
                      cashierName={user?.name}
                    />
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
