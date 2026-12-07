import { NextRequest, NextResponse } from 'next/server';
import { requireMobileUser } from '@/lib/mobileAuth';

export const dynamic = 'force-dynamic';

/**
 * Strictly tenant-isolated Baileys WhatsApp auth store over HTTPS.
 * Users can ONLY read, write, or clear rows where session_id === authenticated user.id.
 */
export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (!auth.ok) return auth.response;

  const sessionId = auth.user.id;
  const idsParam = req.nextUrl.searchParams.get('ids');
  const singleId = req.nextUrl.searchParams.get('id');

  try {
    if (singleId) {
      const { rows } = await auth.pool.query(
        'SELECT id, data FROM wa_auth WHERE session_id = $1 AND id = $2 LIMIT 1',
        [sessionId, singleId]
      );
      return NextResponse.json({
        ok: true,
        data: rows[0]?.data ?? null,
      });
    }

    if (idsParam) {
      const ids = idsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 200);
      if (ids.length === 0) {
        return NextResponse.json({ ok: true, items: {} });
      }
      const { rows } = await auth.pool.query(
        'SELECT id, data FROM wa_auth WHERE session_id = $1 AND id = ANY($2::text[])',
        [sessionId, ids]
      );
      const items: Record<string, string> = {};
      for (const r of rows) {
        items[String(r.id)] = String(r.data);
      }
      return NextResponse.json({ ok: true, items });
    }

    return NextResponse.json({ ok: false, error: 'Missing id or ids parameter.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed reading auth state.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (!auth.ok) return auth.response;

  const sessionId = auth.user.id;
  try {
    const body = (await req.json()) as {
      action?: 'get' | 'set';
      ids?: string[];
      upserts?: Array<{ id: string; data: string }>;
      deletes?: string[];
    };

    // Support POST action="get" so large batches of key IDs don't hit URL query length limits
    if (body.action === 'get') {
      const ids = Array.isArray(body.ids) ? body.ids.map(String).filter(Boolean).slice(0, 500) : [];
      if (ids.length === 0) return NextResponse.json({ ok: true, items: {} });
      const { rows } = await auth.pool.query(
        'SELECT id, data FROM wa_auth WHERE session_id = $1 AND id = ANY($2::text[])',
        [sessionId, ids]
      );
      const items: Record<string, string> = {};
      for (const r of rows) {
        items[String(r.id)] = String(r.data);
      }
      return NextResponse.json({ ok: true, items });
    }

    const upserts = Array.isArray(body.upserts) ? body.upserts : [];
    const deletes = Array.isArray(body.deletes) ? body.deletes.map(String).filter(Boolean) : [];

    if (upserts.length > 0) {
      const ids = upserts.map((u) => String(u.id));
      const payloads = upserts.map((u) => String(u.data));
      await auth.pool.query(
        `INSERT INTO wa_auth (session_id, id, data, updated_at)
         SELECT $1, u.id, u.data, NOW()
         FROM UNNEST($2::text[], $3::text[]) AS u(id, data)
         ON CONFLICT (session_id, id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
        [sessionId, ids, payloads]
      );
    }

    if (deletes.length > 0) {
      await auth.pool.query(
        'DELETE FROM wa_auth WHERE session_id = $1 AND id = ANY($2::text[])',
        [sessionId, deletes]
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed saving auth state.' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (!auth.ok) return auth.response;

  try {
    await auth.pool.query('DELETE FROM wa_auth WHERE session_id = $1', [auth.user.id]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed clearing auth state.' },
      { status: 500 }
    );
  }
}
