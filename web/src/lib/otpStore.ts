import crypto from 'node:crypto';
import { getMongoDb } from './mongodb';

export interface OtpRecord {
  requestId: string;
  phone: string;
  purpose: string;
  projectId: string;
  otpHash: string;
  salt: string;
  otpLength: number;
  attempts: number;
  createdAt: Date;
  expiresAt: Date;
}

interface MemoryRateEntry {
  phone: string;
  createdAt: number;
  expiresAt: number;
}

// In-memory fallback for local development when MONGODB_URI is not configured
declare global {
  // eslint-disable-next-line no-var
  var _memOtps: Map<string, OtpRecord> | undefined;
  // eslint-disable-next-line no-var
  var _memRateLogs: MemoryRateEntry[] | undefined;
}

const memOtps = global._memOtps ?? new Map<string, OtpRecord>();
const memRateLogs = global._memRateLogs ?? [];
global._memOtps = memOtps;
global._memRateLogs = memRateLogs;

export const OTP_EXPIRY_MINUTES = Math.max(1, Number(process.env.OTP_EXPIRY_MINUTES || 5));
export const OTP_COOLDOWN_SECONDS = Math.max(15, Number(process.env.OTP_COOLDOWN_SECONDS || 60));
export const OTP_MAX_DAILY_PER_PHONE = Math.max(1, Number(process.env.OTP_MAX_DAILY_PER_PHONE || 5));
export const OTP_MAX_ATTEMPTS = 5;

export function normalizePhone(raw: string): string {
  let digits = String(raw || '').replace(/\D/g, '');
  // Auto-normalize Pakistani local mobile format (03XXXXXXXXX -> 923XXXXXXXXX)
  if (digits.length === 11 && digits.startsWith('03')) {
    digits = `92${digits.slice(1)}`;
  }
  return digits;
}

export function normalizePurpose(raw?: string): string {
  const cleaned = String(raw || 'verification')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
  return cleaned || 'verification';
}

export function isValidPhone(digits: string): boolean {
  return /^\d{10,15}$/.test(digits);
}

export function generateOtpCode(length = 6): string {
  const safeLen = length === 4 ? 4 : 6;
  const min = 10 ** (safeLen - 1);
  const max = 10 ** safeLen;
  return String(crypto.randomInt(min, max));
}

function hashOtp(otp: string, salt: string): string {
  return crypto
    .createHash('sha256')
    .update(`${salt}:${otp}`)
    .digest('hex');
}

function memKey(phone: string, purpose: string): string {
  return `${phone}:${purpose}`;
}

export function createVerificationToken(payload: {
  phone: string;
  purpose: string;
  projectId: string;
}): string {
  const secret =
    process.env.WORKER_SECRET?.trim() ||
    process.env.OTP_API_KEY?.trim() ||
    process.env.ADMIN_PASSWORD?.trim() ||
    'otp-verify-secret';

  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 900, // valid for 15 minutes
    })
  ).toString('base64url');

  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export async function checkRateLimit(phone: string): Promise<{
  allowed: boolean;
  error?: string;
  retryAfterSeconds?: number;
}> {
  const now = Date.now();
  const cooldownCutoff = new Date(now - OTP_COOLDOWN_SECONDS * 1000);
  const dailyCutoff = new Date(now - 24 * 60 * 60 * 1000);
  const db = await getMongoDb();

  if (db) {
    const rateCol = db.collection('otp_rate_limits');
    const recent = await rateCol
      .find({ phone, createdAt: { $gte: dailyCutoff } })
      .sort({ createdAt: -1 })
      .toArray();

    if (recent.length >= OTP_MAX_DAILY_PER_PHONE) {
      return {
        allowed: false,
        error: `Daily limit of ${OTP_MAX_DAILY_PER_PHONE} OTPs per 24 hours has been reached for this number.`,
        retryAfterSeconds: 3600,
      };
    }

    if (recent[0] && new Date(recent[0].createdAt) > cooldownCutoff) {
      const elapsedSec = Math.floor((now - new Date(recent[0].createdAt).getTime()) / 1000);
      const retryAfterSeconds = Math.max(1, OTP_COOLDOWN_SECONDS - elapsedSec);
      return {
        allowed: false,
        error: `Please wait ${retryAfterSeconds} seconds before requesting another OTP.`,
        retryAfterSeconds,
      };
    }

    return { allowed: true };
  }

  // In-memory fallback
  const active = memRateLogs.filter((r) => r.phone === phone && r.createdAt >= dailyCutoff.getTime());
  if (active.length >= OTP_MAX_DAILY_PER_PHONE) {
    return {
      allowed: false,
      error: `Daily limit of ${OTP_MAX_DAILY_PER_PHONE} OTPs per 24 hours has been reached for this number.`,
      retryAfterSeconds: 3600,
    };
  }
  const latest = active.sort((a, b) => b.createdAt - a.createdAt)[0];
  if (latest && latest.createdAt > cooldownCutoff.getTime()) {
    const elapsedSec = Math.floor((now - latest.createdAt) / 1000);
    const retryAfterSeconds = Math.max(1, OTP_COOLDOWN_SECONDS - elapsedSec);
    return {
      allowed: false,
      error: `Please wait ${retryAfterSeconds} seconds before requesting another OTP.`,
      retryAfterSeconds,
    };
  }

  return { allowed: true };
}

