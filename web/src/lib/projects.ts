import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { getMongoDb } from './mongodb';

export interface ProjectApiKey {
  id: string;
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

export function extractApiKey(req: NextRequest): string {
  return (
    req.headers.get('x-api-key')?.trim() ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() ||
    ''
  );
}

export async function createProjectApiKey(input: {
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

  const db = await getMongoDb();
  if (db) {
    await db.collection<ProjectApiKey>('api_keys').insertOne(doc);
  } else {
    memProjects.unshift(doc);
  }

  return { project: toPublic(doc), rawKey };
}

export async function listProjectApiKeys(): Promise<PublicProjectApiKey[]> {
  const db = await getMongoDb();
  if (db) {
    const docs = await db
      .collection<ProjectApiKey>('api_keys')
      .find({})
      .sort({ createdAt: -1 })
      .toArray();
    return docs.map(toPublic);
  }

  return memProjects.map(toPublic);
}

export async function toggleProjectApiKey(id: string, active: boolean): Promise<boolean> {
  const db = await getMongoDb();
  if (db) {
    const res = await db
      .collection<ProjectApiKey>('api_keys')
      .updateOne({ id }, { $set: { active } });
    return res.matchedCount > 0;
  }

  const found = memProjects.find((p) => p.id === id);
  if (!found) return false;
  found.active = active;
  return true;
}

export async function deleteProjectApiKey(id: string): Promise<boolean> {
  const db = await getMongoDb();
  if (db) {
    const res = await db.collection<ProjectApiKey>('api_keys').deleteOne({ id });
    return res.deletedCount > 0;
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

  // 1. Check env fallback master key (OTP_API_KEY)
  const envKey = process.env.OTP_API_KEY?.trim();
  if (envKey) {
    const a = Buffer.from(rawKey);
    const b = Buffer.from(envKey);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return {
        id: 'env-master-key',
        name: 'Default Master Key',
        brandName: process.env.APP_NAME || 'OTP Verification',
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

  // 2. Check MongoDB / Memory project keys
  const keyHash = hashApiKey(rawKey);
  const db = await getMongoDb();
  if (db) {
    const doc = await db.collection<ProjectApiKey>('api_keys').findOne({ keyHash });
    if (!doc || !doc.active) return null;
    return toPublic(doc);
  }

  const found = memProjects.find((p) => p.keyHash === keyHash && p.active);
  return found ? toPublic(found) : null;
}

export async function recordProjectUsage(projectId: string): Promise<void> {
  if (!projectId || projectId === 'env-master-key' || projectId === 'admin-dashboard') return;

  const db = await getMongoDb();
  if (db) {
    await db.collection<ProjectApiKey>('api_keys').updateOne(
      { id: projectId },
      { $inc: { usageCount: 1 }, $set: { lastUsedAt: new Date() } }
    );
    return;
  }

  const found = memProjects.find((p) => p.id === projectId);
  if (found) {
    found.usageCount += 1;
    found.lastUsedAt = new Date();
  }
}
