import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';

export const ADMIN_COOKIE_NAME = 'otp_admin_session';

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getAdminPassword(): string {
  return (process.env.ADMIN_PASSWORD || 'admin1234').trim();
}

function getSigningSecret(): string {
  return (
    process.env.WORKER_SECRET?.trim() ||
    process.env.OTP_API_KEY?.trim() ||
    getAdminPassword()
  );
}

export function createAdminToken(): string {
  const payload = `admin:${Date.now()}`;
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('hex');
  return `${payload}.${sig}`;
}

export function verifyAdminToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload.startsWith('admin:')) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('hex');

  if (!safeCompare(sig, expectedSig)) return false;

  const issuedAt = Number(payload.split(':')[1]);
  if (!Number.isFinite(issuedAt)) return false;
  // Session valid for 7 days
  const maxAgeMs = 7 * 24 * 60 * 60 * 1000;
  return Date.now() - issuedAt < maxAgeMs;
}

export function verifyAdminPassword(password: string): boolean {
  return safeCompare(password.trim(), getAdminPassword());
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifyAdminToken(token);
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

export async function isAuthorizedForOtpApi(req: NextRequest): Promise<boolean> {
  if (hasValidApiKey(req)) return true;
  return isAdminAuthenticated();
}
