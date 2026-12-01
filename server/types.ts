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

export type TenantScopeType = 'OUTLET_ADMIN' | 'CANTEEN_STAFF' | 'OUTLET_STAFF' | 'STUDENT' | 'COLLEGE_STUDENT' | 'GLOBAL_ADMIN' | 'COLLEGE_ADMIN';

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

export interface CollegeEmailDomain {
  id: string;
  collegeId: string;
  domain: string; // e.g. 'sngce.ac.in', 'student.sngce.ac.in'
  isActive: boolean;
  createdAt: string;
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
  createdAt: string;
  updatedAt: string;
}

export interface FoodOutlet {
  id: string;
  collegeId: string;
  name: string;
  code: string; // e.g. 'MAIN', 'COFFEE', 'JUICE'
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
  rating?: number;
  liveTokenCount?: number;
  contactPhone?: string;
  isOperatingDay?: boolean;
  isActive: boolean;
  typeLabel?: string;
  adminUserId?: string | null;
  adminName?: string | null;
  adminEmail?: string | null;
  createdAt: string;
  updatedAt: string;
}

// Canteen is aliased to FoodOutlet for backwards compatibility
export interface Canteen extends FoodOutlet {
  typeLabel?: string;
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
  allowCounterPayment?: boolean;
  allowOnlinePayment?: boolean;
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
  passwordHash?: string; // For MAIN_ADMIN, SUB_ADMIN, STAFF. Students are passwordless.
  emailVerified: boolean;
  isActive: boolean;
  foodOutletId?: string | null; // Required for SUB_ADMIN and STAFF; NULL for MAIN_ADMIN and STUDENT
  canteenId?: string;           // Synonymous with foodOutletId for backwards compatibility
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string | null;
  lastSeenAt?: string;
  phone?: string;
  studentId?: string; // Maps to StudentNumber
  department?: string;
  year?: string;
  collegeId?: string;
  scopeType?: TenantScopeType;
  allowedColleges?: string[];
  allowedCanteens?: string[];
  permissionOverrides?: PermissionOverrides;
}

