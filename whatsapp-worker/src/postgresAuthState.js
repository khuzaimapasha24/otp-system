import fs from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';
import {
  BufferJSON,
  initAuthCreds,
  proto,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';

const LOCAL_AUTH_DIR = path.resolve(process.cwd(), 'auth_info');

let pgPool = null;
let tableReady = false;

export async function getPgPool() {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) return null;

  if (!pgPool) {
    const isLocal =
      connectionString.includes('localhost') || connectionString.includes('127.0.0.1');
    pgPool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      ssl: isLocal ? false : { rejectUnauthorized: false },
    });
  }

  if (!tableReady) {
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS wa_auth (
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    tableReady = true;
  }

  return pgPool;
}

/**
 * Loads Baileys Auth State from Neon PostgreSQL (so WhatsApp stays logged in
 * even if the free Render / HF container restarts).
 * Falls back to local ./auth_info folder if DATABASE_URL is not configured.
 */
export async function loadAuthState() {
  const pool = await getPgPool();

  if (!pool) {
    const { state, saveCreds } = await useMultiFileAuthState(LOCAL_AUTH_DIR);
    return {
      state,
      saveCreds,
      storageMode: 'local-file',
      clearState: async () => {
        await fs.rm(LOCAL_AUTH_DIR, { recursive: true, force: true });
      },
    };
  }

  const readData = async (id) => {
    const { rows } = await pool.query('SELECT data FROM wa_auth WHERE id = $1', [id]);
    if (!rows[0]?.data) return null;
    return JSON.parse(rows[0].data, BufferJSON.reviver);
  };

  const writeData = async (id, data) => {
    const serialized = JSON.stringify(data, BufferJSON.replacer);
    await pool.query(
      `INSERT INTO wa_auth (id, data, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
      [id, serialized]
    );
  };

  const creds = (await readData('creds')) || initAuthCreds();

  return {
    storageMode: 'neon-postgres',
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const result = {};
          if (!ids.length) return result;
          const keys = ids.map((id) => `${type}-${id}`);
          const { rows } = await pool.query(
            'SELECT id, data FROM wa_auth WHERE id = ANY($1::text[])',
            [keys]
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
              `INSERT INTO wa_auth (id, data, updated_at)
               SELECT u.id, u.data, NOW()
               FROM UNNEST($1::text[], $2::text[]) AS u(id, data)
               ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
              [ids, payloads]
            );
          }

          if (deletes.length > 0) {
            await pool.query('DELETE FROM wa_auth WHERE id = ANY($1::text[])', [deletes]);
          }
        },
      },
    },
    saveCreds: async () => {
      await writeData('creds', creds);
    },
    clearState: async () => {
      await pool.query('DELETE FROM wa_auth');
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
