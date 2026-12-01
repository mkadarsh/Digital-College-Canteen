import { Router, Response } from 'express';
import { db } from '../database/db';
import { authenticate, requireRole, requirePermission, AuthenticatedRequest, canUserAccessCollege, canUserAccessCanteen, canUserAccessOrder } from '../middleware/auth';
import { RuleEngine } from '../services/ruleEngine';
import { InventoryService } from '../services/inventoryService';
import { TokenService } from '../services/tokenService';
import { QRService } from '../services/qrService';
import { TimeService } from '../services/timeService';
import { MockPaymentGateway } from '../services/paymentService';
import { OrderStateMachine } from '../services/stateMachine';
import { Order, OrderItem, Payment, PaymentMethod } from '../types';

export const orderRouter = Router();
const paymentGateway = new MockPaymentGateway();

// POST /api/orders (Create and place an order)
orderRouter.post('/', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;

  if (user.permissions && !user.permissions.includes('PLACE_ORDERS')) {
    return res.status(403).json({
      success: false,
      code: 'PERMISSION_DENIED',
      message: 'Access denied: ordering permission has been restricted for your account.',
    });
  }

  if (user.role === 'STUDENT' && !user.emailVerified) {
    return res.status(403).json({
      success: false,
      code: 'EMAIL_NOT_VERIFIED',
      message: 'You must verify your college email address before placing food orders.',
    });
  }

  const { items, paymentMethod, simulatePaymentFailure, collegeId: reqCollegeId, canteenId: reqCanteenId } = req.body as {
    items: { menuItemId: string; quantity: number }[];
    paymentMethod?: 'UPI' | 'CARD' | 'NET_BANKING' | 'MOCK';
    simulatePaymentFailure?: boolean;
    collegeId?: string;
    canteenId?: string;
  };

  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({
      success: false,
      code: 'EMPTY_CART',
      message: 'Cart is empty. Please select items to order.',
    });
  }

  // Step 1: Identify authenticated user (req.user)
  // Step 2: Identify target canteen & college
  const firstMenuItem = db.menuItems.find((m) => m.id === items[0]?.menuItemId);
  const defaultCollegeId = db.colleges[0]?.id || 'col_cetkr';
  const defaultCanteenId = db.canteens[0]?.id || 'can_main';
  const targetCollegeId = defaultCollegeId;
  const targetCanteenId = firstMenuItem?.canteenId || reqCanteenId || user.canteenId || defaultCanteenId;

  // Strict Tenant Isolation Verification
  if (!canUserAccessCollege(user, targetCollegeId)) {
    return res.status(403).json({
      success: false,
      code: 'CROSS_COLLEGE_FORBIDDEN',
      message: 'Access Denied: You cannot place orders for a different college.',
    });
  }

  if (!canUserAccessCanteen(user, targetCanteenId, targetCollegeId)) {
    return res.status(403).json({
      success: false,
      code: 'CANTEEN_NOT_PERMITTED',
      message: 'Access Denied: You are not permitted to place orders for this canteen.',
    });
  }

  // Step 3: Load CanteenSettings
  const canteenSettings = db.getCanteenSettings(targetCanteenId);
  // Step 4: Convert current server time to canteen timezone
  const canteenTimezone = canteenSettings?.timezone || 'Asia/Kolkata';
  // Step 5: Determine business date in canteen timezone
  const businessDate = TimeService.getBusinessDate(TimeService.getCurrentDate(), canteenTimezone);

  // Verify that all items in cart actually exist and belong to the target canteen & college
  for (const it of items) {
    const mi = db.menuItems.find((m) => m.id === it.menuItemId);
    if (!mi) {
      return res.status(400).json({
        success: false,
        code: 'ITEM_NOT_FOUND',
        message: `Menu item '${it.menuItemId}' does not exist.`,
      });
    }
    if ((mi.collegeId && mi.collegeId !== targetCollegeId) || (mi.canteenId && mi.canteenId !== targetCanteenId)) {
      return res.status(400).json({
        success: false,
        code: 'CROSS_CANTEEN_CART',
        message: 'Cart cannot combine items from different canteens or colleges.',
      });
    }
  }

  // Step 6 & 7: Check canteen opening hours and category ordering rules (Lunch cutoff, etc.) via CanteenSettings
  const ruleCheck = RuleEngine.validateCartOrderingRules(items, targetCanteenId);
  if (!ruleCheck.valid) {
    return res.status(400).json({
      success: false,
      code: ruleCheck.error?.code || 'ORDERING_CLOSED',
      message: ruleCheck.error?.message || 'Ordering is closed for one or more categories in your cart.',
      categoryName: ruleCheck.error?.categoryName,
      itemId: ruleCheck.error?.itemId,
      available: ruleCheck.error?.available,
    });
  }

  // Step 8: Check item stock & Atomic Inventory Reservation scoped to target canteen
  const inventoryResult = await InventoryService.reserveInventory(items, targetCanteenId);
  if (!inventoryResult.success) {
    return res.status(400).json({
      success: false,
      code: inventoryResult.error?.code || 'INSUFFICIENT_STOCK',
      message: inventoryResult.error?.message || 'Inventory reservation failed.',
      itemId: inventoryResult.error?.itemId,
      available: inventoryResult.error?.available,
    });
  }

  // Step 9: Calculate price from database
  let subtotal = 0;
  const verifiedItems: { menuItemId: string; name: string; unitPrice: number; quantity: number; subtotal: number; isVegetarian?: boolean }[] = [];
  const categoryIds = new Set<string>();

  for (const item of items) {
    const menuItem = db.menuItems.find((m) => m.id === item.menuItemId)!;
    const itemSubtotal = menuItem.price * item.quantity;
    subtotal += itemSubtotal;
    categoryIds.add(menuItem.categoryId);

    verifiedItems.push({
      menuItemId: menuItem.id,
      name: menuItem.name,
      unitPrice: menuItem.price,
      quantity: item.quantity,
      subtotal: itemSubtotal,
      isVegetarian: menuItem.isVegetarian,
    });
  }

  const taxRate = (db.systemSettings.taxRatePercent || 0) / 100;
  const tax = Math.round(subtotal * taxRate);
  const serviceFee = db.systemSettings.serviceFee || 0;
  const total = subtotal + tax + serviceFee;

  const orderId = `ord_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
  const orderNumber = `ORD-${Math.floor(10000 + Math.random() * 90000)}`;

  // Step 10: Continue checkout (Counter vs Online Payment)

  // Step 4: Handle Payment Method
  const selectedMethod: PaymentMethod = (paymentMethod as PaymentMethod) || 'COUNTER';
  const now = new Date().toISOString();
  const nowObj = new Date();
  const expiryMinutes = db.systemSettings.paymentReservationExpiryMinutes || 10;
  const paymentExpiresAt = new Date(nowObj.getTime() + expiryMinutes * 60 * 1000).toISOString();

  let newOrder: Order;
  let paymentRecord: Payment;
  let qrDataUrl: string | null = null;
  let payloadString: string | null = null;
  let assignedToken: string | null = null;

  if (selectedMethod === 'COUNTER') {
    // Pay at Counter Flow:
    // 1. Inventory is already reserved atomically in Step 3.
    // 2. Token & QR are NOT generated yet (remain null/empty until staff confirms payment).
    // 3. Order is set to PAYMENT_PENDING.
    const paymentIntent = await paymentGateway.createIntent({
      orderId,
      amount: total,
      method: 'COUNTER',
      expiresInMinutes: expiryMinutes,
    });

    paymentRecord = db.payments.find((p) => p.id === paymentIntent.paymentId)!;
    paymentRecord.collegeId = targetCollegeId;
    paymentRecord.canteenId = targetCanteenId;

    const targetCanteen = db.canteens.find((c) => c.id === targetCanteenId);
    const targetCollege = db.colleges.find((col) => col.id === targetCollegeId);
    const summaryText = verifiedItems.map((i) => `${i.quantity}x ${i.name}`).join(', ');

    newOrder = {
      id: orderId,
      orderNumber,
      collegeId: targetCollegeId,
      canteenId: targetCanteenId,
      canteenName: targetCanteen?.name || 'Main Canteen',
      collegeName: targetCollege?.name || 'Campus',
      paymentReference: paymentRecord.transactionRef,
      userId: user.id,
      orderSource: 'ONLINE_APP',
      studentName: user.name,
      studentRollNo: user.studentId || '',
      itemsSummary: summaryText,
      categoryIds: Array.from(categoryIds),
      subtotal,
      tax,
      serviceFee,
      total,
      paymentMethod: 'COUNTER',
      paymentStatus: 'PENDING',
      paymentId: paymentRecord.id,
      paymentExpiresAt,
      paymentConfirmedAt: null,
      paymentConfirmedBy: null,
      paymentConfirmedByName: null,
      orderStatus: 'PAYMENT_PENDING',
      token: '', // Explicitly unassigned until counter payment is confirmed
      tokenPrefix: '',
      tokenNumber: 0,
      qrPayload: '',
      qrSignature: '',
      businessDate,
      pickupExpiryMinutes: db.systemSettings.defaultPickupExpiryMinutes || 120,
      readyAt: null,
      pickupExpiry: null,
      claimedAt: null,
      claimedBy: null,
      claimedByName: null,
      cancelledAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const orderItemEntities: OrderItem[] = verifiedItems.map((it) => ({
      id: `oi_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      orderId,
      menuItemId: it.menuItemId,
      name: it.name,
      unitPrice: it.unitPrice,
      quantity: it.quantity,
      subtotal: it.subtotal,
      isVegetarian: it.isVegetarian,
    }));

    db.orders.unshift(newOrder);
    db.orderItems.push(...orderItemEntities);

    // Order Status History
    db.orderStatusHistory.push({
      id: `osh_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      orderId,
      fromStatus: null,
      toStatus: 'PAYMENT_PENDING',
      changedByUserId: user.id,
      changedByName: user.name,
      note: `Order created with Pay at Counter. Awaiting cash/UPI payment of ₹${total} at counter within ${expiryMinutes} minutes.`,
      timestamp: now,
    });

    // Notification for Student
    db.notifications.push({
      id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      userId: user.id,
      title: `Order #${orderNumber} Created (Pay at Counter)`,
      message: `Please pay ₹${total} at the canteen counter to receive your pickup token. Reference: ${paymentRecord.transactionRef}.`,
      type: 'ORDER_PLACED',
      orderId,
      isRead: false,
      createdAt: now,
    });

    // Audit Log
    db.auditLogs.unshift({
      id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'ORDER_CREATED',
      entity: 'Order',
      entityId: orderId,
      metadata: {
        orderNumber,
        paymentMethod: 'COUNTER',
        paymentStatus: 'PENDING',
        paymentReference: paymentRecord.transactionRef,
        total,
        items: summaryText,
      },
      timestamp: now,
    });

    await db.save();

    return res.status(201).json({
      success: true,
      message: 'Order created. Please pay at the canteen counter.',
      data: {
        order: newOrder,
        items: orderItemEntities,
        payment: paymentRecord,
        paymentReference: paymentRecord.transactionRef,
        paymentStatus: 'PENDING',
        paymentMethod: 'COUNTER',
        amount: total,
        token: null,
        qrDataUrl: null,
        qrPayload: null,
      },
    });
  } else {
    // Online / Mock Payment Gateway Flow
    const paymentIntent = await paymentGateway.createIntent({
      orderId,
      amount: total,
      method: selectedMethod,
    });

    const paymentResult = await paymentGateway.processPayment(paymentIntent.intentId, simulatePaymentFailure);

    if (!paymentResult.success) {
      // Restore reserved inventory on failed payment
      await InventoryService.releaseReservation(items, 'Online payment failed', targetCanteenId);

      return res.status(402).json({
        success: false,
        code: 'PAYMENT_FAILED',
        message: paymentResult.error || 'Payment failed. Inventory has been restored. Please try again.',
        paymentStatus: 'FAILED',
      });
    }

    // Step 5: Atomic Daily Token Generation
    const tokenResult = await TokenService.generateDailyToken(Array.from(categoryIds), businessDate, targetCanteenId, targetCollegeId);
    assignedToken = tokenResult.token;

    // Step 6: Generate Cryptographic Signed QR Payload
    const totalItemCount = verifiedItems.reduce((acc, it) => acc + it.quantity, 0);
    const qrResult = QRService.createQRPayload({
      id: orderId,
      token: tokenResult.token,
      businessDate,
      total,
      itemCount: totalItemCount,
    });
    payloadString = qrResult.payloadString;
    qrDataUrl = await QRService.generateQRDataURL(payloadString);

    // Finalize inventory from reservation to sold
    await InventoryService.finalizeReservation(items, targetCanteenId);

    paymentRecord = db.payments.find((p) => p.paymentIntentId === paymentIntent.intentId)!;
    paymentRecord.collegeId = targetCollegeId;
    paymentRecord.canteenId = targetCanteenId;

    const targetCanteenOnline = db.canteens.find((c) => c.id === targetCanteenId);
    const targetCollegeOnline = db.colleges.find((col) => col.id === targetCollegeId);
    const summaryText = verifiedItems.map((i) => `${i.quantity}x ${i.name}`).join(', ');

    newOrder = {
      id: orderId,
      orderNumber,
      collegeId: targetCollegeId,
      canteenId: targetCanteenId,
      canteenName: targetCanteenOnline?.name || 'Main Canteen',
      collegeName: targetCollegeOnline?.name || 'Campus',
      paymentReference: paymentRecord.transactionRef,
      userId: user.id,
      orderSource: 'ONLINE_APP',
      studentName: user.name,
      studentRollNo: user.studentId || '',
      itemsSummary: summaryText,
      categoryIds: Array.from(categoryIds),
      subtotal,
      tax,
      serviceFee,
      total,
      paymentMethod: selectedMethod,
      paymentStatus: 'SUCCESS',
      paymentId: paymentRecord.id,
      paymentExpiresAt: null,
      paymentConfirmedAt: now,
      paymentConfirmedBy: 'SYSTEM_GATEWAY',
      paymentConfirmedByName: 'Online Payment Gateway',
      orderStatus: 'PLACED',
      token: tokenResult.token,
      tokenPrefix: tokenResult.prefix,
      tokenNumber: tokenResult.sequenceNumber,
      qrPayload: payloadString,
      qrSignature: qrResult.signature,
      businessDate,
      pickupExpiryMinutes: db.systemSettings.defaultPickupExpiryMinutes || 120,
      readyAt: null,
      pickupExpiry: null,
      claimedAt: null,
      claimedBy: null,
      claimedByName: null,
      cancelledAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const orderItemEntities: OrderItem[] = verifiedItems.map((it) => ({
      id: `oi_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      orderId,
      menuItemId: it.menuItemId,
      name: it.name,
      unitPrice: it.unitPrice,
      quantity: it.quantity,
      subtotal: it.subtotal,
      isVegetarian: it.isVegetarian,
    }));

    db.orders.unshift(newOrder);
    db.orderItems.push(...orderItemEntities);

    // Order Status History
    db.orderStatusHistory.push({
      id: `osh_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      orderId,
      fromStatus: null,
      toStatus: 'PLACED',
      changedByUserId: user.id,
      changedByName: user.name,
      note: `Order placed and paid via ${selectedMethod}. Token assigned: ${tokenResult.token}.`,
      timestamp: now,
    });

    // Notification for Student
    db.notifications.push({
      id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      userId: user.id,
      title: `Order Placed! Token: ${tokenResult.token}`,
      message: `Your payment of ₹${total} was successful. Order #${orderNumber} is placed.`,
      type: 'ORDER_PLACED',
      orderId,
      isRead: false,
      createdAt: now,
    });

    // Audit Log
    db.auditLogs.unshift({
      id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      collegeId: targetCollegeId,
      canteenId: targetCanteenId,
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'ORDER_CREATED',
      entity: 'Order',
      entityId: orderId,
      metadata: {
        orderNumber,
        collegeId: targetCollegeId,
        canteenId: targetCanteenId,
        token: tokenResult.token,
        total,
        items: summaryText,
      },
      timestamp: now,
    });

    await db.save();

    return res.status(201).json({
      success: true,
      message: 'Order placed successfully.',
      data: {
        order: newOrder,
        items: orderItemEntities,
        payment: paymentRecord,
        paymentReference: paymentRecord.transactionRef,
        paymentStatus: 'SUCCESS',
        paymentMethod: selectedMethod,
        amount: total,
        token: tokenResult.token,
        qrDataUrl,
        qrPayload: payloadString,
      },
    });
  }
});

