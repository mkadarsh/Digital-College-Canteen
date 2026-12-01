import { Router, Response } from 'express';
import { db } from '../database/db';
import { authenticate, requireRole, requirePermission, AuthenticatedRequest, canUserAccessCollege, canUserAccessCanteen, canUserAccessOrder } from '../middleware/auth';
import { OrderStateMachine } from '../services/stateMachine';
import { InventoryService } from '../services/inventoryService';
import { RuleEngine } from '../services/ruleEngine';
import { TimeService } from '../services/timeService';
import { TokenService } from '../services/tokenService';
import { QRService } from '../services/qrService';
import { generatePaymentReference } from '../services/paymentService';
import { PosOrderService, isCounterPaymentMethod } from '../services/posOrderService';
import { Order, OrderItem, Payment } from '../types';

export const staffRouter = Router();

// Strict backend validation: only STAFF, SUB_ADMIN, and MAIN_ADMIN/ADMIN can access staff operations
staffRouter.use(authenticate, requireRole('STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN'));

// GET /api/staff/orders (Kitchen & Counter Kanban Queue)
staffRouter.get('/orders', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('VIEW_ORDERS'), (req: AuthenticatedRequest, res: Response) => {
  const today = TimeService.getBusinessDate();
  const user = req.user!;
  
  // Filter today's active orders scoped strictly to this staff member's canteen & college
  const todayOrders = db.orders.filter((o) => canUserAccessOrder(user, o) && (o.businessDate === today || ['PAYMENT_PENDING', 'PLACED', 'PREPARING', 'READY_FOR_PICKUP'].includes(o.orderStatus)));

  const enriched = todayOrders.map((order) => {
    const items = db.orderItems.filter((oi) => oi.orderId === order.id);
    const payment = db.payments.find((p) => p.id === order.paymentId || p.orderId === order.id);
    return {
      ...order,
      items,
      payment,
      itemCount: items.reduce((acc, it) => acc + it.quantity, 0),
    };
  });

  // Critical: Kitchen preparation queue only includes PAID orders
  const pendingPaymentOrders = enriched.filter((o) => o.orderStatus === 'PAYMENT_PENDING');
  const newOrders = enriched.filter((o) => o.orderStatus === 'PLACED' && o.paymentStatus === 'SUCCESS');
  const preparingOrders = enriched.filter((o) => o.orderStatus === 'PREPARING' && o.paymentStatus === 'SUCCESS');
  const readyOrders = enriched.filter((o) => o.orderStatus === 'READY_FOR_PICKUP' && o.paymentStatus === 'SUCCESS');
  const claimedOrders = enriched.filter((o) => o.orderStatus === 'CLAIMED');
  const expiredOrders = enriched.filter((o) => o.orderStatus === 'EXPIRED' && o.businessDate === today);

  // Compute low-stock inventory alerts against Admin Settings threshold
  const adminLowStockThreshold = Math.max(1, Number(db.systemSettings?.lowStockThreshold ?? 10));
  const lowStockItems = db.menuItems
    .filter(
      (item) =>
        item.isActive !== false &&
        canUserAccessCollege(user, item.collegeId) &&
        canUserAccessCanteen(user, item.canteenId) &&
        item.availableQuantity < adminLowStockThreshold
    )
    .map((item) => {
      const category = db.categories.find((c) => c.id === item.categoryId);
      const canteen = db.canteens.find((c) => c.id === item.canteenId);
      return {
        id: item.id,
        name: item.name,
        categoryId: item.categoryId,
        categoryName: category?.name || 'General',
        canteenId: item.canteenId,
        canteenName: canteen?.name || 'Main Canteen',
        availableQuantity: item.availableQuantity,
        lowStockThreshold: item.lowStockThreshold,
        isAvailable: item.isAvailable,
        isOutOfStock: item.availableQuantity <= 0,
      };
    })
    .sort((a, b) => a.availableQuantity - b.availableQuantity);

  const lowStockAlerts = db.notifications
    .filter(
      (n) =>
        n.userId === user.id &&
        (n.type === 'LOW_STOCK' || n.type === 'OUT_OF_STOCK')
    )
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 20);

  const nowServerDate = TimeService.getCurrentDate();

  return res.json({
    success: true,
    data: {
      all: enriched,
      pendingPaymentOrders,
      newOrders,
      preparingOrders,
      readyOrders,
      claimedOrders,
      expiredOrders,
      serverTimestamp: nowServerDate.toISOString(),
      serverTimeIST: TimeService.getCurrentTimeIST(nowServerDate),
      businessDate: today,
      features: db.systemSettings.features,
      enableLiveOrderTracking: db.systemSettings.features.enableLiveOrderTracking,
      autoExpireUnclaimed: db.systemSettings.autoExpireUnclaimed !== false,
      lowStockThreshold: adminLowStockThreshold,
      lowStockItems,
      lowStockAlerts,
      summary: {
        totalToday: todayOrders.length,
        pendingPaymentCount: pendingPaymentOrders.length,
        placedCount: newOrders.length,
        preparingCount: preparingOrders.length,
        readyCount: readyOrders.length,
        claimedCount: claimedOrders.length,
        expiredCount: expiredOrders.length,
        lowStockAlertCount: lowStockItems.length,
        unreadLowStockNotificationCount: lowStockAlerts.filter((a) => !a.isRead).length,
      },
    },
  });
});

