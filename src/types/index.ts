export type UserRole = 'MAIN_ADMIN' | 'SUB_ADMIN' | 'STAFF' | 'STUDENT' | 'ADMIN' | 'OUTLET_ADMIN';

export type FoodOutletType = 'CANTEEN' | 'KIOSK' | 'MAIN_CANTEEN' | 'CAFE_BISTRO' | 'SNACK_BAR';

export type OrderingMode = 'PRE_ORDER' | 'REAL_TIME';

export type OrderSource = 'ONLINE_APP' | 'COUNTER_POS';

export type PaymentMethod =
  | 'COUNTER'
  | 'CASH'
  | 'COUNTER_UPI'
  | 'ONLINE_UPI'
  | 'ONLINE'
  | 'UPI'
  | 'CARD'
  | 'NET_BANKING'
  | 'MOCK';

export type PaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'REFUNDED' | 'CANCELLED' | 'EXPIRED';

export type OrderStatus = 
  | 'PAYMENT_PENDING'
  | 'PLACED' 
  | 'PREPARING' 
  | 'READY_FOR_PICKUP' 
  | 'CLAIMED' 
  | 'EXPIRED' 
  | 'CANCELLED';

export type ItemAvailabilityStatus = 
  | 'AVAILABLE' 
  | 'LOW_STOCK' 
  | 'SOLD_OUT' 
  | 'DISABLED' 
  | 'PRE_ORDER_CLOSED' 
  | 'CANTEEN_CLOSED';

export type InventoryAdjustmentType = 
  | 'STOCK_ADDED' 
  | 'STOCK_REMOVED' 
  | 'STOCK_CORRECTION' 
  | 'ORDER_RESERVATION' 
  | 'ORDER_RELEASE' 
  | 'ORDER_SOLD'
  | 'DAILY_RESTOCK';

export type TenantScopeType = 'OUTLET_ADMIN' | 'CANTEEN_STAFF' | 'STUDENT' | 'GLOBAL_ADMIN' | 'COLLEGE_ADMIN';

export type PermissionKey =
  | 'PLACE_ORDERS'
  | 'VIEW_ORDERS'
  | 'CONFIRM_PAYMENTS'
  | 'PREPARE_ORDERS'
  | 'VERIFY_TOKENS'
  | 'CANCEL_ORDERS'
  | 'MANAGE_INVENTORY'
  | 'MANAGE_MENU'
  | 'MANAGE_OUTLET_SETTINGS'
  | 'MANAGE_OUTLET_STAFF'
  | 'VIEW_ANALYTICS'
  | 'MANAGE_USERS'
  | 'MANAGE_SYSTEM';

export interface PermissionOverrides {
  granted?: PermissionKey[];
  revoked?: PermissionKey[];
}

export interface PermissionDefinition {
  key: PermissionKey;
  label: string;
  category: 'ORDERING' | 'OPERATIONS' | 'MANAGEMENT' | 'GOVERNANCE';
  description: string;
  mainAdminOnly?: boolean;
  studentAllowed?: boolean;
}

