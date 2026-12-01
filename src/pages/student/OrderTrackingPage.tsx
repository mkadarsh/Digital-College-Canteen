import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../../api/client';
import { Order } from '../../types';
import {
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  QrCode,
  RefreshCw,
  XCircle,
  Clock,
  Receipt,
  MapPin,
  Printer,
  CookingPot,
  Check,
} from 'lucide-react';

export const OrderTrackingPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [order, setOrder] = useState<Order | null>(null);
  const [items, setItems] = useState<any[]>([]);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);

  const fetchOrder = useCallback(async (isManualRefresh: boolean = false) => {
    if (!id) return;
    if (isManualRefresh) setIsRefreshing(true);
    try {
      const res = await api.getOrderById(id);
      if (res.success && res.data) {
        setOrder(res.data.order);
        setItems(res.data.items || []);
        setQrDataUrl(res.data.qrDataUrl || null);
      } else {
        setError('Order not found');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load order details.');
    } finally {
      setIsLoading(false);
      if (isManualRefresh) setIsRefreshing(false);
    }
  }, [id]);

  useEffect(() => {
    fetchOrder(false);
  }, [fetchOrder]);

  const handleManualRefresh = () => {
    fetchOrder(true);
  };

  const handlePrintReceipt = () => {
    window.print();
  };

  const handleCancelOrder = async () => {
    if (!order) return;
    setIsCancelling(true);
    setCancelError(null);
    try {
      await api.cancelOrder(order.id, 'User cancelled from order screen');
      setConfirmCancel(false);
      await fetchOrder(false);
    } catch (err: any) {
      setCancelError(err.message || 'Failed to cancel order.');
    } finally {
      setIsCancelling(false);
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <RefreshCw className="w-8 h-8 text-[#0A66D6] animate-spin mx-auto" />
        <p className="text-xs text-slate-500 font-medium">Loading digital token & order details...</p>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12 text-center space-y-4">
        <AlertTriangle className="w-12 h-12 text-red-500 mx-auto" />
        <h3 className="font-bold text-slate-800 text-base">{error || 'Order Not Found'}</h3>
        <Link
          to="/"
          className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-[#0A66D6] text-white text-xs font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </Link>
      </div>
    );
  }

  const isPaid = order.paymentStatus === 'SUCCESS';
  const isPaymentPending = order.orderStatus === 'PAYMENT_PENDING' || order.paymentStatus === 'PENDING';
  const isClaimed = order.orderStatus === 'CLAIMED';
  const isExpired = order.orderStatus === 'EXPIRED';
  const isCancelled = order.orderStatus === 'CANCELLED';

  const formattedOrderDate = order.createdAt
    ? new Date(order.createdAt).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : order.businessDate;

  const placedTime = order.createdAt
    ? new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '';
  const claimedTime = order.claimedAt
    ? new Date(order.claimedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '';

  // Compute current stepper index (0 = Placed, 1 = Preparing, 2 = Ready for Pickup, 3 = Completed)
  let currentStep = 0;
  if (order.orderStatus === 'PREPARING') currentStep = 1;
  else if (order.orderStatus === 'READY_FOR_PICKUP') currentStep = 2;
  else if (isClaimed) currentStep = 3;

  const timelineSteps = [
    {
      label: isPaymentPending ? 'Payment Pending at Counter' : 'Order Placed',
      time: placedTime || 'Confirmed',
    },
    {
      label: 'Preparing',
      time: currentStep >= 1 ? (currentStep === 1 ? 'In kitchen now' : 'Prepared') : 'Queued',
    },
    {
      label: 'Ready for Pickup',
      time: currentStep >= 2 ? (currentStep === 2 ? 'Collect at counter' : 'Ready') : 'Pending',
    },
    {
      label: 'Completed',
      time: isClaimed ? claimedTime || 'Collected' : 'Pending collection',
    },
  ];

  const heroTitle = isPaymentPending
    ? 'Awaiting Counter Payment'
    : isClaimed
    ? 'Order Completed'
    : isExpired
    ? 'Order Expired'
    : isCancelled
    ? 'Order Cancelled'
    : order.orderStatus === 'READY_FOR_PICKUP'
    ? 'Ready for Pickup'
    : 'Preparing Your Order';

  const heroSubtitle = isPaymentPending
    ? `Please pay ₹${(order.total ?? 0).toFixed(0)} at the canteen counter to activate your pickup token.`
    : isClaimed
    ? `Order collected${order.claimedByName ? ` · Staff: ${order.claimedByName}` : ''}. Enjoy your meal!`
    : isExpired
    ? 'The payment or pickup window for this order has elapsed.'
    : isCancelled
    ? 'This order was cancelled and stock has been restored.'
    : order.orderStatus === 'READY_FOR_PICKUP'
    ? 'Show your Token ID or QR code at the pickup counter.'
    : 'Your food is being prepared at the canteen.';

  return (
    <div className="max-w-xl mx-auto px-4 py-6 pb-24 md:pb-10 print:max-w-none print:p-0 space-y-5 print:space-y-0">
      {/* Screen-only Interactive View */}
      <div className="print:hidden space-y-5">
        {/* Top Bar Navigation, Print & Refresh */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Link
              to="/student/orders"
              aria-label="Back to orders"
              className="w-9 h-9 rounded-xl border border-[#E2EAF4] bg-white hover:bg-[#F5F8FC] text-slate-700 flex items-center justify-center transition"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="text-base font-bold text-slate-900 leading-tight">Track Order</h1>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">#{order.orderNumber}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              id="print-receipt-top-btn"
              onClick={handlePrintReceipt}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-[#E2EAF4] text-slate-700 text-xs font-semibold transition cursor-pointer"
              title="Open print dialog for receipt"
            >
              <Printer className="w-3.5 h-3.5 text-[#0A66D6]" />
              <span>Print Receipt</span>
            </button>

            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-[#E2EAF4] text-slate-700 text-xs font-semibold transition cursor-pointer"
              title="Refresh current order state"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-[#0A66D6]' : 'text-slate-600'}`} />
              <span>{isRefreshing ? 'Refreshing' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {/* Soft Ice-Blue Status Hero Card (Storyboard Screen 7) */}
        <div
          className={`rounded-2xl p-6 text-center border space-y-2.5 ${
            isCancelled
              ? 'bg-red-50 border-red-200'
              : isExpired
              ? 'bg-slate-100 border-slate-200'
              : isPaymentPending
              ? 'bg-amber-50 border-amber-200'
              : 'bg-[#EEF5FD] border-[#CFE1FA]'
          }`}
        >
          <div
            className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto shadow-xs ${
              isCancelled
                ? 'bg-red-600 text-white'
                : isExpired
                ? 'bg-slate-500 text-white'
                : isPaymentPending
                ? 'bg-amber-600 text-white'
                : isClaimed
                ? 'bg-emerald-600 text-white'
                : 'bg-[#0A66D6] text-white'
            }`}
          >
            {isCancelled || isExpired ? (
              <XCircle className="w-6 h-6" />
            ) : isPaymentPending ? (
              <Clock className="w-6 h-6" />
            ) : isClaimed ? (
              <CheckCircle2 className="w-6 h-6" />
            ) : (
              <CookingPot className="w-6 h-6" />
            )}
          </div>

          <h2 className="text-lg font-extrabold text-slate-900 tracking-tight">{heroTitle}</h2>
          <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">{heroSubtitle}</p>
        </div>

        {/* Vertical Timeline Stepper (Storyboard Screen 7) */}
        {!isCancelled && !isExpired && (
          <div className="bg-white rounded-2xl border border-[#E2EAF4] p-5">
            <div className="space-y-0">
              {timelineSteps.map((step, idx) => {
                const isDone = idx < currentStep || (isClaimed && idx === 3);
                const isCurrent = idx === currentStep && !isClaimed && !isPaymentPending;
                const isLast = idx === timelineSteps.length - 1;

                return (
                  <div key={step.label} className="flex items-start gap-3.5 relative">
                    {/* Rail + Dot */}
                    <div className="flex flex-col items-center">
                      {isDone ? (
                        <span className="w-6 h-6 rounded-full bg-[#0A66D6] text-white flex items-center justify-center shrink-0">
                          <Check className="w-3.5 h-3.5" strokeWidth={3} />
                        </span>
                      ) : isCurrent ? (
                        <span className="w-6 h-6 rounded-full bg-[#EEF5FD] border-2 border-[#0A66D6] flex items-center justify-center shrink-0">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#0A66D6]" />
                        </span>
                      ) : (
                        <span className="w-6 h-6 rounded-full bg-slate-100 border-2 border-slate-300 flex items-center justify-center shrink-0" />
                      )}

                      {!isLast && (
                        <span
                          className={`w-0.5 h-8 my-1 ${
                            isDone ? 'bg-[#0A66D6]' : 'bg-slate-200'
                          }`}
                        />
                      )}
                    </div>

                    {/* Text */}
                    <div className="pt-0.5 pb-4">
                      <p
                        className={`text-xs font-bold leading-tight ${
                          isDone || isCurrent ? 'text-slate-900' : 'text-slate-400'
                        }`}
                      >
                        {step.label}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">{step.time}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Token ID & Scannable QR Card */}
        <div className="bg-white rounded-2xl border border-[#E2EAF4] p-5 text-center space-y-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
              Pickup Token ID
            </span>
            <span className="text-4xl sm:text-5xl font-black text-[#0A66D6] font-mono tabular-nums tracking-tight block mt-1">
              {order.token || 'PENDING'}
            </span>
          </div>

          {qrDataUrl && qrDataUrl.trim() !== '' && !isCancelled && !isPaymentPending && (
            <div className="flex flex-col items-center justify-center space-y-2">
              <div className="p-3 bg-white border-2 border-[#0A66D6]/20 rounded-2xl inline-block">
                <img src={qrDataUrl} alt="Token Pickup QR Code" className="w-44 h-44 rounded-xl" />
              </div>
              <p className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-[#0A66D6]" />
                <span>Show this QR code or Token ID at the canteen counter</span>
              </p>
            </div>
          )}

          {isPaymentPending && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-center space-y-1.5">
              <span className="text-xs font-bold text-amber-900 block">Cashier Confirmation Needed</span>
              <p className="text-[11px] text-amber-800 leading-relaxed">
                Proceed to <strong>{order.canteenName || 'the canteen'}</strong> counter with Order <strong>#{order.orderNumber}</strong> and pay{' '}
                <strong>₹{(order.total ?? 0).toFixed(2)}</strong>.
              </p>
              {order.paymentReference && (
                <div className="inline-block px-2.5 py-0.5 rounded bg-amber-100 text-amber-900 font-mono text-[10px] font-bold">
                  Ref: {order.paymentReference}
                </div>
              )}
            </div>
          )}

          {!isPaymentPending && !isClaimed && !isExpired && !isCancelled && (
            <div className="p-3 bg-[#F5F8FC] border border-[#E2EAF4] rounded-xl flex items-center justify-center gap-2 text-xs text-slate-700">
              <MapPin className="w-4 h-4 text-[#0A66D6] shrink-0" />
              <span>Collect from {order.canteenName || 'CETKR Main Canteen'} Counter</span>
            </div>
          )}
        </div>

        {/* Compact Summary + Expandable Item Breakdown (Storyboard Screen 7) */}
        <div className="bg-white rounded-2xl border border-[#E2EAF4] p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-slate-900 font-mono">
                Order #{order.orderNumber}
              </h3>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {order.itemsSummary || `${items.length} item(s)`}
              </p>
            </div>
            <span className="text-sm font-extrabold text-slate-900 font-mono tabular-nums shrink-0">
              ₹{(order.total ?? 0).toFixed(0)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowDetails(!showDetails)}
            className="w-full py-2.5 px-4 rounded-xl border border-[#E2EAF4] hover:bg-[#F5F8FC] text-slate-800 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Receipt className="w-3.5 h-3.5 text-[#0A66D6]" />
            <span>{showDetails ? 'Hide Details' : 'View Details'}</span>
          </button>

          {showDetails && (
            <div className="bg-[#F5F8FC] rounded-xl p-3.5 border border-[#E2EAF4] space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2 pb-2 border-b border-[#E2EAF4] text-[11px]">
                <div>
                  <span className="text-slate-400 block">Canteen</span>
                  <span className="font-semibold text-slate-800">{order.canteenName || 'Main Canteen'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Payment</span>
                  <span className={`font-bold ${isPaid ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {isPaid ? 'PAID' : 'PENDING'} ({order.paymentMethod || 'ONLINE'})
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                {items.map((it, idx) => (
                  <div
                    key={it.id || it.itemId || `${it.name || 'item'}-${idx}`}
                    className="flex justify-between items-center text-slate-700"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded bg-white border border-[#E2EAF4] font-mono text-[10px] font-bold flex items-center justify-center text-slate-600 shrink-0">
                        {it.quantity}
                      </span>
                      <span className="font-semibold text-slate-800 truncate">{it.name}</span>
                    </span>
                    <span className="font-mono tabular-nums font-bold text-slate-900 shrink-0">
                      ₹{(it.subtotal ?? (it.price ?? 0) * (it.quantity ?? 1)).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-[#E2EAF4] flex justify-between items-center font-bold text-slate-900">
                <span>Total Amount</span>
                <span className="text-[#0A66D6] font-mono tabular-nums">₹{(order.total ?? 0).toFixed(2)}</span>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Actions */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            id="print-receipt-btn"
            onClick={handlePrintReceipt}
            className="flex-1 py-3 px-4 rounded-xl bg-white hover:bg-slate-50 border border-[#E2EAF4] text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Printer className="w-4 h-4 text-[#0A66D6]" />
            <span>Print Receipt</span>
          </button>
          <Link
            to="/menu"
            className="flex-1 py-3 px-4 rounded-xl bg-[#0A66D6] hover:bg-[#0856B8] text-white text-xs font-bold text-center transition"
          >
            Order More
          </Link>
        </div>

        {/* Inline Cancel Order confirmation when PLACED */}
        {order.orderStatus === 'PLACED' && (
          <div className="text-center space-y-2 pt-1">
            {cancelError && (
              <p className="text-xs text-red-600 font-medium">{cancelError}</p>
            )}
            {!confirmCancel ? (
              <button
                type="button"
                onClick={() => setConfirmCancel(true)}
                className="text-xs text-rose-600 hover:text-rose-800 font-semibold underline cursor-pointer"
              >
                Cancel Order (Restores Inventory)
              </button>
            ) : (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2 text-xs">
                <span className="text-rose-900 font-semibold">Cancel and refund this order?</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(false)}
                    disabled={isCancelling}
                    className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-slate-700 font-semibold cursor-pointer"
                  >
                    Keep
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelOrder}
                    disabled={isCancelling}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                  >
                    {isCancelling ? 'Cancelling...' : 'Confirm Cancel'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Printer-Friendly Digital Token & Order Receipt */}
      <section
        id="printable-token-receipt"
        aria-label="Printable Digital Token Receipt"
        className="hidden print:block max-w-md mx-auto bg-white text-slate-900 border border-slate-400 p-6 space-y-5"
      >
        {/* Receipt Header */}
        <div className="text-center border-b-2 border-dashed border-slate-300 pb-4 space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
            {order.collegeName || 'College of Engineering Trikaripur'}
          </p>
          <h1 className="text-lg font-black uppercase tracking-tight text-slate-900">
            {order.canteenName || 'Main Canteen'}
          </h1>
          <p className="text-xs font-bold tracking-wider uppercase text-slate-700">
            Digital Token & Order Receipt
          </p>
          <div className="pt-1 flex items-center justify-center gap-2">
            <span className="px-2 py-0.5 border border-slate-800 text-[10px] font-extrabold uppercase tracking-wider">
              Status: {order.orderStatus.replace(/_/g, ' ')}
            </span>
            <span className="px-2 py-0.5 border border-slate-800 text-[10px] font-extrabold uppercase tracking-wider">
              Payment: {isPaid ? 'PAID' : order.paymentStatus}
            </span>
          </div>
        </div>

        {/* Token ID & Scannable QR Block */}
        <div className="border-2 border-slate-900 p-4 text-center space-y-3">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-600 block">
              Pickup Token ID
            </span>
            <span className="text-5xl font-black font-mono tracking-tight text-slate-900 block mt-1">
              {order.token || 'PENDING'}
            </span>
          </div>

          {qrDataUrl && qrDataUrl.trim() !== '' && !isCancelled && !isPaymentPending && (
            <div className="flex flex-col items-center justify-center space-y-1.5 pt-1">
              <img
                src={qrDataUrl}
                alt="Token Pickup QR Code"
                className="w-40 h-40 border border-slate-300 p-1 bg-white"
              />
              <p className="text-[10px] font-semibold text-slate-700">
                Scan QR code or show Token ID at pickup counter
              </p>
            </div>
          )}

          {isPaymentPending && (
            <div className="border-t border-dashed border-slate-300 pt-2 text-[11px] text-slate-800">
              <p className="font-bold">Payment Pending at Cashier Counter</p>
              <p className="mt-0.5">
                Pay ₹{(order.total ?? 0).toFixed(2)} using Order #{order.orderNumber} to activate your token.
              </p>
            </div>
          )}
        </div>

        {/* Order & Student Metadata */}
        <div className="border-b border-dashed border-slate-300 pb-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
          <div>
            <span className="text-[10px] font-bold uppercase text-slate-500 block">Order Number</span>
            <span className="font-mono font-bold text-slate-900">#{order.orderNumber}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase text-slate-500 block">Business Date</span>
            <span className="font-mono font-semibold text-slate-900">{order.businessDate}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase text-slate-500 block">Ordered At</span>
            <span className="font-semibold text-slate-900">{formattedOrderDate}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase text-slate-500 block">Payment Method</span>
            <span className="font-semibold text-slate-900">{order.paymentMethod || 'ONLINE'}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase text-slate-500 block">Customer</span>
            <span className="font-semibold text-slate-900">
              {order.studentName}
              {order.studentRollNo ? ` (${order.studentRollNo})` : ''}
            </span>
          </div>
          {order.paymentReference && (
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-500 block">Payment Ref</span>
              <span className="font-mono font-semibold text-slate-900">{order.paymentReference}</span>
            </div>
          )}
          {isClaimed && order.claimedAt && (
            <div className="col-span-2">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">Collected</span>
              <span className="font-semibold text-slate-900">
                {new Date(order.claimedAt).toLocaleString('en-IN')}
                {order.claimedByName ? ` — Staff: ${order.claimedByName}` : ''}
              </span>
            </div>
          )}
        </div>

        {/* Always-Expanded Itemized Breakdown */}
        <div className="space-y-2">
          <h2 className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600">
            Itemized Order Summary ({items.length > 0 ? `${items.length} items` : 'Summary'})
          </h2>

          {items.length > 0 ? (
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-300 text-left text-[10px] uppercase text-slate-600">
                  <th className="py-1.5 font-bold">Item</th>
                  <th className="py-1.5 font-bold text-center">Qty</th>
                  <th className="py-1.5 font-bold text-right">Rate</th>
                  <th className="py-1.5 font-bold text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((it, idx) => {
                  const qty = it.quantity ?? 1;
                  const unitPrice = it.unitPrice ?? it.price ?? 0;
                  const lineTotal = it.subtotal ?? unitPrice * qty;
                  return (
                    <tr key={it.id || it.itemId || `${it.name || 'item'}-${idx}`}>
                      <td className="py-1.5 pr-2 font-semibold text-slate-900">{it.name}</td>
                      <td className="py-1.5 text-center font-mono">{qty}</td>
                      <td className="py-1.5 text-right font-mono">₹{unitPrice.toFixed(2)}</td>
                      <td className="py-1.5 text-right font-mono font-bold">₹{lineTotal.toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="text-xs text-slate-800 border border-slate-200 p-2">
              {order.itemsSummary || 'Order items'}
            </p>
          )}

          {/* Totals Summary */}
          <div className="border-t-2 border-slate-900 pt-2.5 space-y-1 text-xs">
            {(order.tax > 0 || order.serviceFee > 0) && (
              <div className="flex justify-between text-slate-700">
                <span>Subtotal</span>
                <span className="font-mono">₹{(order.subtotal ?? order.total ?? 0).toFixed(2)}</span>
              </div>
            )}
            {order.tax > 0 && (
              <div className="flex justify-between text-slate-700">
                <span>Tax</span>
                <span className="font-mono">₹{order.tax.toFixed(2)}</span>
              </div>
            )}
            {order.serviceFee > 0 && (
              <div className="flex justify-between text-slate-700">
                <span>Service Fee</span>
                <span className="font-mono">₹{order.serviceFee.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between items-center text-sm font-black text-slate-900 pt-1">
              <span>TOTAL AMOUNT</span>
              <span className="font-mono text-base">₹{(order.total ?? 0).toFixed(2)}</span>
            </div>
          </div>
        </div>

        {/* Receipt Footer */}
        <div className="border-t border-dashed border-slate-300 pt-3 text-center space-y-1 text-[10px] text-slate-600">
          <p className="font-semibold text-slate-800">
            Present this token or QR code at {order.canteenName || 'the canteen'} pickup counter.
          </p>
          <p className="font-mono">Printed: {new Date().toLocaleString('en-IN')}</p>
        </div>
      </section>
    </div>
  );
};
