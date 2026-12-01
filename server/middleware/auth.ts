import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { db } from '../database/db';
import { UserRole, UserSession, StudentProfile, TenantScopeType, Order, PermissionKey, PermissionOverrides } from '../types';
import { resolveEffectivePermissions, sanitizePermissionOverrides } from '../services/permissionsService';

const AUTH_SECRET = process.env.AUTH_SECRET || 'canteen_jwt_super_secret_production_key_2026';

export interface AuthUserPayload {
  id: string;
  email: string;
  role: UserRole;
  scopeType: TenantScopeType;
  name: string;
  emailVerified: boolean;
  isActive: boolean;
  studentId?: string;
  studentProfile?: StudentProfile;
  collegeId: string;
  canteenId?: string;
  foodOutletId?: string | null;
  allowedColleges: string[];
  allowedCanteens: string[];
  permissions: PermissionKey[];
  permissionOverrides?: PermissionOverrides;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUserPayload;
  session?: UserSession;
  sessionToken?: string;
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}

export function generateSecureToken(byteLength: number = 32): string {
  return crypto.randomBytes(byteLength).toString('hex');
}

/**
 * Builds deterministic tenant scope for a database user
 */
export function buildUserTenantPayload(userInDb: any, profile?: StudentProfile): AuthUserPayload {
  const role = userInDb.role as UserRole;
  const colleges = db.colleges;
  const canteens = db.canteens;

  const defaultCollegeId = userInDb.collegeId || colleges[0]?.id || 'col_cetkr';
  const assignedOutletId = userInDb.foodOutletId || userInDb.canteenId;
  const defaultCanteenId = assignedOutletId || canteens.find(c => c.collegeId === defaultCollegeId)?.id || canteens[0]?.id || 'can_main';

  let scopeType: TenantScopeType = userInDb.scopeType;
  if (!scopeType) {
    if (role === 'SUB_ADMIN' || role === 'OUTLET_ADMIN' || (role === 'ADMIN' && userInDb.canteenId && userInDb.canteenId !== '*')) {
      scopeType = 'OUTLET_ADMIN';
    } else if (role === 'MAIN_ADMIN' || role === 'ADMIN' || (role as string) === 'GLOBAL_ADMIN') {
      scopeType = (role as string) === 'GLOBAL_ADMIN' || userInDb.allowedColleges?.includes('*') ? 'GLOBAL_ADMIN' : 'COLLEGE_ADMIN';
    } else if (role === 'STAFF') {
      scopeType = 'CANTEEN_STAFF';
    } else {
      scopeType = 'STUDENT';
    }
  }

  let allowedColleges: string[] = userInDb.allowedColleges || [];
  let allowedCanteens: string[] = userInDb.allowedCanteens || [];

  if (scopeType === 'GLOBAL_ADMIN' || (role as string) === 'GLOBAL_ADMIN' || (role === 'ADMIN' && allowedColleges.includes('*'))) {
    allowedColleges = ['*'];
    allowedCanteens = ['*'];
  } else if (role === 'MAIN_ADMIN' || scopeType === 'COLLEGE_ADMIN') {
    if (allowedColleges.length === 0 || allowedColleges.includes('*')) {
      allowedColleges = [defaultCollegeId];
    }
    allowedCanteens = canteens.filter(c => allowedColleges.includes(c.collegeId)).map(c => c.id);
  } else if (role === 'SUB_ADMIN' || scopeType === 'OUTLET_ADMIN') {
    allowedColleges = [defaultCollegeId];
    allowedCanteens = [defaultCanteenId];
  } else if (role === 'STAFF' || scopeType === 'CANTEEN_STAFF') {
    allowedColleges = [defaultCollegeId];
    allowedCanteens = [defaultCanteenId];
  } else {
    // STUDENT
    if (allowedColleges.length === 0) {
      allowedColleges = [defaultCollegeId];
    }
    allowedCanteens = canteens.filter(c => allowedColleges.includes(c.collegeId)).map(c => c.id);
  }

  const cleanOverrides = sanitizePermissionOverrides(userInDb.role, userInDb.permissionOverrides);
  const permissions = resolveEffectivePermissions(userInDb.role, cleanOverrides);

  return {
    id: userInDb.id,
    email: userInDb.email,
    role: userInDb.role,
    scopeType,
    name: userInDb.name,
    emailVerified: Boolean(userInDb.emailVerified),
    isActive: Boolean(userInDb.isActive),
    studentId: profile?.studentNumber || userInDb.studentId,
    studentProfile: profile,
    collegeId: defaultCollegeId,
    canteenId: (role === 'MAIN_ADMIN' || role === 'STUDENT') ? undefined : defaultCanteenId,
    foodOutletId: (role === 'MAIN_ADMIN' || role === 'STUDENT') ? null : defaultCanteenId,
    allowedColleges,
    allowedCanteens,
    permissions,
    permissionOverrides: cleanOverrides,
  };
}

