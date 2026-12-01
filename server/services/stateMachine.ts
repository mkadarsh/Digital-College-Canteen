import { db } from '../database/db';
import { Order, OrderStatus, Payment, UserRole } from '../types';
import { TimeService } from './timeService';
import { InventoryService } from './inventoryService';
import { TokenService } from './tokenService';
import { QRService } from './qrService';
import { SignalRHubService } from './signalRHub';
import { canUserAccessOrder, AuthUserPayload } from '../middleware/auth';
import { generatePaymentReference } from './paymentService';

export class OrderStateMachine {
  /**
   * Valid forward transitions
   */
  private static VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
    PAYMENT_PENDING: ['PLACED', 'CANCELLED', 'EXPIRED'],
    PLACED: ['PREPARING', 'CANCELLED', 'EXPIRED'],
    PREPARING: ['READY_FOR_PICKUP', 'CANCELLED', 'EXPIRED'],
    READY_FOR_PICKUP: ['CLAIMED', 'EXPIRED'],
    CLAIMED: [], // Terminal
    EXPIRED: [], // Terminal
    CANCELLED: [], // Terminal
  };

  /**
   * Check if transition is permissible
   */
  public static canTransition(currentStatus: OrderStatus, targetStatus: OrderStatus): boolean {
    const allowed = this.VALID_TRANSITIONS[currentStatus] || [];
    return allowed.includes(targetStatus);
  }

  /**
   * Atomic Counter Payment Confirmation (Staff / Admin confirms payment received physically)
   * Converts PAYMENT_PENDING -> PLACED, generates daily token & signed QR, finalizes inventory reservation
   */
  public static async confirmCounterPayment(
    orderOrPaymentId: string,
    staffUser: AuthUserPayload | { id: string; name: string; role: UserRole; collegeId?: string; canteenId?: string; scopeType?: string; allowedColleges?: string[]; allowedCanteens?: string[] }
  ): Promise<{
    success: boolean;
    order?: Order;
    payment?: Payment;
    token?: string;
    qrDataUrl?: string;
    alreadyConfirmed?: boolean;
    error?: { code: string; message: string };
  }> {
    return db.runInTransaction(async () => {
      if (!orderOrPaymentId) {
        return {
          success: false,
          error: { code: 'INVALID_ID', message: 'No Order or Payment ID was provided.' },
        };
      }

      // 1. Locate order and payment
      let order = db.orders.find(
        (o) =>
          o.id === orderOrPaymentId ||
          o.orderNumber === orderOrPaymentId ||
          o.paymentId === orderOrPaymentId
      );

      let payment = db.payments.find(
        (p) =>
          p.id === orderOrPaymentId ||
          p.paymentIntentId === orderOrPaymentId ||
          p.transactionRef === orderOrPaymentId ||
          (order && p.orderId === order.id) ||
          (order && order.paymentId === p.id)
      );

      if (!order && payment) {
        order = db.orders.find((o) => o.id === payment!.orderId || o.paymentId === payment!.id);
      }

      if (!order) {
        return {
          success: false,
          error: { code: 'ORDER_NOT_FOUND', message: `Order associated with '${orderOrPaymentId}' was not found.` },
        };
      }

      // Security Check 1: Students can NEVER confirm payments under any circumstances
      if (!staffUser || staffUser.role === 'STUDENT') {
        return {
          success: false,
          error: {
            code: 'STUDENT_CANNOT_CONFIRM_PAYMENT',
            message: 'Security Violation: Students are strictly forbidden from confirming payments.',
          },
        };
      }

      if (staffUser.role !== 'STAFF' && staffUser.role !== 'ADMIN' && (staffUser.role as string) !== 'OUTLET_ADMIN') {
        return {
          success: false,
          error: {
            code: 'UNAUTHORIZED_ROLE',
            message: 'Access Denied: Only authorized food outlet staff or outlet administrators can confirm payments.',
          },
        };
      }

      // Security Check 2: Staff & Outlet Admin Security - can ONLY confirm payments for orders belonging to their assigned canteen/outlet
      if (staffUser.role === 'STAFF' || (staffUser.role as string) === 'OUTLET_ADMIN' || staffUser.canteenId) {
        const staffCanteenId = staffUser.canteenId;
        const orderCanteenId = order.canteenId || 'can_main';
        if (staffCanteenId && orderCanteenId && staffCanteenId !== orderCanteenId) {
          return {
            success: false,
            error: {
              code: 'CROSS_CANTEEN_FORBIDDEN',
              message: `Staff Security: You can only confirm payments for orders belonging to your assigned food outlet (${staffCanteenId}).`,
            },
          };
        }
      }

      // Security Check 3: College Admin can confirm/manage payments within their college according to permissions
      if (!canUserAccessOrder(staffUser as AuthUserPayload, order)) {
        return {
          success: false,
          error: {
            code: staffUser.role === 'STAFF' ? 'CROSS_CANTEEN_FORBIDDEN' : 'CROSS_COLLEGE_FORBIDDEN',
            message: 'Access Denied: You do not have permission to confirm payments for this order.',
          },
        };
      }

      // Multi-Canteen Payment Scoping: Ensure target collegeId and canteenId
      const targetCollegeId = order.collegeId || staffUser.collegeId || db.colleges[0]?.id || 'col_sngce';
      const targetCanteenId = order.canteenId || staffUser.canteenId || db.canteens[0]?.id || 'can_main';

      // If payment record is not found, automatically create one so confirmation never blocks
      if (!payment) {
        const now = new Date();
        const paymentId = order.paymentId || `pay_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
        payment = {
          id: paymentId,
          collegeId: targetCollegeId,
          canteenId: targetCanteenId,
          orderId: order.id,
          paymentIntentId: `pi_counter_${order.id}`,
          amount: order.total,
          currency: 'INR',
          method: 'COUNTER',
          status: 'PENDING',
          transactionRef: generatePaymentReference(targetCollegeId, targetCanteenId, order.businessDate),
          createdAt: order.createdAt || now.toISOString(),
        };
        db.payments.unshift(payment);
        order.paymentId = payment.id;
      } else {
        // Ensure tenant scope is synced on existing payment
        if (!payment.collegeId) payment.collegeId = targetCollegeId;
        if (!payment.canteenId) payment.canteenId = targetCanteenId;
      }

      // 2. Idempotency Check: Already confirmed
      if ((payment.status === 'SUCCESS' || order.paymentStatus === 'SUCCESS') && order.orderStatus !== 'PAYMENT_PENDING' && order.token) {
        const existingQrDataUrl = order.qrPayload ? await QRService.generateQRDataURL(order.qrPayload) : undefined;
        return {
          success: true,
          order,
          payment,
          token: order.token,
          qrDataUrl: existingQrDataUrl,
          alreadyConfirmed: true,
        };
      }

      // 3. Validation checks
      if (order.orderStatus === 'CANCELLED' && payment.status === 'CANCELLED') {
        return {
          success: false,
          error: { code: 'ORDER_CANCELLED', message: 'Cannot confirm payment: This order was cancelled.' },
        };
      }

      const nowISO = new Date().toISOString();

      // 4. Update Payment status
      payment.status = 'SUCCESS';
      payment.paidAt = nowISO;
      payment.verifiedByUserId = staffUser.id;
      payment.verifiedByName = staffUser.name;
      payment.verifiedByUserRole = staffUser.role;

      // 5. Finalize inventory from reserved -> sold
      const orderItems = db.orderItems.filter((oi) => oi.orderId === order!.id);
      if (orderItems.length > 0) {
        await InventoryService.finalizeReservation(
          orderItems.map((it) => ({ menuItemId: it.menuItemId, quantity: it.quantity })),
          order.canteenId
        );
      }

      // 6. Generate Daily Token atomically
      let categoryIds = order.categoryIds || [];
      if (categoryIds.length === 0 && orderItems.length > 0) {
        const itemCategoryIds = orderItems
          .map((oi) => {
            const mi = db.menuItems.find((m) => m.id === oi.menuItemId);
            return mi?.categoryId;
          })
          .filter(Boolean) as string[];
        categoryIds = Array.from(new Set(itemCategoryIds));
        order.categoryIds = categoryIds;
      }

      const tokenResult = await TokenService.generateDailyToken(
        categoryIds,
        order.businessDate || TimeService.getBusinessDate(),
        order.canteenId,
        order.collegeId
      );

      // 7. Generate Signed QR Payload
      const totalItemCount = orderItems.length > 0
        ? orderItems.reduce((acc, it) => acc + it.quantity, 0)
        : 1;

      const { payloadString, signature } = QRService.createQRPayload({
        id: order.id,
        token: tokenResult.token,
        businessDate: order.businessDate || TimeService.getBusinessDate(),
        total: order.total,
        itemCount: totalItemCount,
      });

      const qrDataUrl = await QRService.generateQRDataURL(payloadString);

      // 8. Update Order
      const previousStatus = order.orderStatus;
      order.paymentStatus = 'SUCCESS';
      order.orderStatus = 'PLACED';
      order.token = tokenResult.token;
      order.tokenPrefix = tokenResult.prefix;
      order.tokenNumber = tokenResult.sequenceNumber;
      order.qrPayload = payloadString;
      order.qrSignature = signature;
      order.paymentConfirmedAt = nowISO;
      order.paymentConfirmedBy = staffUser.id;
      order.paymentConfirmedByName = staffUser.name;
      order.updatedAt = nowISO;

      // 9. Record Status History
      db.orderStatusHistory.push({
        id: `osh_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        orderId: order.id,
        fromStatus: previousStatus,
        toStatus: 'PLACED',
        changedByUserId: staffUser.id,
        changedByName: staffUser.name,
        note: `Counter payment of ₹${order.total} verified & received by ${staffUser.name}. Daily token ${tokenResult.token} assigned.`,
        timestamp: nowISO,
      });

      // 10. Audit Log
      db.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        collegeId: order.collegeId,
        canteenId: order.canteenId,
        userId: staffUser.id,
        userName: staffUser.name,
        userRole: staffUser.role,
        action: 'COUNTER_PAYMENT_CONFIRMED',
        entity: 'Order',
        entityId: order.id,
        metadata: {
          orderNumber: order.orderNumber,
          collegeId: order.collegeId,
          canteenId: order.canteenId,
          paymentId: payment.id,
          paymentReference: payment.transactionRef,
          amount: payment.amount,
          token: tokenResult.token,
        },
        timestamp: nowISO,
      });

      // 11. Notify Student (if registered user)
      if (order.userId) {
        db.notifications.push({
          id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          userId: order.userId,
          title: `Payment Confirmed! Token: ${tokenResult.token}`,
          message: `Your payment of ₹${order.total} has been confirmed. Your pickup token is ${tokenResult.token}.`,
          type: 'PAYMENT_CONFIRMED',
          orderId: order.id,
          isRead: false,
          createdAt: nowISO,
        });
      }

      await db.save();

      return {
        success: true,
        order,
        payment,
        token: tokenResult.token,
        qrDataUrl: qrDataUrl || undefined,
      };
    });
  }

  /**
   * Transition an order to PREPARING (by Staff or Admin)
   */
  public static async startPreparing(
    orderId: string,
    staffUser: { id: string; name: string; role: UserRole; collegeId?: string; canteenId?: string; scopeType?: string; allowedColleges?: string[]; allowedCanteens?: string[] }
  ): Promise<{ success: boolean; order?: Order; error?: { code: string; message: string } }> {
    return db.runInTransaction(async () => {
      const order = db.orders.find((o) => o.id === orderId);
      if (!order) {
        return { success: false, error: { code: 'ORDER_NOT_FOUND', message: 'Order not found.' } };
      }

      if ((staffUser as any).allowedColleges || (staffUser as any).scopeType) {
        if (!canUserAccessOrder(staffUser as AuthUserPayload, order)) {
          return {
            success: false,
            error: { code: 'FORBIDDEN', message: 'Unauthorized: Staff cannot start preparation for another canteen/college order.' },
          };
        }
      }

      if (order.paymentStatus !== 'SUCCESS') {
        return {
          success: false,
          error: { code: 'PAYMENT_NOT_CONFIRMED', message: 'Cannot prepare an order with unconfirmed payment.' },
        };
      }

      if (!this.canTransition(order.orderStatus, 'PREPARING')) {
        return {
          success: false,
          error: {
            code: 'INVALID_STATE_TRANSITION',
            message: `Cannot change status from ${order.orderStatus} to PREPARING.`,
          },
        };
      }

      const previousStatus = order.orderStatus;
      order.orderStatus = 'PREPARING';
      order.updatedAt = new Date().toISOString();

      // Record status history (always kept in database for audit and analytics)
      db.orderStatusHistory.push({
        id: `osh_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        orderId: order.id,
        fromStatus: previousStatus,
        toStatus: 'PREPARING',
        changedByUserId: staffUser.id,
        changedByName: staffUser.name,
        note: 'Kitchen staff started food preparation.',
        timestamp: new Date().toISOString(),
      });

      const liveTrackingEnabled = db.systemSettings.features?.enableLiveOrderTracking ?? false;
      if (liveTrackingEnabled) {
        // Send live notification and SignalR broadcast when live tracking is enabled
        if (order.userId) {
          const notif = {
            id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
            userId: order.userId,
            title: `Order ${order.token} is being prepared`,
            message: `The canteen kitchen has started preparing your order (${order.itemsSummary}).`,
            type: 'ORDER_PREPARING' as const,
            orderId: order.id,
            isRead: false,
            createdAt: new Date().toISOString(),
          };
          db.notifications.push(notif);
        }
        await SignalRHubService.broadcastOrderStatusUpdate(order, previousStatus, 'PREPARING');
        await SignalRHubService.broadcastKitchenQueueUpdate();
      } else {
        // TODO: FUTURE LIVE TRACKING
        // Currently disabled for the MVP because the canteen
        // does not have sufficient staff to maintain real-time
        // preparation status.
        //
        // Re-enable when:
        // EnableLiveOrderTracking = true
        //
        // await SignalRHubService.broadcastOrderStatusUpdate(order, previousStatus, 'PREPARING');
      }

      return { success: true, order };
    });
  }

  /**
   * Transition an order to READY_FOR_PICKUP (by Staff or Admin)
   */
  public static async markReady(
    orderId: string,
    staffUser: { id: string; name: string; role: UserRole; collegeId?: string; canteenId?: string; scopeType?: string; allowedColleges?: string[]; allowedCanteens?: string[] }
  ): Promise<{ success: boolean; order?: Order; error?: { code: string; message: string } }> {
    return db.runInTransaction(async () => {
      const order = db.orders.find((o) => o.id === orderId);
      if (!order) {
        return { success: false, error: { code: 'ORDER_NOT_FOUND', message: 'Order not found.' } };
      }

      if ((staffUser as any).allowedColleges || (staffUser as any).scopeType) {
        if (!canUserAccessOrder(staffUser as AuthUserPayload, order)) {
          return {
            success: false,
            error: { code: 'FORBIDDEN', message: 'Unauthorized: Staff cannot mark orders ready for another canteen/college.' },
          };
        }
      }

      if (!this.canTransition(order.orderStatus, 'READY_FOR_PICKUP')) {
        return {
          success: false,
          error: {
            code: 'INVALID_STATE_TRANSITION',
            message: `Cannot change status from ${order.orderStatus} to READY_FOR_PICKUP.`,
          },
        };
      }

      const now = new Date();
      const readyAtISO = now.toISOString();
      const expiryMinutes = order.pickupExpiryMinutes || db.systemSettings.defaultPickupExpiryMinutes || 120;
      const pickupExpiryDate = new Date(now.getTime() + expiryMinutes * 60 * 1000);

      const previousStatus = order.orderStatus;
      order.orderStatus = 'READY_FOR_PICKUP';
      order.readyAt = readyAtISO;
      order.pickupExpiry = pickupExpiryDate.toISOString();
      order.updatedAt = readyAtISO;

      // Status history (always kept in database for audit and analytics)
      db.orderStatusHistory.push({
        id: `osh_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        orderId: order.id,
        fromStatus: previousStatus,
        toStatus: 'READY_FOR_PICKUP',
        changedByUserId: staffUser.id,
        changedByName: staffUser.name,
        note: `Order marked ready for pickup. Expiry set to ${pickupExpiryDate.toLocaleTimeString()}.`,
        timestamp: readyAtISO,
      });

      const liveTrackingEnabled = db.systemSettings.features?.enableLiveOrderTracking ?? false;
      if (liveTrackingEnabled) {
        // Send ORDER_READY notification and SignalR broadcast when live order tracking is enabled
        if (order.userId) {
          const notif = {
            id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
            userId: order.userId,
            title: `Token ${order.token} is Ready for Pickup! 🔔`,
            message: `Your food is hot and ready at the counter! Please show your digital token or QR code.`,
            type: 'ORDER_READY' as const,
            orderId: order.id,
            isRead: false,
            createdAt: readyAtISO,
          };
          db.notifications.push(notif);
        }
        await SignalRHubService.broadcastOrderStatusUpdate(order, previousStatus, 'READY_FOR_PICKUP');
        await SignalRHubService.broadcastKitchenQueueUpdate();
      } else {
        // TODO: FUTURE LIVE TRACKING
        // Currently disabled for the MVP because the canteen
        // does not have sufficient staff to maintain real-time
        // preparation status.
        //
        // Re-enable when:
        // EnableLiveOrderTracking = true
        //
        // await SignalRHubService.broadcastOrderStatusUpdate(order, previousStatus, 'READY_FOR_PICKUP');
      }

      return { success: true, order };
    });
  }

  /**
   * Transition an order to CLAIMED (Atomic Double-Claim Protection)
   */
  public static async claimOrder(
    orderId: string,
    staffUser: { id: string; name: string; role: UserRole; collegeId?: string; canteenId?: string; scopeType?: string; allowedColleges?: string[]; allowedCanteens?: string[] },
    counterId: string = 'Counter-1'
  ): Promise<{ success: boolean; order?: Order; error?: { code: string; message: string; claimedAt?: string; claimedByName?: string } }> {
    return db.runInTransaction(async () => {
      const order = db.orders.find((o) => o.id === orderId);
      if (!order) {
        return { success: false, error: { code: 'ORDER_NOT_FOUND', message: 'Order not found.' } };
      }

      // Strict Multi-Tenant Isolation Check
      if ((staffUser as any).allowedColleges || (staffUser as any).scopeType) {
        if (!canUserAccessOrder(staffUser as AuthUserPayload, order)) {
          return {
            success: false,
            error: { code: 'FORBIDDEN', message: 'Unauthorized: Staff cannot claim orders belonging to another canteen/college.' },
          };
        }
      }

      // Check double-claim
      if (order.orderStatus === 'CLAIMED') {
        return {
          success: false,
          error: {
            code: 'TOKEN_ALREADY_CLAIMED',
            message: `Order ${order.token} has already been claimed on ${new Date(order.claimedAt || '').toLocaleTimeString()} by ${order.claimedByName || 'Staff'}.`,
            claimedAt: order.claimedAt || undefined,
            claimedByName: order.claimedByName || undefined,
          },
        };
      }

      // Check expired
      if (order.orderStatus === 'EXPIRED') {
        return {
          success: false,
          error: {
            code: 'ORDER_EXPIRED',
            message: `Order ${order.token} has expired and cannot be collected.`,
          },
        };
      }

      // Check payment status first
      if (order.paymentStatus !== 'SUCCESS' || order.orderStatus === 'PAYMENT_PENDING') {
        return {
          success: false,
          error: {
            code: 'PAYMENT_NOT_CONFIRMED',
            message: 'Cannot claim order: payment is not completed.',
          },
        };
      }

      // Check status ready
      const liveTrackingEnabled = db.systemSettings.features?.enableLiveOrderTracking ?? false;
      if (liveTrackingEnabled && order.orderStatus !== 'READY_FOR_PICKUP') {
        return {
          success: false,
          error: {
            code: 'ORDER_NOT_READY',
            message: `Order ${order.token} is currently in "${order.orderStatus}" status (not ready for pickup yet).`,
          },
        };
      }
      if (!liveTrackingEnabled && !['PLACED', 'PREPARING', 'READY_FOR_PICKUP'].includes(order.orderStatus)) {
        return {
          success: false,
          error: {
            code: 'INVALID_STATE_TRANSITION',
            message: `Cannot claim order with status "${order.orderStatus}".`,
          },
        };
      }

      // Mark claimed atomically
      const nowISO = new Date().toISOString();
      const previousStatus = order.orderStatus;
      order.orderStatus = 'CLAIMED';
      order.claimedAt = nowISO;
      order.claimedBy = staffUser.id;
      order.claimedByName = staffUser.name;
      order.counterId = counterId;
      order.updatedAt = nowISO;

      // Status history
      db.orderStatusHistory.push({
        id: `osh_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        orderId: order.id,
        fromStatus: previousStatus,
        toStatus: 'CLAIMED',
        changedByUserId: staffUser.id,
        changedByName: staffUser.name,
        note: `Food collected at ${counterId}. Verified and claimed.`,
        timestamp: nowISO,
      });

      // Record Audit Log
      db.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        userId: staffUser.id,
        userName: staffUser.name,
        userRole: staffUser.role,
        action: 'ORDER_CLAIMED',
        entity: 'Order',
        entityId: order.id,
        metadata: {
          token: order.token,
          counterId,
          total: order.total,
        },
        timestamp: nowISO,
      });

      // Notify student (if registered user)
      if (order.userId) {
        db.notifications.push({
          id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          userId: order.userId,
          title: `Order ${order.token} Collected ✓`,
          message: `Enjoy your meal! Your order has been successfully claimed at the counter.`,
          type: 'ORDER_CLAIMED',
          orderId: order.id,
          isRead: false,
          createdAt: nowISO,
        });
      }

      return { success: true, order };
    });
  }

  private static async disposeEodTokensInternal(options?: {
    forceSameDay?: boolean;
    canteenId?: string;
    collegeId?: string;
    triggeredBy?: { id: string; name: string; role: UserRole };
  }): Promise<{
    disposedCount: number;
    releasedStockUnits: number;
    businessDate: string;
    disposedOrderIds: string[];
    disposedTokens: string[];
    skippedDisabled?: boolean;
  }> {
    const simNow = TimeService.getCurrentDate();
    const defaultBusinessDate = TimeService.getBusinessDate(simNow);

    if (!options?.forceSameDay && db.systemSettings.autoExpireUnclaimed === false) {
      return {
        disposedCount: 0,
        releasedStockUnits: 0,
        businessDate: defaultBusinessDate,
        disposedOrderIds: [],
        disposedTokens: [],
        skippedDisabled: true,
      };
    }

    const nowISO = new Date().toISOString();
    const actorUserId = options?.triggeredBy?.id || 'SYSTEM';
    const actorName = options?.triggeredBy?.name || 'EOD Token Disposal Worker';
    const actorRole: UserRole = options?.triggeredBy?.role || 'ADMIN';
    const liveTrackingEnabled = db.systemSettings.features?.enableLiveOrderTracking ?? false;

    const disposedOrderIds: string[] = [];
    const disposedTokens: string[] = [];
    let releasedStockUnits = 0;

    for (const order of db.orders) {
      if (['CLAIMED', 'EXPIRED', 'CANCELLED'].includes(order.orderStatus)) {
        continue;
      }

      const targetCanteenId = order.canteenId || db.canteens[0]?.id || 'can_main';
      if (options?.canteenId && targetCanteenId !== options.canteenId) {
        continue;
      }
      if (options?.collegeId && order.collegeId && order.collegeId !== options.collegeId) {
        continue;
      }

      const canteenSettings = db.getCanteenSettings(targetCanteenId);
      const canteen = db.canteens.find((c) => c.id === targetCanteenId);
      const timezone = canteenSettings?.timezone || db.systemSettings.operatingTimezone || 'Asia/Kolkata';
      const closingTime = canteenSettings?.closingTime || canteen?.closeTime || db.systemSettings.canteenCloseTime || '17:30';

      const currentBusinessDate = TimeService.getBusinessDate(simNow, timezone);
      const orderBusinessDate =
        order.businessDate || TimeService.getBusinessDate(new Date(order.createdAt), timezone);

      const { totalSeconds: currentSeconds } = TimeService.getCurrentHoursAndMinutes(simNow, timezone);
      const closeSeconds = TimeService.parseTimeToSeconds(closingTime);

      const isPastBusinessDate = orderBusinessDate < currentBusinessDate;
      const isSameDayAtOrPastClose =
        orderBusinessDate === currentBusinessDate && currentSeconds >= closeSeconds;

      const shouldDispose =
        isPastBusinessDate ||
        (options?.forceSameDay
          ? orderBusinessDate <= currentBusinessDate
          : isSameDayAtOrPastClose);

      if (!shouldDispose) {
        continue;
      }

      const previousStatus = order.orderStatus;
      const reasonCode = isPastBusinessDate
        ? 'PRIOR_DAY_ROLLOVER'
        : options?.forceSameDay
          ? 'MANUAL_EOD_DISPOSAL'
          : 'END_OF_DAY_CLOSING';
      const disposalNote = isPastBusinessDate
        ? `Token auto-disposed after previous business day (${orderBusinessDate}) EOD rollover.`
        : options?.forceSameDay
          ? `Token disposed during manual End-of-Day closeout by ${actorName}.`
          : `Token auto-disposed at End of Day closing (${closingTime}).`;

      order.orderStatus = 'EXPIRED';
      order.cancelReason = disposalNote;
      order.updatedAt = nowISO;

      if (previousStatus === 'PAYMENT_PENDING') {
        order.paymentStatus = 'EXPIRED';
        if (order.paymentId) {
          const payment = db.payments.find((p) => p.id === order.paymentId);
          if (payment && payment.status === 'PENDING') {
            payment.status = 'EXPIRED';
          }
        }
        const orderItems = db.orderItems.filter((oi) => oi.orderId === order.id);
        if (orderItems.length > 0) {
          releasedStockUnits += InventoryService.releaseReservationSync(
            orderItems.map((it) => ({ menuItemId: it.menuItemId, quantity: it.quantity })),
            `EOD unpaid token reservation released (${order.orderNumber})`,
            order.canteenId
          );
        }
      }

      disposedOrderIds.push(order.id);
      disposedTokens.push(order.token || order.orderNumber);

      db.orderStatusHistory.push({
        id: `osh_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        collegeId: order.collegeId,
        canteenId: targetCanteenId,
        orderId: order.id,
        fromStatus: previousStatus,
        toStatus: 'EXPIRED',
        changedByUserId: actorUserId,
        changedByName: actorName,
        note: disposalNote,
        timestamp: nowISO,
      });

      db.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        collegeId: order.collegeId,
        canteenId: targetCanteenId,
        userId: actorUserId,
        userName: actorName,
        userRole: actorRole,
        action: 'TOKEN_EOD_AUTO_DISPOSED',
        entity: 'Order',
        entityId: order.id,
        metadata: {
          token: order.token || null,
          orderNumber: order.orderNumber,
          orderSource: order.orderSource || 'ONLINE_APP',
          businessDate: orderBusinessDate,
          previousStatus,
          closingTime,
          reason: reasonCode,
        },
        timestamp: nowISO,
      });

      if (order.userId) {
        db.notifications.push({
          id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          collegeId: order.collegeId,
          canteenId: targetCanteenId,
          userId: order.userId,
          title: `Token ${order.token || order.orderNumber} Disposed (EOD)`,
          message:
            previousStatus === 'PAYMENT_PENDING'
              ? `Your unpaid order ${order.orderNumber} expired at End of Day closing (${closingTime}).`
              : `Your uncollected token ${order.token || order.orderNumber} was automatically disposed at End of Day closing (${closingTime}).`,
          type: 'ORDER_EXPIRED',
          orderId: order.id,
          isRead: false,
          createdAt: nowISO,
        });
      }

      if (liveTrackingEnabled) {
        await SignalRHubService.broadcastOrderStatusUpdate(order, previousStatus, 'EXPIRED');
      }
    }

    if (disposedOrderIds.length > 0 && liveTrackingEnabled) {
      await SignalRHubService.broadcastKitchenQueueUpdate();
    }

    return {
      disposedCount: disposedOrderIds.length,
      releasedStockUnits,
      businessDate: defaultBusinessDate,
      disposedOrderIds,
      disposedTokens,
    };
  }

  /**
   * Explicitly disposes active/uncollected EOD tokens (either scheduled or manual closeout).
   */
  public static async disposeEodTokens(options?: {
    forceSameDay?: boolean;
    canteenId?: string;
    collegeId?: string;
    triggeredBy?: { id: string; name: string; role: UserRole };
  }) {
    return db.runInTransaction(async () => this.disposeEodTokensInternal(options));
  }

  /**
   * Checks for and marks expired orders (unpaid payment-pending, uncollected ready orders, and EOD tokens)
   */
  public static async evaluateAndExpireOrders(): Promise<number> {
    return db.runInTransaction(async () => {
      const now = new Date();
      let expiredCount = 0;

      for (const order of db.orders) {
        // Case 1: Unpaid Pay-at-Counter orders that exceeded the payment deadline
        if (order.orderStatus === 'PAYMENT_PENDING' && order.paymentExpiresAt) {
          const paymentExpiry = new Date(order.paymentExpiresAt);
          if (now.getTime() > paymentExpiry.getTime()) {
            order.orderStatus = 'EXPIRED';
            order.paymentStatus = 'EXPIRED';
            order.updatedAt = now.toISOString();
            expiredCount++;

            // Update associated payment record
            if (order.paymentId) {
              const payment = db.payments.find((p) => p.id === order.paymentId);
              if (payment && payment.status === 'PENDING') {
                payment.status = 'EXPIRED';
              }
            }

            // Release reserved inventory back to available
            const orderItems = db.orderItems.filter((oi) => oi.orderId === order.id);
            InventoryService.releaseReservationSync(
              orderItems.map((it) => ({ menuItemId: it.menuItemId, quantity: it.quantity })),
              `Unpaid payment reservation expired (${order.orderNumber})`,
              order.canteenId
            );

            db.orderStatusHistory.push({
              id: `osh_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
              orderId: order.id,
              fromStatus: 'PAYMENT_PENDING',
              toStatus: 'EXPIRED',
              changedByUserId: 'system',
              changedByName: 'Payment Expiration Worker',
              note: 'Pay-at-counter payment window (10 mins) elapsed without payment. Order cancelled and inventory released.',
              timestamp: now.toISOString(),
            });

            db.auditLogs.unshift({
              id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
              userId: 'SYSTEM',
              userName: 'Payment Expiration Worker',
              userRole: 'ADMIN',
              action: 'ORDER_EXPIRED',
              entity: 'Order',
              entityId: order.id,
              metadata: {
                orderNumber: order.orderNumber,
                reason: 'Unpaid counter payment expired',
                total: order.total,
              },
              timestamp: now.toISOString(),
            });

            if (order.userId) {
              db.notifications.push({
                id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
                userId: order.userId,
                title: `Order ${order.orderNumber} Expired (Unpaid)`,
                message: `Your Pay-at-Counter order ${order.orderNumber} was not completed within 10 minutes and has been cancelled.`,
                type: 'ORDER_EXPIRED',
                orderId: order.id,
                isRead: false,
                createdAt: now.toISOString(),
              });
            }
          }
        }

        // Case 2: Food ready for pickup that exceeded the pickup window
        if (order.orderStatus === 'READY_FOR_PICKUP' && order.pickupExpiry) {
          const expiryTime = new Date(order.pickupExpiry);
          if (now.getTime() > expiryTime.getTime()) {
            order.orderStatus = 'EXPIRED';
            order.updatedAt = now.toISOString();
            expiredCount++;

            db.orderStatusHistory.push({
              id: `osh_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
              orderId: order.id,
              fromStatus: 'READY_FOR_PICKUP',
              toStatus: 'EXPIRED',
              changedByUserId: 'system',
              changedByName: 'System Background Worker',
              note: 'Pickup window elapsed. Order marked as expired.',
              timestamp: now.toISOString(),
            });

            if (order.userId) {
              db.notifications.push({
                id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
                userId: order.userId,
                title: `Order ${order.token} Expired`,
                message: `Your ready order exceeded the maximum pickup window and has expired.`,
                type: 'ORDER_EXPIRED',
                orderId: order.id,
                isRead: false,
                createdAt: now.toISOString(),
              });
            }
          }
        }
      }

      // Case 3: Automatic End-of-Day (EOD) token disposal
      const eodResult = await this.disposeEodTokensInternal();
      expiredCount += eodResult.disposedCount;

      return expiredCount;
    });
  }

  /**
   * Cancel an order by Staff or Admin (e.g. ingredient shortage, kitchen burnt batch, requested cancellation)
   * Restores stock and marks payment REFUNDED / CANCELLED
   */
  public static async cancelOrderByStaff(
    orderId: string,
    staffUser: { id: string; name: string; role: UserRole; collegeId?: string; canteenId?: string; scopeType?: string; allowedColleges?: string[]; allowedCanteens?: string[] },
    reason: string = 'Staff / Kitchen cancellation'
  ): Promise<{ success: boolean; order?: Order; error?: { code: string; message: string } }> {
    return db.runInTransaction(async () => {
      const order = db.orders.find((o) => o.id === orderId);
      if (!order) {
        return { success: false, error: { code: 'ORDER_NOT_FOUND', message: 'Order not found.' } };
      }

      // Strict Multi-Tenant Isolation Check
      if ((staffUser as any).allowedColleges || (staffUser as any).scopeType) {
        if (!canUserAccessOrder(staffUser as AuthUserPayload, order)) {
          return {
            success: false,
            error: { code: 'FORBIDDEN', message: 'Unauthorized: Staff cannot cancel orders belonging to another canteen/college.' },
          };
        }
      }

      if (['CLAIMED', 'EXPIRED'].includes(order.orderStatus)) {
        return {
          success: false,
          error: {
            code: 'CANNOT_CANCEL',
            message: `Cannot cancel an order that has already been ${order.orderStatus.toLowerCase()}.`,
          },
        };
      }

      const nowISO = new Date().toISOString();
      const previousStatus = order.orderStatus;
      order.orderStatus = 'CANCELLED';
      order.cancelledAt = nowISO;
      order.updatedAt = nowISO;

      // Update payment record to REFUNDED if paid, or CANCELLED if pending
      if (order.paymentId) {
        const payment = db.payments.find((p) => p.id === order.paymentId);
        if (payment) {
          payment.status = payment.status === 'SUCCESS' ? 'REFUNDED' : 'CANCELLED';
          (payment as any).refundedAt = payment.status === 'REFUNDED' ? nowISO : undefined;
          (payment as any).refundedByName = staffUser.name;
        }
      }
      order.paymentStatus = order.paymentStatus === 'SUCCESS' ? 'REFUNDED' : 'CANCELLED';

      // Restore inventory
      const orderItems = db.orderItems.filter((oi) => oi.orderId === order.id);
      for (const item of orderItems) {
        const menuItem = db.menuItems.find((m) => m.id === item.menuItemId);
        if (menuItem) {
          if (previousStatus === 'PAYMENT_PENDING') {
            menuItem.reservedQuantity = Math.max(0, menuItem.reservedQuantity - item.quantity);
            menuItem.availableQuantity += item.quantity;
          } else {
            // Already finalized/sold
            menuItem.soldQuantity = Math.max(0, menuItem.soldQuantity - item.quantity);
            menuItem.availableQuantity += item.quantity;
          }
          menuItem.isAvailable = menuItem.availableQuantity > 0;
          menuItem.updatedAt = nowISO;
        }
      }

      // Record status history
      db.orderStatusHistory.push({
        id: `osh_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        orderId: order.id,
        fromStatus: previousStatus,
        toStatus: 'CANCELLED',
        changedByUserId: staffUser.id,
        changedByName: staffUser.name,
        note: `Cancelled by ${staffUser.name} (${staffUser.role}). Reason: ${reason}`,
        timestamp: nowISO,
      });

      // Record Audit Log
      db.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        userId: staffUser.id,
        userName: staffUser.name,
        userRole: staffUser.role,
        action: 'ORDER_CANCELLED_BY_STAFF',
        entity: 'Order',
        entityId: order.id,
        metadata: {
          token: order.token || 'N/A',
          orderNumber: order.orderNumber,
          reason,
          refundIssued: order.paymentStatus === 'REFUNDED',
          refundAmount: order.total,
        },
        timestamp: nowISO,
      });

      // Send immediate notification to student (if registered user)
      if (order.userId) {
        db.notifications.push({
          id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          userId: order.userId,
          title: `Order ${order.token || order.orderNumber} Cancelled`,
          message: `Your order was cancelled by the canteen staff (${reason}). ${order.paymentStatus === 'REFUNDED' ? `A full refund of ₹${order.total} has been initiated.` : ''}`,
          type: 'SYSTEM',
          orderId: order.id,
          isRead: false,
          createdAt: nowISO,
        });
      }

      await db.save();
      return { success: true, order };
    });
  }

  /**
   * Undo/Revert a Claimed Order back to READY_FOR_PICKUP (if staff clicked claim by accident)
   */
  public static async undoClaimOrder(
    orderId: string,
    staffUser: { id: string; name: string; role: UserRole; collegeId?: string; canteenId?: string; scopeType?: string; allowedColleges?: string[]; allowedCanteens?: string[] }
  ): Promise<{ success: boolean; order?: Order; error?: { code: string; message: string } }> {
    return db.runInTransaction(async () => {
      const order = db.orders.find((o) => o.id === orderId);
      if (!order) {
        return { success: false, error: { code: 'ORDER_NOT_FOUND', message: 'Order not found.' } };
      }

      // Strict Multi-Tenant Isolation Check
      if ((staffUser as any).allowedColleges || (staffUser as any).scopeType) {
        if (!canUserAccessOrder(staffUser as AuthUserPayload, order)) {
          return {
            success: false,
            error: { code: 'FORBIDDEN', message: 'Unauthorized: Staff cannot revert orders belonging to another canteen/college.' },
          };
        }
      }

      if (order.orderStatus !== 'CLAIMED') {
        return {
          success: false,
          error: {
            code: 'NOT_CLAIMED',
            message: `Order is in status ${order.orderStatus}, cannot undo claim.`,
          },
        };
      }

      const nowISO = new Date().toISOString();
      order.orderStatus = 'READY_FOR_PICKUP';
      order.claimedAt = null;
      order.claimedBy = null;
      order.claimedByName = null;
      order.updatedAt = nowISO;

      // Status history
      db.orderStatusHistory.push({
        id: `osh_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        orderId: order.id,
        fromStatus: 'CLAIMED',
        toStatus: 'READY_FOR_PICKUP',
        changedByUserId: staffUser.id,
        changedByName: staffUser.name,
        note: `Claim reverted back to Ready for Pickup by ${staffUser.name}.`,
        timestamp: nowISO,
      });

      // Audit Log
      db.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        userId: staffUser.id,
        userName: staffUser.name,
        userRole: staffUser.role,
        action: 'ORDER_CLAIM_REVERTED',
        entity: 'Order',
        entityId: order.id,
        metadata: { token: order.token },
        timestamp: nowISO,
      });

      await db.save();
      return { success: true, order };
    });
  }

  /**
   * Send delay notice from Kitchen to student
   */
  public static async notifyOrderDelay(
    orderId: string,
    staffUser: { id: string; name: string; role: UserRole; collegeId?: string; canteenId?: string; scopeType?: string; allowedColleges?: string[]; allowedCanteens?: string[] },
    delayMinutes: number,
    customNote?: string
  ): Promise<{ success: boolean; message: string }> {
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) {
      return { success: false, message: 'Order not found' };
    }

    if ((staffUser as any).allowedColleges || (staffUser as any).scopeType) {
      if (!canUserAccessOrder(staffUser as AuthUserPayload, order)) {
        return { success: false, message: 'Unauthorized: Staff cannot notify delay for another canteen/college order.' };
      }
    }

    const nowISO = new Date().toISOString();
    const noteText = customNote || `Kitchen is preparing fresh batches. Estimated +${delayMinutes} mins delay.`;

    if (order.userId) {
      db.notifications.push({
        id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        userId: order.userId,
        title: `⏳ Kitchen Notice for Token ${order.token || order.orderNumber}`,
        message: `${noteText} Thank you for your patience!`,
        type: 'SYSTEM',
        orderId: order.id,
        isRead: false,
        createdAt: nowISO,
      });
    }

    db.auditLogs.unshift({
      id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      userId: staffUser.id,
      userName: staffUser.name,
      userRole: staffUser.role,
      action: 'KITCHEN_DELAY_NOTIFIED',
      entity: 'Order',
      entityId: order.id,
      metadata: { token: order.token, delayMinutes, note: noteText },
      timestamp: nowISO,
    });

    await db.save();
    return { success: true, message: `Delay notification sent to student.` };
  }
}
