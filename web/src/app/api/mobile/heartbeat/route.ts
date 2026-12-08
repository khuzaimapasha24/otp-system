import { NextRequest, NextResponse } from 'next/server';
import { requireMobileUser } from '@/lib/mobileAuth';

export const dynamic = 'force-dynamic';

const LEASE_TTL_SECONDS = 30;

/**
 * Per-user Leader Election + Heartbeat + WhatsApp Session State Sync.
 * Each user gets their own isolated lease (lease_key = user.id) and their own
 * wa_worker_state row (id = user.id), so thousands of users can run their phones
 * simultaneously with zero cross-user interference!
 */
export async function POST(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (!auth.ok) return auth.response;

  const userId = auth.user.id;
  const pool = auth.pool;

  try {
    const body = (await req.json()) as {
      nodeId?: string;
      nodeName?: string;
      platform?: string;
      otpSentCount?: number;
      releaseLease?: boolean;
      sessionSnapshot?: {
        status?: string;
        connected?: boolean;
        qrDataUrl?: string | null;
        pairingCode?: string | null;
        pairingPhone?: string | null;
        user?: Record<string, unknown> | null;
        lastError?: string | null;
        queueLength?: number;
      } | null;
    };

    const nodeId = String(body.nodeId || `mob-${userId.slice(0, 8)}`).slice(0, 64);
    const nodeName = String(body.nodeName || 'Android Phone').slice(0, 64);
    const platform = String(body.platform || 'android').slice(0, 64);
    const otpSentCount = Math.max(0, Number(body.otpSentCount || 0));

    // Graceful release when user explicitly clicks Stop Worker
    if (body.releaseLease) {
      await pool.query(
        `DELETE FROM wa_worker_lease WHERE lease_key = $1 AND holder_id = $2`,
        [userId, nodeId]
      );
      await pool.query(
        `UPDATE wa_worker_nodes SET role = 'STOPPED', last_seen_at = NOW() WHERE node_id = $1 AND owner_id = $2`,
        [nodeId, userId]
      );
      return NextResponse.json({ ok: true, isLeader: false, role: 'STOPPED' });
    }

    // Atomic per-user leader election (lease_key = userId)
    const { rows: leaseRows } = await pool.query(
      `INSERT INTO wa_worker_lease (lease_key, holder_id, holder_name, device_info, acquired_at, expires_at)
       VALUES ($1, $2, $3, $4, NOW(), NOW() + ($5 || ' seconds')::interval)
       ON CONFLICT (lease_key) DO UPDATE SET
         holder_id = CASE
           WHEN wa_worker_lease.holder_id = EXCLUDED.holder_id
             OR wa_worker_lease.expires_at < NOW()
           THEN EXCLUDED.holder_id
           ELSE wa_worker_lease.holder_id
         END,
         holder_name = CASE
           WHEN wa_worker_lease.holder_id = EXCLUDED.holder_id
             OR wa_worker_lease.expires_at < NOW()
           THEN EXCLUDED.holder_name
           ELSE wa_worker_lease.holder_name
         END,
         device_info = CASE
           WHEN wa_worker_lease.holder_id = EXCLUDED.holder_id
             OR wa_worker_lease.expires_at < NOW()
           THEN EXCLUDED.device_info
           ELSE wa_worker_lease.device_info
         END,
         acquired_at = CASE
           WHEN wa_worker_lease.holder_id = EXCLUDED.holder_id
           THEN wa_worker_lease.acquired_at
           WHEN wa_worker_lease.expires_at < NOW()
           THEN NOW()
           ELSE wa_worker_lease.acquired_at
         END,
         expires_at = CASE
           WHEN wa_worker_lease.holder_id = EXCLUDED.holder_id
             OR wa_worker_lease.expires_at < NOW()
           THEN NOW() + ($5 || ' seconds')::interval
           ELSE wa_worker_lease.expires_at
         END
       RETURNING holder_id, holder_name`,
      [userId, nodeId, nodeName, platform, String(LEASE_TTL_SECONDS)]
    );

    const lease = leaseRows[0];
    const isLeader = lease?.holder_id === nodeId;
    const role = isLeader ? 'ACTIVE' : 'STANDBY';
    const leaderName = String(lease?.holder_name || nodeName);

    // Upsert this user's own worker node row
    const { rows: nodeUpsert } = await pool.query(
      `INSERT INTO wa_worker_nodes (node_id, owner_id, node_name, role, platform, last_seen_at, otp_sent_count)
       VALUES ($1, $2, $3, $4, $5, NOW(), $6)
       ON CONFLICT (node_id) DO UPDATE SET
         owner_id = EXCLUDED.owner_id,
         node_name = EXCLUDED.node_name,
         role = EXCLUDED.role,
         platform = EXCLUDED.platform,
         last_seen_at = NOW(),
         otp_sent_count = GREATEST(wa_worker_nodes.otp_sent_count, EXCLUDED.otp_sent_count)
       RETURNING otp_sent_count`,
      [nodeId, userId, nodeName, role, platform, otpSentCount]
    );
    const savedOtpSentCount = Number(nodeUpsert[0]?.otp_sent_count || otpSentCount);

    // List ONLY this user's own online devices
    const { rows: onlineRows } = await pool.query(
      `SELECT node_id, node_name, role, platform, last_seen_at, otp_sent_count
       FROM wa_worker_nodes
       WHERE owner_id = $1
         AND last_seen_at > NOW() - INTERVAL '45 seconds'
         AND role <> 'STOPPED'
       ORDER BY (role = 'ACTIVE') DESC, last_seen_at DESC`,
      [userId]
    );

    // If this phone is the ACTIVE leader for this user, sync ONLY this user's wa_worker_state row
    if (isLeader) {
      const snap = body.sessionSnapshot;
      if (snap) {
        await pool.query(
          `INSERT INTO wa_worker_state (
             id, status, connected, qr_data_url, pairing_code, pairing_phone, user_json, storage_mode, last_error, queue_length, heartbeat_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'mobile-cloud', $8, $9, NOW())
           ON CONFLICT (id) DO UPDATE SET
             status = EXCLUDED.status,
             connected = EXCLUDED.connected,
             qr_data_url = EXCLUDED.qr_data_url,
             pairing_code = EXCLUDED.pairing_code,
             pairing_phone = EXCLUDED.pairing_phone,
             user_json = EXCLUDED.user_json,
             storage_mode = 'mobile-cloud',
             last_error = EXCLUDED.last_error,
             queue_length = EXCLUDED.queue_length,
             heartbeat_at = NOW()`,
          [
            userId,
            String(snap.status || 'INITIALIZING'),
            Boolean(snap.connected),
            snap.qrDataUrl || null,
            snap.connected ? null : (snap.pairingCode || null),
            snap.connected ? null : (snap.pairingPhone || null),
            snap.user ? JSON.stringify(snap.user) : null,
            snap.lastError || null,
            Number(snap.queueLength || 0),
          ]
        );
        const waPhone =
          snap.connected && snap.user && typeof snap.user.phone === 'string'
            ? snap.user.phone.replace(/\D/g, '')
            : '';
        if (waPhone.length >= 10) {
          await pool
            .query(`UPDATE users SET phone = $1 WHERE id = $2 AND (phone IS NULL OR phone = '')`, [
              waPhone,
              userId,
            ])
            .catch(() => {});
        }
      } else {
        // Still keep heartbeat fresh for this user even before first snapshot
        await pool.query(
          `INSERT INTO wa_worker_state (id, status, connected, storage_mode, heartbeat_at)
           VALUES ($1, 'INITIALIZING', FALSE, 'mobile-cloud', NOW())
           ON CONFLICT (id) DO UPDATE SET heartbeat_at = NOW()`,
          [userId]
        );
      }
    }

    return NextResponse.json({
      ok: true,
      isLeader,
      role,
      leaderName,
      savedOtpSentCount,
      onlineNodes: onlineRows.map((r) => ({
        nodeId: String(r.node_id),
        nodeName: String(r.node_name),
        role: String(r.role),
        platform: String(r.platform || ''),
        otpSentCount: Number(r.otp_sent_count || 0),
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Heartbeat failed.' },
      { status: 500 }
    );
  }
}
