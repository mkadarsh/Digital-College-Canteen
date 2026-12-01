import { PermissionDefinition, PermissionKey, PermissionOverrides, User, UserRole } from '../types';

const API_BASE = '/api';

export class ApiError extends Error {
  code: string;
  status: number;
  data?: any;

  constructor(message: string, code: string = 'UNKNOWN_ERROR', status: number = 500, data?: any) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.data = data;
  }
}

function getAuthToken(): string | null {
  const raw = localStorage.getItem('canteen_auth_token');
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') {
    localStorage.removeItem('canteen_auth_token');
    return null;
  }
  return trimmed;
}

function getTenantHeaders(): Record<string, string> {
  const collegeId = localStorage.getItem('tenant_college_id');
  const canteenId = localStorage.getItem('tenant_canteen_id');
  const headers: Record<string, string> = {};
  if (collegeId) headers['x-college-id'] = collegeId;
  if (canteenId) headers['x-canteen-id'] = canteenId;
  return headers;
}

const AUTH_LOGIN_ENDPOINTS = new Set([
  '/auth/login',
  '/auth/staff-login',
  '/auth/firebase-login',
  '/auth/demo-switch',
  '/auth/verify-email',
  '/auth/verify-magic-link',
  '/auth/me',
  '/auth/session',
]);

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
  retries: number = 3
): Promise<T> {
  const isGet = !options.method || options.method.toUpperCase() === 'GET';
  const maxAttempts = isGet ? retries : 0;

  for (let attempt = 0; attempt <= maxAttempts; attempt++) {
    if (options.signal?.aborted) {
      throw new ApiError('Request aborted', 'ABORTED', 0);
    }

    const token = getAuthToken();
    const tenantHeaders = getTenantHeaders();
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...tenantHeaders,
      ...options.headers,
    };

    try {
      const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        credentials: 'include', // Ensures HttpOnly session cookies are transmitted
        headers,
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const isTransientGatewayError = response.status === 502 || response.status === 503 || response.status === 504;
        if (isGet && isTransientGatewayError && attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
          continue;
        }

        if (
          response.status === 401 &&
          typeof window !== 'undefined' &&
          !AUTH_LOGIN_ENDPOINTS.has(endpoint.split('?')[0]) &&
          (token || endpoint.startsWith('/admin') || endpoint.startsWith('/outlet-admin') || endpoint.startsWith('/staff') || endpoint.startsWith('/orders'))
        ) {
          window.dispatchEvent(
            new CustomEvent('canteen:auth-expired', {
              detail: {
                endpoint,
                status: response.status,
                code: data.code || 'UNAUTHORIZED',
                message: data.message || 'Invalid or expired session token.',
              },
            })
          );
        }

        const fallbackMsg = `Server error (${response.status}${response.statusText ? ` ${response.statusText}` : ''}). Please try again.`;
        throw new ApiError(
          data.message || fallbackMsg,
          data.code || 'HTTP_ERROR',
          response.status,
          data
        );
      }

      return data;
    } catch (err: any) {
      if (err?.name === 'AbortError' || options.signal?.aborted) {
        throw new ApiError('Request aborted', 'ABORTED', 0, err);
      }

      const isNetworkError =
        !(err instanceof ApiError) &&
        (err instanceof TypeError || err?.name === 'TypeError' || err?.message?.includes('Failed to fetch'));

      // If it's a network error on a GET request and we still have retries left, wait and retry
      if (isGet && isNetworkError && attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
        continue;
      }

      if (err instanceof ApiError) {
        throw err;
      }

      throw new ApiError(
        err?.message || 'Unable to connect to canteen server. Please check your connection.',
        'NETWORK_ERROR',
        0,
        err
      );
    }
  }

  throw new ApiError('Unable to connect to canteen server after multiple attempts.', 'NETWORK_ERROR', 0);
}

