import { DatabaseSchema, User, UserRole } from '../../types';
import { CANTEEN_OUTLETS } from '../collegeConfig';

export interface MigrationResult {
  migrationId: string;
  name: string;
  success: boolean;
  totalUsersChecked: number;
  usersUpdated: number;
  rolesAssigned: Record<string, number>;
  timestamp: string;
  details?: string;
}

/**
 * Migration 001: Update User Model
 *
 * Requirements:
 * 1. Role field: Enforce canonical single-college roles: MAIN_ADMIN, SUB_ADMIN, STAFF, STUDENT.
 *    - Existing users with missing or unrecognised roles default to STUDENT.
 *    - Legacy ADMIN / COLLEGE_ADMIN maps to MAIN_ADMIN.
 *    - Legacy OUTLET_ADMIN maps to SUB_ADMIN.
 * 2. FoodOutletId field (nullable):
 *    - For MAIN_ADMIN and STUDENT: null
 *    - For SUB_ADMIN and STAFF: must point to a valid food outlet ID (e.g. CANTEEN_OUTLETS.MAIN).
 *    - Synchronises canteenId for backwards compatibility.
 * 3. IsActive field:
 *    - Defaults to true if missing, null, or undefined.
 */
export const migrationId = '001_update_user_model';
export const migrationName = 'Update User Model with Role, FoodOutletId (nullable), and IsActive';

export function up(data: DatabaseSchema): MigrationResult {
  const timestamp = new Date().toISOString();
  if (!Array.isArray(data.users)) {
    data.users = [];
  }

  let usersUpdated = 0;
  const rolesAssigned: Record<string, number> = {
    MAIN_ADMIN: 0,
    SUB_ADMIN: 0,
    STAFF: 0,
    STUDENT: 0,
  };

  const validRoles: UserRole[] = ['MAIN_ADMIN', 'SUB_ADMIN', 'STAFF', 'STUDENT'];

  for (const user of data.users) {
    let changed = false;

    // 1. Migrate Role
    const rawRole = (user.role as string) || '';
    let targetRole: UserRole = 'STUDENT';

    if (rawRole === 'MAIN_ADMIN') {
      targetRole = 'MAIN_ADMIN';
    } else if (rawRole === 'SUB_ADMIN') {
      targetRole = 'SUB_ADMIN';
    } else if (rawRole === 'STAFF') {
      targetRole = 'STAFF';
    } else if (rawRole === 'STUDENT') {
      targetRole = 'STUDENT';
    } else if (rawRole === 'ADMIN' || rawRole === 'COLLEGE_ADMIN') {
      // Single college admin becomes MAIN_ADMIN
      targetRole = 'MAIN_ADMIN';
    } else if (rawRole === 'OUTLET_ADMIN') {
      targetRole = 'SUB_ADMIN';
    } else {
      // Any missing, null, or unknown role defaults to STUDENT
      targetRole = 'STUDENT';
    }

    if (user.role !== targetRole) {
      user.role = targetRole;
      changed = true;
    }
    rolesAssigned[targetRole] = (rolesAssigned[targetRole] || 0) + 1;

    // 2. Migrate FoodOutletId (nullable)
    if (targetRole === 'MAIN_ADMIN' || targetRole === 'STUDENT') {
      if (user.foodOutletId !== null) {
        user.foodOutletId = null;
        changed = true;
      }
      if (targetRole === 'MAIN_ADMIN') {
        user.canteenId = undefined;
      }
    } else if (targetRole === 'SUB_ADMIN' || targetRole === 'STAFF') {
      // Must have an assigned outlet
      const currentOutlet = user.foodOutletId || user.canteenId;
      const targetOutlet = currentOutlet || CANTEEN_OUTLETS.MAIN;
      if (user.foodOutletId !== targetOutlet) {
        user.foodOutletId = targetOutlet;
        changed = true;
      }
      if (user.canteenId !== targetOutlet) {
        user.canteenId = targetOutlet;
        changed = true;
      }
      if (!user.allowedCanteens || !user.allowedCanteens.includes(targetOutlet)) {
        user.allowedCanteens = [targetOutlet];
        changed = true;
      }
    }

    // 3. Migrate IsActive
    if (user.isActive === undefined || user.isActive === null) {
      user.isActive = true;
      changed = true;
    } else {
      const boolVal = Boolean(user.isActive);
      if (user.isActive !== boolVal) {
        user.isActive = boolVal;
        changed = true;
      }
    }

    if (changed) {
      user.updatedAt = timestamp;
      usersUpdated++;
    }
  }

  // Record audit log for the database migration
  if (Array.isArray(data.auditLogs)) {
    data.auditLogs.push({
      id: `audit_mig_${Date.now()}`,
      action: 'SYSTEM_SETTINGS_UPDATE',
      userId: 'system_migration',
      userName: 'Database Migration Engine',
      userRole: 'MAIN_ADMIN',
      entity: 'USER',
      entityType: 'USER',
      entityId: 'all_users',
      canteenId: CANTEEN_OUTLETS.MAIN,
      details: `Executed migration ${migrationId}: ${usersUpdated} users migrated. Roles breakdown: ${JSON.stringify(rolesAssigned)}`,
      timestamp,
    });
  }

  return {
    migrationId,
    name: migrationName,
    success: true,
    totalUsersChecked: data.users.length,
    usersUpdated,
    rolesAssigned,
    timestamp,
    details: `Successfully migrated ${usersUpdated} users. Roles: ${JSON.stringify(rolesAssigned)}`,
  };
}

export function down(data: DatabaseSchema): MigrationResult {
  const timestamp = new Date().toISOString();
  // Rollback down migration: converts MAIN_ADMIN to ADMIN, SUB_ADMIN to OUTLET_ADMIN
  let usersReverted = 0;
  if (Array.isArray(data.users)) {
    for (const user of data.users) {
      if ((user.role as string) === 'MAIN_ADMIN') {
        user.role = 'ADMIN' as any;
        usersReverted++;
      } else if ((user.role as string) === 'SUB_ADMIN') {
        user.role = 'OUTLET_ADMIN' as any;
        usersReverted++;
      }
    }
  }

  return {
    migrationId,
    name: migrationName,
    success: true,
    totalUsersChecked: data.users?.length || 0,
    usersUpdated: usersReverted,
    rolesAssigned: {},
    timestamp,
    details: `Reverted ${usersReverted} users to legacy roles.`,
  };
}
