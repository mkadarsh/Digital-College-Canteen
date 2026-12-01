import { Router, Response } from 'express';
import { db } from '../database/db';
import {
  authenticate,
  requireRole,
  requirePermission,
  requireOutletAccess,
  AuthenticatedRequest,
  generateSecureToken,
} from '../middleware/auth';
import { TimeService } from '../services/timeService';
import { OrderStateMachine } from '../services/stateMachine';
import { InventoryService } from '../services/inventoryService';
import { createSetupToken } from '../services/passwordService';
import { User, MenuItem, FoodOutlet } from '../types';

export const outletAdminRouter = Router();

// All routes require authentication and SUB_ADMIN, OUTLET_ADMIN, MAIN_ADMIN, or ADMIN
outletAdminRouter.use(authenticate, requireRole('SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN'));

// Helper to determine the target outlet for the requesting user
function getTargetOutlet(req: AuthenticatedRequest): FoodOutlet | null {
  const user = req.user!;
  let outletId = user.foodOutletId || user.canteenId;

  // Main admin can optionally specify outletId via query/header
  if ((user.role === 'MAIN_ADMIN' || user.role === 'ADMIN') && req.query.outletId) {
    outletId = req.query.outletId as string;
  }

  if (!outletId) {
    // Fallback to first active outlet if main admin
    const first = db.canteens.find((c) => c.isActive !== false);
    return first || null;
  }

  return db.canteens.find((c) => c.id === outletId) || null;
}

// GET /api/outlet-admin/outlet
outletAdminRouter.get('/outlet', (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Assigned food outlet not found.' });
  }

  const staffCount = db.users.filter((u) => (u.foodOutletId === outlet.id || u.canteenId === outlet.id) && u.role === 'STAFF').length;
  const menuItemsCount = db.menuItems.filter((m) => m.canteenId === outlet.id && !m.isDeleted).length;

  return res.json({
    success: true,
    data: {
      ...outlet,
      staffCount,
      menuItemsCount,
    },
  });
});

// GET /api/outlet-admin/dashboard (Aggregate Overview for Sub Admin)
outletAdminRouter.get('/dashboard', requirePermission('VIEW_ORDERS', 'VIEW_ANALYTICS'), (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Assigned food outlet not found.' });
  }

  const today = TimeService.getBusinessDate();
  const outletOrders = db.orders.filter((o) => (o.canteenId === outlet.id || (o as any).foodOutletId === outlet.id));
  const todayOrders = outletOrders.filter((o) => o.businessDate === today);

  const todayPaid = todayOrders.filter((o) => o.paymentStatus === 'SUCCESS' && o.orderStatus !== 'CANCELLED');
  const todayRevenue = todayPaid.reduce((s, o) => s + o.total, 0);

  const placedCount = todayOrders.filter((o) => o.orderStatus === 'PLACED').length;
  const preparingCount = todayOrders.filter((o) => o.orderStatus === 'PREPARING').length;
  const readyCount = todayOrders.filter((o) => o.orderStatus === 'READY_FOR_PICKUP').length;
  const claimedCount = todayOrders.filter((o) => o.orderStatus === 'CLAIMED').length;
  const pendingPaymentCount = todayOrders.filter((o) => o.orderStatus === 'PAYMENT_PENDING').length;
  const cancelledCount = todayOrders.filter((o) => o.orderStatus === 'CANCELLED').length;

  const staff = db.users.filter((u) => (u.foodOutletId === outlet.id || u.canteenId === outlet.id) && u.role === 'STAFF');
  const menuItems = db.menuItems.filter((m) => m.canteenId === outlet.id && !m.isDeleted);
  const lowStockCount = menuItems.filter((m) => m.availableQuantity <= m.lowStockThreshold).length;

  const topItems = [...menuItems]
    .sort((a, b) => b.soldQuantity - a.soldQuantity)
    .slice(0, 5)
    .map((m) => ({
      id: m.id,
      name: m.name,
      sold: m.soldQuantity,
      available: m.availableQuantity,
      price: m.price,
    }));

  const recentOrders = todayOrders
    .slice(-10)
    .reverse()
    .map((order) => {
      const items = db.orderItems.filter((oi) => oi.orderId === order.id);
      return {
        ...order,
        items,
        itemCount: items.reduce((acc, it) => acc + it.quantity, 0),
      };
    });

  return res.json({
    success: true,
    data: {
      outlet: {
        ...outlet,
        isOpen: outlet.isOpen ?? true,
        isOperatingDay: outlet.isOperatingDay ?? true,
      },
      metrics: {
        todayOrders: todayOrders.length,
        todayRevenue,
        pendingPaymentCount,
        placedCount,
        preparingCount,
        readyCount,
        claimedCount,
        cancelledCount,
        staffCount: staff.length,
        menuItemsCount: menuItems.length,
        lowStockCount,
      },
      topItems,
      recentOrders,
    },
  });
});