export async function saveOtp(input: {
  phone: string;
  otp: string;
  purpose: string;
  projectId: string;
  expiryMinutes?: number;
}): Promise<{ requestId: string; rateLogId?: unknown; expiresInSeconds: number }> {
  const now = new Date();
  const expMins = Math.min(30, Math.max(1, input.expiryMinutes || OTP_EXPIRY_MINUTES));
  const expiresAt = new Date(now.getTime() + expMins * 60 * 1000);
  const salt = crypto.randomBytes(16).toString('hex');
  const otpHash = hashOtp(input.otp, salt);
  const requestId = `req_${crypto.randomBytes(10).toString('hex')}`;

  const record: OtpRecord = {
    requestId,
    phone: input.phone,
    purpose: input.purpose,
    projectId: input.projectId,
    otpHash,
    salt,
    otpLength: input.otp.length,
    attempts: 0,
    createdAt: now,
    expiresAt,
  };

  const db = await getMongoDb();
  if (db) {
    await db.collection('otps').deleteMany({ phone: input.phone, purpose: input.purpose });
    await db.collection('otps').insertOne(record);
    const inserted = await db.collection('otp_rate_limits').insertOne({
      phone: input.phone,
      createdAt: now,
      expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
    });
    return {
      requestId,
      rateLogId: inserted.insertedId,
      expiresInSeconds: expMins * 60,
    };
  }

  memOtps.set(memKey(input.phone, input.purpose), record);
  const entry: MemoryRateEntry = {
    phone: input.phone,
    createdAt: now.getTime(),
    expiresAt: now.getTime() + 24 * 60 * 60 * 1000,
  };
  memRateLogs.push(entry);
  return {
    requestId,
    rateLogId: entry,
    expiresInSeconds: expMins * 60,
  };
}

export async function rollbackOtp(
  phone: string,
  purpose: string,
  rateLogId?: unknown
): Promise<void> {
  const db = await getMongoDb();
  if (db) {
    await db.collection('otps').deleteMany({ phone, purpose });
    if (rateLogId) {
      await db.collection('otp_rate_limits').deleteOne({ _id: rateLogId as never });
    }
    return;
  }

  memOtps.delete(memKey(phone, purpose));
  if (rateLogId) {
    const idx = memRateLogs.indexOf(rateLogId as MemoryRateEntry);
    if (idx !== -1) memRateLogs.splice(idx, 1);
  }
}

