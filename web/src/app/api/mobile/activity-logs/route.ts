import { NextRequest, NextResponse } from 'next/server';
import { requireMobileUser } from '@/lib/mobileAuth';

export const dynamic = 'force-dynamic';

/**
 * Role-scoped Activity Logs for the Mobile App.
 * - admin: sees all system logs (matching the Web Portal).
 * - user: sees ONLY their own logs (owner_id = user.id, their own API keys, or their own account/WhatsApp session).
 */
export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (!auth.ok) return auth.response;

  const user = auth.user;
  const pool = auth.pool;

  const rawCat = String(req.nextUrl.searchParams.get('category') || 'ALL').trim().toUpperCase();
  const validCategories = ['OTP', 'WHATSAPP', 'AUTH', 'API_KEY'];
  const cat = validCategories.includes(rawCat) ? rawCat : null;
  const limit = Math.min(100, Math.max(10, Number(req.nextUrl.searchParams.get('limit') || 60)));

  try {
    let rows;

    if (user.role === 'admin') {
      const res = cat
        ? await pool.query(
            `SELECT id, category, actor, target, action, status, code, detail, created_at
             FROM activity_logs
             WHERE category = $1
             ORDER BY created_at DESC
             LIMIT $2`,
            [cat, limit]
          )
        : await pool.query(
            `SELECT id, category, actor, target, action, status, code, detail, created_at
             FROM activity_logs
             ORDER BY created_at DESC
             LIMIT $1`,
            [limit]
          );
      rows = res.rows;
    } else {
      // Strictly isolate regular users: ONLY rows owned by this user or their own API keys/email/session
      const keyRes = await pool.query('SELECT name FROM api_keys WHERE owner_id = $1', [user.id]);
      const ownedProjectNames = keyRes.rows.map((r) => String(r.name));
      const emailSuffix = `(${user.email})`;

      const res = cat
        ? await pool.query(
            `SELECT id, category, actor, target, action, status, code, detail, created_at
             FROM activity_logs
             WHERE category = $1
               AND (
                 owner_id = $2
                 OR actor = ANY($3::text[])
                 OR actor LIKE '%' || $4
                 OR target LIKE '%' || $2 || '%'
               )
             ORDER BY created_at DESC
             LIMIT $5`,
            [cat, user.id, ownedProjectNames, emailSuffix, limit]
          )
        : await pool.query(
            `SELECT id, category, actor, target, action, status, code, detail, created_at
             FROM activity_logs
             WHERE owner_id = $1
                OR actor = ANY($2::text[])
                OR actor LIKE '%' || $3
                OR target LIKE '%' || $1 || '%'
             ORDER BY created_at DESC
             LIMIT $4`,
            [user.id, ownedProjectNames, emailSuffix, limit]
          );
      rows = res.rows;
    }

    return NextResponse.json({
      ok: true,
      role: user.role,
      logs: rows.map((r) => ({
        id: String(r.id),
        category: String(r.category || 'OTP'),
        actor: String(r.actor || ''),
        target: String(r.target || ''),
        action: String(r.action || ''),
        status: String(r.status || 'SUCCESS'),
        code: String(r.code || ''),
        detail: r.detail ? String(r.detail) : '',
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed loading logs.', logs: [] },
      { status: 500 }
    );
  }
}
