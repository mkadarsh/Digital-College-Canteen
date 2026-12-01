import { PermissionKey, PermissionOverrides, UserRole } from '../types';

export interface PermissionDefinition {
  key: PermissionKey;
  label: string;
  category: 'ORDERING' | 'OPERATIONS' | 'MANAGEMENT' | 'GOVERNANCE';
  description: string;
  mainAdminOnly?: boolean;
  studentAllowed?: boolean;
}

export const PERMISSION_DEFINITIONS: PermissionDefinition[] = [
  {
    key: 'PLACE_ORDERS',
    label: 'Place Food Orders',
    category: 'ORDERING',
    description: 'Browse campus outlet menus, validate cart cutoffs, and place orders.',
    studentAllowed: true,
  },
  {
    key: 'VIEW_ORDERS',
    label: 'View Order Queue',
    category: 'OPERATIONS',
    description: 'View live order queues, token lookup, and payment records within assigned scope.',
  },
  {
    key: 'CONFIRM_PAYMENTS',
    label: 'Confirm Counter Payments',
    category: 'OPERATIONS',
    description: 'Verify counter cash/UPI payments, run POS checkout, and generate pickup tokens.',
  },
  {
    key: 'PREPARE_ORDERS',
    label: 'Kitchen Prep & Ready Queue',
    category: 'OPERATIONS',
    description: 'Advance paid orders to Preparing / Ready for Pickup and send delay notices.',
  },
  {
    key: 'VERIFY_TOKENS',
    label: 'Verify QR & Claim Tokens',
    category: 'OPERATIONS',
    description: 'Scan cryptographic QR codes and hand over orders as Claimed at the counter.',
  },
  {
    key: 'CANCEL_ORDERS',
    label: 'Cancel Orders & Undo Claims',
    category: 'OPERATIONS',
    description: 'Cancel pending/active orders with inventory restoration and undo mistaken claims.',
  },
  {
    key: 'MANAGE_INVENTORY',
    label: 'Adjust Stock & 86 Items',
    category: 'MANAGEMENT',
    description: 'Adjust real-time inventory stock levels, 86 sold-out items, and trigger restocks.',
  },
  {
    key: 'MANAGE_MENU',
    label: 'Manage Outlet Menu Catalog',
    category: 'MANAGEMENT',
    description: 'Create, edit prices/details, and archive menu items within assigned scope.',
  },
  {
    key: 'MANAGE_OUTLET_SETTINGS',
    label: 'Manage Outlet Status & Hours',
    category: 'MANAGEMENT',
    description: 'Open or close an outlet, update operating hours, cutoff times, and payment modes.',
  },
  {
    key: 'MANAGE_OUTLET_STAFF',
    label: 'Manage Outlet Staff',
    category: 'MANAGEMENT',
    description: 'Onboard, update, and activate/deactivate staff assigned to an outlet.',
  },
  {
    key: 'VIEW_ANALYTICS',
    label: 'View Analytics & Revenue',
    category: 'MANAGEMENT',
    description: 'Access outlet or college-wide revenue charts, growth metrics, and sales reports.',
  },
  {
    key: 'MANAGE_USERS',
    label: 'User Roles & Permissions (RBAC)',
    category: 'GOVERNANCE',
    description: 'Create/edit user accounts, assign roles/outlets, customize permissions, and revoke sessions.',
    mainAdminOnly: true,
  },
  {
    key: 'MANAGE_SYSTEM',
    label: 'Campus Settings, Rules & Audit',
    category: 'GOVERNANCE',
    description: 'Modify CETKR college settings, global cutoff rules, outlets CRUD, security & audit logs.',
    mainAdminOnly: true,
  },
];

export const ALL_PERMISSION_KEYS: PermissionKey[] = PERMISSION_DEFINITIONS.map((d) => d.key);

export type CanonicalRole = 'MAIN_ADMIN' | 'SUB_ADMIN' | 'STAFF' | 'STUDENT';

export function normalizeRole(role: UserRole | string): CanonicalRole {
  const upper = String(role || 'STUDENT').toUpperCase();
  if (upper === 'MAIN_ADMIN' || upper === 'ADMIN' || upper === 'GLOBAL_ADMIN' || upper === 'COLLEGE_ADMIN') {
    return 'MAIN_ADMIN';
  }
  if (upper === 'SUB_ADMIN' || upper === 'OUTLET_ADMIN') {
    return 'SUB_ADMIN';
  }
  if (upper === 'STAFF' || upper === 'CANTEEN_STAFF' || upper === 'OUTLET_STAFF') {
    return 'STAFF';
  }
  return 'STUDENT';
}

