import { Pool } from 'pg';

declare global {
  // eslint-disable-next-line no-var
  var _pgPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var _pgSchemaPromise: Promise<void> | undefined;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

async function ensureSchema(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT;
    CREATE INDEX IF NOT EXISTS idx_users_phone ON users (phone);

    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      owner_id TEXT,
      name TEXT NOT NULL,
      brand_name TEXT NOT NULL,
      key_prefix TEXT NOT NULL,
      key_hash TEXT UNIQUE NOT NULL,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      otp_length INTEGER NOT NULL DEFAULT 6,
      expiry_minutes INTEGER NOT NULL DEFAULT 5,
      message_template TEXT NOT NULL DEFAULT '',
      allowed_origins JSONB NOT NULL DEFAULT '[]'::jsonb,
      usage_count INTEGER NOT NULL DEFAULT 0,
      last_used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS owner_id TEXT;
    CREATE INDEX IF NOT EXISTS idx_api_keys_owner ON api_keys (owner_id);

    CREATE TABLE IF NOT EXISTS otps (
      request_id TEXT PRIMARY KEY,
      phone TEXT NOT NULL,
      purpose TEXT NOT NULL,
      project_id TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      otp_length INTEGER NOT NULL DEFAULT 6,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_otps_phone_purpose ON otps (phone, purpose);
    CREATE INDEX IF NOT EXISTS idx_otps_expires_at ON otps (expires_at);

    CREATE TABLE IF NOT EXISTS otp_rate_limits (
      id BIGSERIAL PRIMARY KEY,
      phone TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_rate_phone_created ON otp_rate_limits (phone, created_at DESC);

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      owner_id TEXT,
      category TEXT NOT NULL,
      actor TEXT NOT NULL,
      target TEXT NOT NULL,
      action TEXT NOT NULL,
      status TEXT NOT NULL,
      code TEXT NOT NULL,
      detail TEXT,
      ip TEXT,
      device TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL
    );
    ALTER TABLE activity_logs ADD COLUMN IF NOT EXISTS owner_id TEXT;
    CREATE INDEX IF NOT EXISTS idx_logs_created_at ON activity_logs (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_logs_category ON activity_logs (category);
    CREATE INDEX IF NOT EXISTS idx_logs_owner ON activity_logs (owner_id);

    CREATE TABLE IF NOT EXISTS system_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS wa_auth (
      session_id TEXT NOT NULL DEFAULT 'default',
      id TEXT NOT NULL,
      data TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (session_id, id)
    );

    CREATE TABLE IF NOT EXISTS wa_worker_state (
      id TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'INITIALIZING',
      connected BOOLEAN NOT NULL DEFAULT FALSE,
      qr_data_url TEXT,
      pairing_code TEXT,
      pairing_phone TEXT,
      user_json JSONB,
      storage_mode TEXT,
      last_error TEXT,
      queue_length INT NOT NULL DEFAULT 0,
      heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE wa_worker_state ADD COLUMN IF NOT EXISTS pairing_code TEXT;
    ALTER TABLE wa_worker_state ADD COLUMN IF NOT EXISTS pairing_phone TEXT;

    CREATE TABLE IF NOT EXISTS wa_worker_lease (
      lease_key TEXT PRIMARY KEY,
      holder_id TEXT NOT NULL,
      holder_name TEXT NOT NULL,
      device_info TEXT,
      acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wa_worker_nodes (
      node_id TEXT PRIMARY KEY,
      owner_id TEXT,
      node_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'STANDBY',
      platform TEXT,
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      otp_sent_count INT NOT NULL DEFAULT 0
    );
    ALTER TABLE wa_worker_nodes ADD COLUMN IF NOT EXISTS owner_id TEXT;
    CREATE INDEX IF NOT EXISTS idx_wa_worker_nodes_owner ON wa_worker_nodes (owner_id);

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
    CREATE INDEX IF NOT EXISTS idx_wa_jobs_pending ON wa_jobs (created_at) WHERE status = 'PENDING';
  `);
}

export async function getDbPool(): Promise<Pool | null> {
  const rawUrl = process.env.DATABASE_URL?.trim();
  if (!rawUrl) return null;

  // Supabase Session Pooler (port 5432) caps at 15 total clients and throws EMAXCONNSESSION under
  // Vercel serverless concurrency. Automatically route *.pooler.supabase.com to Transaction Mode (6543)
  // which supports 200+ concurrent clients and releases slots after every stateless query.
  const connectionString = rawUrl.replace(/(\.pooler\.supabase\.com):5432(\/|\?|$)/i, '$1:6543$2');

  if (!global._pgPool) {
    const isLocal =
      connectionString.includes('localhost') || connectionString.includes('127.0.0.1');
    global._pgPool = new Pool({
      connectionString,
      max: 3,
      idleTimeoutMillis: 5000,
      connectionTimeoutMillis: 10000,
      allowExitOnIdle: true,
      ssl: isLocal ? false : { rejectUnauthorized: false },
    });
    global._pgPool.on('error', (err) => {
      console.warn('[DB] Idle pool client warning:', err.message);
    });
  }

  if (!global._pgSchemaPromise) {
    global._pgSchemaPromise = ensureSchema(global._pgPool).catch((err) => {
      global._pgSchemaPromise = undefined;
      throw err;
    });
  }

  await global._pgSchemaPromise;
  return global._pgPool;
}
