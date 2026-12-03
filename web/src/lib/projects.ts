import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { getDbPool } from './db';

export interface ProjectApiKey {
  id: string;
  ownerId: string | null;
  ownerName?: string | null;
  ownerEmail?: string | null;
  name: string;
  brandName: string;
  keyPrefix: string;
  keyHash: string;
  active: boolean;
  otpLength: number;
  expiryMinutes: number;
  messageTemplate: string;
  allowedOrigins: string[];
  usageCount: number;
  lastUsedAt: Date | null;
  createdAt: Date;
}

export type PublicProjectApiKey = Omit<ProjectApiKey, 'keyHash'>;

declare global {
  // eslint-disable-next-line no-var
  var _memProjects: ProjectApiKey[] | undefined;
}

const memProjects = global._memProjects ?? [];
global._memProjects = memProjects;

function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey.trim()).digest('hex');
}

function toPublic(p: ProjectApiKey): PublicProjectApiKey {
  return {
    id: p.id,
    ownerId: p.ownerId,
    ownerName: p.ownerName ?? null,
    ownerEmail: p.ownerEmail ?? null,
    name: p.name,
    brandName: p.brandName,
    keyPrefix: p.keyPrefix,
    active: p.active,
    otpLength: p.otpLength,
    expiryMinutes: p.expiryMinutes,
    messageTemplate: p.messageTemplate,
    allowedOrigins: p.allowedOrigins,
    usageCount: p.usageCount,
    lastUsedAt: p.lastUsedAt,
    createdAt: p.createdAt,
  };
}

function mapRow(row: Record<string, unknown>): PublicProjectApiKey {
  return {
    id: String(row.id),
    ownerId: row.owner_id ? String(row.owner_id) : null,
    ownerName: row.owner_name ? String(row.owner_name) : null,
    ownerEmail: row.owner_email ? String(row.owner_email) : null,
    name: String(row.name),
    brandName: String(row.brand_name),
    keyPrefix: String(row.key_prefix),
    active: Boolean(row.active),
    otpLength: Number(row.otp_length || 6),
    expiryMinutes: Number(row.expiry_minutes || 5),
    messageTemplate: String(row.message_template || ''),
    allowedOrigins: Array.isArray(row.allowed_origins) ? (row.allowed_origins as string[]) : [],
    usageCount: Number(row.usage_count || 0),
    lastUsedAt: row.last_used_at ? new Date(String(row.last_used_at)) : null,
    createdAt: new Date(String(row.created_at)),
  };
}

export function extractApiKey(req: NextRequest): string {
  return (
    req.headers.get('x-api-key')?.trim() ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() ||
    ''
  );
}

export async function createProjectApiKey(input: {
  ownerId: string;
  name: string;
  brandName?: string;
  otpLength?: number;
  expiryMinutes?: number;
  messageTemplate?: string;
  allowedOrigins?: string[];
}): Promise<{ project: PublicProjectApiKey; rawKey: string }> {
  const cleanName = input.name.trim().slice(0, 50);
  if (!cleanName) {
    throw new Error('Project name is required.');
  }

  const rawKey = `otp_live_${crypto.randomBytes(24).toString('hex')}`;
  const keyPrefix = `${rawKey.slice(0, 15)}...${rawKey.slice(-4)}`;
  const keyHash = hashApiKey(rawKey);
  const otpLength = input.otpLength === 4 ? 4 : 6;
  const expiryMinutes = Math.min(30, Math.max(1, Number(input.expiryMinutes || 5)));
  const brandName = (input.brandName?.trim() || cleanName).slice(0, 40);
  const messageTemplate = (input.messageTemplate || '').trim().slice(0, 500);
  const allowedOrigins = (input.allowedOrigins || [])
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .slice(0, 10);

  const doc: ProjectApiKey = {
    id: crypto.randomUUID(),
    ownerId: input.ownerId,
    name: cleanName,
    brandName,
    keyPrefix,
    keyHash,
    active: true,
    otpLength,
    expiryMinutes,
    messageTemplate,
    allowedOrigins,
    usageCount: 0,
    lastUsedAt: null,
    createdAt: new Date(),
  };

  const pool = await getDbPool();
  if (pool) {
    await pool.query(
      `INSERT INTO api_keys (
        id, owner_id, name, brand_name, key_prefix, key_hash, active,
        otp_length, expiry_minutes, message_template, allowed_origins,
        usage_count, last_used_at, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14)`,
      [
        doc.id,
        doc.ownerId,
        doc.name,
        doc.brandName,
        doc.keyPrefix,
        doc.keyHash,
        doc.active,
        doc.otpLength,
        doc.expiryMinutes,
        doc.messageTemplate,
        JSON.stringify(doc.allowedOrigins),
        doc.usageCount,
        doc.lastUsedAt,
        doc.createdAt,
      ]
    );
  } else {
    memProjects.unshift(doc);
  }

  return { project: toPublic(doc), rawKey };
}

