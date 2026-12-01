import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { api, ApiError } from '../../api/client';
import {
  CreditCard,
  Smartphone,
  AlertCircle,
  ArrowLeft,
  X,
  ShieldCheck,
  Building2,
  UserCheck,
  LogIn,
  Banknote,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { syncOrderToFirestore, auth } from '../../lib/firebase';
import { getFoodFallbackImage } from '../../utils/imageFallbacks';

interface MockPaymentModalProps {
  quoteData: any;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (orderData: any) => void;
}

export const MockPaymentModal: React.FC<MockPaymentModalProps> = ({
  quoteData,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const navigate = useNavigate();
  const { user, isAuthenticated, switchRole } = useAuth();
  const { cart, clearCart } = useCart();
  const [method, setMethod] = useState<'UPI' | 'CARD' | 'NET_BANKING' | 'COUNTER' | 'MOCK'>('UPI');
  const [upiId, setUpiId] = useState(`${user?.email?.split('@')[0] || 'student'}@okaxis`);
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authRequiredError, setAuthRequiredError] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (user?.email) {
      setUpiId(`${user.email.split('@')[0]}@okaxis`);
    }
  }, [user?.email]);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
      setAuthRequiredError(!isAuthenticated);
    }
  }, [isOpen, isAuthenticated]);

  if (!isOpen || !quoteData) return null;

  const subtotal = Number(
    quoteData.subtotal ??
      cart.reduce((sum, ci) => sum + ci.menuItem.price * ci.quantity, 0)
  );
  const serviceCharge = Number(quoteData.serviceFee ?? 0);
  const total = Number(quoteData.total ?? subtotal + serviceCharge);

  const submitOrder = async () => {
    setIsProcessing(true);
    setErrorMsg(null);
    setAuthRequiredError(false);

    try {
      const itemsPayload = cart.map((ci) => ({
        menuItemId: ci.menuItem.id,
        quantity: ci.quantity,
      }));

      const res = await api.createOrder({
        items: itemsPayload,
        paymentMethod: method,
        simulatePaymentFailure: method !== 'COUNTER' ? simulateFailure : false,
      });

      if (res.success) {
        if (method !== 'COUNTER') {
          confetti({
            particleCount: 80,
            spread: 70,
            origin: { y: 0.6 },
          });
        }

        clearCart();

        const orderObj = res.data?.order || res.data;
        if (orderObj?.id && auth.currentUser) {
          syncOrderToFirestore({
            id: orderObj.id,
            orderNumber: orderObj.orderNumber || orderObj.id,
            userId: orderObj.userId || user?.id || 'unknown',
            userEmail: orderObj.userEmail || user?.email || '',
            outletId: orderObj.canteenId || orderObj.outletId || 'can_main',
            totalAmount: Number(orderObj.total ?? res.data?.amount ?? total ?? 0),
            status: orderObj.orderStatus || orderObj.status || 'CONFIRMED',
            paymentStatus: orderObj.paymentStatus || res.data?.paymentStatus || 'PENDING',
            paymentMethod: orderObj.paymentMethod || res.data?.paymentMethod || method,
            tokenCode: res.data?.token || orderObj.token || '',
          }).catch((err) => console.warn('Firestore order sync warning:', err));
        }

        onSuccess(res.data);
      }
    } catch (err: any) {
      const isAuthErr =
        (err instanceof ApiError && err.status === 401) ||
        err?.status === 401 ||
        err?.code === 'UNAUTHORIZED' ||
        String(err?.message || '').toLowerCase().includes('authentication session');

      if (isAuthErr) {
        setAuthRequiredError(true);
        setErrorMsg('Your session has expired or you are not signed in. Please sign in below to complete your payment.');
      } else {
        setErrorMsg(err.message || 'Payment processing failed. Please try again.');
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated || !user) {
      setAuthRequiredError(true);
      setErrorMsg('Please sign in with a student account to complete payment.');
      return;
    }
    await submitOrder();
  };

  const handleQuickStudentSignInAndPay = async () => {
    setIsSigningIn(true);
    setErrorMsg(null);
    try {
      await switchRole('STUDENT');
      setAuthRequiredError(false);
      await submitOrder();
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to sign in automatically. Please use the Sign In page.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoToLogin = () => {
    onClose();
    navigate('/login');
  };

  const paymentOptions: Array<{
    id: 'UPI' | 'COUNTER' | 'CARD' | 'NET_BANKING';
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'UPI',
      label: 'UPI (Quick & Easy)',
      subtitle: 'GPay, PhonePe, Paytm — instant token',
      icon: Smartphone,
    },
    {
      id: 'COUNTER',
      label: 'Cash / Pay at Counter',
      subtitle: 'Reserve items for 10 mins & pay cashier',
      icon: Banknote,
    },
    {
      id: 'CARD',
      label: 'Credit / Debit Card',
      subtitle: 'Visa, Mastercard, RuPay',
      icon: CreditCard,
    },
    {
      id: 'NET_BANKING',
      label: 'Net Banking',
      subtitle: 'SBI, HDFC, ICICI & campus banks',
      icon: Building2,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs sm:p-4">
      <div className="bg-[#F5F8FC] rounded-t-3xl sm:rounded-3xl max-w-lg w-full shadow-2xl border border-[#E2EAF4] overflow-hidden animate-in fade-in zoom-in-95 duration-200 max-h-[94vh] flex flex-col">
        {/* Clean Light Header (Storyboard Screen 6) */}
        <div className="bg-white border-b border-[#E2EAF4] px-5 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isProcessing || isSigningIn}
              aria-label="Back to cart"
              className="w-9 h-9 rounded-xl border border-[#E2EAF4] bg-white hover:bg-[#F5F8FC] text-slate-700 flex items-center justify-center transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h3 className="font-bold text-base text-slate-900 leading-tight">Checkout</h3>
              <p className="text-[11px] text-slate-500">Review order & choose payment method</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing || isSigningIn}
            aria-label="Close checkout"
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handlePay} className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {/* Order Summary Card */}
          <div className="bg-white rounded-2xl border border-[#E2EAF4] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">Order Summary</h4>
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                {quoteData.itemCount ?? cart.reduce((s, c) => s + c.quantity, 0)} items
              </span>
            </div>

            {cart.length > 0 && (
              <div className="space-y-2.5 divide-y divide-[#EDF2F9]">
                {cart.map((ci) => {
                  const thumb = ci.menuItem.imageUrl || getFoodFallbackImage(ci.menuItem.name);
                  return (
                    <div key={ci.menuItem.id} className="pt-2.5 first:pt-0 flex items-center gap-3">
                      <img
                        src={thumb}
                        alt={ci.menuItem.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.src = getFoodFallbackImage(ci.menuItem.name);
                        }}
                        className="w-11 h-11 rounded-xl object-cover bg-slate-100 border border-[#E2EAF4] shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{ci.menuItem.name}</p>
                        <p className="text-[11px] text-slate-500 tabular-nums">Qty: {ci.quantity}</p>
                      </div>
                      <span className="text-xs font-bold text-slate-900 font-mono tabular-nums shrink-0">
                        ₹{(ci.menuItem.price * ci.quantity).toFixed(0)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="border-t border-[#EDF2F9] pt-3 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums font-medium text-slate-800">₹{subtotal.toFixed(0)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Service Charge</span>
                <span className="font-mono tabular-nums font-medium text-emerald-700">
                  {serviceCharge > 0 ? `₹${serviceCharge.toFixed(2)}` : '₹0'}
                </span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-[#EDF2F9] text-sm font-extrabold text-slate-900">
                <span>Total</span>
                <span className="text-base font-mono tabular-nums text-slate-900">₹{total.toFixed(2)}</span>
              </div>
            </div>
          </div>

          {/* Auth Session Recovery Card */}
          {(authRequiredError || !isAuthenticated) && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 space-y-3">
              <div className="flex items-start space-x-2.5">
                <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-950 space-y-0.5">
                  <div className="font-bold">Student Sign-In Required for Payment</div>
                  <p className="text-[11px] text-amber-800">
                    {errorMsg || 'Sign in to authenticate your session and generate your verified canteen pickup token.'}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleQuickStudentSignInAndPay}
                  disabled={isSigningIn || isProcessing}
                  className="py-2.5 px-3 rounded-xl bg-[#0A66D6] hover:bg-[#0856B8] disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center space-x-1.5 transition cursor-pointer"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>{isSigningIn ? 'Signing in & Paying...' : 'Demo Student Sign-In & Pay'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleGoToLogin}
                  disabled={isSigningIn || isProcessing}
                  className="py-2.5 px-3 rounded-xl bg-white hover:bg-slate-50 border border-amber-300 text-slate-800 text-xs font-bold flex items-center justify-center space-x-1.5 transition cursor-pointer"
                >
                  <LogIn className="w-4 h-4 text-slate-600" />
                  <span>Sign In Page</span>
                </button>
              </div>
            </div>
          )}

          {/* Payment Method Radio Card (Storyboard Screen 6) */}
          <div className="bg-white rounded-2xl border border-[#E2EAF4] p-4 space-y-2.5">
            <label className="text-sm font-bold text-slate-900 block">Payment Method</label>

            <div className="space-y-2">
              {paymentOptions.map((opt) => {
                const Icon = opt.icon;
                const active = method === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMethod(opt.id)}
                    className={`w-full p-3 rounded-xl border text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                      active
                        ? 'border-[#0A66D6] bg-[#EEF5FD]/70 ring-1 ring-[#0A66D6]'
                        : 'border-[#E2EAF4] hover:bg-[#F8FBFF] bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          active ? 'border-[#0A66D6]' : 'border-slate-300'
                        }`}
                      >
                        {active && <span className="w-2 h-2 rounded-full bg-[#0A66D6]" />}
                      </span>
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-slate-900 block">{opt.label}</span>
                        <span className="text-[11px] text-slate-500 block truncate">{opt.subtitle}</span>
                      </div>
                    </div>
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        active ? 'bg-white text-[#0A66D6] border border-[#CFE1FA]' : 'bg-[#F5F8FC] text-slate-500'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Method-specific detail fields */}
            {method === 'UPI' && (
              <div className="mt-2 p-3 rounded-xl bg-[#F5F8FC] border border-[#E2EAF4] space-y-2">
                <label className="text-[11px] font-semibold text-slate-700 block">
                  UPI ID (Google Pay, PhonePe, Paytm)
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="student@okaxis"
                  required
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[#D4E0EE] focus:outline-hidden focus:ring-2 focus:ring-[#0A66D6] bg-white"
                />
                <p className="text-[11px] text-emerald-700 font-medium">
                  Auto-verifies and issues your pickup token immediately.
                </p>
              </div>
            )}

            {method === 'COUNTER' && (
              <div className="mt-2 p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-[11px] text-amber-900 space-y-1">
                <p className="font-bold">Pay physically at the canteen cashier counter</p>
                <p>
                  Items are reserved for <strong>10 minutes</strong>. Share your Order Number at the counter to activate your pickup token.
                </p>
              </div>
            )}

            {method === 'CARD' && (
              <div className="mt-2 p-3 rounded-xl bg-[#F5F8FC] border border-[#E2EAF4] space-y-2 text-xs">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Card Number</label>
                  <input
                    type="text"
                    defaultValue="4532 •••• •••• 8842"
                    disabled
                    className="w-full px-3 py-2 font-mono rounded-lg border border-[#E2EAF4] bg-white text-slate-600"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    defaultValue="08/29"
                    disabled
                    className="w-full px-3 py-2 font-mono rounded-lg border border-[#E2EAF4] bg-white text-slate-600"
                  />
                  <input
                    type="text"
                    defaultValue="•••"
                    disabled
                    className="w-full px-3 py-2 font-mono rounded-lg border border-[#E2EAF4] bg-white text-slate-600"
                  />
                </div>
              </div>
            )}

            {method === 'NET_BANKING' && (
              <div className="mt-2 p-3 rounded-xl bg-[#F5F8FC] border border-[#E2EAF4] text-xs text-slate-600 space-y-2">
                <span className="font-semibold text-slate-800 block">Supported Banks</span>
                <div className="grid grid-cols-3 gap-1.5 text-center font-semibold text-[11px]">
                  <span className="p-2 rounded-lg bg-white border border-[#E2EAF4]">SBI</span>
                  <span className="p-2 rounded-lg bg-white border border-[#E2EAF4]">HDFC</span>
                  <span className="p-2 rounded-lg bg-white border border-[#E2EAF4]">ICICI</span>
                </div>
              </div>
            )}
          </div>

          {/* QA Simulation Toggle */}
          {method !== 'COUNTER' && (
            <label
              htmlFor="sim-fail"
              className="p-3 rounded-xl bg-white border border-[#E2EAF4] flex items-center justify-between text-xs cursor-pointer"
            >
              <div>
                <span className="font-semibold text-slate-800 block">QA Test Mode</span>
                <span className="text-[11px] text-slate-500">Simulate bank decline / failure</span>
              </div>
              <input
                type="checkbox"
                id="sim-fail"
                checked={simulateFailure}
                onChange={(e) => setSimulateFailure(e.target.checked)}
                className="w-4 h-4 accent-[#0A66D6] rounded"
              />
            </label>
          )}

          {errorMsg && !authRequiredError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Primary Place Order Button + Trust Footer */}
          {isAuthenticated && !authRequiredError && (
            <div className="space-y-2.5 pt-1">
              <button
                type="submit"
                disabled={isProcessing || isSigningIn}
                className="w-full py-3.5 px-5 rounded-xl bg-[#0A66D6] hover:bg-[#0856B8] disabled:opacity-60 text-white text-sm font-bold shadow-sm transition active:scale-[0.99] cursor-pointer"
              >
                {isProcessing
                  ? 'Placing Order...'
                  : method === 'COUNTER'
                  ? `Place Order · ₹${total.toFixed(0)} at Counter`
                  : `Place Order · ₹${total.toFixed(0)}`}
              </button>
              <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500 font-medium">
                <ShieldCheck className="w-4 h-4 text-[#0A66D6]" />
                <span>Secure & Safe Payments</span>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
