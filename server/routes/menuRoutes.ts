import { Router, Request, Response } from 'express';
import { db } from '../database/db';
import { RuleEngine } from '../services/ruleEngine';
import { TimeService } from '../services/timeService';
import { optionalAuthenticate, requireCanteenAccess, AuthenticatedRequest } from '../middleware/auth';
import { MenuItem } from '../types';

export const menuRouter = Router();

/**
 * Helper to resolve effective canteen ID from params, query, headers, or authenticated user
 */
function resolveCanteenId(req: AuthenticatedRequest, paramCanteenId?: string): string {
  const isValidCanteen = (cid?: string | null) =>
    Boolean(cid && db.canteens.some((c) => c.id === cid && c.isActive !== false));

  if (paramCanteenId) return paramCanteenId;
  if (req.query.canteenId && typeof req.query.canteenId === 'string' && isValidCanteen(req.query.canteenId)) {
    return req.query.canteenId;
  }
  const headerCanteen = req.headers['x-canteen-id'] as string;
  if (isValidCanteen(headerCanteen)) return headerCanteen;
  if (isValidCanteen(req.user?.canteenId)) return req.user!.canteenId!;
  const userCollegeId = req.user?.collegeId || (req.headers['x-college-id'] as string);
  if (userCollegeId) {
    const c = db.canteens.find((can) => can.collegeId === userCollegeId && can.isActive !== false);
    if (c) return c.id;
  }
  return db.canteens.find((c) => c.isActive !== false)?.id || 'can_main';
}

/**
 * Handler for fetching categories of a specific canteen
 */
const handleGetCategories = (req: AuthenticatedRequest, res: Response) => {
  const canteenId = resolveCanteenId(req, req.params.canteenId);
  const canteen = db.canteens.find((c) => c.id === canteenId && c.isActive !== false);
  if (!canteen) {
    return res.status(404).json({
      success: false,
      code: 'CANTEEN_NOT_FOUND',
      message: `Canteen with ID "${canteenId}" not found or is inactive.`,
    });
  }

  const referenceDate = TimeService.getCurrentDate();
  const canteenStatus = TimeService.getCanteenStatus(referenceDate, canteenId);
  const canteenSettings = db.getCanteenSettings(canteenId);

  // Strictly get categories configured for this canteen
  const categories = db.getCategoriesByCanteen(canteenId);

  const result = categories
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((category) => {
      const status = RuleEngine.checkCategoryAvailability(category.id, referenceDate, canteenSettings);
      return {
        ...category,
        ruleStatus: status,
      };
    });

  return res.json({
    success: true,
    data: result,
    canteenId,
    canteenName: canteen.name,
    canteenStatus,
    serverTimeIST: TimeService.getCurrentTimeIST(referenceDate),
    businessDate: TimeService.getBusinessDate(referenceDate),
  });
};

/**
 * Handler for fetching menu items of a specific canteen
 */
const handleGetMenu = (req: AuthenticatedRequest, res: Response) => {
  const canteenId = resolveCanteenId(req, req.params.canteenId);
  const canteen = db.canteens.find((c) => c.id === canteenId && c.isActive !== false);
  if (!canteen) {
    return res.status(404).json({
      success: false,
      code: 'CANTEEN_NOT_FOUND',
      message: `Canteen with ID "${canteenId}" not found or is inactive.`,
    });
  }

  const { categoryId, search, vegetarianOnly } = req.query as {
    categoryId?: string;
    search?: string;
    vegetarianOnly?: string;
  };

  const referenceDate = TimeService.getCurrentDate();
  const canteenStatus = TimeService.getCanteenStatus(referenceDate, canteenId);
  const canteenSettings = db.getCanteenSettings(canteenId);

  // Strictly get items belonging to this canteen
  let items = db.getMenuItemsByCanteen(canteenId, categoryId);

  // Filter vegetarian
  if (vegetarianOnly === 'true') {
    items = items.filter((item) => item.isVegetarian);
  }

  // Filter search
  if (search && typeof search === 'string') {
    const q = search.toLowerCase();
    items = items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
    );
  }

  // Sort by item displayOrder
  items.sort((a, b) => (a.displayOrder ?? 99) - (b.displayOrder ?? 99));

  // Attach category rule status and item availability status to each item
  const enrichedItems = items.map((item) => {
    const category = db.categories.find((c) => c.id === item.categoryId);
    const categoryStatus = RuleEngine.checkCategoryAvailability(item.categoryId, referenceDate, canteenSettings);
    const itemAvailability = RuleEngine.getItemAvailability(item, referenceDate, canteenSettings);

    return {
      ...item,
      categoryName: category?.name || 'General',
      categoryPrefix: category?.prefix || 'C',
      isOrderable: itemAvailability.isOrderable,
      isSoldOut: itemAvailability.isSoldOut,
      isLowStock: itemAvailability.isLowStock,
      availabilityStatus: itemAvailability.status,
      availabilityReason: itemAvailability.reason,
      categoryRuleStatus: categoryStatus,
    };
  });

  return res.json({
    success: true,
    data: enrichedItems,
    canteenId,
    canteenName: canteen.name,
    canteenStatus,
    serverTimeIST: TimeService.getCurrentTimeIST(referenceDate),
    businessDate: TimeService.getBusinessDate(referenceDate),
  });
};

/**
 * Handler for fetching a single menu item in canteen context
 */
