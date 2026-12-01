import { db } from '../database/db';
import { Category, MenuItem, ItemAvailabilityStatus, CanteenSettings } from '../types';
import { TimeService } from './timeService';

export interface CategoryRuleStatus {
  categoryId: string;
  categoryName: string;
  isOpen: boolean;
  orderingMode: 'PRE_ORDER' | 'REAL_TIME';
  orderingStartTime: string;
  orderingEndTime: string;
  secondsRemaining: number;
  message: string;
}

export interface ItemAvailabilityResult {
  status: ItemAvailabilityStatus;
  isOrderable: boolean;
  isSoldOut: boolean;
  isLowStock: boolean;
  reason: string | null;
}

export class RuleEngine {
  /**
   * Helper to format "10:30" to "10:30 AM"
   */
  public static formatTime12Hour(time24: string): string {
    const [hStr, mStr] = time24.split(':');
    let h = parseInt(hStr, 10);
    const m = mStr || '00';
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    if (h === 0) h = 12;
    return `${h}:${m} ${ampm}`;
  }

  /**
   * Helper to determine if a category is a Lunch pre-order category
   */
  public static isLunchCategory(category?: Category | null): boolean {
    if (!category) return false;
    const slug = (category.slug || '').toLowerCase();
    const name = (category.name || '').toLowerCase();
    const id = (category.id || '').toLowerCase();
    return (
      category.orderingMode === 'PRE_ORDER' ||
      slug === 'lunch' ||
      slug.includes('lunch') ||
      slug.includes('meal') ||
      slug.includes('thali') ||
      name === 'lunch' ||
      name.includes('lunch') ||
      name.includes('thali') ||
      name.includes('meal') ||
      id.includes('lunch')
    );
  }

