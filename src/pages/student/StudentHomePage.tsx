import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import { Category, MenuItem, Order, CanteenStatus } from '../../types';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useTenant } from '../../context/TenantContext';
import { CountdownTimer } from '../../components/common/CountdownTimer';
import { CartModal } from './CartModal';
import { OrderConfirmationModal } from './OrderConfirmationModal';
import { FoodItemDetailModal } from './FoodItemDetailModal';
import {
  Utensils,
  UtensilsCrossed,
  Search,
  Plus,
  Minus,
  AlertTriangle,
  Clock,
  ArrowRight,
  Store,
  Sparkles,
  Package,
  Coffee,
  Cookie,
  Candy,
  ChevronRight,
  Heart,
} from 'lucide-react';
import { getFoodFallbackImage } from '../../utils/imageFallbacks';

interface StudentHomePageProps {
  viewMode?: 'HOME' | 'MENU';
}

export const StudentHomePage: React.FC<StudentHomePageProps> = ({ viewMode = 'HOME' }) => {
  const { user } = useAuth();
  const { currentCanteen } = useTenant();
  const { cart, addToCart, addMultipleToCart, removeFromCart } = useCart();

  const [categories, setCategories] = useState<Category[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [canteenStatus, setCanteenStatus] = useState<CanteenStatus | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [vegOnly, setVegOnly] = useState<boolean>(false);
  const [activeOrders, setActiveOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [latestConfirmedOrder, setLatestConfirmedOrder] = useState<any>(null);
  const [detailItem, setDetailItem] = useState<MenuItem | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('cetkr_favorite_items');
      return saved ? new Set<string>(JSON.parse(saved)) : new Set<string>();
    } catch {
      return new Set<string>();
    }
  });

  const abortControllerRef = useRef<AbortController | null>(null);
  const menuSectionRef = useRef<HTMLDivElement | null>(null);

  const toggleFavorite = (itemId: string) => {
    setFavoriteIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      try {
        localStorage.setItem('cetkr_favorite_items', JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
  };

  const fetchMenuData = useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      setErrorMessage(null);
      const canteenId = currentCanteen?.id;
      const [catRes, menuRes, ordersRes] = await Promise.all([
        api.getCategories(canteenId, controller.signal),
        api.getMenu({ canteenId }, controller.signal),
        user
          ? api.getOrders(controller.signal).catch(() => ({ success: true, data: [] }))
          : Promise.resolve({ success: true, data: [] as Order[] }),
      ]);

      if (controller.signal.aborted) return;

      if (catRes.success) {
        setCategories(catRes.data);
        if (catRes.canteenStatus) {
          setCanteenStatus(catRes.canteenStatus);
        }
      }
      if (menuRes.success) {
        setMenuItems(menuRes.data);
        if (menuRes.canteenStatus) {
          setCanteenStatus(menuRes.canteenStatus);
        }
      }
      if (ordersRes.success) {
        const active = ordersRes.data.filter((o: Order) =>
          ['PLACED', 'PREPARING', 'READY_FOR_PICKUP'].includes(o.orderStatus)
        );
        setActiveOrders(active);
      }
    } catch (err: any) {
      if (controller.signal.aborted || (err instanceof ApiError && err.code === 'ABORTED')) {
        return;
      }
      console.warn('Menu data fetch interrupted:', err?.message || err);
      setErrorMessage(err?.message || 'Unable to connect to the canteen server. Please check your connection.');
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [currentCanteen?.id, user]);

  useEffect(() => {
    fetchMenuData();
    const interval = setInterval(fetchMenuData, 8000);
    return () => {
      clearInterval(interval);
      abortControllerRef.current?.abort();
    };
  }, [fetchMenuData]);

  const lunchCategory = categories.find(
    (c) => c.slug === 'lunch' || c.id === 'cat_lunch' || c.prefix === 'L'
  );

  const filteredItems = useMemo(() => {
    return menuItems.filter((item) => {
      if (selectedCategory !== 'all' && item.categoryId !== selectedCategory) return false;
      if (vegOnly && !item.isVegetarian) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          (item.categoryName && item.categoryName.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [menuItems, selectedCategory, vegOnly, searchQuery]);

  // Grouped sections for Screen 3 Menu view
  const groupedSections = useMemo(() => {
    const groups = new Map<string, { categoryName: string; items: MenuItem[] }>();
    for (const item of filteredItems) {
      const key = item.categoryId || 'other';
      const label = item.categoryName || 'Menu Items';
      if (!groups.has(key)) {
        groups.set(key, { categoryName: label, items: [] });
      }
      groups.get(key)!.items.push(item);
    }
    return Array.from(groups.entries()).map(([id, group]) => ({ id, ...group }));
  }, [filteredItems]);

  // Popular items for Screen 2 Home section
  const popularItems = useMemo(() => {
    const sorted = [...menuItems].sort(
      (a, b) => (b.soldQuantity ?? 0) - (a.soldQuantity ?? 0)
    );
    return sorted.slice(0, 4);
  }, [menuItems]);

  const getItemQuantityInCart = (itemId: string) => {
    const found = cart.find((ci) => ci.menuItem.id === itemId);
    return found ? found.quantity : 0;
  };

  const isCanteenClosed = canteenStatus ? !canteenStatus.isOpen : false;

  const getCategoryVisual = (catName: string, index: number) => {
    const lower = catName.toLowerCase();
    if (lower.includes('meal') || lower.includes('lunch') || lower.includes('rice')) {
      return {
        icon: Utensils,
        bg: 'bg-[#FFF3E6]',
        iconColor: 'text-[#D97706]',
      };
    }
    if (lower.includes('snack') || lower.includes('fast') || lower.includes('roll')) {
      return {
        icon: Cookie,
        bg: 'bg-[#FEF3C7]',
        iconColor: 'text-[#B45309]',
      };
    }
    if (lower.includes('bev') || lower.includes('drink') || lower.includes('tea') || lower.includes('coffee')) {
      return {
        icon: Coffee,
        bg: 'bg-[#E6F7EE]',
        iconColor: 'text-[#059669]',
      };
    }
    if (lower.includes('sweet') || lower.includes('dessert')) {
      return {
        icon: Candy,
        bg: 'bg-[#FEE2E2]',
        iconColor: 'text-[#DC2626]',
      };
    }
    const palette = [
      { icon: Utensils, bg: 'bg-[#EEF5FD]', iconColor: 'text-[#0A66D6]' },
      { icon: Cookie, bg: 'bg-[#FEF3C7]', iconColor: 'text-[#B45309]' },
      { icon: Coffee, bg: 'bg-[#E6F7EE]', iconColor: 'text-[#059669]' },
      { icon: Candy, bg: 'bg-[#FCE7F3]', iconColor: 'text-[#BE185D]' },
    ];
    return palette[index % palette.length];
  };

  const handleCategoryShortcut = (categoryId: string) => {
    setSelectedCategory(categoryId);
    if (menuSectionRef.current) {
      menuSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const renderOrderAction = (item: MenuItem, compact: boolean = false) => {
    const qty = getItemQuantityInCart(item.id);
    const isCutoffPassed = item.categoryRuleStatus && !item.categoryRuleStatus.isOpen;
    const isSoldOut = item.availableQuantity <= 0;

    if (isCanteenClosed) {
      return (
        <span className="text-[11px] font-semibold text-slate-400 whitespace-nowrap">
          Closed
        </span>
      );
    }
    if (isCutoffPassed) {
      return (
        <span className="text-[11px] font-semibold text-rose-600 whitespace-nowrap">
          Cutoff Closed
        </span>
      );
    }
    if (isSoldOut) {
      return (
        <span className="text-[11px] font-semibold text-slate-400 whitespace-nowrap">
          Sold Out
        </span>
      );
    }
    if (qty > 0) {
      return (
        <div
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center border border-[#0A66D6] rounded-xl bg-[#EEF5FD] p-0.5 shrink-0"
        >
          <button
            type="button"
            onClick={() => removeFromCart(item.id)}
            aria-label={`Remove one ${item.name}`}
            className="w-7 h-7 rounded-lg bg-white hover:bg-blue-50 flex items-center justify-center text-[#0A66D6] font-bold cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="w-7 text-center font-bold text-xs text-[#0A66D6] font-mono tabular-nums">
            {qty}
          </span>
          <button
            type="button"
            onClick={() => addToCart(item)}
            aria-label={`Add one more ${item.name}`}
            className="w-7 h-7 rounded-lg bg-white hover:bg-blue-50 flex items-center justify-center text-[#0A66D6] font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    }
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          addToCart(item);
        }}
        className={`${
          compact ? 'px-4 py-1.5' : 'px-4 py-2'
        } rounded-xl bg-[#0A66D6] hover:bg-[#0856B8] text-white text-xs font-bold transition active:scale-95 cursor-pointer whitespace-nowrap shrink-0`}
      >
        Add
      </button>
    );
  };

  const formatTime12 = (timeStr?: string) => {
    if (!timeStr) return '';
    const [hStr, mStr] = timeStr.split(':');
    let h = parseInt(hStr, 10);
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${mStr || '00'} ${ampm}`;
  };

  const openDisplay = canteenStatus?.openTime ? formatTime12(canteenStatus.openTime) : '8:30 AM';
  const closeDisplay = canteenStatus?.closeTime ? formatTime12(canteenStatus.closeTime) : '5:30 PM';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-10 space-y-6">
      {/* Canteen Closed Announcement Banner */}
      {canteenStatus && !canteenStatus.isOpen && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-rose-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-100 flex items-center justify-center text-rose-600 shrink-0">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm">
                {canteenStatus.isWeekend && !canteenStatus.enableWeekendOperation
                  ? 'Canteen Closed for the Weekend'
                  : 'Canteen is Currently Closed'}
              </div>
              <p className="text-xs text-rose-700 mt-0.5">
                {canteenStatus.message} · Standard Schedule: Mon–Fri, {openDisplay} – {closeDisplay} IST
              </p>
            </div>
          </div>
          <div className="text-xs font-mono tabular-nums font-semibold text-rose-800 shrink-0">
            IST {canteenStatus.currentTimeIST}
          </div>
        </div>
      )}

      {/* Weekend Special Event Override Notice */}
      {canteenStatus && canteenStatus.isOpen && canteenStatus.isWeekend && canteenStatus.enableWeekendOperation && (
        <div className="bg-[#EEF5FD] border border-[#CFE1FA] rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-[#063A82]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0A66D6] text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm">Special Event: Weekend Canteen Active</div>
              <p className="text-xs text-[#0856B8] mt-0.5">{canteenStatus.message}</p>
            </div>
          </div>
          <div className="text-xs font-mono tabular-nums font-semibold text-[#0856B8] shrink-0">
            IST {canteenStatus.currentTimeIST}
          </div>
        </div>
      )}

      {/* Active Token Live Banner */}
      {activeOrders.length > 0 && (
        <div className="bg-[#0A66D6] rounded-2xl p-4 sm:p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold">
              <span>Active Token:</span>
              <span className="font-mono tabular-nums text-base">{activeOrders[0].token}</span>
              <span className="text-blue-200" aria-hidden="true">·</span>
              <span className="text-xs font-semibold text-blue-100">
                {activeOrders[0].orderStatus === 'READY_FOR_PICKUP'
                  ? 'Ready at Counter'
                  : activeOrders[0].orderStatus.replace(/_/g, ' ')}
              </span>
            </div>
            <p className="text-xs text-blue-100">{activeOrders[0].itemsSummary}</p>
          </div>

          <Link
            to={`/student/orders/${activeOrders[0].id}`}
            className="px-4 py-2 rounded-xl bg-white text-[#063A82] hover:bg-blue-50 font-bold text-xs inline-flex items-center gap-1.5 transition shrink-0 whitespace-nowrap"
          >
            <span>Track Order &amp; QR</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* HOME MODE: Campus Hero + Quick Action Tiles + Categories + Popular Items */}
      {viewMode === 'HOME' && (
        <>
          {/* Screen 2 Campus Hero Card */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-8 relative rounded-2xl overflow-hidden min-h-[220px] sm:min-h-[260px] border border-[#CFE1FA]">
              <img
                src="/assets/aistudio/image_dcd758f3.png"
                alt="College of Engineering Trikaripur Campus"
                className="w-full h-full object-cover absolute inset-0"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#063A82]/90 via-[#0856B8]/70 to-[#0A66D6]/20" />
              <div className="relative z-10 h-full p-6 sm:p-8 flex flex-col justify-between text-white">
                <div className="space-y-2 max-w-lg">
                  <p className="text-xs font-semibold text-blue-100">
                    College of Engineering Trikaripur · {currentCanteen?.name || 'Main Canteen'}
                  </p>
                  <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight text-balance">
                    Fresh Food For Bright Minds
                  </h1>
                  <p className="text-xs sm:text-sm text-blue-100 leading-relaxed">
                    Order your favourite meals from the college canteen and skip the counter queue.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-4">
                  <Link
                    to="/menu"
                    className="px-4 py-2 rounded-xl bg-white text-[#063A82] hover:bg-blue-50 text-xs font-bold inline-flex items-center gap-1.5 transition whitespace-nowrap"
                  >
                    <span>Browse Menu</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <span className="text-xs text-blue-100 font-mono tabular-nums">
                    Hours: {openDisplay} – {closeDisplay} IST
                  </span>
                </div>
              </div>
            </div>

            {/* Right Column: 2 Quick Action Tiles + Lunch Cutoff Timer */}
            <div className="lg:col-span-4 flex flex-col justify-between gap-3">
              <div className="grid grid-cols-2 gap-3 flex-1">
                <Link
                  to="/menu"
                  className="rounded-2xl bg-[#EEF5FD] hover:bg-[#E2EEFC] border border-[#CFE1FA] p-4 flex flex-col justify-between transition"
                >
                  <div className="w-10 h-10 rounded-xl bg-white border border-[#CFE1FA] text-[#0A66D6] flex items-center justify-center">
                    <UtensilsCrossed className="w-5 h-5" />
                  </div>
                  <div className="mt-4">
                    <div className="text-sm font-bold text-slate-900">Today&apos;s Menu</div>
                    <p className="text-xs text-slate-600 mt-0.5">Explore our latest items</p>
                  </div>
                </Link>

                <Link
                  to="/student/orders"
                  className="rounded-2xl bg-[#EEF5FD] hover:bg-[#E2EEFC] border border-[#CFE1FA] p-4 flex flex-col justify-between transition"
                >
                  <div className="w-10 h-10 rounded-xl bg-white border border-[#CFE1FA] text-[#0A66D6] flex items-center justify-center">
                    <Package className="w-5 h-5" />
                  </div>
                  <div className="mt-4">
                    <div className="text-sm font-bold text-slate-900">My Orders</div>
                    <p className="text-xs text-slate-600 mt-0.5">Track your current orders</p>
                  </div>
                </Link>
              </div>

              {lunchCategory?.ruleStatus && (
                <div>
                  <CountdownTimer
                    initialSecondsRemaining={lunchCategory.ruleStatus.secondsRemaining}
                    endTimeStr={
                      lunchCategory.ruleStatus.orderingEndTime || lunchCategory.orderingEndTime
                    }
                    categoryName="Lunch Pre-Order"
                    mode={lunchCategory.orderingMode}
                    onExpire={fetchMenuData}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Categories Strip */}
          {categories.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 tracking-tight">Categories</h2>
                <Link
                  to="/menu"
                  className="text-xs font-bold text-[#0A66D6] hover:text-[#0856B8] inline-flex items-center gap-0.5"
                >
                  <span>See All</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {categories.slice(0, 4).map((cat, index) => {
                  const visual = getCategoryVisual(cat.name, index);
                  const CatIcon = visual.icon;
                  const isActiveCat = selectedCategory === cat.id;

                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleCategoryShortcut(cat.id)}
                      className={`p-3.5 rounded-2xl border bg-white hover:border-[#93C0F7] flex items-center gap-3 transition text-left cursor-pointer ${
                        isActiveCat ? 'border-[#0A66D6] ring-2 ring-[#0A66D6]/15' : 'border-[#E2EAF4]'
                      }`}
                    >
                      <div
                        className={`w-12 h-12 rounded-xl ${visual.bg} ${visual.iconColor} flex items-center justify-center shrink-0`}
                      >
                        <CatIcon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 truncate">{cat.name}</div>
                        <div className="text-xs text-slate-500">
                          {cat.ruleStatus && !cat.ruleStatus.isOpen ? 'Cutoff closed' : 'Tap to view'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Popular Items Spotlight */}
          {popularItems.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 tracking-tight">Popular Items</h2>
                <Link
                  to="/menu"
                  className="text-xs font-bold text-[#0A66D6] hover:text-[#0856B8] inline-flex items-center gap-0.5"
                >
                  <span>See All</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {popularItems.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => setDetailItem(item)}
                    className="bg-white rounded-2xl border border-[#E2EAF4] hover:border-[#93C0F7] p-3.5 flex items-center justify-between gap-3 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={
                          item.imageUrl && item.imageUrl.trim() !== ''
                            ? item.imageUrl
                            : getFoodFallbackImage(item.categoryName || item.name)
                        }
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = getFoodFallbackImage(
                            item.categoryName || item.name
                          );
                        }}
                        className="w-16 h-16 rounded-xl object-cover shrink-0 bg-slate-100"
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 truncate">{item.name}</div>
                        <div className="text-xs font-mono tabular-nums font-bold text-[#0A66D6] mt-0.5">
                          ₹{item.price}
                        </div>
                        <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                          Popular
                        </div>
                      </div>
                    </div>

                    {renderOrderAction(item, true)}
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {/* MENU MODE HEADER */}
      {viewMode === 'MENU' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Canteen Menu</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {currentCanteen?.name || 'Main Canteen'} · Live stock &amp; pre-order availability
            </p>
          </div>
          {lunchCategory?.ruleStatus && (
            <div className="shrink-0">
              <CountdownTimer
                initialSecondsRemaining={lunchCategory.ruleStatus.secondsRemaining}
                endTimeStr={lunchCategory.ruleStatus.orderingEndTime || lunchCategory.orderingEndTime}
                categoryName="Lunch Pre-Order"
                mode={lunchCategory.orderingMode}
                onExpire={fetchMenuData}
              />
            </div>
          )}
        </div>
      )}

      {/* SEARCH & CATEGORY FILTER BAR */}
      <div ref={menuSectionRef} className="space-y-3 pt-1">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              placeholder="Search for food..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search for food"
              className="w-full pl-10 pr-4 py-2.5 bg-white border border-[#E2EAF4] rounded-2xl text-xs text-slate-900 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#0A66D6]"
            />
          </div>

          <button
            type="button"
            onClick={() => setVegOnly(!vegOnly)}
            className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 transition shrink-0 cursor-pointer ${
              vegOnly
                ? 'bg-emerald-50 border-emerald-500 text-emerald-700'
                : 'bg-white border-[#E2EAF4] text-slate-600 hover:bg-slate-50'
            }`}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${vegOnly ? 'bg-emerald-600' : 'bg-slate-400'}`}
            />
            <span>Veg Only</span>
          </button>
        </div>

        {/* Category Segmented Filter Buttons */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer shrink-0 ${
              selectedCategory === 'all'
                ? 'bg-[#0A66D6] text-white'
                : 'bg-white border border-[#E2EAF4] text-slate-600 hover:bg-slate-50'
            }`}
          >
            All ({menuItems.length})
          </button>

          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                selectedCategory === cat.id
                  ? 'bg-[#0A66D6] text-white'
                  : 'bg-white border border-[#E2EAF4] text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span>{cat.name}</span>
              {cat.ruleStatus && !cat.ruleStatus.isOpen && (
                <span className="text-[10px] text-rose-500 font-bold">· Closed</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* MENU ITEMS DISPLAY */}
      {errorMessage && menuItems.length === 0 ? (
        <div className="bg-white rounded-2xl p-10 text-center border border-rose-200 space-y-4 max-w-lg mx-auto">
          <div className="w-12 h-12 bg-rose-100 text-rose-600 rounded-2xl flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-bold text-slate-800 text-base">Unable to Load Canteen Menu</h3>
            <p className="text-xs text-slate-500 mt-1">{errorMessage}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setIsLoading(true);
              fetchMenuData();
            }}
            className="px-5 py-2.5 rounded-xl bg-[#0A66D6] hover:bg-[#0856B8] text-white font-bold text-xs transition cursor-pointer"
          >
            Retry Connection
          </button>
        </div>
      ) : isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="bg-white rounded-2xl p-4 border border-[#E2EAF4] animate-pulse space-y-3">
              <div className="h-36 bg-slate-100 rounded-xl" />
              <div className="h-4 bg-slate-100 rounded w-3/4" />
              <div className="h-3 bg-slate-100 rounded w-1/2" />
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-[#E2EAF4] space-y-3">
          <Utensils className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="font-bold text-slate-700 text-base">No food items found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Try clearing your search query or switching to All categories.
          </p>
        </div>
      ) : viewMode === 'MENU' ? (
        /* Screen 3 Grouped Category List Layout */
        <div className="space-y-6">
          {groupedSections.map((group) => (
            <section key={group.id} className="space-y-3">
              <h2 className="text-base font-bold text-slate-900 tracking-tight">{group.categoryName}</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {group.items.map((item) => {
                  const isCutoffPassed = item.categoryRuleStatus && !item.categoryRuleStatus.isOpen;
                  const isSoldOut = item.availableQuantity <= 0;
                  const isLowStock = !isSoldOut && item.availableQuantity <= item.lowStockThreshold;
                  const isOrderable = item.isOrderable && !isCanteenClosed && !isCutoffPassed && !isSoldOut;

                  return (
                    <div
                      key={item.id}
                      onClick={() => setDetailItem(item)}
                      className={`bg-white rounded-2xl border p-3.5 flex items-center justify-between gap-3 transition cursor-pointer ${
                        !isOrderable
                          ? 'border-[#E2EAF4] opacity-75'
                          : 'border-[#E2EAF4] hover:border-[#93C0F7]'
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        <img
                          src={
                            item.imageUrl && item.imageUrl.trim() !== ''
                              ? item.imageUrl
                              : getFoodFallbackImage(item.categoryName || item.name)
                          }
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = getFoodFallbackImage(
                              item.categoryName || item.name
                            );
                          }}
                          className="w-20 h-20 rounded-xl object-cover shrink-0 bg-slate-100"
                        />

                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`w-2.5 h-2.5 rounded-xs border flex items-center justify-center shrink-0 ${
                                item.isVegetarian ? 'border-emerald-600' : 'border-rose-600'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  item.isVegetarian ? 'bg-emerald-600' : 'bg-rose-600'
                                }`}
                              />
                            </span>
                            <h3 className="font-bold text-sm text-slate-900 truncate">{item.name}</h3>
                          </div>

                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-extrabold text-slate-900 font-mono tabular-nums">
                              ₹{item.price}
                            </span>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            {isLowStock && !isCutoffPassed && !isCanteenClosed ? (
                              <span className="text-amber-700 font-semibold font-mono tabular-nums">
                                Only {item.availableQuantity} left
                              </span>
                            ) : (
                              <span className="text-slate-500 font-mono tabular-nums">
                                {item.availableQuantity} left
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-slate-500 line-clamp-1">{item.description}</p>
                        </div>
                      </div>

                      {renderOrderAction(item, true)}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        /* Home Full Grid */
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 tracking-tight">All Menu Items</h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {filteredItems.length} item{filteredItems.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredItems.map((item) => {
              const isCutoffPassed = item.categoryRuleStatus && !item.categoryRuleStatus.isOpen;
              const isSoldOut = item.availableQuantity <= 0;
              const isLowStock = !isSoldOut && item.availableQuantity <= item.lowStockThreshold;
              const isOrderable = item.isOrderable && !isCanteenClosed && !isCutoffPassed && !isSoldOut;
              const isFav = favoriteIds.has(item.id);

              return (
                <div
                  key={item.id}
                  onClick={() => setDetailItem(item)}
                  className={`bg-white rounded-2xl border transition overflow-hidden flex flex-col justify-between cursor-pointer ${
                    !isOrderable
                      ? 'border-[#E2EAF4] opacity-80'
                      : 'border-[#E2EAF4] hover:border-[#93C0F7]'
                  }`}
                >
                  <div>
                    <div className="relative h-40 w-full bg-slate-100 overflow-hidden">
                      <img
                        src={
                          item.imageUrl && item.imageUrl.trim() !== ''
                            ? item.imageUrl
                            : getFoodFallbackImage(item.categoryName || item.name)
                        }
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = getFoodFallbackImage(
                            item.categoryName || item.name
                          );
                        }}
                        className="w-full h-full object-cover"
                      />

                      <div className="absolute top-3 left-3 bg-white/95 p-1 rounded-md shadow-2xs flex items-center">
                        <span
                          className={`w-3 h-3 rounded-xs border-2 flex items-center justify-center ${
                            item.isVegetarian ? 'border-emerald-600' : 'border-rose-600'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              item.isVegetarian ? 'bg-emerald-600' : 'bg-rose-600'
                            }`}
                          />
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite(item.id);
                        }}
                        aria-label={isFav ? `Remove ${item.name} from favorites` : `Favorite ${item.name}`}
                        className="absolute top-3 right-3 w-7 h-7 rounded-full bg-white/95 flex items-center justify-center shadow-2xs cursor-pointer"
                      >
                        <Heart
                          className={`w-3.5 h-3.5 ${
                            isFav ? 'fill-rose-500 text-rose-500' : 'text-slate-500'
                          }`}
                        />
                      </button>

                      {(isCanteenClosed || isCutoffPassed || isSoldOut || isLowStock) && (
                        <div className="absolute bottom-2.5 left-3">
                          {isCanteenClosed ? (
                            <span className="px-2 py-0.5 rounded-md bg-slate-900/90 text-white text-[10px] font-bold">
                              Canteen Closed
                            </span>
                          ) : isCutoffPassed ? (
                            <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold">
                              Pre-Order Closed
                            </span>
                          ) : isSoldOut ? (
                            <span className="px-2 py-0.5 rounded-md bg-slate-900/90 text-white text-[10px] font-bold">
                              Sold Out
                            </span>
                          ) : isLowStock ? (
                            <span className="px-2 py-0.5 rounded-md bg-amber-600 text-white text-[10px] font-bold font-mono tabular-nums">
                              Only {item.availableQuantity} left
                            </span>
                          ) : null}
                        </div>
                      )}
                    </div>

                    <div className="p-4 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-bold text-sm text-slate-900 leading-snug">{item.name}</h3>
                        <span className="font-extrabold text-sm text-slate-900 font-mono tabular-nums shrink-0">
                          ₹{item.price}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                      <div className="flex items-center justify-between text-xs pt-1 text-slate-500">
                        <span>{item.categoryName}</span>
                        <span className="font-mono tabular-nums">Stock: {item.availableQuantity}</span>
                      </div>
                    </div>
                  </div>

                  <div className="px-4 py-3 border-t border-[#EDF2F9] flex items-center justify-between gap-2">
                    <div className="text-[11px] text-slate-500">
                      {item.categoryId === 'cat_lunch' || item.categoryRuleStatus?.orderingMode === 'PRE_ORDER' ? (
                        <span className="text-[#0A66D6] font-medium inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>10:30 AM Cutoff</span>
                        </span>
                      ) : (
                        <span className="text-emerald-700 font-medium">Available Now</span>
                      )}
                    </div>
                    {renderOrderAction(item)}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Food Item Detail Sheet (Screen 4) */}
      <FoodItemDetailModal
        item={detailItem}
        isCanteenClosed={isCanteenClosed}
        isFavorite={detailItem ? favoriteIds.has(detailItem.id) : false}
        onToggleFavorite={toggleFavorite}
        onAddToCart={(item, qty) => addMultipleToCart(item, qty)}
        onClose={() => setDetailItem(null)}
      />

      {/* Cart Modal (Screen 5) */}
      <CartModal onOrderSuccess={(orderData) => setLatestConfirmedOrder(orderData)} />

      {/* Order Confirmed Modal */}
      <OrderConfirmationModal
        orderData={latestConfirmedOrder}
        isOpen={Boolean(latestConfirmedOrder)}
        onClose={() => setLatestConfirmedOrder(null)}
      />
    </div>
  );
};
