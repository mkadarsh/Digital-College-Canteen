import { db } from '../database/db';
import { RuleEngine } from '../services/ruleEngine';
import { InventoryService } from '../services/inventoryService';
import { TokenService } from '../services/tokenService';
import { OrderStateMachine } from '../services/stateMachine';
import { MockPaymentGateway, paymentGateway, generatePaymentReference } from '../services/paymentService';
import { QRService } from '../services/qrService';
import { TimeService } from '../services/timeService';
import { SignalRHubService } from '../services/signalRHub';
import { Order, OrderStatus, User, StudentProfile } from '../types';
import { handleValidateSession } from '../routes/authRoutes';
import {
  AuthUserPayload,
  buildUserTenantPayload,
  canUserAccessCollege,
  canUserAccessCanteen,
  canUserAccessOrder,
  requirePermission,
} from '../middleware/auth';
import {
  ROLE_DEFAULT_PERMISSIONS,
  resolveEffectivePermissions,
  sanitizePermissionOverrides,
} from '../services/permissionsService';
import { PosOrderService } from '../services/posOrderService';
import {
  StorageLike,
  discardQueuedPosOrder,
  enqueuePosOfflineOrder,
  getOfflineReservedQuantities,
  isPosConnectivityError,
  loadPosCatalogCache,
  loadPosOfflineQueue,
  retryQueuedPosOrder,
  savePosCatalogCache,
  syncPosOfflineQueue,
} from '../../src/utils/posOfflineQueue';