export const api = {
  // Auth & Student Passwordless Registration
  getAuthConfig: () =>
    apiRequest<{ success: boolean; data: any }>('/auth/config'),

  identifyCollege: (email: string) =>
    apiRequest<{
      success: boolean;
      college: {
        id: string;
        name: string;
        code: string;
        shortCode: string;
        city?: string;
        campus?: string;
        badgeColor?: string;
        logoUrl?: string;
        logoIcon?: string;
      };
      canteensCount: number;
      hasMultipleCanteens: boolean;
    }>('/auth/identify-college', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  chooseCanteen: (canteenId: string) =>
    apiRequest<{ success: boolean; message: string; user: any; token?: string; canteen: any }>('/auth/choose-canteen', {
      method: 'POST',
      body: JSON.stringify({ canteenId }),
    }),

  login: (email: string, password?: string) =>
    apiRequest<{ success: boolean; token?: string; sessionToken?: string; user: any }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  staffLogin: (email: string, password?: string) =>
    apiRequest<{ success: boolean; token?: string; sessionToken?: string; user: any }>('/auth/staff-login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  firebaseLogin: (payload: {
    firebaseUid?: string;
    email: string;
    name?: string;
    emailVerified?: boolean;
    idToken?: string;
  }) =>
    apiRequest<{ success: boolean; token?: string; sessionToken?: string; user: any }>('/auth/firebase-login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),


  registerStudent: (payload: {
    name: string;
    email: string;
    studentNumber?: string;
    studentId?: string;
    department?: string;
    year?: string;
    phone?: string;
  }) =>
    apiRequest<{ success: boolean; message: string; email: string; verificationToken?: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  verifyEmail: (token: string) =>
    apiRequest<{ success: boolean; message: string; sessionToken?: string; token?: string; user: any }>('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  resendVerification: (email: string) =>
    apiRequest<{ success: boolean; message: string; verificationToken?: string }>('/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  requestMagicLink: (email: string) =>
    apiRequest<{ success: boolean; message: string; magicLinkToken?: string }>('/auth/request-magic-link', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  verifyMagicLink: (token: string) =>
    apiRequest<{ success: boolean; message: string; sessionToken?: string; token?: string; user: any }>('/auth/verify-magic-link', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  logout: () =>
    apiRequest<{ success: boolean; message: string }>('/auth/logout', {
      method: 'POST',
    }),

  getMe: () =>
    apiRequest<{ success: boolean; user: any; sessionToken?: string }>('/auth/me'),

  validateSession: (routeOrOptions?: string | { route?: string; requiredRole?: string; requiredRoles?: string[] }) => {
    let query = '';
    if (typeof routeOrOptions === 'string' && routeOrOptions.trim()) {
      query = `?route=${encodeURIComponent(routeOrOptions.trim())}`;
    } else if (routeOrOptions && typeof routeOrOptions === 'object') {
      const params = new URLSearchParams();
      if (routeOrOptions.route) params.append('route', routeOrOptions.route);
      if (routeOrOptions.requiredRole) params.append('requiredRole', routeOrOptions.requiredRole);
      if (routeOrOptions.requiredRoles) params.append('requiredRoles', routeOrOptions.requiredRoles.join(','));
      const qStr = params.toString();
      if (qStr) query = `?${qStr}`;
    }
    return apiRequest<{
      success: boolean;
      valid: boolean;
      role: string;
      foodOutletId: string | null;
      FoodOutletId?: string | null;
      canteenId?: string | null;
      collegeId?: string;
      userId?: string;
      email?: string;
      name?: string;
      allowed?: boolean;
      redirect?: string;
      defaultDashboard?: string;
      message?: string;
    }>(`/auth/validate-session${query}`);
  },

  validateRouteAccess: (route: string) =>
    apiRequest<{ success: boolean; allowed: boolean; role?: string; route: string; defaultDashboard?: string; redirect?: string; message?: string }>(
      `/auth/validate-route?route=${encodeURIComponent(route)}`
    ),

  demoSwitch: (
    params:
      | UserRole
      | 'STUDENT'
      | 'STAFF'
      | 'ADMIN'
      | 'OUTLET_ADMIN'
      | { role?: string; email?: string; personaId?: string; outletId?: string; outletCode?: string }
  ) => {
    const payload = typeof params === 'string' ? { role: params } : params;
    return apiRequest<{ success: boolean; token?: string; sessionToken?: string; user: any }>('/auth/demo-switch', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Menu & Categories (Canteen-Scoped)
  getCategories: async (canteenId?: string, signal?: AbortSignal) => {
    const effectiveCanteenId = canteenId || localStorage.getItem('tenant_canteen_id');
    if (effectiveCanteenId) {
      try {
        return await apiRequest<{ success: boolean; data: any[]; canteenStatus: any; serverTimeIST: string; businessDate: string }>(
          `/canteens/${effectiveCanteenId}/categories`,
          { signal }
        );
      } catch (err: any) {
        if (!canteenId && err instanceof ApiError && err.status === 404 && err.code === 'CANTEEN_NOT_FOUND') {
          localStorage.removeItem('tenant_canteen_id');
          return apiRequest<{ success: boolean; data: any[]; canteenStatus: any; serverTimeIST: string; businessDate: string }>('/categories', { signal });
        }
        throw err;
      }
    }
    return apiRequest<{ success: boolean; data: any[]; canteenStatus: any; serverTimeIST: string; businessDate: string }>('/categories', { signal });
  },
  getCanteenStatus: async (canteenId?: string, signal?: AbortSignal) => {
    const effectiveCanteenId = canteenId || localStorage.getItem('tenant_canteen_id');
    if (effectiveCanteenId) {
      try {
        return await apiRequest<{ success: boolean; data: any }>(`/canteens/${effectiveCanteenId}/canteen-status`, { signal });
      } catch (err: any) {
        if (!canteenId && err instanceof ApiError && err.status === 404 && err.code === 'CANTEEN_NOT_FOUND') {
          localStorage.removeItem('tenant_canteen_id');
          return apiRequest<{ success: boolean; data: any }>('/canteen-status', { signal });
        }
        throw err;
      }
    }
    return apiRequest<{ success: boolean; data: any }>('/canteen-status', { signal });
  },
  getMenu: async (params?: { categoryId?: string; search?: string; vegetarianOnly?: boolean; canteenId?: string }, signal?: AbortSignal) => {
    const effectiveCanteenId = params?.canteenId || localStorage.getItem('tenant_canteen_id');
    const query = new URLSearchParams();
    if (params?.categoryId) query.append('categoryId', params.categoryId);
    if (params?.search) query.append('search', params.search);
    if (params?.vegetarianOnly) query.append('vegetarianOnly', 'true');
    const qs = query.toString();
    if (effectiveCanteenId) {
      try {
        return await apiRequest<{ success: boolean; data: any[]; canteenStatus: any; serverTimeIST: string; businessDate: string }>(
          `/canteens/${effectiveCanteenId}/menu${qs ? `?${qs}` : ''}`,
          { signal }
        );
      } catch (err: any) {
        if (!params?.canteenId && err instanceof ApiError && err.status === 404 && err.code === 'CANTEEN_NOT_FOUND') {
          localStorage.removeItem('tenant_canteen_id');
          return apiRequest<{ success: boolean; data: any[]; canteenStatus: any; serverTimeIST: string; businessDate: string }>(
            `/menu${qs ? `?${qs}` : ''}`,
            { signal }
          );
        }
        throw err;
      }
    }
    return apiRequest<{ success: boolean; data: any[]; canteenStatus: any; serverTimeIST: string; businessDate: string }>(
      `/menu${qs ? `?${qs}` : ''}`,
      { signal }
    );
  },
  getMenuItem: (id: string, canteenId?: string) => {
    const effectiveCanteenId = canteenId || localStorage.getItem('tenant_canteen_id');
    if (effectiveCanteenId) {
      return apiRequest<{ success: boolean; data: any; canteenStatus: any; serverTimeIST: string; businessDate: string }>(
        `/canteens/${effectiveCanteenId}/menu/${id}`
      );
    }
    return apiRequest<{ success: boolean; data: any; canteenStatus: any; serverTimeIST: string; businessDate: string }>(`/menu/${id}`);
  },
  validateCart: (items: { menuItemId: string; quantity: number }[], canteenId?: string) => {
    const effectiveCanteenId = canteenId || localStorage.getItem('tenant_canteen_id');
    const url = effectiveCanteenId ? `/canteens/${effectiveCanteenId}/menu/validate-cart` : '/menu/validate-cart';
    return apiRequest<{ success: boolean; code?: string; message?: string; categoryName?: string; items: any[] }>(url, {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
  },
  getCanteenCategories: (canteenId: string) =>
    apiRequest<{ success: boolean; data: any[]; canteenStatus: any; serverTimeIST: string; businessDate: string }>(
      `/canteens/${canteenId}/categories`
    ),
  getCanteenMenu: (canteenId: string, params?: { categoryId?: string; search?: string; vegetarianOnly?: boolean }) => {
    const query = new URLSearchParams();
    if (params?.categoryId) query.append('categoryId', params.categoryId);
    if (params?.search) query.append('search', params.search);
    if (params?.vegetarianOnly) query.append('vegetarianOnly', 'true');
    const qs = query.toString();
    return apiRequest<{ success: boolean; data: any[]; canteenStatus: any; serverTimeIST: string; businessDate: string }>(
      `/canteens/${canteenId}/menu${qs ? `?${qs}` : ''}`
    );
  },
  getCanteenMenuItem: (canteenId: string, id: string) =>
    apiRequest<{ success: boolean; data: any; canteenStatus: any; serverTimeIST: string; businessDate: string }>(
      `/canteens/${canteenId}/menu/${id}`
    ),
  validateCanteenCart: (canteenId: string, items: { menuItemId: string; quantity: number }[]) =>
    apiRequest<{ success: boolean; code?: string; message?: string; categoryName?: string; items: any[] }>(
      `/canteens/${canteenId}/menu/validate-cart`,
      {
        method: 'POST',
        body: JSON.stringify({ items }),
      }
    ),


  // Cart & Quote
  getCartQuote: (items: { menuItemId: string; quantity: number }[]) =>
    apiRequest<{ success: boolean; data: any }>('/cart/quote', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),

  // Orders
  createOrder: (payload: {
    items: { menuItemId: string; quantity: number }[];
    paymentMethod?: string;
    simulatePaymentFailure?: boolean;
  }) =>
    apiRequest<{ success: boolean; data: any }>('/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getOrders: (signal?: AbortSignal) =>
    apiRequest<{ success: boolean; data: any[] }>('/orders', { signal }),
  getOrderById: (id: string) =>
    apiRequest<{ success: boolean; data: any }>(`/orders/${id}`),
  cancelOrder: (id: string, reason?: string) =>
    apiRequest<{ success: boolean; data: any }>(`/orders/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  // Tokens & Verification
  verifyToken: (payload: { qrPayload?: string; token?: string }) =>
    apiRequest<{ success: boolean; code: string; statusType: string; message: string; data?: any }>(
      '/tokens/verify',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  claimToken: (orderId: string, counterId?: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/tokens/${orderId}/claim`, {
      method: 'POST',
      body: JSON.stringify({ counterId }),
    }),

  // Staff
  getStaffOrders: (signal?: AbortSignal) =>
    apiRequest<{ success: boolean; data: any }>('/staff/orders', { signal }),
  getPendingPayments: () =>
    apiRequest<{ success: boolean; data: any[]; count: number }>('/staff/payments/pending'),
  getTodayPayments: () =>
    apiRequest<{ success: boolean; data: any[]; count: number; totalCollected: number }>('/staff/payments/today'),
  confirmCounterPayment: (paymentId: string, payload?: { notes?: string; counterId?: string }) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/staff/payments/${paymentId}/confirm`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
  lookupOrder: (query: string) =>
    apiRequest<{ success: boolean; data: any }>(`/staff/orders/lookup?query=${encodeURIComponent(query)}`),
  startPreparingOrder: (orderId: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/staff/orders/${orderId}/start`, {
      method: 'POST',
    }),
  markOrderReady: (orderId: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/staff/orders/${orderId}/ready`, {
      method: 'POST',
    }),
  cancelStaffOrder: (orderId: string, reason?: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/staff/orders/${orderId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  undoClaimOrder: (orderId: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/staff/orders/${orderId}/undo-claim`, {
      method: 'POST',
    }),
  sendDelayNotice: (orderId: string, delayMinutes: number, customNote?: string) =>
    apiRequest<{ success: boolean; message: string }>(`/staff/orders/${orderId}/delay-notice`, {
      method: 'POST',
      body: JSON.stringify({ delayMinutes, customNote }),
    }),
  batchUpdateStaffOrders: (orderIds: string[], targetStatus: 'PREPARING' | 'READY_FOR_PICKUP') =>
    apiRequest<{ success: boolean; updatedCount: number; orders: any[]; message: string }>('/staff/orders/batch-update', {
      method: 'POST',
      body: JSON.stringify({ orderIds, targetStatus }),
    }),
  createPosOrder: (payload: {
    items: { menuItemId: string; quantity: number }[];
    paymentMethod?: 'CASH' | 'COUNTER_UPI';
    customerName?: string;
    customerRollNo?: string;
    rollNumber?: string;
    canteenId?: string;
    notes?: string;
    emergencyOverride?: boolean;
  }) =>
    apiRequest<{ success: boolean; data: any; message: string }>('/staff/pos/create-order', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getStaffInventory: () =>
    apiRequest<{ success: boolean; data: { items: any[]; summary: any; adminLowStockThreshold?: number } }>('/staff/inventory'),
  adjustStaffInventory: (payload: { menuItemId: string; delta?: number; exactQuantity?: number; reason?: string }) =>
    apiRequest<{ success: boolean; data: any; message: string }>('/staff/inventory/adjust', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  bulkAdjustStaffInventory: (payload: {
    updates: { menuItemId: string; delta?: number; exactQuantity?: number }[];
    reason?: string;
  }) =>
    apiRequest<{ success: boolean; data: { updatedCount: number; items: any[] }; message: string }>('/staff/inventory/bulk-adjust', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  toggleStaffItem: (id: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/staff/inventory/${id}/toggle`, {
      method: 'POST',
    }),
  getStaffInventoryAdjustments: () =>
    apiRequest<{ success: boolean; data: any[] }>('/staff/inventory/adjustments'),
  triggerStaffDailyRestock: (payload?: { force?: boolean; reason?: string }) =>
    apiRequest<{ success: boolean; data: any; message: string }>('/staff/inventory/daily-restock', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
  updateStaffItemRestockConfig: (id: string, payload: { dailyRestockQuantity?: number; autoRestockEnabled?: boolean; lowStockThreshold?: number }) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/staff/inventory/item-config/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  updateStaffLowStockThreshold: (lowStockThreshold: number) =>
    apiRequest<{
      success: boolean;
      data: { threshold: number; triggeredCount: number; notificationsCreated: number; flaggedItemsCount: number };
      message: string;
    }>('/staff/inventory/threshold', {
      method: 'PUT',
      body: JSON.stringify({ lowStockThreshold }),
    }),

  // Admin
  getAdminDashboard: (params?: { startDate?: string; endDate?: string }) => {
    let query = '';
    if (params?.startDate || params?.endDate) {
      const q = new URLSearchParams();
      if (params.startDate) q.append('startDate', params.startDate);
      if (params.endDate) q.append('endDate', params.endDate);
      query = `?${q.toString()}`;
    }
    return apiRequest<{ success: boolean; data: any }>(`/admin/dashboard${query}`);
  },
  getAdminAiGrowth: (payload: { startDate: string; endDate: string; forceRefresh?: boolean }) =>
    apiRequest<{
      success: boolean;
      data: {
        comparison: {
          currentPeriod: {
            startDate: string;
            endDate: string;
            days: number;
            totalRevenue: number;
            totalOrders: number;
            avgDailyRevenue: number;
            avgTicket: number;
            peakDay: { date: string; day: string; revenue: number } | null;
          };
          previousPeriod: {
            startDate: string;
            endDate: string;
            days: number;
            totalRevenue: number;
            totalOrders: number;
            avgDailyRevenue: number;
            avgTicket: number;
          };
          revenueDelta: number;
          percentageChange: number;
          ordersDelta: number;
          ordersPercentageChange: number;
          direction: 'UP' | 'DOWN' | 'FLAT';
        };
        aiInsight: {
          headline: string;
          summary: string;
          keyDriver: string;
          recommendation: string;
          sentiment: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
          model: string;
        };
        generatedAt: string;
      };
    }>('/admin/analytics/ai-growth', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createAdminPosOrder: (payload: {
    items: { menuItemId: string; quantity: number }[];
    paymentMethod: 'CASH' | 'COUNTER_UPI';
    customerName?: string;
    rollNumber?: string;
    canteenId?: string;
    notes?: string;
    emergencyOverride?: boolean;
  }) =>
    apiRequest<{ success: boolean; data: any; message: string }>('/admin/pos-order', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAdminPendingCounterOrders: () =>
    apiRequest<{ success: boolean; data: any[]; count: number }>('/admin/counter-orders/pending'),
  confirmAdminCounterPayment: (orderId: string, payload?: { notes?: string; counterId?: string }) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/admin/counter-orders/${orderId}/confirm-payment`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
  disposeEodTokens: (payload?: { canteenId?: string; forceSameDay?: boolean }) =>
    apiRequest<{
      success: boolean;
      data: {
        disposedCount: number;
        releasedStockUnits: number;
        businessDate: string;
        disposedOrderIds: string[];
        disposedTokens: string[];
      };
      message: string;
    }>('/admin/tokens/dispose-eod', {
      method: 'POST',
      body: JSON.stringify(payload || { forceSameDay: true }),
    }),
  getAdminMenu: (includeInactive = false) =>
    apiRequest<{ success: boolean; data: any[] }>(`/admin/menu${includeInactive ? '?includeInactive=true' : ''}`),
  createMenuItem: (payload: any) =>
    apiRequest<{ success: boolean; data: any }>('/admin/menu', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateMenuItem: (id: string, payload: any) =>
    apiRequest<{ success: boolean; data: any }>(`/admin/menu/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  toggleMenuItem: (id: string) =>
    apiRequest<{ success: boolean; data: any }>(`/admin/menu/${id}/toggle`, {
      method: 'PATCH',
    }),
  deleteMenuItem: (id: string) =>
    apiRequest<{ success: boolean; message: string; data?: any }>(`/admin/menu/${id}`, {
      method: 'DELETE',
    }),
  restoreMenuItem: (id: string) =>
    apiRequest<{ success: boolean; message: string; data?: any }>(`/admin/menu/${id}/restore`, {
      method: 'PATCH',
    }),
  adjustInventory: (payload: { menuItemId: string; delta?: number; exactQuantity?: number; reason?: string }) =>
    apiRequest<{ success: boolean; data: any; message: string }>('/admin/inventory/adjust', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  triggerDailyRestock: (payload?: { force?: boolean; reason?: string }) =>
    apiRequest<{ success: boolean; data: any; message: string }>('/admin/inventory/daily-restock', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
  updateItemRestockConfig: (id: string, payload: { dailyRestockQuantity?: number; autoRestockEnabled?: boolean; lowStockThreshold?: number }) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/admin/inventory/item-config/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  getAdminInventoryAdjustments: () =>
    apiRequest<{ success: boolean; data: any[] }>('/admin/inventory/adjustments'),
  getAdminRules: () =>
    apiRequest<{ success: boolean; data: any[] }>('/admin/rules'),
  updateAdminRule: (categoryId: string, payload: any) =>
    apiRequest<{ success: boolean; data: any }>(`/admin/rules/${categoryId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  getAccessControlMatrix: () =>
    apiRequest<{
      success: boolean;
      data: {
        permissions: PermissionDefinition[];
        roleDefaults: Record<'MAIN_ADMIN' | 'SUB_ADMIN' | 'STAFF' | 'STUDENT', PermissionKey[]>;
        roleMetadata: Record<'MAIN_ADMIN' | 'SUB_ADMIN' | 'STAFF' | 'STUDENT', { label: string; scopeSummary: string; description: string }>;
        outlets: { id: string; name: string; code: string; type: string; isOpen: boolean }[];
        summary: {
          totalUsers: number;
          activeSessionsTotal: number;
          customOverrideUsersCount: number;
          roleCounts: Record<'MAIN_ADMIN' | 'SUB_ADMIN' | 'STAFF' | 'STUDENT', number>;
        };
      };
    }>('/admin/access-control'),
  getAdminUsers: () =>
    apiRequest<{ success: boolean; data: User[] }>('/admin/users'),
  createAdminUser: (payload: any) =>
    apiRequest<{ success: boolean; data: User }>('/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAdminUser: (id: string, payload: any) =>
    apiRequest<{ success: boolean; data: User }>(`/admin/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  updateUserPermissions: (
    id: string,
    payload: {
      role?: UserRole;
      foodOutletId?: string | null;
      permissionOverrides?: PermissionOverrides;
    }
  ) =>
    apiRequest<{ success: boolean; data: User; message: string }>(`/admin/users/${id}/permissions`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  revokeUserSessions: (id: string) =>
    apiRequest<{ success: boolean; data: { revokedCount: number }; message: string }>(`/admin/users/${id}/revoke-sessions`, {
      method: 'POST',
    }),
  toggleUserActive: (id: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/admin/users/${id}/toggle-active`, {
      method: 'POST',
    }),
  adminResetUserPassword: (id: string, newPassword: string) =>
    apiRequest<{ success: boolean; message: string }>(`/admin/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    }),
  adminCancelOrder: (id: string, reason?: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/admin/orders/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  getAdminAuditLogs: () =>
    apiRequest<{ success: boolean; data: any[] }>('/admin/audit-logs'),
  getAdminSettings: () =>
    apiRequest<{ success: boolean; data: any }>('/admin/settings'),
  updateAdminSettings: (payload: any) =>
    apiRequest<{ success: boolean; data: any; message?: string }>('/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  toggleWeekendOperation: (enableWeekendOperation?: boolean) =>
    apiRequest<{ success: boolean; data: any; message: string }>('/admin/settings/toggle-weekend-operation', {
      method: 'POST',
      body: JSON.stringify({ enableWeekendOperation }),
    }),
  adminEmergencyPause: (pauseOrdering: boolean, message?: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>('/admin/settings/emergency-pause', {
      method: 'POST',
      body: JSON.stringify({ pauseOrdering, message }),
    }),
  adminExportDatabase: () =>
    apiRequest<{ success: boolean; data: any }>('/admin/export-database'),

  // Food Outlets CRUD (MAIN_ADMIN)
  getAdminOutlets: () =>
    apiRequest<{ success: boolean; data: any[] }>('/admin/outlets'),
  createAdminOutlet: (payload: any) =>
    apiRequest<{ success: boolean; data: any; message: string }>('/admin/outlets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAdminOutlet: (id: string, payload: any) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/admin/outlets/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  toggleAdminOutletStatus: (id: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/admin/outlets/${id}/toggle-status`, {
      method: 'POST',
    }),
  toggleAdminOutletOperatingDay: (id: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/admin/outlets/${id}/toggle-operating-day`, {
      method: 'POST',
    }),
  deleteAdminOutlet: (id: string) =>
    apiRequest<{ success: boolean; message: string }>(`/admin/outlets/${id}`, {
      method: 'DELETE',
    }),

  // Sub-Admins Management (MAIN_ADMIN)
  getAdminSubAdmins: () =>
    apiRequest<{ success: boolean; data: any[] }>('/admin/sub-admins'),
  createAdminSubAdmin: (payload: any) =>
    apiRequest<{ success: boolean; data: any; message: string; activationLink?: string }>('/admin/sub-admins', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  assignAdminSubAdmin: (id: string, foodOutletId: string | null) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/admin/sub-admins/${id}/assign-outlet`, {
      method: 'POST',
      body: JSON.stringify({ foodOutletId }),
    }),
  toggleAdminSubAdminStatus: (id: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/admin/sub-admins/${id}/toggle-status`, {
      method: 'POST',
    }),
  resendSubAdminActivation: (id: string) =>
    apiRequest<{ success: boolean; message: string; activationLink?: string }>(`/admin/sub-admins/${id}/resend-activation`, {
      method: 'POST',
    }),
  resetSubAdminPassword: (id: string) =>
    apiRequest<{ success: boolean; resetToken?: string; resetLink?: string; message: string }>(`/admin/sub-admins/${id}/reset-password`, {
      method: 'POST',
    }),
  toggleAdminOutletActive: (id: string, isActive?: boolean) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/admin/outlets/${id}/toggle-active`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    }),

  // Staff Management (MAIN_ADMIN)
  getAdminStaff: (params?: { outletId?: string; search?: string }) => {
    const query = new URLSearchParams();
    if (params?.outletId) query.append('outletId', params.outletId);
    if (params?.search) query.append('search', params.search);
    const qs = query.toString();
    return apiRequest<{ success: boolean; data: any[] }>(`/admin/staff${qs ? `?${qs}` : ''}`);
  },
  createAdminStaff: (payload: { name: string; email: string; phone?: string; foodOutletId: string }) =>
    apiRequest<{ success: boolean; data: any; activationLink?: string; message: string }>('/admin/staff', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAdminStaff: (id: string, payload: { name?: string; phone?: string }) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/admin/staff/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  reassignAdminStaff: (id: string, foodOutletId: string) =>
    apiRequest<{ success: boolean; message: string }>(`/admin/staff/${id}/reassign`, {
      method: 'PUT',
      body: JSON.stringify({ foodOutletId }),
    }),
  toggleAdminStaffStatus: (id: string, isActive?: boolean) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/admin/staff/${id}/toggle-status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    }),
  resetAdminStaffPassword: (id: string) =>
    apiRequest<{ success: boolean; resetToken?: string; resetLink?: string; message: string }>(`/admin/staff/${id}/reset-password`, {
      method: 'POST',
    }),
  resendAdminStaffActivation: (id: string) =>
    apiRequest<{ success: boolean; activationToken?: string; activationLink?: string; message: string }>(`/admin/staff/${id}/resend-activation`, {
      method: 'POST',
    }),

  // Student Oversight (MAIN_ADMIN)
  getAdminStudents: (params?: { search?: string; department?: string; status?: string; page?: number; limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.search) query.append('search', params.search);
    if (params?.department) query.append('department', params.department);
    if (params?.status) query.append('status', params.status);
    if (params?.page) query.append('page', String(params.page));
    if (params?.limit) query.append('limit', String(params.limit));
    const qs = query.toString();
    return apiRequest<{ success: boolean; data: any[]; pagination: any }>(`/admin/students${qs ? `?${qs}` : ''}`);
  },
  getAdminStudentDetails: (id: string) =>
    apiRequest<{ success: boolean; data: { profile: any; orders: any[] } }>(`/admin/students/${id}`),
  toggleAdminStudentStatus: (id: string, isActive?: boolean, reason?: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/admin/students/${id}/toggle-status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive, reason }),
    }),

  // Global Orders Oversight (MAIN_ADMIN)
  getAdminOrders: (params?: { outletId?: string; date?: string; status?: string; paymentStatus?: string; paymentMethod?: string; search?: string; page?: number; limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.outletId) query.append('outletId', params.outletId);
    if (params?.date) query.append('date', params.date);
    if (params?.status) query.append('status', params.status);
    if (params?.paymentStatus) query.append('paymentStatus', params.paymentStatus);
    if (params?.paymentMethod) query.append('paymentMethod', params.paymentMethod);
    if (params?.search) query.append('search', params.search);
    if (params?.page) query.append('page', String(params.page));
    if (params?.limit) query.append('limit', String(params.limit));
    const qs = query.toString();
    return apiRequest<{ success: boolean; data: any[]; pagination: any }>(`/admin/orders${qs ? `?${qs}` : ''}`);
  },
  getAdminOrderDetails: (id: string) =>
    apiRequest<{ success: boolean; data: any }>(`/admin/orders/${id}`),

  // Global Payments Oversight (MAIN_ADMIN)
  getAdminPayments: (params?: { outletId?: string; date?: string; method?: string; status?: string; search?: string; page?: number; limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.outletId) query.append('outletId', params.outletId);
    if (params?.date) query.append('date', params.date);
    if (params?.method) query.append('method', params.method);
    if (params?.status) query.append('status', params.status);
    if (params?.search) query.append('search', params.search);
    if (params?.page) query.append('page', String(params.page));
    if (params?.limit) query.append('limit', String(params.limit));
    const qs = query.toString();
    return apiRequest<{ success: boolean; data: { summary: any; payments: any[] }; pagination: any }>(`/admin/payments${qs ? `?${qs}` : ''}`);
  },
  getAdminPaymentDetails: (id: string) =>
    apiRequest<{ success: boolean; data: any }>(`/admin/payments/${id}`),

  // Comprehensive Reports (MAIN_ADMIN)
  getAdminReports: (params?: { dateRange?: string; outletId?: string; categoryId?: string; startDate?: string; endDate?: string }) => {
    const query = new URLSearchParams();
    if (params?.dateRange) query.append('dateRange', params.dateRange);
    if (params?.outletId) query.append('outletId', params.outletId);
    if (params?.categoryId) query.append('categoryId', params.categoryId);
    if (params?.startDate) query.append('startDate', params.startDate);
    if (params?.endDate) query.append('endDate', params.endDate);
    const qs = query.toString();
    return apiRequest<{ success: boolean; data: any }>(`/admin/reports${qs ? `?${qs}` : ''}`);
  },

  // Security & Sessions (MAIN_ADMIN)
  getAdminSecurity: () =>
    apiRequest<{ success: boolean; data: any }>('/admin/security'),
  adminRevokeSession: (sessionId: string) =>
    apiRequest<{ success: boolean; message: string }>(`/admin/security/revoke-session/${sessionId}`, {
      method: 'POST',
    }),
  adminToggleAccount: (userId: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/admin/security/toggle-account/${userId}`, {
      method: 'POST',
    }),

  // Profile (MAIN_ADMIN)
  getAdminProfile: () =>
    apiRequest<{ success: boolean; data: any }>('/admin/profile'),
  updateAdminProfile: (payload: { name?: string; phone?: string }) =>
    apiRequest<{ success: boolean; data: any; message: string }>('/admin/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  changeAdminProfilePassword: (payload: { currentPassword: string; newPassword: string; confirmPassword: string }) =>
    apiRequest<{ success: boolean; message: string }>('/admin/profile/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Sales Reports (MAIN_ADMIN)
  getAdminSalesReports: (params?: { period?: string; outletId?: string; startDate?: string; endDate?: string }) => {
    const query = new URLSearchParams();
    if (params?.period) query.append('period', params.period);
    if (params?.outletId) query.append('outletId', params.outletId);
    if (params?.startDate) query.append('startDate', params.startDate);
    if (params?.endDate) query.append('endDate', params.endDate);
    const queryString = query.toString();
    return apiRequest<{ success: boolean; data: any }>(`/admin/reports/sales${queryString ? `?${queryString}` : ''}`);
  },

  // Outlet Admin Endpoints (SUB_ADMIN / OUTLET_ADMIN)
  getOutletAdminDashboard: () =>
    apiRequest<{ success: boolean; data: any }>('/outlet-admin/dashboard'),
  getOutletAdminSettings: () =>
    apiRequest<{ success: boolean; data: any }>('/outlet-admin/settings'),
  updateOutletAdminSettings: (payload: any) =>
    apiRequest<{ success: boolean; data: any; message: string }>('/outlet-admin/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  toggleOutletAdminStatus: (isOpen?: boolean, reason?: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>('/outlet-admin/toggle-status', {
      method: 'PATCH',
      body: JSON.stringify({ isOpen, reason }),
    }),
  disposeOutletEodTokens: (forceSameDay: boolean = true) =>
    apiRequest<{ success: boolean; data: any; message: string }>('/outlet-admin/tokens/dispose-eod', {
      method: 'POST',
      body: JSON.stringify({ forceSameDay }),
    }),
  getOutletAdminStaff: () =>
    apiRequest<{ success: boolean; data: any[] }>('/outlet-admin/staff'),
  createOutletAdminStaff: (payload: any) =>
    apiRequest<{ success: boolean; data: any; message: string }>('/outlet-admin/staff', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateOutletAdminStaff: (id: string, payload: any) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/outlet-admin/staff/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  toggleOutletAdminStaff: (id: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/outlet-admin/staff/${id}/toggle-status`, {
      method: 'POST',
    }),
  resendOutletAdminStaffActivation: (id: string) =>
    apiRequest<{ success: boolean; data: any; message: string; activationUrl?: string }>(`/outlet-admin/staff/${id}/resend-activation`, {
      method: 'POST',
    }),
  resetOutletAdminStaffPassword: (id: string, newPassword: string) =>
    apiRequest<{ success: boolean; message: string }>(`/outlet-admin/staff/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    }),
  getOutletAdminMenu: () =>
    apiRequest<{ success: boolean; data: any[] }>('/outlet-admin/menu'),
  createOutletAdminMenuItem: (payload: any) =>
    apiRequest<{ success: boolean; data: any; message: string }>('/outlet-admin/menu', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateOutletAdminMenuItem: (id: string, payload: any) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/outlet-admin/menu/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  toggleOutletAdminMenuItemStatus: (id: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/outlet-admin/menu/${id}/toggle-status`, {
      method: 'POST',
    }),
  updateOutletAdminMenuStock: (id: string, payload: number | { quantityAdjustment: number; availableQuantity?: number }) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/outlet-admin/menu/${id}/stock`, {
      method: 'POST',
      body: JSON.stringify(typeof payload === 'number' ? { availableQuantity: payload } : payload),
    }),
  getOutletAdminOrders: (params?: { status?: string; date?: string }) => {
    const query = new URLSearchParams();
    if (params?.status) query.append('status', params.status);
    if (params?.date) query.append('date', params.date);
    const queryString = query.toString();
    return apiRequest<{ success: boolean; data: any[] }>(`/outlet-admin/orders${queryString ? `?${queryString}` : ''}`);
  },
  updateOutletAdminOrderStatus: (id: string, status: string, notes?: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/outlet-admin/orders/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, notes }),
    }),
  confirmOutletAdminCashPayment: (id: string, cashierNotes?: string) =>
    apiRequest<{ success: boolean; data: any; message: string }>(`/outlet-admin/orders/${id}/confirm-payment`, {
      method: 'POST',
      body: JSON.stringify({ cashierNotes }),
    }),
  getOutletAdminAnalytics: (period?: string) =>
    apiRequest<{ success: boolean; data: any }>(`/outlet-admin/analytics${period ? `?period=${period}` : ''}`),
  resetDatabase: () =>
    apiRequest<{ success: boolean; message: string }>('/admin/reset-db', {
      method: 'POST',
    }),

  // Notifications
  getNotifications: () =>
    apiRequest<{ success: boolean; data: any[]; unreadCount: number }>('/notifications'),
  markNotificationsRead: (id?: string) =>
    apiRequest<{ success: boolean }>('/notifications/mark-read', {
      method: 'POST',
      body: JSON.stringify({ id }),
    }),

  // Multi-Tenancy (Colleges & Canteens)
  getTenants: () =>
    apiRequest<{
      success: boolean;
      data: {
        scope: any;
        colleges: any[];
        canteens: any[];
        allColleges: any[];
        allCanteens: any[];
        isGlobal: boolean;
        canSwitchCollege: boolean;
        canSwitchCanteen: boolean;
      };
    }>('/tenants'),
  getAllTenants: () =>
    apiRequest<{ success: boolean; data: { colleges: any[]; canteens: any[] } }>('/tenants/all'),
  switchTenant: (collegeId: string, canteenId?: string) =>
    apiRequest<{
      success: boolean;
      data: { college: any; canteen: any; scope: any };
      message: string;
    }>('/tenants/switch', {
      method: 'POST',
      body: JSON.stringify({ collegeId, canteenId }),
    }),
  getTenantComparison: (collegeId?: string) =>
    apiRequest<{
      success: boolean;
      data: { comparison: any[]; totalNetworkRevenue: number; totalNetworkOrders: number };
    }>(collegeId ? `/tenants/comparison?collegeId=${collegeId}` : '/tenants/comparison'),
};