// GET /api/staff/payments/pending (Get all unpaid Pay-at-Counter orders for this canteen)
staffRouter.get('/payments/pending', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('VIEW_ORDERS', 'CONFIRM_PAYMENTS'), (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const pendingOrders = db.orders
    .filter((o) => o.orderStatus === 'PAYMENT_PENDING' && canUserAccessOrder(user, o))
    .map((order) => {
      const items = db.orderItems.filter((oi) => oi.orderId === order.id);
      const payment = db.payments.find((p) => p.id === order.paymentId || p.orderId === order.id);
      const canteen = db.canteens.find((c) => c.id === order.canteenId);
      const college = db.colleges.find((col) => col.id === order.collegeId);
      return {
        ...order,
        canteenName: canteen?.name || order.canteenName || 'Main Canteen',
        collegeName: college?.name || order.collegeName || 'Campus',
        items,
        payment,
        paymentReference: payment?.transactionRef || order.paymentReference || '',
        expiresAt: order.paymentExpiresAt || payment?.expiresAt,
        itemCount: items.reduce((acc, it) => acc + it.quantity, 0),
      };
    });

  return res.json({
    success: true,
    data: {
      count: pendingOrders.length,
      orders: pendingOrders,
    },
  });
});

// GET /api/staff/payments/today (Summary and history of all received payments for this canteen/college)
staffRouter.get('/payments/today', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('VIEW_ORDERS', 'CONFIRM_PAYMENTS'), (req: AuthenticatedRequest, res: Response) => {
  const today = TimeService.getBusinessDate();
  const user = req.user!;
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  // 1. Gather all payments from db.payments and sync with paid orders within tenant scope
  const paymentsMap = new Map<string, any>();

  // Add all explicit payment records
  for (const p of db.payments) {
    const order = db.orders.find((o) => o.id === p.orderId || o.paymentId === p.id);
    if (order && !canUserAccessOrder(user, order)) {
      continue;
    }
    const items = order ? db.orderItems.filter((oi) => oi.orderId === order.id) : [];
    const studentUser = order?.userId ? db.users.find((u) => u.id === order.userId) : null;
    const studentProfile = order?.userId ? db.studentProfiles.find((sp) => sp.userId === order.userId) : null;

    const canteen = db.canteens.find((c) => c.id === (p.canteenId || order?.canteenId));
    const college = db.colleges.find((col) => col.id === (p.collegeId || order?.collegeId));

    paymentsMap.set(p.id, {
      paymentId: p.id,
      id: p.id,
      collegeId: p.collegeId || order?.collegeId || db.colleges[0]?.id || 'col_cetkr',
      canteenId: p.canteenId || order?.canteenId || 'can_main',
      collegeName: college?.name || 'Campus',
      canteenName: canteen?.name || 'Main Canteen',
      orderId: p.orderId || order?.id || '',
      orderNumber: order?.orderNumber || 'N/A',
      studentName: order?.studentName || studentUser?.name || 'Student Customer',
      studentRollNo: order?.studentRollNo || studentProfile?.studentNumber || '',
      studentEmail: studentUser?.email || '',
      studentNumber: order?.studentRollNo || studentProfile?.studentNumber || '',
      amount: p.amount || order?.total || 0,
      currency: p.currency || 'INR',
      status: p.status,
      method: p.method || order?.paymentMethod || 'COUNTER',
      transactionRef: p.transactionRef || p.id,
      verifiedByName: p.verifiedByName || (p.method === 'ONLINE' ? 'Razorpay / Online Gateway' : 'Canteen Cashier'),
      verifiedByUserRole: p.verifiedByUserRole || (p.method === 'ONLINE' ? 'SYSTEM' : 'STAFF'),
      createdAt: p.createdAt || order?.createdAt || new Date().toISOString(),
      paidAt: p.paidAt || (p.status === 'SUCCESS' ? p.createdAt : null),
      token: order?.token || null,
      orderStatus: order?.orderStatus || 'CONFIRMED',
      items,
      itemsSummary: items.length > 0 ? items.map((i) => `${i.quantity}x ${i.name}`).join(', ') : (order?.itemsSummary || 'Meal items'),
    });
  }

  // Also verify any orders in db.orders that might not have a standalone payment record
  for (const order of db.orders) {
    if (!canUserAccessOrder(user, order)) continue;
    const existing = Array.from(paymentsMap.values()).find((p) => p.orderId === order.id || p.orderNumber === order.orderNumber);
    if (!existing) {
      const items = db.orderItems.filter((oi) => oi.orderId === order.id);
      const studentUser = db.users.find((u) => u.id === order.userId);
      const studentProfile = db.studentProfiles.find((sp) => sp.userId === order.userId);
      const synthPaymentId = order.paymentId || `pay_order_${order.id}`;

      const canteen = db.canteens.find((c) => c.id === order.canteenId);
      const college = db.colleges.find((col) => col.id === order.collegeId);

      paymentsMap.set(synthPaymentId, {
        paymentId: synthPaymentId,
        id: synthPaymentId,
        collegeId: order.collegeId || db.colleges[0]?.id || 'col_cetkr',
        canteenId: order.canteenId || 'can_main',
        collegeName: college?.name || 'Campus',
        canteenName: canteen?.name || 'Main Canteen',
        orderId: order.id,
        orderNumber: order.orderNumber,
        studentName: order.studentName || studentUser?.name || 'Student Customer',
        studentRollNo: order.studentRollNo || studentProfile?.studentNumber || '',
        studentEmail: studentUser?.email || '',
        studentNumber: order.studentRollNo || studentProfile?.studentNumber || '',
        amount: order.total,
        currency: 'INR',
        status: order.paymentStatus || 'PENDING',
        method: order.paymentMethod || 'COUNTER',
        transactionRef: order.orderNumber ? `TXN-${order.orderNumber}` : synthPaymentId,
        verifiedByName: order.paymentStatus === 'SUCCESS'
          ? (order.paymentConfirmedByName || (isCounterPaymentMethod(order.paymentMethod) ? 'Canteen Cashier' : 'Razorpay / Online Gateway'))
          : undefined,
        verifiedByUserRole: order.paymentStatus === 'SUCCESS'
          ? (isCounterPaymentMethod(order.paymentMethod) ? 'STAFF' : 'SYSTEM')
          : undefined,
        createdAt: order.createdAt || new Date().toISOString(),
        paidAt: order.paymentConfirmedAt || (order.paymentStatus === 'SUCCESS' ? order.createdAt : null),
        token: order.token || null,
        orderStatus: order.orderStatus,
        expiresAt: order.paymentExpiresAt || (order as any).expiresAt,
        items,
        itemsSummary: items.length > 0 ? items.map((i) => `${i.quantity}x ${i.name}`).join(', ') : (order.itemsSummary || 'Meal items'),
      });
    }
  }

  // Sort all payments by timestamp descending
  const allPayments = Array.from(paymentsMap.values()).sort(
    (a, b) => new Date(b.paidAt || b.createdAt).getTime() - new Date(a.paidAt || a.createdAt).getTime()
  );

  // Compute multi-channel statistics
  const successfulPayments = allPayments.filter((p) => p.status === 'SUCCESS');
  const counterSuccessful = successfulPayments.filter((p) => isCounterPaymentMethod(p.method));
  const onlineSuccessful = successfulPayments.filter((p) => !isCounterPaymentMethod(p.method));
  const pendingPayments = allPayments.filter((p) => p.status === 'PENDING');
  const cancelledPayments = allPayments.filter((p) => p.status === 'CANCELLED' || p.status === 'EXPIRED' || p.status === 'FAILED');

  const totalCollectedAmount = successfulPayments.reduce((sum, p) => sum + (p.amount || 0), 0);
  const totalCounterCash = counterSuccessful.reduce((sum, p) => sum + (p.amount || 0), 0);
  const totalOnlineRevenue = onlineSuccessful.reduce((sum, p) => sum + (p.amount || 0), 0);
  const totalPendingAmount = pendingPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

  return res.json({
    success: true,
    data: {
      summary: {
        totalCollectedAmount,
        totalCounterCash,
        totalOnlineRevenue,
        totalPendingAmount,
        successfulPaymentsCount: successfulPayments.length,
        counterSuccessfulCount: counterSuccessful.length,
        onlineSuccessfulCount: onlineSuccessful.length,
        pendingPaymentsCount: pendingPayments.length,
        cancelledPaymentsCount: cancelledPayments.length,
        allPaymentsCount: allPayments.length,
      },
      history: allPayments,
    },
  });
});

