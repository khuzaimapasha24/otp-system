import crypto from 'node:crypto';
import { getDbPool } from './db';

const WORKER_HEARTBEAT_TTL_SECONDS = 120;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getBridgeWorkerOnline(sessionId?: string): Promise<{
  pool: NonNullable<Awaited<ReturnType<typeof getDbPool>>>;
  isFresh: boolean;
} | null> {
  const idsToCheck =
    sessionId && sessionId !== 'default'
      ? [sessionId, '__worker__', 'primary']
      : ['__worker__', 'primary'];

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const pool = await getDbPool();
      if (!pool) return null;

      const { rows } = await pool.query(
        `SELECT EXTRACT(EPOCH FROM (NOW() - heartbeat_at)) AS age_seconds
         FROM wa_worker_state
         WHERE id = ANY($1::text[])
         ORDER BY (id = $2) DESC, heartbeat_at DESC
         LIMIT 1`,
        [idsToCheck, sessionId || '__worker__']
      );

      if (!rows[0]) return null;
      const ageSeconds = Number(rows[0].age_seconds ?? 9999);
      return { pool, isFresh: ageSeconds <= WORKER_HEARTBEAT_TTL_SECONDS };
    } catch (err) {
      if (attempt === 0) {
        await sleep(250);
        continue;
      }
      throw err;
    }
  }
  return null;
}

async function getBridgeSessionState(
  pool: NonNullable<Awaited<ReturnType<typeof getDbPool>>>,
  sessionId: string
) {
  const { rows } = await pool.query(
    `SELECT
       id,
       status,
       connected,
       qr_data_url,
       pairing_code,
       pairing_phone,
       user_json,
       storage_mode,
       last_error,
       queue_length,
       heartbeat_at
     FROM wa_worker_state
     WHERE id = $1
     LIMIT 1`,
    [sessionId]
  );

  if (!rows[0]) return null;
  const row = rows[0];
  const isConnected = Boolean(row.connected);
  return {
    sessionId: String(row.id),
    status: String(row.status || 'DISCONNECTED'),
    connected: isConnected,
    qrDataUrl: row.status === 'WAITING_QR' ? (row.qr_data_url || null) : null,
    pairingCode: !isConnected && row.pairing_code ? String(row.pairing_code) : null,
    pairingPhone: !isConnected && row.pairing_phone ? String(row.pairing_phone) : null,
    user: row.user_json || null,
    storageMode: row.storage_mode || 'neon-postgres',
    lastError: row.last_error || null,
    queueLength: Number(row.queue_length || 0),
    timestamp: row.heartbeat_at ? new Date(row.heartbeat_at).toISOString() : new Date().toISOString(),
  };
}

function extractSessionId(path: string, body?: unknown): string {
  const bodySid =
    body && typeof body === 'object' && 'sessionId' in body
      ? String((body as { sessionId?: string }).sessionId || '')
      : '';
  if (bodySid) return bodySid;

  const qIdx = path.indexOf('?');
  if (qIdx !== -1) {
    const params = new URLSearchParams(path.slice(qIdx + 1));
    const qSid = params.get('sessionId');
    if (qSid) return qSid;
  }
  return 'default';
}

