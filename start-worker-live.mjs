import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const WORKER_DIR = path.join(ROOT, 'whatsapp-worker');
const WORKER_ENV_PATH = path.join(WORKER_DIR, '.env');
const require = createRequire(path.join(WORKER_DIR, 'package.json'));
const { Pool } = require('pg');

function readDatabaseUrl() {
  if (process.env.DATABASE_URL?.trim()) return process.env.DATABASE_URL.trim();
  try {
    const raw = fs.readFileSync(WORKER_ENV_PATH, 'utf8');
    const line = raw
      .split(/\r?\n/)
      .find((l) => l.trim().startsWith('DATABASE_URL='));
    if (line) return line.slice(line.indexOf('=') + 1).trim();
  } catch {
    // ignore
  }
  return '';
}

const DATABASE_URL = readDatabaseUrl();
const pool = DATABASE_URL
  ? new Pool({
      connectionString: DATABASE_URL,
      max: 2,
      ssl: { rejectUnauthorized: false },
    })
  : null;

async function publishWorkerUrl(url) {
  if (!pool) {
    console.warn('[WARN] DATABASE_URL not found; cannot auto-sync worker_url to Neon DB.');
    return;
  }
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS system_config (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await pool.query(
      `INSERT INTO system_config (key, value, updated_at)
       VALUES ('worker_url', $1, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [url]
    );
    console.log(`[SYNC] Live worker URL saved to Neon DB: ${url}`);
    console.log('[READY] https://whatsapp-otp-system.vercel.app is connected automatically!\n');
  } catch (err) {
    console.error('[SYNC ERROR] Failed saving worker_url to Neon DB:', err.message);
  }
}

async function isLocalWorkerRunning() {
  try {
    const res = await fetch('http://127.0.0.1:4000/health', { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

let workerProc = null;
let tunnelProc = null;
let keepAliveTimer = null;
let currentTunnelUrl = null;
let shuttingDown = false;

async function ensureWorker() {
  if (await isLocalWorkerRunning()) {
    console.log('[1/2] WhatsApp Worker is already running on http://127.0.0.1:4000');
    return;
  }
  console.log('[1/2] Starting WhatsApp Worker on http://127.0.0.1:4000 ...');
  workerProc = spawn('node', ['src/index.js'], {
    cwd: WORKER_DIR,
    stdio: 'inherit',
  });
  workerProc.on('exit', (code) => {
    if (!shuttingDown) {
      console.warn(`[WORKER] Exited (${code}). Restarting in 3s...`);
      workerProc = null;
      setTimeout(ensureWorker, 3000);
    }
  });
}

function startTunnel() {
  if (shuttingDown) return;
  currentTunnelUrl = null;
  console.log('[2/2] Opening auto-healing public HTTPS tunnel (serveo.net)...');

  tunnelProc = spawn(
    'ssh',
    [
      '-o',
      'StrictHostKeyChecking=no',
      '-o',
      'ServerAliveInterval=25',
      '-o',
      'ServerAliveCountMax=3',
      '-R',
      '80:127.0.0.1:4000',
      'serveo.net',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  const onChunk = (chunk) => {
    const text = chunk.toString();
    process.stdout.write(text);
    const match = text.match(/https:\/\/[a-z0-9.-]+\.serveousercontent\.com/i);
    if (match && match[0] !== currentTunnelUrl) {
      currentTunnelUrl = match[0];
      publishWorkerUrl(currentTunnelUrl);
    }
  };

  tunnelProc.stdout.on('data', onChunk);
  tunnelProc.stderr.on('data', onChunk);

  tunnelProc.on('exit', () => {
    if (!shuttingDown) {
      console.log('[TUNNEL] Session expired or closed. Reconnecting automatically in 2s...');
      tunnelProc = null;
      setTimeout(startTunnel, 2000);
    }
  });
}

// Periodically ping the active tunnel to keep traffic flowing
keepAliveTimer = setInterval(() => {
  if (currentTunnelUrl) {
    fetch(`${currentTunnelUrl}/health`, { signal: AbortSignal.timeout(5000) }).catch(() => {});
  }
}, 90000);

await ensureWorker();
startTunnel();

async function cleanup() {
  shuttingDown = true;
  clearInterval(keepAliveTimer);
  tunnelProc?.kill();
  workerProc?.kill();
  if (pool) await pool.end().catch(() => {});
  process.exit(0);
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
