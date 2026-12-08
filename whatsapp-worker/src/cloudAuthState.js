import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';

// Process-level cache keyed by sessionId so a 515 restartRequired immediately after QR/phone pairing
// NEVER loses freshly paired credentials even if a cloud write is still settling!
const sessionMemoryCaches = new Map();

function getSessionCache(sessionId) {
  let cache = sessionMemoryCaches.get(sessionId);
  if (!cache) {
    cache = new Map();
    sessionMemoryCaches.set(sessionId, cache);
  }
  return cache;
}

async function cloudFetchJson(baseUrl, token, path, options = {}) {
  const maxAttempts = options.retries ?? 2;
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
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
        if (res.status >= 500 && attempt < maxAttempts) {
          lastErr = err;
          await new Promise((r) => setTimeout(r, 400 * attempt));
          continue;
        }
        throw err;
      }
      return data;
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts && (!err.statusCode || err.statusCode >= 500)) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

/**
 * Loads strictly tenant-isolated Baileys auth state over HTTPS (/api/mobile/auth-state).
 * Uses a persistent per-session memory cache so 515 pairing restarts never lose newly paired creds.
 */
export async function loadCloudAuthState(sessionId, baseUrl, token) {
  const cache = getSessionCache(sessionId);

  const readSingle = async (id) => {
    if (cache.has(id) && cache.get(id) != null) return cache.get(id);
    const res = await cloudFetchJson(
      baseUrl,
      token,
      `/api/mobile/auth-state?id=${encodeURIComponent(id)}`
    );
    const val = res?.data ? JSON.parse(res.data, BufferJSON.reviver) : null;
    if (val != null) cache.set(id, val);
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