// POST /api/staff/payments/:paymentId/confirm (Atomic Staff Payment Confirmation)
staffRouter.post('/payments/:paymentId/confirm', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('CONFIRM_PAYMENTS'), async (req: AuthenticatedRequest, res: Response) => {
  const staff = req.user!;
  const { paymentId } = req.params;

  const result = await OrderStateMachine.confirmCounterPayment(paymentId, staff);
  if (!result.success) {
    const isForbidden = ['CROSS_CANTEEN_FORBIDDEN', 'CROSS_COLLEGE_FORBIDDEN', 'STUDENT_CANNOT_CONFIRM_PAYMENT', 'UNAUTHORIZED_ROLE', 'FORBIDDEN'].includes(result.error?.code || '');
    return res.status(isForbidden ? 403 : 400).json({
      success: false,
      code: result.error?.code || 'PAYMENT_CONFIRM_FAILED',
      message: result.error?.message || 'Failed to confirm counter payment.',
    });
  }

  return res.json({
    success: true,
    message: `Payment confirmed for ${result.order?.orderNumber}. Pickup Token: ${result.order?.token}.`,
    data: {
      order: result.order,
      payment: result.payment,
      token: result.order?.token,
      qrDataUrl: result.qrDataUrl,
      qrPayload: result.order?.qrPayload,
      alreadyConfirmed: result.alreadyConfirmed,
    },
  });
});