async function callViaNeonBridge<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; timeoutMs?: number }
): Promise<{ handled: boolean; ok: boolean; status: number; data: T & { error?: string } }> {
  const basePath = path.split('?')[0];
  const sessionId = extractSessionId(path, options.body);

  // Admin /sessions view works as long as PostgreSQL is available (shows every user's live/offline phone state)
  if (basePath === '/sessions' && (options.method || 'GET') === 'GET') {
    const pool = await getDbPool().catch(() => null);
    if (!pool) {
      return {
        handled: false,
        ok: false,
        status: 503,
        data: { error: 'Database unavailable.' } as T & { error?: string },
      };
    }
    const { rows } = await pool.query(
      `SELECT id, status, connected, qr_data_url, user_json, storage_mode, last_error, queue_length, heartbeat_at,
              EXTRACT(EPOCH FROM (NOW() - heartbeat_at)) AS age_seconds
       FROM wa_worker_state
       WHERE id NOT IN ('__worker__', 'primary')
       ORDER BY heartbeat_at DESC`
    );
    const sessions = rows.map((row) => {
      const fresh = Number(row.age_seconds ?? 9999) <= WORKER_HEARTBEAT_TTL_SECONDS;
      return {
        sessionId: String(row.id),
        status: fresh ? String(row.status || 'DISCONNECTED') : 'WORKER_OFFLINE',
        connected: fresh && Boolean(row.connected),
        qrDataUrl: null,
        user: row.user_json || null,
        storageMode: row.storage_mode || 'mobile-cloud',
        lastError: fresh ? (row.last_error || null) : 'Phone worker offline',
        queueLength: Number(row.queue_length || 0),
        timestamp: row.heartbeat_at ? new Date(row.heartbeat_at).toISOString() : new Date().toISOString(),
      };
    });
    return {
      handled: true,
      ok: true,
      status: 200,
      data: { ok: true, sessions } as unknown as T & { error?: string },
    };
  }

  const bridge = await getBridgeWorkerOnline(sessionId).catch(() => null);
  if (!bridge || !bridge.isFresh) {
    return {
      handled: false,
      ok: false,
      status: 503,
      data: { error: 'WhatsApp worker is offline.' } as T & { error?: string },
    };
  }

  if (basePath === '/status' && (options.method || 'GET') === 'GET') {
    const existing = await getBridgeSessionState(bridge.pool, sessionId);
    if (existing) {
      return {
        handled: true,
        ok: true,
        status: 200,
        data: existing as unknown as T & { error?: string },
      };
    }
    // New session: fall through to enqueue a STATUS job so the worker starts this user's session
  }

  const jobTypeMap: Record<string, 'SEND' | 'LOGOUT' | 'RECONNECT' | 'STATUS' | 'PAIR_CODE'> = {
    '/send': 'SEND',
    '/logout': 'LOGOUT',
    '/reconnect': 'RECONNECT',
    '/status': 'STATUS',
    '/pair-code': 'PAIR_CODE',
  };

  const jobType = jobTypeMap[basePath];
  if (!jobType) {
    return {
      handled: false,
      ok: false,
      status: 404,
      data: { error: `Unknown worker path: ${path}` } as T & { error?: string },
    };
  }

  // Fast fail for /send if this session's WhatsApp is not connected right now
  if (jobType === 'SEND') {
    const sessionState = await getBridgeSessionState(bridge.pool, sessionId);
    if (sessionState && !sessionState.connected) {
      return {
        handled: true,
        ok: false,
        status: 503,
        data: {
          error: 'WhatsApp is not connected for this account. Please scan the QR code from your Overview page first.',
        } as T & { error?: string },
      };
    }
  }

  const jobId = crypto.randomUUID();
  const payload = {
    ...(options.body && typeof options.body === 'object' ? options.body : {}),
    sessionId,
  };

  await bridge.pool.query(
    `INSERT INTO wa_jobs (id, type, payload, status)
     VALUES ($1, $2, $3::jsonb, 'PENDING')`,
    [jobId, jobType, JSON.stringify(payload)]
  );

  const deadline = Date.now() + (options.timeoutMs ?? 25000);
  while (Date.now() < deadline) {
    await sleep(300);

    const { rows } = await bridge.pool.query(
      `SELECT status, http_status, result, error_message
       FROM wa_jobs
       WHERE id = $1
       LIMIT 1`,
      [jobId]
    );

    const job = rows[0];
    if (!job) break;

    if (job.status === 'DONE') {
      const resultObj =
        typeof job.result === 'string' ? JSON.parse(job.result || '{}') : (job.result || { ok: true });
      return {
        handled: true,
        ok: true,
        status: Number(job.http_status || 200),
        data: resultObj as T & { error?: string },
      };
    }

    if (job.status === 'FAILED') {
      return {
        handled: true,
        ok: false,
        status: Number(job.http_status || 500),
        data: {
          ok: false,
          error: job.error_message || 'Failed to deliver WhatsApp OTP.',
        } as unknown as T & { error?: string },
      };
    }
  }

  return {
    handled: true,
    ok: false,
    status: 503,
    data: {
      error: 'WhatsApp worker timed out. Please retry in a few seconds.',
    } as T & { error?: string },
  };
}