export const ROLE_DEFAULT_PERMISSIONS: Record<CanonicalRole, PermissionKey[]> = {
  MAIN_ADMIN: [
    'PLACE_ORDERS',
    'VIEW_ORDERS',
    'CONFIRM_PAYMENTS',
    'PREPARE_ORDERS',
    'VERIFY_TOKENS',
    'CANCEL_ORDERS',
    'MANAGE_INVENTORY',
    'MANAGE_MENU',
    'MANAGE_OUTLET_SETTINGS',
    'MANAGE_OUTLET_STAFF',
    'VIEW_ANALYTICS',
    'MANAGE_USERS',
    'MANAGE_SYSTEM',
  ],
  SUB_ADMIN: [
    'VIEW_ORDERS',
    'CONFIRM_PAYMENTS',
    'PREPARE_ORDERS',
    'VERIFY_TOKENS',
    'CANCEL_ORDERS',
    'MANAGE_INVENTORY',
    'MANAGE_MENU',
    'MANAGE_OUTLET_SETTINGS',
    'MANAGE_OUTLET_STAFF',
    'VIEW_ANALYTICS',
  ],
  STAFF: [
    'VIEW_ORDERS',
    'CONFIRM_PAYMENTS',
    'PREPARE_ORDERS',
    'VERIFY_TOKENS',
    'CANCEL_ORDERS',
    'MANAGE_INVENTORY',
  ],
  STUDENT: ['PLACE_ORDERS'],
};

export const ROLE_METADATA: Record<
  CanonicalRole,
  {
    label: string;
    scopeSummary: string;
    description: string;
  }
> = {
  MAIN_ADMIN: {
    label: 'Main Admin',
    scopeSummary: 'College-Wide (All CETKR Outlets)',
    description: 'Full administrative governance across all outlets, personnel, RBAC policies, system rules, and audit logs.',
  },
  SUB_ADMIN: {
    label: 'Sub Admin',
    scopeSummary: 'Single Assigned Food Outlet',
    description: 'Manages one assigned outlet: menu catalog, stock, kitchen/counter operations, outlet staff, and outlet analytics.',
  },
  STAFF: {
    label: 'Canteen Staff',
    scopeSummary: 'Single Assigned Food Outlet',
    description: 'Operates kitchen Kanban, counter cash/UPI payment confirmation, QR token verification, and stock updates for assigned outlet.',
  },
  STUDENT: {
    label: 'Student',
    scopeSummary: 'Customer Ordering (All Active Outlets)',
    description: 'Verified campus student authorized to browse outlet menus, place pre-orders, and track pickup tokens.',
  },
};

export function isPermissionAllowedForRole(role: UserRole | string, permission: PermissionKey): boolean {
  const canonical = normalizeRole(role);
  const def = PERMISSION_DEFINITIONS.find((d) => d.key === permission);
  if (!def) return false;

  if (canonical === 'MAIN_ADMIN') return true;
  if (def.mainAdminOnly) return false;
  if (canonical === 'STUDENT') {
    return Boolean(def.studentAllowed);
  }
  return true;
}

export function sanitizePermissionOverrides(
  role: UserRole | string,
  overrides?: PermissionOverrides | null
): PermissionOverrides {
  if (!overrides) return { granted: [], revoked: [] };
  const canonical = normalizeRole(role);
  const defaults = new Set(ROLE_DEFAULT_PERMISSIONS[canonical]);
  const validSet = new Set(ALL_PERMISSION_KEYS);

  const granted = Array.from(
    new Set(
      (overrides.granted || []).filter(
        (p): p is PermissionKey =>
          validSet.has(p) && isPermissionAllowedForRole(canonical, p) && !defaults.has(p)
      )
    )
  );

  const revoked = Array.from(
    new Set(
      (overrides.revoked || []).filter(
        (p): p is PermissionKey => validSet.has(p) && defaults.has(p)
      )
    )
  );

  return { granted, revoked };
}

export function resolveEffectivePermissions(
  role: UserRole | string,
  overrides?: PermissionOverrides | null
): PermissionKey[] {
  const canonical = normalizeRole(role);
  const base = new Set<PermissionKey>(ROLE_DEFAULT_PERMISSIONS[canonical]);
  const clean = sanitizePermissionOverrides(canonical, overrides);

  for (const g of clean.granted || []) {
    if (isPermissionAllowedForRole(canonical, g)) {
      base.add(g);
    }
  }
  for (const r of clean.revoked || []) {
    base.delete(r);
  }

  // Return in canonical display order
  return ALL_PERMISSION_KEYS.filter((k) => base.has(k));
}