// POST /api/staff/orders/:id/confirm-payment (Alias for confirmation by Order ID)
staffRouter.post('/orders/:id/confirm-payment', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('CONFIRM_PAYMENTS'), async (req: AuthenticatedRequest, res: Response) => {
  const staff = req.user!;
  const { id } = req.params;

  const result = await OrderStateMachine.confirmCounterPayment(id, staff);
  if (!result.success) {
    const isForbidden = ['CROSS_CANTEEN_FORBIDDEN', 'CROSS_COLLEGE_FORBIDDEN', 'STUDENT_CANNOT_CONFIRM_PAYMENT', 'UNAUTHORIZED_ROLE', 'FORBIDDEN'].includes(result.error?.code || '');
    return res.status(isForbidden ? 403 : 400).json({
      success: false,
      code: result.error?.code || 'PAYMENT_CONFIRM_FAILED',
      message: result.error?.message || 'Failed to confirm counter payment.',
    });
  }

  return res.json({
    success: true,
    message: `Payment confirmed for ${result.order?.orderNumber}. Pickup Token: ${result.order?.token}.`,
    data: {
      order: result.order,
      payment: result.payment,
      token: result.order?.token,
      qrDataUrl: result.qrDataUrl,
      qrPayload: result.order?.qrPayload,
      alreadyConfirmed: result.alreadyConfirmed,
    },
  });
});

// GET /api/staff/orders/lookup (Staff searches for order by Order #, Payment Reference, or Token)
staffRouter.get('/orders/lookup', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('VIEW_ORDERS'), (req: AuthenticatedRequest, res: Response) => {
  const staff = req.user!;
  const query = (req.query.query as string || '').trim().toUpperCase();

  if (!query) {
    return res.status(400).json({ success: false, code: 'EMPTY_QUERY', message: 'Please provide a search term (Order #, Reference, or Token).' });
  }

  // Find matching order in db.orders
  const matchedOrder = db.orders.find((o) => {
    if (o.orderNumber?.toUpperCase() === query || o.id.toUpperCase() === query || o.token?.toUpperCase() === query) return true;
    const payment = db.payments.find((p) => (p.orderId === o.id || p.id === o.paymentId) && p.transactionRef?.toUpperCase() === query);
    return Boolean(payment);
  });

  if (!matchedOrder) {
    return res.status(404).json({ success: false, code: 'ORDER_NOT_FOUND', message: `No order found matching "${query}".` });
  }

  // Enforce staff canteen security
  if (!canUserAccessOrder(staff, matchedOrder)) {
    return res.status(403).json({
      success: false,
      code: 'CROSS_CANTEEN_FORBIDDEN',
      message: 'Access Denied: You cannot view or confirm orders for another canteen.',
    });
  }

  const items = db.orderItems.filter((oi) => oi.orderId === matchedOrder.id);
  const payment = db.payments.find((p) => p.orderId === matchedOrder.id || p.id === matchedOrder.paymentId);

  return res.json({
    success: true,
    data: {
      order: matchedOrder,
      items,
      payment,
      canConfirm: matchedOrder.orderStatus === 'PAYMENT_PENDING',
    },
  });
});

