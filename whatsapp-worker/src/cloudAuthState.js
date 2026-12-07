import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';

async function cloudFetchJson(baseUrl, token, path, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || 15000);
  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.error || `Cloud API returned HTTP ${res.status}`);
      err.statusCode = res.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Loads strictly tenant-isolated Baileys auth state over HTTPS (/api/mobile/auth-state).
 * Uses an in-memory cache for fast signal key lookups while persisting all updates to Vercel -> Supabase.
 */
export async function loadCloudAuthState(sessionId, baseUrl, token) {
  const cache = new Map();

  const readSingle = async (id) => {
    if (cache.has(id)) return cache.get(id);
    const res = await cloudFetchJson(
      baseUrl,
      token,
      `/api/mobile/auth-state?id=${encodeURIComponent(id)}`
    );
    const val = res?.data ? JSON.parse(res.data, BufferJSON.reviver) : null;
    cache.set(id, val);
    return val;
  };

  const creds = (await readSingle('creds')) || initAuthCreds();
  cache.set('creds', creds);

  return {
    sessionId,
    storageMode: 'mobile-cloud',
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const result = {};
          if (!ids.length) return result;

          const missing = [];
          for (const id of ids) {
            const fullKey = `${type}-${id}`;
            if (cache.has(fullKey)) {
              result[id] = cache.get(fullKey);
            } else {
              missing.push({ id, fullKey });
            }
          }

          if (missing.length > 0) {
            const res = await cloudFetchJson(baseUrl, token, '/api/mobile/auth-state', {
              method: 'POST',
              body: { action: 'get', ids: missing.map((m) => m.fullKey) },
            });
            const items = res?.items || {};
            for (const m of missing) {
              const raw = items[m.fullKey];
              let value = raw ? JSON.parse(raw, BufferJSON.reviver) : null;
              if (type === 'app-state-sync-key' && value) {
                value = proto.Message.AppStateSyncKeyData.fromObject(value);
              }
              cache.set(m.fullKey, value);
              result[m.id] = value;
            }
          }

          return result;
        },
        set: async (data) => {
          const upserts = [];
          const deletes = [];

          for (const category of Object.keys(data)) {
            for (const id of Object.keys(data[category])) {
              const value = data[category][id];
              const key = `${category}-${id}`;
              if (value) {
                cache.set(key, value);
                upserts.push({ id: key, data: JSON.stringify(value, BufferJSON.replacer) });
              } else {
                cache.delete(key);
                deletes.push(key);
              }
            }
          }

          if (upserts.length > 0 || deletes.length > 0) {
            await cloudFetchJson(baseUrl, token, '/api/mobile/auth-state', {
              method: 'POST',
              body: { action: 'set', upserts, deletes },
            });
          }
        },
      },
    },
    saveCreds: async () => {
      cache.set('creds', creds);
      await cloudFetchJson(baseUrl, token, '/api/mobile/auth-state', {
        method: 'POST',
        body: {
          action: 'set',
          upserts: [{ id: 'creds', data: JSON.stringify(creds, BufferJSON.replacer) }],
          deletes: [],
        },
      });
    },
    clearState: async () => {
      cache.clear();
      await cloudFetchJson(baseUrl, token, '/api/mobile/auth-state', {
        method: 'DELETE',
      });
    },
  };
}
