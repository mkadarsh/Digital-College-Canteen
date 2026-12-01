import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../database/db';
import {
  authenticate,
  AuthenticatedRequest,
  createServerSession,
  setSessionCookie,
  clearSessionCookie,
  generateJwtToken,
  hashToken,
  generateSecureToken,
  buildUserTenantPayload,
} from '../middleware/auth';
import { User, UserRole, StudentProfile, EmailVerification, EmailRateLimit, AuditLog } from '../types';

import {
  validatePasswordPolicy,
  hashPassword,
  verifyPassword,
  validateToken,
  createPasswordResetToken,
} from '../services/passwordService';

export const authRouter = Router();

function safeUser(user: User | any) {
  if (!user) return null;
  const profile = db.studentProfiles.find((sp) => sp.userId === user.id);
  const tenantUser = buildUserTenantPayload(user, profile);
  return {
    id: tenantUser.id,
    email: tenantUser.email,
    name: tenantUser.name,
    role: tenantUser.role,
    scopeType: tenantUser.scopeType,
    collegeId: tenantUser.collegeId,
    canteenId: tenantUser.canteenId,
    foodOutletId: tenantUser.foodOutletId !== undefined ? tenantUser.foodOutletId : (user.foodOutletId || tenantUser.canteenId || null),
    allowedColleges: tenantUser.allowedColleges,
    allowedCanteens: tenantUser.allowedCanteens,
    permissions: tenantUser.permissions,
    permissionOverrides: tenantUser.permissionOverrides,
    emailVerified: Boolean(tenantUser.emailVerified),
    isActive: Boolean(tenantUser.isActive),
    phone: user.phone || profile?.phoneNumber || '',
    studentId: profile?.studentNumber || user.studentId || '',
    department: profile?.department || user.department || '',
    year: profile?.year || '1st Year',
    lastLoginAt: user.lastLoginAt || null,
    createdAt: user.createdAt,
  };
}

function isValidCollegeEmail(email: string): boolean {
  if (!email || typeof email !== 'string' || !email.includes('@')) return false;
  return db.findCollegeByEmail(email) !== null;
}

function checkRateLimit(email: string, action: 'REGISTRATION_VERIFICATION' | 'MAGIC_LINK'): { allowed: boolean; waitSeconds?: number } {
  const now = Date.now();
  const tenMinutesAgo = now - 10 * 60 * 1000;
  const thirtySecondsAgo = now - 30 * 1000;

  // Clean old rate limit records
  const recentLimits = db.emailRateLimits.filter(
    (rl) => rl.email.toLowerCase() === email.toLowerCase().trim() && rl.action === action && new Date(rl.lastRequestedAt).getTime() > tenMinutesAgo
  );

  // Check 30-second throttle
  const lastRequest = recentLimits.find((rl) => new Date(rl.lastRequestedAt).getTime() > thirtySecondsAgo);
  if (lastRequest) {
    const elapsed = Math.floor((now - new Date(lastRequest.lastRequestedAt).getTime()) / 1000);
    return { allowed: false, waitSeconds: Math.max(1, 30 - elapsed) };
  }

  // Check 10-minute max count (max 3 requests)
  const totalInWindow = recentLimits.reduce((acc, rl) => acc + rl.requestCount, 0);
  if (totalInWindow >= 3) {
    return { allowed: false, waitSeconds: 120 };
  }

  return { allowed: true };
}

function recordRateLimit(email: string, action: 'REGISTRATION_VERIFICATION' | 'MAGIC_LINK') {
  const now = new Date().toISOString();
  db.emailRateLimits.push({
    id: `rl_${Date.now()}_${generateSecureToken(4)}`,
    email: email.toLowerCase().trim(),
    action,
    lastRequestedAt: now,
    requestCount: 1,
    windowStart: now,
  });
}

// GET /api/auth/config
authRouter.get('/config', (req: Request, res: Response) => {
  const colleges = db.colleges.filter((c) => c.isActive !== false).map((c) => ({
    id: c.id,
    name: c.name,
    code: c.code,
    shortCode: c.shortCode,
    badgeColor: c.badgeColor,
    domains: db.getEmailDomainsForCollege(c.id).map((d) => d.domain),
  }));

  const allActiveDomains = db.collegeEmailDomains.filter((d) => d.isActive !== false).map((d) => d.domain);

  return res.json({
    success: true,
    data: {
      canteenName: db.systemSettings.canteenName,
      allowedDomains: allActiveDomains.length > 0 ? allActiveDomains : db.systemSettings.allowedStudentEmailDomains,
      colleges,
      verificationExpiryMinutes: db.systemSettings.verificationTokenExpiryMinutes || 60,
      magicLinkExpiryMinutes: db.systemSettings.magicLinkExpiryMinutes || 15,
      sessionDurationDays: db.systemSettings.sessionDurationDays || 14,
    },
  });
});

// POST /api/auth/identify-college
authRouter.post('/identify-college', (req: Request, res: Response) => {
  const { email } = req.body;
  if (!email || typeof email !== 'string' || !email.trim()) {
    return res.status(400).json({
      success: false,
      code: 'EMAIL_REQUIRED',
      message: 'Email address is required.',
    });
  }

  const college = db.findCollegeByEmail(email);
  if (!college) {
    return res.status(400).json({
      success: false,
      code: 'COLLEGE_NOT_SUPPORTED',
      message: 'This college is not currently supported.',
    });
  }

  const canteensInCollege = db.canteens.filter((c) => c.collegeId === college.id && c.isActive !== false);

  return res.json({
    success: true,
    college: {
      id: college.id,
      name: college.name,
      code: college.code,
      shortCode: college.shortCode,
      city: college.city,
      campus: college.campus,
      badgeColor: college.badgeColor,
      logoUrl: college.logoUrl,
      logoIcon: college.logoIcon,
    },
    canteensCount: canteensInCollege.length,
    hasMultipleCanteens: canteensInCollege.length > 1,
  });
});