  /**
   * Evaluates if a given category is currently open for ordering.
   * Scoped to the specific Canteen and respects CanteenSettings (e.g. per-canteen lunch cutoff).
   * - Lunch: open until configured lunchCutoffTime.
   * - Breakfast, Snacks, Drinks: open throughout canteen operating hours (openingTime - closingTime).
   */
  public static checkCategoryAvailability(
    categoryId: string,
    referenceDate: Date = TimeService.getCurrentDate(),
    canteenIdOrSettings?: string | CanteenSettings
  ): CategoryRuleStatus {
    const category = db.categories.find((c) => c.id === categoryId);
    if (!category || !category.isActive) {
      return {
        categoryId,
        categoryName: category?.name || 'Unknown Category',
        isOpen: false,
        orderingMode: 'REAL_TIME',
        orderingStartTime: '00:00',
        orderingEndTime: '00:00',
        secondsRemaining: 0,
        message: 'This category is currently inactive.',
      };
    }

    const canteenId = typeof canteenIdOrSettings === 'string'
      ? canteenIdOrSettings
      : (canteenIdOrSettings?.canteenId || category.canteenId || db.canteens[0]?.id || 'can_main');

    const settings: CanteenSettings = typeof canteenIdOrSettings === 'object' && canteenIdOrSettings !== null
      ? canteenIdOrSettings
      : db.getCanteenSettings(canteenId);

    const timezone = settings.timezone || 'Asia/Kolkata';
    const openingTime = settings.openingTime || '08:30';
    const closingTime = settings.closingTime || '17:30';
    const lunchCutoffTime = settings.lunchCutoffTime || '10:30';

    // Check specific canteen operating hours (from CanteenSettings in canteen timezone)
    const canteenOpen = TimeService.isCanteenOpen(referenceDate, canteenId);
    const { totalSeconds } = TimeService.getCurrentHoursAndMinutes(referenceDate, timezone);
    const openSeconds = TimeService.parseTimeToSeconds(openingTime);
    const closeSeconds = TimeService.parseTimeToSeconds(closingTime);

    const isLunch = this.isLunchCategory(category);
    let orderingStartTime: string;
    let orderingEndTime: string;
    let isCategoryOpen: boolean;
    let secondsRemaining: number;
    let message = '';

    if (isLunch) {
      // Lunch is orderable only until the configured lunch cutoff
      orderingStartTime = openingTime;
      orderingEndTime = lunchCutoffTime;
      const cutoffSeconds = TimeService.parseTimeToSeconds(lunchCutoffTime);
      const isWithinLunchHours = totalSeconds >= openSeconds && totalSeconds <= cutoffSeconds;
      isCategoryOpen = canteenOpen && isWithinLunchHours;
      secondsRemaining = isCategoryOpen ? cutoffSeconds - totalSeconds : 0;

      if (!canteenOpen) {
        const canteenStatus = TimeService.getCanteenStatus(referenceDate, canteenId);
        message = canteenStatus.message;
      } else if (totalSeconds > cutoffSeconds) {
        message = `Lunch pre-ordering closed at ${this.formatTime12Hour(lunchCutoffTime)} IST.`;
      } else if (totalSeconds < openSeconds) {
        message = `Lunch pre-ordering opens at ${this.formatTime12Hour(openingTime)} IST.`;
      } else {
        message = `Pre-order open until ${this.formatTime12Hour(lunchCutoffTime)} IST.`;
      }
    } else {
      // Breakfast, Snacks, Drinks: No special cutoff. Available during canteen hours if stock exists.
      orderingStartTime = openingTime;
      orderingEndTime = closingTime;
      isCategoryOpen = canteenOpen && totalSeconds >= openSeconds && totalSeconds <= closeSeconds;
      secondsRemaining = isCategoryOpen ? closeSeconds - totalSeconds : 0;

      if (!canteenOpen) {
        const canteenStatus = TimeService.getCanteenStatus(referenceDate, canteenId);
        message = canteenStatus.message;
      } else if (totalSeconds > closeSeconds) {
        message = `${category.name} counter closed at ${this.formatTime12Hour(closingTime)}.`;
      } else if (totalSeconds < openSeconds) {
        message = `${category.name} counter opens at ${this.formatTime12Hour(openingTime)}.`;
      } else {
        message = `Available now until ${this.formatTime12Hour(closingTime)}.`;
      }
    }

    return {
      categoryId: category.id,
      categoryName: category.name,
      isOpen: isCategoryOpen,
      orderingMode: category.orderingMode,
      orderingStartTime,
      orderingEndTime,
      secondsRemaining,
      message,
    };
  }

