function getWorkerConfig() {
  const url = (process.env.WORKER_URL || 'http://localhost:4000').trim().replace(/\/+$/, '');
  const secret = (process.env.WORKER_SECRET || '').trim();
  return { url, secret };
}

export async function callWorker<T = Record<string, unknown>>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; timeoutMs?: number } = {}
): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const { url, secret } = getWorkerConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 20000);

  try {
    const res = await fetch(`${url}${path}`, {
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
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: 503,
      data: {
        error: isAbort
          ? 'WhatsApp worker timed out. If hosted on a free tier, it may be waking up — please retry in a few seconds.'
          : 'Unable to reach the WhatsApp worker. Verify WORKER_URL and make sure the worker service is running.',
      } as T & { error?: string },
    };
  } finally {
    clearTimeout(timer);
  }
}