// POST /api/auth/register (Student Passwordless Registration)
authRouter.post('/register', async (req: Request, res: Response) => {
  const { name, email, studentNumber, studentId, department, year, phone, role } = req.body;
  const rollNumber = (studentNumber || studentId || '').trim();

  // Security check: Never allow STAFF, ADMIN, PLATFORM_ADMIN to be selected during public registration
  if (role && role !== 'STUDENT') {
    return res.status(400).json({
      success: false,
      code: 'FORBIDDEN_ROLE_REGISTRATION',
      message: 'Student registration always creates STUDENT accounts. Privileged roles (STAFF, ADMIN, PLATFORM_ADMIN) cannot be selected during public registration.',
    });
  }

  // Validate required fields
  if (!name || !name.trim()) {
    return res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: 'Full name is required.',
    });
  }

  if (!email || !email.trim()) {
    return res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: 'College email is required.',
    });
  }

  const normalizedEmail = email.toLowerCase().trim();

  // 1. Single-College Email Domain Verification
  const college = db.findCollegeByEmail(normalizedEmail);
  if (!college) {
    return res.status(400).json({
      success: false,
      code: 'COLLEGE_NOT_SUPPORTED',
      message: 'This college is not currently supported.',
    });
  }

  // Check if user with this email already exists
  const existingUser = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);
  if (existingUser) {
    if (existingUser.emailVerified) {
      return res.status(409).json({
        success: false,
        code: 'EMAIL_ALREADY_REGISTERED',
        message: 'A verified account already exists with this college email. Please use Continue with College Email.',
      });
    }
  }

  // Check unique student roll number if provided
  if (rollNumber) {
    const existingProfile = db.studentProfiles.find(
      (sp) => sp.studentNumber.toLowerCase() === rollNumber.toLowerCase() && sp.userId !== existingUser?.id
    );
    if (existingProfile) {
      return res.status(409).json({
        success: false,
        code: 'STUDENT_NUMBER_EXISTS',
        message: `Student Roll Number "${rollNumber}" is already registered.`,
      });
    }
  }

  const now = new Date().toISOString();
  const canteensInCollege = db.canteens.filter((c) => c.collegeId === college.id && c.isActive !== false);
  const defaultCanteenId = canteensInCollege[0]?.id || 'can_main';

  let user: User;

  if (existingUser) {
    // Update existing unverified registration info
    existingUser.name = name.trim();
    existingUser.collegeId = college.id; // Always derived from email domain, never trusted from client
    existingUser.canteenId = defaultCanteenId;
    existingUser.role = 'STUDENT'; // Strictly enforced
    existingUser.scopeType = 'STUDENT';
    existingUser.allowedColleges = [college.id];
    existingUser.allowedCanteens = canteensInCollege.map((c) => c.id);
    existingUser.phone = phone || existingUser.phone || '';
    existingUser.department = department || existingUser.department || 'General';
    existingUser.updatedAt = now;
    user = existingUser;

    const profile = db.studentProfiles.find((sp) => sp.userId === user.id);
    if (profile) {
      profile.studentNumber = rollNumber || profile.studentNumber;
      profile.department = department || profile.department;
      profile.year = year || profile.year;
      profile.phoneNumber = phone || profile.phoneNumber;
      profile.updatedAt = now;
    }
  } else {
    // Create new student user:
    // Security Rules:
    // 1. Role is ALWAYS STUDENT (never allow STAFF, ADMIN, PLATFORM_ADMIN from public registration)
    // 2. CollegeId is ALWAYS the detected College (do not allow student to submit CollegeId manually)
    user = {
      id: `usr_student_${Date.now()}_${generateSecureToken(4)}`,
      email: normalizedEmail,
      name: name.trim(),
      role: 'STUDENT',
      collegeId: college.id,
      canteenId: defaultCanteenId,
      scopeType: 'STUDENT',
      allowedColleges: [college.id],
      allowedCanteens: canteensInCollege.map((c) => c.id),
      emailVerified: false,
      isActive: true,
      phone: phone || '',
      studentId: rollNumber || `STU-${Math.floor(1000 + Math.random() * 9000)}`,
      department: department || 'General Studies',
      createdAt: now,
      updatedAt: now,
    };
    db.users.push(user);

    const profile: StudentProfile = {
      id: `sp_${user.id}`,
      userId: user.id,
      studentNumber: user.studentId!,
      department: department || 'General Studies',
      year: year || '1st Year',
      phoneNumber: phone || '',
      createdAt: now,
      updatedAt: now,
    };
    db.studentProfiles.push(profile);
  }

  // Generate cryptographically secure email verification token
  const rawVerificationToken = generateSecureToken(32);
  const tokenHash = hashToken(rawVerificationToken);
  const expiryMins = db.systemSettings.verificationTokenExpiryMinutes || 60;
  const expiresAt = new Date(Date.now() + expiryMins * 60 * 1000).toISOString();

  // Invalidate older pending registration tokens for this user
  for (const oldEv of db.emailVerifications) {
    if (oldEv.userId === user.id && oldEv.type === 'REGISTRATION' && !oldEv.usedAt) {
      oldEv.usedAt = now;
    }
  }

  const verificationRecord: EmailVerification = {
    id: `ev_${Date.now()}_${generateSecureToken(4)}`,
    userId: user.id,
    tokenHash,
    type: 'REGISTRATION',
    expiresAt,
    usedAt: null,
    createdAt: now,
  };
  db.emailVerifications.push(verificationRecord);
  recordRateLimit(normalizedEmail, 'REGISTRATION_VERIFICATION');

  await db.save();

  return res.status(201).json({
    success: true,
    message: `Registration initiated. Verification link sent to your ${college.shortCode} email.`,
    college: {
      id: college.id,
      name: college.name,
      shortCode: college.shortCode,
      code: college.code,
      city: college.city,
    },
    email: user.email,
    verificationToken: rawVerificationToken, // Provided for fast demo & test verification
  });
});

