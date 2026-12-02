import crypto from 'node:crypto';
import { getDbPool } from './db';

const WORKER_HEARTBEAT_TTL_SECONDS = 45;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getBridgeWorkerState() {
  const pool = await getDbPool();
  if (!pool) return null;

  const { rows } = await pool.query(
    `SELECT
       status,
       connected,
       qr_data_url,
       user_json,
       storage_mode,
       last_error,
       queue_length,
       heartbeat_at,
       EXTRACT(EPOCH FROM (NOW() - heartbeat_at)) AS age_seconds
     FROM wa_worker_state
     WHERE id = 'primary'
     LIMIT 1`
  );

  if (!rows[0]) return null;
  const row = rows[0];
  const ageSeconds = Number(row.age_seconds ?? 9999);
  const isFresh = ageSeconds <= WORKER_HEARTBEAT_TTL_SECONDS;

  return {
    pool,
    isFresh,
    ageSeconds,
    state: {
      status: String(row.status || 'DISCONNECTED'),
      connected: Boolean(row.connected),
      qrDataUrl: row.status === 'WAITING_QR' ? (row.qr_data_url || null) : null,
      user: row.user_json || null,
      storageMode: row.storage_mode || 'neon-postgres',
      lastError: row.last_error || null,
      queueLength: Number(row.queue_length || 0),
      timestamp: row.heartbeat_at ? new Date(row.heartbeat_at).toISOString() : new Date().toISOString(),
    },
  };
}

async function callViaNeonBridge<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; timeoutMs?: number }
): Promise<{ handled: boolean; ok: boolean; status: number; data: T & { error?: string } }> {
  const bridge = await getBridgeWorkerState().catch(() => null);
  if (!bridge || !bridge.isFresh) {
    return {
      handled: false,
      ok: false,
      status: 503,
      data: { error: 'WhatsApp worker is offline.' } as T & { error?: string },
    };
  }

  if (path === '/status' && (options.method || 'GET') === 'GET') {
    return {
      handled: true,
      ok: true,
      status: 200,
      data: bridge.state as unknown as T & { error?: string },
    };
  }

  const jobTypeMap: Record<string, 'SEND' | 'LOGOUT' | 'RECONNECT'> = {
    '/send': 'SEND',
    '/logout': 'LOGOUT',
    '/reconnect': 'RECONNECT',
  };

  const jobType = jobTypeMap[path];
  if (!jobType) {
    return {
      handled: false,
      ok: false,
      status: 404,
      data: { error: `Unknown worker path: ${path}` } as T & { error?: string },
    };
  }

  // Fast fail for /send if WhatsApp is not connected right now
  if (jobType === 'SEND' && !bridge.state.connected) {
    return {
      handled: true,
      ok: false,
      status: 503,
      data: {
        error: 'WhatsApp is not connected. Please scan the QR code from the dashboard first.',
      } as T & { error?: string },
    };
  }

  const jobId = crypto.randomUUID();
  const payload = options.body || {};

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
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 20000);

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
      data.error = `WhatsApp worker returned HTTP ${res.status}.`;
    }
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: 503,
      data: {
        error: isAbort
          ? 'WhatsApp worker timed out. Please retry in a few seconds.'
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
  // Primary: Direct Neon PostgreSQL bridge (zero tunnel, zero 502, works behind any firewall)
  const bridgeRes = await callViaNeonBridge<T>(path, options);
  if (bridgeRes.handled) {
    return { ok: bridgeRes.ok, status: bridgeRes.status, data: bridgeRes.data };
  }

  // Fallback: Direct HTTP WORKER_URL if configured (e.g., local dev or dedicated cloud worker)
  const envUrl = (process.env.WORKER_URL || '').trim().replace(/\/+$/, '');
  const isLocalOnlyOnVercel =
    Boolean(process.env.VERCEL) &&
    (!envUrl || envUrl.includes('localhost') || envUrl.includes('127.0.0.1'));

  if (!envUrl || isLocalOnlyOnVercel) {
    return {
      ok: false,
      status: 503,
      data: {
        error: 'WhatsApp worker is offline. Make sure the local WhatsApp worker is running.',
      } as T & { error?: string },
    };
  }

  const secret = (process.env.WORKER_SECRET || '').trim();
  return fetchWorkerHttp<T>(envUrl, secret, path, options);
}