  /**
   * Computes authoritative availability status for a single menu item scoped to its canteen.
   * Enforces:
   * - Lunch: Orderable only until lunch cutoff. After cutoff: PRE_ORDER_CLOSED.
   *   If stock reaches zero before cutoff: SOLD_OUT. (These are distinct states).
   * - Breakfast, Snacks, Drinks: No special cutoff. Available during canteen hours if stock exists.
   */
  public static getItemAvailability(
    menuItem: MenuItem,
    referenceDate: Date = TimeService.getCurrentDate(),
    canteenSettingsOrId?: CanteenSettings | string
  ): ItemAvailabilityResult {
    const canteenId = typeof canteenSettingsOrId === 'string'
      ? canteenSettingsOrId
      : (canteenSettingsOrId?.canteenId || menuItem.canteenId || db.canteens[0]?.id || 'can_main');

    const settings: CanteenSettings = typeof canteenSettingsOrId === 'object' && canteenSettingsOrId !== null
      ? canteenSettingsOrId
      : db.getCanteenSettings(canteenId);

    const timezone = settings.timezone || 'Asia/Kolkata';
    const openingTime = settings.openingTime || '08:30';
    const closingTime = settings.closingTime || '17:30';
    const lunchCutoffTime = settings.lunchCutoffTime || '10:30';

    // 1. Check if canteen is open
    if (!TimeService.isCanteenOpen(referenceDate, canteenId)) {
      const canteenStatus = TimeService.getCanteenStatus(referenceDate, canteenId);
      return {
        status: 'CANTEEN_CLOSED',
        isOrderable: false,
        isSoldOut: menuItem.availableQuantity <= 0,
        isLowStock: menuItem.availableQuantity > 0 && menuItem.availableQuantity <= menuItem.lowStockThreshold,
        reason: canteenStatus.message || `Canteen is closed (Hours: ${openingTime} - ${closingTime}).`,
      };
    }

    // 2. Check if item is disabled by admin/staff
    if (!menuItem.isAvailable || menuItem.isActive === false) {
      return {
        status: 'DISABLED',
        isOrderable: false,
        isSoldOut: false,
        isLowStock: false,
        reason: 'Item is currently disabled.',
      };
    }

    const category = db.categories.find((c) => c.id === menuItem.categoryId);
    const isLunch = this.isLunchCategory(category);
    const { totalSeconds } = TimeService.getCurrentHoursAndMinutes(referenceDate, timezone);
    const openSeconds = TimeService.parseTimeToSeconds(openingTime);
    const cutoffSeconds = TimeService.parseTimeToSeconds(lunchCutoffTime);

    // 3. Category Ordering Rule: Lunch Cutoff vs Breakfast/Snacks/Drinks
    if (isLunch) {
      // After cutoff: PRE_ORDER_CLOSED (regardless of stock)
      if (totalSeconds > cutoffSeconds) {
        return {
          status: 'PRE_ORDER_CLOSED',
          isOrderable: false,
          isSoldOut: menuItem.availableQuantity <= 0,
          isLowStock: menuItem.availableQuantity > 0 && menuItem.availableQuantity <= menuItem.lowStockThreshold,
          reason: `Lunch pre-ordering closed at ${this.formatTime12Hour(lunchCutoffTime)} IST.`,
        };
      }

      if (totalSeconds < openSeconds) {
        return {
          status: 'PRE_ORDER_CLOSED',
          isOrderable: false,
          isSoldOut: menuItem.availableQuantity <= 0,
          isLowStock: false,
          reason: `Lunch pre-ordering opens at ${this.formatTime12Hour(openingTime)} IST.`,
        };
      }

      // Before cutoff: Check stock
      if (menuItem.availableQuantity <= 0) {
        // "If stock reaches zero before cutoff: SOLD_OUT"
        return {
          status: 'SOLD_OUT',
          isOrderable: false,
          isSoldOut: true,
          isLowStock: false,
          reason: 'Sold out for today.',
        };
      }

      if (menuItem.availableQuantity <= menuItem.lowStockThreshold) {
        return {
          status: 'LOW_STOCK',
          isOrderable: true,
          isSoldOut: false,
          isLowStock: true,
          reason: `Only ${menuItem.availableQuantity} left in stock!`,
        };
      }

      return {
        status: 'AVAILABLE',
        isOrderable: true,
        isSoldOut: false,
        isLowStock: false,
        reason: null,
      };
    }

    // Breakfast, Snacks, Drinks: Available during canteen hours if stock exists
    if (menuItem.availableQuantity <= 0) {
      return {
        status: 'SOLD_OUT',
        isOrderable: false,
        isSoldOut: true,
        isLowStock: false,
        reason: 'Sold out for today.',
      };
    }

    if (menuItem.availableQuantity <= menuItem.lowStockThreshold) {
      return {
        status: 'LOW_STOCK',
        isOrderable: true,
        isSoldOut: false,
        isLowStock: true,
        reason: `Only ${menuItem.availableQuantity} left in stock!`,
      };
    }

    return {
      status: 'AVAILABLE',
      isOrderable: true,
      isSoldOut: false,
      isLowStock: false,
      reason: null,
    };
  }