async function fetchWorkerHttp<T>(
  baseUrl: string,
  secret: string,
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; timeoutMs?: number }
): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const defaultTimeout = Math.max(5000, Number(process.env.WORKER_HTTP_TIMEOUT_MS || 25000));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? defaultTimeout);

  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(secret ? { 'x-worker-secret': secret } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok && !data.error) {
      data.error =
        res.status === 401
          ? 'Worker authentication failed. Ensure WORKER_SECRET matches on both Web and Worker.'
          : `WhatsApp worker returned HTTP ${res.status}.`;
    }
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: 503,
      data: {
        error: isAbort
          ? 'WhatsApp worker timed out (it may be waking up). Please retry in a few seconds.'
          : 'Unable to reach the WhatsApp worker. Make sure the worker is running.',
      } as T & { error?: string },
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function callWorker<T = Record<string, unknown>>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; timeoutMs?: number } = {}
): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const transport = (process.env.WORKER_TRANSPORT || 'auto').trim().toLowerCase();
  const envUrl = (process.env.WORKER_URL || '').trim().replace(/\/+$/, '');
  const secret = (process.env.WORKER_SECRET || '').trim();
  const isLocalUrl = envUrl.includes('localhost') || envUrl.includes('127.0.0.1');
  const canUseHttp = Boolean(envUrl) && !(Boolean(process.env.VERCEL) && isLocalUrl);

  // Explicit Neon Bridge mode
  if (transport === 'bridge') {
    const bridgeRes = await callViaNeonBridge<T>(path, options);
    if (bridgeRes.handled) {
      return { ok: bridgeRes.ok, status: bridgeRes.status, data: bridgeRes.data };
    }
    return {
      ok: false,
      status: 503,
      data: {
        error: 'WhatsApp worker is offline. Ensure OTP Worker is running on your phone.',
      } as T & { error?: string },
    };
  }

  // Explicit Direct HTTP mode (recommended for Render / cloud deployments)
  if (transport === 'http') {
    if (!canUseHttp) {
      return {
        ok: false,
        status: 503,
        data: {
          error: 'WORKER_URL is not configured for remote HTTP requests.',
        } as T & { error?: string },
      };
    }
    return fetchWorkerHttp<T>(envUrl, secret, path, options);
  }

  // Auto mode (optimal):
  // 1. Prefer Direct HTTP when a reachable WORKER_URL is configured (lowest latency, wakes Render, zero idle Neon queries).
  // 2. Automatically fall back to Neon PostgreSQL bridge if HTTP is unavailable/unreachable (502/503/504).
  if (canUseHttp) {
    const httpRes = await fetchWorkerHttp<T>(envUrl, secret, path, options);
    const isHttpGatewayError =
      httpRes.status === 502 || httpRes.status === 503 || httpRes.status === 504;
    if (httpRes.ok || !isHttpGatewayError) {
      return httpRes;
    }

    const bridgeRes = await callViaNeonBridge<T>(path, options);
    if (bridgeRes.handled) {
      return { ok: bridgeRes.ok, status: bridgeRes.status, data: bridgeRes.data };
    }

    return httpRes;
  }

  // No remote WORKER_URL configured (e.g., Vercel talking to a local worker via Neon Bridge)
  const bridgeRes = await callViaNeonBridge<T>(path, options);
  if (bridgeRes.handled) {
    return { ok: bridgeRes.ok, status: bridgeRes.status, data: bridgeRes.data };
  }

  return {
    ok: false,
    status: 503,
    data: {
      error: 'WhatsApp worker is offline. Configure WORKER_URL (Render) or start the local worker.',
    } as T & { error?: string },
  };
}
