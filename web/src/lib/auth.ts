import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';

export const SESSION_COOKIE_NAME = 'otp_user_session';
// Keep alias for backward compatibility
export const ADMIN_COOKIE_NAME = SESSION_COOKIE_NAME;

export type UserRole = 'admin' | 'user';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role?: UserRole;
  loginAt?: number;
}

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getSigningSecret(): string {
  return (
    process.env.WORKER_SECRET?.trim() ||
    process.env.OTP_API_KEY?.trim() ||
    process.env.ADMIN_PASSWORD?.trim() ||
    'whatsapp-otp-session-secret'
  );
}

export function createSessionToken(user: SessionUser): string {
  const payload = Buffer.from(
    JSON.stringify({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role || 'user',
      iat: Date.now(),
    })
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');

  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionUser | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');

  if (!safeCompare(sig, expectedSig)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      id?: string;
      name?: string;
      email?: string;
      role?: UserRole;
      iat?: number;
    };
    if (!decoded.id || !decoded.email || !decoded.iat) return null;
    const maxAgeMs = 7 * 24 * 60 * 60 * 1000;
    if (Date.now() - decoded.iat > maxAgeMs) return null;

    return {
      id: decoded.id,
      name: decoded.name || decoded.email.split('@')[0],
      email: decoded.email,
      role: decoded.role === 'admin' ? 'admin' : 'user',
      loginAt: decoded.iat,
    };
  } catch {
    return null;
  }
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const user = await getCurrentUser();
  return user !== null;
}

export function hasValidApiKey(req: NextRequest): boolean {
  const configuredKey = process.env.OTP_API_KEY?.trim();
  if (!configuredKey) return false;

  const provided =
    req.headers.get('x-api-key')?.trim() ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() ||
    '';

  if (!provided) return false;
  return safeCompare(provided, configuredKey);
}

export function createMobileToken(user: SessionUser): string {
  const payload = Buffer.from(
    JSON.stringify({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role || 'user',
      scope: 'mobile_worker',
      iat: Date.now(),
    })
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`mob:${payload}`)
    .digest('base64url');

  return `mob.${payload}.${sig}`;
}

export function verifyMobileToken(token: string | undefined): SessionUser | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'mob') return null;
  const [, payload, sig] = parts;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`mob:${payload}`)
    .digest('base64url');

  if (!safeCompare(sig, expectedSig)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      id?: string;
      name?: string;
      email?: string;
      role?: UserRole;
      scope?: string;
      iat?: number;
    };
    if (!decoded.id || !decoded.email || !decoded.iat || decoded.scope !== 'mobile_worker') {
      return null;
    }
    const maxAgeMs = 90 * 24 * 60 * 60 * 1000; // 90-day persistent mobile server token
    if (Date.now() - decoded.iat > maxAgeMs) return null;

    return {
      id: decoded.id,
      name: decoded.name || decoded.email.split('@')[0],
      email: decoded.email,
      role: decoded.role === 'admin' ? 'admin' : 'user',
      loginAt: decoded.iat,
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(req: NextRequest): string {
  return req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() || '';
}

export async function isAuthorizedForOtpApi(req: NextRequest): Promise<boolean> {
  if (hasValidApiKey(req)) return true;
  return isAdminAuthenticated();
}
