import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import {
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  ArrowLeft,
  AlertTriangle,
  UserCheck,
  LogIn,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { MockPaymentModal } from './MockPaymentModal';
import { getFoodFallbackImage } from '../../utils/imageFallbacks';

interface CartModalProps {
  onOrderSuccess: (orderData: any) => void;
}

export const CartModal: React.FC<CartModalProps> = ({ onOrderSuccess }) => {
  const navigate = useNavigate();
  const { user, isAuthenticated, switchRole, refreshUser } = useAuth();
  const { cart, addToCart, removeFromCart, deleteFromCart, clearCart, isCartOpen, setIsCartOpen } = useCart();
  const [quoteData, setQuoteData] = useState<any>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [requiresSignIn, setRequiresSignIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);

  useEffect(() => {
    if (isAuthenticated) {
      setRequiresSignIn(false);
    }
  }, [isAuthenticated]);

  if (!isCartOpen) return null;

  const validateAndOpenPayment = async (skipAuthPrompt = false) => {
    setIsValidating(true);
    setErrorMsg(null);
    try {
      const itemsPayload = cart.map((ci) => ({
        menuItemId: ci.menuItem.id,
        quantity: ci.quantity,
      }));

      const res = await api.getCartQuote(itemsPayload);
      if (res.success) {
        setQuoteData(res.data);
        const serverAuthenticated = res.data?.authenticated !== false;

        if (!skipAuthPrompt && (!user || !serverAuthenticated)) {
          if (user && !serverAuthenticated) {
            await refreshUser();
          }
          setRequiresSignIn(true);
          return;
        }

        setRequiresSignIn(false);
        setIsPaymentOpen(true);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Cart validation failed. Please check cutoff times or item availability.');
    } finally {
      setIsValidating(false);
    }
  };

  const handleProceedToCheckout = async () => {
    await validateAndOpenPayment(false);
  };

  const handleQuickDemoStudentAndProceed = async () => {
    setIsSigningIn(true);
    setErrorMsg(null);
    try {
      await switchRole('STUDENT');
      setRequiresSignIn(false);
      await validateAndOpenPayment(true);
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to sign in as demo student. Please try the login page.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoToLogin = () => {
    setIsCartOpen(false);
    navigate('/login');
  };

  const handlePaymentSuccess = (orderData: any) => {
    setIsPaymentOpen(false);
    setIsCartOpen(false);
    onOrderSuccess(orderData);
  };

  const subtotal = cart.reduce((acc, ci) => acc + ci.menuItem.price * ci.quantity, 0);

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-xs sm:p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Your Canteen Cart"
          className="bg-[#F5F8FC] rounded-t-3xl sm:rounded-3xl max-w-lg w-full shadow-2xl border border-[#E2EAF4] overflow-hidden flex flex-col max-h-[92vh]"
        >
          {/* Clean Storyboard Header */}
          <div className="px-5 py-4 bg-white border-b border-[#E2EAF4] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                aria-label="Close cart"
                className="p-1.5 rounded-xl text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div>
                <h3 className="font-bold text-base text-slate-900">Cart</h3>
                <span className="text-xs text-slate-500">
                  {cart.length} item{cart.length === 1 ? '' : 's'}
                </span>
              </div>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={clearCart}
                className="text-xs text-rose-600 hover:text-rose-700 font-semibold px-2.5 py-1 rounded-lg hover:bg-rose-50 transition cursor-pointer"
              >
                Clear All
              </button>
            )}
          </div>

          {/* Cart items list */}
          <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-3">
            {cart.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E2EAF4] py-12 px-6 text-center space-y-3">
                <div className="w-14 h-14 rounded-full bg-[#EEF5FD] text-[#0A66D6] mx-auto flex items-center justify-center">
                  <ShoppingBag className="w-7 h-7" />
                </div>
                <h4 className="font-bold text-slate-800 text-sm">Your cart is currently empty</h4>
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  Browse today&apos;s menu and add your favourite meals, snacks, or beverages.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-2.5">
                  {cart.map(({ menuItem, quantity }) => (
                    <div
                      key={menuItem.id}
                      className="bg-white rounded-2xl border border-[#E2EAF4] p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <img
                          src={
                            menuItem.imageUrl && menuItem.imageUrl.trim() !== ''
                              ? menuItem.imageUrl
                              : getFoodFallbackImage(menuItem.categoryName || menuItem.name)
                          }
                          alt={menuItem.name}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = getFoodFallbackImage(
                              menuItem.categoryName || menuItem.name
                            );
                          }}
                          className="w-16 h-16 rounded-xl object-cover border border-slate-100 shrink-0"
                        />
                        <div className="min-w-0 space-y-1.5">
                          <h4 className="font-bold text-sm text-slate-900 truncate">
                            {menuItem.name}
                          </h4>
                          <div className="text-xs font-mono tabular-nums font-bold text-slate-700">
                            ₹{menuItem.price}
                          </div>
                          {/* Quantity controls */}
                          <div className="inline-flex items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => removeFromCart(menuItem.id)}
                              aria-label={`Decrease quantity of ${menuItem.name}`}
                              className="w-7 h-7 rounded-full border border-[#D9E2EF] bg-white hover:bg-slate-50 flex items-center justify-center text-slate-700 cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-5 text-center font-bold text-xs text-slate-900 font-mono tabular-nums">
                              {quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => addToCart(menuItem)}
                              aria-label={`Increase quantity of ${menuItem.name}`}
                              className="w-7 h-7 rounded-full border border-[#D9E2EF] bg-white hover:bg-slate-50 flex items-center justify-center text-slate-700 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col items-end justify-between self-stretch shrink-0">
                        <button
                          type="button"
                          onClick={() => deleteFromCart(menuItem.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition cursor-pointer"
                          title="Remove item"
                          aria-label={`Remove ${menuItem.name} from cart`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <span className="font-mono tabular-nums font-bold text-xs text-slate-900">
                          ₹{(menuItem.price * quantity).toFixed(0)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Summary Card */}
                <div className="bg-white rounded-2xl border border-[#E2EAF4] p-4 space-y-2 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-semibold text-slate-900 font-mono tabular-nums">
                      ₹{(subtotal ?? 0).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Service Charge</span>
                    <span className="font-semibold text-emerald-700 font-mono tabular-nums">₹0.00</span>
                  </div>
                  <div className="flex justify-between pt-2.5 border-t border-slate-100 font-bold text-base text-slate-900">
                    <span>Total</span>
                    <span className="font-mono tabular-nums text-slate-900">₹{(subtotal ?? 0).toFixed(2)}</span>
                  </div>
                </div>

                {/* Self-Pickup Notice Banner (Screen 5) */}
                <div className="p-3.5 rounded-2xl bg-[#EEF5FD] border border-[#CFE1FA] text-xs text-[#0856B8] flex items-start gap-2.5">
                  <Store className="w-4 h-4 shrink-0 mt-0.5 text-[#0A66D6]" />
                  <span>
                    You can collect your order from the canteen counter. No delivery available.
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Footer Checkout */}
          {cart.length > 0 && (
            <div className="p-4 sm:p-5 bg-white border-t border-[#E2EAF4] space-y-3">
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {(!isAuthenticated || requiresSignIn) && (
                <div className="p-3.5 rounded-2xl bg-[#EEF5FD] border border-[#CFE1FA] space-y-2.5">
                  <div className="flex items-start space-x-2">
                    <ShieldCheck className="w-4 h-4 text-[#0A66D6] shrink-0 mt-0.5" />
                    <div className="text-xs text-slate-800">
                      <span className="font-bold block">Sign in required to place your order</span>
                      <span className="text-[11px] text-slate-600">
                        Your cart is saved. Sign in with your student session to proceed to checkout.
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleQuickDemoStudentAndProceed}
                      disabled={isSigningIn || isValidating}
                      className="py-2.5 px-3 rounded-xl bg-[#0A66D6] hover:bg-[#0856B8] disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center space-x-1.5 transition cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>{isSigningIn ? 'Signing in...' : 'Demo Student & Pay'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleGoToLogin}
                      disabled={isSigningIn || isValidating}
                      className="py-2.5 px-3 rounded-xl bg-white hover:bg-slate-50 border border-[#CFE1FA] text-slate-800 text-xs font-bold flex items-center justify-center space-x-1.5 transition cursor-pointer"
                    >
                      <LogIn className="w-3.5 h-3.5 text-[#0A66D6]" />
                      <span>College Email Sign In</span>
                    </button>
                  </div>
                </div>
              )}

              {isAuthenticated && !requiresSignIn && (
                <button
                  type="button"
                  onClick={handleProceedToCheckout}
                  disabled={isValidating}
                  className="w-full h-12 px-4 rounded-2xl bg-[#0A66D6] hover:bg-[#0856B8] text-white font-bold text-sm transition flex items-center justify-center cursor-pointer disabled:opacity-60"
                >
                  {isValidating ? 'Verifying Order...' : 'Proceed to Checkout'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <MockPaymentModal
        isOpen={isPaymentOpen}
        quoteData={quoteData}
        onClose={() => setIsPaymentOpen(false)}
        onSuccess={handlePaymentSuccess}
      />
    </>
  );
};
