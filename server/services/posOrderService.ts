import { db } from '../database/db';
import { AuthUserPayload, canUserAccessCanteen, canUserAccessCollege } from '../middleware/auth';
import { RuleEngine } from './ruleEngine';
import { TokenService } from './tokenService';
import { QRService } from './qrService';
import { TimeService } from './timeService';
import { generatePaymentReference } from './paymentService';
import { InventoryService } from './inventoryService';
import { InventoryAdjustment, Order, OrderItem, Payment, PaymentMethod } from '../types';

export interface CreateCounterPosOrderInput {
  actor: AuthUserPayload;
  items: { menuItemId: string; quantity: number }[];
  paymentMethod?: string;
  customerName?: string;
  rollNumber?: string;
  canteenId?: string;
  notes?: string;
  emergencyOverride?: boolean;
}

export interface CreateCounterPosOrderResult {
  success: boolean;
  statusCode: number;
  code?: string;
  message?: string;
  categoryName?: string;
  itemId?: string;
  available?: number;
  data?: {
    order: Order;
    items: OrderItem[];
    payment: Payment;
    token: string;
    qrDataUrl: string;
    qrPayload: string;
    emergencyOverrideUsed: boolean;
  };
}

export function isCounterPaymentMethod(method?: string | null): boolean {
  return method === 'COUNTER' || method === 'CASH' || method === 'COUNTER_UPI';
}

