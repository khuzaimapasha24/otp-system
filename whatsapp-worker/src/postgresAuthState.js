import fs from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';
import {
  BufferJSON,
  initAuthCreds,
  proto,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import { loadCloudAuthState } from './cloudAuthState.js';

const LOCAL_AUTH_ROOT = path.resolve(process.cwd(), 'auth_info');

let pgPool = null;
let tableReady = false;

export function sanitizeSessionId(raw) {
  const cleaned = String(raw || 'default')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  return cleaned || 'default';
}

export async function getPgPool() {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) return null;

  if (!pgPool) {
    const isLocal =
      connectionString.includes('localhost') || connectionString.includes('127.0.0.1');
    pgPool = new Pool({
      connectionString,
      max: 8,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 8000,
      query_timeout: 12000,
      statement_timeout: 12000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      ssl: isLocal ? false : { rejectUnauthorized: false },
    });
    pgPool.on('error', (err) => {
      console.warn('[PG] Idle connection error (pool will auto-reconnect):', err.message);
    });
  }

  if (!tableReady) {
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS wa_auth (
        session_id TEXT NOT NULL DEFAULT 'default',
        id TEXT NOT NULL,
        data TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (session_id, id)
      );
      ALTER TABLE wa_auth ADD COLUMN IF NOT EXISTS session_id TEXT NOT NULL DEFAULT 'default';
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conrelid = 'wa_auth'::regclass
            AND contype = 'p'
            AND array_length(conkey, 1) = 1
        ) THEN
          ALTER TABLE wa_auth DROP CONSTRAINT wa_auth_pkey;
          ALTER TABLE wa_auth ADD PRIMARY KEY (session_id, id);
        END IF;
      END $$;
    `);
    tableReady = true;
  }

  return pgPool;
}

/**
 * Lists all session IDs that already have persisted WhatsApp credentials.
 */
export async function listStoredSessionIds() {
  const cloudUrl = (process.env.CLOUD_API_URL || '').trim().replace(/\/+$/, '');
  const mobileToken = (process.env.MOBILE_TOKEN || '').trim();
  const mobileUserId = (process.env.MOBILE_USER_ID || '').trim();
  if (cloudUrl && mobileToken && mobileUserId) {
    return [sanitizeSessionId(mobileUserId)];
  }

  const pool = await getPgPool();
  if (pool) {
    const { rows } = await pool.query(
      `SELECT DISTINCT session_id FROM wa_auth WHERE id = 'creds'`
    );
    return rows.map((r) => String(r.session_id));
  }

  try {
    const entries = await fs.readdir(LOCAL_AUTH_ROOT, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
}

/**
 * Loads Baileys Auth State scoped to a specific sessionId (user ID).
 */
export async function loadAuthState(rawSessionId = 'default') {
  const sessionId = sanitizeSessionId(rawSessionId);

  // Zero-secret Cloud Mobile SaaS mode: all WhatsApp credentials go through user-scoped HTTPS API
  const cloudUrl = (process.env.CLOUD_API_URL || '').trim().replace(/\/+$/, '');
  const mobileToken = (process.env.MOBILE_TOKEN || '').trim();
  if (cloudUrl && mobileToken) {
    return loadCloudAuthState(sessionId, cloudUrl, mobileToken);
  }

  const pool = await getPgPool();

  if (!pool) {
    const sessionDir = path.join(LOCAL_AUTH_ROOT, sessionId);
    const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
    return {
      sessionId,
      state,
      saveCreds,
      storageMode: 'local-file',
      clearState: async () => {
        await fs.rm(sessionDir, { recursive: true, force: true });
      },
    };
  }

  const readData = async (id) => {
    const { rows } = await pool.query(
      'SELECT data FROM wa_auth WHERE session_id = $1 AND id = $2',
      [sessionId, id]
    );
    if (!rows[0]?.data) return null;
    return JSON.parse(rows[0].data, BufferJSON.reviver);
  };

  const writeData = async (id, data) => {
    const serialized = JSON.stringify(data, BufferJSON.replacer);
    await pool.query(
      `INSERT INTO wa_auth (session_id, id, data, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (session_id, id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
      [sessionId, id, serialized]
    );
  };

  const creds = (await readData('creds')) || initAuthCreds();

  return {
    sessionId,
    storageMode: 'neon-postgres',
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const result = {};
          if (!ids.length) return result;
          const keys = ids.map((id) => `${type}-${id}`);
          const { rows } = await pool.query(
            'SELECT id, data FROM wa_auth WHERE session_id = $1 AND id = ANY($2::text[])',
            [sessionId, keys]
          );
          const rowMap = new Map(rows.map((r) => [r.id, r.data]));

          for (const id of ids) {
            const raw = rowMap.get(`${type}-${id}`);
            let value = raw ? JSON.parse(raw, BufferJSON.reviver) : null;
            if (type === 'app-state-sync-key' && value) {
              value = proto.Message.AppStateSyncKeyData.fromObject(value);
            }
            result[id] = value;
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
                upserts.push([key, JSON.stringify(value, BufferJSON.replacer)]);
              } else {
                deletes.push(key);
              }
            }
          }

          if (upserts.length > 0) {
            const ids = upserts.map((u) => u[0]);
            const payloads = upserts.map((u) => u[1]);
            await pool.query(
              `INSERT INTO wa_auth (session_id, id, data, updated_at)
               SELECT $1, u.id, u.data, NOW()
               FROM UNNEST($2::text[], $3::text[]) AS u(id, data)
               ON CONFLICT (session_id, id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
              [sessionId, ids, payloads]
            );
          }

          if (deletes.length > 0) {
            await pool.query(
              'DELETE FROM wa_auth WHERE session_id = $1 AND id = ANY($2::text[])',
              [sessionId, deletes]
            );
          }
        },
      },
    },
    saveCreds: async () => {
      await writeData('creds', creds);
    },
    clearState: async () => {
      await pool.query('DELETE FROM wa_auth WHERE session_id = $1', [sessionId]);
    },
  };
}

export async function closeDbConnection() {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
    tableReady = false;
  }
}