// GET & POST /api/auth/verify-email
const handleVerifyEmail = async (req: Request, res: Response) => {
  const token = (req.query.token as string) || (req.body && req.body.token);

  if (!token || typeof token !== 'string' || !token.trim()) {
    return res.status(400).json({
      success: false,
      code: 'TOKEN_REQUIRED',
      message: 'Verification token is required.',
    });
  }

  const tokenHash = hashToken(token);
  const now = new Date();

  const record = db.emailVerifications.find((ev) => ev.tokenHash === tokenHash);
  if (!record) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_TOKEN',
      message: 'Verification token is invalid or does not exist.',
    });
  }

  if (record.usedAt) {
    return res.status(400).json({
      success: false,
      code: 'TOKEN_ALREADY_USED',
      message: 'This verification link has already been used.',
    });
  }

  if (new Date(record.expiresAt) < now) {
    return res.status(400).json({
      success: false,
      code: 'TOKEN_EXPIRED',
      message: 'Verification link has expired. Please request a new verification email.',
    });
  }

  // Mark token as used
  record.usedAt = now.toISOString();

  // Find user and activate
  const user = db.users.find((u) => u.id === record.userId);
  if (!user) {
    return res.status(404).json({
      success: false,
      code: 'USER_NOT_FOUND',
      message: 'User associated with verification token not found.',
    });
  }

  user.emailVerified = true;
  user.isActive = true;

  // Resolve College from domain or existing collegeId
  const college = db.colleges.find((c) => c.id === user.collegeId) || db.findCollegeByEmail(user.email) || db.colleges[0];
  user.collegeId = college.id;
  user.scopeType = 'STUDENT';
  user.allowedColleges = [college.id];

  const activeCanteens = db.canteens.filter((c) => c.collegeId === college.id && c.isActive !== false);
  user.allowedCanteens = activeCanteens.map((c) => c.id);

  const hasMultipleCanteens = activeCanteens.length > 1;
  if (!hasMultipleCanteens && activeCanteens.length === 1) {
    // If college has only one canteen: automatically select it
    user.canteenId = activeCanteens[0].id;
  } else if (hasMultipleCanteens) {
    if (!user.canteenId || !activeCanteens.some((c) => c.id === user.canteenId)) {
      user.canteenId = activeCanteens[0].id;
    }
  }

  user.updatedAt = now.toISOString();

  // Create authenticated server session
  const { rawSessionToken, session } = await createServerSession(user.id, req);
  setSessionCookie(res, rawSessionToken);

  const profile = db.studentProfiles.find((sp) => sp.userId === user.id);
  const jwtToken = generateJwtToken(buildUserTenantPayload(user, profile));

  db.auditLogs.unshift({
    id: `log_${Date.now()}_${generateSecureToken(4)}`,
    userId: user.id,
    userName: user.name,
    userRole: user.role,
    action: 'EMAIL_VERIFIED',
    entity: 'User',
    entityId: user.id,
    metadata: { email: user.email, verificationType: record.type, collegeId: college.id },
    timestamp: now.toISOString(),
  });

  await db.save();

  return res.json({
    success: true,
    message: 'Email verified successfully. Account activated.',
    sessionToken: rawSessionToken,
    token: jwtToken,
    user: safeUser(user),
    college: {
      id: college.id,
      name: college.name,
      code: college.code,
      shortCode: college.shortCode,
      city: college.city,
      badgeColor: college.badgeColor,
    },
    hasMultipleCanteens,
    needsCanteenSelection: hasMultipleCanteens,
    availableCanteens: activeCanteens.map((c) => ({
      id: c.id,
      collegeId: c.collegeId,
      name: c.name,
      code: c.code,
      type: c.type,
      typeLabel: c.typeLabel,
      location: c.location,
      building: c.building,
      specialties: c.specialties,
      accentColor: c.accentColor,
      isOpen: c.isOpen,
      openTime: c.openTime,
      closeTime: c.closeTime,
      rating: c.rating,
    })),
  });
};

authRouter.get('/verify-email', handleVerifyEmail);
authRouter.post('/verify-email', handleVerifyEmail);

// POST /api/auth/choose-canteen & POST /api/auth/select-default-canteen
const handleChooseCanteen = async (req: AuthenticatedRequest, res: Response) => {
  const { canteenId } = req.body;
  if (!canteenId || typeof canteenId !== 'string') {
    return res.status(400).json({
      success: false,
      code: 'CANTEEN_REQUIRED',
      message: 'Canteen ID is required.',
    });
  }

  const authUser = req.user;
  if (!authUser) {
    return res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Authentication required.' });
  }

  const user = db.users.find((u) => u.id === authUser.id);
  if (!user) {
    return res.status(404).json({ success: false, code: 'USER_NOT_FOUND', message: 'User account not found.' });
  }

  const collegeId = user.collegeId || authUser.collegeId;
  const canteen = db.canteens.find((c) => c.id === canteenId && c.collegeId === collegeId && c.isActive !== false);

  if (!canteen) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_CANTEEN',
      message: 'The selected canteen does not exist or does not belong to your college.',
    });
  }

  // Update default canteen for this user
  user.canteenId = canteen.id;
  user.updatedAt = new Date().toISOString();
  await db.save();

  const profile = db.studentProfiles.find((sp) => sp.userId === user.id);
  const jwtToken = generateJwtToken(buildUserTenantPayload(user, profile));

  return res.json({
    success: true,
    message: `Default dining station set to ${canteen.name}. You can switch canteens anytime.`,
    user: safeUser(user),
    token: jwtToken,
    canteen: {
      id: canteen.id,
      collegeId: canteen.collegeId,
      name: canteen.name,
      code: canteen.code,
      location: canteen.location,
      building: canteen.building,
      typeLabel: canteen.typeLabel,
      specialties: canteen.specialties,
      accentColor: canteen.accentColor,
      isOpen: canteen.isOpen,
    },
  });
};

authRouter.post('/choose-canteen', authenticate, handleChooseCanteen);
authRouter.post('/select-default-canteen', authenticate, handleChooseCanteen);

// POST /api/auth/resend-verification
authRouter.post('/resend-verification', async (req: Request, res: Response) => {
  const { email } = req.body;
  if (!email || !email.trim()) {
    return res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: 'Email is required.',
    });
  }

  const normalizedEmail = email.toLowerCase().trim();

  // Rate limit check
  const rateLimit = checkRateLimit(normalizedEmail, 'REGISTRATION_VERIFICATION');
  if (!rateLimit.allowed) {
    return res.status(429).json({
      success: false,
      code: 'RATE_LIMITED',
      message: `Too many verification requests. Please wait ${rateLimit.waitSeconds || 30} seconds before trying again.`,
      waitSeconds: rateLimit.waitSeconds,
    });
  }

  const user = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);
  if (!user || user.emailVerified) {
    // Avoid user enumeration
    return res.json({
      success: true,
      message: 'If an unverified registration exists for this email, a verification link has been sent.',
    });
  }

  const now = new Date().toISOString();
  const rawVerificationToken = generateSecureToken(32);
  const tokenHash = hashToken(rawVerificationToken);
  const expiryMins = db.systemSettings.verificationTokenExpiryMinutes || 60;
  const expiresAt = new Date(Date.now() + expiryMins * 60 * 1000).toISOString();

  // Invalidate older pending tokens
  for (const oldEv of db.emailVerifications) {
    if (oldEv.userId === user.id && oldEv.type === 'REGISTRATION' && !oldEv.usedAt) {
      oldEv.usedAt = now;
    }
  }

  db.emailVerifications.push({
    id: `ev_${Date.now()}_${generateSecureToken(4)}`,
    userId: user.id,
    tokenHash,
    type: 'REGISTRATION',
    expiresAt,
    usedAt: null,
    createdAt: now,
  });

  recordRateLimit(normalizedEmail, 'REGISTRATION_VERIFICATION');
  await db.save();

  return res.json({
    success: true,
    message: 'Verification link has been resent to your college email.',
    verificationToken: rawVerificationToken,
  });
});