export interface StudentProfile {
  id: string;
  userId: string;
  studentNumber: string; // Unique student roll / matriculation number
  department: string;
  year: string;          // e.g. "1st Year", "2nd Year", "3rd Year", "4th Year", "Postgrad"
  phoneNumber: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmailVerification {
  id: string;
  userId: string;
  tokenHash: string; // SHA-256 hash of the random token. Raw token is NEVER stored.
  type: 'REGISTRATION' | 'MAGIC_LINK';
  expiresAt: string;
  usedAt?: string | null;
  createdAt: string;
}

export interface UserSession {
  id: string;
  userId: string;
  sessionTokenHash: string; // SHA-256 hash of session token. Raw token never stored in DB.
  expiresAt: string;
  revokedAt?: string | null;
  createdAt: string;
  lastUsedAt: string;
  deviceInfo?: string;
  ipAddress?: string;
  userAgent?: string;
  lastActiveAt?: string;
}

export interface EmailRateLimit {
  id: string;
  email: string;
  action: 'REGISTRATION_VERIFICATION' | 'MAGIC_LINK';
  lastRequestedAt: string;
  requestCount: number;
  windowStart: string;
}

export interface Category {
  id: string;
  collegeId?: string;
  canteenId?: string;
  name: string;
  slug: string;
  description: string;
  imageUrl?: string;
  prefix: string; // e.g. 'B' for Breakfast, 'L' for Lunch, 'S' for Snacks, 'D' for Drinks
  orderingStartTime: string; // e.g. "08:30"
  orderingEndTime: string;   // e.g. "10:30" for Lunch, "17:30" for Snacks/Drinks/Breakfast
  timezone: string;          // e.g. "Asia/Kolkata"
  orderingMode: OrderingMode;
  isActive: boolean;
  displayOrder: number;
}

export interface MenuItem {
  id: string;
  collegeId?: string;
  canteenId?: string;
  categoryId: string;
  name: string;
  description: string;
  price: number;
  imageUrl: string;
  isVegetarian: boolean;
  isAvailable: boolean;
  isActive?: boolean;
  displayOrder?: number;
  availableQuantity: number;
  stockQuantity?: number; // Alias for availableQuantity
  reservedQuantity: number;
  soldQuantity: number;
  dailyRestockQuantity: number; // Baseline quantity automatically replenished every day
  autoRestockEnabled: boolean;  // Whether automatic next-day restock is active for this item
  lastRestockedDate?: string;   // "YYYY-MM-DD"
  lowStockThreshold: number;
  lowStockAlertLevel?: 'OK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
  maxDailyQuantity?: number;
  preparationTimeMinutes?: number;
  isDeleted?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryAdjustment {
  id: string;
  collegeId?: string;
  canteenId?: string;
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

export interface OrderingRule {
  id: string;
  categoryId: string;
  orderingStartTime: string;
  orderingEndTime: string;
  timezone: string;
  orderingMode: OrderingMode;
  isActive: boolean;
  messageIfClosed?: string;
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

export interface Order {
  id: string;
  orderNumber: string; // e.g. "ORD-1001"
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
  userName?: string;
  userEmail?: string;
  studentRollNo?: string;
  studentPhone?: string;
  emergencyOverride?: boolean;
  createdByUserId?: string;
  createdByUserName?: string;
  notes?: string;
  itemsSummary: string;
  items?: Array<{ menuItemId: string; name: string; price: number; quantity: number; unitPrice?: number; isVegetarian?: boolean }>;
  categoryIds: string[];
  subtotal: number;
  tax: number;
  serviceFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentId?: string | null;
  paymentExpiresAt?: string | null;
  paymentConfirmedAt?: string | null;
  paymentConfirmedBy?: string | null;
  paymentConfirmedByName?: string | null;
  orderStatus: OrderStatus;
  token: string;              // e.g. "B-101", "L-101", "S-101", "D-101" (empty or unassigned when PAYMENT_PENDING)
  tokenPrefix: string;        // "B", "L", "S", "D"
  tokenNumber: number;        // 101
  qrPayload: string;          // JSON string
  qrSignature: string;        // HMAC SHA256 signature
  businessDate: string;       // "YYYY-MM-DD"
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
}

export interface Payment {
  id: string;
  collegeId: string;
  canteenId: string;
  orderId: string;
  orderNumber?: string;
  studentName?: string;
  paymentIntentId: string;
  amount: number;
  currency: string;
  method: PaymentMethod;
  paymentMethod?: PaymentMethod;
  status: PaymentStatus;
  transactionRef: string;
  businessDate?: string;
  paidAt?: string | null;
  expiresAt?: string | null;
  verifiedAt?: string | null;
  verifiedByUserId?: string | null;
  verifiedByName?: string | null;
  verifiedByUserRole?: UserRole | null;
  cashierNotes?: string;
  errorMessage?: string | null;
  createdAt: string;
}

export interface DailyPaymentCounter {
  id: string;
  collegeId: string;
  canteenId: string;
  businessDate: string; // YYYYMMDD or YYYY-MM-DD
  currentSequence: number;
}

export interface DailyTokenCounter {
  id: string;
  collegeId?: string;
  canteenId?: string;
  businessDate: string; // "YYYY-MM-DD"
  prefix: string;       // "B", "L", "S", "D"
  currentNumber: number; // e.g., 100 -> starts 101
}

export interface OrderStatusHistory {
  id: string;
  collegeId?: string;
  canteenId?: string;
  orderId: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  changedByUserId: string;
  changedByName: string;
  note?: string;
  timestamp: string;
}

export interface Notification {
  id: string;
  collegeId?: string;
  canteenId?: string;
  canteenName?: string;
  userId: string;
  title: string;
  message: string;
  type: 'ORDER_PLACED' | 'PAYMENT_SUCCESS' | 'PAYMENT_CONFIRMED' | 'ORDER_PREPARING' | 'ORDER_READY' | 'ORDER_CLAIMED' | 'ORDER_EXPIRED' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'SYSTEM';
  orderId?: string;
  menuItemId?: string;
  menuItemName?: string;
  availableQuantity?: number;
  threshold?: number;
  isRead: boolean;
  createdAt: string;
}

export interface PasswordResetToken {
  id: string;
  userId: string;
  tokenHash: string; // SHA-256 hash of token. Raw token is NEVER stored in database.
  type: 'SETUP' | 'RESET';
  expiresAt: string;
  usedAt?: string | null;
  createdAt: string;
}

export interface AuditLog {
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
  details?: string;
  metadata?: Record<string, unknown>;
  timestamp: string;
}

export interface FeatureFlags {
  enableLiveOrderTracking: boolean; // MVP default: false (disables live order tracking and SignalR broadcasting)
  enableOnlinePayment: boolean;     // Future payment gateway flag (default: false for MVP)
  emergencyPauseOrdering?: boolean; // Emergency kill switch to pause student ordering
  emergencyNoticeMessage?: string;  // Banner message to display when ordering is paused
}

export interface SystemSettings {
  id: string;
  canteenName: string;
  canteenOpenTime: string;   // "08:30"
  canteenCloseTime: string;  // "17:30"
  lunchCutoffTime: string;   // "10:30"
  operatingTimezone: string; // "Asia/Kolkata"
  defaultPickupExpiryMinutes: number;
  taxRatePercent: number;
  serviceFee: number;
  simulatedTimeOffsetMinutes: number;
  enableTimeSimulation: boolean;
  enableWeekendOperation?: boolean; // When true, allows Saturday & Sunday canteen operations (override for special events)
  autoExpireUnclaimed: boolean;
  orderingPaused?: boolean;
  lastDailyRestockDate?: string;      // "YYYY-MM-DD" of last automatic restock execution
  autoRestockNextDayEnabled?: boolean; // Global automatic restock master switch
  lowStockThreshold?: number;         // Global stock threshold below which staff/kitchen flag items
  allowedStudentEmailDomains: string[]; // e.g. ['college.edu', 'campus.edu', 'univ.ac.in', 'student.college.edu', 'demo.college.edu']
  allowedEmailDomains?: string[];
  branding?: { logoUrl?: string; themeColor?: string };
  verificationTokenExpiryMinutes: number; // e.g. 60
  magicLinkExpiryMinutes: number;         // e.g. 15
  sessionDurationDays: number;            // e.g. 14
  paymentReservationExpiryMinutes: number; // Default: 10 minutes for Pay at Counter
  features: FeatureFlags;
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

export interface SchemaMigration {
  id: string;
  name: string;
  appliedAt: string;
}

export interface DatabaseSchema {
  colleges: College[];
  collegeEmailDomains: CollegeEmailDomain[];
  canteens: Canteen[];
  canteenSettings: CanteenSettings[];
  users: User[];
  studentProfiles: StudentProfile[];
  emailVerifications: EmailVerification[];
  userSessions: UserSession[];
  emailRateLimits: EmailRateLimit[];
  categories: Category[];
  menuItems: MenuItem[];
  orderingRules: OrderingRule[];
  orders: Order[];
  orderItems: OrderItem[];
  payments: Payment[];
  dailyPaymentCounters: DailyPaymentCounter[];
  dailyTokenCounters: DailyTokenCounter[];
  orderStatusHistory: OrderStatusHistory[];
  notifications: Notification[];
  auditLogs: AuditLog[];
  passwordResetTokens: PasswordResetToken[];
  inventoryAdjustments: InventoryAdjustment[];
  systemSettings: SystemSettings;
  migrations?: SchemaMigration[];
}
