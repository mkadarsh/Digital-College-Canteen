import { db } from '../database/db';
import { MenuItem, InventoryAdjustment, InventoryAdjustmentType, UserRole } from '../types';
import { TimeService } from './timeService';

export class InventoryService {
  /**
   * Automatically restocks inventory when a new business date arrives in Asia/Kolkata timezone.
   * Resets availableQuantity to dailyRestockQuantity, resets reserved/sold counts, and logs audit entries.
   */
  public static async checkAndExecuteDailyRestock(
    force: boolean = false,
    triggeredByUserId: string = 'SYSTEM',
    triggeredByName: string = 'Automatic Next-Day Restock Engine',
    triggeredByRole: UserRole = 'ADMIN',
    customReason?: string
  ): Promise<{ restocked: boolean; businessDate: string; itemsRestockedCount: number }> {
    const currentBusinessDate = TimeService.getBusinessDate();
    const settings = db.systemSettings;

    // If already restocked today and not forced, skip
    if (!force && settings.lastDailyRestockDate === currentBusinessDate) {
      return { restocked: false, businessDate: currentBusinessDate, itemsRestockedCount: 0 };
    }

    if (settings.autoRestockNextDayEnabled === false && !force) {
      return { restocked: false, businessDate: currentBusinessDate, itemsRestockedCount: 0 };
    }

    return db.runInTransaction(async () => {
      const now = new Date().toISOString();
      let restockedCount = 0;

      for (const item of db.menuItems) {
        if (item.autoRestockEnabled === false && !force) {
          continue;
        }

        const targetQty = item.dailyRestockQuantity !== undefined && item.dailyRestockQuantity >= 0
          ? item.dailyRestockQuantity
          : 50;

        const previousQuantity = item.availableQuantity;
        const delta = targetQty - previousQuantity;

        item.availableQuantity = targetQty;
        item.reservedQuantity = 0;
        item.soldQuantity = 0; // Fresh sales counter for new day
        item.isAvailable = targetQty > 0;
        item.lastRestockedDate = currentBusinessDate;
        item.updatedAt = now;

        restockedCount++;

        // Add inventory adjustment record
        const adj: InventoryAdjustment = {
          id: `adj_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          menuItemId: item.id,
          menuItemName: item.name,
          previousQuantity,
          adjustmentQuantity: delta,
          newQuantity: targetQty,
          adjustmentType: 'DAILY_RESTOCK',
          reason: customReason || `Automatic Next-Day Restock for Date: ${currentBusinessDate}`,
          adjustedByUserId: triggeredByUserId,
          adjustedByName: triggeredByName,
          adjustedByUserRole: triggeredByRole,
          adjustedAt: now,
        };
        db.inventoryAdjustments.unshift(adj);
      }

      // Update last restock date
      db.systemSettings.lastDailyRestockDate = currentBusinessDate;

      // Keep maximum 500 inventory adjustment records
      if (db.inventoryAdjustments.length > 500) {
        db.inventoryAdjustments.splice(500);
      }

      // Add main audit log
      db.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        userId: triggeredByUserId,
        userName: triggeredByName,
        userRole: triggeredByRole,
        action: 'AUTOMATIC_NEXT_DAY_RESTOCKED',
        entity: 'SystemInventory',
        entityId: currentBusinessDate,
        metadata: {
          businessDate: currentBusinessDate,
          itemsRestockedCount: restockedCount,
          forced: force,
          reason: customReason || 'Next-day automatic inventory reset & replenishment',
        },
        timestamp: now,
      });

      // System notification
      db.notifications.unshift({
        id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        userId: 'ALL_STAFF_AND_ADMIN',
        title: '🌅 Daily Stocks Restocked',
        message: `Inventory automatically replenished to daily baseline levels for ${currentBusinessDate}. All ${restockedCount} items are fresh and ready for service.`,
        type: 'SYSTEM',
        isRead: false,
        createdAt: now,
      });

      this.evaluateAndNotifyLowStockSync(db.menuItems, { reason: 'Daily restock completed' });

      return {
        restocked: true,
        businessDate: currentBusinessDate,
        itemsRestockedCount: restockedCount,
      };
    });
  }

  /**
   * Atomically verifies and reserves/deducts inventory for an array of items.
   * Runs inside a transaction lock to prevent race conditions.
   */
  public static async reserveInventory(
    items: { menuItemId: string; quantity: number }[],
    canteenId?: string
  ): Promise<{ success: boolean; error?: { code: string; message: string; itemId?: string; available?: number } }> {
    return db.runInTransaction(async () => {
      // Step 1: Pre-validation of all items
      for (const reqItem of items) {
        const menuItem = db.menuItems.find((m) => m.id === reqItem.menuItemId && (!canteenId || m.canteenId === canteenId || !m.canteenId));
        if (!menuItem) {
          return {
            success: false,
            error: {
              code: 'ITEM_NOT_FOUND',
              message: `Item not found or does not belong to the selected canteen.`,
              itemId: reqItem.menuItemId,
            },
          };
        }

        if (canteenId && menuItem.canteenId && menuItem.canteenId !== canteenId) {
          return {
            success: false,
            error: {
              code: 'CROSS_CANTEEN_ITEM',
              message: `Item "${menuItem.name}" does not belong to the selected canteen.`,
              itemId: menuItem.id,
            },
          };
        }

        if (!menuItem.isAvailable || menuItem.availableQuantity <= 0) {
          return {
            success: false,
            error: {
              code: 'ITEM_SOLD_OUT',
              message: `"${menuItem.name}" is completely sold out.`,
              itemId: menuItem.id,
              available: 0,
            },
          };
        }

        if (menuItem.availableQuantity < reqItem.quantity) {
          return {
            success: false,
            error: {
              code: 'INSUFFICIENT_STOCK',
              message: `Only ${menuItem.availableQuantity} unit(s) of "${menuItem.name}" remaining.`,
              itemId: menuItem.id,
              available: menuItem.availableQuantity,
            },
          };
        }
      }

      // Step 2: Atomic reservation/deduction
      const now = new Date().toISOString();
      for (const reqItem of items) {
        const menuItem = db.menuItems.find((m) => m.id === reqItem.menuItemId && (!canteenId || m.canteenId === canteenId || !m.canteenId))!;
        const prevQty = menuItem.availableQuantity;
        menuItem.availableQuantity -= reqItem.quantity;
        menuItem.reservedQuantity = (menuItem.reservedQuantity || 0) + reqItem.quantity;
        if (menuItem.availableQuantity <= 0) {
          menuItem.availableQuantity = 0;
          // Keep isAvailable flag true so when restocked it becomes available, but availability status calculates SOLD_OUT
        }
        menuItem.updatedAt = now;

        // Record adjustment log with collegeId and canteenId
        const adj: InventoryAdjustment = {
          id: `adj_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          collegeId: menuItem.collegeId,
          canteenId: menuItem.canteenId || canteenId,
          menuItemId: menuItem.id,
          menuItemName: menuItem.name,
          previousQuantity: prevQty,
          adjustmentQuantity: -reqItem.quantity,
          newQuantity: menuItem.availableQuantity,
          adjustmentType: 'ORDER_RESERVATION',
          reason: `Order counter purchase reservation (${reqItem.quantity} qty reserved, available: ${menuItem.availableQuantity})`,
          adjustedByUserId: 'SYSTEM',
          adjustedByName: 'Canteen Order Engine',
          adjustedByUserRole: 'ADMIN',
          adjustedAt: now,
        };
        db.inventoryAdjustments.unshift(adj);
      }

      const affectedItems = items
        .map((reqItem) =>
          db.menuItems.find(
            (m) => m.id === reqItem.menuItemId && (!canteenId || m.canteenId === canteenId || !m.canteenId)
          )
        )
        .filter((m): m is MenuItem => Boolean(m));
      this.evaluateAndNotifyLowStockSync(affectedItems, { reason: 'Order inventory reservation' });

      return { success: true };
    });
  }