// POST /api/auth/request-magic-link (Student Recovery / Login on New Device)
authRouter.post('/request-magic-link', async (req: Request, res: Response) => {
  const { email } = req.body;
  if (!email || !email.trim()) {
    return res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: 'College email is required.',
    });
  }

  const normalizedEmail = email.toLowerCase().trim();

  // Check college support for domain
  const college = db.findCollegeByEmail(normalizedEmail);
  if (!college) {
    return res.status(400).json({
      success: false,
      code: 'COLLEGE_NOT_SUPPORTED',
      message: 'This college is not currently supported.',
    });
  }

  // Rate limit check
  const rateLimit = checkRateLimit(normalizedEmail, 'MAGIC_LINK');
  if (!rateLimit.allowed) {
    return res.status(429).json({
      success: false,
      code: 'RATE_LIMITED',
      message: `Too many login link requests. Please wait ${rateLimit.waitSeconds || 30} seconds.`,
      waitSeconds: rateLimit.waitSeconds,
    });
  }

  const user = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);

  if (!user || !user.isActive) {
    // Avoid user enumeration
    return res.json({
      success: true,
      message: 'If a student account is registered with this email, an authentication link has been sent.',
    });
  }

  const now = new Date().toISOString();
  const rawMagicToken = generateSecureToken(32);
  const tokenHash = hashToken(rawMagicToken);
  const expiryMins = db.systemSettings.magicLinkExpiryMinutes || 15;
  const expiresAt = new Date(Date.now() + expiryMins * 60 * 1000).toISOString();

  // Invalidate older unused magic link tokens for this user
  for (const oldEv of db.emailVerifications) {
    if (oldEv.userId === user.id && oldEv.type === 'MAGIC_LINK' && !oldEv.usedAt) {
      oldEv.usedAt = now;
    }
  }

  db.emailVerifications.push({
    id: `ev_${Date.now()}_${generateSecureToken(4)}`,
    userId: user.id,
    tokenHash,
    type: 'MAGIC_LINK',
    expiresAt,
    usedAt: null,
    createdAt: now,
  });

  recordRateLimit(normalizedEmail, 'MAGIC_LINK');
  await db.save();

  return res.json({
    success: true,
    message: `Authentication link sent to your ${college.shortCode} email.`,
    magicLinkToken: rawMagicToken,
  });
});

// GET & POST /api/auth/verify-magic-link
const handleVerifyMagicLink = async (req: Request, res: Response) => {
  const token = (req.query.token as string) || (req.body && req.body.token);

  if (!token || typeof token !== 'string' || !token.trim()) {
    return res.status(400).json({
      success: false,
      code: 'TOKEN_REQUIRED',
      message: 'Magic link token is required.',
    });
  }

  const tokenHash = hashToken(token);
  const now = new Date();

  const record = db.emailVerifications.find((ev) => ev.tokenHash === tokenHash);
  if (!record || record.type !== 'MAGIC_LINK') {
    return res.status(400).json({
      success: false,
      code: 'INVALID_TOKEN',
      message: 'Authentication link is invalid or malformed.',
    });
  }

  if (record.usedAt) {
    return res.status(400).json({
      success: false,
      code: 'TOKEN_ALREADY_USED',
      message: 'This authentication link has already been used.',
    });
  }

  if (new Date(record.expiresAt) < now) {
    return res.status(400).json({
      success: false,
      code: 'TOKEN_EXPIRED',
      message: 'Authentication link has expired. Please request a new one.',
    });
  }

  record.usedAt = now.toISOString();

  const user = db.users.find((u) => u.id === record.userId);
  if (!user || !user.isActive) {
    return res.status(403).json({
      success: false,
      code: 'ACCOUNT_DISABLED',
      message: 'User account is inactive or not found.',
    });
  }

  user.emailVerified = true;

  // Resolve College
  const college = db.colleges.find((c) => c.id === user.collegeId) || db.findCollegeByEmail(user.email) || db.colleges[0];
  user.collegeId = college.id;
  user.scopeType = 'STUDENT';
  user.allowedColleges = [college.id];

  const activeCanteens = db.canteens.filter((c) => c.collegeId === college.id && c.isActive !== false);
  user.allowedCanteens = activeCanteens.map((c) => c.id);

  const hasMultipleCanteens = activeCanteens.length > 1;
  if (!hasMultipleCanteens && activeCanteens.length === 1) {
    user.canteenId = activeCanteens[0].id;
  } else if (hasMultipleCanteens) {
    if (!user.canteenId || !activeCanteens.some((c) => c.id === user.canteenId)) {
      user.canteenId = activeCanteens[0].id;
    }
  }

  user.updatedAt = now.toISOString();

  const { rawSessionToken } = await createServerSession(user.id, req);
  setSessionCookie(res, rawSessionToken);

  const profile = db.studentProfiles.find((sp) => sp.userId === user.id);
  const jwtToken = generateJwtToken(buildUserTenantPayload(user, profile));

  db.auditLogs.unshift({
    id: `log_${Date.now()}_${generateSecureToken(4)}`,
    userId: user.id,
    userName: user.name,
    userRole: user.role,
    action: 'MAGIC_LINK_AUTHENTICATED',
    entity: 'User',
    entityId: user.id,
    metadata: { email: user.email, collegeId: college.id },
    timestamp: now.toISOString(),
  });

  await db.save();

  return res.json({
    success: true,
    message: 'Authenticated successfully.',
    sessionToken: rawSessionToken,
    token: jwtToken,
    user: safeUser(user),
    college: {
      id: college.id,
      name: college.name,
      code: college.code,
      shortCode: college.shortCode,
      city: college.city,
      badgeColor: college.badgeColor,
    },
    hasMultipleCanteens,
    needsCanteenSelection: hasMultipleCanteens,
    availableCanteens: activeCanteens.map((c) => ({
      id: c.id,
      collegeId: c.collegeId,
      name: c.name,
      code: c.code,
      type: c.type,
      typeLabel: c.typeLabel,
      location: c.location,
      building: c.building,
      specialties: c.specialties,
      accentColor: c.accentColor,
      isOpen: c.isOpen,
      openTime: c.openTime,
      closeTime: c.closeTime,
      rating: c.rating,
    })),
  });
};

authRouter.get('/verify-magic-link', handleVerifyMagicLink);
authRouter.post('/verify-magic-link', handleVerifyMagicLink);