// GET /api/outlet-admin/settings
outletAdminRouter.get('/settings', (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  let settings = db.canteenSettings.find((s) => s.canteenId === outlet.id);
  if (!settings) {
    settings = {
      id: `set_${outlet.id}`,
      canteenId: outlet.id,
      openingTime: outlet.openTime || '08:30',
      closingTime: outlet.closeTime || '17:30',
      lunchCutoffTime: outlet.lunchCutoffTime || '10:30',
      timezone: 'Asia/Kolkata',
      pickupExpiryMinutes: 30,
      enableLiveOrderTracking: false,
      allowCounterPayment: true,
      allowOnlinePayment: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.canteenSettings.push(settings);
    db.save().catch(() => {});
  }

  return res.json({
    success: true,
    data: {
      outlet,
      settings,
    },
  });
});

// PUT /api/outlet-admin/settings
outletAdminRouter.put('/settings', requirePermission('MANAGE_OUTLET_SETTINGS'), async (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const {
    openTime,
    closeTime,
    lunchCutoffTime,
    specialties,
    contactPhone,
    description,
    allowCounterPayment,
    allowOnlinePayment,
  } = req.body;

  const now = new Date().toISOString();
  if (openTime) outlet.openTime = openTime;
  if (closeTime) outlet.closeTime = closeTime;
  if (lunchCutoffTime) outlet.lunchCutoffTime = lunchCutoffTime;
  if (Array.isArray(specialties)) outlet.specialties = specialties;
  if (contactPhone !== undefined) outlet.contactPhone = contactPhone;
  if (description !== undefined) outlet.description = description;
  outlet.updatedAt = now;

  let settings = db.canteenSettings.find((s) => s.canteenId === outlet.id);
  if (settings) {
    if (openTime) settings.openingTime = openTime;
    if (closeTime) settings.closingTime = closeTime;
    if (lunchCutoffTime) settings.lunchCutoffTime = lunchCutoffTime;
    if (allowCounterPayment !== undefined) settings.allowCounterPayment = Boolean(allowCounterPayment);
    if (allowOnlinePayment !== undefined) settings.allowOnlinePayment = Boolean(allowOnlinePayment);
    settings.updatedAt = now;
  }

  db.auditLogs.push({
    id: `log_subadm_set_${Date.now()}`,
    userId: req.user!.id,
    userName: req.user!.name,
    userRole: req.user!.role,
    action: 'OUTLET_UPDATED',
    entity: 'FoodOutlet',
    entityId: outlet.id,
    foodOutletId: outlet.id,
    metadata: { note: 'Outlet settings updated by Sub Admin' },
    timestamp: now,
  });

  await db.save();
  return res.json({ success: true, message: 'Outlet settings updated successfully.', data: { outlet, settings } });
});

// PATCH /api/outlet-admin/toggle-status
outletAdminRouter.patch('/toggle-status', requirePermission('MANAGE_OUTLET_SETTINGS'), async (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const { isOpen, reason } = req.body;
  outlet.isOpen = typeof isOpen === 'boolean' ? isOpen : !outlet.isOpen;
  outlet.updatedAt = new Date().toISOString();

  db.auditLogs.push({
    id: `log_subadm_toggle_${Date.now()}`,
    userId: req.user!.id,
    userName: req.user!.name,
    userRole: req.user!.role,
    action: 'OUTLET_STATUS_TOGGLED',
    entity: 'FoodOutlet',
    entityId: outlet.id,
    foodOutletId: outlet.id,
    metadata: { isOpen: outlet.isOpen, reason: reason || 'Sub Admin toggle' },
    timestamp: new Date().toISOString(),
  });

  await db.save();
  return res.json({ success: true, data: outlet, message: `Outlet is now ${outlet.isOpen ? 'OPEN' : 'CLOSED'}.` });
});

// ==========================================
// STAFF MANAGEMENT (SUB ADMIN FOR THEIR OUTLET)
// ==========================================

// GET /api/outlet-admin/staff
outletAdminRouter.get('/staff', requirePermission('MANAGE_OUTLET_STAFF'), (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const staff = db.users
    .filter((u) => (u.foodOutletId === outlet.id || u.canteenId === outlet.id) && u.role === 'STAFF')
    .map((u) => {
      const activeSetupToken = db.passwordResetTokens.find(
        (t) => t.userId === u.id && t.type === 'SETUP' && !t.usedAt && new Date(t.expiresAt).getTime() > Date.now()
      );

      let status: 'active' | 'pending_activation' | 'deactivated' = 'active';
      if (!u.isActive && activeSetupToken) {
        status = 'pending_activation';
      } else if (!u.isActive) {
        status = 'deactivated';
      }

      return {
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone || '',
        role: u.role,
        status,
        isActive: Boolean(u.isActive),
        lastLoginAt: u.lastLoginAt || null,
        foodOutletId: outlet.id,
        outletName: outlet.name,
        hasPendingActivation: Boolean(activeSetupToken),
        createdAt: u.createdAt,
      };
    });

  return res.json({ success: true, data: staff });
});

// POST /api/outlet-admin/staff
outletAdminRouter.post('/staff', requirePermission('MANAGE_OUTLET_STAFF'), async (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const { name, email, phone } = req.body;
  if (!name || !email) {
    return res.status(400).json({ success: false, code: 'MISSING_FIELDS', message: 'Staff name and email are required.' });
  }

  const cleanEmail = email.toLowerCase().trim();
  const existingUser = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (existingUser) {
    return res.status(400).json({ success: false, code: 'EMAIL_IN_USE', message: `An account with email "${cleanEmail}" already exists.` });
  }

  const now = new Date().toISOString();
  const newStaffId = `usr_staff_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

  const newStaff: User = {
    id: newStaffId,
    name: name.trim(),
    email: cleanEmail,
    role: 'STAFF',
    scopeType: 'OUTLET_STAFF',
    collegeId: outlet.collegeId,
    canteenId: outlet.id,
    foodOutletId: outlet.id,
    allowedColleges: [outlet.collegeId],
    allowedCanteens: [outlet.id],
    phone: phone ? phone.trim() : undefined,
    isActive: false, // Pending activation
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  };

  db.users.push(newStaff);

  // Generate activation token
  const { rawToken } = createSetupToken(newStaff.id);
  const activationUrl = `/activate?token=${rawToken}`;

  db.auditLogs.push({
    id: `log_staff_create_${Date.now()}`,
    userId: req.user!.id,
    userName: req.user!.name,
    userRole: req.user!.role,
    action: 'STAFF_CREATED',
    entity: 'User',
    entityId: newStaff.id,
    foodOutletId: outlet.id,
    metadata: { name: newStaff.name, email: newStaff.email, outlet: outlet.name },
    timestamp: now,
  });

  await db.save();

  console.log(`[AUTH] One-time activation URL for Staff ${newStaff.email}: ${activationUrl}`);

  return res.status(201).json({
    success: true,
    data: {
      id: newStaff.id,
      name: newStaff.name,
      email: newStaff.email,
      phone: newStaff.phone,
      role: newStaff.role,
      foodOutletId: outlet.id,
      outletName: outlet.name,
      status: 'pending_activation',
      activationToken: rawToken,
      activationUrl,
    },
    message: `Staff member created for ${outlet.name}. Activation link generated.`,
  });
});

// PUT /api/outlet-admin/staff/:id
outletAdminRouter.put('/staff/:id', requirePermission('MANAGE_OUTLET_STAFF'), async (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const { id } = req.params;
  const staff = db.users.find(
    (u) => u.id === id && (u.foodOutletId === outlet.id || u.canteenId === outlet.id) && u.role === 'STAFF'
  );

  if (!staff) {
    return res.status(404).json({ success: false, code: 'STAFF_NOT_FOUND', message: 'Staff member not found in your outlet.' });
  }

  const { name, phone } = req.body;
  if (name) staff.name = name.trim();
  if (phone !== undefined) staff.phone = phone.trim();
  staff.updatedAt = new Date().toISOString();

  db.auditLogs.push({
    id: `log_staff_upd_${Date.now()}`,
    userId: req.user!.id,
    userName: req.user!.name,
    userRole: req.user!.role,
    action: 'STAFF_UPDATED',
    entity: 'User',
    entityId: staff.id,
    foodOutletId: outlet.id,
    metadata: { name: staff.name, phone: staff.phone },
    timestamp: new Date().toISOString(),
  });

  await db.save();
  return res.json({ success: true, data: staff, message: 'Staff details updated.' });
});

// PATCH /api/outlet-admin/staff/:id/toggle-status
outletAdminRouter.patch('/staff/:id/toggle-status', requirePermission('MANAGE_OUTLET_STAFF'), async (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const { id } = req.params;
  const staff = db.users.find(
    (u) => u.id === id && (u.foodOutletId === outlet.id || u.canteenId === outlet.id) && u.role === 'STAFF'
  );

  if (!staff) {
    return res.status(404).json({ success: false, code: 'STAFF_NOT_FOUND', message: 'Staff member not found in your outlet.' });
  }

  const { isActive } = req.body;
  staff.isActive = typeof isActive === 'boolean' ? isActive : !staff.isActive;
  staff.updatedAt = new Date().toISOString();

  if (!staff.isActive) {
    for (const session of db.userSessions) {
      if (session.userId === staff.id && !session.revokedAt) {
        session.revokedAt = new Date().toISOString();
      }
    }
  }

  const action = staff.isActive ? 'STAFF_ACTIVATED' : 'STAFF_DEACTIVATED';
  db.auditLogs.push({
    id: `log_staff_toggle_${Date.now()}`,
    userId: req.user!.id,
    userName: req.user!.name,
    userRole: req.user!.role,
    action,
    entity: 'User',
    entityId: staff.id,
    foodOutletId: outlet.id,
    metadata: { isActive: staff.isActive },
    timestamp: new Date().toISOString(),
  });

  await db.save();
  return res.json({
    success: true,
    data: { id: staff.id, isActive: staff.isActive },
    message: `Staff account ${staff.isActive ? 'activated' : 'deactivated'}.`,
  });
});

// POST /api/outlet-admin/staff/:id/resend-activation
outletAdminRouter.post('/staff/:id/resend-activation', requirePermission('MANAGE_OUTLET_STAFF'), async (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const { id } = req.params;
  const staff = db.users.find(
    (u) => u.id === id && (u.foodOutletId === outlet.id || u.canteenId === outlet.id) && u.role === 'STAFF'
  );

  if (!staff) {
    return res.status(404).json({ success: false, code: 'STAFF_NOT_FOUND', message: 'Staff member not found in your outlet.' });
  }

  const { rawToken } = createSetupToken(staff.id);
  const activationUrl = `/activate?token=${rawToken}`;

  db.auditLogs.push({
    id: `log_staff_resend_${Date.now()}`,
    userId: req.user!.id,
    userName: req.user!.name,
    userRole: req.user!.role,
    action: 'STAFF_UPDATED',
    entity: 'User',
    entityId: staff.id,
    foodOutletId: outlet.id,
    metadata: { note: 'Activation link resent to staff' },
    timestamp: new Date().toISOString(),
  });

  await db.save();
  console.log(`[AUTH] Resent activation URL for Staff ${staff.email}: ${activationUrl}`);
  return res.json({ success: true, activationToken: rawToken, activationUrl, message: 'New activation link generated.' });
});

// ==========================================
// OUTLET ANALYTICS (TODAY'S STATS & POPULAR ITEMS)
// ==========================================

// GET /api/outlet-admin/analytics
outletAdminRouter.get('/analytics', requirePermission('VIEW_ANALYTICS'), (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const today = TimeService.getBusinessDate();
  const outletOrders = db.orders.filter((o) => o.canteenId === outlet.id);
  const todayOrders = outletOrders.filter((o) => o.businessDate === today);

  const todayPaid = todayOrders.filter((o) => o.paymentStatus === 'SUCCESS' && o.orderStatus !== 'CANCELLED');
  const todayRevenue = todayPaid.reduce((s, o) => s + o.total, 0);

  const pendingCount = todayOrders.filter((o) => o.orderStatus === 'PLACED').length;
  const preparingCount = todayOrders.filter((o) => o.orderStatus === 'PREPARING').length;
  const readyCount = todayOrders.filter((o) => o.orderStatus === 'READY_FOR_PICKUP').length;
  const claimedCount = todayOrders.filter((o) => o.orderStatus === 'CLAIMED').length;
  const cancelledCount = todayOrders.filter((o) => o.orderStatus === 'CANCELLED').length;

  // Popular items
  const menuItems = db.menuItems.filter((m) => m.canteenId === outlet.id && !m.isDeleted);
  const topItems = [...menuItems]
    .sort((a, b) => b.soldQuantity - a.soldQuantity)
    .slice(0, 5)
    .map((m) => ({
      id: m.id,
      name: m.name,
      sold: m.soldQuantity,
      available: m.availableQuantity,
      price: m.price,
    }));

  return res.json({
    success: true,
    data: {
      outlet: { id: outlet.id, name: outlet.name, code: outlet.code, isOpen: outlet.isOpen },
      metrics: {
        todayOrders: todayOrders.length,
        todayRevenue,
        pendingCount,
        preparingCount,
        readyCount,
        claimedCount,
        cancelledCount,
        totalMenuItems: menuItems.length,
      },
      topItems,
    },
  });
});

// ==========================================
// MENU MANAGEMENT FOR OUTLET
// ==========================================

// GET /api/outlet-admin/menu
outletAdminRouter.get('/menu', (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const items = db.menuItems.filter((m) => m.canteenId === outlet.id && !m.isDeleted);
  return res.json({ success: true, data: items });
});

// POST /api/outlet-admin/menu
outletAdminRouter.post('/menu', requirePermission('MANAGE_MENU'), async (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const { name, price, categoryId, availableQuantity = 20, maxDailyQuantity = 50, lowStockThreshold = 5, preparationTimeMinutes = 5, isVegetarian = true, imageUrl } = req.body;
  if (!name || price === undefined || !categoryId) {
    return res.status(400).json({ success: false, code: 'MISSING_FIELDS', message: 'Name, price, and categoryId are required.' });
  }

  const now = new Date().toISOString();
  const newItemId = `item_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

  const newItem: MenuItem = {
    id: newItemId,
    collegeId: outlet.collegeId,
    canteenId: outlet.id,
    name: name.trim(),
    description: req.body.description || '',
    price: Number(price),
    categoryId,
    availableQuantity: Number(availableQuantity),
    maxDailyQuantity: Number(maxDailyQuantity),
    lowStockThreshold: Number(lowStockThreshold),
    preparationTimeMinutes: Number(preparationTimeMinutes),
    isVegetarian: Boolean(isVegetarian),
    isAvailable: true,
    reservedQuantity: 0,
    soldQuantity: 0,
    dailyRestockQuantity: Number(maxDailyQuantity || availableQuantity),
    autoRestockEnabled: true,
    imageUrl: imageUrl || '',
    isDeleted: false,
    createdAt: now,
    updatedAt: now,
  };

  db.menuItems.push(newItem);

  db.auditLogs.push({
    id: `log_menu_create_${Date.now()}`,
    userId: req.user!.id,
    userName: req.user!.name,
    userRole: req.user!.role,
    action: 'MENU_ITEM_CREATED',
    entity: 'MenuItem',
    entityId: newItemId,
    foodOutletId: outlet.id,
    metadata: { name: newItem.name, price: newItem.price },
    timestamp: now,
  });

  await db.save();
  return res.status(201).json({ success: true, data: newItem, message: `Menu item "${newItem.name}" created.` });
});

// PUT /api/outlet-admin/menu/:id
outletAdminRouter.put('/menu/:id', requirePermission('MANAGE_MENU'), async (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const { id } = req.params;
  const item = db.menuItems.find((m) => m.id === id && m.canteenId === outlet.id && !m.isDeleted);
  if (!item) {
    return res.status(404).json({ success: false, code: 'ITEM_NOT_FOUND', message: 'Menu item not found in your outlet.' });
  }

  const { name, price, description, availableQuantity, isAvailable, preparationTimeMinutes, isVegetarian } = req.body;
  if (name) item.name = name.trim();
  if (price !== undefined) item.price = Number(price);
  if (description !== undefined) item.description = description;
  if (availableQuantity !== undefined) item.availableQuantity = Number(availableQuantity);
  if (isAvailable !== undefined) item.isAvailable = Boolean(isAvailable);
  if (preparationTimeMinutes !== undefined) item.preparationTimeMinutes = Number(preparationTimeMinutes);
  if (isVegetarian !== undefined) item.isVegetarian = Boolean(isVegetarian);
  item.updatedAt = new Date().toISOString();

  await db.save();
  if (availableQuantity !== undefined) {
    await InventoryService.evaluateAndNotifyLowStock([item], { reason: 'Outlet admin stock update' });
  }
  return res.json({ success: true, data: item, message: 'Menu item updated.' });
});

// PATCH /api/outlet-admin/menu/:id/toggle
outletAdminRouter.patch('/menu/:id/toggle', requirePermission('MANAGE_MENU', 'MANAGE_INVENTORY'), async (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const { id } = req.params;
  const item = db.menuItems.find((m) => m.id === id && m.canteenId === outlet.id);
  if (!item) {
    return res.status(404).json({ success: false, code: 'ITEM_NOT_FOUND', message: 'Menu item not found in your outlet.' });
  }

  item.isAvailable = !item.isAvailable;
  item.updatedAt = new Date().toISOString();

  await db.save();
  return res.json({ success: true, data: item, message: `Item is now ${item.isAvailable ? 'AVAILABLE' : '86-ed (UNAVAILABLE)'}.` });
});

// DELETE /api/outlet-admin/menu/:id
outletAdminRouter.delete('/menu/:id', requirePermission('MANAGE_MENU'), async (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const { id } = req.params;
  const item = db.menuItems.find((m) => m.id === id && m.canteenId === outlet.id);
  if (!item) {
    return res.status(404).json({ success: false, code: 'ITEM_NOT_FOUND', message: 'Menu item not found in your outlet.' });
  }

  item.isDeleted = true;
  item.isAvailable = false;
  item.updatedAt = new Date().toISOString();

  await db.save();
  return res.json({ success: true, message: 'Menu item removed.' });
});

// ==========================================
// ORDERS & LIVE QUEUE FOR OUTLET
// ==========================================

// GET /api/outlet-admin/orders
outletAdminRouter.get('/orders', requirePermission('VIEW_ORDERS'), (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const today = TimeService.getBusinessDate();
  const orders = db.orders
    .filter((o) => o.canteenId === outlet.id && (o.businessDate === today || ['PAYMENT_PENDING', 'PLACED', 'PREPARING', 'READY_FOR_PICKUP'].includes(o.orderStatus)))
    .map((o) => {
      const items = db.orderItems.filter((oi) => oi.orderId === o.id);
      const payment = db.payments.find((p) => p.id === o.paymentId || p.orderId === o.id);
      return {
        ...o,
        items,
        payment,
        itemCount: items.reduce((acc, it) => acc + it.quantity, 0),
      };
    });

  return res.json({ success: true, data: orders });
});

// POST /api/outlet-admin/orders/:id/confirm-payment
outletAdminRouter.post('/orders/:id/confirm-payment', requirePermission('CONFIRM_PAYMENTS'), async (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const { id } = req.params;
  const order = db.orders.find((o) => o.id === id && o.canteenId === outlet.id);
  if (!order) {
    return res.status(404).json({ success: false, code: 'ORDER_NOT_FOUND', message: 'Order not found in this outlet.' });
  }

  const result = await OrderStateMachine.confirmCounterPayment(order.id, req.user!);
  if (!result.success) {
    return res.status(400).json({ success: false, code: 'PAYMENT_CONFIRM_FAILED', message: result.error?.message || 'Failed to confirm payment.' });
  }

  return res.json({ success: true, data: result.order, message: 'Counter payment confirmed.' });
});

// POST /api/outlet-admin/orders/:id/advance-status
outletAdminRouter.post('/orders/:id/advance-status', requirePermission('PREPARE_ORDERS', 'VERIFY_TOKENS'), async (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const { id } = req.params;
  const order = db.orders.find((o) => o.id === id && o.canteenId === outlet.id);
  if (!order) {
    return res.status(404).json({ success: false, code: 'ORDER_NOT_FOUND', message: 'Order not found in this outlet.' });
  }

  const { nextStatus } = req.body;
  if (!['PREPARING', 'READY_FOR_PICKUP', 'CLAIMED'].includes(nextStatus)) {
    return res.status(400).json({ success: false, code: 'INVALID_STATUS', message: 'Invalid nextStatus.' });
  }

  let result;
  if (nextStatus === 'PREPARING') {
    result = await OrderStateMachine.startPreparing(order.id, req.user!);
  } else if (nextStatus === 'READY_FOR_PICKUP') {
    result = await OrderStateMachine.markReady(order.id, req.user!);
  } else if (nextStatus === 'CLAIMED') {
    result = await OrderStateMachine.claimOrder(order.id, req.user!, 'Counter-1');
  }

  if (!result?.success) {
    return res.status(400).json({ success: false, code: 'TRANSITION_FAILED', message: result?.error?.message || 'Status transition failed.' });
  }

  return res.json({ success: true, data: result.order, message: `Order status advanced to ${nextStatus}.` });
});

// POST /api/outlet-admin/orders/:id/cancel
outletAdminRouter.post('/orders/:id/cancel', requirePermission('CANCEL_ORDERS'), async (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const { id } = req.params;
  const order = db.orders.find((o) => o.id === id && o.canteenId === outlet.id);
  if (!order) {
    return res.status(404).json({ success: false, code: 'ORDER_NOT_FOUND', message: 'Order not found in this outlet.' });
  }

  const { reason } = req.body;
  const result = await OrderStateMachine.cancelOrderByStaff(order.id, req.user!, reason || 'Cancelled by outlet administration');
  if (!result.success) {
    return res.status(400).json({ success: false, code: 'CANCEL_FAILED', message: result.error?.message || 'Failed to cancel order.' });
  }

  return res.json({ success: true, data: result.order, message: 'Order cancelled successfully.' });
});

// POST /api/outlet-admin/tokens/dispose-eod (Dispose active EOD tokens for assigned outlet)
outletAdminRouter.post('/tokens/dispose-eod', requirePermission('VERIFY_TOKENS', 'MANAGE_OUTLET_SETTINGS'), async (req: AuthenticatedRequest, res: Response) => {
  const outlet = getTargetOutlet(req);
  if (!outlet) {
    return res.status(404).json({ success: false, code: 'OUTLET_NOT_FOUND', message: 'Food outlet not found.' });
  }

  const forceSameDay = req.body?.forceSameDay !== undefined ? Boolean(req.body.forceSameDay) : true;
  const user = req.user!;

  const result = await OrderStateMachine.disposeEodTokens({
    forceSameDay,
    canteenId: outlet.id,
    collegeId: outlet.collegeId,
    triggeredBy: {
      id: user.id,
      name: user.name,
      role: user.role,
    },
  });

  return res.json({
    success: true,
    data: result,
    message:
      result.disposedCount > 0
        ? `Disposed ${result.disposedCount} active EOD token(s) for ${outlet.name}.`
        : `No active uncollected tokens remaining for ${outlet.name}.`,
  });
});