// GET /api/orders (Student gets their orders, Staff/Admin get scoped orders)
orderRouter.get('/', authenticate, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const { collegeId, canteenId, businessDate, status } = req.query as {
    collegeId?: string;
    canteenId?: string;
    businessDate?: string;
    status?: string;
  };

  let ordersList: Order[];

  if (user.role === 'STUDENT') {
    ordersList = db.orders.filter((o) => o.userId === user.id && canUserAccessCollege(user, o.collegeId));
  } else if (user.scopeType === 'CANTEEN_STAFF') {
    ordersList = db.orders.filter((o) => canUserAccessOrder(user, o));
  } else if (user.scopeType === 'COLLEGE_ADMIN') {
    ordersList = db.orders.filter((o) => canUserAccessCollege(user, o.collegeId));
  } else {
    // GLOBAL_ADMIN
    ordersList = db.orders;
  }

  // Filter by collegeId
  if (collegeId) {
    if (!canUserAccessCollege(user, collegeId)) {
      return res.status(403).json({
        success: false,
        code: 'CROSS_COLLEGE_FORBIDDEN',
        message: 'Access Denied: You cannot view orders for another college.',
      });
    }
    ordersList = ordersList.filter((o) => o.collegeId === collegeId || (!o.collegeId && collegeId === (db.colleges[0]?.id || 'col_cetkr')));
  }

  // Filter by canteenId
  if (canteenId) {
    if (!canUserAccessCanteen(user, canteenId)) {
      return res.status(403).json({
        success: false,
        code: 'CROSS_CANTEEN_FORBIDDEN',
        message: 'Access Denied: You cannot view orders for another canteen.',
      });
    }
    ordersList = ordersList.filter((o) => o.canteenId === canteenId || (!o.canteenId && canteenId === 'can_main'));
  }

  // Filter by businessDate
  if (businessDate) {
    ordersList = ordersList.filter((o) => o.businessDate === businessDate);
  }

  // Filter by status
  if (status) {
    ordersList = ordersList.filter((o) => o.orderStatus === status);
  }

  // Attach item count, active items, and canteen/college metadata
  const enriched = ordersList.map((order) => {
    const items = db.orderItems.filter((oi) => oi.orderId === order.id);
    const canteen = db.canteens.find((c) => c.id === order.canteenId);
    const college = db.colleges.find((col) => col.id === order.collegeId);
    const payment = db.payments.find((p) => p.orderId === order.id || p.id === order.paymentId);
    return {
      ...order,
      canteenName: canteen?.name || order.canteenName || 'Main Canteen',
      collegeName: college?.name || order.collegeName || 'Campus',
      paymentReference: payment?.transactionRef || order.paymentReference || '',
      items,
      itemCount: items.reduce((acc, it) => acc + it.quantity, 0),
    };
  });

  return res.json({
    success: true,
    data: enriched,
  });
});