export async function verifyOtpCode(input: {
  phone: string;
  otpInput: string;
  purpose: string;
  requestId?: string;
}): Promise<{
  verified: boolean;
  code: string;
  error?: string;
  remainingAttempts?: number;
  projectId?: string;
}> {
  const cleanOtp = String(input.otpInput || '').trim();
  if (!/^\d{4,8}$/.test(cleanOtp)) {
    return {
      verified: false,
      code: 'OTP_FORMAT_INVALID',
      error: 'OTP must be a numeric code (4 to 8 digits).',
    };
  }

  const now = new Date();
  const db = await getMongoDb();

  if (db) {
    const col = db.collection<OtpRecord>('otps');
    const query: Record<string, unknown> = { phone: input.phone, purpose: input.purpose };
    if (input.requestId) query.requestId = input.requestId;

    const record = await col.findOne(query);
    if (!record) {
      return {
        verified: false,
        code: 'OTP_NOT_FOUND',
        error: 'No active OTP found for this phone number. Request a new code.',
      };
    }

    if (new Date(record.expiresAt) < now) {
      await col.deleteMany({ phone: input.phone, purpose: input.purpose });
      return {
        verified: false,
        code: 'OTP_EXPIRED',
        error: 'This OTP has expired. Please request a new code.',
      };
    }

    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      await col.deleteMany({ phone: input.phone, purpose: input.purpose });
      return {
        verified: false,
        code: 'MAX_ATTEMPTS_EXCEEDED',
        error: 'Maximum verification attempts exceeded. Please request a new code.',
      };
    }

    const candidateHash = hashOtp(cleanOtp, record.salt);
    const match = crypto.timingSafeEqual(
      Buffer.from(candidateHash),
      Buffer.from(record.otpHash)
    );

    if (!match) {
      const nextAttempts = record.attempts + 1;
      if (nextAttempts >= OTP_MAX_ATTEMPTS) {
        await col.deleteMany({ phone: input.phone, purpose: input.purpose });
        return {
          verified: false,
          code: 'MAX_ATTEMPTS_EXCEEDED',
          error: 'Invalid OTP. Maximum attempts reached — please request a new code.',
          remainingAttempts: 0,
        };
      }
      await col.updateOne(
        { requestId: record.requestId },
        { $set: { attempts: nextAttempts } }
      );
      const remaining = OTP_MAX_ATTEMPTS - nextAttempts;
      return {
        verified: false,
        code: 'OTP_INVALID',
        error: `Invalid OTP. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} remaining.`,
        remainingAttempts: remaining,
      };
    }

    await col.deleteMany({ phone: input.phone, purpose: input.purpose });
    return { verified: true, code: 'OTP_VERIFIED', projectId: record.projectId };
  }

  // In-memory fallback
  const key = memKey(input.phone, input.purpose);
  const record = memOtps.get(key);
  if (!record || (input.requestId && record.requestId !== input.requestId)) {
    return {
      verified: false,
      code: 'OTP_NOT_FOUND',
      error: 'No active OTP found for this phone number. Request a new code.',
    };
  }

  if (record.expiresAt < now) {
    memOtps.delete(key);
    return {
      verified: false,
      code: 'OTP_EXPIRED',
      error: 'This OTP has expired. Please request a new code.',
    };
  }

  const candidateHash = hashOtp(cleanOtp, record.salt);
  const match = crypto.timingSafeEqual(
    Buffer.from(candidateHash),
    Buffer.from(record.otpHash)
  );

  if (!match) {
    record.attempts += 1;
    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      memOtps.delete(key);
      return {
        verified: false,
        code: 'MAX_ATTEMPTS_EXCEEDED',
        error: 'Invalid OTP. Maximum attempts reached — please request a new code.',
        remainingAttempts: 0,
      };
    }
    const remaining = OTP_MAX_ATTEMPTS - record.attempts;
    return {
      verified: false,
      code: 'OTP_INVALID',
      error: `Invalid OTP. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} remaining.`,
      remainingAttempts: remaining,
    };
  }

  memOtps.delete(key);
  return { verified: true, code: 'OTP_VERIFIED', projectId: record.projectId };
}