// POST /api/auth/staff-login & POST /api/auth/login (Staff & Admin Password Auth)
const handleStaffAdminLogin = async (req: Request, res: Response) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_CREDENTIALS',
      message: 'Email and password are required.',
    });
  }

  const user = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase().trim());
  if (!user) {
    return res.status(401).json({
      success: false,
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid email or password.',
    });
  }

  if (!user.isActive) {
    return res.status(403).json({
      success: false,
      code: 'ACCOUNT_DISABLED',
      message: 'Your account has been deactivated.',
    });
  }

  if (user.role === 'STUDENT') {
    return res.status(400).json({
      success: false,
      code: 'PASSWORDLESS_AUTH_REQUIRED',
      message: 'Students do not use passwords. Please sign in using your college email address.',
    });
  }

  if (!user.passwordHash) {
    return res.status(401).json({
      success: false,
      code: 'INVALID_CREDENTIALS',
      message: 'Password authentication not configured for this account.',
    });
  }

  const isMatch = bcrypt.compareSync(password, user.passwordHash);
  if (!isMatch) {
    return res.status(401).json({
      success: false,
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid email or password.',
    });
  }

  // Update last login timestamp
  user.lastLoginAt = new Date().toISOString();
  await db.save();

  // Audit log
  db.auditLogs.push({
    id: `log_login_${Date.now()}_${generateSecureToken(4)}`,
    userId: user.id,
    userName: user.name,
    userRole: user.role,
    action: 'USER_LOGIN',
    entity: 'User',
    entityId: user.id,
    foodOutletId: user.foodOutletId || user.canteenId || null,
    metadata: { email: user.email, role: user.role },
    timestamp: new Date().toISOString(),
  });

  const { rawSessionToken } = await createServerSession(user.id, req);
  setSessionCookie(res, rawSessionToken);

  const staffProfile = db.studentProfiles.find((sp) => sp.userId === user.id);
  const jwtToken = generateJwtToken(buildUserTenantPayload(user, staffProfile));

  return res.json({
    success: true,
    sessionToken: rawSessionToken,
    token: jwtToken,
    user: safeUser(user),
  });
};

authRouter.post('/login', handleStaffAdminLogin);
authRouter.post('/staff-login', handleStaffAdminLogin);

// ==========================================
// ACCOUNT ACTIVATION & SETUP FLOW
// ==========================================

// GET & POST /api/auth/validate-activation-token
const handleValidateActivationToken = (req: Request, res: Response) => {
  const token = (req.query.token as string) || req.body?.token;
  if (!token) {
    return res.status(400).json({ success: false, code: 'TOKEN_REQUIRED', message: 'Token is required.' });
  }

  const result = validateToken(token, 'SETUP');
  if (!result.valid || !result.user || !result.token) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_TOKEN',
      message: result.reason || 'Invalid or expired activation link.',
    });
  }

  return res.json({
    success: true,
    user: {
      id: result.user.id,
      email: result.user.email,
      name: result.user.name,
      role: result.user.role,
      foodOutletId: result.user.foodOutletId || result.user.canteenId,
    },
    token: {
      type: result.token.type,
      expiresAt: result.token.expiresAt,
    },
  });
};

authRouter.get('/validate-activation-token', handleValidateActivationToken);
authRouter.post('/validate-activation-token', handleValidateActivationToken);

// POST /api/auth/activate-account
authRouter.post('/activate-account', async (req: Request, res: Response) => {
  const { token, newPassword } = req.body;

  if (!token || !newPassword) {
    return res.status(400).json({
      success: false,
      code: 'MISSING_FIELDS',
      message: 'Activation token and new password are required.',
    });
  }

  const result = validateToken(token, 'SETUP');
  if (!result.valid || !result.user || !result.token) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_TOKEN',
      message: result.reason || 'Invalid or expired activation link.',
    });
  }

  const policyCheck = validatePasswordPolicy(newPassword);
  if (!policyCheck.valid) {
    return res.status(400).json({
      success: false,
      code: 'WEAK_PASSWORD',
      message: policyCheck.message,
    });
  }

  const user = result.user;
  const now = new Date().toISOString();

  user.passwordHash = hashPassword(newPassword);
  user.isActive = true;
  user.emailVerified = true;
  user.updatedAt = now;

  // Mark token as used
  result.token.usedAt = now;

  // Invalidate any other active setup tokens for this user
  for (const t of db.passwordResetTokens) {
    if (t.userId === user.id && t.type === 'SETUP' && !t.usedAt) {
      t.usedAt = now;
    }
  }

  const action = user.role === 'SUB_ADMIN' ? 'SUB_ADMIN_ACTIVATED' : 'STAFF_ACTIVATED';
  db.auditLogs.push({
    id: `log_act_${Date.now()}_${generateSecureToken(4)}`,
    userId: user.id,
    userName: user.name,
    userRole: user.role,
    action,
    entity: 'User',
    entityId: user.id,
    foodOutletId: user.foodOutletId || user.canteenId || null,
    metadata: { email: user.email, role: user.role },
    timestamp: now,
  });

  await db.save();

  return res.json({
    success: true,
    message: 'Account activated successfully! You can now sign in with your credentials.',
    user: safeUser(user),
  });
});

// ==========================================
// PASSWORD RESET FLOW
// ==========================================

// POST /api/auth/forgot-password
authRouter.post('/forgot-password', async (req: Request, res: Response) => {
  const { email } = req.body;
  if (!email || typeof email !== 'string') {
    return res.status(400).json({
      success: false,
      code: 'EMAIL_REQUIRED',
      message: 'Please provide a valid email address.',
    });
  }

  const user = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase().trim());

  // Generic security message to prevent user enumeration
  const genericMessage = 'If an account exists with that email, a password reset link has been sent.';

  if (!user || user.role === 'STUDENT' || !user.isActive) {
    return res.json({
      success: true,
      message: genericMessage,
    });
  }

  const { rawToken } = createPasswordResetToken(user.id);
  const devResetLink = `/reset-password?token=${rawToken}`;

  db.auditLogs.push({
    id: `log_pwreset_req_${Date.now()}_${generateSecureToken(4)}`,
    userId: user.id,
    userName: user.name,
    userRole: user.role,
    action: 'PASSWORD_RESET_REQUESTED',
    entity: 'User',
    entityId: user.id,
    foodOutletId: user.foodOutletId || user.canteenId || null,
    metadata: { email: user.email },
    timestamp: new Date().toISOString(),
  });

  await db.save();

  console.log(`[AUTH] Password reset link for ${user.email}: ${devResetLink}`);

  return res.json({
    success: true,
    message: genericMessage,
    // Dev convenience for preview & automated testing
    devResetLink,
    devToken: rawToken,
  });
});

// GET & POST /api/auth/validate-reset-token
const handleValidateResetToken = (req: Request, res: Response) => {
  const token = (req.query.token as string) || req.body?.token;
  if (!token) {
    return res.status(400).json({ success: false, code: 'TOKEN_REQUIRED', message: 'Token is required.' });
  }

  const result = validateToken(token, 'RESET');
  if (!result.valid || !result.user || !result.token) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_TOKEN',
      message: result.reason || 'Invalid or expired password reset link.',
    });
  }

  return res.json({
    success: true,
    email: result.user.email,
    name: result.user.name,
    role: result.user.role,
    expiresAt: result.token.expiresAt,
  });
};

authRouter.get('/validate-reset-token', handleValidateResetToken);
authRouter.post('/validate-reset-token', handleValidateResetToken);

