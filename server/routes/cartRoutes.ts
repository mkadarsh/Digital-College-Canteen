import { Router, Response } from 'express';
import { db } from '../database/db';
import { RuleEngine } from '../services/ruleEngine';
import { TimeService } from '../services/timeService';
import { optionalAuthenticate, AuthenticatedRequest } from '../middleware/auth';

export const cartRouter = Router();

// POST /api/cart/quote
cartRouter.post('/quote', optionalAuthenticate, (req: AuthenticatedRequest, res: Response) => {
  const { items, canteenId: reqCanteenId } = req.body as {
    items: { menuItemId: string; quantity: number }[];
    canteenId?: string;
  };

  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({
      success: false,
      code: 'EMPTY_CART',
      message: 'Cart is empty.',
    });
  }

  const firstItem = db.menuItems.find((m) => m.id === items[0]?.menuItemId);
  const defaultCanteenId = db.canteens[0]?.id || 'can_main';
  const targetCanteenId = reqCanteenId || firstItem?.canteenId || defaultCanteenId;

  // Validate ordering rules first using target canteen settings
  const ruleCheck = RuleEngine.validateCartOrderingRules(items, targetCanteenId);
  if (!ruleCheck.valid) {
    return res.status(400).json({
      success: false,
      code: ruleCheck.error?.code || 'ORDERING_CLOSED',
      message: ruleCheck.error?.message || 'Ordering is currently closed for one or more items.',
      categoryName: ruleCheck.error?.categoryName,
      itemId: ruleCheck.error?.itemId,
      available: ruleCheck.error?.available,
    });
  }

  let subtotal = 0;
  const verifiedItems = [];
  const categoryIds = new Set<string>();

  for (const item of items) {
    if (item.quantity <= 0) continue;
    const menuItem = db.menuItems.find((m) => m.id === item.menuItemId);
    if (!menuItem) {
      return res.status(404).json({
        success: false,
        code: 'ITEM_NOT_FOUND',
        message: `Item with id ${item.menuItemId} was not found.`,
      });
    }

    if (!menuItem.isAvailable || menuItem.availableQuantity < item.quantity) {
      return res.status(400).json({
        success: false,
        code: menuItem.availableQuantity === 0 ? 'ITEM_SOLD_OUT' : 'INSUFFICIENT_STOCK',
        message: `Not enough stock for "${menuItem.name}". Available: ${menuItem.availableQuantity}`,
        available: menuItem.availableQuantity,
      });
    }

    const itemSubtotal = menuItem.price * item.quantity;
    subtotal += itemSubtotal;
    categoryIds.add(menuItem.categoryId);

    verifiedItems.push({
      menuItemId: menuItem.id,
      name: menuItem.name,
      unitPrice: menuItem.price,
      quantity: item.quantity,
      subtotal: itemSubtotal,
      imageUrl: menuItem.imageUrl,
      isVegetarian: menuItem.isVegetarian,
      categoryId: menuItem.categoryId,
    });
  }

  const taxRate = (db.systemSettings.taxRatePercent || 0) / 100;
  const tax = Math.round(subtotal * taxRate);
  const serviceFee = db.systemSettings.serviceFee || 0;
  const total = subtotal + tax + serviceFee;

  return res.json({
    success: true,
    data: {
      items: verifiedItems,
      subtotal,
      tax,
      serviceFee,
      total,
      itemCount: verifiedItems.reduce((acc, it) => acc + it.quantity, 0),
      categoryIds: Array.from(categoryIds),
      serverTimeIST: TimeService.getCurrentTimeIST(),
      businessDate: TimeService.getBusinessDate(),
      authenticated: Boolean(req.user),
      userRole: req.user?.role || null,
      emailVerified: Boolean(req.user?.emailVerified),
    },
  });
});
