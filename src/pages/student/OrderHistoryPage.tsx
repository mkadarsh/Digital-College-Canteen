import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { Order } from '../../types';
import {
  Clock,
  CheckCircle2,
  ChevronRight,
  QrCode,
  AlertCircle,
  X,
  ArrowRight,
  RefreshCw,
  Receipt,
  Utensils,
  CheckCheck,
  Search,
  Check,
  CreditCard,
  Building2,
  XCircle,
} from 'lucide-react';

export const OrderHistoryPage: React.FC = () => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedQR, setSelectedQR] = useState<{ token: string; qrDataUrl: string } | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PAID' | 'PENDING' | 'CLAIMED'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchOrders = async () => {
    setIsLoading(true);
    try {
      const res = await api.getOrders();
      if (res.success) {
        setOrders(res.data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  const openQRModal = async (order: Order) => {
    try {
      const res = await api.getOrderById(order.id);
      if (res.success) {
        setSelectedQR({
          token: order.token || '',
          qrDataUrl: res.data.qrDataUrl,
        });
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Helper function to render subtle color-coded status badges
  const renderStatusBadge = (order: Order, _variant?: 'compact' | 'detailed') => {
    const isPaid = order.paymentStatus === 'SUCCESS' && order.orderStatus !== 'CLAIMED' && order.orderStatus !== 'CANCELLED' && order.orderStatus !== 'EXPIRED';
    const isPending = order.orderStatus === 'PAYMENT_PENDING' || order.paymentStatus === 'PENDING';
    const isClaimed = order.orderStatus === 'CLAIMED';
    const isCancelled = order.orderStatus === 'CANCELLED' || order.paymentStatus === 'CANCELLED';
    const isExpired = order.orderStatus === 'EXPIRED';

    if (isPending) {
      return (
        <span className="text-xs font-semibold text-amber-700 whitespace-nowrap">
          {order.paymentMethod === 'COUNTER' ? 'Pending · Pay at Counter' : 'Payment Pending'}
        </span>
      );
    }

    if (isClaimed) {
      return (
        <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">
          Claimed · Collected
        </span>
      );
    }

    if (isPaid) {
      let subLabel = 'Paid';
      if (order.orderStatus === 'READY_FOR_PICKUP') {
        subLabel = 'Paid · Ready for Pickup';
      } else if (order.orderStatus === 'PREPARING') {
        subLabel = 'Paid · In Kitchen';
      } else if (order.orderStatus === 'PLACED') {
        subLabel = 'Paid · Order Placed';
      }

      return (
        <span className="text-xs font-bold text-emerald-700 whitespace-nowrap">
          {subLabel}
        </span>
      );
    }

    if (isCancelled) {
      return (
        <span className="text-xs font-semibold text-rose-600 whitespace-nowrap">
          Cancelled
        </span>
      );
    }

    if (isExpired) {
      return (
        <span className="text-xs font-semibold text-slate-400 whitespace-nowrap">
          Expired
        </span>
      );
    }

    return (
      <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
        {order.orderStatus}
      </span>
    );
  };

  // Counts for summary & filter tabs
  const orderCounts = useMemo(() => {
    let paidCount = 0;
    let pendingCount = 0;
    let claimedCount = 0;

    orders.forEach((o) => {
      if (o.orderStatus === 'CLAIMED') {
        claimedCount++;
      } else if (o.orderStatus === 'PAYMENT_PENDING' || o.paymentStatus === 'PENDING') {
        pendingCount++;
      } else if (o.paymentStatus === 'SUCCESS' && !['CANCELLED', 'EXPIRED'].includes(o.orderStatus)) {
        paidCount++;
      }
    });

    return {
      all: orders.length,
      paid: paidCount,
      pending: pendingCount,
      claimed: claimedCount,
    };
  }, [orders]);

  // Filter orders based on status tab and search query
  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      const isPaid = order.paymentStatus === 'SUCCESS' && order.orderStatus !== 'CLAIMED' && order.orderStatus !== 'CANCELLED' && order.orderStatus !== 'EXPIRED';
      const isPending = order.orderStatus === 'PAYMENT_PENDING' || order.paymentStatus === 'PENDING';
      const isClaimed = order.orderStatus === 'CLAIMED';

      // Status filter
      if (statusFilter === 'PAID' && !isPaid) return false;
      if (statusFilter === 'PENDING' && !isPending) return false;
      if (statusFilter === 'CLAIMED' && !isClaimed) return false;

      // Search query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesToken = order.token?.toLowerCase().includes(q);
        const matchesNumber = order.orderNumber?.toLowerCase().includes(q);
        const matchesItems = order.itemsSummary?.toLowerCase().includes(q);
        const matchesItemsList = order.items?.some((it) => it.name.toLowerCase().includes(q));

        if (!matchesToken && !matchesNumber && !matchesItems && !matchesItemsList) {
          return false;
        }
      }

      return true;
    });
  }, [orders, statusFilter, searchQuery]);

  const activeOrders = useMemo(() => {
    return filteredOrders.filter((o) =>
      ['PAYMENT_PENDING', 'PLACED', 'PREPARING', 'READY_FOR_PICKUP'].includes(o.orderStatus)
    );
  }, [filteredOrders]);

  const completedOrders = useMemo(() => {
    return filteredOrders.filter((o) =>
      ['CLAIMED', 'EXPIRED', 'CANCELLED'].includes(o.orderStatus)
    );
  }, [filteredOrders]);

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 pb-24 md:pb-8 space-y-6">
      {/* Header with Title and Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
            My Orders & Digital Tokens
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            View active pickup tokens and order history with live status updates
          </p>
        </div>
        <button
          onClick={fetchOrders}
          className="self-start sm:self-auto p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition cursor-pointer flex items-center space-x-1.5 text-xs font-semibold"
          title="Refresh Orders"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#0A66D6]' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filter Tabs with Subtle Color-Coded Indicators & Counts */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {/* Status Tabs */}
          <div className="flex items-center space-x-1 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
            <button
              onClick={() => setStatusFilter('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer flex items-center space-x-1.5 ${
                statusFilter === 'ALL'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
              }`}
            >
              <span>All Orders</span>
              <span className="px-1.5 py-0.2 rounded-md bg-white/20 text-[11px] font-mono">
                {orderCounts.all}
              </span>
            </button>

            <button
              onClick={() => setStatusFilter('PAID')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer flex items-center space-x-1.5 ${
                statusFilter === 'PAID'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-emerald-50 hover:bg-emerald-100/80 text-emerald-800 border border-emerald-200/60'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>Paid</span>
              <span className={`px-1.5 py-0.2 rounded-md text-[11px] font-mono ${statusFilter === 'PAID' ? 'bg-white/20' : 'bg-emerald-200/70 text-emerald-900'}`}>
                {orderCounts.paid}
              </span>
            </button>

            <button
              onClick={() => setStatusFilter('PENDING')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer flex items-center space-x-1.5 ${
                statusFilter === 'PENDING'
                  ? 'bg-amber-700 text-white shadow-xs'
                  : 'bg-amber-50 hover:bg-amber-100/80 text-amber-800 border border-amber-200/60'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span>Pending</span>
              <span className={`px-1.5 py-0.2 rounded-md text-[11px] font-mono ${statusFilter === 'PENDING' ? 'bg-white/20' : 'bg-amber-200/70 text-amber-900'}`}>
                {orderCounts.pending}
              </span>
            </button>

            <button
              onClick={() => setStatusFilter('CLAIMED')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer flex items-center space-x-1.5 ${
                statusFilter === 'CLAIMED'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'bg-indigo-50 hover:bg-indigo-100/80 text-indigo-800 border border-indigo-200/60'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-indigo-500" />
              <span>Claimed</span>
              <span className={`px-1.5 py-0.2 rounded-md text-[11px] font-mono ${statusFilter === 'CLAIMED' ? 'bg-white/20' : 'bg-indigo-200/70 text-indigo-900'}`}>
                {orderCounts.claimed}
              </span>
            </button>
          </div>

          {/* Quick Search */}
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search token, order # or item..."
              className="w-full pl-8.5 pr-7 py-1.5 rounded-xl bg-slate-50 border border-[#E2EAF4] text-xs focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0A66D6] transition font-medium"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Active Orders Section (if any active or matching filter) */}
      {activeOrders.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center space-x-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0A66D6] ring-2 ring-[#EEF5FD]" />
            <h3 className="font-bold text-sm text-slate-800">
              Active Orders & Pickup Tokens ({activeOrders.length})
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeOrders.map((order) => (
              <div
                key={order.id}
                className="bg-white rounded-2xl p-5 border border-[#E2EAF4] shadow-xs hover:shadow-md transition space-y-4 relative overflow-hidden"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Pickup Token
                    </span>
                    <span className="text-2xl font-black text-[#0A66D6] font-mono tabular-nums tracking-tight">
                      {order.token || 'PENDING'}
                    </span>
                  </div>
                  {renderStatusBadge(order, 'detailed')}
                </div>

                <div className="text-xs text-slate-600">
                  <div className="font-bold text-slate-900 line-clamp-1">{order.itemsSummary}</div>
                  <div className="text-slate-400 mt-1 flex items-center space-x-1.5 flex-wrap">
                    <span>Order #{order.orderNumber}</span>
                    <span>•</span>
                    <span className="font-bold text-slate-700">₹{(order.total ?? 0).toFixed(2)}</span>
                    <span>•</span>
                    <span className="capitalize">
                      {order.paymentMethod === 'COUNTER' ? 'Pay at Counter' : 'Online Payment'}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                  {order.orderStatus !== 'PAYMENT_PENDING' ? (
                    <button
                      onClick={() => openQRModal(order)}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center space-x-1.5 transition cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5 text-slate-600" />
                      <span>Quick QR</span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-amber-700 font-semibold flex items-center space-x-1">
                      <Clock className="w-3 h-3 text-amber-600" />
                      <span>Pay ₹{order.total} at counter</span>
                    </span>
                  )}

                  <Link
                    to={`/student/orders/${order.id}`}
                    className="px-3.5 py-1.5 rounded-lg bg-[#0A66D6] hover:bg-[#0856B8] text-white text-xs font-bold flex items-center space-x-1 transition shadow-xs"
                  >
                    <span>Track & Token QR</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Completed Orders List / Full History */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm text-slate-800">
            {statusFilter === 'ALL'
              ? `Completed & Past Orders (${completedOrders.length})`
              : `${statusFilter.charAt(0) + statusFilter.slice(1).toLowerCase()} Orders (${filteredOrders.length})`}
          </h3>
          <span className="text-[11px] text-slate-400">
            Showing {statusFilter === 'ALL' ? completedOrders.length : filteredOrders.length} orders
          </span>
        </div>

        {filteredOrders.length === 0 ? (
          <div className="bg-white rounded-2xl p-12 text-center border border-slate-200 space-y-3">
            <Clock className="w-10 h-10 text-slate-300 mx-auto" />
            <h4 className="font-bold text-slate-700 text-sm">
              {searchQuery || statusFilter !== 'ALL' ? 'No orders match your filter' : 'No past orders yet'}
            </h4>
            <p className="text-xs text-slate-400 max-w-xs mx-auto">
              {searchQuery || statusFilter !== 'ALL'
                ? 'Try clearing the search query or switching to "All Orders".'
                : 'When you place food orders, they will appear here with pickup tokens and receipts.'}
            </p>
            {statusFilter !== 'ALL' || searchQuery ? (
              <button
                onClick={() => {
                  setStatusFilter('ALL');
                  setSearchQuery('');
                }}
                className="inline-block px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold mt-2 cursor-pointer transition"
              >
                Clear Filters
              </button>
            ) : (
              <Link
                to="/"
                className="inline-block px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold mt-2 shadow-xs transition"
              >
                Order Food Now
              </Link>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-xs">
            {(statusFilter === 'ALL' ? completedOrders : filteredOrders).map((order) => (
              <div
                key={order.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 transition text-xs group"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center space-x-2 flex-wrap">
                    <span className="font-mono font-black text-slate-900 text-sm">
                      {order.token || `#${order.orderNumber}`}
                    </span>
                    {renderStatusBadge(order, 'compact')}
                  </div>
                  <p className="text-slate-700 font-medium truncate" title={order.itemsSummary}>
                    {order.itemsSummary}
                  </p>
                  <p className="text-[11px] text-slate-400 flex items-center space-x-1.5 flex-wrap">
                    <span>Order #{order.orderNumber}</span>
                    <span>•</span>
                    <span>
                      {new Date(order.createdAt).toLocaleDateString()} at{' '}
                      {new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {order.claimedAt && (
                      <>
                        <span>•</span>
                        <span className="text-indigo-700 font-medium">
                          Claimed at {new Date(order.claimedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end space-x-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                  <div className="text-left sm:text-right">
                    <span className="text-[10px] text-slate-400 block uppercase font-bold">Total</span>
                    <span className="font-mono font-bold text-slate-900 text-sm">
                      ₹{(order.total ?? 0).toFixed(2)}
                    </span>
                  </div>

                  <div className="flex items-center space-x-1.5">
                    {order.orderStatus !== 'PAYMENT_PENDING' && order.orderStatus !== 'CANCELLED' && order.orderStatus !== 'EXPIRED' && (
                      <button
                        onClick={() => openQRModal(order)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
                        title="Quick QR"
                      >
                        <QrCode className="w-4 h-4" />
                      </button>
                    )}
                    <Link
                      to={`/student/orders/${order.id}`}
                      className="px-3 py-1.5 rounded-lg bg-[#EEF5FD] group-hover:bg-[#0A66D6] group-hover:text-white text-[#0A66D6] font-bold transition flex items-center space-x-1"
                      title="View Receipt & Tracking"
                    >
                      <span>Receipt</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* QR Code Quick Modal */}
      {selectedQR && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl p-6 max-w-xs w-full shadow-2xl border border-slate-200 text-center space-y-4 relative">
            <button
              onClick={() => setSelectedQR(null)}
              className="absolute top-4 right-4 p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
              Pickup Token
            </span>
            <span className="text-4xl font-black text-[#0A66D6] font-mono tabular-nums block tracking-tight">
              {selectedQR.token}
            </span>

            {selectedQR.qrDataUrl ? (
              <div className="p-2 bg-white border-2 border-slate-900 rounded-2xl inline-block shadow-sm">
                <img src={selectedQR.qrDataUrl} alt="Token QR" className="w-48 h-48 rounded-lg" />
              </div>
            ) : (
              <div className="p-8 bg-slate-100 rounded-2xl text-xs text-slate-400">
                QR Code Loading...
              </div>
            )}

            <p className="text-xs text-slate-500">
              Present this token or QR code at Canteen Counter #1 for collection.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