// POST /api/auth/reset-password
authRouter.post('/reset-password', async (req: Request, res: Response) => {
  const { token, newPassword } = req.body;

  if (!token || !newPassword) {
    return res.status(400).json({
      success: false,
      code: 'MISSING_FIELDS',
      message: 'Token and new password are required.',
    });
  }

  const result = validateToken(token, 'RESET');
  if (!result.valid || !result.user || !result.token) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_TOKEN',
      message: result.reason || 'Invalid or expired password reset link.',
    });
  }

  const policyCheck = validatePasswordPolicy(newPassword);
  if (!policyCheck.valid) {
    return res.status(400).json({
      success: false,
      code: 'WEAK_PASSWORD',
      message: policyCheck.message,
    });
  }

  const user = result.user;
  const now = new Date().toISOString();

  user.passwordHash = hashPassword(newPassword);
  user.updatedAt = now;
  result.token.usedAt = now;

  // Revoke all active sessions for this user (force re-login)
  for (const s of db.userSessions) {
    if (s.userId === user.id && !s.revokedAt) {
      s.revokedAt = now;
    }
  }

  db.auditLogs.push({
    id: `log_pwreset_comp_${Date.now()}_${generateSecureToken(4)}`,
    userId: user.id,
    userName: user.name,
    userRole: user.role,
    action: 'PASSWORD_RESET_COMPLETED',
    entity: 'User',
    entityId: user.id,
    foodOutletId: user.foodOutletId || user.canteenId || null,
    metadata: { email: user.email },
    timestamp: now,
  });

  await db.save();

  return res.json({
    success: true,
    message: 'Password reset successfully. You can now log in with your new password.',
  });
});

// POST /api/auth/change-password
authRouter.post('/change-password', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const { currentPassword, newPassword } = req.body;
  const user = db.users.find((u) => u.id === req.user?.id);

  if (!user) {
    return res.status(404).json({ success: false, code: 'USER_NOT_FOUND', message: 'User not found.' });
  }

  if (user.role === 'STUDENT') {
    return res.status(400).json({
      success: false,
      code: 'PASSWORDLESS_USER',
      message: 'Student accounts use college email verification instead of passwords.',
    });
  }

  if (!user.passwordHash || !verifyPassword(currentPassword, user.passwordHash)) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_CURRENT_PASSWORD',
      message: 'Current password does not match.',
    });
  }

  const policyCheck = validatePasswordPolicy(newPassword);
  if (!policyCheck.valid) {
    return res.status(400).json({
      success: false,
      code: 'WEAK_PASSWORD',
      message: policyCheck.message,
    });
  }

  const now = new Date().toISOString();
  user.passwordHash = hashPassword(newPassword);
  user.updatedAt = now;

  db.auditLogs.push({
    id: `log_pwchange_${Date.now()}_${generateSecureToken(4)}`,
    userId: user.id,
    userName: user.name,
    userRole: user.role,
    action: 'PASSWORD_CHANGED',
    entity: 'User',
    entityId: user.id,
    foodOutletId: user.foodOutletId || user.canteenId || null,
    metadata: { email: user.email },
    timestamp: now,
  });

  await db.save();

  return res.json({
    success: true,
    message: 'Password changed successfully.',
  });
});

// GET /api/auth/me & GET /api/auth/session
const handleGetMe = (req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    user: safeUser(req.user),
    sessionToken: req.sessionToken,
  });
};

authRouter.get('/me', authenticate, handleGetMe);
authRouter.get('/session', authenticate, handleGetMe);

// GET /api/auth/validate-session
// Validates current session and returns authoritative role, foodOutletId, and role-based permissions
export const handleValidateSession = (req: AuthenticatedRequest, res: Response) => {
  const user = req.user;
  if (!user) {
    return res.status(401).json({
      success: false,
      valid: false,
      code: 'UNAUTHORIZED',
      message: 'No active session found or token has expired.',
    });
  }

  // Cross-reference authoritative database record to guarantee role and foodOutletId are NEVER trusted from the client
  const liveUser = db.users.find((u) => u.id === user.id);
  if (liveUser && liveUser.isActive === false) {
    return res.status(401).json({
      success: false,
      valid: false,
      code: 'USER_DEACTIVATED',
      message: 'User account has been deactivated.',
    });
  }

  // Authoritative server-derived role and food outlet mapping (never client-supplied)
  const role = liveUser ? liveUser.role : user.role;
  const foodOutletId = liveUser
    ? (liveUser.foodOutletId !== undefined ? liveUser.foodOutletId : (liveUser.canteenId || null))
    : (user.foodOutletId !== undefined ? user.foodOutletId : (user.canteenId || null));
  const FoodOutletId = foodOutletId;

  const getDefaultDashboard = (r: string): string => {
    if (r === 'MAIN_ADMIN' || r === 'ADMIN') return '/admin';
    if (r === 'SUB_ADMIN' || r === 'OUTLET_ADMIN') return '/outlet-admin';
    if (r === 'STAFF') return '/staff';
    return '/';
  };

  const defaultDashboard = getDefaultDashboard(role);

  // Check required role constraint if requested
  const requiredRole = ((req.query.requiredRole as string) || (req.body?.requiredRole as string) || '').trim();
  const requiredRolesParam = (req.query.requiredRoles as string) || (req.body?.requiredRoles as any);
  if (requiredRole || requiredRolesParam) {
    const rolesList: string[] = requiredRole
      ? [requiredRole]
      : Array.isArray(requiredRolesParam)
      ? requiredRolesParam
      : typeof requiredRolesParam === 'string'
      ? requiredRolesParam.split(',').map((r) => r.trim())
      : [];

    const userRoles: string[] = [role];
    if (role === 'MAIN_ADMIN' || role === 'ADMIN') userRoles.push('MAIN_ADMIN', 'ADMIN');
    if (role === 'SUB_ADMIN' || role === 'OUTLET_ADMIN') userRoles.push('SUB_ADMIN', 'OUTLET_ADMIN');

    const isPermitted = rolesList.some((r) => userRoles.includes(r.toUpperCase()));
    if (!isPermitted) {
      return res.status(403).json({
        success: false,
        valid: true,
        allowed: false,
        code: 'FORBIDDEN_ROLE',
        message: `Forbidden: Authoritative role ${role} does not satisfy required role [${rolesList.join(', ')}].`,
        role,
        foodOutletId,
        FoodOutletId,
        redirect: defaultDashboard,
        defaultDashboard,
      });
    }
  }

  // Optional target route check
  const targetRoute = ((req.query.route as string) || (req.body?.route as string) || '').trim();
  let allowed = true;

  if (targetRoute) {
    const normalizedRoute = targetRoute.toLowerCase();

    // Check /admin access: strictly MAIN_ADMIN (or legacy ADMIN)
    if (normalizedRoute === '/admin' || normalizedRoute.startsWith('/admin/')) {
      const isAllowed = role === 'MAIN_ADMIN' || role === 'ADMIN';
      if (!isAllowed) {
        allowed = false;
        return res.status(403).json({
          success: false,
          valid: true,
          allowed: false,
          code: 'FORBIDDEN_ROUTE',
          message: `Forbidden: Role ${role} is not permitted to access ${targetRoute}.`,
          role,
          foodOutletId,
          FoodOutletId,
          redirect: defaultDashboard,
          defaultDashboard,
        });
      }
    }

    // Check /outlet-admin access: SUB_ADMIN (or MAIN_ADMIN)
    if (normalizedRoute === '/outlet-admin' || normalizedRoute.startsWith('/outlet-admin/')) {
      const isAllowed = role === 'SUB_ADMIN' || role === 'OUTLET_ADMIN' || role === 'MAIN_ADMIN' || role === 'ADMIN';
      if (!isAllowed) {
        allowed = false;
        return res.status(403).json({
          success: false,
          valid: true,
          allowed: false,
          code: 'FORBIDDEN_ROUTE',
          message: `Forbidden: Role ${role} is not permitted to access ${targetRoute}.`,
          role,
          foodOutletId,
          FoodOutletId,
          redirect: defaultDashboard,
          defaultDashboard,
        });
      }
    }

    // Check /staff access: STAFF, SUB_ADMIN, MAIN_ADMIN
    if (normalizedRoute === '/staff' || normalizedRoute.startsWith('/staff/')) {
      const isAllowed = role === 'STAFF' || role === 'SUB_ADMIN' || role === 'OUTLET_ADMIN' || role === 'MAIN_ADMIN' || role === 'ADMIN';
      if (!isAllowed) {
        allowed = false;
        return res.status(403).json({
          success: false,
          valid: true,
          allowed: false,
          code: 'FORBIDDEN_ROUTE',
          message: `Forbidden: Role ${role} is not permitted to access ${targetRoute}.`,
          role,
          foodOutletId,
          FoodOutletId,
          redirect: defaultDashboard,
          defaultDashboard,
        });
      }
    }
  }

  const liveTenantUser = liveUser ? buildUserTenantPayload(liveUser) : user;

  return res.json({
    success: true,
    valid: true,
    allowed: true,
    role,
    foodOutletId,
    FoodOutletId,
    canteenId: (liveUser?.canteenId || user.canteenId || foodOutletId),
    collegeId: liveUser?.collegeId || user.collegeId,
    userId: user.id,
    email: liveUser?.email || user.email,
    name: liveUser?.name || user.name,
    permissions: liveTenantUser.permissions,
    permissionOverrides: liveTenantUser.permissionOverrides,
    defaultDashboard,
    route: targetRoute || undefined,
  });
};