/**
 * Multi-Tenant Authorization Checks
 */
export function isGlobalAdmin(user: AuthUserPayload): boolean {
  const allowed = user.allowedColleges || [];
  return user.scopeType === 'GLOBAL_ADMIN' || (user.role as string) === 'GLOBAL_ADMIN' || (user.role === 'ADMIN' && allowed.includes('*'));
}

export function canUserAccessCollege(user: AuthUserPayload, collegeId?: string): boolean {
  if (!collegeId) return true;
  if (isGlobalAdmin(user)) return true;
  const allowed = user.allowedColleges || (user.collegeId ? [user.collegeId] : []);
  if (allowed.includes('*')) return true;
  return allowed.includes(collegeId) || user.collegeId === collegeId;
}

export function canUserAccessCanteen(user: AuthUserPayload, canteenId?: string, collegeId?: string): boolean {
  if (!canteenId) return true;
  if (isGlobalAdmin(user)) return true;

  const targetCanteen = db.canteens.find(c => c.id === canteenId);
  let targetCollegeId = collegeId || targetCanteen?.collegeId;
  if (!targetCollegeId && canteenId) {
    const parts = canteenId.split('_');
    if (parts.length >= 2 && parts[0] === 'can') {
      const candidateCollegeId = `col_${parts[1]}`;
      if (candidateCollegeId !== 'col_main' && candidateCollegeId !== 'col_coffee' && candidateCollegeId !== 'col_juice') {
        targetCollegeId = candidateCollegeId;
      }
    }
  }
  const userOutlet = user.foodOutletId || user.canteenId;
  const allowedCanteens = user.allowedCanteens || (userOutlet ? [userOutlet] : []);
  const allowedColleges = user.allowedColleges || (user.collegeId ? [user.collegeId] : []);

  // College boundary check
  if (targetCollegeId) {
    if (!canUserAccessCollege(user, targetCollegeId)) {
      return false;
    }
  }

  if (user.role === 'MAIN_ADMIN' || user.scopeType === 'COLLEGE_ADMIN' || (user.role === 'ADMIN' && (!user.canteenId || user.canteenId === '*'))) {
    // Main Admin / College Admin can access all canteens/outlets in their college
    return targetCollegeId ? canUserAccessCollege(user, targetCollegeId) : true;
  }

  if (user.role === 'SUB_ADMIN' || user.scopeType === 'OUTLET_ADMIN' || user.role === 'OUTLET_ADMIN') {
    // Sub Admin strictly bound to their assigned food outlet
    return userOutlet === canteenId || allowedCanteens.includes(canteenId);
  }

  if (user.role === 'STAFF' || user.scopeType === 'CANTEEN_STAFF') {
    // Staff strictly bound to their assigned canteen
    return userOutlet === canteenId || allowedCanteens.includes(canteenId);
  }

  if (user.role === 'ADMIN') {
    if (user.canteenId && user.canteenId !== '*') {
      return user.canteenId === canteenId;
    }
    if (targetCollegeId) {
      return canUserAccessCollege(user, targetCollegeId);
    }
    if (allowedColleges.includes('*')) return true;
    if (allowedCanteens.includes(canteenId)) return true;
    const foundCanteen = db.canteens.find(c => c.id === canteenId);
    if (foundCanteen) {
      return canUserAccessCollege(user, foundCanteen.collegeId);
    }
    return false;
  }

  if (user.role === 'STUDENT') {
    // Student can access any active canteen in their college; unknown foreign outlets outside DB are rejected
    if (!targetCanteen) {
      return false;
    }
    return targetCollegeId ? canUserAccessCollege(user, targetCollegeId) : false;
  }

  return false;
}

