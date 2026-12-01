import React from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, QrCode, ArrowRight, X, Clock, MapPin, Building2 } from 'lucide-react';

interface OrderConfirmationModalProps {
  orderData: any;
  isOpen: boolean;
  onClose: () => void;
}

export const OrderConfirmationModal: React.FC<OrderConfirmationModalProps> = ({
  orderData,
  isOpen,
  onClose,
}) => {
  const navigate = useNavigate();

  if (!isOpen || !orderData) return null;

  const { order, qrDataUrl, transactionRef, isCounterOrder } = orderData;
  const isPendingCounterPayment =
    order.orderStatus === 'PAYMENT_PENDING' || order.paymentStatus === 'PENDING' || isCounterOrder;
  const activeTransactionRef =
    transactionRef ||
    order.paymentReference ||
    (orderData as any).paymentReference ||
    (orderData as any).payment?.transactionRef ||
    order.orderNumber;

  const handleGoToTracking = () => {
    onClose();
    navigate(`/student/orders/${order.id}`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-[#E2EAF4] overflow-hidden animate-in fade-in zoom-in-95 duration-200 my-8">
        {/* Top Banner */}
        {isPendingCounterPayment ? (
          <div className="bg-gradient-to-r from-amber-500 to-amber-600 text-white p-6 text-center relative">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="absolute top-4 right-4 text-amber-100 hover:text-white p-1 rounded-lg transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-14 h-14 rounded-full bg-white text-amber-600 flex items-center justify-center mx-auto shadow-md mb-3">
              <Building2 className="w-8 h-8" />
            </div>

            <h3 className="font-extrabold text-lg text-white tracking-tight">
              ORDER RESERVED · PAY AT COUNTER
            </h3>
            <p className="text-xs text-amber-100 mt-0.5">
              Order #{order.orderNumber} · Pay Physically at Counter
            </p>
          </div>
        ) : (
          <div className="bg-gradient-to-r from-[#064CA8] to-[#0A66D6] text-white p-6 text-center relative">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="absolute top-4 right-4 text-blue-100 hover:text-white p-1 rounded-lg transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-14 h-14 rounded-full bg-white text-[#0A66D6] flex items-center justify-center mx-auto shadow-md mb-3">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <h3 className="font-extrabold text-lg text-white tracking-tight">
              ORDER CONFIRMED
            </h3>
            <p className="text-xs text-blue-100 mt-0.5">
              Order #{order.orderNumber} · Payment Completed
            </p>
          </div>
        )}

        {/* Content Section */}
        <div className="p-6 space-y-5 text-center">
          {isPendingCounterPayment ? (
            <>
              <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 text-amber-950 text-left space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                    Payment Reference
                  </span>
                  <span className="text-xs font-mono font-bold text-amber-900">
                    {activeTransactionRef}
                  </span>
                </div>
                <div className="text-2xl font-black text-amber-800 font-mono tabular-nums">
                  Amount Due: ₹{(order.total ?? 0).toFixed(2)}
                </div>
                <div className="flex items-center space-x-1.5 text-xs text-amber-900 pt-1 border-t border-amber-200">
                  <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    Items reserved for <strong>10 minutes</strong>. Pay at counter to confirm.
                  </span>
                </div>
              </div>

              <div className="p-4 bg-[#F5F8FC] border border-[#E2EAF4] rounded-2xl text-center space-y-2">
                <div className="inline-flex items-center px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                  Token & QR Code Pending Payment
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Go to <strong>{order.canteenName || 'the selected canteen counter'}</strong> and show Order{' '}
                  <strong>#{order.orderNumber}</strong>. Once staff confirms payment, your pickup token activates immediately.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="bg-[#EEF5FD] border border-[#CFE1FA] rounded-2xl p-4">
                <span className="text-[11px] font-bold text-[#0856B8] uppercase tracking-wider block">
                  Your Pickup Token ID
                </span>
                <span className="text-4xl font-black text-[#0A66D6] font-mono tabular-nums tracking-wide mt-1 block">
                  {order.token}
                </span>
                <span className="text-[11px] text-slate-500 block mt-1">
                  Show this token or scan the QR below at the counter
                </span>
              </div>

              {/* Large QR Code */}
              <div className="flex flex-col items-center justify-center">
                <div className="p-3 bg-white border-2 border-[#0A66D6]/20 rounded-2xl shadow-sm inline-block">
                  {qrDataUrl && qrDataUrl.trim() !== '' ? (
                    <img
                      src={qrDataUrl}
                      alt={`QR Code for ${order.token}`}
                      className="w-44 h-44 rounded-lg"
                    />
                  ) : (
                    <div className="w-44 h-44 bg-slate-100 flex items-center justify-center text-slate-400">
                      <QrCode className="w-12 h-12" />
                    </div>
                  )}
                </div>
                <span className="text-[10px] text-slate-400 mt-2 font-mono">
                  Verified Cryptographic Token
                </span>
              </div>
            </>
          )}

          {/* Order Details & Pickup Info */}
          <div className="text-left bg-[#F5F8FC] p-4 rounded-xl border border-[#E2EAF4] space-y-2 text-xs">
            <div className="flex justify-between text-slate-600 gap-3">
              <span>Items</span>
              <span className="font-semibold text-slate-900 text-right">{order.itemsSummary}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Total Amount</span>
              <span className="font-bold text-[#0A66D6] font-mono tabular-nums">
                ₹{(order.total ?? 0).toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Status</span>
              <span className="font-bold text-slate-800">
                {isPendingCounterPayment ? 'Payment Pending (Counter)' : 'Placed & Active'}
              </span>
            </div>
            <div className="flex items-center space-x-1.5 pt-2 border-t border-[#E2EAF4] text-slate-500 text-[11px]">
              <MapPin className="w-3.5 h-3.5 text-[#0A66D6] shrink-0" />
              <span>Canteen: {order.canteenName || 'Main Canteen Counter'}</span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={handleGoToTracking}
              className="w-full py-3 px-4 rounded-xl bg-[#0A66D6] hover:bg-[#0856B8] text-white font-bold text-xs shadow-sm transition flex items-center justify-center space-x-2 cursor-pointer"
            >
              <span>Track Order & Token</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 px-4 rounded-xl border border-[#E2EAF4] text-slate-600 hover:bg-[#F5F8FC] font-semibold text-xs transition cursor-pointer"
            >
              Back to Menu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