authRouter.get('/validate-session', authenticate, handleValidateSession);
authRouter.post('/validate-session', authenticate, handleValidateSession);
authRouter.get('/session/validate', authenticate, handleValidateSession);

// GET /api/auth/validate-route (Backend validation for role-based dashboard routes)
authRouter.get('/validate-route', authenticate, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const targetRoute = ((req.query.route as string) || '/').trim();
  const normalizedRoute = targetRoute.toLowerCase();

  const getDefaultDashboard = (role: string): string => {
    if (role === 'MAIN_ADMIN' || role === 'ADMIN') return '/admin';
    if (role === 'SUB_ADMIN' || role === 'OUTLET_ADMIN') return '/outlet-admin';
    if (role === 'STAFF') return '/staff';
    return '/';
  };

  const defaultDashboard = getDefaultDashboard(user.role);

  // Check /admin access: strictly MAIN_ADMIN (or legacy ADMIN)
  if (normalizedRoute === '/admin' || normalizedRoute.startsWith('/admin/')) {
    const isAllowed = user.role === 'MAIN_ADMIN' || user.role === 'ADMIN';
    if (!isAllowed) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_ROUTE',
        message: `Forbidden: Role ${user.role} is not permitted to access ${targetRoute}.`,
        redirect: defaultDashboard,
      });
    }
  }

  // Check /outlet-admin access: SUB_ADMIN (or MAIN_ADMIN)
  if (normalizedRoute === '/outlet-admin' || normalizedRoute.startsWith('/outlet-admin/')) {
    const isAllowed = user.role === 'SUB_ADMIN' || user.role === 'OUTLET_ADMIN' || user.role === 'MAIN_ADMIN' || user.role === 'ADMIN';
    if (!isAllowed) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_ROUTE',
        message: `Forbidden: Role ${user.role} is not permitted to access ${targetRoute}.`,
        redirect: defaultDashboard,
      });
    }
  }

  // Check /staff access: STAFF, SUB_ADMIN, MAIN_ADMIN
  if (normalizedRoute === '/staff' || normalizedRoute.startsWith('/staff/')) {
    const isAllowed = user.role === 'STAFF' || user.role === 'SUB_ADMIN' || user.role === 'OUTLET_ADMIN' || user.role === 'MAIN_ADMIN' || user.role === 'ADMIN';
    if (!isAllowed) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_ROUTE',
        message: `Forbidden: Role ${user.role} is not permitted to access ${targetRoute}.`,
        redirect: defaultDashboard,
      });
    }
  }

  return res.json({
    success: true,
    allowed: true,
    role: user.role,
    route: targetRoute,
    defaultDashboard,
  });
});

// POST /api/auth/logout
authRouter.post('/logout', async (req: AuthenticatedRequest, res: Response) => {
  const tokensToRevoke = [
    req.cookies?.canteen_session,
    req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.substring(7) : undefined,
  ].filter((t): t is string => Boolean(t && t.trim()));

  for (const token of tokensToRevoke) {
    const tokenHash = hashToken(token);
    const session = db.userSessions.find((s) => s.sessionTokenHash === tokenHash);
    if (session && !session.revokedAt) {
      session.revokedAt = new Date().toISOString();
    }
  }

  clearSessionCookie(res);
  await db.save();

  return res.json({
    success: true,
    message: 'Logged out successfully. Server-side session revoked.',
  });
});