// POST /api/staff/orders/:id/start (Start Preparing)
staffRouter.post('/orders/:id/start', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('PREPARE_ORDERS'), async (req: AuthenticatedRequest, res: Response) => {
  const staff = req.user!;
  const { id } = req.params;

  const result = await OrderStateMachine.startPreparing(id, staff);
  if (!result.success) {
    return res.status(400).json({
      success: false,
      code: result.error?.code || 'START_PREPARING_FAILED',
      message: result.error?.message || 'Failed to start preparing order.',
    });
  }

  return res.json({
    success: true,
    data: result.order,
    message: `Order ${result.order?.token} status moved to PREPARING.`,
  });
});

// POST /api/staff/orders/:id/ready (Mark Ready for Pickup)
staffRouter.post('/orders/:id/ready', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('PREPARE_ORDERS'), async (req: AuthenticatedRequest, res: Response) => {
  const staff = req.user!;
  const { id } = req.params;

  const result = await OrderStateMachine.markReady(id, staff);
  if (!result.success) {
    return res.status(400).json({
      success: false,
      code: result.error?.code || 'MARK_READY_FAILED',
      message: result.error?.message || 'Failed to mark order ready.',
    });
  }

  return res.json({
    success: true,
    data: result.order,
    message: `Order ${result.order?.token} marked READY FOR PICKUP. Notification sent to student.`,
  });
});

// GET /api/staff/inventory (Get current stock for all items in staff's assigned canteen)
staffRouter.get('/inventory', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('MANAGE_INVENTORY', 'VIEW_ORDERS'), (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const referenceDate = TimeService.getCurrentDate();

  const adminLowStockThreshold = Math.max(1, Number(db.systemSettings?.lowStockThreshold ?? 10));

  // Filter items by staff scope
  const scopedItems = db.menuItems.filter((item) => canUserAccessCollege(user, item.collegeId) && canUserAccessCanteen(user, item.canteenId));

  const items = scopedItems.map((item) => {
    const category = db.categories.find((c) => c.id === item.categoryId);
    const categoryStatus = RuleEngine.checkCategoryAvailability(item.categoryId, referenceDate);
    const itemAvailability = RuleEngine.getItemAvailability(item, referenceDate);
    const isBelowAdminThreshold = item.isActive !== false && item.availableQuantity < adminLowStockThreshold;

    return {
      ...item,
      categoryName: category?.name || 'General',
      categoryPrefix: category?.prefix || 'C',
      isOrderable: itemAvailability.isOrderable,
      isSoldOut: itemAvailability.isSoldOut,
      isLowStock: item.availableQuantity > 0 && isBelowAdminThreshold,
      isBelowAdminThreshold,
      adminLowStockThreshold,
      availabilityStatus: itemAvailability.status,
      availabilityReason: itemAvailability.reason,
      categoryRuleStatus: categoryStatus,
    };
  });

  const lowStockCount = items.filter((i) => i.isActive !== false && i.availableQuantity > 0 && i.availableQuantity < adminLowStockThreshold).length;
  const soldOutCount = items.filter((i) => i.isActive !== false && i.availableQuantity <= 0).length;

  return res.json({
    success: true,
    data: {
      items,
      adminLowStockThreshold,
      summary: {
        totalItems: items.length,
        lowStockCount,
        soldOutCount,
        flaggedCount: lowStockCount + soldOutCount,
        adminLowStockThreshold,
      },
    },
  });
});