export function canUserAccessOrder(user: AuthUserPayload, order: Order): boolean {
  if (isGlobalAdmin(user)) return true;

  // Cross-college access is NEVER allowed for non-global admins
  const defaultCollegeId = user.collegeId || db.colleges[0]?.id || 'col_cetkr';
  const orderCollegeId = order.collegeId || defaultCollegeId;
  if (order.collegeId && !canUserAccessCollege(user, orderCollegeId)) {
    return false;
  }

  if (user.role === 'STUDENT') {
    // Students can ONLY view and access their own orders
    return order.userId === user.id;
  }

  if (user.role === 'MAIN_ADMIN' || user.scopeType === 'COLLEGE_ADMIN') {
    // Main Admin can view/access all orders across all outlets in their college
    return canUserAccessCollege(user, orderCollegeId);
  }

  if (user.role === 'SUB_ADMIN' || user.role === 'OUTLET_ADMIN' || user.role === 'STAFF' || user.scopeType === 'CANTEEN_STAFF' || user.scopeType === 'OUTLET_ADMIN') {
    // Sub Admin & Staff can ONLY view/manage orders for their assigned canteen/outlet
    const orderCanteenId = order.canteenId || (order as any).foodOutletId;
    if (!orderCanteenId) {
      // Allow legacy unassigned test order if college matches
      return order.collegeId ? canUserAccessCollege(user, order.collegeId) : true;
    }
    const userOutlet = user.foodOutletId || user.canteenId;
    return userOutlet === orderCanteenId || Boolean(user.allowedCanteens && user.allowedCanteens.includes(orderCanteenId));
  }

  if (user.role === 'ADMIN') {
    if (user.canteenId && user.canteenId !== '*') {
      const orderCanteenId = order.canteenId || (order as any).foodOutletId || 'can_main';
      return user.canteenId === orderCanteenId;
    }
    return true;
  }

  return false;
}

export async function createServerSession(
  userId: string,
  req?: Request
): Promise<{ rawSessionToken: string; session: UserSession }> {
  const rawSessionToken = generateSecureToken(32);
  const sessionTokenHash = hashToken(rawSessionToken);
  const durationDays = db.systemSettings.sessionDurationDays || 14;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000).toISOString();

  const session: UserSession = {
    id: `sess_${Date.now()}_${generateSecureToken(4)}`,
    userId,
    sessionTokenHash,
    expiresAt,
    revokedAt: null,
    createdAt: now.toISOString(),
    lastUsedAt: now.toISOString(),
    deviceInfo: req?.headers['user-agent'] || 'Web Browser',
    ipAddress: (req?.headers['x-forwarded-for'] as string) || req?.socket.remoteAddress || '127.0.0.1',
  };

  db.userSessions.push(session);
  await db.save();

  return { rawSessionToken, session };
}

function isSecureCookieRequest(res: Response): boolean {
  const req = (res as any).req as Request | undefined;
  const forwardedProto = String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase();
  return Boolean(
    process.env.NODE_ENV === 'production' ||
    req?.secure ||
    forwardedProto.includes('https')
  );
}