// POST /api/auth/demo-switch
authRouter.post('/demo-switch', async (req: Request, res: Response) => {
  const { role, email, personaId, outletId, outletCode } = req.body;

  let user: User | undefined;

  if (email) {
    user = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase().trim());
  }

  if (!user && personaId) {
    const personaMap: Record<string, string> = {
      MAIN_ADMIN: 'mainadmin@cetkr.ac.in',
      SUB_ADMIN_MC: 'subadmin.mc@cetkr.ac.in',
      SUB_ADMIN_CAFE: 'subadmin.cafe@cetkr.ac.in',
      SUB_ADMIN_KIOSK: 'subadmin.kiosk@cetkr.ac.in',
      STAFF_MC: 'staff.mc@cetkr.ac.in',
      STAFF_CAFE: 'staff.cafe@cetkr.ac.in',
      STUDENT: 'student@cetkr.ac.in',
    };
    const mappedEmail = personaMap[personaId];
    if (mappedEmail) {
      user = db.users.find((u) => u.email.toLowerCase() === mappedEmail.toLowerCase());
    }
  }

  if (!user && role) {
    if (role === 'MAIN_ADMIN' || role === 'ADMIN') {
      user = db.users.find((u) => u.email.toLowerCase() === 'mainadmin@cetkr.ac.in') ||
             db.users.find((u) => u.email.toLowerCase() === 'admin@demo.local') ||
             db.users.find((u) => u.role === 'MAIN_ADMIN');
    } else if (role === 'SUB_ADMIN' || role === 'OUTLET_ADMIN') {
      if (outletCode === 'CF' || outletId === 'can_coffee') {
        user = db.users.find((u) => u.email.toLowerCase() === 'subadmin.cafe@cetkr.ac.in') ||
               db.users.find((u) => u.role === 'SUB_ADMIN' && u.canteenId === 'can_coffee');
      } else if (outletCode === 'KS' || outletId === 'can_juice') {
        user = db.users.find((u) => u.email.toLowerCase() === 'subadmin.kiosk@cetkr.ac.in') ||
               db.users.find((u) => u.role === 'SUB_ADMIN' && u.canteenId === 'can_juice');
      } else {
        user = db.users.find((u) => u.email.toLowerCase() === 'subadmin.mc@cetkr.ac.in') ||
               db.users.find((u) => u.email.toLowerCase() === 'mainadmin@demo.local') ||
               db.users.find((u) => u.role === 'SUB_ADMIN');
      }
    } else if (role === 'STAFF') {
      if (outletCode === 'CF' || outletId === 'can_coffee') {
        user = db.users.find((u) => u.email.toLowerCase() === 'staff.cafe@cetkr.ac.in') ||
               db.users.find((u) => u.role === 'STAFF' && u.canteenId === 'can_coffee');
      } else {
        user = db.users.find((u) => u.email.toLowerCase() === 'staff.mc@cetkr.ac.in') ||
               db.users.find((u) => u.email.toLowerCase() === 'staff.main1@demo.local') ||
               db.users.find((u) => u.role === 'STAFF');
      }
    } else if (role === 'STUDENT') {
      user = db.users.find((u) => u.email.toLowerCase() === 'student@cetkr.ac.in') ||
             db.users.find((u) => u.email.toLowerCase() === 'student@college.edu') ||
             db.users.find((u) => u.role === 'STUDENT');
    }
  }

  if (!user) {
    return res.status(404).json({ success: false, code: 'USER_NOT_FOUND', message: 'Demo persona user not found.' });
  }

  const { rawSessionToken } = await createServerSession(user.id, req);
  setSessionCookie(res, rawSessionToken);

  const demoProfile = db.studentProfiles.find((sp) => sp.userId === user.id);
  const jwtToken = generateJwtToken(buildUserTenantPayload(user, demoProfile));

  return res.json({
    success: true,
    sessionToken: rawSessionToken,
    token: jwtToken,
    user: safeUser(user),
  });
});

// POST /api/auth/firebase-login
authRouter.post('/firebase-login', async (req: Request, res: Response) => {
  const { firebaseUid, email, name, emailVerified } = req.body;

  if (!email || typeof email !== 'string' || !email.trim()) {
    return res.status(400).json({
      success: false,
      code: 'EMAIL_REQUIRED',
      message: 'Email address is required for Firebase login.',
    });
  }

  const normalizedEmail = email.toLowerCase().trim();
  const isAdminUser = normalizedEmail === 'adarshmk199@gmail.com' || normalizedEmail.includes('mainadmin');

  let user = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);
  const now = new Date().toISOString();

  if (!user) {
    // Determine single college
    const college = db.findCollegeByEmail(normalizedEmail) || db.colleges[0] || { id: 'col_cetkr', name: 'College of Engineering Trikaripur' };
    const defaultCanteen = db.canteens.find((c) => c.collegeId === college.id) || db.canteens[0];

    const newUserId = firebaseUid || `usr_fb_${Date.now()}_${generateSecureToken(4)}`;
    const role: UserRole = isAdminUser ? 'MAIN_ADMIN' : 'STUDENT';
    const scopeType = isAdminUser ? 'COLLEGE_ADMIN' : 'STUDENT';

    user = {
      id: newUserId,
      email: normalizedEmail,
      name: name?.trim() || (isAdminUser ? 'College Administrator' : normalizedEmail.split('@')[0]),
      role,
      scopeType,
      collegeId: college.id,
      canteenId: defaultCanteen?.id || 'can_main',
      foodOutletId: null,
      allowedColleges: [college.id],
      allowedCanteens: db.canteens.filter((c) => c.collegeId === college.id).map((c) => c.id),
      emailVerified: emailVerified !== false,
      isActive: true,
      lastLoginAt: now,
      createdAt: now,
      updatedAt: now,
    };

    db.users.push(user);

    if (role === 'STUDENT') {
      db.studentProfiles.push({
        id: `sp_fb_${Date.now()}`,
        userId: user.id,
        studentNumber: `CETKR-${Date.now().toString().slice(-4)}`,
        department: 'Computer Science',
        year: '1st Year',
        phoneNumber: '',
        createdAt: now,
        updatedAt: now,
      });
    }

    db.auditLogs.push({
      id: `log_${Date.now()}_${generateSecureToken(4)}`,
      collegeId: college.id,
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'FIREBASE_AUTH_SIGNUP',
      entity: 'USER',
      entityId: user.id,
      details: `User registered via Firebase Google Sign-In with role ${user.role}`,
      timestamp: now,
    });
  } else {
    // Existing user
    user.lastLoginAt = now;
    user.updatedAt = now;
    if (isAdminUser && user.role !== 'MAIN_ADMIN') {
      user.role = 'MAIN_ADMIN';
      user.scopeType = 'COLLEGE_ADMIN';
    }
    if (emailVerified) {
      user.emailVerified = true;
    }
  }


  const { rawSessionToken } = await createServerSession(user.id, req);
  setSessionCookie(res, rawSessionToken);

  const profile = db.studentProfiles.find((sp) => sp.userId === user.id);
  const jwtToken = generateJwtToken(buildUserTenantPayload(user, profile));

  return res.json({
    success: true,
    sessionToken: rawSessionToken,
    token: jwtToken,
    user: safeUser(user),
  });
});

