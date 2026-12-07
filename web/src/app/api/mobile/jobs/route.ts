import { NextRequest, NextResponse } from 'next/server';
import { requireMobileUser } from '@/lib/mobileAuth';

export const dynamic = 'force-dynamic';

/**
 * Strictly tenant-isolated job polling & completion.
 * A mobile worker can ONLY claim and complete wa_jobs whose payload->>'sessionId' === authenticated user.id.
 */
export async function POST(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (!auth.ok) return auth.response;

  const userId = auth.user.id;
  const pool = auth.pool;

  try {
    const body = (await req.json()) as {
      action?: 'poll' | 'complete';
      jobId?: string;
      ok?: boolean;
      httpStatus?: number;
      result?: unknown;
      errorMessage?: string;
    };

    if (body.action === 'complete') {
      const jobId = String(body.jobId || '').trim();
      if (!jobId) {
        return NextResponse.json({ ok: false, error: 'jobId is required.' }, { status: 400 });
      }
      if (body.ok) {
        await pool.query(
          `UPDATE wa_jobs
           SET status = 'DONE',
               http_status = $3,
               result = $4::jsonb,
               error_message = NULL,
               completed_at = NOW()
           WHERE id = $1
             AND payload->>'sessionId' = $2`,
          [jobId, userId, Number(body.httpStatus || 200), JSON.stringify(body.result ?? { ok: true })]
        );
      } else {
        await pool.query(
          `UPDATE wa_jobs
           SET status = 'FAILED',
               http_status = $3,
               error_message = $4,
               completed_at = NOW()
           WHERE id = $1
             AND payload->>'sessionId' = $2`,
          [
            jobId,
            userId,
            Number(body.httpStatus || 500),
            String(body.errorMessage || 'Failed to execute job.'),
          ]
        );
      }
      return NextResponse.json({ ok: true });
    }

    // Default: poll up to 5 pending jobs strictly scoped to this userId
    const { rows } = await pool.query(
      `UPDATE wa_jobs
       SET status = 'PROCESSING'
       WHERE id IN (
         SELECT id
         FROM wa_jobs
         WHERE status = 'PENDING'
           AND payload->>'sessionId' = $1
           AND created_at > NOW() - INTERVAL '60 seconds'
         ORDER BY created_at ASC
         FOR UPDATE SKIP LOCKED
         LIMIT 5
       )
       RETURNING id, type, payload`,
      [userId]
    );

    // Keep user's heartbeat fresh on every poll
    await pool.query(
      `UPDATE wa_worker_state SET heartbeat_at = NOW() WHERE id = $1`,
      [userId]
    ).catch(() => {});

    return NextResponse.json({ ok: true, jobs: rows });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Job operation failed.' },
      { status: 500 }
    );
  }
}