  /**
   * Finalizes an inventory reservation when counter payment is confirmed (reserved -> sold)
   */
  public static async finalizeReservation(
    items: { menuItemId: string; quantity: number }[],
    canteenId?: string
  ): Promise<void> {
    return db.runInTransaction(async () => {
      const now = new Date().toISOString();
      for (const reqItem of items) {
        const menuItem = db.menuItems.find((m) => m.id === reqItem.menuItemId && (!canteenId || m.canteenId === canteenId || !m.canteenId));
        if (menuItem) {
          menuItem.reservedQuantity = Math.max(0, (menuItem.reservedQuantity || 0) - reqItem.quantity);
          menuItem.soldQuantity = (menuItem.soldQuantity || 0) + reqItem.quantity;
          menuItem.updatedAt = now;

          const adj: InventoryAdjustment = {
            id: `adj_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
            collegeId: menuItem.collegeId,
            canteenId: menuItem.canteenId || canteenId,
            menuItemId: menuItem.id,
            menuItemName: menuItem.name,
            previousQuantity: menuItem.availableQuantity,
            adjustmentQuantity: 0,
            newQuantity: menuItem.availableQuantity,
            adjustmentType: 'ORDER_SOLD',
            reason: `Finalized counter reservation to sold (${reqItem.quantity} qty)`,
            adjustedByUserId: 'SYSTEM',
            adjustedByName: 'Canteen Order Engine',
            adjustedByUserRole: 'ADMIN',
            adjustedAt: now,
          };
          db.inventoryAdjustments.unshift(adj);
        }
      }
    });
  }

  /**
   * Synchronously releases reserved inventory inside an already-active db.runInTransaction lock
   */
  public static releaseReservationSync(
    items: { menuItemId: string; quantity: number }[],
    reason: string = 'Unpaid order cancelled / expired',
    canteenId?: string
  ): number {
    const now = new Date().toISOString();
    let releasedUnits = 0;
    for (const reqItem of items) {
      const menuItem = db.menuItems.find(
        (m) => m.id === reqItem.menuItemId && (!canteenId || m.canteenId === canteenId || !m.canteenId)
      );
      if (menuItem) {
        const prevQty = menuItem.availableQuantity;
        menuItem.availableQuantity += reqItem.quantity;
        menuItem.reservedQuantity = Math.max(0, (menuItem.reservedQuantity || 0) - reqItem.quantity);
        if (menuItem.availableQuantity > 0) {
          menuItem.isAvailable = true;
        }
        menuItem.updatedAt = now;
        releasedUnits += reqItem.quantity;

        const adj: InventoryAdjustment = {
          id: `adj_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          collegeId: menuItem.collegeId,
          canteenId: menuItem.canteenId || canteenId,
          menuItemId: menuItem.id,
          menuItemName: menuItem.name,
          previousQuantity: prevQty,
          adjustmentQuantity: reqItem.quantity,
          newQuantity: menuItem.availableQuantity,
          adjustmentType: 'ORDER_RELEASE',
          reason,
          adjustedByUserId: 'SYSTEM',
          adjustedByName: 'Canteen Order Engine',
          adjustedByUserRole: 'ADMIN',
          adjustedAt: now,
        };
        db.inventoryAdjustments.unshift(adj);
      }
    }
    return releasedUnits;
  }

  /**
   * Releases reserved inventory when an unpaid counter order is cancelled or expired
   */
  public static async releaseReservation(
    items: { menuItemId: string; quantity: number }[],
    reason: string = 'Unpaid order cancelled / expired',
    canteenId?: string
  ): Promise<void> {
    return db.runInTransaction(async () => {
      this.releaseReservationSync(items, reason, canteenId);
    });
  }

  /**
   * Restores inventory if an order is cancelled or refunded
   */
  public static async restoreInventory(
    items: { menuItemId: string; quantity: number }[],
    reason: string = 'Order cancelled / refunded',
    canteenId?: string
  ): Promise<void> {
    return db.runInTransaction(async () => {
      const now = new Date().toISOString();
      for (const reqItem of items) {
        const menuItem = db.menuItems.find((m) => m.id === reqItem.menuItemId && (!canteenId || m.canteenId === canteenId || !m.canteenId));
        if (menuItem) {
          const prevQty = menuItem.availableQuantity;
          menuItem.availableQuantity += reqItem.quantity;
          menuItem.soldQuantity = Math.max(0, menuItem.soldQuantity - reqItem.quantity);
          if (menuItem.availableQuantity > 0) {
            menuItem.isAvailable = true;
          }
          menuItem.updatedAt = now;

          const adj: InventoryAdjustment = {
            id: `adj_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
            collegeId: menuItem.collegeId,
            canteenId: menuItem.canteenId || canteenId,
            menuItemId: menuItem.id,
            menuItemName: menuItem.name,
            previousQuantity: prevQty,
            adjustmentQuantity: reqItem.quantity,
            newQuantity: menuItem.availableQuantity,
            adjustmentType: 'ORDER_RELEASE',
            reason,
            adjustedByUserId: 'SYSTEM',
            adjustedByName: 'Canteen Order Engine',
            adjustedByUserRole: 'ADMIN',
            adjustedAt: now,
          };
          db.inventoryAdjustments.unshift(adj);
        }
      }
    });
  }

  /**
   * Staff / Admin stock adjustment (Add / Reduce / Set stock)
   */
  public static async adjustStock(
    menuItemId: string,
    delta: number,
    userId: string,
    userName: string,
    userRole: UserRole,
    reason: string = 'Manual stock adjustment',
    exactNewQuantity?: number
  ): Promise<MenuItem> {
    return db.runInTransaction(async () => {
      const menuItem = db.menuItems.find((m) => m.id === menuItemId);
      if (!menuItem) {
        throw new Error(`Menu item not found: ${menuItemId}`);
      }

      const previousStock = menuItem.availableQuantity;
      let newStock: number;
      let actualDelta: number;
      let adjustmentType: InventoryAdjustmentType;

      if (typeof exactNewQuantity === 'number') {
        newStock = Math.max(0, exactNewQuantity);
        actualDelta = newStock - previousStock;
        adjustmentType = 'STOCK_CORRECTION';
      } else {
        newStock = Math.max(0, previousStock + delta);
        actualDelta = newStock - previousStock;
        adjustmentType = delta >= 0 ? 'STOCK_ADDED' : 'STOCK_REMOVED';
      }

      menuItem.availableQuantity = newStock;
      if (newStock > 0) {
        menuItem.isAvailable = true;
      }
      menuItem.updatedAt = new Date().toISOString();

      const now = new Date().toISOString();

      // Record detailed inventory adjustment
      const adj: InventoryAdjustment = {
        id: `adj_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        menuItemId: menuItem.id,
        menuItemName: menuItem.name,
        previousQuantity: previousStock,
        adjustmentQuantity: actualDelta,
        newQuantity: newStock,
        adjustmentType,
        reason: reason || (actualDelta >= 0 ? 'Restocked by kitchen staff' : 'Stock reduced/damaged'),
        adjustedByUserId: userId,
        adjustedByName: userName,
        adjustedByUserRole: userRole,
        adjustedAt: now,
      };
      db.inventoryAdjustments.unshift(adj);

      // Keep maximum 500 audit logs
      if (db.inventoryAdjustments.length > 500) {
        db.inventoryAdjustments.splice(500);
      }

      // Record in main audit log
      db.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        userId,
        userName,
        userRole,
        action: 'INVENTORY_ADJUSTED',
        entity: 'MenuItem',
        entityId: menuItem.id,
        metadata: {
          itemName: menuItem.name,
          previousStock,
          newStock,
          delta: actualDelta,
          reason,
          adjustmentType,
        },
        timestamp: now,
      });

      this.evaluateAndNotifyLowStockSync([menuItem], { reason: `Manual stock adjustment (${adjustmentType})` });

      return menuItem;
    });
  }

  /**
   * Atomically adjusts stock quantities across multiple menu items in a single transaction
   * for efficient daily canteen stock intake and bulk updates.
   */
  public static async bulkAdjustStock(
    updates: { menuItemId: string; delta?: number; exactQuantity?: number }[],
    userId: string,
    userName: string,
    userRole: UserRole,
    reason: string = 'Bulk daily stock intake'
  ): Promise<{ updatedCount: number; items: MenuItem[] }> {
    if (!Array.isArray(updates) || updates.length === 0) {
      throw new Error('At least one menu item update is required.');
    }

    // Reject duplicate item IDs in the same batch to guarantee deterministic calculations
    const seenIds = new Set<string>();
    for (const u of updates) {
      if (!u.menuItemId) {
        throw new Error('Each bulk update entry must include a menuItemId.');
      }
      if (seenIds.has(u.menuItemId)) {
        throw new Error(`Duplicate menuItemId in bulk batch: ${u.menuItemId}`);
      }
      seenIds.add(u.menuItemId);

      const hasExact = typeof u.exactQuantity === 'number' && Number.isFinite(u.exactQuantity);
      const hasDelta = typeof u.delta === 'number' && Number.isFinite(u.delta);
      if (!hasExact && !hasDelta) {
        throw new Error(`Update for ${u.menuItemId} must specify a finite delta or exactQuantity.`);
      }
      if (hasExact && u.exactQuantity! < 0) {
        throw new Error(`Exact quantity cannot be negative for ${u.menuItemId}.`);
      }
    }

    return db.runInTransaction(async () => {
      // Pre-validate every target item before mutating any state (all-or-nothing)
      const resolvedTargets: {
        menuItem: MenuItem;
        delta?: number;
        exactQuantity?: number;
      }[] = [];

      for (const u of updates) {
        const menuItem = db.menuItems.find((m) => m.id === u.menuItemId && !m.isDeleted);
        if (!menuItem) {
          throw new Error(`Menu item not found: ${u.menuItemId}`);
        }
        resolvedTargets.push({
          menuItem,
          delta: u.delta,
          exactQuantity: u.exactQuantity,
        });
      }

      const now = new Date().toISOString();
      const updatedItems: MenuItem[] = [];
      const summaryItems: {
        menuItemId: string;
        name: string;
        previousStock: number;
        newStock: number;
        delta: number;
      }[] = [];

      for (const target of resolvedTargets) {
        const { menuItem, delta, exactQuantity } = target;
        const previousStock = menuItem.availableQuantity;
        let newStock: number;
        let actualDelta: number;
        let adjustmentType: InventoryAdjustmentType;

        if (typeof exactQuantity === 'number') {
          newStock = Math.max(0, Math.round(exactQuantity));
          actualDelta = newStock - previousStock;
          adjustmentType = 'STOCK_CORRECTION';
        } else {
          const safeDelta = Math.round(delta ?? 0);
          newStock = Math.max(0, previousStock + safeDelta);
          actualDelta = newStock - previousStock;
          adjustmentType = safeDelta >= 0 ? 'STOCK_ADDED' : 'STOCK_REMOVED';
        }

        menuItem.availableQuantity = newStock;
        if (newStock > 0) {
          menuItem.isAvailable = true;
        }
        menuItem.updatedAt = now;
        updatedItems.push(menuItem);

        const adj: InventoryAdjustment = {
          id: `adj_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          collegeId: menuItem.collegeId,
          canteenId: menuItem.canteenId,
          menuItemId: menuItem.id,
          menuItemName: menuItem.name,
          previousQuantity: previousStock,
          adjustmentQuantity: actualDelta,
          newQuantity: newStock,
          adjustmentType,
          reason: reason || 'Bulk daily stock intake',
          adjustedByUserId: userId,
          adjustedByName: userName,
          adjustedByUserRole: userRole,
          adjustedAt: now,
        };
        db.inventoryAdjustments.unshift(adj);

        summaryItems.push({
          menuItemId: menuItem.id,
          name: menuItem.name,
          previousStock,
          newStock,
          delta: actualDelta,
        });
      }

      if (db.inventoryAdjustments.length > 500) {
        db.inventoryAdjustments.splice(500);
      }

      db.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        collegeId: updatedItems[0]?.collegeId,
        canteenId: updatedItems[0]?.canteenId,
        userId,
        userName,
        userRole,
        action: 'BULK_INVENTORY_ADJUSTED',
        entity: 'MenuItem',
        entityId: updatedItems.map((i) => i.id).join(','),
        metadata: {
          updatedCount: updatedItems.length,
          reason: reason || 'Bulk daily stock intake',
          items: summaryItems,
        },
        timestamp: now,
      });

      this.evaluateAndNotifyLowStockSync(updatedItems, {
        reason: reason || 'Bulk stock intake update',
      });

      return {
        updatedCount: updatedItems.length,
        items: updatedItems,
      };
    });
  }

  /**
   * Toggle item availability active/inactive
   */
  public static async toggleItemAvailability(
    menuItemId: string,
    userId: string,
    userName: string,
    userRole: UserRole
  ): Promise<MenuItem> {
    return db.runInTransaction(async () => {
      const menuItem = db.menuItems.find((m) => m.id === menuItemId);
      if (!menuItem) {
        throw new Error(`Menu item not found: ${menuItemId}`);
      }

      menuItem.isAvailable = !menuItem.isAvailable;
      menuItem.updatedAt = new Date().toISOString();

      db.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        userId,
        userName,
        userRole,
        action: menuItem.isAvailable ? 'ITEM_ENABLED' : 'ITEM_DISABLED',
        entity: 'MenuItem',
        entityId: menuItem.id,
        metadata: {
          itemName: menuItem.name,
          isAvailable: menuItem.isAvailable,
        },
        timestamp: new Date().toISOString(),
      });

      return menuItem;
    });
  }

  /**
   * Update auto-restock baseline capacity and settings for an item
   */
  public static async updateItemAutoRestockBaseline(
    menuItemId: string,
    dailyRestockQuantity: number,
    autoRestockEnabled: boolean,
    lowStockThreshold: number | undefined,
    userId: string,
    userName: string,
    userRole: UserRole
  ): Promise<MenuItem> {
    return db.runInTransaction(async () => {
      const menuItem = db.menuItems.find((m) => m.id === menuItemId);
      if (!menuItem) {
        throw new Error(`Menu item not found: ${menuItemId}`);
      }

      const prevBaseline = menuItem.dailyRestockQuantity;
      menuItem.dailyRestockQuantity = Math.max(0, dailyRestockQuantity);
      menuItem.autoRestockEnabled = Boolean(autoRestockEnabled);
      if (lowStockThreshold !== undefined) {
        menuItem.lowStockThreshold = Math.max(1, lowStockThreshold);
      }
      menuItem.updatedAt = new Date().toISOString();

      db.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        userId,
        userName,
        userRole,
        action: 'ITEM_AUTO_RESTOCK_UPDATED',
        entity: 'MenuItem',
        entityId: menuItem.id,
        metadata: {
          itemName: menuItem.name,
          previousBaseline: prevBaseline,
          newDailyRestockQuantity: menuItem.dailyRestockQuantity,
          autoRestockEnabled: menuItem.autoRestockEnabled,
          lowStockThreshold: menuItem.lowStockThreshold,
        },
        timestamp: new Date().toISOString(),
      });

      this.evaluateAndNotifyLowStockSync([menuItem], { reason: 'Item auto-restock baseline updated' });

      return menuItem;
    });
  }

  /**
   * Evaluates active menu items against the configurable global low-stock threshold
   * inside an already-active transaction and creates staff/admin alerts when items
   * fall below the threshold or hit zero stock.
   */
  public static evaluateAndNotifyLowStockSync(
    itemsToCheck?: MenuItem[],
    options?: { forceNotify?: boolean; reason?: string }
  ): { triggeredCount: number; notificationsCreated: number; flaggedItems: MenuItem[] } {
    const threshold = Math.max(1, Number(db.systemSettings?.lowStockThreshold ?? 10));
    const candidates = (itemsToCheck && itemsToCheck.length > 0 ? itemsToCheck : db.menuItems).filter(
      (item) => item.isActive !== false && !item.isDeleted
    );

    const now = new Date().toISOString();
    let triggeredCount = 0;
    let notificationsCreated = 0;
    const flaggedItems: MenuItem[] = [];

    for (const item of candidates) {
      const qty = Math.max(0, Number(item.availableQuantity ?? 0));
      const targetLevel: 'OK' | 'LOW_STOCK' | 'OUT_OF_STOCK' =
        qty <= 0 ? 'OUT_OF_STOCK' : qty < threshold ? 'LOW_STOCK' : 'OK';

      if (targetLevel === 'OK') {
        item.lowStockAlertLevel = 'OK';
        continue;
      }

      flaggedItems.push(item);

      const prevLevel = item.lowStockAlertLevel || 'OK';
      const shouldNotify =
        Boolean(options?.forceNotify) ||
        (targetLevel === 'OUT_OF_STOCK' && prevLevel !== 'OUT_OF_STOCK') ||
        (targetLevel === 'LOW_STOCK' && prevLevel === 'OK');

      if (!shouldNotify) {
        continue;
      }

      item.lowStockAlertLevel = targetLevel;
      triggeredCount++;

      const canteen = db.canteens.find((c) => c.id === item.canteenId);
      const canteenName = canteen?.name || 'Main Canteen';

      const recipients = db.users.filter((u) => {
        if (u.isActive === false) return false;
        if (!['STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN'].includes(u.role)) {
          return false;
        }
        const collegeAllowed =
          !item.collegeId ||
          !u.collegeId ||
          u.collegeId === item.collegeId ||
          (u.allowedColleges || []).includes('*') ||
          (u.allowedColleges || []).includes(item.collegeId);
        if (!collegeAllowed) return false;

        if (u.role === 'MAIN_ADMIN' || u.role === 'ADMIN') return true;
        const userOutlet = u.foodOutletId || u.canteenId;
        const allowedCanteens = u.allowedCanteens || [];
        return (
          !item.canteenId ||
          allowedCanteens.includes('*') ||
          allowedCanteens.includes(item.canteenId) ||
          userOutlet === item.canteenId
        );
      });

      const isOut = targetLevel === 'OUT_OF_STOCK';
      const title = isOut
        ? `Out of Stock Alert: ${item.name}`
        : `Low Stock Alert: ${item.name}`;
      const message = isOut
        ? `"${item.name}" in ${canteenName} has 0 units left (threshold: < ${threshold}). Restock or disable item immediately.`
        : `"${item.name}" in ${canteenName} dropped to ${qty} unit${qty === 1 ? '' : 's'} remaining (below threshold of ${threshold}).`;

      for (const recipient of recipients) {
        const hasUnreadDuplicate = db.notifications.some(
          (n) =>
            n.userId === recipient.id &&
            !n.isRead &&
            n.menuItemId === item.id &&
            n.type === targetLevel &&
            n.threshold === threshold
        );
        if (hasUnreadDuplicate) continue;

        db.notifications.unshift({
          id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          collegeId: item.collegeId,
          canteenId: item.canteenId,
          canteenName,
          userId: recipient.id,
          title,
          message,
          type: targetLevel,
          menuItemId: item.id,
          menuItemName: item.name,
          availableQuantity: qty,
          threshold,
          isRead: false,
          createdAt: now,
        });
        notificationsCreated++;
      }

      db.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        collegeId: item.collegeId,
        canteenId: item.canteenId,
        userId: 'SYSTEM',
        userName: 'Automated Inventory Alert Engine',
        userRole: 'ADMIN',
        action: isOut ? 'OUT_OF_STOCK_ALERT_TRIGGERED' : 'LOW_STOCK_ALERT_TRIGGERED',
        entity: 'MenuItem',
        entityId: item.id,
        metadata: {
          itemName: item.name,
          canteenId: item.canteenId,
          canteenName,
          availableQuantity: qty,
          threshold,
          reason: options?.reason || 'Automated threshold breach check',
        },
        timestamp: now,
      });
    }

    if (db.notifications.length > 1000) {
      db.notifications.splice(1000);
    }

    return { triggeredCount, notificationsCreated, flaggedItems };
  }

  /**
   * Transaction-safe async wrapper for evaluating low-stock thresholds and dispatching notifications.
   */
  public static async evaluateAndNotifyLowStock(
    itemsToCheck?: MenuItem[],
    options?: { forceNotify?: boolean; reason?: string }
  ): Promise<{ triggeredCount: number; notificationsCreated: number; flaggedItems: MenuItem[] }> {
    return db.runInTransaction(async () => {
      return this.evaluateAndNotifyLowStockSync(itemsToCheck, options);
    });
  }

  /**
   * Updates the configurable global low-stock alert threshold and immediately triggers alerts
   * for any active items currently below the new threshold.
   */
  public static async updateLowStockThreshold(
    newThreshold: number,
    actor: { id: string; name: string; role: UserRole }
  ): Promise<{ threshold: number; triggeredCount: number; notificationsCreated: number; flaggedItemsCount: number }> {
    const parsedThreshold = Math.max(1, Math.min(500, Math.round(Number(newThreshold) || 10)));
    return db.runInTransaction(async () => {
      const prevThreshold = db.systemSettings.lowStockThreshold ?? 10;
      db.updateSystemSettings({ lowStockThreshold: parsedThreshold });

      db.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        userId: actor.id,
        userName: actor.name,
        userRole: actor.role,
        action: 'LOW_STOCK_THRESHOLD_UPDATED',
        entity: 'SystemSettings',
        entityId: db.systemSettings.id,
        metadata: {
          previousThreshold: prevThreshold,
          newThreshold: parsedThreshold,
        },
        timestamp: new Date().toISOString(),
      });

      const result = this.evaluateAndNotifyLowStockSync(undefined, {
        forceNotify: true,
        reason: `Threshold updated from ${prevThreshold} to ${parsedThreshold} by ${actor.name}`,
      });

      return {
        threshold: parsedThreshold,
        triggeredCount: result.triggeredCount,
        notificationsCreated: result.notificationsCreated,
        flaggedItemsCount: result.flaggedItems.length,
      };
    });
  }
}