// POST /api/staff/inventory/adjust (Adjust stock quantity)
staffRouter.post('/inventory/adjust', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('MANAGE_INVENTORY'), async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const { menuItemId, delta, exactQuantity, reason } = req.body as {
    menuItemId: string;
    delta?: number;
    exactQuantity?: number;
    reason?: string;
  };

  if (!menuItemId) {
    return res.status(400).json({ success: false, code: 'INVALID_INPUT', message: 'menuItemId is required.' });
  }

  const targetItem = db.menuItems.find((m) => m.id === menuItemId);
  if (!targetItem) {
    return res.status(404).json({ success: false, code: 'ITEM_NOT_FOUND', message: 'Menu item not found.' });
  }

  // Strict Tenant Isolation check
  if (!canUserAccessCollege(user, targetItem.collegeId) || !canUserAccessCanteen(user, targetItem.canteenId)) {
    return res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: 'Unauthorized: You cannot adjust inventory for another canteen/college.',
    });
  }

  if (delta === undefined && exactQuantity === undefined) {
    return res.status(400).json({ success: false, code: 'INVALID_INPUT', message: 'delta or exactQuantity is required.' });
  }

  try {
    const updated = await InventoryService.adjustStock(
      menuItemId,
      delta ?? 0,
      user.id,
      user.name,
      user.role,
      reason || 'Staff inventory adjustment',
      exactQuantity
    );

    return res.json({
      success: true,
      data: updated,
      message: `Stock updated for "${updated.name}". Current available quantity: ${updated.availableQuantity}.`,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      code: 'INVENTORY_ADJUST_ERROR',
      message: err.message || 'Failed to adjust inventory.',
    });
  }
});

// POST /api/staff/inventory/bulk-adjust (Bulk update stock quantities for multiple items)
staffRouter.post('/inventory/bulk-adjust', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('MANAGE_INVENTORY'), async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const { updates, reason } = req.body as {
    updates?: { menuItemId: string; delta?: number; exactQuantity?: number }[];
    reason?: string;
  };

  if (!Array.isArray(updates) || updates.length === 0) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_INPUT',
      message: 'updates must be a non-empty array of inventory adjustments.',
    });
  }

  if (updates.length > 200) {
    return res.status(400).json({
      success: false,
      code: 'BATCH_TOO_LARGE',
      message: 'Maximum 200 items can be updated in a single bulk batch.',
    });
  }

  // Validate existence, payload values, and strict tenant isolation for every item before mutating
  for (const entry of updates) {
    if (!entry || !entry.menuItemId) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_INPUT',
        message: 'Each update entry must include menuItemId.',
      });
    }

    const hasExact = typeof entry.exactQuantity === 'number' && Number.isFinite(entry.exactQuantity);
    const hasDelta = typeof entry.delta === 'number' && Number.isFinite(entry.delta);
    if (!hasExact && !hasDelta) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_INPUT',
        message: `Provide a valid delta or exactQuantity for item ${entry.menuItemId}.`,
      });
    }
    if (hasExact && entry.exactQuantity! < 0) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_INPUT',
        message: 'Exact quantity cannot be negative.',
      });
    }

    const targetItem = db.menuItems.find((m) => m.id === entry.menuItemId && !m.isDeleted);
    if (!targetItem) {
      return res.status(404).json({
        success: false,
        code: 'ITEM_NOT_FOUND',
        message: `Menu item not found: ${entry.menuItemId}`,
      });
    }

    if (!canUserAccessCollege(user, targetItem.collegeId) || !canUserAccessCanteen(user, targetItem.canteenId)) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: `Unauthorized: You cannot adjust inventory for "${targetItem.name}" (belongs to another canteen/college).`,
      });
    }
  }

  try {
    const result = await InventoryService.bulkAdjustStock(
      updates,
      user.id,
      user.name,
      user.role,
      reason?.trim() || 'Bulk daily stock intake'
    );

    return res.json({
      success: true,
      data: result,
      message: `Bulk stock intake completed: updated ${result.updatedCount} item${result.updatedCount === 1 ? '' : 's'}.`,
    });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      code: 'BULK_INVENTORY_ADJUST_ERROR',
      message: err.message || 'Failed to apply bulk stock adjustment.',
    });
  }
});

// POST /api/staff/inventory/toggle
staffRouter.post('/inventory/:id/toggle', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('MANAGE_INVENTORY'), async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const { id } = req.params;

  const targetItem = db.menuItems.find((m) => m.id === id);
  if (!targetItem) {
    return res.status(404).json({ success: false, code: 'ITEM_NOT_FOUND', message: 'Item not found.' });
  }

  if (!canUserAccessCollege(user, targetItem.collegeId) || !canUserAccessCanteen(user, targetItem.canteenId)) {
    return res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: 'Unauthorized: You cannot toggle availability for another canteen/college.',
    });
  }

  try {
    const updated = await InventoryService.toggleItemAvailability(id, user.id, user.name, user.role);
    return res.json({
      success: true,
      data: updated,
      message: `"${updated.name}" is now ${updated.isAvailable ? 'AVAILABLE' : 'DISABLED'}.`,
    });
  } catch (err: any) {
    return res.status(404).json({
      success: false,
      code: 'ITEM_NOT_FOUND',
      message: err.message || 'Item not found.',
    });
  }
});