export function setSessionCookie(res: Response, rawSessionToken: string): void {
  const durationDays = db.systemSettings.sessionDurationDays || 14;
  const isHttps = isSecureCookieRequest(res);
  res.cookie('canteen_session', rawSessionToken, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    maxAge: durationDays * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  const isHttps = isSecureCookieRequest(res);
  res.clearCookie('canteen_session', {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    path: '/',
  });
}

export function generateJwtToken(user: AuthUserPayload): string {
  return jwt.sign(user, AUTH_SECRET, { expiresIn: '7d' });
}

export async function resolveUserAndSession(tokenOrJwt: string): Promise<{
  user: AuthUserPayload | null;
  session?: UserSession;
  error?: string;
}> {
  const trimmed = tokenOrJwt.trim();
  const now = new Date();

  // 1. Try session token lookup by SHA256 hash
  const tokenHash = hashToken(trimmed);
  const session = db.userSessions.find(
    (s) => s.sessionTokenHash === tokenHash && !s.revokedAt && new Date(s.expiresAt) > now
  );

  if (session) {
    const userInDb = db.users.find((u) => u.id === session.userId);
    if (!userInDb) {
      return { user: null, error: 'User associated with session does not exist.' };
    }
    if (!userInDb.isActive) {
      return { user: null, error: 'USER_DISABLED' };
    }

    session.lastUsedAt = now.toISOString();
    userInDb.lastSeenAt = now.toISOString();

    const profile = db.studentProfiles.find((sp) => sp.userId === userInDb.id);

    return {
      user: buildUserTenantPayload(userInDb, profile),
      session,
    };
  }

  // 2. Fallback to JWT verification (legacy / demo switch / token auth)
  try {
    const decoded = jwt.verify(trimmed, AUTH_SECRET) as AuthUserPayload;
    const userInDb = db.users.find((u) => u.id === decoded.id);
    if (!userInDb) {
      return { user: null, error: 'User does not exist.' };
    }
    if (!userInDb.isActive) {
      return { user: null, error: 'USER_DISABLED' };
    }

    const profile = db.studentProfiles.find((sp) => sp.userId === userInDb.id);

    return {
      user: buildUserTenantPayload(userInDb, profile),
    };
  } catch {
    return { user: null, error: 'Invalid or expired session token.' };
  }
}

function sanitizeCandidateToken(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return undefined;
  return trimmed;
}

function extractCandidateTokens(req: Request): { bearerToken?: string; cookieToken?: string } {
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? sanitizeCandidateToken(authHeader.substring(7))
      : undefined;
  const cookieToken =
    req.cookies && typeof req.cookies.canteen_session === 'string'
      ? sanitizeCandidateToken(req.cookies.canteen_session)
      : undefined;
  return { bearerToken, cookieToken };
}

export async function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const { bearerToken, cookieToken } = extractCandidateTokens(req);

  if (!bearerToken && !cookieToken) {
    return res.status(401).json({
      success: false,
      code: 'UNAUTHORIZED',
      message: 'Authentication session required.',
    });
  }

  // Try Authorization Bearer token first (always reflects latest active client session),
  // then fall back to HttpOnly cookie if Bearer is absent or invalid.
  let chosenToken: string | undefined;
  let result: Awaited<ReturnType<typeof resolveUserAndSession>> = { user: null };

  if (bearerToken) {
    result = await resolveUserAndSession(bearerToken);
    if (result.user) {
      chosenToken = bearerToken;
    }
  }

  if (!result.user && cookieToken && cookieToken !== bearerToken) {
    const cookieResult = await resolveUserAndSession(cookieToken);
    if (cookieResult.user) {
      result = cookieResult;
      chosenToken = cookieToken;
    } else {
      // Stale/invalid cookie present — clear it so it doesn't poison future requests
      clearSessionCookie(res);
      if (!bearerToken) {
        result = cookieResult;
      }
    }
  }

  if (!result.user) {
    if (cookieToken) {
      clearSessionCookie(res);
    }
    if (result.error === 'USER_DISABLED') {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_DISABLED',
        message: 'Your account has been deactivated. Please contact canteen administration.',
      });
    }
    return res.status(401).json({
      success: false,
      code: 'UNAUTHORIZED',
      message: result.error || 'Invalid or expired session.',
    });
  }

  req.user = result.user;
  req.session = result.session;
  req.sessionToken = chosenToken;
  next();
}

export async function optionalAuthenticate(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const { bearerToken, cookieToken } = extractCandidateTokens(req);

  if (bearerToken) {
    const result = await resolveUserAndSession(bearerToken);
    if (result.user && result.user.isActive) {
      req.user = result.user;
      req.session = result.session;
      req.sessionToken = bearerToken;
      return next();
    }
  }

  if (cookieToken && cookieToken !== bearerToken) {
    const cookieResult = await resolveUserAndSession(cookieToken);
    if (cookieResult.user && cookieResult.user.isActive) {
      req.user = cookieResult.user;
      req.session = cookieResult.session;
      req.sessionToken = cookieToken;
    }
  }

  next();
}