// GET /api/orders/:id
orderRouter.get('/:id', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const { id } = req.params;

  const order = db.orders.find((o) => o.id === id || o.orderNumber === id);
  if (!order) {
    return res.status(404).json({ success: false, code: 'ORDER_NOT_FOUND', message: 'Order not found.' });
  }

  // Strict tenant and ownership validation
  if (!canUserAccessOrder(user, order)) {
    return res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Access Denied: You do not have permission to view this order.' });
  }

  const items = db.orderItems.filter((oi) => oi.orderId === order.id);
  const payment = db.payments.find((p) => p.orderId === order.id || p.id === order.paymentId);
  const history = db.orderStatusHistory.filter((h) => h.orderId === order.id).sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  const qrDataUrl = await QRService.generateQRDataURL(order.qrPayload);

  const canteen = db.canteens.find((c) => c.id === order.canteenId);
  const college = db.colleges.find((col) => col.id === order.collegeId);
  const enrichedOrder = {
    ...order,
    canteenName: canteen?.name || order.canteenName || 'Main Canteen',
    collegeName: college?.name || order.collegeName || 'Campus',
    paymentReference: payment?.transactionRef || order.paymentReference || '',
  };

  return res.json({
    success: true,
    data: {
      order: enrichedOrder,
      items,
      payment,
      history,
      qrDataUrl,
    },
  });
});

