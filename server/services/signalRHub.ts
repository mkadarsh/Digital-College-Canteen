import { db } from '../database/db';
import { Order, OrderStatus, Notification } from '../types';

/**
 * SignalR Hub Message Payload Contract
 */
export interface OrderStatusChangedEvent {
  orderId: string;
  orderNumber: string;
  token: string;
  userId: string | null;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export interface KitchenQueueUpdatedEvent {
  totalActive: number;
  newOrdersCount: number;
  preparingOrdersCount: number;
  readyOrdersCount: number;
  timestamp: string;
}

/**
 * SignalR Hub Service
 * 
 * Provides real-time websocket broadcasting to connected student and staff clients.
 * In MVP mode, live status broadcasting is disabled via the EnableLiveOrderTracking feature flag.
 */
export class SignalRHubService {
  /**
   * Broadcasts order status transition to the specific student's client device.
   */
  public static async broadcastOrderStatusUpdate(
    order: Order,
    fromStatus: OrderStatus | null,
    toStatus: OrderStatus
  ): Promise<boolean> {
    const liveTrackingEnabled = db.systemSettings.features?.enableLiveOrderTracking ?? false;

    if (!liveTrackingEnabled) {
      // TODO: FUTURE LIVE TRACKING
      // Currently disabled for the MVP because the canteen
      // does not have sufficient staff to maintain real-time
      // preparation status.
      //
      // Re-enable when:
      // EnableLiveOrderTracking = true
      //
      // SignalR broadcast call:
      // await hubContext.Clients.User(order.userId).SendAsync('ReceiveOrderStatusUpdate', payload);
      return false;
    }

    // FUTURE IMPLEMENTATION (When EnableLiveOrderTracking = true)
    const eventPayload: OrderStatusChangedEvent = {
      orderId: order.id,
      orderNumber: order.orderNumber,
      token: order.token,
      userId: order.userId,
      fromStatus,
      toStatus,
      timestamp: new Date().toISOString(),
      metadata: {
        total: order.total,
        pickupExpiry: order.pickupExpiry,
      },
    };

    console.log(`[SignalR Hub] Broadcasted OrderStatusUpdate to User (${order.userId}):`, eventPayload);
    return true;
  }

  /**
   * Broadcasts kitchen production queue metrics to staff kitchen terminals.
   */
  public static async broadcastKitchenQueueUpdate(): Promise<boolean> {
    const liveTrackingEnabled = db.systemSettings.features?.enableLiveOrderTracking ?? false;

    if (!liveTrackingEnabled) {
      // TODO: FUTURE LIVE TRACKING
      // Currently disabled for the MVP because the canteen
      // does not have sufficient staff to maintain real-time
      // preparation status.
      //
      // Re-enable when:
      // EnableLiveOrderTracking = true
      return false;
    }

    const newOrdersCount = db.orders.filter((o) => o.orderStatus === 'PLACED' && o.paymentStatus === 'SUCCESS').length;
    const preparingOrdersCount = db.orders.filter((o) => o.orderStatus === 'PREPARING' && o.paymentStatus === 'SUCCESS').length;
    const readyOrdersCount = db.orders.filter((o) => o.orderStatus === 'READY_FOR_PICKUP' && o.paymentStatus === 'SUCCESS').length;

    const eventPayload: KitchenQueueUpdatedEvent = {
      totalActive: newOrdersCount + preparingOrdersCount + readyOrdersCount,
      newOrdersCount,
      preparingOrdersCount,
      readyOrdersCount,
      timestamp: new Date().toISOString(),
    };

    console.log('[SignalR Hub] Broadcasted KitchenQueueUpdate to Staff Group:', eventPayload);
    return true;
  }

  /**
   * Dispatches direct notification to student client.
   */
  public static async sendStudentLiveNotification(notification: Notification): Promise<boolean> {
    const liveTrackingEnabled = db.systemSettings.features?.enableLiveOrderTracking ?? false;

    // In MVP, only send completion (ORDER_CLAIMED) or expiration (ORDER_EXPIRED) notifications.
    // Live intermediate preparation notifications (ORDER_PREPARING, ORDER_READY) are disabled.
    if (!liveTrackingEnabled && (notification.type === 'ORDER_PREPARING' || notification.type === 'ORDER_READY')) {
      // TODO: FUTURE LIVE TRACKING
      // Currently disabled for the MVP because the canteen
      // does not have sufficient staff to maintain real-time
      // preparation status.
      //
      // Re-enable when:
      // EnableLiveOrderTracking = true
      return false;
    }

    console.log(`[SignalR Hub] Dispatched notification (${notification.type}) to User (${notification.userId})`);
    return true;
  }
}
