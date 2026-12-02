import crypto from 'node:crypto';
import { getMongoDb } from './mongodb';

export interface OtpLogEntry {
  id: string;
  projectName: string;
  phoneMasked: string;
  purpose: string;
  action: 'SEND' | 'VERIFY';
  status: 'SUCCESS' | 'FAILED';
  code: string;
  detail?: string;
  createdAt: Date;
  expiresAt: Date;
}

declare global {
  // eslint-disable-next-line no-var
  var _memOtpLogs: OtpLogEntry[] | undefined;
}

const memLogs = global._memOtpLogs ?? [];
global._memOtpLogs = memLogs;

export function maskPhone(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length <= 6) return `+${digits}`;
  return `+${digits.slice(0, 4)}****${digits.slice(-3)}`;
}

export async function addOtpLog(input: {
  projectName: string;
  phone: string;
  purpose: string;
  action: 'SEND' | 'VERIFY';
  status: 'SUCCESS' | 'FAILED';
  code: string;
  detail?: string;
}): Promise<void> {
  const now = new Date();
  const entry: OtpLogEntry = {
    id: crypto.randomUUID(),
    projectName: input.projectName,
    phoneMasked: maskPhone(input.phone),
    purpose: input.purpose,
    action: input.action,
    status: input.status,
    code: input.code,
    detail: input.detail?.slice(0, 160),
    createdAt: now,
    // Keep logs for 7 days automatically
    expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
  };

  try {
    const db = await getMongoDb();
    if (db) {
      await db.collection<OtpLogEntry>('otp_logs').insertOne(entry);
      return;
    }
    memLogs.unshift(entry);
    if (memLogs.length > 100) memLogs.length = 100;
  } catch {
    // Never block OTP flow if logging fails
  }
}

export async function getRecentOtpLogs(limit = 30): Promise<OtpLogEntry[]> {
  const db = await getMongoDb();
  if (db) {
    return db
      .collection<OtpLogEntry>('otp_logs')
      .find({})
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();
  }
  return memLogs.slice(0, limit);
}