  /**
   * Validates a batch of items before ordering.
   * Checks canteen open status, category cutoffs, item active status, and inventory.
   * Enforces single-canteen cart boundaries.
   */
  public static validateCartOrderingRules(
    items: { menuItemId: string; quantity: number }[],
    targetCanteenId?: string,
    options?: { bypassLunchCutoff?: boolean }
  ): {
    valid: boolean;
    error?: { code: string; message: string; categoryName?: string; itemId?: string; available?: number };
  } {
    const referenceDate = TimeService.getCurrentDate();
    const bypassLunchCutoff = Boolean(options?.bypassLunchCutoff);

    if (!items || items.length === 0) {
      return {
        valid: false,
        error: { code: 'EMPTY_CART', message: 'Cart has no items.' },
      };
    }

    const firstItem = db.menuItems.find((m) => m.id === items[0]?.menuItemId);
    const effectiveCanteenId = targetCanteenId || firstItem?.canteenId || db.canteens[0]?.id || 'can_main';
    const canteenSettings = db.getCanteenSettings(effectiveCanteenId);
    const timezone = canteenSettings.timezone || 'Asia/Kolkata';

    // 1. Authoritative check: Canteen Operating Hours
    if (!TimeService.isCanteenOpen(referenceDate, effectiveCanteenId)) {
      const canteenStatus = TimeService.getCanteenStatus(referenceDate, effectiveCanteenId);
      return {
        valid: false,
        error: {
          code: 'CANTEEN_CLOSED',
          message: canteenStatus.message || `Canteen is closed (Hours: ${canteenSettings.openingTime} - ${canteenSettings.closingTime}).`,
        },
      };
    }

    const { totalSeconds } = TimeService.getCurrentHoursAndMinutes(referenceDate, timezone);
    const cutoffSeconds = TimeService.parseTimeToSeconds(canteenSettings.lunchCutoffTime || '10:30');

    for (const item of items) {
      const menuItem = db.menuItems.find((m) => m.id === item.menuItemId);
      if (!menuItem) {
        return {
          valid: false,
          error: {
            code: 'ITEM_NOT_FOUND',
            message: `Menu item not found (${item.menuItemId}).`,
          },
        };
      }

      // Enforce single-canteen isolation in order items
      if (menuItem.canteenId && menuItem.canteenId !== effectiveCanteenId) {
        return {
          valid: false,
          error: {
            code: 'CROSS_CANTEEN_ORDER',
            message: 'Your cart contains items from multiple canteens. Please order from one canteen at a time.',
          },
        };
      }

      if (!menuItem.isAvailable || menuItem.isActive === false) {
        return {
          valid: false,
          error: {
            code: 'ITEM_UNAVAILABLE',
            message: `"${menuItem.name}" is currently unavailable.`,
          },
        };
      }

      const category = db.categories.find((c) => c.id === menuItem.categoryId);
      const isLunch = this.isLunchCategory(category);

      // Lunch rule: Pre-order closed after configured cutoff (unless Admin emergency override is active)
      if (isLunch && totalSeconds > cutoffSeconds && !bypassLunchCutoff) {
        return {
          valid: false,
          error: {
            code: 'PRE_ORDER_CLOSED',
            message: `Lunch pre-ordering is closed after ${this.formatTime12Hour(canteenSettings.lunchCutoffTime || '10:30')} IST.`,
            categoryName: category?.name || 'Lunch',
          },
        };
      }

      // Inventory check: SOLD_OUT vs INSUFFICIENT_STOCK
      if (menuItem.availableQuantity <= 0) {
        return {
          valid: false,
          error: {
            code: 'SOLD_OUT',
            message: `"${menuItem.name}" is sold out.`,
            itemId: menuItem.id,
            available: 0,
          },
        };
      }

      if (menuItem.availableQuantity < item.quantity) {
        return {
          valid: false,
          error: {
            code: 'INSUFFICIENT_STOCK',
            message: `Only ${menuItem.availableQuantity} items available for "${menuItem.name}".`,
            itemId: menuItem.id,
            available: menuItem.availableQuantity,
          },
        };
      }
    }

    return { valid: true };
  }
}