export class PosOrderService {
  /**
   * Atomically creates a Counter POS (Walk-In) order:
   * 1. Enforces outlet isolation & Admin-only Emergency Cutoff Override authorization
   * 2. Validates canteen hours, 10:30 AM Lunch/Meals cutoff (unless emergencyOverride=true), and stock
   * 3. Decrements shared MenuItem.availableQuantity & increments soldQuantity inside db.runInTransaction
   * 4. Allocates sequential daily token from unified queue (TokenService)
   * 5. Records PAID Payment (CASH | COUNTER_UPI) & Order (userId: null, orderSource: COUNTER_POS)
   */
  public static async createCounterPosOrder(
    input: CreateCounterPosOrderInput
  ): Promise<CreateCounterPosOrderResult> {
    const {
      actor,
      items: rawItems,
      paymentMethod: rawPaymentMethod,
      customerName,
      rollNumber,
      canteenId: requestedCanteenId,
      notes,
      emergencyOverride = false,
    } = input;

    if (!rawItems || !Array.isArray(rawItems) || rawItems.length === 0) {
      return {
        success: false,
        statusCode: 400,
        code: 'EMPTY_CART',
        message: 'Cart items are required for a Counter POS order.',
      };
    }

    // Aggregate duplicate menuItemIds into positive integer quantities
    const qtyMap = new Map<string, number>();
    for (const entry of rawItems) {
      if (!entry || !entry.menuItemId || typeof entry.menuItemId !== 'string') {
        return {
          success: false,
          statusCode: 400,
          code: 'INVALID_ITEM',
          message: 'Each cart entry must specify a valid menuItemId.',
        };
      }
      const qty = Number(entry.quantity);
      if (!Number.isInteger(qty) || qty <= 0) {
        return {
          success: false,
          statusCode: 400,
          code: 'INVALID_QUANTITY',
          message: 'Item quantity must be a positive integer.',
        };
      }
      qtyMap.set(entry.menuItemId, (qtyMap.get(entry.menuItemId) || 0) + qty);
    }

    const items = Array.from(qtyMap.entries()).map(([menuItemId, quantity]) => ({
      menuItemId,
      quantity,
    }));

    // Validate & normalize Counter POS payment mode (CASH | COUNTER_UPI)
    const upperMethod = String(rawPaymentMethod || 'CASH').trim().toUpperCase();
    let paymentMethod: PaymentMethod;
    if (upperMethod === 'CASH' || upperMethod === 'COUNTER') {
      paymentMethod = 'CASH';
    } else if (upperMethod === 'COUNTER_UPI') {
      paymentMethod = 'COUNTER_UPI';
    } else {
      return {
        success: false,
        statusCode: 400,
        code: 'INVALID_PAYMENT_METHOD',
        message: 'Counter POS only accepts CASH or COUNTER_UPI payment methods.',
      };
    }

    // Admin authorization check for Emergency / Extra Plates Cutoff Override
    const isAdminActor = ['MAIN_ADMIN', 'ADMIN', 'SUB_ADMIN', 'OUTLET_ADMIN'].includes(actor.role);
    if (emergencyOverride && !isAdminActor) {
      return {
        success: false,
        statusCode: 403,
        code: 'OVERRIDE_NOT_AUTHORIZED',
        message: 'Only an Admin or Outlet Admin can activate the Emergency / Extra Plates Cutoff Override.',
      };
    }

    // Resolve target canteen & college
    const firstMenuItem = db.menuItems.find((m) => m.id === items[0]?.menuItemId);
    const defaultCollegeId = db.colleges[0]?.id || 'col_cetkr';
    const targetCollegeId = actor.collegeId || firstMenuItem?.collegeId || defaultCollegeId;
    const assignedOutletId = actor.foodOutletId || actor.canteenId;
    const targetCanteenId =
      requestedCanteenId ||
      assignedOutletId ||
      firstMenuItem?.canteenId ||
      db.canteens.find((c) => c.isActive !== false)?.id ||
      'can_main';

    if (!canUserAccessCollege(actor, targetCollegeId)) {
      return {
        success: false,
        statusCode: 403,
        code: 'CROSS_COLLEGE_FORBIDDEN',
        message: 'Access denied: cannot create POS order for another college.',
      };
    }

    if (!canUserAccessCanteen(actor, targetCanteenId, targetCollegeId)) {
      return {
        success: false,
        statusCode: 403,
        code: 'CANTEEN_NOT_PERMITTED',
        message: 'Access denied: you are not permitted to create Counter POS orders for this outlet.',
      };
    }

    const canteen = db.canteens.find((c) => c.id === targetCanteenId && c.isActive !== false);
    if (!canteen) {
      return {
        success: false,
        statusCode: 404,
        code: 'CANTEEN_NOT_FOUND',
        message: `Food outlet '${targetCanteenId}' was not found or is inactive.`,
      };
    }

    const college = db.colleges.find((col) => col.id === targetCollegeId);
    const canteenSettings = db.getCanteenSettings(targetCanteenId);
    const timezone = canteenSettings?.timezone || 'Asia/Kolkata';

    // Run everything inside a single atomic DB transaction lock
    const txResult = await db.runInTransaction(async () => {
      // 1. Validate outlet boundary & ordering rules (including 10:30 AM Meals cutoff unless Admin override is ON)
      for (const reqItem of items) {
        const mi = db.menuItems.find((m) => m.id === reqItem.menuItemId);
        if (!mi) {
          return {
            success: false as const,
            statusCode: 400,
            code: 'ITEM_NOT_FOUND',
            message: `Menu item '${reqItem.menuItemId}' does not exist.`,
            itemId: reqItem.menuItemId,
          };
        }
        if (mi.canteenId && mi.canteenId !== targetCanteenId) {
          return {
            success: false as const,
            statusCode: 400,
            code: 'CROSS_CANTEEN_CART',
            message: `"${mi.name}" belongs to another food outlet and cannot be mixed in this POS cart.`,
            itemId: mi.id,
          };
        }
      }

      const ruleCheck = RuleEngine.validateCartOrderingRules(items, targetCanteenId, {
        bypassLunchCutoff: Boolean(emergencyOverride),
      });

      if (!ruleCheck.valid) {
        return {
          success: false as const,
          statusCode: 400,
          code: ruleCheck.error?.code || 'ORDERING_CLOSED',
          message: ruleCheck.error?.message || 'Ordering rules prevent this order.',
          categoryName: ruleCheck.error?.categoryName,
          itemId: ruleCheck.error?.itemId,
          available: ruleCheck.error?.available,
        };
      }

      // 2. Atomically validate stock & compute pricing
      let subtotal = 0;
      const verifiedItems: {
        menuItemId: string;
        name: string;
        unitPrice: number;
        quantity: number;
        subtotal: number;
        isVegetarian?: boolean;
      }[] = [];
      const categoryIds = new Set<string>();
      const lockedMenuItems: { menuItem: (typeof db.menuItems)[number]; quantity: number }[] = [];

      for (const reqItem of items) {
        const menuItem = db.menuItems.find(
          (m) => m.id === reqItem.menuItemId && (!m.canteenId || m.canteenId === targetCanteenId)
        );
        if (!menuItem) {
          return {
            success: false as const,
            statusCode: 400,
            code: 'ITEM_NOT_FOUND',
            message: `Item '${reqItem.menuItemId}' not found in selected outlet.`,
            itemId: reqItem.menuItemId,
          };
        }
        if (!menuItem.isAvailable || menuItem.isActive === false) {
          return {
            success: false as const,
            statusCode: 400,
            code: 'ITEM_UNAVAILABLE',
            message: `"${menuItem.name}" is currently disabled.`,
            itemId: menuItem.id,
          };
        }
        if (menuItem.availableQuantity <= 0) {
          return {
            success: false as const,
            statusCode: 400,
            code: 'SOLD_OUT',
            message: `"${menuItem.name}" is completely sold out.`,
            itemId: menuItem.id,
            available: 0,
          };
        }
        if (menuItem.availableQuantity < reqItem.quantity) {
          return {
            success: false as const,
            statusCode: 400,
            code: 'INSUFFICIENT_STOCK',
            message: `Only ${menuItem.availableQuantity} unit(s) of "${menuItem.name}" remaining in stock.`,
            itemId: menuItem.id,
            available: menuItem.availableQuantity,
          };
        }

        const itemSubtotal = menuItem.price * reqItem.quantity;
        subtotal += itemSubtotal;
        categoryIds.add(menuItem.categoryId);
        lockedMenuItems.push({ menuItem, quantity: reqItem.quantity });

        verifiedItems.push({
          menuItemId: menuItem.id,
          name: menuItem.name,
          unitPrice: menuItem.price,
          quantity: reqItem.quantity,
          subtotal: itemSubtotal,
          isVegetarian: menuItem.isVegetarian,
        });
      }

      // 3. Decrement shared inventory & record adjustment log
      const now = new Date();
      const nowISO = now.toISOString();
      for (const { menuItem, quantity } of lockedMenuItems) {
        const prevQty = menuItem.availableQuantity;
        menuItem.availableQuantity = Math.max(0, prevQty - quantity);
        menuItem.soldQuantity = (menuItem.soldQuantity || 0) + quantity;
        menuItem.updatedAt = nowISO;

        const adj: InventoryAdjustment = {
          id: `adj_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          collegeId: targetCollegeId,
          canteenId: targetCanteenId,
          menuItemId: menuItem.id,
          menuItemName: menuItem.name,
          previousQuantity: prevQty,
          adjustmentQuantity: -quantity,
          newQuantity: menuItem.availableQuantity,
          adjustmentType: 'ORDER_SOLD',
          reason: `Counter POS (${paymentMethod}) walk-in order (${quantity} qty sold, remaining: ${menuItem.availableQuantity})`,
          adjustedByUserId: actor.id,
          adjustedByName: actor.name,
          adjustedByUserRole: actor.role,
          adjustedAt: nowISO,
        };
        db.inventoryAdjustments.unshift(adj);
      }

      InventoryService.evaluateAndNotifyLowStockSync(
        lockedMenuItems.map((l) => l.menuItem),
        { reason: `Counter POS (${paymentMethod}) order stock deduction` }
      );

      // 4. Totals
      const taxRate = (db.systemSettings.taxRatePercent || 0) / 100;
      const tax = Math.round(subtotal * taxRate);
      const serviceFee = db.systemSettings.serviceFee || 0;
      const total = subtotal + tax + serviceFee;

      // 5. Generate unified sequential daily token scoped to outlet & businessDate
      const businessDate = TimeService.getBusinessDate(TimeService.getCurrentDate(), timezone);
      const tokenResult = TokenService.allocateDailyTokenSync(
        Array.from(categoryIds),
        businessDate,
        targetCanteenId,
        targetCollegeId
      );

      // 6. Order & Payment IDs + QR payload
      const orderId = `ord_pos_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
      const orderNumber = `POS-${Math.floor(10000 + Math.random() * 90000)}`;
      const totalItemCount = verifiedItems.reduce((acc, it) => acc + it.quantity, 0);
      const { payloadString, signature } = QRService.createQRPayload({
        id: orderId,
        token: tokenResult.token,
        businessDate,
        total,
        itemCount: totalItemCount,
      });

      const paymentId = `pay_pos_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
      const txRef = generatePaymentReference(targetCollegeId, targetCanteenId, businessDate);
      const cleanCustomerName = customerName?.trim() || 'Walk-in Student';
      const cleanRollNumber = rollNumber?.trim() || '';

      const payment: Payment = {
        id: paymentId,
        orderId,
        orderNumber,
        studentName: cleanCustomerName,
        collegeId: targetCollegeId,
        canteenId: targetCanteenId,
        paymentIntentId: `pi_pos_${Date.now()}`,
        amount: total,
        currency: 'INR',
        method: paymentMethod,
        paymentMethod,
        status: 'SUCCESS',
        transactionRef: txRef,
        businessDate,
        verifiedByUserId: actor.id,
        verifiedByName: actor.name,
        verifiedByUserRole: actor.role,
        cashierNotes: notes?.trim() || `Counter POS (${paymentMethod})`,
        paidAt: nowISO,
        verifiedAt: nowISO,
        createdAt: nowISO,
      };
      db.payments.unshift(payment);

      const summaryText = verifiedItems.map((i) => `${i.quantity}x ${i.name}`).join(', ');

      const newOrder: Order = {
        id: orderId,
        orderNumber,
        userId: null, // Walk-in students do not require an app account
        orderSource: 'COUNTER_POS',
        customerName: cleanCustomerName,
        rollNumber: cleanRollNumber || undefined,
        collegeId: targetCollegeId,
        canteenId: targetCanteenId,
        canteenName: canteen.name,
        collegeName: college?.name || 'Campus',
        paymentReference: txRef,
        studentName: cleanCustomerName,
        studentRollNo: cleanRollNumber || 'WALK-IN',
        emergencyOverride: Boolean(emergencyOverride),
        createdByUserId: actor.id,
        createdByUserName: actor.name,
        notes: notes?.trim() || undefined,
        itemsSummary: summaryText,
        categoryIds: Array.from(categoryIds),
        subtotal,
        tax,
        serviceFee,
        total,
        paymentMethod,
        paymentStatus: 'SUCCESS',
        paymentId: payment.id,
        paymentConfirmedAt: nowISO,
        paymentConfirmedBy: actor.id,
        paymentConfirmedByName: actor.name,
        orderStatus: 'PLACED',
        token: tokenResult.token,
        tokenPrefix: tokenResult.prefix,
        tokenNumber: tokenResult.sequenceNumber,
        qrPayload: payloadString,
        qrSignature: signature,
        businessDate,
        pickupExpiryMinutes: canteenSettings.pickupExpiryMinutes || db.systemSettings.defaultPickupExpiryMinutes || 120,
        readyAt: null,
        pickupExpiry: null,
        claimedAt: null,
        claimedBy: null,
        claimedByName: null,
        cancelledAt: null,
        createdAt: nowISO,
        updatedAt: nowISO,
      };

      db.orders.unshift(newOrder);

      const createdOrderItems: OrderItem[] = [];
      for (const item of verifiedItems) {
        const orderItem: OrderItem = {
          id: `oi_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          orderId: newOrder.id,
          menuItemId: item.menuItemId,
          name: item.name,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          subtotal: item.subtotal,
          isVegetarian: item.isVegetarian,
        };
        createdOrderItems.push(orderItem);
        db.orderItems.push(orderItem);
      }

      // Order Status History
      db.orderStatusHistory.push({
        id: `osh_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        collegeId: targetCollegeId,
        canteenId: targetCanteenId,
        orderId: newOrder.id,
        fromStatus: null,
        toStatus: 'PLACED',
        changedByUserId: actor.id,
        changedByName: actor.name,
        note: `Counter POS (${paymentMethod}) order created${emergencyOverride ? ' [EMERGENCY CUTOFF OVERRIDE]' : ''}. Token ${tokenResult.token} sent to kitchen queue.`,
        timestamp: nowISO,
      });

      // Audit Log
      db.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        collegeId: targetCollegeId,
        canteenId: targetCanteenId,
        userId: actor.id,
        userName: actor.name,
        userRole: actor.role,
        action: emergencyOverride ? 'COUNTER_POS_EMERGENCY_OVERRIDE_ORDER' : 'COUNTER_POS_ORDER_CREATED',
        entity: 'Order',
        entityId: newOrder.id,
        metadata: {
          orderSource: 'COUNTER_POS',
          paymentMethod,
          token: newOrder.token,
          orderNumber: newOrder.orderNumber,
          total: newOrder.total,
          items: summaryText,
          customerName: cleanCustomerName,
          rollNumber: cleanRollNumber || null,
          emergencyOverride: Boolean(emergencyOverride),
        },
        timestamp: nowISO,
      });

      return {
        success: true as const,
        order: newOrder,
        items: createdOrderItems,
        payment,
        token: tokenResult.token,
        payloadString,
      };
    });

    if (!txResult.success) {
      return {
        success: false,
        statusCode: txResult.statusCode,
        code: txResult.code,
        message: txResult.message,
        categoryName: txResult.categoryName,
        itemId: txResult.itemId,
        available: txResult.available,
      };
    }

    const qrDataUrl = await QRService.generateQRDataURL(txResult.payloadString);

    return {
      success: true,
      statusCode: 201,
      message: `Walk-in order created (${paymentMethod}). Token: ${txResult.token}`,
      data: {
        order: txResult.order,
        items: txResult.items,
        payment: txResult.payment,
        token: txResult.token,
        qrDataUrl,
        qrPayload: txResult.payloadString,
        emergencyOverrideUsed: Boolean(emergencyOverride),
      },
    };
  }
}