// POST /api/orders/:id/cancel
orderRouter.post('/:id/cancel', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const { id } = req.params;
  const { reason } = req.body;

  const order = db.orders.find((o) => o.id === id);
  if (!order) {
    return res.status(404).json({ success: false, code: 'ORDER_NOT_FOUND', message: 'Order not found.' });
  }

  if (!canUserAccessOrder(user, order)) {
    return res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Access Denied: Unauthorized to cancel this order.' });
  }

  if (order.orderStatus !== 'PLACED' && order.orderStatus !== 'PAYMENT_PENDING') {
    return res.status(400).json({
      success: false,
      code: 'CANNOT_CANCEL',
      message: `Cannot cancel an order that is already in "${order.orderStatus}" status.`,
    });
  }

  const isUnpaidPending = order.orderStatus === 'PAYMENT_PENDING';
  const now = new Date().toISOString();
  const previousStatus = order.orderStatus;

  order.orderStatus = 'CANCELLED';
  order.paymentStatus = isUnpaidPending ? 'CANCELLED' : 'REFUNDED';
  order.cancelledAt = now;
  order.cancelReason = reason || (isUnpaidPending ? 'Cancelled by user before payment' : 'Cancelled by user');
  order.updatedAt = now;

  // Update associated payment record
  if (order.paymentId) {
    const payment = db.payments.find((p) => p.id === order.paymentId);
    if (payment) {
      payment.status = isUnpaidPending ? 'CANCELLED' : 'REFUNDED';
    }
  }

  // Release / restore inventory
  const items = db.orderItems.filter((oi) => oi.orderId === order.id);
  if (isUnpaidPending) {
    await InventoryService.releaseReservation(
      items.map((it) => ({ menuItemId: it.menuItemId, quantity: it.quantity })),
      `Unpaid order ${order.orderNumber} cancelled by user`
    );
  } else {
    await InventoryService.restoreInventory(items.map((it) => ({ menuItemId: it.menuItemId, quantity: it.quantity })));
  }

  // Record history
  db.orderStatusHistory.push({
    id: `osh_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    orderId: order.id,
    fromStatus: previousStatus,
    toStatus: 'CANCELLED',
    changedByUserId: user.id,
    changedByName: user.name,
    note: isUnpaidPending
      ? `Unpaid counter order cancelled. Reserved inventory released. Reason: ${order.cancelReason}`
      : `Order cancelled. Inventory restored & payment refunded. Reason: ${order.cancelReason}`,
    timestamp: now,
  });

  // Record Audit Log
  db.auditLogs.unshift({
    id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    userId: user.id,
    userName: user.name,
    userRole: user.role,
    action: 'ORDER_CANCELLED',
    entity: 'Order',
    entityId: order.id,
    metadata: {
      orderNumber: order.orderNumber,
      wasUnpaid: isUnpaidPending,
      reason: order.cancelReason,
    },
    timestamp: now,
  });

  await db.save();

  return res.json({
    success: true,
    data: order,
    message: isUnpaidPending
      ? 'Unpaid order cancelled and reserved items released.'
      : 'Order successfully cancelled and refunded.',
  });
});

// POST /api/orders/:id/confirm-payment (Alias for staff payment confirmation)
orderRouter.post('/:id/confirm-payment', authenticate, requireRole('STAFF', 'ADMIN'), requirePermission('CONFIRM_PAYMENTS'), async (req: AuthenticatedRequest, res: Response) => {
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
    message: `Payment confirmed for ${result.order?.orderNumber}. Token ${result.order?.token} generated.`,
    data: {
      order: result.order,
      token: result.order?.token,
      qrDataUrl: result.qrDataUrl,
      qrPayload: result.order?.qrPayload,
    },
  });
});