// GET /api/staff/inventory/adjustments (View recent stock adjustments)
staffRouter.get('/inventory/adjustments', authenticate, requireRole('STAFF', 'ADMIN'), (req: AuthenticatedRequest, res: Response) => {
  const adjustments = db.inventoryAdjustments.slice(0, 100);
  return res.json({
    success: true,
    data: adjustments,
  });
});

// POST /api/staff/inventory/daily-restock (Execute daily restock to baseline)
staffRouter.post('/inventory/daily-restock', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('MANAGE_INVENTORY'), async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const { force, reason } = req.body as { force?: boolean; reason?: string };

  try {
    const result = await InventoryService.checkAndExecuteDailyRestock(
      force ?? true,
      user.id,
      user.name,
      user.role,
      reason || `Manual Restock triggered by ${user.name} (${user.role})`
    );

    return res.json({
      success: true,
      data: result,
      message: result.restocked
        ? `Successfully restocked ${result.itemsRestockedCount} items to their daily baseline for ${result.businessDate}.`
        : `Inventory is already restocked for business date ${result.businessDate}.`,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      code: 'RESTOCK_ERROR',
      message: err.message || 'Failed to execute daily restock.',
    });
  }
});

// PUT /api/staff/inventory/item-config/:id (Update daily restock baseline)
staffRouter.put('/inventory/item-config/:id', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('MANAGE_INVENTORY'), async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const { id } = req.params;
  const { dailyRestockQuantity, autoRestockEnabled, lowStockThreshold } = req.body;

  const item = db.menuItems.find((m) => m.id === id);
  if (!item) {
    return res.status(404).json({ success: false, code: 'ITEM_NOT_FOUND', message: 'Item not found.' });
  }

  if (!canUserAccessCollege(user, item.collegeId) || !canUserAccessCanteen(user, item.canteenId)) {
    return res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: 'Unauthorized: You cannot modify item configuration for another canteen/college.',
    });
  }

  if (dailyRestockQuantity === undefined && autoRestockEnabled === undefined && lowStockThreshold === undefined) {
    return res.status(400).json({ success: false, code: 'INVALID_INPUT', message: 'No configuration fields provided.' });
  }

  try {
    const updated = await InventoryService.updateItemAutoRestockBaseline(
      id,
      dailyRestockQuantity !== undefined ? Number(dailyRestockQuantity) : (item.dailyRestockQuantity ?? 50),
      autoRestockEnabled !== undefined ? Boolean(autoRestockEnabled) : (item.autoRestockEnabled ?? true),
      lowStockThreshold !== undefined ? Number(lowStockThreshold) : undefined,
      user.id,
      user.name,
      user.role
    );

    return res.json({
      success: true,
      data: updated,
      message: `Updated daily restock baseline for "${updated.name}" to ${updated.dailyRestockQuantity} units.`,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      code: 'CONFIG_UPDATE_ERROR',
      message: err.message || 'Failed to update item restock configuration.',
    });
  }
});

// PUT /api/staff/inventory/threshold (Configure global low-stock alert threshold & evaluate alerts)
staffRouter.put('/inventory/threshold', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('MANAGE_INVENTORY'), async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const { lowStockThreshold } = req.body as { lowStockThreshold?: number };

  const numericThreshold = Number(lowStockThreshold);
  if (!Number.isFinite(numericThreshold) || numericThreshold < 1 || numericThreshold > 500) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_THRESHOLD',
      message: 'Low-stock threshold must be a whole number between 1 and 500 units.',
    });
  }

  try {
    const result = await InventoryService.updateLowStockThreshold(numericThreshold, {
      id: user.id,
      name: user.name,
      role: user.role,
    });

    return res.json({
      success: true,
      data: result,
      message: `Low-stock alert threshold updated to < ${result.threshold} units (${result.flaggedItemsCount} item(s) below threshold, ${result.notificationsCreated} alert(s) dispatched).`,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      code: 'THRESHOLD_UPDATE_ERROR',
      message: err.message || 'Failed to update low-stock alert threshold.',
    });
  }
});

