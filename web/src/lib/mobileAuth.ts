import { NextRequest, NextResponse } from 'next/server';
import { Pool } from 'pg';
import { extractBearerToken, verifyMobileToken } from './auth';
import { getDbPool } from './db';
import { getUserById, PublicUser } from './users';

export type MobileAuthResult =
  | { ok: true; user: PublicUser; pool: Pool }
  | { ok: false; response: NextResponse };

/**
 * Verifies a Bearer mobile worker token and confirms the user still exists in PostgreSQL
 * with their latest role (admin/user). Every /api/mobile/* route uses this so tenant
 * isolation is enforced strictly server-side.
 */
export async function requireMobileUser(req: NextRequest): Promise<MobileAuthResult> {
  const rawToken = extractBearerToken(req);
  const decoded = verifyMobileToken(rawToken);
  if (!decoded) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: 'Invalid or expired mobile session. Please sign in again.' },
        { status: 401 }
      ),
    };
  }

  const [dbUser, pool] = await Promise.all([getUserById(decoded.id), getDbPool()]);
  if (!dbUser) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: 'Account no longer exists. Please sign in again.' },
        { status: 401 }
      ),
    };
  }

  if (!pool) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: 'Database is not configured on the server.' },
        { status: 503 }
      ),
    };
  }

  return { ok: true, user: dbUser, pool };
}