export interface CollegeEmailDomain {
  id: string;
  collegeId: string;
  domain: string; // e.g. 'sngce.ac.in', 'student.sngce.ac.in'
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface College {
  id: string;
  name: string;
  code: string; // Unique college code (e.g. 'SNGCE')
  shortCode: string;
  emailDomain?: string; // Primary domain e.g. 'sngce.ac.in'
  allowedEmailDomains: string[]; // Allowed domains e.g. ['sngce.ac.in']
  logoUrl?: string;
  logoIcon?: string;
  address?: string;
  city?: string;
  campus?: string;
  badgeColor?: string;
  isActive: boolean;
  totalCanteens?: number;
  activeStudents?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface FoodOutlet {
  id: string;
  collegeId: string;
  name: string;
  code: string; // 'MAIN' | 'COFFEE' | 'JUICE'
  type: FoodOutletType;
  description: string;
  location: string;
  building?: string;
  isOpen: boolean;
  openTime: string;
  closeTime: string;
  lunchCutoffTime?: string;
  specialties: string[];
  accentColor: string;
  liveTokenCount?: number;
  rating?: number;
  contactPhone?: string;
  isOperatingDay?: boolean;
  isActive: boolean;
  adminUserId?: string | null;
  adminName?: string | null;
  adminEmail?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface Canteen extends FoodOutlet {
  typeLabel: string;
}

export interface CanteenSettings {
  id: string;
  canteenId: string;
  openingTime: string;           // Default: "08:30"
  closingTime: string;           // Default: "17:30"
  lunchCutoffTime: string;       // Default: "10:30"
  timezone: string;              // Default: "Asia/Kolkata"
  pickupExpiryMinutes: number;   // Default: 30
  enableLiveOrderTracking: boolean; // Default: false
  createdAt: string;
  updatedAt: string;
}

export interface UserTenantScope {
  scopeType: TenantScopeType;
  allowedColleges: string[];
  allowedCanteens: string[];
  defaultCollegeId: string;
  defaultCanteenId: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  emailVerified?: boolean;
  isActive?: boolean;
  foodOutletId?: string | null;
  canteenId?: string;
  outletName?: string;
  outletCode?: string;
  phone?: string;
  studentId?: string;
  department?: string;
  year?: string;
  collegeId?: string;
  scopeType?: TenantScopeType;
  allowedColleges?: string[];
  allowedCanteens?: string[];
  permissions?: PermissionKey[];
  permissionOverrides?: PermissionOverrides;
  activeSessionCount?: number;
  lastLoginAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface PasswordResetToken {
  id: string;
  userId: string;
  tokenHash: string;
  type: 'SETUP' | 'RESET';
  expiresAt: string;
  usedAt?: string | null;
  createdAt: string;
}

export interface StudentProfile {
  id: string;
  userId: string;
  studentNumber: string;
  department: string;
  year: string;
  phoneNumber: string;
}

export interface AuthConfig {
  canteenName: string;
  allowedDomains: string[];
  verificationExpiryMinutes: number;
  magicLinkExpiryMinutes: number;
  sessionDurationDays: number;
}

export interface CanteenStatus {
  isOpen: boolean;
  status: 'OPEN' | 'CLOSED';
  openTime: string;
  closeTime: string;
  lunchCutoffTime: string;
  currentTimeIST: string;
  businessDate: string;
  dayOfWeekIST?: string;
  isWeekend?: boolean;
  isOperatingDay?: boolean;
  enableWeekendOperation?: boolean;
  message: string;
  secondsUntilOpen: number;
  secondsUntilClose: number;
}

export interface CategoryRuleStatus {
  categoryId: string;
  categoryName: string;
  isOpen: boolean;
  orderingMode: OrderingMode;
  orderingStartTime: string;
  orderingEndTime: string;
  secondsRemaining: number;
  message: string;
}

export interface Category {
  id: string;
  collegeId?: string;
  canteenId?: string;
  name: string;
  slug: string;
  description: string;
  imageUrl?: string;
  prefix: string;
  orderingStartTime: string;
  orderingEndTime: string;
  timezone: string;
  orderingMode: OrderingMode;
  isActive: boolean;
  displayOrder: number;
  ruleStatus?: CategoryRuleStatus;
}

export interface MenuItem {
  id: string;
  collegeId?: string;
  canteenId?: string;
  categoryId: string;
  categoryName?: string;
  categoryPrefix?: string;
  name: string;
  description: string;
  price: number;
  imageUrl: string;
  isVegetarian: boolean;
  isAvailable: boolean;
  isActive?: boolean;
  displayOrder?: number;
  availableQuantity: number;
  reservedQuantity: number;
  soldQuantity: number;
  dailyRestockQuantity: number;
  autoRestockEnabled: boolean;
  lastRestockedDate?: string;
  lowStockThreshold: number;
  isOrderable?: boolean;
  isSoldOut?: boolean;
  isLowStock?: boolean;
  availabilityStatus?: ItemAvailabilityStatus;
  availabilityReason?: string | null;
  categoryRuleStatus?: CategoryRuleStatus;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryAdjustment {
  id: string;
  menuItemId: string;
  menuItemName: string;
  previousQuantity: number;
  adjustmentQuantity: number;
  newQuantity: number;
  adjustmentType: InventoryAdjustmentType;
  reason: string;
  adjustedByUserId: string;
  adjustedByName: string;
  adjustedByUserRole: UserRole;
  adjustedAt: string;
}

export interface CartItem {
  menuItem: MenuItem;
  quantity: number;
}

export interface OrderItem {
  id: string;
  orderId: string;
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
  isVegetarian?: boolean;
}

export interface OrderStatusHistory {
  id: string;
  orderId: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  changedByUserId: string;
  changedByName: string;
  note?: string;
  timestamp: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  collegeId?: string;
  canteenId?: string;
  canteenName?: string;
  collegeName?: string;
  paymentReference?: string;
  userId: string | null;
  orderSource?: OrderSource;
  customerName?: string;
  rollNumber?: string;
  studentName: string;
  studentRollNo?: string;
  studentPhone?: string;
  emergencyOverride?: boolean;
  createdByUserId?: string;
  createdByUserName?: string;
  notes?: string;
  itemsSummary: string;
  categoryIds: string[];
  subtotal: number;
  tax: number;
  serviceFee: number;
  total: number;
  paymentMethod?: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentId?: string | null;
  paymentExpiresAt?: string | null;
  paymentConfirmedAt?: string | null;
  paymentConfirmedBy?: string | null;
  paymentConfirmedByName?: string | null;
  orderStatus: OrderStatus;
  token?: string | null;
  tokenPrefix?: string;
  tokenNumber?: number;
  qrPayload?: string | null;
  qrSignature?: string | null;
  businessDate: string;
  pickupExpiryMinutes: number;
  readyAt?: string | null;
  pickupExpiry?: string | null;
  claimedAt?: string | null;
  claimedBy?: string | null;
  claimedByName?: string | null;
  counterId?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  createdAt: string;
  updatedAt: string;
  items?: OrderItem[];
  itemCount?: number;
}

export interface PaymentItem {
  id: string;
  collegeId: string;
  canteenId: string;
  orderId: string;
  orderNumber?: string;
  userId: string;
  studentName?: string;
  amount: number;
  currency: string;
  method: PaymentMethod;
  status: PaymentStatus;
  transactionRef: string;
  paidAt?: string | null;
  expiresAt?: string | null;
  verifiedByUserId?: string | null;
  verifiedByName?: string | null;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  collegeId?: string;
  canteenId?: string;
  canteenName?: string;
  userId: string;
  title: string;
  message: string;
  type: string;
  orderId?: string;
  menuItemId?: string;
  menuItemName?: string;
  availableQuantity?: number;
  threshold?: number;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  collegeId?: string;
  canteenId?: string;
  foodOutletId?: string | null;
  userId: string;
  userName: string;
  userRole: UserRole;
  action: string;
  entity: string;
  entityType?: string;
  entityId: string;
  ipAddress?: string;
  metadata?: Record<string, unknown>;
  timestamp: string;
}

export type AuditLog = AuditLogItem;

export interface DashboardMetrics {
  todayRevenue: number;
  totalRevenue: number;
  todayOrderCount: number;
  pendingCount: number;
  preparingCount: number;
  readyCount: number;
  claimedCount: number;
  expiredCount: number;
  cancelledCount: number;
  pendingCounterCount?: number;
  breakfastSoldCount?: number;
  lunchSoldCount?: number;
  mealsSoldCount?: number;
  snacksSoldCount: number;
  drinksSoldCount: number;
  lowStockCount: number;
  soldOutCount?: number;
  totalMenuItems: number;
  avgOrderValue?: number;
  peakHourLabel?: string;
  peakHourOrders?: number;
  claimRatePercent?: number;
}

export interface HourlyVolumeItem {
  hour: string;
  hourNum: number;
  orders: number;
  revenue: number;
  peakType?: 'BREAKFAST_RUSH' | 'LUNCH_PEAK' | 'EVENING_TEA' | 'NORMAL';
  isPeak?: boolean;
}

export interface PaymentDistributionItem {
  method: string;
  name: string;
  count: number;
  revenue: number;
  color: string;
  percentage: number;
}

export interface RevenueDayItem {
  date?: string;
  day: string;
  revenue: number;
  orders: number;
  avgTicket: number;
  mainCanteen?: number;
  coffeeKiosk?: number;
  juiceKiosk?: number;
  hostelCanteen?: number;
}

export interface RevenueWeekItem {
  week: string;
  label: string;
  revenue: number;
  orders: number;
  avgTicket: number;
  growth?: number;
  mainCanteen?: number;
  coffeeKiosk?: number;
  juiceKiosk?: number;
  hostelCanteen?: number;
}

export interface DashboardCharts {
  hourlyVolume: HourlyVolumeItem[];
  categoryDistribution: { name: string; value: number; color: string; prefix?: string; revenue?: number }[];
  topItems: { name: string; sold: number; available: number; price: number; categoryName?: string }[];
  revenueByDay: RevenueDayItem[];
  revenueByWeek?: RevenueWeekItem[];
  paymentDistribution?: PaymentDistributionItem[];
  peakInsights?: {
    busiestHour: string;
    busiestHourOrders: number;
    busiestHourRevenue: number;
    lunchPreOrderConversion: number;
    avgFulfillmentTimeMinutes: number;
  };
}


export interface FeatureFlags {
  enableLiveOrderTracking: boolean; // MVP default: false
  enableOnlinePayment: boolean;
}

export interface SystemSettings {
  id: string;
  canteenName: string;
  canteenOpenTime: string;
  canteenCloseTime: string;
  lunchCutoffTime: string;
  operatingTimezone: string;
  defaultPickupExpiryMinutes: number;
  taxRatePercent: number;
  serviceFee: number;
  simulatedTimeOffsetMinutes: number;
  enableTimeSimulation: boolean;
  enableWeekendOperation?: boolean;
  autoExpireUnclaimed: boolean;
  lastDailyRestockDate?: string;
  autoRestockNextDayEnabled?: boolean;
  paymentReservationExpiryMinutes?: number;
  features?: FeatureFlags;
}

export interface QRPayload {
  orderId: string;
  token: string;
  businessDate: string;
  collegeId: string;
  canteenId: string;
  foodOutletId?: string;
  total: number;
  itemCount: number;
  issuedAt: string;
  signature: string;
}

