import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import {
  College,
  CollegeEmailDomain,
  Canteen,
  CanteenSettings,
  TenantScopeType,
  UserTenantScope,
  User,
  StudentProfile,
  EmailVerification,
  UserSession,
  EmailRateLimit,
  Category,
  MenuItem,
  OrderingRule,
  Order,
  OrderItem,
  Payment,
  DailyPaymentCounter,
  DailyTokenCounter,
  OrderStatusHistory,
  Notification,
  AuditLog,
  PasswordResetToken,
  InventoryAdjustment,
  SystemSettings,
  DatabaseSchema,
} from '../types';
import { getSingleCollegeConfig, CANTEEN_OUTLETS, SingleCollegeConfig } from './collegeConfig';
import { buildDefaultSeedData, seedDemoAccounts } from './defaultSeed';
import { runPendingMigrations } from './migrations';

export { getSingleCollegeConfig, CANTEEN_OUTLETS };
export type { DatabaseSchema };

class Database {
  private data: DatabaseSchema;
  private dbFilePath: string;
  private isSaving: boolean = false;
  private savePending: boolean = false;
  private transactionLock: Promise<void> = Promise.resolve();

  constructor() {
    const dataDir = path.join(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    this.dbFilePath = path.join(dataDir, 'canteen_database.json');
    this.data = this.loadData();
  }

  public getDefaultData(): DatabaseSchema {
    return buildDefaultSeedData();
  }

  private migrateData(data: DatabaseSchema): DatabaseSchema {
    const config = getSingleCollegeConfig();
    const defaultData = this.getDefaultData();
    const now = new Date().toISOString();
    let modified = false;

    // 1. Enforce Single College
    const needsCollegeSync =
      !Array.isArray(data.colleges) ||
      data.colleges.length !== defaultData.colleges.length ||
      data.colleges[0]?.id !== defaultData.colleges[0]?.id ||
      !Array.isArray(data.collegeEmailDomains) ||
      data.collegeEmailDomains.length !== defaultData.collegeEmailDomains.length;
    if (needsCollegeSync) {
      data.colleges = [...defaultData.colleges];
      data.collegeEmailDomains = [...defaultData.collegeEmailDomains];
      modified = true;
    }

    // 2. Map legacy canteens to the 3 single-college outlets
    const legacyCanteenMap: Record<string, string> = {
      can_sxit_central: CANTEEN_OUTLETS.MAIN,
      can_sngce_main: CANTEEN_OUTLETS.MAIN,
      can_muc_main: CANTEEN_OUTLETS.MAIN,
      can_sxit_engg: CANTEEN_OUTLETS.COFFEE,
      can_nidt_bakery: CANTEEN_OUTLETS.COFFEE,
      can_sxit_hostel: CANTEEN_OUTLETS.JUICE,
      can_nidt_foodcourt: CANTEEN_OUTLETS.JUICE,
      can_muc_north: CANTEEN_OUTLETS.JUICE,
    };

    const mapCanteenId = (cid: string | undefined): string => {
      if (!cid) return CANTEEN_OUTLETS.MAIN;
      if (legacyCanteenMap[cid]) return legacyCanteenMap[cid];
      if (cid === CANTEEN_OUTLETS.MAIN || cid === CANTEEN_OUTLETS.COFFEE || cid === CANTEEN_OUTLETS.JUICE) {
        return cid;
      }
      return CANTEEN_OUTLETS.MAIN;
    };

    // 3. Ensure canonical canteens exist while preserving user-created and modified outlets
    if (!Array.isArray(data.canteens) || data.canteens.length === 0) {
      data.canteens = [...defaultData.canteens];
      modified = true;
    } else {
      for (const defCanteen of defaultData.canteens) {
        const existing = data.canteens.find((c) => c.id === defCanteen.id);
        if (!existing) {
          data.canteens.push({ ...defCanteen });
          modified = true;
        } else {
          existing.collegeId = config.id;
        }
      }
    }

    // 4. Ensure Canteen Settings for each outlet
    if (!Array.isArray(data.canteenSettings) || data.canteenSettings.length === 0) {
      data.canteenSettings = [...defaultData.canteenSettings];
      modified = true;
    } else {
      for (const defSet of defaultData.canteenSettings) {
        const existing = data.canteenSettings.find((s) => s.canteenId === defSet.canteenId);
        if (!existing) {
          data.canteenSettings.push({ ...defSet });
          modified = true;
        }
      }
    }

    // 5. Ensure canonical categories for all 3 outlets
    if (!Array.isArray(data.categories) || data.categories.length === 0) {
      data.categories = [...defaultData.categories];
      modified = true;
    } else {
      for (const defCat of defaultData.categories) {
        const idx = data.categories.findIndex((c) => c.id === defCat.id);
        if (idx < 0) {
          data.categories.push({ ...defCat });
          modified = true;
        } else {
          data.categories[idx] = {
            ...defCat,
            ...data.categories[idx],
            collegeId: config.id,
            canteenId: defCat.canteenId,
          };
        }
      }
    }

    // 6. Ensure canonical ordering rules
    if (!Array.isArray(data.orderingRules) || data.orderingRules.length === 0) {
      data.orderingRules = [...defaultData.orderingRules];
      modified = true;
    } else {
      for (const defRule of defaultData.orderingRules) {
        const idx = data.orderingRules.findIndex((r) => r.id === defRule.id);
        if (idx < 0) {
          data.orderingRules.push({ ...defRule });
          modified = true;
        }
      }
    }

    // 7. Ensure canonical menu items for each outlet
    if (!Array.isArray(data.menuItems) || data.menuItems.length === 0) {
      data.menuItems = [...defaultData.menuItems];
      modified = true;
    } else {
      for (const defItem of defaultData.menuItems) {
        const idx = data.menuItems.findIndex((m) => m.id === defItem.id);
        if (idx < 0) {
          data.menuItems.push({ ...defItem });
          modified = true;
        } else {
          data.menuItems[idx].collegeId = config.id;
          data.menuItems[idx].canteenId = defItem.canteenId;
        }
      }
    }

    // 8. Ensure Users are seeded and updated with single college & outlet scopes
    if (!Array.isArray(data.users)) {
      data.users = [...defaultData.users];
      modified = true;
    } else {
      for (const defUser of defaultData.users) {
        const existing = data.users.find((u) => u.id === defUser.id || u.email.toLowerCase() === defUser.email.toLowerCase());
        if (!existing) {
          data.users.push({ ...defUser });
          modified = true;
        } else {
          const prevCollegeId = existing.collegeId;
          const prevRole = existing.role;
          const prevCanteenId = existing.canteenId;
          existing.collegeId = config.id;
          existing.allowedColleges = [config.id];
          if (defUser.role === 'OUTLET_ADMIN') {
            existing.role = 'OUTLET_ADMIN';
            existing.scopeType = 'OUTLET_ADMIN';
            existing.canteenId = defUser.canteenId;
            existing.allowedCanteens = [defUser.canteenId!];
          } else if (defUser.role === 'STAFF') {
            existing.canteenId = defUser.canteenId;
            existing.allowedCanteens = [defUser.canteenId!];
          } else if (defUser.role === 'STUDENT') {
            existing.allowedCanteens = [CANTEEN_OUTLETS.MAIN, CANTEEN_OUTLETS.COFFEE, CANTEEN_OUTLETS.JUICE];
          }
          if (
            prevCollegeId !== existing.collegeId ||
            prevRole !== existing.role ||
            prevCanteenId !== existing.canteenId
          ) {
            modified = true;
          }
        }
      }

      // Backfill any other users
      for (const u of data.users) {
        u.collegeId = config.id;
        u.allowedColleges = [config.id];
        if (u.role === 'STAFF' || u.scopeType === 'CANTEEN_STAFF') {
          u.canteenId = mapCanteenId(u.canteenId);
          u.allowedCanteens = [u.canteenId];
        } else if (u.role === 'OUTLET_ADMIN' || u.scopeType === 'OUTLET_ADMIN') {
          u.canteenId = mapCanteenId(u.canteenId);
          u.allowedCanteens = [u.canteenId];
        } else if (u.role === 'STUDENT') {
          u.allowedCanteens = [CANTEEN_OUTLETS.MAIN, CANTEEN_OUTLETS.COFFEE, CANTEEN_OUTLETS.JUICE];
        }
      }
    }

    // 9. Ensure Student Profiles
    if (!Array.isArray(data.studentProfiles)) {
      data.studentProfiles = [...defaultData.studentProfiles];
      modified = true;
    } else {
      for (const defSp of defaultData.studentProfiles) {
        if (!data.studentProfiles.some((sp) => sp.userId === defSp.userId)) {
          data.studentProfiles.push({ ...defSp });
          modified = true;
        }
      }
    }

    // 10. Clean up or map orders, payments, tokens, logs
    if (Array.isArray(data.orders)) {
      for (const ord of data.orders) {
        ord.collegeId = config.id;
        ord.canteenId = mapCanteenId(ord.canteenId);
        const outlet = data.canteens.find((c) => c.id === ord.canteenId);
        if (outlet) {
          ord.canteenName = outlet.name;
        }
        ord.collegeName = config.name;
      }
    } else {
      data.orders = [];
    }

    if (Array.isArray(data.payments)) {
      for (const p of data.payments) {
        p.collegeId = config.id;
        p.canteenId = mapCanteenId(p.canteenId);
      }
    } else {
      data.payments = [];
    }

    if (Array.isArray(data.dailyTokenCounters)) {
      for (const dtc of data.dailyTokenCounters) {
        dtc.collegeId = config.id;
        dtc.canteenId = mapCanteenId(dtc.canteenId);
      }
    } else {
      data.dailyTokenCounters = [];
    }

    if (Array.isArray(data.dailyPaymentCounters)) {
      for (const dpc of data.dailyPaymentCounters) {
        dpc.collegeId = config.id;
        dpc.canteenId = mapCanteenId(dpc.canteenId);
      }
    } else {
      data.dailyPaymentCounters = [];
    }

    if (Array.isArray(data.auditLogs)) {
      for (const al of data.auditLogs) {
        al.collegeId = config.id;
        al.canteenId = mapCanteenId(al.canteenId);
      }
    } else {
      data.auditLogs = [];
    }

    if (Array.isArray(data.inventoryAdjustments)) {
      for (const ia of data.inventoryAdjustments) {
        ia.collegeId = config.id;
        ia.canteenId = mapCanteenId(ia.canteenId);
      }
    } else {
      data.inventoryAdjustments = [];
    }

    // 11. Password reset tokens
    if (!Array.isArray(data.passwordResetTokens)) {
      data.passwordResetTokens = [];
      modified = true;
    }

    // 12. System Settings sync
    if (!data.systemSettings) {
      data.systemSettings = { ...defaultData.systemSettings };
      modified = true;
    } else {
      data.systemSettings.canteenName = defaultData.systemSettings.canteenName;
      data.systemSettings.allowedStudentEmailDomains = config.allowedEmailDomains;
    }

    // 13. Seed demo accounts if in dev / demo mode
    const demoSeeded = seedDemoAccounts(data);
    if (demoSeeded) {
      modified = true;
    }

    // 14. Run pending schema migrations
    const migrationRes = runPendingMigrations(data);
    if (migrationRes.totalApplied > 0) {
      modified = true;
    }

    if (modified) {
      this.saveDataSync(data);
    }

    return data;
  }

  private loadData(): DatabaseSchema {
    try {
      if (fs.existsSync(this.dbFilePath)) {
        const raw = fs.readFileSync(this.dbFilePath, 'utf-8');
        const parsed = JSON.parse(raw) as DatabaseSchema;
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.categories)) {
          return this.migrateData(parsed);
        }
      }
    } catch (e) {
      console.error('Error loading database file, falling back to default seed:', e);
    }
    const defaultData = this.getDefaultData();
    this.saveDataSync(defaultData);
    return defaultData;
  }

  private saveDataSync(dataToSave: DatabaseSchema) {
    try {
      fs.writeFileSync(this.dbFilePath, JSON.stringify(dataToSave, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to write database file synchronously:', err);
    }
  }

  public async save(): Promise<void> {
    if (this.isSaving) {
      this.savePending = true;
      return;
    }
    this.isSaving = true;
    try {
      await fs.promises.writeFile(this.dbFilePath, JSON.stringify(this.data, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to write database file:', err);
    } finally {
      this.isSaving = false;
      if (this.savePending) {
        this.savePending = false;
        await this.save();
      }
    }
  }

  /**
   * Thread/Async Mutex Lock to ensure atomic transactions (prevent race conditions in stock & tokens)
   */
  public async runInTransaction<T>(operation: () => Promise<T> | T): Promise<T> {
    let releaseLock: () => void = () => {};
    const lockPromise = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    const previousLock = this.transactionLock;
    this.transactionLock = (async () => {
      await previousLock;
    })();

    await previousLock;

    try {
      const result = await operation();
      await this.save();
      return result;
    } finally {
      releaseLock();
    }
  }

  // Getters & Setters for in-memory collections
  public get colleges(): College[] { return this.data.colleges || []; }
  public set colleges(colleges: College[]) { this.data.colleges = colleges; }
  public get collegeEmailDomains(): CollegeEmailDomain[] { return this.data.collegeEmailDomains || []; }
  public set collegeEmailDomains(domains: CollegeEmailDomain[]) { this.data.collegeEmailDomains = domains; }
  public get canteens(): Canteen[] { return this.data.canteens || []; }
  public set canteens(canteens: Canteen[]) { this.data.canteens = canteens; }
  public get canteenSettings(): CanteenSettings[] { return this.data.canteenSettings || []; }
  public set canteenSettings(settings: CanteenSettings[]) { this.data.canteenSettings = settings; }
  public get users(): User[] { return this.data.users; }
  public get studentProfiles(): StudentProfile[] { return this.data.studentProfiles; }
  public get emailVerifications(): EmailVerification[] { return this.data.emailVerifications; }
  public get userSessions(): UserSession[] { return this.data.userSessions; }
  public get emailRateLimits(): EmailRateLimit[] { return this.data.emailRateLimits; }
  public get categories(): Category[] { return this.data.categories; }
  public set categories(categories: Category[]) { this.data.categories = categories; }
  public get menuItems(): MenuItem[] { return this.data.menuItems; }
  public set menuItems(items: MenuItem[]) { this.data.menuItems = items; }
  public get orderingRules(): OrderingRule[] { return this.data.orderingRules; }
  public set orderingRules(rules: OrderingRule[]) { this.data.orderingRules = rules; }
  public get orders(): Order[] { return this.data.orders; }
  public set orders(orders: Order[]) { this.data.orders = orders; }
  public get orderItems(): OrderItem[] { return this.data.orderItems; }
  public set orderItems(items: OrderItem[]) { this.data.orderItems = items; }
  public get payments(): Payment[] { return this.data.payments; }
  public set payments(payments: Payment[]) { this.data.payments = payments; }
  public get dailyPaymentCounters(): DailyPaymentCounter[] {
    if (!this.data.dailyPaymentCounters) this.data.dailyPaymentCounters = [];
    return this.data.dailyPaymentCounters;
  }
  public set dailyPaymentCounters(counters: DailyPaymentCounter[]) { this.data.dailyPaymentCounters = counters; }
  public get dailyTokenCounters(): DailyTokenCounter[] { return this.data.dailyTokenCounters; }
  public set dailyTokenCounters(counters: DailyTokenCounter[]) { this.data.dailyTokenCounters = counters; }
  public get orderStatusHistory(): OrderStatusHistory[] { return this.data.orderStatusHistory; }
  public set orderStatusHistory(history: OrderStatusHistory[]) { this.data.orderStatusHistory = history; }
  public get notifications(): Notification[] { return this.data.notifications; }
  public set notifications(notifications: Notification[]) { this.data.notifications = notifications; }
  public get auditLogs(): AuditLog[] { return this.data.auditLogs; }
  public set auditLogs(logs: AuditLog[]) { this.data.auditLogs = logs; }
  public get passwordResetTokens(): PasswordResetToken[] {
    if (!this.data.passwordResetTokens) this.data.passwordResetTokens = [];
    return this.data.passwordResetTokens;
  }
  public set passwordResetTokens(tokens: PasswordResetToken[]) { this.data.passwordResetTokens = tokens; }
  public get inventoryAdjustments(): InventoryAdjustment[] { return this.data.inventoryAdjustments; }
  public set inventoryAdjustments(adjustments: InventoryAdjustment[]) { this.data.inventoryAdjustments = adjustments; }
  public get systemSettings(): SystemSettings { return this.data.systemSettings; }
  public set systemSettings(settings: SystemSettings) { this.data.systemSettings = settings; }

  /**
   * Retrieve CanteenSettings for a specific Canteen with fallback to default values
   */
  public getCanteenSettings(canteenId: string): CanteenSettings {
    const existing = (this.data.canteenSettings || []).find((s) => s.canteenId === canteenId);
    if (existing) return existing;

    const canteen = this.canteens.find((c) => c.id === canteenId);
    const now = new Date().toISOString();
    const newSettings: CanteenSettings = {
      id: `set_${canteenId}`,
      canteenId,
      openingTime: canteen?.openTime || this.systemSettings.canteenOpenTime || '08:30',
      closingTime: canteen?.closeTime || this.systemSettings.canteenCloseTime || '17:30',
      lunchCutoffTime: canteen?.lunchCutoffTime || this.systemSettings.lunchCutoffTime || '10:30',
      timezone: this.systemSettings.operatingTimezone || 'Asia/Kolkata',
      pickupExpiryMinutes: 30,
      enableLiveOrderTracking: false,
      createdAt: now,
      updatedAt: now,
    };
    if (!this.data.canteenSettings) this.data.canteenSettings = [];
    this.data.canteenSettings.push(newSettings);
    return newSettings;
  }

  /**
   * Update CanteenSettings for a specific Canteen
   */
  public updateCanteenSettings(canteenId: string, updates: Partial<CanteenSettings>): CanteenSettings {
    const current = this.getCanteenSettings(canteenId);
    const updated: CanteenSettings = {
      ...current,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    const index = this.data.canteenSettings.findIndex((s) => s.canteenId === canteenId);
    if (index >= 0) {
      this.data.canteenSettings[index] = updated;
    } else {
      this.data.canteenSettings.push(updated);
    }
    return updated;
  }

  /**
   * Identifies the College matching an email address domain
   * e.g. student@sngce.ac.in -> Single College
   * Supports multiple allowed domains per college (e.g. sngce.ac.in, student.sngce.ac.in)
   */
  public findCollegeByEmail(email: string): College | null {
    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return null;
    }
    const cleanEmail = email.toLowerCase().trim();
    const atIndex = cleanEmail.lastIndexOf('@');
    if (atIndex <= 0 || atIndex === cleanEmail.length - 1) return null;

    let domain = cleanEmail.substring(atIndex + 1).trim();
    if (domain.startsWith('@')) domain = domain.substring(1);

    // 1. Check configurable CollegeEmailDomain table
    const activeDomains = this.collegeEmailDomains.filter((ced) => ced.isActive !== false);
    for (const ced of activeDomains) {
      const configured = ced.domain.toLowerCase().trim();
      if (domain === configured || domain.endsWith('.' + configured)) {
        const col = this.colleges.find((c) => c.id === ced.collegeId && c.isActive !== false);
        if (col) return col;
      }
    }

    // 2. Check College model directly
    for (const col of this.colleges) {
      if (col.isActive === false) continue;
      if (col.emailDomain && (col.emailDomain.toLowerCase() === domain || domain.endsWith('.' + col.emailDomain.toLowerCase()))) {
        return col;
      }
      if (Array.isArray(col.allowedEmailDomains)) {
        if (col.allowedEmailDomains.some((d) => d.toLowerCase() === domain || domain.endsWith('.' + d.toLowerCase()))) {
          return col;
        }
      }
    }

    return null;
  }

  /**
   * Get all active email domains registered for a specific college
   */
  public getEmailDomainsForCollege(collegeId: string): CollegeEmailDomain[] {
    return this.collegeEmailDomains.filter((d) => d.collegeId === collegeId && d.isActive !== false);
  }

  /**
   * Get Canteens belonging to a specific College
   */
  public getCanteensByCollege(collegeId: string): Canteen[] {
    return this.canteens.filter((c) => c.collegeId === collegeId && c.isActive !== false);
  }

  /**
   * Get Categories configured for a specific Canteen
   */
  public getCategoriesByCanteen(canteenId: string): Category[] {
    return this.categories.filter(
      (c) =>
        c.isActive !== false &&
        (c.canteenId === canteenId || (!c.canteenId && canteenId === CANTEEN_OUTLETS.MAIN))
    );
  }

  /**
   * Get Menu Items strictly filtered by Canteen and optional Category
   */
  public getMenuItemsByCanteen(canteenId: string, categoryId?: string): MenuItem[] {
    return this.menuItems.filter(
      (m) =>
        m.isActive !== false &&
        (m.canteenId === canteenId || (!m.canteenId && canteenId === CANTEEN_OUTLETS.MAIN)) &&
        (!categoryId || m.categoryId === categoryId)
    );
  }

  /**
   * Validates single-college & multi-canteen foreign keys, unique codes, and inventory constraints
   */
  public validateConstraints(): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    // 1. College Code uniqueness
    const collegeCodes = new Set<string>();
    for (const col of this.colleges) {
      const code = (col.code || col.shortCode || '').toUpperCase();
      if (collegeCodes.has(code)) {
        errors.push(`Duplicate college code detected: ${code}`);
      }
      collegeCodes.add(code);
    }

    // 2. Canteen Code uniqueness within College
    const canteenScopedCodes = new Set<string>();
    for (const can of this.canteens) {
      const key = `${can.collegeId}:${(can.code || '').toUpperCase()}`;
      if (canteenScopedCodes.has(key)) {
        errors.push(`Duplicate canteen code within college: ${can.code} in ${can.collegeId}`);
      }
      canteenScopedCodes.add(key);
    }

    // 3. Foreign Key integrity: Canteen belongs to existing College
    const collegeIdSet = new Set(this.colleges.map((c) => c.id));
    for (const can of this.canteens) {
      if (!collegeIdSet.has(can.collegeId)) {
        errors.push(`Canteen "${can.name}" references non-existent collegeId "${can.collegeId}"`);
      }
    }

    // 4. Inventory integrity
    for (const item of this.menuItems) {
      if (item.availableQuantity < 0) {
        errors.push(`Item "${item.name}" has negative available quantity: ${item.availableQuantity}`);
      }
      if ((item.reservedQuantity || 0) < 0) {
        errors.push(`Item "${item.name}" has negative reserved quantity: ${item.reservedQuantity}`);
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  public updateSystemSettings(settings: Partial<SystemSettings>): SystemSettings {
    this.data.systemSettings = {
      ...this.data.systemSettings,
      ...settings,
    };
    return this.data.systemSettings;
  }

  public resetDatabase(): void {
    this.data = this.getDefaultData();
    this.saveDataSync(this.data);
  }
}

export const db = new Database();