// POST /api/staff/orders/:id/cancel (Cancel Order from Kitchen / Staff Counter)
staffRouter.post('/orders/:id/cancel', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('CANCEL_ORDERS'), async (req: AuthenticatedRequest, res: Response) => {
  const staff = req.user!;
  const { id } = req.params;
  const { reason } = req.body || {};

  const result = await OrderStateMachine.cancelOrderByStaff(id, staff, reason || 'Cancelled by staff');
  if (!result.success) {
    return res.status(400).json({
      success: false,
      code: result.error?.code || 'CANCEL_FAILED',
      message: result.error?.message || 'Failed to cancel order.',
    });
  }

  return res.json({
    success: true,
    data: result.order,
    message: `Order ${result.order?.token || result.order?.orderNumber} has been cancelled and refunded/released.`,
  });
});

// POST /api/staff/orders/:id/undo-claim (Revert accidental claim)
staffRouter.post('/orders/:id/undo-claim', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('CANCEL_ORDERS', 'VERIFY_TOKENS'), async (req: AuthenticatedRequest, res: Response) => {
  const staff = req.user!;
  const { id } = req.params;

  const result = await OrderStateMachine.undoClaimOrder(id, staff);
  if (!result.success) {
    return res.status(400).json({
      success: false,
      code: result.error?.code || 'UNDO_CLAIM_FAILED',
      message: result.error?.message || 'Failed to undo claim.',
    });
  }

  return res.json({
    success: true,
    data: result.order,
    message: `Order ${result.order?.token} claim reverted back to Ready for Pickup.`,
  });
});

// POST /api/staff/orders/:id/delay-notice (Send delay notice to student)
staffRouter.post('/orders/:id/delay-notice', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('PREPARE_ORDERS'), async (req: AuthenticatedRequest, res: Response) => {
  const staff = req.user!;
  const { id } = req.params;
  const { delayMinutes, customNote } = req.body || {};

  const result = await OrderStateMachine.notifyOrderDelay(id, staff, Number(delayMinutes || 5), customNote);
  return res.json(result);
});

// POST /api/staff/orders/batch-update (Batch transition orders to PREPARING or READY_FOR_PICKUP)
staffRouter.post('/orders/batch-update', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('PREPARE_ORDERS'), async (req: AuthenticatedRequest, res: Response) => {
  const staff = req.user!;
  const { orderIds, targetStatus } = req.body as { orderIds: string[]; targetStatus: 'PREPARING' | 'READY_FOR_PICKUP' };

  if (!orderIds || !Array.isArray(orderIds) || orderIds.length === 0) {
    return res.status(400).json({ success: false, message: 'orderIds array is required.' });
  }

  const updatedOrders: any[] = [];
  const errors: string[] = [];

  for (const id of orderIds) {
    if (targetStatus === 'PREPARING') {
      const res = await OrderStateMachine.startPreparing(id, staff);
      if (res.success && res.order) updatedOrders.push(res.order);
      else if (res.error) errors.push(`${id}: ${res.error.message}`);
    } else if (targetStatus === 'READY_FOR_PICKUP') {
      const res = await OrderStateMachine.markReady(id, staff);
      if (res.success && res.order) updatedOrders.push(res.order);
      else if (res.error) errors.push(`${id}: ${res.error.message}`);
    }
  }

  return res.json({
    success: true,
    updatedCount: updatedOrders.length,
    orders: updatedOrders,
    errors: errors.length > 0 ? errors : undefined,
    message: `Successfully updated ${updatedOrders.length} orders to ${targetStatus}.`,
  });
});

// POST /api/staff/pos/create-order (Cashier / POS Walk-In Direct Counter Order)
staffRouter.post('/pos/create-order', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('CONFIRM_PAYMENTS'), async (req: AuthenticatedRequest, res: Response) => {
  const staff = req.user!;
  const { items, customerName, customerRollNo, rollNumber, paymentMethod, canteenId, notes, emergencyOverride } = req.body as {
    items: { menuItemId: string; quantity: number }[];
    customerName?: string;
    customerRollNo?: string;
    rollNumber?: string;
    paymentMethod?: string;
    canteenId?: string;
    notes?: string;
    emergencyOverride?: boolean;
  };

  const result = await PosOrderService.createCounterPosOrder({
    actor: staff,
    items,
    paymentMethod,
    customerName,
    rollNumber: rollNumber || customerRollNo,
    canteenId,
    notes,
    emergencyOverride,
  });

  if (!result.success) {
    return res.status(result.statusCode).json({
      success: false,
      code: result.code,
      message: result.message,
      categoryName: result.categoryName,
      itemId: result.itemId,
      available: result.available,
    });
  }

  return res.status(201).json({
    success: true,
    message: result.message,
    data: {
      ...result.data,
      orderNumber: result.data?.order.orderNumber,
    },
  });
});
