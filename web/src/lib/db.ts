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
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user';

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
    CREATE INDEX IF NOT EXISTS idx_logs_created_at ON activity_logs (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_logs_category ON activity_logs (category);

    CREATE TABLE IF NOT EXISTS system_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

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
    CREATE INDEX IF NOT EXISTS idx_wa_jobs_pending ON wa_jobs (created_at) WHERE status = 'PENDING';
  `);
}

export async function getDbPool(): Promise<Pool | null> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) return null;

  if (!global._pgPool) {
    const isLocal =
      connectionString.includes('localhost') || connectionString.includes('127.0.0.1');
    global._pgPool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      ssl: isLocal ? false : { rejectUnauthorized: false },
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