const handleGetMenuItem = (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const canteenId = resolveCanteenId(req, req.params.canteenId);
  const referenceDate = TimeService.getCurrentDate();
  const canteenStatus = TimeService.getCanteenStatus(referenceDate, canteenId);
  const canteenSettings = db.getCanteenSettings(canteenId);

  const defaultMainId = db.canteens.find((c) => c.isActive !== false)?.id || 'can_main';
  const item = db.menuItems.find(
    (m) => m.id === id && (m.canteenId === canteenId || (!m.canteenId && canteenId === defaultMainId))
  );

  if (!item || item.isActive === false) {
    return res.status(404).json({
      success: false,
      code: 'ITEM_NOT_FOUND',
      message: 'Menu item not found in this canteen or is currently inactive.',
    });
  }

  const category = db.categories.find((c) => c.id === item.categoryId);
  const categoryStatus = RuleEngine.checkCategoryAvailability(item.categoryId, referenceDate, canteenSettings);
  const itemAvailability = RuleEngine.getItemAvailability(item, referenceDate, canteenSettings);

  const enrichedItem = {
    ...item,
    categoryName: category?.name || 'General',
    categoryPrefix: category?.prefix || 'C',
    isOrderable: itemAvailability.isOrderable,
    isSoldOut: itemAvailability.isSoldOut,
    isLowStock: itemAvailability.isLowStock,
    availabilityStatus: itemAvailability.status,
    availabilityReason: itemAvailability.reason,
    categoryRuleStatus: categoryStatus,
  };

  return res.json({
    success: true,
    data: enrichedItem,
    canteenId,
    canteenStatus,
    serverTimeIST: TimeService.getCurrentTimeIST(referenceDate),
    businessDate: TimeService.getBusinessDate(referenceDate),
  });
};

/**
 * Handler for canteen status
 */
const handleGetCanteenStatus = (req: AuthenticatedRequest, res: Response) => {
  const canteenId = resolveCanteenId(req, req.params.canteenId);
  const referenceDate = TimeService.getCurrentDate();
  const canteenStatus = TimeService.getCanteenStatus(referenceDate, canteenId);

  return res.json({
    success: true,
    canteenId,
    data: canteenStatus,
  });
};

/**
 * Handler for cart pre-order validation
 */
const handleValidateCart = (req: AuthenticatedRequest, res: Response) => {
  const canteenId = resolveCanteenId(req, req.params.canteenId);
  const { items } = req.body as { items: { menuItemId: string; quantity: number }[] };

  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({
      success: false,
      code: 'EMPTY_CART',
      message: 'Cart is empty. Please supply items to validate.',
    });
  }

  const validation = RuleEngine.validateCartOrderingRules(items, canteenId);
  const referenceDate = TimeService.getCurrentDate();
  const canteenSettings = db.getCanteenSettings(canteenId);
  const defaultMainId = db.canteens.find((c) => c.isActive !== false)?.id || 'can_main';
  const itemDetails = items.map((cartItem) => {
    const menuItem = db.menuItems.find(
      (m) => m.id === cartItem.menuItemId && (m.canteenId === canteenId || (!m.canteenId && canteenId === defaultMainId))
    );
    if (!menuItem) {
      return {
        menuItemId: cartItem.menuItemId,
        exists: false,
        isOrderable: false,
        status: 'ITEM_NOT_FOUND' as const,
      };
    }
    const availability = RuleEngine.getItemAvailability(menuItem, referenceDate, canteenSettings);
    return {
      menuItemId: cartItem.menuItemId,
      name: menuItem.name,
      requestedQuantity: cartItem.quantity,
      availableQuantity: menuItem.availableQuantity,
      exists: true,
      isOrderable: availability.isOrderable && menuItem.availableQuantity >= cartItem.quantity,
      status: availability.status,
      reason: availability.reason,
    };
  });

  return res.json({
    success: validation.valid,
    code: validation.error?.code,
    message: validation.error?.message,
    categoryName: validation.error?.categoryName,
    items: itemDetails,
  });
};

// ---------------------------------------------------------------------------
// CANTEEN CONTEXT SCOPED ROUTES (GET /api/canteens/:canteenId/menu, etc.)
// ---------------------------------------------------------------------------
menuRouter.get('/canteens/:canteenId/categories', optionalAuthenticate, requireCanteenAccess, handleGetCategories);
menuRouter.get('/canteens/:canteenId/menu', optionalAuthenticate, requireCanteenAccess, handleGetMenu);
menuRouter.get('/canteens/:canteenId/canteen-status', optionalAuthenticate, requireCanteenAccess, handleGetCanteenStatus);
menuRouter.get('/canteens/:canteenId/menu/:id', optionalAuthenticate, requireCanteenAccess, handleGetMenuItem);
menuRouter.post('/canteens/:canteenId/menu/validate-cart', optionalAuthenticate, requireCanteenAccess, handleValidateCart);

// ---------------------------------------------------------------------------
// BACKWARD COMPATIBLE ALIAS ROUTES (GET /api/categories, GET /api/menu, etc.)
// ---------------------------------------------------------------------------
menuRouter.get('/categories', optionalAuthenticate, handleGetCategories);
menuRouter.get('/menu', optionalAuthenticate, handleGetMenu);
menuRouter.get('/canteen-status', optionalAuthenticate, handleGetCanteenStatus);
menuRouter.get('/menu/:id', optionalAuthenticate, handleGetMenuItem);
menuRouter.post('/menu/validate-cart', optionalAuthenticate, handleValidateCart);
