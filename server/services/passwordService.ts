import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { db } from '../database/db';
import { PasswordResetToken, User } from '../types';

export function validatePasswordPolicy(password: string): { valid: boolean; message?: string } {
  if (!password || typeof password !== 'string') {
    return { valid: false, message: 'Password is required.' };
  }
  if (password.length < 8) {
    return { valid: false, message: 'Password must be at least 8 characters long.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, message: 'Password must contain at least one uppercase letter (A-Z).' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, message: 'Password must contain at least one lowercase letter (a-z).' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, message: 'Password must contain at least one number (0-9).' };
  }
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(password)) {
    return { valid: false, message: 'Password must contain at least one special character (e.g. !@#$%^&*).' };
  }
  return { valid: true };
}

export function hashPassword(password: string): string {
  const salt = bcrypt.genSaltSync(10);
  return bcrypt.hashSync(password, salt);
}

export function verifyPassword(password: string, hash: string): boolean {
  try {
    return bcrypt.compareSync(password, hash);
  } catch {
    return false;
  }
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateRawToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Creates an activation / setup token for newly invited admin/staff
 * Expiry: 24 hours
 */
export function createSetupToken(userId: string): { rawToken: string; tokenRecord: PasswordResetToken } {
  const rawToken = generateRawToken();
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

  // Invalidate any previous unused SETUP tokens for this user
  for (const existing of db.passwordResetTokens) {
    if (existing.userId === userId && existing.type === 'SETUP' && !existing.usedAt) {
      existing.usedAt = now.toISOString();
    }
  }

  const tokenRecord: PasswordResetToken = {
    id: `tok_setup_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    userId,
    tokenHash,
    type: 'SETUP',
    expiresAt,
    usedAt: null,
    createdAt: now.toISOString(),
  };

  db.passwordResetTokens.push(tokenRecord);
  return { rawToken, tokenRecord };
}

/**
 * Creates a password reset token for forgot-password flow
 * Expiry: 1 hour
 */
export function createPasswordResetToken(userId: string): { rawToken: string; tokenRecord: PasswordResetToken } {
  const rawToken = generateRawToken();
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();

  // Invalidate any previous unused RESET tokens for this user
  for (const existing of db.passwordResetTokens) {
    if (existing.userId === userId && existing.type === 'RESET' && !existing.usedAt) {
      existing.usedAt = now.toISOString();
    }
  }

  const tokenRecord: PasswordResetToken = {
    id: `tok_reset_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    userId,
    tokenHash,
    type: 'RESET',
    expiresAt,
    usedAt: null,
    createdAt: now.toISOString(),
  };

  db.passwordResetTokens.push(tokenRecord);
  return { rawToken, tokenRecord };
}

/**
 * Validates a raw token for activation or password reset
 */
export function validateToken(
  rawToken: string,
  expectedType?: 'SETUP' | 'RESET'
): { valid: boolean; reason?: string; token?: PasswordResetToken; user?: User } {
  if (!rawToken || typeof rawToken !== 'string') {
    return { valid: false, reason: 'Token parameter is required.' };
  }

  const hashed = hashToken(rawToken);
  const tokenRecord = db.passwordResetTokens.find((t) => t.tokenHash === hashed);

  if (!tokenRecord) {
    return { valid: false, reason: 'Invalid or unrecognized token.' };
  }

  if (expectedType && tokenRecord.type !== expectedType) {
    return { valid: false, reason: `This link cannot be used for this action.` };
  }

  if (tokenRecord.usedAt) {
    return { valid: false, reason: 'This security token has already been used.' };
  }

  const now = new Date().getTime();
  const expiry = new Date(tokenRecord.expiresAt).getTime();
  if (now > expiry) {
    return { valid: false, reason: 'This security link has expired.' };
  }

  const user = db.users.find((u) => u.id === tokenRecord.userId);
  if (!user) {
    return { valid: false, reason: 'Associated user account was not found.' };
  }

  return { valid: true, token: tokenRecord, user };
}
