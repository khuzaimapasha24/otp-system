import { getDbPool } from './db';

let cachedDbWorkerUrl: { url: string | null; fetchedAt: number } = {
  url: null,
  fetchedAt: 0,
};

async function resolveWorkerUrl(forceRefresh = false): Promise<string> {
  const envUrl = (process.env.WORKER_URL || 'http://localhost:4000').trim().replace(/\/+$/, '');

  // Check Neon DB dynamic worker_url (auto-updated by start-worker-live.mjs on tunnel reconnect)
  const cacheAge = Date.now() - cachedDbWorkerUrl.fetchedAt;
  if (!forceRefresh && cacheAge < 15000 && cachedDbWorkerUrl.url) {
    return cachedDbWorkerUrl.url;
  }

  try {
    const pool = await getDbPool();
    if (pool) {
      const { rows } = await pool.query(
        "SELECT value FROM system_config WHERE key = 'worker_url' LIMIT 1"
      );
      const dbUrl = rows[0]?.value ? String(rows[0].value).trim().replace(/\/+$/, '') : null;
      cachedDbWorkerUrl = { url: dbUrl, fetchedAt: Date.now() };
      if (dbUrl) return dbUrl;
    }
  } catch {
    // Fallback to env WORKER_URL
  }

  return envUrl;
}

async function fetchWorkerOnce<T>(
  baseUrl: string,
  secret: string,
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; timeoutMs?: number }
): Promise<{ ok: boolean; status: number; data: T & { error?: string }; networkError?: boolean }> {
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
    return { ok: res.ok, status: res.status, data, networkError: res.status >= 502 && res.status <= 504 };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: 503,
      networkError: true,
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
  const secret = (process.env.WORKER_SECRET || '').trim();
  const firstUrl = await resolveWorkerUrl(false);
  const firstRes = await fetchWorkerOnce<T>(firstUrl, secret, path, options);

  // If tunnel just rotated, refresh worker_url from Neon DB and retry once seamlessly
  if (firstRes.networkError) {
    const freshUrl = await resolveWorkerUrl(true);
    if (freshUrl && freshUrl !== firstUrl) {
      const retryRes = await fetchWorkerOnce<T>(freshUrl, secret, path, options);
      return { ok: retryRes.ok, status: retryRes.status, data: retryRes.data };
    }
  }

  return { ok: firstRes.ok, status: firstRes.status, data: firstRes.data };
}
