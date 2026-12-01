import { CanteenStatus, Category, MenuItem } from '../types';

export interface PosOrderRequestPayload {
  items: { menuItemId: string; quantity: number }[];
  paymentMethod: 'CASH' | 'COUNTER_UPI';
  customerName?: string;
  rollNumber?: string;
  canteenId: string;
  emergencyOverride?: boolean;
  notes?: string;
}

export interface PosCatalogCacheSnapshot {
  canteenId: string;
  menuItems: MenuItem[];
  categories: Category[];
  canteenStatus: CanteenStatus | null;
  serverTimeIST: string;
  taxRatePercent: number;
  serviceFee: number;
  cachedAt: string;
}

export interface QueuedPosOrderItemSnapshot {
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
}

export type OfflinePosOrderStatus = 'QUEUED' | 'SYNCING' | 'FAILED';

export interface QueuedPosOrder {
  localId: string;
  tempToken: string;
  canteenId: string;
  canteenName: string;
  useAdminEndpoint: boolean;
  payload: PosOrderRequestPayload;
  itemSnapshots: QueuedPosOrderItemSnapshot[];
  subtotal: number;
  taxAmount: number;
  serviceFee: number;
  total: number;
  queuedAt: string;
  status: OfflinePosOrderStatus;
  attempts: number;
  lastError: string | null;
  lastErrorCode: string | null;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SyncOfflineQueueResult {
  synced: Array<{ localId: string; tempToken: string; serverToken: string; orderNumber?: string }>;
  failed: QueuedPosOrder[];
  remaining: QueuedPosOrder[];
  stoppedByNetwork: boolean;
}

const CATALOG_CACHE_PREFIX = 'campusbite_pos_catalog_cache_v1_';
const QUEUE_STORAGE_KEY = 'campusbite_pos_offline_queue_v1';
const TEMP_SEQ_KEY = 'campusbite_pos_offline_seq_v1';

function resolveStorage(customStorage?: StorageLike | null): StorageLike | null {
  if (customStorage) return customStorage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

/**
 * Determines whether an API/fetch error represents a momentary network or gateway drop
 * (rather than a business rule validation error like INSUFFICIENT_STOCK or 403 Forbidden).
 */
export function isPosConnectivityError(err: any): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (!err) return false;
  if (err.code === 'NETWORK_ERROR') return true;
  if (err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504) {
    return true;
  }
  if (err.name === 'TypeError' && typeof err.message === 'string' && /fetch|network/i.test(err.message)) {
    return true;
  }
  return false;
}

/**
 * Persist outlet menu & category catalog snapshot in localStorage for instant offline fallback.
 */
export function savePosCatalogCache(
  snapshot: PosCatalogCacheSnapshot,
  customStorage?: StorageLike | null
): void {
  const storage = resolveStorage(customStorage);
  if (!storage || !snapshot.canteenId) return;
  try {
    storage.setItem(`${CATALOG_CACHE_PREFIX}${snapshot.canteenId}`, JSON.stringify(snapshot));
  } catch (err) {
    console.warn('Unable to write Counter POS catalog cache:', err);
  }
}

/**
 * Load previously cached menu & category catalog snapshot for the active outlet.
 */
export function loadPosCatalogCache(
  canteenId: string,
  customStorage?: StorageLike | null
): PosCatalogCacheSnapshot | null {
  const storage = resolveStorage(customStorage);
  if (!storage || !canteenId) return null;
  try {
    const raw = storage.getItem(`${CATALOG_CACHE_PREFIX}${canteenId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.menuItems)) return null;
    return parsed as PosCatalogCacheSnapshot;
  } catch {
    return null;
  }
}

/**
 * Read all offline-queued Counter POS orders from localStorage.
 */
export function loadPosOfflineQueue(customStorage?: StorageLike | null): QueuedPosOrder[] {
  const storage = resolveStorage(customStorage);
  if (!storage) return [];
  try {
    const raw = storage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedPosOrder[]) : [];
  } catch {
    return [];
  }
}

function writePosOfflineQueue(queue: QueuedPosOrder[], customStorage?: StorageLike | null): void {
  const storage = resolveStorage(customStorage);
  if (!storage) return;
  try {
    storage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue));
  } catch (err) {
    console.warn('Unable to persist Counter POS offline queue:', err);
  }
}

function nextTemporarySlipToken(storage: StorageLike | null): string {
  const today = new Date().toISOString().slice(0, 10);
  let seq = 1;
  if (storage) {
    try {
      const raw = storage.getItem(TEMP_SEQ_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.date === today && Number.isFinite(Number(parsed.seq))) {
          seq = Number(parsed.seq) + 1;
        }
      }
      storage.setItem(TEMP_SEQ_KEY, JSON.stringify({ date: today, seq }));
    } catch {
      // Fallback seq
    }
  }
  return `OFF-${String(seq).padStart(3, '0')}`;
}

/**
 * Add a walk-in Counter POS order to the persistent offline queue.
 */
export function enqueuePosOfflineOrder(
  params: {
    canteenId: string;
    canteenName: string;
    useAdminEndpoint: boolean;
    payload: PosOrderRequestPayload;
    itemSnapshots: QueuedPosOrderItemSnapshot[];
    subtotal: number;
    taxAmount: number;
    serviceFee: number;
    total: number;
  },
  customStorage?: StorageLike | null
): { queuedOrder: QueuedPosOrder; queue: QueuedPosOrder[] } {
  const storage = resolveStorage(customStorage);
  const existing = loadPosOfflineQueue(storage);
  const tempToken = nextTemporarySlipToken(storage);

  const queuedOrder: QueuedPosOrder = {
    localId: `offline_pos_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    tempToken,
    canteenId: params.canteenId,
    canteenName: params.canteenName,
    useAdminEndpoint: params.useAdminEndpoint,
    payload: params.payload,
    itemSnapshots: params.itemSnapshots,
    subtotal: params.subtotal,
    taxAmount: params.taxAmount,
    serviceFee: params.serviceFee,
    total: params.total,
    queuedAt: new Date().toISOString(),
    status: 'QUEUED',
    attempts: 0,
    lastError: null,
    lastErrorCode: null,
  };

  const nextQueue = [...existing, queuedOrder];
  writePosOfflineQueue(nextQueue, storage);
  return { queuedOrder, queue: nextQueue };
}

/**
 * Mark a FAILED offline order back to QUEUED so it is retried on the next sync pass.
 */
export function retryQueuedPosOrder(
  localId: string,
  customStorage?: StorageLike | null
): QueuedPosOrder[] {
  const storage = resolveStorage(customStorage);
  const next = loadPosOfflineQueue(storage).map((entry) =>
    entry.localId === localId
      ? { ...entry, status: 'QUEUED' as OfflinePosOrderStatus, lastError: null, lastErrorCode: null }
      : entry
  );
  writePosOfflineQueue(next, storage);
  return next;
}

/**
 * Remove a specific offline order from the local queue (e.g. cancelled/discarded by cashier).
 */
export function discardQueuedPosOrder(
  localId: string,
  customStorage?: StorageLike | null
): QueuedPosOrder[] {
  const storage = resolveStorage(customStorage);
  const next = loadPosOfflineQueue(storage).filter((entry) => entry.localId !== localId);
  writePosOfflineQueue(next, storage);
  return next;
}

/**
 * Recover any orders left in SYNCING state (e.g. if browser closed mid-request) back to QUEUED.
 */
export function recoverStuckSyncingOrders(customStorage?: StorageLike | null): QueuedPosOrder[] {
  const storage = resolveStorage(customStorage);
  const current = loadPosOfflineQueue(storage);
  let changed = false;
  const recovered = current.map((entry) => {
    if (entry.status === 'SYNCING') {
      changed = true;
      return { ...entry, status: 'QUEUED' as OfflinePosOrderStatus };
    }
    return entry;
  });
  if (changed) {
    writePosOfflineQueue(recovered, storage);
  }
  return recovered;
}

/**
 * Compute per-menuItem reserved quantities held by unsynced QUEUED / SYNCING orders
 * for a given outlet so cashiers do not over-queue limited stock while offline.
 */
export function getOfflineReservedQuantities(
  queue: QueuedPosOrder[],
  canteenId: string
): Record<string, number> {
  const reserved: Record<string, number> = {};
  for (const order of queue) {
    if (order.canteenId !== canteenId) continue;
    if (order.status === 'FAILED') continue;
    for (const item of order.payload.items) {
      reserved[item.menuItemId] = (reserved[item.menuItemId] || 0) + item.quantity;
    }
  }
  return reserved;
}

/**
 * Flush QUEUED offline orders in FIFO order via the provided API dispatcher.
 * - Succeeded orders are removed from the persistent queue.
 * - Network/gateway errors pause syncing and preserve QUEUED status for later retry.
 * - Domain validation errors (stock exhausted, cutoff locked) mark the item FAILED for staff review.
 */
export async function syncPosOfflineQueue(
  submitOrder: (entry: QueuedPosOrder) => Promise<{
    success: boolean;
    message?: string;
    data?: { token?: string; order?: { token?: string; orderNumber?: string } };
  }>,
  customStorage?: StorageLike | null
): Promise<SyncOfflineQueueResult> {
  const storage = resolveStorage(customStorage);
  const initialQueue = loadPosOfflineQueue(storage);
  const synced: SyncOfflineQueueResult['synced'] = [];
  const failed: QueuedPosOrder[] = [];
  let stoppedByNetwork = false;

  // Snapshot IDs to process in chronological FIFO order
  const pendingIds = initialQueue
    .filter((entry) => entry.status === 'QUEUED')
    .map((entry) => entry.localId);

  for (const localId of pendingIds) {
    const currentQueue = loadPosOfflineQueue(storage);
    const target = currentQueue.find((entry) => entry.localId === localId);
    if (!target || target.status !== 'QUEUED') continue;

    // Transition to SYNCING before sending
    const syncingQueue = currentQueue.map((entry) =>
      entry.localId === localId ? { ...entry, status: 'SYNCING' as OfflinePosOrderStatus } : entry
    );
    writePosOfflineQueue(syncingQueue, storage);

    try {
      const res = await submitOrder(target);
      if (res && res.success) {
        const afterRemove = loadPosOfflineQueue(storage).filter((entry) => entry.localId !== localId);
        writePosOfflineQueue(afterRemove, storage);
        synced.push({
          localId,
          tempToken: target.tempToken,
          serverToken: res.data?.token || res.data?.order?.token || 'ISSUED',
          orderNumber: res.data?.order?.orderNumber,
        });
      } else {
        const failedEntry: QueuedPosOrder = {
          ...target,
          status: 'FAILED',
          attempts: target.attempts + 1,
          lastError: res?.message || 'Server rejected queued POS order.',
          lastErrorCode: 'SERVER_REJECTED',
        };
        const afterFail = loadPosOfflineQueue(storage).map((entry) =>
          entry.localId === localId ? failedEntry : entry
        );
        writePosOfflineQueue(afterFail, storage);
        failed.push(failedEntry);
      }
    } catch (err: any) {
      if (isPosConnectivityError(err)) {
        // Restore QUEUED status and pause further flushing until network recovers
        const restored = loadPosOfflineQueue(storage).map((entry) =>
          entry.localId === localId
            ? {
                ...entry,
                status: 'QUEUED' as OfflinePosOrderStatus,
                attempts: entry.attempts + 1,
                lastError: 'Waiting for connection to sync.',
                lastErrorCode: err?.code || 'NETWORK_ERROR',
              }
            : entry
        );
        writePosOfflineQueue(restored, storage);
        stoppedByNetwork = true;
        break;
      }

      const failedEntry: QueuedPosOrder = {
        ...target,
        status: 'FAILED',
        attempts: target.attempts + 1,
        lastError: err?.message || 'Validation error when syncing order.',
        lastErrorCode: err?.code || 'SYNC_FAILED',
      };
      const afterFail = loadPosOfflineQueue(storage).map((entry) =>
        entry.localId === localId ? failedEntry : entry
      );
      writePosOfflineQueue(afterFail, storage);
      failed.push(failedEntry);
    }
  }

  return {
    synced,
    failed,
    remaining: loadPosOfflineQueue(storage),
    stoppedByNetwork,
  };
}