export function requireRole(...allowedRoles: (UserRole | string)[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        code: 'UNAUTHORIZED',
        message: 'Authentication required.',
      });
    }

    const effectiveRoles: string[] = [req.user.role as string];
    if (req.user.role === 'MAIN_ADMIN' || req.user.role === 'ADMIN') {
      effectiveRoles.push('MAIN_ADMIN', 'ADMIN');
    }
    if (req.user.role === 'SUB_ADMIN' || req.user.role === 'OUTLET_ADMIN') {
      effectiveRoles.push('SUB_ADMIN', 'OUTLET_ADMIN', 'STAFF');
    }

    const hasPermission = allowedRoles.some((r) => effectiveRoles.includes(r));

    if (!hasPermission) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: `Forbidden: requires one of the following roles: ${allowedRoles.join(', ')}.`,
      });
    }

    next();
  };
}

export function requirePermission(...requiredPermissions: PermissionKey[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        code: 'UNAUTHORIZED',
        message: 'Authentication required.',
      });
    }

    const effective =
      req.user.permissions && Array.isArray(req.user.permissions)
        ? req.user.permissions
        : resolveEffectivePermissions(req.user.role, req.user.permissionOverrides);

    const hasCap = requiredPermissions.some((perm) => effective.includes(perm));
    if (!hasCap) {
      return res.status(403).json({
        success: false,
        code: 'PERMISSION_DENIED',
        message: `Access denied: requires permission [${requiredPermissions.join(' or ')}].`,
        requiredPermissions,
      });
    }

    next();
  };
}

export function requireVerifiedStudent(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      code: 'UNAUTHORIZED',
      message: 'Authentication required.',
    });
  }

  if (req.user.role === 'STUDENT' && !req.user.emailVerified) {
    return res.status(403).json({
      success: false,
      code: 'EMAIL_NOT_VERIFIED',
      message: 'College email verification required. Please verify your email before placing orders.',
    });
  }

  next();
}

/**
 * Middleware to ensure the authenticated user is allowed to access the specified food outlet / canteen
 * Prevents unauthorized cross-outlet or cross-college access.
 */
export function requireOutletAccess(paramName: string = 'outletId') {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        code: 'UNAUTHORIZED',
        message: 'Authentication required.',
      });
    }

    const outletId =
      req.params[paramName] ||
      req.params.outletId ||
      req.params.canteenId ||
      (req.query[paramName] as string) ||
      (req.query.outletId as string) ||
      (req.query.canteenId as string) ||
      (req.headers['x-outlet-id'] as string) ||
      (req.headers['x-canteen-id'] as string) ||
      req.body?.outletId ||
      req.body?.foodOutletId ||
      req.body?.canteenId;

    if (!outletId) {
      return res.status(400).json({
        success: false,
        code: 'OUTLET_REQUIRED',
        message: 'A valid food outlet context is required.',
      });
    }

    // MAIN_ADMIN has access to all outlets in the college
    if (req.user.role === 'MAIN_ADMIN' || (req.user.role === 'ADMIN' && !req.user.canteenId)) {
      return next();
    }

    // SUB_ADMIN and STAFF can ONLY access their own assigned outlet
    const userOutletId = req.user.foodOutletId || req.user.canteenId;
    if (userOutletId !== outletId) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'Access denied: You are not authorized to access this food outlet.',
      });
    }

    next();
  };
}

/**
 * Backwards compatibility alias for requireOutletAccess
 */
export function requireCanteenAccess(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const canteenId = req.params.canteenId || (req.query.canteenId as string) || (req.headers['x-canteen-id'] as string);

  if (!canteenId) {
    return res.status(400).json({
      success: false,
      code: 'CANTEEN_REQUIRED',
      message: 'A valid canteen context is required.',
    });
  }

  const canteen = db.canteens.find((c) => c.id === canteenId && c.isActive !== false);
  if (!canteen) {
    return res.status(404).json({
      success: false,
      code: 'CANTEEN_NOT_FOUND',
      message: `Canteen with ID "${canteenId}" not found or inactive.`,
    });
  }

  if (req.user) {
    if (!canUserAccessCanteen(req.user, canteenId, canteen.collegeId)) {
      return res.status(403).json({
        success: false,
        code: 'CANTEEN_ACCESS_DENIED',
        message: 'You are not authorized to access this canteen.',
      });
    }
  }

  next();
}

export const requireAuth = authenticate;

