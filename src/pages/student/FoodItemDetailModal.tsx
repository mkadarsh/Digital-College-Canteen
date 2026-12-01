import React, { useState, useEffect } from 'react';
import { ArrowLeft, Heart, Minus, Plus, Clock, AlertCircle } from 'lucide-react';
import { MenuItem } from '../../types';
import { getFoodFallbackImage } from '../../utils/imageFallbacks';

interface FoodItemDetailModalProps {
  item: MenuItem | null;
  isCanteenClosed?: boolean;
  isFavorite?: boolean;
  onToggleFavorite?: (itemId: string) => void;
  onAddToCart: (item: MenuItem, quantity: number) => void;
  onClose: () => void;
}

export const FoodItemDetailModal: React.FC<FoodItemDetailModalProps> = ({
  item,
  isCanteenClosed = false,
  isFavorite = false,
  onToggleFavorite,
  onAddToCart,
  onClose,
}) => {
  const [quantity, setQuantity] = useState<number>(1);
  const [kitchenNote, setKitchenNote] = useState<string>('');

  useEffect(() => {
    setQuantity(1);
    setKitchenNote('');
  }, [item?.id]);

  if (!item) return null;

  const isCutoffPassed = Boolean(item.categoryRuleStatus && !item.categoryRuleStatus.isOpen);
  const isSoldOut = item.availableQuantity <= 0;
  const maxOrderable = Math.max(0, Number(item.availableQuantity || 0));
  const isOrderable = Boolean(item.isOrderable && !isCanteenClosed && !isCutoffPassed && !isSoldOut);
  const isMeal = item.categoryId === 'cat_lunch' || item.categoryRuleStatus?.orderingMode === 'PRE_ORDER';

  const handleConfirmAdd = () => {
    if (!isOrderable) return;
    onAddToCart(item, quantity);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={item.name}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full overflow-hidden border border-[#E2EAF4] shadow-2xl flex flex-col max-h-[92vh]"
      >
        {/* Full-bleed Photo Header */}
        <div className="relative h-60 sm:h-64 w-full bg-slate-100 shrink-0">
          <img
            src={item.imageUrl && item.imageUrl.trim() !== '' ? item.imageUrl : getFoodFallbackImage(item.categoryName || item.name)}
            alt={item.name}
            referrerPolicy="no-referrer"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = getFoodFallbackImage(item.categoryName || item.name);
            }}
            className="w-full h-full object-cover"
          />

          <div className="absolute inset-x-0 top-0 p-4 flex items-center justify-between">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back to menu"
              className="w-10 h-10 rounded-full bg-white/95 hover:bg-white text-slate-900 shadow-sm flex items-center justify-center transition cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            {onToggleFavorite && (
              <button
                type="button"
                onClick={() => onToggleFavorite(item.id)}
                aria-label={isFavorite ? 'Remove from favorites' : 'Save to favorites'}
                className="w-10 h-10 rounded-full bg-white/95 hover:bg-white text-slate-900 shadow-sm flex items-center justify-center transition cursor-pointer"
              >
                <Heart
                  className={`w-5 h-5 transition ${
                    isFavorite ? 'fill-rose-500 text-rose-500' : 'text-slate-600'
                  }`}
                />
              </button>
            )}
          </div>
        </div>

        {/* Detail Content */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight leading-snug">
                {item.name}
              </h2>
              <span
                className={`mt-1.5 w-3.5 h-3.5 rounded-xs border-2 flex items-center justify-center shrink-0 ${
                  item.isVegetarian ? 'border-emerald-600 bg-white' : 'border-rose-600 bg-white'
                }`}
                title={item.isVegetarian ? 'Vegetarian' : 'Non-Vegetarian'}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    item.isVegetarian ? 'bg-emerald-600' : 'bg-rose-600'
                  }`}
                />
              </span>
            </div>

            <div className="flex items-center gap-3 text-sm">
              <span className="text-lg font-extrabold text-slate-900 font-mono tabular-nums">
                ₹{item.price}
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-xs font-medium text-emerald-700">
                {item.categoryName || 'Canteen Special'}
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {item.availableQuantity} left
              </span>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed pt-1">
              {item.description || 'Freshly prepared at the College of Engineering Trikaripur canteen kitchen.'}
            </p>
          </div>

          {/* Availability / Cutoff Callout */}
          {(isCanteenClosed || isCutoffPassed || isSoldOut || isMeal) && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                isCanteenClosed || isCutoffPassed || isSoldOut
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-[#EEF5FD] border-[#CFE1FA] text-[#0856B8]'
              }`}
            >
              {isCanteenClosed || isCutoffPassed || isSoldOut ? (
                <AlertCircle className="w-4 h-4 shrink-0" />
              ) : (
                <Clock className="w-4 h-4 shrink-0" />
              )}
              <span>
                {isCanteenClosed
                  ? 'Canteen is currently closed for ordering.'
                  : isCutoffPassed
                  ? 'Meal pre-order cutoff (10:30 AM IST) has passed for today.'
                  : isSoldOut
                  ? 'This item is currently sold out.'
                  : 'Lunch meal pre-order · Available before 10:30 AM IST cutoff.'}
              </span>
            </div>
          )}

          {/* Quantity Stepper */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-800 block">Quantity</label>
            <div className="inline-flex items-center gap-3">
              <button
                type="button"
                disabled={!isOrderable || quantity <= 1}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="w-10 h-10 rounded-full border border-[#D9E2EF] bg-white hover:bg-slate-50 disabled:opacity-40 flex items-center justify-center text-slate-700 transition cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-8 text-center text-base font-bold text-slate-900 font-mono tabular-nums">
                {quantity}
              </span>
              <button
                type="button"
                disabled={!isOrderable || quantity >= maxOrderable}
                onClick={() => setQuantity((q) => Math.min(maxOrderable, q + 1))}
                aria-label="Increase quantity"
                className="w-10 h-10 rounded-full border border-[#D9E2EF] bg-white hover:bg-slate-50 disabled:opacity-40 flex items-center justify-center text-slate-700 transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Optional Preference Note */}
          <div className="p-3.5 rounded-2xl border border-[#E2EAF4] bg-[#F8FBFF] space-y-2">
            <label htmlFor="item-kitchen-note" className="text-xs font-bold text-slate-800 block">
              Counter Note (Optional)
            </label>
            <input
              id="item-kitchen-note"
              type="text"
              value={kitchenNote}
              onChange={(e) => setKitchenNote(e.target.value)}
              placeholder="e.g. Less spicy, pack separately"
              className="w-full px-3 py-2 rounded-xl border border-[#D9E2EF] bg-white text-xs text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#0A66D6]"
            />
          </div>
        </div>

        {/* Sticky Bottom Royal Blue CTA */}
        <div className="p-4 sm:p-5 bg-white border-t border-[#E2EAF4]">
          <button
            type="button"
            disabled={!isOrderable}
            onClick={handleConfirmAdd}
            className="w-full h-12 rounded-2xl bg-[#0A66D6] hover:bg-[#0856B8] disabled:bg-slate-300 disabled:text-slate-600 text-white font-bold text-sm transition flex items-center justify-center gap-2 cursor-pointer"
          >
            {isOrderable ? (
              <>
                <span>Add to Cart</span>
                <span className="font-mono tabular-nums">₹{(item.price * quantity).toFixed(0)}</span>
              </>
            ) : (
              <span>Currently Unavailable</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