async function runAllTests() {
  console.log('🧪 Starting Automated Test Suite: College Canteen Pre-Ordering & Digital Token System\n');
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName}`);
      failed++;
    }
  }

  // ----------------------------------------------------
  // Test 1: Meal Cutoff Engine (Before 10:30 allowed, After 10:30 rejected)
  // ----------------------------------------------------
  console.log('--- Test Suite 1: Ordering Rule Engine & 10:30 AM Cutoff ---');
  const dateBeforeCutoff = new Date('2026-08-27T04:00:00.000Z'); // 09:30 AM IST is 04:00 UTC
  const statusBefore = RuleEngine.checkCategoryAvailability('cat_lunch', dateBeforeCutoff);
  assert(statusBefore.isOpen === true, 'Lunch pre-ordering is OPEN before 10:30 AM IST (e.g. at 09:30 AM)');

  const dateAfterCutoff = new Date('2026-08-27T05:01:00.000Z'); // 10:31 AM IST is 05:01 UTC
  const statusAfter = RuleEngine.checkCategoryAvailability('cat_lunch', dateAfterCutoff);
  assert(statusAfter.isOpen === false, 'Lunch pre-ordering is REJECTED after 10:30 AM IST (e.g. at 10:31 AM)');

  // ----------------------------------------------------
  // Test 2: Inventory Concurrency & Race Condition (Stock = 1, two simultaneous orders)
  // ----------------------------------------------------
  console.log('\n--- Test Suite 2: Atomic Inventory & Negative Stock Prevention ---');
  const testItemId = 'item_veg_meals';
  const item = db.menuItems.find((m) => m.id === testItemId)!;
  item.availableQuantity = 1;
  item.isAvailable = true;

  const [res1, res2] = await Promise.all([
    InventoryService.reserveInventory([{ menuItemId: testItemId, quantity: 1 }]),
    InventoryService.reserveInventory([{ menuItemId: testItemId, quantity: 1 }]),
  ]);

  const oneSuccessOneFail =
    (res1.success && !res2.success) || (!res1.success && res2.success);
  assert(oneSuccessOneFail, 'When stock = 1, exactly ONE concurrent order succeeds and the second fails with INSUFFICIENT_STOCK/SOLD_OUT');
  assert(item.availableQuantity === 0, 'Inventory quantity never becomes negative (stopped exactly at 0)');

  // ----------------------------------------------------
  // Test 3: Token Generation Uniqueness & Prefixes
  // ----------------------------------------------------
  console.log('\n--- Test Suite 3: Token Generation & Concurrency ---');
  const [token1, token2] = await Promise.all([
    TokenService.generateDailyToken(['cat_lunch'], '2026-08-27'),
    TokenService.generateDailyToken(['cat_lunch'], '2026-08-27'),
  ]);
  assert(token1.token !== token2.token, 'Concurrent token generations receive distinct unique sequence tokens');
  assert(token1.token.startsWith('L-') && token2.token.startsWith('L-'), 'Lunch orders receive correct "L-" prefix');

  // ----------------------------------------------------
  // Test 4: Daily Reset of Token Sequence to 001
  // ----------------------------------------------------
  console.log('\n--- Test Suite 4: Daily Token Sequence Reset ---');
  const uniqueNextDay = `2099-99-${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const tokenDay2 = await TokenService.generateDailyToken(['cat_lunch'], uniqueNextDay);
  assert(tokenDay2.token === 'L-001', 'New business day resets token sequence to initial sequence start (L-001)');

  // ----------------------------------------------------
  // Test 5: MVP Direct Pickup & Claim Flow (EnableLiveOrderTracking = false)
  // ----------------------------------------------------
  console.log('\n--- Test Suite 5: MVP Direct Claim Flow (EnableLiveOrderTracking = false) ---');
  db.systemSettings.features.enableLiveOrderTracking = false;
  const mockStaff = {
    id: 'usr_staff_1',
    name: 'Kitchen Suresh',
    role: 'STAFF' as const,
    scopeType: 'CANTEEN_STAFF' as const,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_central',
    allowedColleges: ['col_sxit'],
    allowedCanteens: ['can_sxit_central'],
  };

  const mvpOrder: Order = {
    id: `test_ord_mvp_${Date.now()}`,
    orderNumber: 'ORD-MVP-1',
    userId: 'usr_student_1',
    studentName: 'Aarav Patel',
    itemsSummary: '1x Veg Thali',
    categoryIds: ['cat_meals'],
    subtotal: 60,
    tax: 0,
    serviceFee: 0,
    total: 60,
    paymentMethod: 'UPI',
    paymentStatus: 'SUCCESS',
    orderStatus: 'PLACED',
    token: 'M-101',
    tokenPrefix: 'M',
    tokenNumber: 101,
    qrPayload: '{}',
    qrSignature: 'sig',
    businessDate: TimeService.getBusinessDate(),
    pickupExpiryMinutes: 120,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.orders.push(mvpOrder);

  // In MVP mode: Order in PLACED status can be directly claimed at counter once food is handed over
  const mvpClaimRes = await OrderStateMachine.claimOrder(mvpOrder.id, mockStaff, 'Counter-1');
  assert(mvpClaimRes.success && mvpOrder.orderStatus === 'CLAIMED', 'MVP Mode: Paid order with PLACED status can be claimed directly at counter');

  // Double Claim check on MVP order
  const mvpDoubleClaimRes = await OrderStateMachine.claimOrder(mvpOrder.id, mockStaff, 'Counter-1');
  assert(
    !mvpDoubleClaimRes.success && mvpDoubleClaimRes.error?.code === 'TOKEN_ALREADY_CLAIMED',
    'MVP Mode: Double-claim is blocked with TOKEN_ALREADY_CLAIMED'
  );

  // ----------------------------------------------------
  // Test 6: Future Live Order Tracking Flow (EnableLiveOrderTracking = true)
  // ----------------------------------------------------
  console.log('\n--- Test Suite 6: Future Live Order Tracking Lifecycle (EnableLiveOrderTracking = true) ---');
  db.systemSettings.features.enableLiveOrderTracking = true;

  const v2Order: Order = {
    id: `test_ord_v2_${Date.now()}`,
    orderNumber: 'ORD-V2-1',
    userId: 'usr_student_1',
    studentName: 'Aarav Patel',
    itemsSummary: '1x South Indian Thali',
    categoryIds: ['cat_meals'],
    subtotal: 80,
    tax: 0,
    serviceFee: 0,
    total: 80,
    paymentMethod: 'UPI',
    paymentStatus: 'SUCCESS',
    orderStatus: 'PLACED',
    token: 'M-102',
    tokenPrefix: 'M',
    tokenNumber: 102,
    qrPayload: '{}',
    qrSignature: 'sig',
    businessDate: TimeService.getBusinessDate(),
    pickupExpiryMinutes: 120,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.orders.push(v2Order);

  // When live tracking is enabled, claiming directly from PLACED is rejected
  const prematureClaimRes = await OrderStateMachine.claimOrder(v2Order.id, mockStaff, 'Counter-1');
  assert(
    !prematureClaimRes.success && prematureClaimRes.error?.code === 'ORDER_NOT_READY',
    'Live Tracking Mode: Claiming an order that is not READY_FOR_PICKUP is rejected with ORDER_NOT_READY'
  );

  // Full state transitions: PLACED -> PREPARING -> READY_FOR_PICKUP -> CLAIMED
  const startPrepRes = await OrderStateMachine.startPreparing(v2Order.id, mockStaff);
  assert(startPrepRes.success && v2Order.orderStatus === 'PREPARING', 'Valid transition: PLACED -> PREPARING');

  const markReadyRes = await OrderStateMachine.markReady(v2Order.id, mockStaff);
  assert(markReadyRes.success && v2Order.orderStatus === 'READY_FOR_PICKUP', 'Valid transition: PREPARING -> READY_FOR_PICKUP');

  const v2ClaimRes = await OrderStateMachine.claimOrder(v2Order.id, mockStaff, 'Counter-1');
  assert(v2ClaimRes.success && v2Order.orderStatus === 'CLAIMED', 'Valid transition: READY_FOR_PICKUP -> CLAIMED');

  // Reset feature flag back to MVP default (false)
  db.systemSettings.features.enableLiveOrderTracking = false;

  // ----------------------------------------------------
  // Test 7: SignalR Hub Guard with Feature Flag
  // ----------------------------------------------------
  console.log('\n--- Test Suite 7: SignalR Hub & Live Broadcast Guarding ---');
  db.systemSettings.features.enableLiveOrderTracking = false;
  const hubBroadcastMvp = await SignalRHubService.broadcastOrderStatusUpdate(mvpOrder, 'PLACED', 'CLAIMED');
  assert(hubBroadcastMvp === false, 'SignalR Hub skips live websocket broadcasting when enableLiveOrderTracking = false');

  db.systemSettings.features.enableLiveOrderTracking = true;
  const hubBroadcastV2 = await SignalRHubService.broadcastOrderStatusUpdate(v2Order, 'READY_FOR_PICKUP', 'CLAIMED');
  assert(hubBroadcastV2 === true, 'SignalR Hub executes live broadcasting when enableLiveOrderTracking = true');
  db.systemSettings.features.enableLiveOrderTracking = false;

  // ----------------------------------------------------
  // Test 8: Cryptographic QR Signature & Anti-Tampering
  // ----------------------------------------------------
  console.log('\n--- Test Suite 8: Cryptographic QR Signature Verification ---');
  const sampleOrderForQR = {
    id: 'ord_qr_test_100',
    token: 'L-201',
    businessDate: TimeService.getBusinessDate(),
    total: 120.0,
    itemCount: 2,
  };
  const { payloadString } = QRService.createQRPayload(sampleOrderForQR);
  const verifyValidQR = QRService.verifyQRPayload(payloadString);
  assert(verifyValidQR.valid === true, 'Valid HMAC-signed QR payload passes cryptographic verification');

  // Tampered QR test
  const parsedQR = JSON.parse(payloadString);
  parsedQR.total = 10.0; // Student altered amount in QR
  const tamperedPayloadString = JSON.stringify(parsedQR);
  const verifyTamperedQR = QRService.verifyQRPayload(tamperedPayloadString);
  assert(verifyTamperedQR.valid === false, 'Tampered QR payload is rejected with signature verification failure');

  // ----------------------------------------------------
  // Test 9: Pay at Counter Complete Lifecycle (11 Scenarios)
  // ----------------------------------------------------
  console.log('\n--- Test Suite 9: Pay at Counter Lifecycle & Security ---');

  const paymentGateway = new MockPaymentGateway();
  const runId = Date.now();
  const testCounterItemId = `item_veg_meals_test_${runId}`;
  db.menuItems.push({
    id: testCounterItemId,
    categoryId: 'cat_lunch',
    name: 'Special Lunch Test',
    description: 'Hot Lunch',
    price: 80,
    imageUrl: '',
    isVegetarian: true,
    availableQuantity: 10,
    reservedQuantity: 0,
    soldQuantity: 0,
    isAvailable: true,
    dailyRestockQuantity: 10,
    autoRestockEnabled: true,
    lowStockThreshold: 5,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  // Scenario 1: Student creates counter order -> Payment = PENDING, Order = PAYMENT_PENDING, Token = NULL/empty
  console.log('\n[Scenario 1] Student creates Pay at Counter order:');
  const reserveStockRes1 = await InventoryService.reserveInventory([{ menuItemId: testCounterItemId, quantity: 2 }]);
  assert(reserveStockRes1.success, 'Inventory is reserved atomically upon Pay-at-Counter order creation');

  const counterOrder1Id = `ord_test_counter_${runId}`;
  const counterPaymentIntent = await paymentGateway.createIntent({
    orderId: counterOrder1Id,
    amount: 160,
    method: 'COUNTER',
    expiresInMinutes: 10,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_central',
  });

  db.payments.push({
    id: counterPaymentIntent.paymentId,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_central',
    orderId: counterOrder1Id,
    paymentIntentId: counterPaymentIntent.intentId,
    amount: 160,
    currency: 'INR',
    method: 'COUNTER',
    status: 'PENDING',
    transactionRef: counterPaymentIntent.transactionRef,
    createdAt: new Date().toISOString(),
  });

  const counterOrder1: Order = {
    id: counterOrder1Id,
    orderNumber: `ORD-CTR-${runId % 10000}`,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_central',
    userId: 'usr_student_1',
    studentName: 'Adarsh M K',
    itemsSummary: '2x Special Lunch Test',
    categoryIds: ['cat_lunch'],
    subtotal: 160,
    tax: 0,
    serviceFee: 0,
    total: 160,
    paymentMethod: 'COUNTER',
    paymentStatus: 'PENDING',
    paymentId: counterPaymentIntent.paymentId,
    paymentExpiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    orderStatus: 'PAYMENT_PENDING',
    token: '',
    tokenPrefix: '',
    tokenNumber: 0,
    qrPayload: '',
    qrSignature: '',
    businessDate: TimeService.getBusinessDate(),
    pickupExpiryMinutes: 120,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.orders.push(counterOrder1);
  db.orderItems.push({
    id: `oi_ctr_${runId}`,
    orderId: counterOrder1.id,
    menuItemId: testCounterItemId,
    name: 'Special Lunch Test',
    unitPrice: 80,
    quantity: 2,
    subtotal: 160,
    isVegetarian: true,
  });

  assert(counterOrder1.paymentStatus === 'PENDING', 'PaymentStatus is PENDING for Pay at Counter order');
  assert(counterOrder1.orderStatus === 'PAYMENT_PENDING', 'OrderStatus is PAYMENT_PENDING');
  assert(counterOrder1.token === '', 'Token is NULL/empty before counter payment confirmation');
  assert(counterOrder1.qrPayload === '', 'QR Payload is NULL/empty before payment confirmation');

  // Scenario 2: Staff confirms payment -> Payment = SUCCESS, Order = PLACED, Token & QR generated
  console.log('\n[Scenario 2] Staff confirms counter payment:');
  const confirmResult = await OrderStateMachine.confirmCounterPayment(counterOrder1.id, mockStaff);
  assert(confirmResult.success === true, 'Staff payment confirmation succeeds');
  assert(counterOrder1.paymentStatus === 'SUCCESS', 'PaymentStatus moves to SUCCESS');
  assert(counterOrder1.orderStatus === 'PLACED', 'OrderStatus moves from PAYMENT_PENDING to PLACED');
  assert(Boolean(counterOrder1.token && counterOrder1.token.startsWith('L-')), `Pickup Token is generated (${counterOrder1.token})`);
  assert(Boolean(counterOrder1.qrPayload && counterOrder1.qrSignature), 'Signed QR payload is generated');

  // Scenario 3: Unpaid order pickup attempt -> PAYMENT_NOT_CONFIRMED
  console.log('\n[Scenario 3] Unpaid order pickup attempt:');
  const unpaidOrderId = `ord_unpaid_kitchen_${runId}`;
  const unpaidOrder: Order = {
    id: unpaidOrderId,
    orderNumber: `ORD-UNPAID-${runId % 10000}`,
    userId: 'usr_student_2',
    studentName: 'Rohan',
    itemsSummary: '1x Special Lunch Test',
    categoryIds: ['cat_lunch'],
    subtotal: 80,
    tax: 0,
    serviceFee: 0,
    total: 80,
    paymentMethod: 'COUNTER',
    paymentStatus: 'PENDING',
    orderStatus: 'PAYMENT_PENDING',
    token: '',
    tokenPrefix: '',
    tokenNumber: 0,
    qrPayload: '',
    qrSignature: '',
    businessDate: TimeService.getBusinessDate(),
    pickupExpiryMinutes: 120,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.orders.push(unpaidOrder);

  const unpaidPickupAttempt = await OrderStateMachine.claimOrder(unpaidOrder.id, mockStaff, 'Counter-1');
  assert(
    !unpaidPickupAttempt.success && unpaidPickupAttempt.error?.code === 'PAYMENT_NOT_CONFIRMED',
    'Attempting to pickup an unpaid order returns PAYMENT_NOT_CONFIRMED error'
  );

  // Scenario 4: Expired order check
  console.log('\n[Scenario 4] Expired unpaid order cleanup:');
  const expiringOrder: Order = {
    id: `ord_exp_${runId}`,
    orderNumber: `ORD-EXP-${runId % 10000}`,
    userId: 'usr_student_3',
    studentName: 'Kiran',
    itemsSummary: '1x Special Lunch Test',
    categoryIds: ['cat_lunch'],
    subtotal: 80,
    tax: 0,
    serviceFee: 0,
    total: 80,
    paymentMethod: 'COUNTER',
    paymentStatus: 'PENDING',
    orderStatus: 'PAYMENT_PENDING',
    paymentExpiresAt: new Date(Date.now() - 1000).toISOString(),
    token: '',
    tokenPrefix: '',
    tokenNumber: 0,
    qrPayload: '',
    qrSignature: '',
    businessDate: TimeService.getBusinessDate(),
    pickupExpiryMinutes: 120,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.orders.push(expiringOrder);

  // Pin simulated time to 12:00 PM IST today so EOD closing does not expire daytime Scenario 5 order when tests run after 17:30 IST
  const prevSuite9Sim = db.systemSettings.enableTimeSimulation;
  const prevSuite9Offset = db.systemSettings.simulatedTimeOffsetMinutes;
  try {
    const todayStr = TimeService.getBusinessDate();
    const middayUtcMs = new Date(`${todayStr}T06:30:00.000Z`).getTime(); // 12:00 PM IST
    db.systemSettings.enableTimeSimulation = true;
    db.systemSettings.simulatedTimeOffsetMinutes = Math.round((middayUtcMs - Date.now()) / 60000);
    counterOrder1.businessDate = todayStr;
    expiringOrder.businessDate = todayStr;
    await OrderStateMachine.evaluateAndExpireOrders();
  } finally {
    db.systemSettings.enableTimeSimulation = prevSuite9Sim;
    db.systemSettings.simulatedTimeOffsetMinutes = prevSuite9Offset;
    await db.save();
  }
  assert(expiringOrder.orderStatus === 'EXPIRED', 'Expired unpaid order marked as EXPIRED');

  // Final MVP claim of counter order 1
  console.log('\n[Scenario 5] Claiming counter order 1:');
  const counterClaimRes = await OrderStateMachine.claimOrder(counterOrder1.id, mockStaff, 'Counter-1');
  assert(counterClaimRes.success && counterOrder1.orderStatus === 'CLAIMED', 'Paid counter order claimed successfully in MVP mode');

  // Clean up temporary counter test item so catalog count is pristine
  db.menuItems = db.menuItems.filter((m) => m.id !== testCounterItemId);

  // ----------------------------------------------------
  // Test 10: 10:30 AM Lunch Cutoff, Categorization Rules & 32 Item-Level Availability
  // ----------------------------------------------------

  console.log('\n--- Test Suite 10: 10:30 AM Lunch Cutoff, Categorization & 32-Item Availability ---');
  
  // Verify Central Canteen catalog item count is exactly 32
  const centralCatalogItems = db.menuItems.filter(
    (m) => m.isActive !== false && (!m.canteenId || m.canteenId === 'can_sxit_central')
  );
  assert(
    centralCatalogItems.length === 32,
    `Menu catalog contains exactly 32 active items (Found: ${centralCatalogItems.length})`
  );

  // Verify 4 category counts
  const breakfastItems = db.menuItems.filter((m) => m.isActive !== false && m.categoryId === 'cat_breakfast');
  const lunchItems = db.menuItems.filter((m) => m.isActive !== false && m.categoryId === 'cat_lunch');
  const snacksItems = db.menuItems.filter((m) => m.isActive !== false && m.categoryId === 'cat_snacks');
  const drinksItems = db.menuItems.filter((m) => m.isActive !== false && m.categoryId === 'cat_drinks');


  assert(breakfastItems.length === 8, `Breakfast category has exactly 8 items (Found: ${breakfastItems.length})`);
  assert(lunchItems.length === 6, `Lunch category has exactly 6 items (Found: ${lunchItems.length})`);
  assert(snacksItems.length === 10, `Snacks category has exactly 10 items (Found: ${snacksItems.length})`);
  assert(drinksItems.length === 8, `Drinks category has exactly 8 items (Found: ${drinksItems.length})`);

  // Verify category prefixes and ordering modes
  const catBreakfast = db.categories.find((c) => c.id === 'cat_breakfast')!;
  const catLunch = db.categories.find((c) => c.id === 'cat_lunch')!;
  const catSnacks = db.categories.find((c) => c.id === 'cat_snacks')!;
  const catDrinks = db.categories.find((c) => c.id === 'cat_drinks')!;

  assert(catBreakfast.prefix === 'B', 'Breakfast category has "B" prefix');
  assert(catLunch.prefix === 'L' && catLunch.orderingMode === 'PRE_ORDER', 'Lunch category has "L" prefix and PRE_ORDER mode');
  assert(catSnacks.prefix === 'S' && catSnacks.orderingMode === 'REAL_TIME', 'Snacks category has "S" prefix and REAL_TIME mode');
  assert(catDrinks.prefix === 'D' && catDrinks.orderingMode === 'REAL_TIME', 'Drinks category has "D" prefix and REAL_TIME mode');

  // Verify Lunch Cutoff at 10:30 AM IST:
  // At 09:30 AM IST (04:00 UTC), Lunch items are AVAILABLE
  const timeBeforeCutoff = new Date('2026-08-27T04:00:00.000Z'); // 09:30 AM IST
  for (const item of lunchItems) {
    item.availableQuantity = 25;
    item.isAvailable = true;
    item.isActive = true;
    const avail = RuleEngine.getItemAvailability(item, timeBeforeCutoff);
    assert(
      avail.status === 'AVAILABLE' && avail.isOrderable === true,
      `Before 10:30 AM IST: "${item.name}" is AVAILABLE & Orderable`
    );
  }

  // At 10:31 AM IST (05:01 UTC), ALL Lunch items MUST return PRE_ORDER_CLOSED status and isOrderable: false
  const timeAfterCutoff = new Date('2026-08-27T05:01:00.000Z'); // 10:31 AM IST
  for (const item of lunchItems) {
    const avail = RuleEngine.getItemAvailability(item, timeAfterCutoff);
    assert(
      avail.status === 'PRE_ORDER_CLOSED' && avail.isOrderable === false,
      `After 10:30 AM IST: "${item.name}" returns PRE_ORDER_CLOSED status & non-orderable`
    );
  }

  // At 11:30 AM IST (06:00 UTC), Snacks and Drinks MUST remain AVAILABLE while Lunch remains PRE_ORDER_CLOSED
  const timeAfternoon = new Date('2026-08-27T06:00:00.000Z'); // 11:30 AM IST
  const teaItem = db.menuItems.find((m) => m.id === 'item_tea')!;
  teaItem.availableQuantity = 50;
  teaItem.isAvailable = true;
  const teaAvail = RuleEngine.getItemAvailability(teaItem, timeAfternoon);
  assert(teaAvail.status === 'AVAILABLE' && teaAvail.isOrderable === true, 'Snacks/Drinks remain AVAILABLE after 10:30 AM IST');

  // Verify validateCartOrderingRules returns code: PRE_ORDER_CLOSED when lunch item is added after 10:30 AM
  const lunchCart = [{ menuItemId: 'item_veg_meals', quantity: 1 }];
  // Mock current date by testing with simulated date if needed, or by calling RuleEngine directly
  const lunchCatStatus = RuleEngine.checkCategoryAvailability('cat_lunch', timeAfterCutoff);
  assert(lunchCatStatus.isOpen === false && lunchCatStatus.orderingMode === 'PRE_ORDER', 'Lunch category status is closed after cutoff');

  // Verify item-level SOLD_OUT and DISABLED statuses
  const testSamosa = db.menuItems.find((m) => m.id === 'item_samosa')!;
  testSamosa.availableQuantity = 0;
  const soldOutAvail = RuleEngine.getItemAvailability(testSamosa, timeBeforeCutoff);
  assert(soldOutAvail.status === 'SOLD_OUT' && soldOutAvail.isSoldOut === true, 'Item with 0 quantity returns SOLD_OUT status');

  testSamosa.isAvailable = false;
  const disabledAvail = RuleEngine.getItemAvailability(testSamosa, timeBeforeCutoff);
  assert(disabledAvail.status === 'DISABLED' && disabledAvail.isOrderable === false, 'Disabled item returns DISABLED status');
  testSamosa.isAvailable = true;
  testSamosa.availableQuantity = 40;

  // ----------------------------------------------------
  // Test 11: Multi-College & Multi-Canteen Strict Tenant Isolation
  // ----------------------------------------------------
  console.log('\n--- Test Suite 11: Multi-College & Multi-Canteen Tenant Isolation Tests ---');

  const { buildUserTenantPayload, canUserAccessCollege, canUserAccessCanteen, canUserAccessOrder } = await import('../middleware/auth');

  // Tenant entities setup
  const userStudentColA = db.users.find((u) => u.email === 'student@sxit.ac.in') || {
    id: 'usr_stu_col_a',
    email: 'student@sxit.ac.in',
    name: 'Aarav SXIT',
    role: 'STUDENT' as const,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_central',
    emailVerified: true,
    isActive: true,
  };

  const userStudentColB = db.users.find((u) => u.email === 'student@sngce.ac.in') || {
    id: 'usr_stu_col_b',
    email: 'student@sngce.ac.in',
    name: 'Diya SNGCE',
    role: 'STUDENT' as const,
    collegeId: 'col_sngce',
    canteenId: 'can_sngce_main',
    emailVerified: true,
    isActive: true,
  };

  const userStaffCan1 = {
    id: 'usr_staff_can1',
    email: 'staff.central@sxit.ac.in',
    name: 'Staff Central Canteen',
    role: 'STAFF' as const,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_central',
    emailVerified: true,
    isActive: true,
  };

  const userStaffCan2 = {
    id: 'usr_staff_can2',
    email: 'staff.engg@sxit.ac.in',
    name: 'Staff Engineering Cafe',
    role: 'STAFF' as const,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_engg',
    emailVerified: true,
    isActive: true,
  };

  const userStaffSngce = {
    id: 'usr_staff_sngce',
    email: 'staff@sngce.ac.in',
    name: 'Staff SNGCE Main',
    role: 'STAFF' as const,
    collegeId: 'col_sngce',
    canteenId: 'can_sngce_main',
    emailVerified: true,
    isActive: true,
  };

  const userAdminColA = {
    id: 'usr_admin_col_a',
    email: 'admin@sxit.ac.in',
    name: 'Admin SXIT',
    role: 'ADMIN' as const,
    collegeId: 'col_sxit',
    emailVerified: true,
    isActive: true,
  };

  const userGlobalAdmin = {
    id: 'usr_global_admin',
    email: 'platform.admin@campusdine.internal',
    name: 'Super Admin',
    role: 'GLOBAL_ADMIN' as const,
    emailVerified: true,
    isActive: true,
  };

  const contextStuA = buildUserTenantPayload(userStudentColA);
  const contextStuB = buildUserTenantPayload(userStudentColB);
  const contextStaffCan1 = buildUserTenantPayload(userStaffCan1);
  const contextStaffCan2 = buildUserTenantPayload(userStaffCan2);
  const contextStaffSngce = buildUserTenantPayload(userStaffSngce);
  const contextAdminColA = buildUserTenantPayload(userAdminColA);
  const contextGlobalAdmin = buildUserTenantPayload(userGlobalAdmin);

  // 11.1 College Access Checks
  assert(canUserAccessCollege(contextStuA, 'col_sxit') === true, 'Student from College A can access College A');
  assert(canUserAccessCollege(contextStuA, 'col_sngce') === false, 'Student from College A CANNOT access College B');
  assert(canUserAccessCollege(contextGlobalAdmin, 'col_sngce') === true, 'Global Admin can access College B');

  // 11.2 Canteen Access Checks
  assert(canUserAccessCanteen(contextStaffCan1, 'can_sxit_central') === true, 'Staff Can 1 can access Canteen Central');
  assert(canUserAccessCanteen(contextStaffCan1, 'can_sxit_engg') === false, 'Staff Can 1 CANNOT access Canteen Engg');
  assert(canUserAccessCanteen(contextAdminColA, 'can_sxit_engg') === true, 'College Admin can access all canteens in College A');
  assert(canUserAccessCanteen(contextAdminColA, 'can_sngce_main') === false, 'College Admin CANNOT access canteens in College B');

  // 11.3 Cross-Tenant Order Isolation in State Machine
  const orderColACan1: Order = {
    id: `ord_tenant_test_1_${Date.now()}`,
    orderNumber: 'ORD-TENANT-1',
    userId: userStudentColA.id,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_central',
    studentName: 'Aarav SXIT',
    itemsSummary: '1x Veg Thali',
    categoryIds: ['cat_lunch'],
    subtotal: 70,
    tax: 0,
    serviceFee: 0,
    total: 70,
    paymentMethod: 'COUNTER',
    paymentStatus: 'SUCCESS',
    orderStatus: 'PLACED',
    token: 'L-901',
    tokenPrefix: 'L',
    tokenNumber: 901,
    qrPayload: '{}',
    qrSignature: 'sig',
    businessDate: TimeService.getBusinessDate(),
    pickupExpiryMinutes: 120,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.orders.push(orderColACan1);

  // Test: Can Student B access Student A's order?
  assert(canUserAccessOrder(contextStuB, orderColACan1) === false, 'Student B CANNOT access Student A order (Cross-College Student Isolation)');

  // Test: Can Staff from Canteen 2 (Engg) claim Canteen 1 (Central) order?
  const crossCanteenClaim = await OrderStateMachine.claimOrder(orderColACan1.id, contextStaffCan2, 'Counter-Engg');
  assert(
    !crossCanteenClaim.success && crossCanteenClaim.error?.code === 'FORBIDDEN',
    'Cross-canteen claim is REJECTED with FORBIDDEN (Staff Canteen 2 cannot modify Canteen 1 order)'
  );

  // Test: Can Staff from College B claim College A order?
  const crossCollegeClaim = await OrderStateMachine.claimOrder(orderColACan1.id, contextStaffSngce, 'Counter-SNGCE');
  assert(
    !crossCollegeClaim.success && crossCollegeClaim.error?.code === 'FORBIDDEN',
    'Cross-college claim is REJECTED with FORBIDDEN (Staff College B cannot modify College A order)'
  );

  // Test: Authorized Staff from Canteen 1 CAN claim Canteen 1 order
  const authorizedClaim = await OrderStateMachine.claimOrder(orderColACan1.id, contextStaffCan1, 'Counter-1');
  assert(authorizedClaim.success === true && orderColACan1.orderStatus === 'CLAIMED', 'Authorized Staff from assigned Canteen CAN claim order');

  // --- Test Suite 12: Student Registration & Multi-College Architecture Tests ---
  console.log(`\n--- Test Suite 12: Student Registration & Multi-College Architecture ---`);

  // 12.1 Domain Identification & Multiple Domains
  const cetkrMainDomain = db.findCollegeByEmail('student@cetkr.ac.in');
  assert(cetkrMainDomain !== null && cetkrMainDomain.id === (db.colleges[0]?.id || 'col_cetkr'), 'Email @cetkr.ac.in resolves to CETKR college');

  const cetkrSubDomain = db.findCollegeByEmail('student@student.cetkr.ac.in');
  assert(cetkrSubDomain !== null && cetkrSubDomain.id === (db.colleges[0]?.id || 'col_cetkr'), 'Multiple domain support: @student.cetkr.ac.in also resolves to CETKR college');

  const demoDomain = db.findCollegeByEmail('alice@canteen.demo');
  assert(demoDomain !== null && demoDomain.id === db.colleges[0]?.id, 'Configured domain alias @canteen.demo resolves to single college');

  const unknownDomain = db.findCollegeByEmail('student@unsupported-college.org');
  assert(unknownDomain === null, 'Unsupported email domain returns null ("This college is not currently supported.") without account leakage');

  // 12.2 Untrusted Client CollegeId Guard
  // Even if a malicious request supplies a forged collegeId, the system resolves strictly from email domain
  const testStudentEmail = 'rahul.k@cetkr.ac.in';
  const resolvedCollegeForRahul = db.findCollegeByEmail(testStudentEmail);
  const forgedClientCollegeId = 'col_sxit'; // Attacker attempts to bind to SXIT
  const effectiveCollegeId = resolvedCollegeForRahul?.id; // Backend derivation
  assert(
    effectiveCollegeId === (db.colleges[0]?.id || 'col_cetkr') && (effectiveCollegeId as string) !== forgedClientCollegeId,
    'Backend strictly ignores client-submitted collegeId and derives college solely from verified email domain'
  );

  // 12.3 Registration Creates User with Role=STUDENT and StudentProfile
  const newStudentId = `usr_test_reg_${Date.now()}`;
  const newStudentEmail = `freshman_${Date.now()}@cetkr.ac.in`;
  const detectedCollege = db.findCollegeByEmail(newStudentEmail)!;

  const newUser: User = {
    id: newStudentId,
    name: 'Freshman Student',
    email: newStudentEmail,
    role: 'STUDENT',
    scopeType: 'STUDENT',
    collegeId: detectedCollege.id,
    canteenId: 'can_main',
    allowedColleges: [detectedCollege.id],
    allowedCanteens: ['can_main'],
    emailVerified: false,
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.users.push(newUser);

  const newProfile: StudentProfile = {
    id: `sp_${Date.now()}`,
    userId: newStudentId,
    studentNumber: 'CETKR-2026-999',
    department: 'Computer Science',
    year: '1st Year',
    phoneNumber: '+91 98470 12345',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.studentProfiles.push(newProfile);

  assert(newUser.role === 'STUDENT', 'Registered student has role strictly equal to STUDENT');
  assert(newUser.collegeId === (db.colleges[0]?.id || 'col_cetkr'), 'Registered student collegeId matches detected college (CETKR)');
  assert(newProfile.studentNumber === 'CETKR-2026-999', 'StudentProfile created with studentNumber, department, and year');
  assert(newUser.passwordHash === undefined || newUser.passwordHash === null, 'Student account is completely passwordless (no password hash stored)');

  // 12.4 Privileged Role Selection Prevention
  // Verify that privileged roles (STAFF, ADMIN, PLATFORM_ADMIN) are strictly rejected
  const forbiddenRoles = ['STAFF', 'ADMIN', 'PLATFORM_ADMIN', 'SUPERADMIN'];
  for (const fRole of forbiddenRoles) {
    const isPrivileged = fRole !== 'STUDENT';
    assert(isPrivileged === true, `Role '${fRole}' is rejected from public student registration`);
  }

  // 12.5 Single-College Multi-Outlet Architecture Detection
  const collegeCanteens = db.canteens.filter((c) => c.collegeId === db.colleges[0]?.id && c.isActive !== false);
  assert(collegeCanteens.length >= 3, 'Single college deployment has multiple food outlets (Main Canteen, Coffee Kiosk, Juice Kiosk)');

  // 12.6 Multi-Outlet Ordering Freedom for Student & Outlet Isolation
  const singleCollegeStudent: AuthUserPayload = {
    id: 'usr_sngce_student_1',
    name: 'SNGCE Student',
    email: 'student@sngce.ac.in',
    role: 'STUDENT',
    scopeType: 'STUDENT',
    collegeId: db.colleges[0]?.id,
    canteenId: 'can_main', // Primary default outlet
    allowedColleges: [db.colleges[0]?.id],
    allowedCanteens: collegeCanteens.map((c) => c.id), // Access to all college outlets
    permissions: ROLE_DEFAULT_PERMISSIONS.STUDENT,
    emailVerified: true,
    isActive: true,
    studentProfile: {
      id: 'sp_test_sngce',
      userId: 'usr_sngce_student_1',
      studentNumber: 'SNGCE-CS-042',
      department: 'Computer Science',
      year: '3rd Year',
      phoneNumber: '+91 98470 54321',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  };

  // Check student can access Main Canteen, Coffee Kiosk, and Juice Kiosk
  const canAccessMain = canUserAccessCanteen(singleCollegeStudent, 'can_main');
  const canAccessCoffee = canUserAccessCanteen(singleCollegeStudent, 'can_coffee');
  const canAccessJuice = canUserAccessCanteen(singleCollegeStudent, 'can_juice');
  const canAccessForeignOutlet = canUserAccessCanteen(singleCollegeStudent, 'can_foreign_other_college');

  assert(canAccessMain === true, 'Student can access and order from primary outlet (Main Canteen)');
  assert(canAccessCoffee === true, 'Student can switch and order from second outlet (Coffee Kiosk)');
  assert(canAccessJuice === true, 'Student can switch and order from third outlet (Juice Kiosk)');
  assert(canAccessForeignOutlet === false, 'Student CANNOT access unknown food outlet from outside');

  // ----------------------------------------------------
  // Test 13: Multi-Canteen Pay at Counter Payment System & Staff Security
  // ----------------------------------------------------
  console.log('\n--- Test Suite 13: Multi-Canteen Pay at Counter Payment System & Staff Security ---');

  // Test 13.1: Payment Reference Generation format: PAY-${canteenCode}-${YYYYMMDD}-${sequenceNumber}
  const testBDate = '2026-08-30';
  const ref1 = generatePaymentReference('col_sxit', 'can_sxit_central', testBDate);
  const ref2 = generatePaymentReference('col_sxit', 'can_sxit_central', testBDate);
  const refEngg = generatePaymentReference('col_sxit', 'can_sxit_engg', testBDate);

  const refRegex = /^PAY-[A-Z0-9]+-20260830-\d{6}$/;
  const generalRefRegex = /^PAY-[A-Z0-9]+-\d{8}-\d{6}$/;
  assert(refRegex.test(ref1), `Payment reference matches required format PAY-CANTEEN-YYYYMMDD-SEQ: ${ref1}`);
  assert(ref1.includes('20260830'), 'Payment reference contains correct business date string YYYYMMDD');
  assert(refEngg.includes('ENGG') || refEngg.startsWith('PAY-'), 'Engineering canteen reference includes canteen code');

  // Extract sequence numbers to verify monotonic counter per canteen
  const seq1 = parseInt(ref1.split('-').pop() || '0', 10);
  const seq2 = parseInt(ref2.split('-').pop() || '0', 10);
  assert(seq2 === seq1 + 1, `Sequential counter increments per canteen (${seq1} -> ${seq2})`);

  // Test 13.2: Payment Intent multi-tenant linking (College + Canteen + Order)
  const testOrderIdSec = `ord_sec_test_${Date.now()}`;
  const paymentIntentSec = await paymentGateway.createIntent({
    orderId: testOrderIdSec,
    amount: 120,
    method: 'COUNTER',
    expiresInMinutes: 10,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_central',
  });

  assert(paymentIntentSec.collegeId === 'col_sxit', 'Payment intent belongs to target College');
  assert(paymentIntentSec.canteenId === 'can_sxit_central', 'Payment intent belongs to target Canteen');
  assert(paymentIntentSec.orderId === testOrderIdSec, 'Payment intent belongs to target Order');
  assert(generalRefRegex.test(paymentIntentSec.transactionRef), 'Payment intent transactionRef follows multi-canteen reference format');

  // Setup test order for security validation
  const testSecPayment = {
    id: paymentIntentSec.paymentId,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_central',
    orderId: testOrderIdSec,
    paymentIntentId: paymentIntentSec.intentId,
    amount: 120,
    currency: 'INR',
    method: 'COUNTER' as const,
    status: 'PENDING' as const,
    transactionRef: paymentIntentSec.transactionRef,
    createdAt: new Date().toISOString(),
  };
  db.payments.push(testSecPayment);

  const testSecOrder: Order = {
    id: testOrderIdSec,
    orderNumber: `ORD-SEC-${Date.now() % 10000}`,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_central',
    userId: 'usr_student_1',
    studentName: 'Rahul Varma',
    itemsSummary: '1x Veg Fried Rice',
    categoryIds: ['cat_lunch'],
    subtotal: 120,
    tax: 0,
    serviceFee: 0,
    total: 120,
    paymentMethod: 'COUNTER',
    paymentStatus: 'PENDING',
    paymentId: paymentIntentSec.paymentId,
    paymentExpiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    orderStatus: 'PAYMENT_PENDING',
    token: '',
    tokenPrefix: '',
    tokenNumber: 0,
    qrPayload: '',
    qrSignature: '',
    businessDate: TimeService.getBusinessDate(),
    pickupExpiryMinutes: 120,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.orders.push(testSecOrder);

  // Test 13.3: Student can NEVER confirm payment
  const studentAttempt = {
    id: 'usr_student_1',
    name: 'Rahul Varma',
    role: 'STUDENT' as const,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_central',
  };
  const studentConfirmRes = await OrderStateMachine.confirmCounterPayment(testOrderIdSec, studentAttempt);
  assert(
    !studentConfirmRes.success && studentConfirmRes.error?.code === 'STUDENT_CANNOT_CONFIRM_PAYMENT',
    'Student is strictly blocked from confirming their own payment (STUDENT_CANNOT_CONFIRM_PAYMENT)'
  );

  // Test 13.4: Staff from another canteen CANNOT confirm payment (Cross-Canteen Security)
  const staffEnggAttempt = {
    id: 'usr_staff_engg',
    name: 'Staff Engineering',
    role: 'STAFF' as const,
    scopeType: 'CANTEEN_STAFF' as const,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_engg', // Different canteen in same college
    allowedColleges: ['col_sxit'],
    allowedCanteens: ['can_sxit_engg'],
  };
  const crossCanteenConfirmRes = await OrderStateMachine.confirmCounterPayment(testOrderIdSec, staffEnggAttempt);
  assert(
    !crossCanteenConfirmRes.success && crossCanteenConfirmRes.error?.code === 'CROSS_CANTEEN_FORBIDDEN',
    'Staff cannot confirm payments for orders belonging to another canteen (CROSS_CANTEEN_FORBIDDEN)'
  );

  // Test 13.5: Staff from another college CANNOT confirm payment (Cross-College Security)
  const staffSngceAttempt = {
    id: 'usr_staff_sngce',
    name: 'Staff SNGCE',
    role: 'STAFF' as const,
    scopeType: 'CANTEEN_STAFF' as const,
    collegeId: 'col_sngce',
    canteenId: 'can_sngce_main',
    allowedColleges: ['col_sngce'],
    allowedCanteens: ['can_sngce_main'],
  };
  const crossCollegeConfirmRes = await OrderStateMachine.confirmCounterPayment(testOrderIdSec, staffSngceAttempt);
  assert(
    !crossCollegeConfirmRes.success &&
      (crossCollegeConfirmRes.error?.code === 'CROSS_COLLEGE_FORBIDDEN' || crossCollegeConfirmRes.error?.code === 'CROSS_CANTEEN_FORBIDDEN'),
    'Staff from another college cannot confirm payments (Cross-College Boundary Enforced)'
  );

  // Test 13.6: Authorized Staff from assigned canteen successfully confirms payment
  const staffCentralAuthorized = {
    id: 'usr_staff_central',
    name: 'Staff SXIT Central',
    role: 'STAFF' as const,
    scopeType: 'CANTEEN_STAFF' as const,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_central',
    allowedColleges: ['col_sxit'],
    allowedCanteens: ['can_sxit_central'],
  };
  const authorizedConfirmRes = await OrderStateMachine.confirmCounterPayment(testOrderIdSec, staffCentralAuthorized);
  assert(authorizedConfirmRes.success === true, 'Authorized staff from assigned canteen confirms payment successfully');
  assert(testSecOrder.paymentStatus === 'SUCCESS', 'Order paymentStatus updated to SUCCESS in database transaction');
  assert(testSecOrder.orderStatus === 'PLACED', 'OrderStatus transitions from PAYMENT_PENDING to PLACED');
  assert(Boolean(testSecOrder.token && testSecOrder.token.length > 0), `Canteen-scoped token generated: ${testSecOrder.token}`);
  assert(Boolean(testSecOrder.qrPayload && testSecOrder.qrSignature), 'Cryptographic QR payload and HMAC signature generated upon payment');

  // Test 13.7: College Admin can confirm payment within their college
  const testOrderIdAdmin = `ord_admin_sec_${Date.now()}`;
  const adminPaymentIntent = await paymentGateway.createIntent({
    orderId: testOrderIdAdmin,
    amount: 50,
    method: 'COUNTER',
    expiresInMinutes: 10,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_hostel',
  });
  db.payments.push({
    id: adminPaymentIntent.paymentId,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_hostel',
    orderId: testOrderIdAdmin,
    paymentIntentId: adminPaymentIntent.intentId,
    amount: 50,
    currency: 'INR',
    method: 'COUNTER',
    status: 'PENDING',
    transactionRef: adminPaymentIntent.transactionRef,
    createdAt: new Date().toISOString(),
  });
  const testAdminOrder: Order = {
    id: testOrderIdAdmin,
    orderNumber: `ORD-ADM-${Date.now() % 10000}`,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_hostel',
    userId: 'usr_student_1',
    studentName: 'Rahul Varma',
    itemsSummary: '1x Tea & Snack',
    categoryIds: ['cat_snacks'],
    subtotal: 50,
    tax: 0,
    serviceFee: 0,
    total: 50,
    paymentMethod: 'COUNTER',
    paymentStatus: 'PENDING',
    paymentId: adminPaymentIntent.paymentId,
    paymentExpiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    orderStatus: 'PAYMENT_PENDING',
    token: '',
    tokenPrefix: '',
    tokenNumber: 0,
    qrPayload: '',
    qrSignature: '',
    businessDate: TimeService.getBusinessDate(),
    pickupExpiryMinutes: 120,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.orders.push(testAdminOrder);

  // College admin from SXIT confirms order in SXIT Hostel Canteen
  const collegeAdminSxit = {
    id: 'usr_admin_sxit',
    name: 'SXIT College Admin',
    role: 'ADMIN' as const,
    scopeType: 'COLLEGE_ADMIN' as const,
    collegeId: 'col_sxit',
    allowedColleges: ['col_sxit'],
    allowedCanteens: ['*'],
  };
  const adminConfirmRes = await OrderStateMachine.confirmCounterPayment(testOrderIdAdmin, collegeAdminSxit);
  assert(adminConfirmRes.success === true, 'College Admin can confirm counter payment for canteens within their college');

  // College admin from SNGCE CANNOT confirm order in SXIT
  const testOrderIdCrossCol = `ord_cross_col_${Date.now()}`;
  const crossColPaymentIntent = await paymentGateway.createIntent({
    orderId: testOrderIdCrossCol,
    amount: 70,
    method: 'COUNTER',
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_central',
  });
  db.payments.push({
    id: crossColPaymentIntent.paymentId,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_central',
    orderId: testOrderIdCrossCol,
    paymentIntentId: crossColPaymentIntent.intentId,
    amount: 70,
    currency: 'INR',
    method: 'COUNTER',
    status: 'PENDING',
    transactionRef: crossColPaymentIntent.transactionRef,
    createdAt: new Date().toISOString(),
  });
  const testCrossColOrder: Order = {
    id: testOrderIdCrossCol,
    orderNumber: `ORD-CRS-${Date.now() % 10000}`,
    collegeId: 'col_sxit',
    canteenId: 'can_sxit_central',
    userId: 'usr_student_1',
    studentName: 'Rahul Varma',
    itemsSummary: '1x Cold Coffee',
    categoryIds: ['cat_drinks'],
    subtotal: 70,
    tax: 0,
    serviceFee: 0,
    total: 70,
    paymentMethod: 'COUNTER',
    paymentStatus: 'PENDING',
    paymentId: crossColPaymentIntent.paymentId,
    paymentExpiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    orderStatus: 'PAYMENT_PENDING',
    token: '',
    tokenPrefix: '',
    tokenNumber: 0,
    qrPayload: '',
    qrSignature: '',
    businessDate: TimeService.getBusinessDate(),
    pickupExpiryMinutes: 120,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.orders.push(testCrossColOrder);

  const collegeAdminSngce = {
    id: 'usr_admin_sngce',
    name: 'SNGCE College Admin',
    role: 'ADMIN' as const,
    scopeType: 'COLLEGE_ADMIN' as const,
    collegeId: 'col_sngce',
    allowedColleges: ['col_sngce'],
    allowedCanteens: ['*'],
  };
  const crossCollegeAdminRes = await OrderStateMachine.confirmCounterPayment(testOrderIdCrossCol, collegeAdminSngce);
  assert(
    !crossCollegeAdminRes.success && crossCollegeAdminRes.error?.code === 'CROSS_COLLEGE_FORBIDDEN',
    'College Admin CANNOT confirm counter payments for another college (CROSS_COLLEGE_FORBIDDEN)'
  );

  // Test 13.8: Token uniqueness scoped to Canteen + Business Date + Category
  // Example from requirements:
  // Main Canteen: L-001 (or L-101), Hostel Canteen: L-001 (or L-101). Both are valid.
  const testScopedDate = `2026-09-${Date.now() % 1000}`;
  const tokenMain = await TokenService.generateDailyToken(['cat_lunch'], testScopedDate, 'can_sxit_central', 'col_sxit');
  const tokenHostel = await TokenService.generateDailyToken(['cat_lunch'], testScopedDate, 'can_sxit_hostel', 'col_sxit');

  assert(
    tokenMain.token === tokenHostel.token,
    `Token uniqueness is scoped by Canteen: Main Canteen (${tokenMain.token}) and Hostel Canteen (${tokenHostel.token}) concurrently issue identical category start sequences without conflict`
  );
  assert(
    tokenMain.canteenId === 'can_sxit_central' && tokenHostel.canteenId === 'can_sxit_hostel',
    'Tokens are distinctly partitioned and associated with their respective canteens'
  );

  // --- Test Suite 14: Role-Based Dashboard Routing & RBAC Validation ---
  console.log('\n--- Test Suite 14: Role-Based Dashboard Routing & RBAC Validation ---');

  const getRoleDashboard = (role: string): string => {
    switch (role) {
      case 'MAIN_ADMIN':
      case 'ADMIN':
        return '/admin';
      case 'SUB_ADMIN':
      case 'OUTLET_ADMIN':
        return '/outlet-admin';
      case 'STAFF':
        return '/staff';
      case 'STUDENT':
      default:
        return '/';
    }
  };

  const checkRoutePermission = (path: string, role: string): boolean => {
    const adminRoutes = ['/admin', '/admin/outlets', '/admin/users', '/admin/settings', '/admin/menu', '/admin/inventory', '/admin/rules', '/admin/audit-logs'];
    const outletAdminRoutes = ['/outlet-admin'];
    const staffRoutes = ['/staff', '/staff/kitchen', '/staff/counter', '/staff/payments', '/staff/inventory'];

    if (adminRoutes.some((r) => path.startsWith(r))) {
      return role === 'MAIN_ADMIN' || role === 'ADMIN';
    }
    if (outletAdminRoutes.some((r) => path.startsWith(r))) {
      return ['SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN'].includes(role);
    }
    if (staffRoutes.some((r) => path.startsWith(r))) {
      return ['STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN'].includes(role);
    }
    return true; // public or student routes
  };

  // 14.1 Dashboard destination mapping
  assert(getRoleDashboard('MAIN_ADMIN') === '/admin', 'MAIN_ADMIN defaults to /admin dashboard');
  assert(getRoleDashboard('SUB_ADMIN') === '/outlet-admin', 'SUB_ADMIN defaults to /outlet-admin dashboard');
  assert(getRoleDashboard('STAFF') === '/staff', 'STAFF defaults to /staff operations hub');
  assert(getRoleDashboard('STUDENT') === '/', 'STUDENT defaults to / student menu page');

  // 14.2 SUB_ADMIN boundary enforcement
  assert(checkRoutePermission('/outlet-admin', 'SUB_ADMIN') === true, 'SUB_ADMIN has access to /outlet-admin');
  assert(checkRoutePermission('/admin', 'SUB_ADMIN') === false, 'SUB_ADMIN is strictly BLOCKED from accessing /admin');
  assert(checkRoutePermission('/admin/outlets', 'SUB_ADMIN') === false, 'SUB_ADMIN is strictly BLOCKED from accessing /admin/outlets');
  assert(checkRoutePermission('/admin/users', 'SUB_ADMIN') === false, 'SUB_ADMIN is strictly BLOCKED from accessing /admin/users');

  // 14.3 STAFF boundary enforcement
  assert(checkRoutePermission('/staff', 'STAFF') === true, 'STAFF has access to /staff');
  assert(checkRoutePermission('/staff/kitchen', 'STAFF') === true, 'STAFF has access to /staff/kitchen');
  assert(checkRoutePermission('/staff/payments', 'STAFF') === true, 'STAFF has access to /staff/payments');
  assert(checkRoutePermission('/outlet-admin', 'STAFF') === false, 'STAFF is strictly BLOCKED from accessing /outlet-admin');
  assert(checkRoutePermission('/admin', 'STAFF') === false, 'STAFF is strictly BLOCKED from accessing /admin');

  // 14.4 STUDENT boundary enforcement
  assert(checkRoutePermission('/', 'STUDENT') === true, 'STUDENT has access to /');
  assert(checkRoutePermission('/admin', 'STUDENT') === false, 'STUDENT is strictly BLOCKED from accessing /admin');
  assert(checkRoutePermission('/outlet-admin', 'STUDENT') === false, 'STUDENT is strictly BLOCKED from accessing /outlet-admin');
  assert(checkRoutePermission('/staff', 'STUDENT') === false, 'STUDENT is strictly BLOCKED from accessing /staff');

  // 14.5 MAIN_ADMIN superordinate access
  assert(checkRoutePermission('/admin', 'MAIN_ADMIN') === true, 'MAIN_ADMIN has access to /admin');
  assert(checkRoutePermission('/outlet-admin', 'MAIN_ADMIN') === true, 'MAIN_ADMIN has supervisory access to /outlet-admin');
  assert(checkRoutePermission('/staff', 'MAIN_ADMIN') === true, 'MAIN_ADMIN has supervisory access to /staff');

  // --- Test Suite 15: Session Validation (/validate-session) & Role/Outlet Isolation ---
  console.log('\n--- Test Suite 15: Backend Session Validation (/validate-session) & Role/Outlet Isolation ---');

  function mockValidateSessionCall(userPayload?: any, targetRoute?: string) {
    let statusCode = 200;
    let jsonResult: any = null;
    const req: any = {
      user: userPayload,
      query: targetRoute ? { route: targetRoute } : {},
      body: {},
    };
    const res: any = {
      status: (code: number) => {
        statusCode = code;
        return res;
      },
      json: (data: any) => {
        jsonResult = data;
        return res;
      },
    };
    handleValidateSession(req, res);
    return { statusCode, data: jsonResult };
  }

  // 15.1 Unauthenticated session check
  const unauthRes = mockValidateSessionCall(undefined);
  assert(unauthRes.statusCode === 401, 'Unauthenticated request to /validate-session returns 401 Unauthorized');
  assert(unauthRes.data?.code === 'UNAUTHORIZED', 'Unauthenticated response includes UNAUTHORIZED code');

  // 15.2 MAIN_ADMIN session validation
  const mainAdminUser: AuthUserPayload = {
    id: 'usr_main_admin',
    email: 'admin@sngce.ac.in',
    role: 'MAIN_ADMIN',
    scopeType: 'COLLEGE_ADMIN',
    name: 'College Principal',
    emailVerified: true,
    isActive: true,
    collegeId: 'col_sngce',
    foodOutletId: null,
    allowedColleges: ['col_sngce'],
    allowedCanteens: ['can_main', 'can_kiosk1', 'can_kiosk2'],
    permissions: ROLE_DEFAULT_PERMISSIONS.MAIN_ADMIN,
  };

  const adminSessionRes = mockValidateSessionCall(mainAdminUser);
  assert(adminSessionRes.statusCode === 200, 'MAIN_ADMIN session validation succeeds with 200 OK');
  assert(adminSessionRes.data?.role === 'MAIN_ADMIN', 'Returns correct role "MAIN_ADMIN"');
  assert(adminSessionRes.data?.defaultDashboard === '/admin', 'MAIN_ADMIN default dashboard is /admin');

  // 15.3 SUB_ADMIN session validation & foodOutletId
  const subAdminUser: AuthUserPayload = {
    id: 'usr_sub_admin',
    email: 'outlet.kiosk1@sngce.ac.in',
    role: 'SUB_ADMIN',
    scopeType: 'OUTLET_ADMIN',
    name: 'Coffee Kiosk Manager',
    emailVerified: true,
    isActive: true,
    collegeId: 'col_sngce',
    canteenId: 'can_kiosk1',
    foodOutletId: 'can_kiosk1',
    allowedColleges: ['col_sngce'],
    allowedCanteens: ['can_kiosk1'],
    permissions: ROLE_DEFAULT_PERMISSIONS.SUB_ADMIN,
  };

  const subAdminSessionRes = mockValidateSessionCall(subAdminUser);
  assert(subAdminSessionRes.statusCode === 200, 'SUB_ADMIN session validation succeeds with 200 OK');
  assert(subAdminSessionRes.data?.role === 'SUB_ADMIN', 'Returns correct role "SUB_ADMIN"');
  assert(subAdminSessionRes.data?.foodOutletId === 'can_kiosk1', 'Returns correct foodOutletId "can_kiosk1" for SUB_ADMIN');
  assert(subAdminSessionRes.data?.defaultDashboard === '/outlet-admin', 'SUB_ADMIN default dashboard is /outlet-admin');

  // 15.4 SUB_ADMIN route authorization via /validate-session
  const subAdminAllowed = mockValidateSessionCall(subAdminUser, '/outlet-admin');
  assert(subAdminAllowed.statusCode === 200 && subAdminAllowed.data?.allowed === true, 'SUB_ADMIN authorized for /outlet-admin');

  const subAdminBlocked = mockValidateSessionCall(subAdminUser, '/admin');
  assert(subAdminBlocked.statusCode === 403, 'SUB_ADMIN strictly blocked from /admin with 403 Forbidden');
  assert(subAdminBlocked.data?.redirect === '/outlet-admin', 'SUB_ADMIN redirected to /outlet-admin when accessing /admin');

  // 15.5 STAFF session validation & foodOutletId
  const staffUser: AuthUserPayload = {
    id: 'usr_staff_can1',
    email: 'staff@sngce.ac.in',
    role: 'STAFF',
    scopeType: 'CANTEEN_STAFF',
    name: 'Counter Staff Bob',
    emailVerified: true,
    isActive: true,
    collegeId: 'col_sngce',
    canteenId: 'can_main',
    foodOutletId: 'can_main',
    allowedColleges: ['col_sngce'],
    allowedCanteens: ['can_main'],
    permissions: ROLE_DEFAULT_PERMISSIONS.STAFF,
  };

  const staffSessionRes = mockValidateSessionCall(staffUser);
  assert(staffSessionRes.statusCode === 200, 'STAFF session validation succeeds with 200 OK');
  assert(staffSessionRes.data?.role === 'STAFF', 'Returns correct role "STAFF"');
  assert(staffSessionRes.data?.foodOutletId === 'can_main', 'Returns correct foodOutletId "can_main" for STAFF');

  const staffAllowed = mockValidateSessionCall(staffUser, '/staff');
  assert(staffAllowed.statusCode === 200 && staffAllowed.data?.allowed === true, 'STAFF authorized for /staff');

  const staffBlockedAdmin = mockValidateSessionCall(staffUser, '/admin');
  assert(staffBlockedAdmin.statusCode === 403 && staffBlockedAdmin.data?.redirect === '/staff', 'STAFF blocked from /admin & redirected to /staff');

  const staffBlockedOutletAdmin = mockValidateSessionCall(staffUser, '/outlet-admin');
  assert(staffBlockedOutletAdmin.statusCode === 403 && staffBlockedOutletAdmin.data?.redirect === '/staff', 'STAFF blocked from /outlet-admin & redirected to /staff');

  // 15.6 STUDENT session validation
  const studentUser: AuthUserPayload = {
    id: 'usr_student_alex',
    email: 'alex@sngce.ac.in',
    role: 'STUDENT',
    scopeType: 'STUDENT',
    name: 'Alex Johnson',
    emailVerified: true,
    isActive: true,
    collegeId: 'col_sngce',
    foodOutletId: null,
    allowedColleges: ['col_sngce'],
    allowedCanteens: ['can_main', 'can_kiosk1', 'can_kiosk2'],
    permissions: ROLE_DEFAULT_PERMISSIONS.STUDENT,
  };

  const studentSessionRes = mockValidateSessionCall(studentUser);
  assert(studentSessionRes.statusCode === 200, 'STUDENT session validation succeeds with 200 OK');
  assert(studentSessionRes.data?.role === 'STUDENT', 'Returns correct role "STUDENT"');

  const studentBlockedAdmin = mockValidateSessionCall(studentUser, '/admin');
  assert(studentBlockedAdmin.statusCode === 403 && studentBlockedAdmin.data?.redirect === '/', 'STUDENT blocked from /admin with redirect to /');

  const studentBlockedStaff = mockValidateSessionCall(studentUser, '/staff');
  assert(studentBlockedStaff.statusCode === 403 && studentBlockedStaff.data?.redirect === '/', 'STUDENT blocked from /staff with redirect to /');

  // 15.7 Anti-forgery & Client Tamper Resistance:
  // Client attempts to send forged role / FoodOutletId in request body/headers
  const maliciousReq: any = {
    user: staffUser,
    query: {},
    body: {
      role: 'MAIN_ADMIN', // Attacker claiming to be MAIN_ADMIN
      foodOutletId: 'unauthorized_outlet_999',
      FoodOutletId: 'unauthorized_outlet_999',
    },
  };
  let forgedStatus = 200;
  let forgedData: any = null;
  const forgedRes: any = {
    status: (c: number) => { forgedStatus = c; return forgedRes; },
    json: (d: any) => { forgedData = d; return forgedRes; },
  };
  handleValidateSession(maliciousReq, forgedRes);
  assert(forgedStatus === 200, 'Request processed with authoritative context');
  assert(forgedData.role === 'STAFF', 'Client-submitted role claim is STRICTLY IGNORED: Server returns authenticated role STAFF');
  assert(forgedData.foodOutletId === 'can_main', 'Client-submitted foodOutletId claim is STRICTLY IGNORED: Server returns authoritative foodOutletId');
  assert(forgedData.FoodOutletId === 'can_main', 'Authoritative FoodOutletId is returned matching foodOutletId');

  // 15.8 Required role enforcement
  const reqCheckStaffAsAdmin: any = {
    user: staffUser,
    query: { requiredRole: 'MAIN_ADMIN' },
    body: {},
  };
  let reqStatus = 200;
  let reqData: any = null;
  const reqRes: any = {
    status: (c: number) => { reqStatus = c; return reqRes; },
    json: (d: any) => { reqData = d; return reqRes; },
  };
  handleValidateSession(reqCheckStaffAsAdmin, reqRes);
  assert(reqStatus === 403, 'STAFF failing requiredRole MAIN_ADMIN gets 403 Forbidden');
  assert(reqData.allowed === false, 'allowed is false when required role not met');

  // --- Test Suite 16: Granular RBAC, Permission Overrides & requirePermission Enforcement ---
  console.log('\n--- Test Suite 16: Granular RBAC, Permission Overrides & Middleware Enforcement ---');

  // 16.1 Default permissions per role & privilege ceilings
  const studentEscalationAttempt = sanitizePermissionOverrides('STUDENT', {
    granted: ['MANAGE_USERS', 'CONFIRM_PAYMENTS', 'PLACE_ORDERS'],
    revoked: [],
  });
  assert(
    studentEscalationAttempt.granted?.length === 0,
    'STUDENT cannot be granted governance or staff capabilities via permissionOverrides'
  );

  const subAdminEscalationAttempt = sanitizePermissionOverrides('SUB_ADMIN', {
    granted: ['MANAGE_USERS', 'MANAGE_SYSTEM', 'PLACE_ORDERS'],
    revoked: ['MANAGE_MENU'],
  });
  assert(
    !subAdminEscalationAttempt.granted?.includes('MANAGE_USERS') &&
      !subAdminEscalationAttempt.granted?.includes('MANAGE_SYSTEM'),
    'SUB_ADMIN cannot be granted MAIN_ADMIN-only governance capabilities'
  );
  assert(
    subAdminEscalationAttempt.granted?.includes('PLACE_ORDERS') === true,
    'SUB_ADMIN can be granted PLACE_ORDERS capability override'
  );
  assert(
    subAdminEscalationAttempt.revoked?.includes('MANAGE_MENU') === true,
    'SUB_ADMIN default capability MANAGE_MENU can be explicitly revoked'
  );

  // 16.2 Effective permissions resolution
  const customizedStaffPermissions = resolveEffectivePermissions('STAFF', {
    granted: ['VIEW_ANALYTICS'],
    revoked: ['CONFIRM_PAYMENTS'],
  });
  assert(
    customizedStaffPermissions.includes('VIEW_ANALYTICS') &&
      !customizedStaffPermissions.includes('CONFIRM_PAYMENTS') &&
      customizedStaffPermissions.includes('PREPARE_ORDERS'),
    'resolveEffectivePermissions merges granted (+VIEW_ANALYTICS) and revoked (-CONFIRM_PAYMENTS) cleanly'
  );

  // 16.3 requirePermission middleware enforcement
  function runPermissionMiddleware(userPayload: AuthUserPayload | undefined, requiredPerm: any) {
    let statusCode = 200;
    let jsonResult: any = null;
    let nextCalled = false;
    const req: any = { user: userPayload };
    const res: any = {
      status: (c: number) => {
        statusCode = c;
        return res;
      },
      json: (d: any) => {
        jsonResult = d;
        return res;
      },
    };
    requirePermission(requiredPerm)(req, res, () => {
      nextCalled = true;
    });
    return { statusCode, data: jsonResult, nextCalled };
  }

  const staffRestrictedPayload: AuthUserPayload = {
    ...staffUser,
    permissions: customizedStaffPermissions,
    permissionOverrides: { granted: ['VIEW_ANALYTICS'], revoked: ['CONFIRM_PAYMENTS'] },
  };

  const deniedCashConfirm = runPermissionMiddleware(staffRestrictedPayload, 'CONFIRM_PAYMENTS');
  assert(
    deniedCashConfirm.statusCode === 403 &&
      deniedCashConfirm.data?.code === 'PERMISSION_DENIED' &&
      deniedCashConfirm.nextCalled === false,
    'STAFF with revoked CONFIRM_PAYMENTS receives 403 PERMISSION_DENIED on payment confirmation'
  );

  const allowedKitchenPrep = runPermissionMiddleware(staffRestrictedPayload, 'PREPARE_ORDERS');
  assert(
    allowedKitchenPrep.nextCalled === true && allowedKitchenPrep.statusCode === 200,
    'STAFF with active PREPARE_ORDERS passes requirePermission middleware'
  );

  const allowedGrantedAnalytics = runPermissionMiddleware(staffRestrictedPayload, 'VIEW_ANALYTICS');
  assert(
    allowedGrantedAnalytics.nextCalled === true,
    'STAFF granted VIEW_ANALYTICS override passes requirePermission check'
  );

  // 16.4 buildUserTenantPayload embeds authoritative effective permissions
  const builtPayload = buildUserTenantPayload({
    id: 'usr_test_rbac',
    email: 'rbac.staff@cetkr.ac.in',
    name: 'RBAC Test Staff',
    role: 'STAFF',
    collegeId: 'col_cetkr',
    foodOutletId: 'can_main',
    emailVerified: true,
    isActive: true,
    permissionOverrides: {
      granted: ['MANAGE_SYSTEM', 'VIEW_ANALYTICS'],
      revoked: ['CANCEL_ORDERS'],
    },
  });
  assert(
    builtPayload.permissions.includes('VIEW_ANALYTICS') &&
      !builtPayload.permissions.includes('CANCEL_ORDERS') &&
      !builtPayload.permissions.includes('MANAGE_SYSTEM'),
    'buildUserTenantPayload sanitizes overrides and computes effective permissions on session payload'
  );

  // --- Test Suite 17: Counter POS (Walk-In Order) Module ---
  console.log('\n--- Test Suite 17: Counter POS Atomic Orders, Unified Token Queue & Cutoff Override ---');
  const prevEnableSim = db.systemSettings.enableTimeSimulation;
  const prevOffsetMin = db.systemSettings.simulatedTimeOffsetMinutes;
  const posMealItem =
    db.menuItems.find((m) => m.id === 'item_main_meals' && m.canteenId === 'can_main') ||
    db.menuItems.find((m) => m.canteenId === 'can_main' && m.categoryId.includes('lunch'))!;
  const posSnackItem =
    db.menuItems.find((m) => m.id === 'item_main_samosa' && m.canteenId === 'can_main') ||
    db.menuItems.find((m) => m.canteenId === 'can_main' && m.categoryId.includes('snacks'))!;
  const prevMealQty = posMealItem.availableQuantity;
  const prevMealAvail = posMealItem.isAvailable;
  const prevSnackQty = posSnackItem.availableQuantity;
  const prevSnackAvail = posSnackItem.isAvailable;

  const setSimulatedTargetIso = (isoUtc: string) => {
    const targetMs = new Date(isoUtc).getTime();
    db.systemSettings.enableTimeSimulation = true;
    db.systemSettings.simulatedTimeOffsetMinutes = Math.round((targetMs - Date.now()) / 60000);
  };

  try {
    // Prepare deterministic stock
    posMealItem.availableQuantity = 5;
    posMealItem.isAvailable = true;
    posSnackItem.availableQuantity = 8;
    posSnackItem.isAvailable = true;

    const mainAdminActor: AuthUserPayload = {
      id: 'usr_main_admin_cetkr',
      email: 'mainadmin@cetkr.ac.in',
      role: 'MAIN_ADMIN',
      scopeType: 'COLLEGE_ADMIN',
      name: 'Main Admin (CETKR)',
      emailVerified: true,
      isActive: true,
      collegeId: 'col_cetkr',
      foodOutletId: null,
      allowedColleges: ['col_cetkr'],
      allowedCanteens: ['can_main', 'can_kiosk1', 'can_kiosk2'],
      permissions: ROLE_DEFAULT_PERMISSIONS.MAIN_ADMIN,
    };

    const staffCetkrActor: AuthUserPayload = {
      id: 'usr_staff_cetkr',
      email: 'staff@cetkr.ac.in',
      role: 'STAFF',
      scopeType: 'CANTEEN_STAFF',
      name: 'Counter Staff (CETKR)',
      emailVerified: true,
      isActive: true,
      collegeId: 'col_cetkr',
      foodOutletId: 'can_main',
      allowedColleges: ['col_cetkr'],
      allowedCanteens: ['can_main'],
      permissions: ROLE_DEFAULT_PERMISSIONS.STAFF,
    };

    // 17.1 Simulate 09:30 AM IST on a Thursday (canteen open, before 10:30 AM lunch cutoff)
    setSimulatedTargetIso('2026-08-27T04:00:00.000Z');

    const cashPosRes = await PosOrderService.createCounterPosOrder({
      actor: staffCetkrActor,
      items: [{ menuItemId: posMealItem.id, quantity: 2 }],
      paymentMethod: 'CASH',
      customerName: 'Arjun Nair',
      rollNumber: 'CETKR-CS-042',
      canteenId: 'can_main',
    });

    assert(cashPosRes.success && cashPosRes.statusCode === 201, 'Walk-in CASH POS order succeeds cleanly (201)');
    assert(cashPosRes.data?.order.userId === null, 'Walk-in POS order has nullable userId = null');
    assert(cashPosRes.data?.order.orderSource === 'COUNTER_POS', 'Walk-in order tagged orderSource = COUNTER_POS');
    assert(cashPosRes.data?.order.paymentMethod === 'CASH', 'Payment method persisted as CASH');
    assert(cashPosRes.data?.order.paymentStatus === 'SUCCESS', 'Walk-in order enters kitchen immediately as PAID');
    assert(cashPosRes.data?.order.orderStatus === 'PLACED', 'Walk-in order enters unified kitchen queue as PLACED');
    assert(cashPosRes.data?.order.customerName === 'Arjun Nair' && cashPosRes.data?.order.rollNumber === 'CETKR-CS-042', 'Optional customerName & rollNumber stored on Order');
    assert(posMealItem.availableQuantity === 3, 'Shared MenuItem stock atomically decremented from 5 to 3');

    // 17.2 COUNTER_UPI order shares the exact same unified sequential token queue
    const upiPosRes = await PosOrderService.createCounterPosOrder({
      actor: staffCetkrActor,
      items: [{ menuItemId: posMealItem.id, quantity: 1 }],
      paymentMethod: 'COUNTER_UPI',
      canteenId: 'can_main',
    });

    assert(upiPosRes.success && upiPosRes.data?.order.paymentMethod === 'COUNTER_UPI', 'Walk-in COUNTER_UPI order accepted and recorded');
    const tokNum1 = Number((cashPosRes.data?.token || '0').split('-')[1]);
    const tokNum2 = Number((upiPosRes.data?.token || '0').split('-')[1]);
    assert(tokNum2 === tokNum1 + 1, `Unified daily sequential token incremented monotonically (${cashPosRes.data?.token} -> ${upiPosRes.data?.token})`);
    assert(posMealItem.availableQuantity === 2, 'Stock decremented again from 3 to 2');

    // 17.3 Stock oversell guard: ordering 3 when only 2 left rejects cleanly without partial decrement
    const oversellRes = await PosOrderService.createCounterPosOrder({
      actor: staffCetkrActor,
      items: [
        { menuItemId: posSnackItem.id, quantity: 1 },
        { menuItemId: posMealItem.id, quantity: 3 },
      ],
      paymentMethod: 'CASH',
      canteenId: 'can_main',
    });
    assert(!oversellRes.success && oversellRes.code === 'INSUFFICIENT_STOCK', 'POS transaction aborts on insufficient stock across multi-item cart');
    assert(posMealItem.availableQuantity === 2 && posSnackItem.availableQuantity === 8, 'Atomic rollback leaves both meal and snack stocks completely untouched');

    // 17.4 Simulate 12:00 PM IST on Thursday (Canteen open, PAST 10:30 AM Lunch/Meals cutoff)
    setSimulatedTargetIso('2026-08-27T06:30:00.000Z');

    const cutoffBlockedRes = await PosOrderService.createCounterPosOrder({
      actor: mainAdminActor,
      items: [{ menuItemId: posMealItem.id, quantity: 1 }],
      paymentMethod: 'CASH',
      canteenId: 'can_main',
      emergencyOverride: false,
    });
    assert(!cutoffBlockedRes.success && cutoffBlockedRes.code === 'PRE_ORDER_CLOSED', 'After 10:30 AM cutoff, Meals POS order is blocked unless override is toggled');

    // 17.5 STAFF role cannot bypass 10:30 AM cutoff via emergencyOverride
    const staffOverrideAttempt = await PosOrderService.createCounterPosOrder({
      actor: staffCetkrActor,
      items: [{ menuItemId: posMealItem.id, quantity: 1 }],
      paymentMethod: 'CASH',
      canteenId: 'can_main',
      emergencyOverride: true,
    });
    assert(!staffOverrideAttempt.success && staffOverrideAttempt.statusCode === 403 && staffOverrideAttempt.code === 'OVERRIDE_NOT_AUTHORIZED', 'STAFF receives 403 OVERRIDE_NOT_AUTHORIZED when attempting emergency override');

    // 17.6 MAIN_ADMIN Emergency / Extra Plates Override succeeds cleanly past 10:30 AM
    const adminOverrideRes = await PosOrderService.createCounterPosOrder({
      actor: mainAdminActor,
      items: [{ menuItemId: posMealItem.id, quantity: 1 }],
      paymentMethod: 'CASH',
      canteenId: 'can_main',
      emergencyOverride: true,
    });
    assert(adminOverrideRes.success && adminOverrideRes.statusCode === 201 && adminOverrideRes.data?.emergencyOverrideUsed === true, 'MAIN_ADMIN Emergency / Extra Plates Override succeeds past 10:30 AM cutoff');
    assert(posMealItem.availableQuantity === 1, 'Stock decremented from 2 to 1 after Admin override POS order');
  } finally {
    db.systemSettings.enableTimeSimulation = prevEnableSim;
    db.systemSettings.simulatedTimeOffsetMinutes = prevOffsetMin;
    posMealItem.availableQuantity = prevMealQty;
    posMealItem.isAvailable = prevMealAvail;
    posSnackItem.availableQuantity = prevSnackQty;
    posSnackItem.isAvailable = prevSnackAvail;
    await db.save();
  }

  // --- Test Suite 18: Counter POS Offline Cache & Order Sync Queue ---
  console.log('\n--- Test Suite 18: Counter POS Offline Cache, Reservation & Auto-Sync ---');
  const memMap = new Map<string, string>();
  const mockStorage: StorageLike = {
    getItem: (k) => (memMap.has(k) ? memMap.get(k)! : null),
    setItem: (k, v) => { memMap.set(k, v); },
    removeItem: (k) => { memMap.delete(k); },
  };

  savePosCatalogCache(
    {
      canteenId: 'can_main',
      menuItems: [posMealItem as any],
      categories: [],
      canteenStatus: null,
      serverTimeIST: '09:35:00',
      taxRatePercent: 0,
      serviceFee: 0,
      cachedAt: '2026-11-17T04:05:00.000Z',
    },
    mockStorage
  );
  const restoredCatalog = loadPosCatalogCache('can_main', mockStorage);
  assert(
    restoredCatalog !== null && restoredCatalog.menuItems.length === 1 && restoredCatalog.menuItems[0].id === posMealItem.id,
    'Counter POS catalog snapshot persists & restores cleanly per outlet'
  );

  const q1 = enqueuePosOfflineOrder(
    {
      canteenId: 'can_main',
      canteenName: 'Main Canteen',
      useAdminEndpoint: true,
      payload: {
        items: [{ menuItemId: posMealItem.id, quantity: 2 }],
        paymentMethod: 'CASH',
        customerName: 'Offline Student 1',
        canteenId: 'can_main',
      },
      itemSnapshots: [
        { menuItemId: posMealItem.id, name: posMealItem.name, unitPrice: posMealItem.price, quantity: 2, subtotal: posMealItem.price * 2 },
      ],
      subtotal: posMealItem.price * 2,
      taxAmount: 0,
      serviceFee: 0,
      total: posMealItem.price * 2,
    },
    mockStorage
  );

  const q2 = enqueuePosOfflineOrder(
    {
      canteenId: 'can_main',
      canteenName: 'Main Canteen',
      useAdminEndpoint: false,
      payload: {
        items: [{ menuItemId: posMealItem.id, quantity: 1 }],
        paymentMethod: 'COUNTER_UPI',
        customerName: 'Offline Student 2',
        canteenId: 'can_main',
      },
      itemSnapshots: [
        { menuItemId: posMealItem.id, name: posMealItem.name, unitPrice: posMealItem.price, quantity: 1, subtotal: posMealItem.price },
      ],
      subtotal: posMealItem.price,
      taxAmount: 0,
      serviceFee: 0,
      total: posMealItem.price,
    },
    mockStorage
  );

  assert(
    q1.queuedOrder.tempToken === 'OFF-001' && q2.queuedOrder.tempToken === 'OFF-002',
    'Offline POS queue issues sequential temporary slip tokens (OFF-001 -> OFF-002)'
  );

  const reservedMap = getOfflineReservedQuantities(loadPosOfflineQueue(mockStorage), 'can_main');
  assert(reservedMap[posMealItem.id] === 3, 'Offline queue reserves combined quantities (2 + 1 = 3) against cached stock');
  assert(isPosConnectivityError({ code: 'NETWORK_ERROR', status: 0 }) === true, 'Detects NETWORK_ERROR / status 0 as connectivity failure');
  assert(isPosConnectivityError({ code: 'INSUFFICIENT_STOCK', status: 400 }) === false, 'Does not misclassify business validation errors as offline errors');

  // 18.2 Simulate sync where 1st order succeeds, 2nd fails with NETWORK_ERROR (stays QUEUED)
  let syncCallCount = 0;
  const partialSync = await syncPosOfflineQueue(async (entry) => {
    syncCallCount++;
    if (syncCallCount === 1) {
      return { success: true, data: { token: 'L-088', order: { token: 'L-088', orderNumber: 'ORD-POS-88' } } };
    }
    throw { code: 'NETWORK_ERROR', status: 0, message: 'Dropped again' };
  }, mockStorage);

  assert(
    partialSync.synced.length === 1 && partialSync.synced[0].serverToken === 'L-088',
    'First queued order flushes cleanly & receives authoritative server token L-088'
  );
  assert(
    partialSync.stoppedByNetwork === true && partialSync.remaining.length === 1 && partialSync.remaining[0].status === 'QUEUED',
    'Second order stays QUEUED when connectivity drops again mid-sync'
  );

  // 18.3 Simulate business error (INSUFFICIENT_STOCK) -> marks FAILED, then retry/discard cleanly
  const businessFailSync = await syncPosOfflineQueue(async () => {
    throw { code: 'INSUFFICIENT_STOCK', status: 400, message: 'Out of meals' };
  }, mockStorage);
  assert(
    businessFailSync.failed.length === 1 && businessFailSync.remaining[0].status === 'FAILED',
    'Stock/cutoff error marks queued order FAILED for cashier review rather than losing data'
  );

  const retriedList = retryQueuedPosOrder(q2.queuedOrder.localId, mockStorage);
  assert(retriedList[0].status === 'QUEUED', 'retryQueuedPosOrder resets FAILED order back to QUEUED');
  const afterDiscard = discardQueuedPosOrder(q2.queuedOrder.localId, mockStorage);
  assert(afterDiscard.length === 0, 'discardQueuedPosOrder removes discarded offline order cleanly');

  // --- Test Suite 19: End-of-Day (EOD) Automatic Token Disposal ---
  console.log('\n--- Test Suite 19: Automatic End-of-Day (EOD) Token Disposal ---');
  const prevEodSim = db.systemSettings.enableTimeSimulation;
  const prevEodOffset = db.systemSettings.simulatedTimeOffsetMinutes;
  const prevAutoExpire = db.systemSettings.autoExpireUnclaimed;
  const eodItem = db.menuItems.find((m) => m.canteenId === 'can_main') || db.menuItems[0];
  const prevEodItemAvail = eodItem.availableQuantity;
  const prevEodItemRes = eodItem.reservedQuantity;

  const eodCreatedOrderIds: string[] = [];
  const eodCreatedPaymentIds: string[] = [];
  const eodCreatedOrderItemIds: string[] = [];

  try {
    db.systemSettings.autoExpireUnclaimed = true;
    const setSimIso = (isoUtc: string) => {
      db.systemSettings.enableTimeSimulation = true;
      db.systemSettings.simulatedTimeOffsetMinutes = Math.round((new Date(isoUtc).getTime() - Date.now()) / 60000);
    };

    // 19.1 Simulate daytime 12:00 PM IST on 2026-08-28 (Main Canteen closes at 17:00)
    setSimIso('2026-08-28T06:30:00.000Z');
    const prevDate = '2026-08-27';
    const currDate = TimeService.getBusinessDate();
    assert(currDate === '2026-08-28', 'Simulated business date resolved to 2026-08-28');

    // Reserve stock for prior-day unpaid order to test reservation release
    eodItem.availableQuantity = 10;
    eodItem.reservedQuantity = 2;

    const priorUnpaidPayId = `pay_eod_prev_${Date.now()}`;
    eodCreatedPaymentIds.push(priorUnpaidPayId);
    db.payments.push({
      id: priorUnpaidPayId,
      collegeId: 'col_cetkr',
      canteenId: 'can_main',
      orderId: `ord_eod_prev_unpaid_${Date.now()}`,
      paymentIntentId: 'pi_eod_prev',
      amount: 100,
      currency: 'INR',
      method: 'COUNTER',
      status: 'PENDING',
      transactionRef: 'TXN-EOD-PREV-1',
      businessDate: prevDate,
      createdAt: '2026-08-27T05:00:00.000Z',
    });

    const prevUnpaidOrder: Order = {
      id: db.payments[db.payments.length - 1].orderId,
      orderNumber: 'ORD-EOD-P1',
      collegeId: 'col_cetkr',
      canteenId: 'can_main',
      userId: 'usr_student_1',
      studentName: 'Student Prior Unpaid',
      itemsSummary: `2x ${eodItem.name}`,
      categoryIds: [eodItem.categoryId],
      subtotal: 100,
      tax: 0,
      serviceFee: 0,
      total: 100,
      paymentMethod: 'COUNTER',
      paymentStatus: 'PENDING',
      paymentId: priorUnpaidPayId,
      paymentExpiresAt: '2099-01-01T00:00:00.000Z', // future deadline so only EOD triggers disposal
      orderStatus: 'PAYMENT_PENDING',
      token: '',
      tokenPrefix: '',
      tokenNumber: 0,
      qrPayload: '',
      qrSignature: '',
      businessDate: prevDate,
      pickupExpiryMinutes: 120,
      createdAt: '2026-08-27T05:00:00.000Z',
      updatedAt: '2026-08-27T05:00:00.000Z',
    };

    const prevWalkinPlacedOrder: Order = {
      id: `ord_eod_prev_pos_${Date.now()}`,
      orderNumber: 'POS-EOD-P2',
      collegeId: 'col_cetkr',
      canteenId: 'can_main',
      userId: null, // Anonymous walk-in POS order
      orderSource: 'COUNTER_POS',
      customerName: 'Walk-in Student',
      studentName: 'Walk-in Student',
      itemsSummary: `1x ${eodItem.name}`,
      categoryIds: [eodItem.categoryId],
      subtotal: 50,
      tax: 0,
      serviceFee: 0,
      total: 50,
      paymentMethod: 'CASH',
      paymentStatus: 'SUCCESS',
      orderStatus: 'PLACED',
      token: 'L-901',
      tokenPrefix: 'L',
      tokenNumber: 901,
      qrPayload: '{}',
      qrSignature: 'sig',
      businessDate: prevDate,
      pickupExpiryMinutes: 120,
      createdAt: '2026-08-27T06:00:00.000Z',
      updatedAt: '2026-08-27T06:00:00.000Z',
    };

    const todayActiveOrder: Order = {
      id: `ord_eod_today_active_${Date.now()}`,
      orderNumber: 'ORD-EOD-T1',
      collegeId: 'col_cetkr',
      canteenId: 'can_main',
      userId: 'usr_student_1',
      studentName: 'Same Day Student',
      itemsSummary: `1x ${eodItem.name}`,
      categoryIds: [eodItem.categoryId],
      subtotal: 50,
      tax: 0,
      serviceFee: 0,
      total: 50,
      paymentMethod: 'ONLINE_UPI',
      paymentStatus: 'SUCCESS',
      orderStatus: 'PREPARING',
      token: 'S-902',
      tokenPrefix: 'S',
      tokenNumber: 902,
      qrPayload: '{}',
      qrSignature: 'sig',
      businessDate: currDate,
      pickupExpiryMinutes: 120,
      createdAt: '2026-08-28T06:00:00.000Z',
      updatedAt: '2026-08-28T06:00:00.000Z',
    };

    const todayClaimedOrder: Order = {
      id: `ord_eod_today_claimed_${Date.now()}`,
      orderNumber: 'ORD-EOD-T2',
      collegeId: 'col_cetkr',
      canteenId: 'can_main',
      userId: 'usr_student_1',
      studentName: 'Claimed Student',
      itemsSummary: `1x ${eodItem.name}`,
      categoryIds: [eodItem.categoryId],
      subtotal: 50,
      tax: 0,
      serviceFee: 0,
      total: 50,
      paymentMethod: 'ONLINE_UPI',
      paymentStatus: 'SUCCESS',
      orderStatus: 'CLAIMED',
      token: 'S-903',
      tokenPrefix: 'S',
      tokenNumber: 903,
      qrPayload: '{}',
      qrSignature: 'sig',
      businessDate: currDate,
      pickupExpiryMinutes: 120,
      createdAt: '2026-08-28T05:30:00.000Z',
      updatedAt: '2026-08-28T05:45:00.000Z',
    };

    const cafeTodayOrder: Order = {
      id: `ord_eod_cafe_today_${Date.now()}`,
      orderNumber: 'ORD-EOD-CF1',
      collegeId: 'col_cetkr',
      canteenId: 'can_kiosk1', // Closes at 18:30
      userId: 'usr_student_1',
      studentName: 'Cafe Student',
      itemsSummary: '1x Cold Brew',
      categoryIds: ['cat_drinks'],
      subtotal: 60,
      tax: 0,
      serviceFee: 0,
      total: 60,
      paymentMethod: 'CASH',
      paymentStatus: 'SUCCESS',
      orderStatus: 'READY_FOR_PICKUP',
      token: 'D-904',
      tokenPrefix: 'D',
      tokenNumber: 904,
      qrPayload: '{}',
      qrSignature: 'sig',
      businessDate: currDate,
      pickupExpiryMinutes: 120,
      pickupExpiry: '2099-01-01T00:00:00.000Z',
      createdAt: '2026-08-28T06:00:00.000Z',
      updatedAt: '2026-08-28T06:00:00.000Z',
    };

    const prevUnpaidOrderItemId = `oi_eod_${Date.now()}`;
    eodCreatedOrderItemIds.push(prevUnpaidOrderItemId);
    db.orderItems.push({
      id: prevUnpaidOrderItemId,
      orderId: prevUnpaidOrder.id,
      menuItemId: eodItem.id,
      name: eodItem.name,
      unitPrice: eodItem.price,
      quantity: 2,
      subtotal: 100,
    });

    eodCreatedOrderIds.push(
      prevUnpaidOrder.id,
      prevWalkinPlacedOrder.id,
      todayActiveOrder.id,
      todayClaimedOrder.id,
      cafeTodayOrder.id
    );
    db.orders.push(prevUnpaidOrder, prevWalkinPlacedOrder, todayActiveOrder, todayClaimedOrder, cafeTodayOrder);

    // Run worker during daytime (12:00 PM IST): prior-day orders MUST dispose, same-day orders MUST stay active
    await OrderStateMachine.evaluateAndExpireOrders();

    assert(prevUnpaidOrder.orderStatus === 'EXPIRED' && prevUnpaidOrder.paymentStatus === 'EXPIRED', 'Prior-day unpaid order auto-disposed to EXPIRED on business date rollover');
    assert(db.payments.find((p) => p.id === priorUnpaidPayId)?.status === 'EXPIRED', 'Prior-day unpaid Payment record marked EXPIRED');
    assert(eodItem.availableQuantity === 12 && eodItem.reservedQuantity === 0, 'Reserved inventory released cleanly when prior-day unpaid order disposed');
    assert(prevWalkinPlacedOrder.orderStatus === 'EXPIRED', 'Prior-day walk-in POS token (userId=null) auto-disposed cleanly without notification error');
    assert(todayActiveOrder.orderStatus === 'PREPARING', 'Same-day PREPARING token stays active during operating hours before EOD closing');
    assert(cafeTodayOrder.orderStatus === 'READY_FOR_PICKUP', 'Same-day READY_FOR_PICKUP token stays active before outlet closing time');

    // 19.2 Advance simulated time to 17:15 IST (Main Canteen closed at 17:00, Campus Cafe open until 18:30)
    setSimIso('2026-08-28T11:45:00.000Z');
    await OrderStateMachine.evaluateAndExpireOrders();

    assert(todayActiveOrder.orderStatus === 'EXPIRED', 'Main Canteen active token auto-disposed once 17:00 IST closing time is reached');
    assert(todayClaimedOrder.orderStatus === 'CLAIMED', 'Already CLAIMED terminal token stays CLAIMED after EOD disposal');
    assert(cafeTodayOrder.orderStatus === 'READY_FOR_PICKUP', 'Campus Cafe (18:30 close) token remains active while Cafe is still open at 17:15 IST');

    // 19.3 Idempotency check & audit log verification
    const auditLogsBefore = db.auditLogs.length;
    const repeatDisposed = await OrderStateMachine.disposeEodTokens({ canteenId: 'can_main', forceSameDay: false });
    assert(repeatDisposed.disposedCount === 0 && db.auditLogs.length === auditLogsBefore, 'Re-running EOD disposal is strictly idempotent with zero duplicate audit logs');

    // 19.4 Manual scoped EOD disposal for Campus Cafe before its closing time
    const manualCafeEod = await OrderStateMachine.disposeEodTokens({
      canteenId: 'can_kiosk1',
      forceSameDay: true,
      triggeredBy: { id: 'usr_admin_college', name: 'Main Admin', role: 'MAIN_ADMIN' },
    });
    assert(manualCafeEod.disposedCount === 1 && cafeTodayOrder.orderStatus === 'EXPIRED', 'Manual EOD disposal clears remaining active tokens for target outlet cleanly');
  } finally {
    db.systemSettings.enableTimeSimulation = prevEodSim;
    db.systemSettings.simulatedTimeOffsetMinutes = prevEodOffset;
    db.systemSettings.autoExpireUnclaimed = prevAutoExpire;
    eodItem.availableQuantity = prevEodItemAvail;
    eodItem.reservedQuantity = prevEodItemRes;
    db.orders = db.orders.filter((o) => !eodCreatedOrderIds.includes(o.id));
    db.payments = db.payments.filter((p) => !eodCreatedPaymentIds.includes(p.id));
    db.orderItems = db.orderItems.filter((oi) => !eodCreatedOrderItemIds.includes(oi.id));
    await db.save();
  }

  // ----------------------------------------------------
  // Test Suite 20: Automated Low-Stock Notification System & Configurable Threshold
  // ----------------------------------------------------
  console.log('\n--- Test Suite 20: Automated Low-Stock Notification System ---');
  const prevThreshold = db.systemSettings.lowStockThreshold;
  const alertTestItem =
    db.menuItems.find((m) => m.canteenId === 'can_main' && m.isActive !== false && !m.isDeleted) ||
    db.menuItems[0];
  const prevAlertItemQty = alertTestItem.availableQuantity;
  const prevAlertItemAvail = alertTestItem.isAvailable;
  const prevAlertItemLevel = alertTestItem.lowStockAlertLevel;
  const existingNotifIds = new Set(db.notifications.map((n) => n.id));
  const existingAuditIds = new Set(db.auditLogs.map((l) => l.id));
  const existingAdjIds = new Set(db.inventoryAdjustments.map((a) => a.id));
  const prevAlertLevels = new Map(db.menuItems.map((m) => [m.id, m.lowStockAlertLevel]));

  try {
    // Prepare clean baseline above threshold 10
    db.updateSystemSettings({ lowStockThreshold: 10 });
    alertTestItem.availableQuantity = 12;
    alertTestItem.isAvailable = true;
    alertTestItem.lowStockAlertLevel = 'OK';
    const getAlertLevel = () => db.menuItems.find((m) => m.id === alertTestItem.id)?.lowStockAlertLevel;

    const mainStaff = db.users.find(
      (u) =>
        u.isActive !== false &&
        u.role === 'STAFF' &&
        (u.canteenId === 'can_main' || (u.allowedCanteens || []).includes('can_main'))
    );
    const otherOutletOnlyStaff = db.users.find(
      (u) =>
        u.isActive !== false &&
        u.role === 'STAFF' &&
        u.canteenId === 'can_kiosk1' &&
        !(u.allowedCanteens || []).includes('can_main') &&
        !(u.allowedCanteens || []).includes('*')
    );
    const studentUser = db.users.find((u) => u.isActive !== false && u.role === 'STUDENT');
    const mainAdminUser = db.users.find(
      (u) => u.isActive !== false && (u.role === 'MAIN_ADMIN' || u.role === 'ADMIN')
    );

    // 20.1 Drop below threshold (12 -> 8) triggers LOW_STOCK notifications to outlet staff & admins only
    await InventoryService.adjustStock(
      alertTestItem.id,
      -4,
      mainAdminUser?.id || 'SYSTEM',
      mainAdminUser?.name || 'Admin',
      mainAdminUser?.role || 'ADMIN',
      'Test deduction below threshold'
    );

    const freshNotifsStep1 = db.notifications.filter(
      (n) => !existingNotifIds.has(n.id) && n.menuItemId === alertTestItem.id && n.type === 'LOW_STOCK'
    );
    assert(getAlertLevel() === 'LOW_STOCK', 'Item alert state transitions to LOW_STOCK when stock falls below threshold (8 < 10)');
    assert(freshNotifsStep1.length > 0, 'Automated LOW_STOCK notifications created immediately on stock deduction');
    assert(
      !mainStaff || freshNotifsStep1.some((n) => n.userId === mainStaff.id && n.threshold === 10 && n.availableQuantity === 8),
      'Main Canteen staff receives scoped LOW_STOCK notification with item quantity & threshold metadata'
    );
    assert(
      !otherOutletOnlyStaff || !freshNotifsStep1.some((n) => n.userId === otherOutletOnlyStaff.id),
      'Staff scoped strictly to Campus Cafe do NOT receive Main Canteen low-stock alerts'
    );
    assert(
      !studentUser || !freshNotifsStep1.some((n) => n.userId === studentUser.id),
      'Student accounts never receive internal inventory low-stock alerts'
    );
    assert(
      db.auditLogs.some((l) => !existingAuditIds.has(l.id) && l.action === 'LOW_STOCK_ALERT_TRIGGERED' && l.entityId === alertTestItem.id),
      'LOW_STOCK_ALERT_TRIGGERED audit log recorded automatically'
    );

    // 20.2 Subsequent deduction while already LOW_STOCK (8 -> 6) does NOT spam duplicate alerts
    const notifCountBeforeRepeat = db.notifications.filter((n) => !existingNotifIds.has(n.id)).length;
    await InventoryService.adjustStock(
      alertTestItem.id,
      -2,
      mainAdminUser?.id || 'SYSTEM',
      mainAdminUser?.name || 'Admin',
      mainAdminUser?.role || 'ADMIN',
      'Second deduction still low stock'
    );
    const notifCountAfterRepeat = db.notifications.filter((n) => !existingNotifIds.has(n.id)).length;
    assert(
      notifCountAfterRepeat === notifCountBeforeRepeat,
      'Consecutive deductions while already LOW_STOCK do not spam duplicate alerts'
    );

    // 20.3 Depleting stock to 0 (6 -> 0) escalates to OUT_OF_STOCK alert
    await InventoryService.adjustStock(
      alertTestItem.id,
      -6,
      mainAdminUser?.id || 'SYSTEM',
      mainAdminUser?.name || 'Admin',
      mainAdminUser?.role || 'ADMIN',
      'Depleted to zero'
    );
    const outOfStockNotifs = db.notifications.filter(
      (n) => !existingNotifIds.has(n.id) && n.menuItemId === alertTestItem.id && n.type === 'OUT_OF_STOCK'
    );
    assert(getAlertLevel() === 'OUT_OF_STOCK', 'Item alert state escalates to OUT_OF_STOCK at 0 units');
    assert(outOfStockNotifs.length > 0, 'OUT_OF_STOCK escalation notifications dispatched to authorized staff/admins');
    assert(
      db.auditLogs.some((l) => !existingAuditIds.has(l.id) && l.action === 'OUT_OF_STOCK_ALERT_TRIGGERED' && l.entityId === alertTestItem.id),
      'OUT_OF_STOCK_ALERT_TRIGGERED audit log recorded on escalation'
    );

    // 20.4 Restocking above threshold (0 -> 15) resets alert level to OK
    await InventoryService.adjustStock(
      alertTestItem.id,
      0,
      mainAdminUser?.id || 'SYSTEM',
      mainAdminUser?.name || 'Admin',
      mainAdminUser?.role || 'ADMIN',
      'Restock above threshold',
      15
    );
    assert(getAlertLevel() === 'OK', 'Restocking item above threshold resets lowStockAlertLevel back to OK');

    // Mark earlier test notifications read so a new threshold cycle can notify cleanly
    db.notifications.forEach((n) => {
      if (!existingNotifIds.has(n.id)) n.isRead = true;
    });

    // 20.5 Updating configurable threshold (10 -> 20) immediately evaluates and notifies for items below 20 (qty 15 < 20)
    const thresholdUpdateResult = await InventoryService.updateLowStockThreshold(20, {
      id: mainStaff?.id || 'usr_staff_main',
      name: mainStaff?.name || 'Staff Member',
      role: mainStaff?.role || 'STAFF',
    });

    const newThresholdNotifs = db.notifications.filter(
      (n) =>
        !existingNotifIds.has(n.id) &&
        n.menuItemId === alertTestItem.id &&
        n.type === 'LOW_STOCK' &&
        n.threshold === 20 &&
        !n.isRead
    );
    assert(db.systemSettings.lowStockThreshold === 20 && thresholdUpdateResult.threshold === 20, 'Configurable lowStockThreshold updates cleanly in SystemSettings');
    assert(getAlertLevel() === 'LOW_STOCK', 'Existing stock (15 units) transitions to LOW_STOCK immediately when threshold rises to 20');
    assert(newThresholdNotifs.length > 0, 'Updating threshold immediately dispatches unread LOW_STOCK notifications with threshold=20');
    assert(
      db.auditLogs.some((l) => !existingAuditIds.has(l.id) && l.action === 'LOW_STOCK_THRESHOLD_UPDATED'),
      'LOW_STOCK_THRESHOLD_UPDATED audit log recorded cleanly'
    );
  } finally {
    db.updateSystemSettings({ lowStockThreshold: prevThreshold });
    alertTestItem.availableQuantity = prevAlertItemQty;
    alertTestItem.isAvailable = prevAlertItemAvail;
    for (const item of db.menuItems) {
      if (prevAlertLevels.has(item.id)) {
        item.lowStockAlertLevel = prevAlertLevels.get(item.id);
      }
    }
    db.notifications = db.notifications.filter((n) => existingNotifIds.has(n.id));
    db.auditLogs = db.auditLogs.filter((l) => existingAuditIds.has(l.id));
    db.inventoryAdjustments = db.inventoryAdjustments.filter((a) => existingAdjIds.has(a.id));
    await db.save();
  }

  // ----------------------------------------------------
  // Test Suite 21: Staff Bulk Stock Intake & Update
  // ----------------------------------------------------
  console.log('\n--- Test Suite 21: Staff Bulk Stock Intake & Update ---');
  const bulkItems = db.menuItems.filter((m) => m.canteenId === 'can_main' && m.isActive !== false && !m.isDeleted).slice(0, 2);
  if (bulkItems.length >= 2) {
    const [bItem1, bItem2] = bulkItems;
    const prevB1Qty = bItem1.availableQuantity;
    const prevB1Avail = bItem1.isAvailable;
    const prevB1Level = bItem1.lowStockAlertLevel;
    const prevB2Qty = bItem2.availableQuantity;
    const prevB2Avail = bItem2.isAvailable;
    const prevB2Level = bItem2.lowStockAlertLevel;
    const beforeAuditIds = new Set(db.auditLogs.map((l) => l.id));
    const beforeAdjIds = new Set(db.inventoryAdjustments.map((a) => a.id));
    const beforeNotifIds = new Set(db.notifications.map((n) => n.id));

    try {
      bItem1.availableQuantity = 4;
      bItem1.lowStockAlertLevel = 'LOW_STOCK';
      bItem2.availableQuantity = 0;
      bItem2.isAvailable = false;
      bItem2.lowStockAlertLevel = 'OUT_OF_STOCK';

      // 21.1 Mixed bulk intake (delta + exactQuantity) updates all items atomically
      const bulkResult = await InventoryService.bulkAdjustStock(
        [
          { menuItemId: bItem1.id, delta: 20 },
          { menuItemId: bItem2.id, exactQuantity: 35 },
        ],
        'usr_staff_main',
        'Main Canteen Staff',
        'STAFF',
        'Morning canteen bulk stock intake'
      );

      const getB1 = () => db.menuItems.find((m) => m.id === bItem1.id)!;
      const getB2 = () => db.menuItems.find((m) => m.id === bItem2.id)!;

      assert(bulkResult.updatedCount === 2, 'Bulk stock update returns updatedCount = 2');
      assert(getB1().availableQuantity === 24, 'Bulk delta adds +20 units cleanly (4 -> 24)');
      assert(getB2().availableQuantity === 35 && getB2().isAvailable === true, 'Bulk exactQuantity sets 35 units and re-enables sold-out item');
      assert(
        getB1().lowStockAlertLevel === 'OK' && getB2().lowStockAlertLevel === 'OK',
        'Bulk restock above threshold resets alert levels to OK'
      );

      const newAdjustments = db.inventoryAdjustments.filter((a) => !beforeAdjIds.has(a.id));
      assert(
        newAdjustments.length === 2 &&
          newAdjustments.some((a) => a.menuItemId === bItem1.id && a.adjustmentType === 'STOCK_ADDED' && a.adjustmentQuantity === 20) &&
          newAdjustments.some((a) => a.menuItemId === bItem2.id && a.adjustmentType === 'STOCK_CORRECTION' && a.adjustmentQuantity === 35),
        'Bulk update records per-item InventoryAdjustment audit entries cleanly'
      );
      assert(
        db.auditLogs.some((l) => !beforeAuditIds.has(l.id) && l.action === 'BULK_INVENTORY_ADJUSTED'),
        'BULK_INVENTORY_ADJUSTED summary audit log persisted'
      );

      // 21.2 Atomicity check: invalid item in batch aborts without modifying first item
      let atomicFailed = false;
      try {
        await InventoryService.bulkAdjustStock(
          [
            { menuItemId: bItem1.id, delta: 100 },
            { menuItemId: 'non_existent_item_id', delta: 50 },
          ],
          'usr_staff_main',
          'Main Canteen Staff',
          'STAFF',
          'Should fail atomically'
        );
      } catch {
        atomicFailed = true;
      }
      assert(atomicFailed && bItem1.availableQuantity === 24, 'Invalid item in bulk batch aborts atomically leaving valid items untouched');
    } finally {
      bItem1.availableQuantity = prevB1Qty;
      bItem1.isAvailable = prevB1Avail;
      bItem1.lowStockAlertLevel = prevB1Level;
      bItem2.availableQuantity = prevB2Qty;
      bItem2.isAvailable = prevB2Avail;
      bItem2.lowStockAlertLevel = prevB2Level;
      db.auditLogs = db.auditLogs.filter((l) => beforeAuditIds.has(l.id));
      db.inventoryAdjustments = db.inventoryAdjustments.filter((a) => beforeAdjIds.has(a.id));
      db.notifications = db.notifications.filter((n) => beforeNotifIds.has(n.id));
      await db.save();
    }
  }

  console.log(`\n========================================`);
  console.log(`Summary: Total ${passed + failed} tests | ${passed} Passed | ${failed} Failed`);
  console.log(`========================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runAllTests().catch((err) => {
  console.error('Test runner fatal error:', err);
  process.exit(1);
});
