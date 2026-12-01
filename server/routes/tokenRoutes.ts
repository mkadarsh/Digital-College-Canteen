import { Router, Response } from 'express';
import { db } from '../database/db';
import { authenticate, requireRole, requirePermission, AuthenticatedRequest, canUserAccessOrder, generateSecureToken } from '../middleware/auth';
import { QRService } from '../services/qrService';
import { OrderStateMachine } from '../services/stateMachine';
import { TimeService } from '../services/timeService';

export const tokenRouter = Router();

// POST /api/tokens/verify (For Staff, Sub Admin, Outlet Admin, and Main Admin to verify QR or manual token)
tokenRouter.post('/verify', authenticate, requireRole('STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN'), requirePermission('VERIFY_TOKENS'), async (req: AuthenticatedRequest, res: Response) => {
  const { qrPayload, token: manualToken } = req.body;

  let targetOrderId: string | null = null;
  let verificationMethod = 'MANUAL';

  if (qrPayload) {
    verificationMethod = 'QR_SCAN';
    const verifyResult = QRService.verifyQRPayload(qrPayload);
    if (!verifyResult.valid || !verifyResult.payload) {
      const trimmed = String(qrPayload).trim();
      // If it looks like a plain token (not JSON), attempt manual token lookup
      if (!trimmed.startsWith('{') && trimmed.length <= 40) {
        // Fall back to manual token matching
        const cleanToken = trimmed.toUpperCase();
        const cleanAlphanumeric = cleanToken.replace(/[^A-Z0-9]/g, '');
        const numericPart = parseInt(cleanToken.replace(/[^0-9]/g, ''), 10);
        const today = TimeService.getBusinessDate();
        const findOrder = (orders: typeof db.orders) => orders.find((o) => {
          if (o.token.toUpperCase() === cleanToken) return true;
          if (o.token.replace(/[^A-Z0-9]/g, '').toUpperCase() === cleanAlphanumeric) return true;
          if (cleanToken === String(o.tokenNumber).padStart(3, '0')) return true;
          if (!isNaN(numericPart) && o.tokenNumber === numericPart && cleanToken.length <= 3) return true;
          return false;
        });

        const todayOrders = db.orders.filter((o) => o.businessDate === today);
        const matchingOrder = findOrder(todayOrders) || findOrder(db.orders);
        if (matchingOrder) {
          targetOrderId = matchingOrder.id;
        } else {
          return res.status(400).json({
            success: false,
            code: 'INVALID_QR',
            message: 'Invalid or unrecognized QR token.',
          });
        }
      } else {
        return res.status(400).json({
          success: false,
          code: 'INVALID_QR',
          message: 'Invalid or tampered QR code. Cryptographic signature check failed.',
        });
      }
    } else {
      const payload = verifyResult.payload;

      // Cross-College Protection: If QR belongs to different college than staff, reject (treating legacy col_main alias as primary CETKR college)
      const primaryCollegeId = db.colleges[0]?.id || 'col_cetkr';
      const normalizedPayloadCollegeId = payload.collegeId === 'col_main' ? primaryCollegeId : payload.collegeId;
      if (req.user?.collegeId && normalizedPayloadCollegeId && req.user.collegeId !== normalizedPayloadCollegeId) {
        return res.status(403).json({
          success: false,
          code: 'INVALID_ORDER_FOR_THIS_CANTEEN',
          message: 'INVALID ORDER FOR THIS CANTEEN',
        });
      }

      // Cross-Canteen Protection: If QR belongs to different canteen than staff's assigned canteen, reject
      const userOutletId = req.user?.foodOutletId || req.user?.canteenId;
      const qrOutletId = payload.foodOutletId || payload.canteenId;
      const isMainAdmin = req.user?.role === 'MAIN_ADMIN' || req.user?.role === 'ADMIN';

      if (!isMainAdmin && userOutletId && qrOutletId && userOutletId !== qrOutletId) {
        db.auditLogs.push({
          id: `log_cross_scan_${Date.now()}_${generateSecureToken(4)}`,
          userId: req.user!.id,
          userName: req.user!.name,
          userRole: req.user!.role,
          action: 'CROSS_OUTLET_SCAN_ATTEMPT',
          entity: 'Order',
          entityId: payload.orderId,
          foodOutletId: userOutletId,
          metadata: {
            attemptedOutletId: userOutletId,
            orderOutletId: qrOutletId,
            token: payload.token,
            note: 'QR scan rejected at foreign outlet',
          },
          timestamp: new Date().toISOString(),
        });
        db.save().catch(() => {});

        return res.status(403).json({
          success: false,
          code: 'INVALID_ORDER_FOR_THIS_CANTEEN',
          message: 'INVALID ORDER FOR THIS CANTEEN',
        });
      }

      targetOrderId = payload.orderId;
    }
  } else if (manualToken) {
    const cleanToken = String(manualToken).trim().toUpperCase();
    const cleanAlphanumeric = cleanToken.replace(/[^A-Z0-9]/g, '');
    const numericPart = parseInt(cleanToken.replace(/[^0-9]/g, ''), 10);
    const today = TimeService.getBusinessDate();

    // Search matching token for today prioritized, then recent
    const findOrder = (orders: typeof db.orders) => orders.find((o) => {
      if (o.token.toUpperCase() === cleanToken) return true;
      if (o.token.replace(/[^A-Z0-9]/g, '').toUpperCase() === cleanAlphanumeric) return true;
      if (cleanToken === String(o.tokenNumber).padStart(3, '0')) return true;
      if (!isNaN(numericPart) && o.tokenNumber === numericPart && cleanToken.length <= 3) return true;
      return false;
    });

    const todayOrders = db.orders.filter((o) => o.businessDate === today);
    const matchingOrder = findOrder(todayOrders) || findOrder(db.orders);

    if (!matchingOrder) {
      return res.status(404).json({
        success: false,
        code: 'TOKEN_NOT_FOUND',
        message: `Token "${cleanToken}" not found in today's active orders.`,
      });
    }
    targetOrderId = matchingOrder.id;
  } else {
    return res.status(400).json({
      success: false,
      code: 'INVALID_REQUEST',
      message: 'Either QR payload or Token number must be provided.',
    });
  }

  const order = db.orders.find((o) => o.id === targetOrderId);
  if (!order) {
    return res.status(404).json({
      success: false,
      code: 'ORDER_NOT_FOUND',
      message: 'Order associated with this token was not found.',
    });
  }

  // Strict Tenant Isolation Verification
  if (!canUserAccessOrder(req.user!, order)) {
    db.auditLogs.push({
      id: `log_cross_scan_${Date.now()}_${generateSecureToken(4)}`,
      userId: req.user!.id,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'CROSS_OUTLET_SCAN_ATTEMPT',
      entity: 'Order',
      entityId: order.id,
      foodOutletId: req.user!.foodOutletId || req.user!.canteenId || null,
      metadata: {
        attemptedOutletId: req.user!.foodOutletId || req.user!.canteenId,
        orderOutletId: order.canteenId,
        token: order.token,
      },
      timestamp: new Date().toISOString(),
    });
    db.save().catch(() => {});

    return res.status(403).json({
      success: false,
      code: 'INVALID_ORDER_FOR_THIS_CANTEEN',
      message: 'INVALID ORDER FOR THIS CANTEEN',
    });
  }

  // Check business date
  const today = TimeService.getBusinessDate();
  const isDateMismatch = order.businessDate !== today;

  // Check payment status
  if (order.paymentStatus !== 'SUCCESS') {
    return res.status(400).json({
      success: false,
      code: 'PAYMENT_NOT_CONFIRMED',
      message: `Payment status is "${order.paymentStatus}". Cannot dispense items for unpaid order.`,
      order,
    });
  }

  // Fetch items
  const items = db.orderItems.filter((it) => it.orderId === order.id);

  // Check state: ALREADY_CLAIMED, EXPIRED, NOT_READY, VALID
  if (order.orderStatus === 'CLAIMED') {
    return res.status(200).json({
      success: false,
      code: 'TOKEN_ALREADY_CLAIMED',
      statusType: 'ALREADY_CLAIMED',
      message: `Token ${order.token} was ALREADY CLAIMED at ${new Date(order.claimedAt || '').toLocaleTimeString()} by ${order.claimedByName || 'Staff'}.`,
      data: {
        order,
        items,
        verificationMethod,
        isDateMismatch,
      },
    });
  }

  if (order.orderStatus === 'EXPIRED') {
    return res.status(200).json({
      success: false,
      code: 'ORDER_EXPIRED',
      statusType: 'ORDER_EXPIRED',
      message: `Order ${order.token} has expired and cannot be collected.`,
      data: {
        order,
        items,
        verificationMethod,
      },
    });
  }

  const liveTrackingEnabled = db.systemSettings.features?.enableLiveOrderTracking ?? false;
  if (liveTrackingEnabled && (order.orderStatus === 'PLACED' || order.orderStatus === 'PREPARING')) {
    // TODO: FUTURE LIVE TRACKING
    // When live tracking is enabled, orders must be marked READY_FOR_PICKUP by kitchen before counter pickup.
    return res.status(200).json({
      success: false,
      code: 'ORDER_NOT_READY',
      statusType: 'ORDER_NOT_READY',
      message: `Order ${order.token} is currently "${order.orderStatus}". It is not marked ready yet.`,
      data: {
        order,
        items,
        verificationMethod,
      },
    });
  }

  if (order.orderStatus === 'CANCELLED') {
    return res.status(200).json({
      success: false,
      code: 'ORDER_CANCELLED',
      statusType: 'ORDER_CANCELLED',
      message: `Order ${order.token} was cancelled and refunded.`,
      data: {
        order,
        items,
      },
    });
  }

  // Order is READY_FOR_PICKUP -> VALID ORDER
  return res.status(200).json({
    success: true,
    code: 'VALID_ORDER',
    statusType: 'VALID_ORDER',
    message: `Valid order verified! Token ${order.token} is ready for pickup.`,
    data: {
      order,
      items,
      verificationMethod,
      isDateMismatch,
    },
  });
});

// POST /api/tokens/:id/claim (Atomic claim button)
tokenRouter.post('/:id/claim', authenticate, requireRole('STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN'), requirePermission('VERIFY_TOKENS'), async (req: AuthenticatedRequest, res: Response) => {
  const staff = req.user!;
  const { id } = req.params;
  const { counterId } = req.body;

  const result = await OrderStateMachine.claimOrder(id, staff, counterId || 'Counter-1');

  if (!result.success) {
    return res.status(400).json({
      success: false,
      code: result.error?.code || 'CLAIM_FAILED',
      message: result.error?.message || 'Failed to claim order.',
      claimedAt: result.error?.claimedAt,
      claimedByName: result.error?.claimedByName,
    });
  }

  return res.json({
    success: true,
    data: result.order,
    message: `Order ${result.order?.token} successfully claimed at ${counterId || 'Counter-1'}.`,
  });
});