export async function listProjectApiKeys(options?: {
  ownerId?: string;
}): Promise<PublicProjectApiKey[]> {
  const pool = await getDbPool();
  if (pool) {
    const { rows } = options?.ownerId
      ? await pool.query(
          `SELECT k.*, u.name AS owner_name, u.email AS owner_email
           FROM api_keys k
           LEFT JOIN users u ON u.id = k.owner_id
           WHERE k.owner_id = $1
           ORDER BY k.created_at DESC`,
          [options.ownerId]
        )
      : await pool.query(
          `SELECT k.*, u.name AS owner_name, u.email AS owner_email
           FROM api_keys k
           LEFT JOIN users u ON u.id = k.owner_id
           ORDER BY k.created_at DESC`
        );
    return rows.map(mapRow);
  }

  const filtered = options?.ownerId
    ? memProjects.filter((p) => p.ownerId === options.ownerId)
    : memProjects;
  return filtered.map(toPublic);
}

export async function getProjectById(id: string): Promise<PublicProjectApiKey | null> {
  const pool = await getDbPool();
  if (pool) {
    const { rows } = await pool.query('SELECT * FROM api_keys WHERE id = $1 LIMIT 1', [id]);
    return rows[0] ? mapRow(rows[0]) : null;
  }
  const found = memProjects.find((p) => p.id === id);
  return found ? toPublic(found) : null;
}

export async function toggleProjectApiKey(id: string, active: boolean): Promise<boolean> {
  const pool = await getDbPool();
  if (pool) {
    const res = await pool.query('UPDATE api_keys SET active = $1 WHERE id = $2', [active, id]);
    return (res.rowCount ?? 0) > 0;
  }

  const found = memProjects.find((p) => p.id === id);
  if (!found) return false;
  found.active = active;
  return true;
}

export async function deleteProjectApiKey(id: string): Promise<boolean> {
  const pool = await getDbPool();
  if (pool) {
    const res = await pool.query('DELETE FROM api_keys WHERE id = $1', [id]);
    return (res.rowCount ?? 0) > 0;
  }

  const idx = memProjects.findIndex((p) => p.id === id);
  if (idx === -1) return false;
  memProjects.splice(idx, 1);
  return true;
}

export async function resolveProjectByApiKey(
  rawKey: string
): Promise<PublicProjectApiKey | null> {
  if (!rawKey) return null;

  const envKey = process.env.OTP_API_KEY?.trim();
  if (envKey) {
    const a = Buffer.from(rawKey);
    const b = Buffer.from(envKey);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return {
        id: 'env-master-key',
        ownerId: null,
        name: 'Default Master Key',
        brandName: process.env.APP_NAME || 'Verification',
        keyPrefix: 'env:OTP_API_KEY',
        active: true,
        otpLength: 6,
        expiryMinutes: Math.max(1, Number(process.env.OTP_EXPIRY_MINUTES || 5)),
        messageTemplate: '',
        allowedOrigins: [],
        usageCount: 0,
        lastUsedAt: null,
        createdAt: new Date(0),
      };
    }
  }

  const keyHash = hashApiKey(rawKey);
  const pool = await getDbPool();
  if (pool) {
    const { rows } = await pool.query(
      'SELECT * FROM api_keys WHERE key_hash = $1 AND active = TRUE LIMIT 1',
      [keyHash]
    );
    return rows[0] ? mapRow(rows[0]) : null;
  }

  const found = memProjects.find((p) => p.keyHash === keyHash && p.active);
  return found ? toPublic(found) : null;
}

export async function recordProjectUsage(projectId: string): Promise<void> {
  if (!projectId || projectId === 'env-master-key' || projectId === 'admin-dashboard') return;

  const pool = await getDbPool();
  if (pool) {
    await pool.query(
      'UPDATE api_keys SET usage_count = usage_count + 1, last_used_at = NOW() WHERE id = $1',
      [projectId]
    );
    return;
  }

  const found = memProjects.find((p) => p.id === projectId);
  if (found) {
    found.usageCount += 1;
    found.lastUsedAt = new Date();
  }
}
