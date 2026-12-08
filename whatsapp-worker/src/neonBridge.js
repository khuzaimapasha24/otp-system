import { getPgPool } from './postgresAuthState.js';
import { waPool } from './whatsapp.js';

let stopped = false;
let pollTimer = null;
let heartbeatTimer = null;
let cleanupTimer = null;
let unsubscribeState = null;
let isPolling = false;
let pollStartedAt = 0;
let isPushingState = false;
let pushStartedAt = 0;
let pendingStatePush = false;
let activePool = null;

async function ensureBridgeTables(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS wa_worker_state (
      id TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'INITIALIZING',
      connected BOOLEAN NOT NULL DEFAULT FALSE,
      qr_data_url TEXT,
      user_json JSONB,
      storage_mode TEXT,
      last_error TEXT,
      queue_length INT NOT NULL DEFAULT 0,
      heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS wa_jobs (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      status TEXT NOT NULL DEFAULT 'PENDING',
      result JSONB,
      http_status INT NOT NULL DEFAULT 200,
      error_message TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      completed_at TIMESTAMPTZ
    );

    CREATE INDEX IF NOT EXISTS idx_wa_jobs_pending
      ON wa_jobs (created_at)
      WHERE status = 'PENDING';
  `);
}

async function upsertSessionState(pool, s) {
  await pool.query(
    `INSERT INTO wa_worker_state (
       id, status, connected, qr_data_url, user_json, storage_mode, last_error, queue_length, heartbeat_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
     ON CONFLICT (id) DO UPDATE SET
       status = EXCLUDED.status,
       connected = EXCLUDED.connected,
       qr_data_url = EXCLUDED.qr_data_url,
       user_json = EXCLUDED.user_json,
       storage_mode = EXCLUDED.storage_mode,
       last_error = EXCLUDED.last_error,
       queue_length = EXCLUDED.queue_length,
       heartbeat_at = NOW()`,
    [
      s.sessionId || 'default',
      s.status,
      Boolean(s.connected),
      s.qrDataUrl || null,
      s.user ? JSON.stringify(s.user) : null,
      s.storageMode || 'neon-postgres',
      s.lastError || null,
      Number(s.queueLength || 0),
    ]
  );
}

async function pushAllStates(pool, singleSnapshot) {
  if (stopped) return;
  if (isPushingState) {
    if (Date.now() - pushStartedAt < 20000) {
      pendingStatePush = true;
      return;
    }
    console.warn('[BRIDGE] Previous state push stalled >20s; resetting lock.');
  }
  isPushingState = true;
  pushStartedAt = Date.now();
  try {
    // Always maintain a '__worker__' heartbeat row so web knows the worker is online
    await pool.query(
      `INSERT INTO wa_worker_state (
         id, status, connected, qr_data_url, user_json, storage_mode, last_error, queue_length, heartbeat_at
       )
       VALUES ('__worker__', 'ONLINE', TRUE, NULL, NULL, 'neon-postgres', NULL, 0, NOW())
       ON CONFLICT (id) DO UPDATE SET
         status = 'ONLINE',
         connected = TRUE,
         heartbeat_at = NOW()`
    );

    if (singleSnapshot) {
      await upsertSessionState(pool, singleSnapshot);
    } else {
      const snapshots = waPool.getAllStatuses();
      for (const s of snapshots) {
        await upsertSessionState(pool, s);
      }
    }
  } catch (err) {
    console.warn('[BRIDGE] State sync warning:', err.message);
  } finally {
    isPushingState = false;
    if (pendingStatePush && !stopped) {
      pendingStatePush = false;
      setImmediate(() => pushAllStates(pool));
    }
  }
}

async function executeJob(pool, job) {
  const payload =
    typeof job.payload === 'string' ? JSON.parse(job.payload || '{}') : (job.payload || {});
  const sessionId = String(payload.sessionId || 'default');

  try {
    let result = { ok: true };

    if (job.type === 'SEND') {
      const { phone, message } = payload;
      if (!phone || !message || typeof message !== 'string') {
        throw Object.assign(new Error('Both phone and message are required.'), { statusCode: 400 });
      }
      if (message.length > 1000) {
        throw Object.assign(new Error('Message cannot exceed 1,000 characters.'), { statusCode: 400 });
      }
      const sendRes = await waPool.enqueueSend(sessionId, phone, message);
      result = { ok: true, ...sendRes };
    } else if (job.type === 'LOGOUT') {
      await waPool.logout(sessionId);
      result = { ok: true, message: 'WhatsApp session disconnected. Preparing a new QR code.' };
    } else if (job.type === 'RECONNECT') {
      await waPool.reconnect(sessionId);
      result = { ok: true, message: 'Reconnecting WhatsApp session...' };
    } else if (job.type === 'PAIR_CODE') {
      const pairRes = await waPool.requestPairingCode(sessionId, payload.phone);
      result = { ok: true, ...pairRes };
    } else if (job.type === 'STATUS') {
      const status = waPool.getStatus(sessionId);
      await upsertSessionState(pool, status);
      result = status;
    } else {
      throw Object.assign(new Error(`Unsupported job type: ${job.type}`), { statusCode: 400 });
    }

    await pool.query(
      `UPDATE wa_jobs
       SET status = 'DONE',
           http_status = 200,
           result = $2::jsonb,
           error_message = NULL,
           completed_at = NOW()
       WHERE id = $1`,
      [job.id, JSON.stringify(result)]
    );
  } catch (err) {
    const statusCode = Number(err?.statusCode) || 500;
    const message = err?.message || 'Failed to execute WhatsApp worker job.';
    await pool.query(
      `UPDATE wa_jobs
       SET status = 'FAILED',
           http_status = $2,
           error_message = $3,
           completed_at = NOW()
       WHERE id = $1`,
      [job.id, statusCode, message]
    );
  }
}

async function pollJobs(pool) {
  if (stopped) return;
  if (isPolling) {
    if (Date.now() - pollStartedAt < 20000) return;
    console.warn('[BRIDGE] Previous job poll stalled >20s; resetting lock.');
  }
  isPolling = true;
  pollStartedAt = Date.now();
  try {
    const { rows } = await pool.query(`
      UPDATE wa_jobs
      SET status = 'PROCESSING'
      WHERE id IN (
        SELECT id
        FROM wa_jobs
        WHERE status = 'PENDING'
          AND created_at > NOW() - INTERVAL '60 seconds'
        ORDER BY created_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 5
      )
      RETURNING id, type, payload
    `);

    if (rows.length > 0) {
      await Promise.allSettled(rows.map((job) => executeJob(pool, job)));
      await pushAllStates(pool);
    }
  } catch (err) {
    console.warn('[BRIDGE] Job poll warning:', err.message);
  } finally {
    isPolling = false;
  }
}

export async function startNeonBridge() {
  const pool = await getPgPool();
  if (!pool) {
    console.log('[BRIDGE] DATABASE_URL not set; running in HTTP-only mode.');
    return false;
  }

  stopped = false;
  activePool = pool;
  await ensureBridgeTables(pool);
  await pushAllStates(pool);

  unsubscribeState = waPool.onStateChange((snapshot) => {
    pushAllStates(pool, snapshot);
  });

  const pollIntervalMs = Math.max(250, Number(process.env.BRIDGE_POLL_INTERVAL_MS || 500));

  pollTimer = setInterval(() => {
    pollJobs(pool);
  }, pollIntervalMs);

  heartbeatTimer = setInterval(() => {
    pushAllStates(pool);
  }, 10000);

  cleanupTimer = setInterval(() => {
    pool
      .query(`DELETE FROM wa_jobs WHERE created_at < NOW() - INTERVAL '1 hour'`)
      .catch(() => {});
  }, 5 * 60 * 1000);

  console.log(`[BRIDGE] Direct Neon PostgreSQL bridge active (poll=${pollIntervalMs}ms).`);
  return true;
}

export async function forceHeartbeat() {
  if (stopped || !activePool) return false;
  await pushAllStates(activePool);
  return true;
}

export function stopNeonBridge() {
  stopped = true;
  activePool = null;
  if (unsubscribeState) {
    unsubscribeState();
    unsubscribeState = null;
  }
  if (pollTimer) clearInterval(pollTimer);
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (cleanupTimer) clearInterval(cleanupTimer);
  pollTimer = null;
  heartbeatTimer = null;
  cleanupTimer = null;
}
