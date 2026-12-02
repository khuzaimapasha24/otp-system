import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const WORKER_DIR = path.join(ROOT, 'whatsapp-worker');

let workerProc = null;
let shuttingDown = false;

async function isLocalWorkerRunning() {
  try {
    const res = await fetch('http://127.0.0.1:4000/health', { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureWorker() {
  if (shuttingDown) return;

  if (await isLocalWorkerRunning()) {
    console.log('[WORKER] WhatsApp Worker is already running on http://127.0.0.1:4000');
    return;
  }

  console.log('[WORKER] Starting WhatsApp Worker (Direct Neon Bridge mode — zero tunnel)...');
  workerProc = spawn('node', ['src/index.js'], {
    cwd: WORKER_DIR,
    stdio: 'inherit',
  });

  workerProc.on('exit', (code) => {
    workerProc = null;
    if (!shuttingDown) {
      console.warn(`[WORKER] Process exited (${code}). Restarting automatically in 3s...`);
      setTimeout(ensureWorker, 3000);
    }
  });
}

// Watchdog every 30s to guarantee the worker stays alive
const watchdog = setInterval(() => {
  if (!workerProc && !shuttingDown) {
    ensureWorker();
  }
}, 30000);

await ensureWorker();

function cleanup() {
  shuttingDown = true;
  clearInterval(watchdog);
  workerProc?.kill();
  process.exit(0);
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
