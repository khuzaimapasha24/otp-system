import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { getDbPool } from './db';

export type LogCategory = 'AUTH' | 'OTP' | 'API_KEY' | 'WHATSAPP';

export interface ActivityLogEntry {
  id: string;
  category: LogCategory;
  actor: string;
  target: string;
  action: string;
  status: 'SUCCESS' | 'FAILED';
  code: string;
  detail?: string;
  ip?: string;
  device?: string;
  createdAt: string;
  expiresAt: Date;
}

export type OtpLogEntry = ActivityLogEntry;

const LOCAL_LOGS_FILE = path.resolve(process.cwd(), '.local-logs.json');
const MAX_LOCAL_LOGS = 200;

export function maskPhone(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '—';
  if (digits.length <= 6) return `+${digits}`;
  return `+${digits.slice(0, 4)}****${digits.slice(-3)}`;
}

export function extractRequestMeta(req?: NextRequest): { ip: string; device: string } {
  if (!req) return { ip: '—', device: '—' };

  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const realIp = req.headers.get('x-real-ip')?.trim();
  const rawIp = forwarded || realIp || 'local';
  const ip = rawIp === '::1' ? '127.0.0.1' : rawIp;

  const ua = req.headers.get('user-agent') || '';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
    ? 'Chrome'
    : /Firefox\//i.test(ua)
    ? 'Firefox'
    : /Safari\//i.test(ua) && !/Chrome/i.test(ua)
    ? 'Safari'
    : /curl/i.test(ua)
    ? 'cURL'
    : /node|undici/i.test(ua)
    ? 'Node.js'
    : /python/i.test(ua)
    ? 'Python'
    : /dart|flutter/i.test(ua)
    ? 'Flutter'
    : 'API Client';

  const os = /Windows/i.test(ua)
    ? 'Windows'
    : /Mac OS/i.test(ua)
    ? 'macOS'
    : /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad/i.test(ua)
    ? 'iOS'
    : /Linux/i.test(ua)
    ? 'Linux'
    : '';

  return { ip, device: os ? `${browser} · ${os}` : browser };
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(1, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

async function readLocalLogs(): Promise<ActivityLogEntry[]> {
  try {
    const raw = await fs.readFile(LOCAL_LOGS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeLocalLogs(logs: ActivityLogEntry[]): Promise<void> {
  await fs.writeFile(LOCAL_LOGS_FILE, JSON.stringify(logs.slice(0, MAX_LOCAL_LOGS), null, 2), 'utf8');
}

export async function addActivityLog(input: {
  ownerId?: string;
  category: LogCategory;
  actor: string;
  target?: string;
  action: string;
  status: 'SUCCESS' | 'FAILED';
  code: string;
  detail?: string;
  req?: NextRequest;
}): Promise<void> {
  const now = new Date();
  const meta = extractRequestMeta(input.req);

  const entry: ActivityLogEntry = {
    id: crypto.randomUUID(),
    category: input.category,
    actor: input.actor.slice(0, 80),
    target: (input.target || '—').slice(0, 80),
    action: input.action.slice(0, 40),
    status: input.status,
    code: input.code.slice(0, 40),
    detail: input.detail?.slice(0, 220),
    ip: meta.ip,
    device: meta.device,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
  };

  try {
    const pool = await getDbPool();
    if (pool) {
      await pool.query('DELETE FROM activity_logs WHERE expires_at < NOW()');
      await pool.query(
        `INSERT INTO activity_logs (
          id, owner_id, category, actor, target, action, status, code,
          detail, ip, device, created_at, expires_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          entry.id,
          input.ownerId || null,
          entry.category,
          entry.actor,
          entry.target,
          entry.action,
          entry.status,
          entry.code,
          entry.detail || null,
          entry.ip || null,
          entry.device || null,
          entry.createdAt,
          entry.expiresAt,
        ]
      );
      return;
    }
    const existing = await readLocalLogs();
    existing.unshift(entry);
    await writeLocalLogs(existing);
  } catch {
    // Never interrupt primary request flow if audit logging fails
  }
}

export async function addOtpLog(input: {
  ownerId?: string;
  projectName: string;
  phone: string;
  purpose: string;
  action: 'SEND' | 'VERIFY';
  status: 'SUCCESS' | 'FAILED';
  code: string;
  detail?: string;
  req?: NextRequest;
}): Promise<void> {
  await addActivityLog({
    ownerId: input.ownerId,
    category: 'OTP',
    actor: input.projectName,
    target: maskPhone(input.phone),
    action: input.action === 'SEND' ? 'OTP_SEND' : 'OTP_VERIFY',
    status: input.status,
    code: input.code,
    detail: input.detail ? `${input.purpose} · ${input.detail}` : `Purpose: ${input.purpose}`,
    req: input.req,
  });
}

export interface PaginatedActivityLogs {
  logs: ActivityLogEntry[];
  pagination: {
    page: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
    hasPrev: boolean;
    hasNext: boolean;
  };
}

function mapDbRowToLog(row: Record<string, unknown>): ActivityLogEntry {
  return {
    id: String(row.id),
    category: (row.category || 'OTP') as LogCategory,
    actor: String(row.actor || 'System'),
    target: String(row.target || '—'),
    action: String(row.action || ''),
    status: (row.status === 'FAILED' ? 'FAILED' : 'SUCCESS') as 'SUCCESS' | 'FAILED',
    code: String(row.code || ''),
    detail: row.detail ? String(row.detail) : undefined,
    ip: row.ip ? String(row.ip) : undefined,
    device: row.device ? String(row.device) : undefined,
    createdAt: new Date(String(row.created_at)).toISOString(),
    expiresAt: new Date(String(row.expires_at)),
  };
}

export async function getPaginatedActivityLogs(options?: {
  page?: number;
  pageSize?: number;
  category?: string;
}): Promise<PaginatedActivityLogs> {
  const pageSize = Math.min(100, Math.max(1, Math.floor(Number(options?.pageSize) || 10)));
  const requestedPage = Math.max(1, Math.floor(Number(options?.page) || 1));
  const category = options?.category && options.category !== 'ALL' ? options.category : null;

  const pool = await getDbPool();
  if (pool) {
    const countRes = category
      ? await pool.query(`SELECT COUNT(*)::int AS total FROM activity_logs WHERE category = $1`, [
          category,
        ])
      : await pool.query(`SELECT COUNT(*)::int AS total FROM activity_logs`);

    const totalCount = Number(countRes.rows[0]?.total || 0);
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const page = Math.min(requestedPage, totalPages);
    const offset = (page - 1) * pageSize;

    const { rows } = category
      ? await pool.query(
          `SELECT * FROM activity_logs WHERE category = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
          [category, pageSize, offset]
        )
      : await pool.query(
          `SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
          [pageSize, offset]
        );

    return {
      logs: rows.map((row) => mapDbRowToLog(row)),
      pagination: {
        page,
        pageSize,
        totalCount,
        totalPages,
        hasPrev: page > 1,
        hasNext: page < totalPages,
      },
    };
  }

  const all = await readLocalLogs();
  const filtered = category ? all.filter((l) => l.category === category) : all;
  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const offset = (page - 1) * pageSize;

  return {
    logs: filtered.slice(offset, offset + pageSize),
    pagination: {
      page,
      pageSize,
      totalCount,
      totalPages,
      hasPrev: page > 1,
      hasNext: page < totalPages,
    },
  };
}

export async function getRecentActivityLogs(options?: {
  limit?: number;
  category?: string;
}): Promise<ActivityLogEntry[]> {
  const { logs } = await getPaginatedActivityLogs({
    page: 1,
    pageSize: options?.limit || 80,
    category: options?.category,
  });
  return logs;
}

export async function deleteActivityLog(id: string): Promise<boolean> {
  const pool = await getDbPool();
  if (pool) {
    const res = await pool.query('DELETE FROM activity_logs WHERE id = $1', [id]);
    return (res.rowCount ?? 0) > 0;
  }

  const all = await readLocalLogs();
  const next = all.filter((l) => l.id !== id);
  if (next.length === all.length) return false;
  await writeLocalLogs(next);
  return true;
}

export async function clearAllActivityLogs(category?: string): Promise<number> {
  const targetCategory = category && category !== 'ALL' ? category : null;
  const pool = await getDbPool();
  if (pool) {
    const res = targetCategory
      ? await pool.query('DELETE FROM activity_logs WHERE category = $1', [targetCategory])
      : await pool.query('DELETE FROM activity_logs');
    return res.rowCount ?? 0;
  }

  const all = await readLocalLogs();
  if (!targetCategory) {
    await writeLocalLogs([]);
    return all.length;
  }
  const remaining = all.filter((l) => l.category !== targetCategory);
  await writeLocalLogs(remaining);
  return all.length - remaining.length;
}
