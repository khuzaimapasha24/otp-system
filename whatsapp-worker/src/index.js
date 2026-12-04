import dotenv from 'dotenv';
dotenv.config({ path: '.env' });
dotenv.config({ path: '.env.local' });
import crypto from 'node:crypto';
import cors from 'cors';
import express from 'express';
import { startNeonBridge, stopNeonBridge } from './neonBridge.js';
import { closeDbConnection } from './postgresAuthState.js';
import { waPool } from './whatsapp.js';

const app = express();
const PORT = Number(process.env.PORT || 4000);
const WORKER_SECRET = (process.env.WORKER_SECRET || '').trim();
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';
const IS_CLOUD_HTTP_HOST = Boolean(
  process.env.RENDER || process.env.RENDER_EXTERNAL_URL || process.env.SPACE_ID || process.env.KOYEB_APP_NAME
);
const ENABLE_NEON_BRIDGE = (() => {
  const raw = (process.env.ENABLE_NEON_BRIDGE || '').trim().toLowerCase();
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  return !IS_CLOUD_HTTP_HOST;
})();
let bridgeActive = false;

if (!WORKER_SECRET) {
  console.warn(
    '[WARN] WORKER_SECRET is not set. Configure a strong secret before deploying to production.'
  );
}

app.use(
  cors({
    origin: ALLOWED_ORIGIN === '*' ? true : ALLOWED_ORIGIN.split(',').map((s) => s.trim()),
  })
);
app.use(express.json({ limit: '16kb' }));

function requireWorkerSecret(req, res, next) {
  if (!WORKER_SECRET) {
    if (process.env.NODE_ENV === 'production') {
      return res.status(500).json({ error: 'WORKER_SECRET is not configured on this worker.' });
    }
    return next();
  }

  const provided = String(req.headers['x-worker-secret'] || '');
  const expectedBuf = Buffer.from(WORKER_SECRET);
  const providedBuf = Buffer.from(provided);

  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return res.status(401).json({ error: 'Unauthorized worker request.' });
  }

  return next();
}

// Public health check for Render, cron-job.org keep-alive, Hugging Face Spaces, and uptime pings
app.get('/health', (_req, res) => {
  waPool.ensureAliveAll();
  const sessions = waPool.getAllStatuses();
  const connectedCount = sessions.filter((s) => s.connected).length;
  res.json({
    ok: true,
    service: 'whatsapp-otp-worker',
    sessionsCount: sessions.length,
    connectedCount,
    bridgeActive,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.get('/', (_req, res) => {
  res.json({
    ok: true,
    service: 'whatsapp-otp-worker',
    message: 'WhatsApp OTP Worker is operational (multi-session mode).',
  });
});

// Protected: live connection status and QR code for a specific sessionId
app.get('/status', requireWorkerSecret, (req, res) => {
  const sessionId = String(req.query.sessionId || 'default');
  res.json(waPool.getStatus(sessionId));
});

// Protected: list all active WhatsApp sessions (for admin overview)
app.get('/sessions', requireWorkerSecret, (_req, res) => {
  res.json({ ok: true, sessions: waPool.getAllStatuses() });
});

// Protected: dispatch WhatsApp message via serialized queue for a specific sessionId
app.post('/send', requireWorkerSecret, async (req, res) => {
  const { sessionId = 'default', phone, message } = req.body || {};

  if (!phone || !message || typeof message !== 'string') {
    return res.status(400).json({ error: 'Both phone and message are required.' });
  }

  if (message.length > 1000) {
    return res.status(400).json({ error: 'Message cannot exceed 1,000 characters.' });
  }

  try {
    const result = await waPool.enqueueSend(sessionId, phone, message);
    return res.json({ ok: true, ...result });
  } catch (err) {
    const statusCode = err.statusCode || 500;
    return res.status(statusCode).json({
      ok: false,
      error: err.message || 'Failed to send WhatsApp message.',
    });
  }
});

// Protected: disconnect WhatsApp session and generate a fresh QR code
app.post('/logout', requireWorkerSecret, async (req, res) => {
  const sessionId = String(req.body?.sessionId || req.query.sessionId || 'default');
  try {
    await waPool.logout(sessionId);
    return res.json({ ok: true, message: 'WhatsApp session disconnected. Preparing a new QR code.' });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// Protected: trigger socket reconnection
app.post('/reconnect', requireWorkerSecret, async (req, res) => {
  const sessionId = String(req.body?.sessionId || req.query.sessionId || 'default');
  try {
    await waPool.reconnect(sessionId);
    return res.json({ ok: true, message: 'Reconnecting WhatsApp session...' });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

const server = app.listen(PORT, '0.0.0.0', async () => {
  console.log(`[SERVER] WhatsApp Worker listening on port ${PORT}`);
  await waPool.initExistingSessions();
  if (ENABLE_NEON_BRIDGE) {
    startNeonBridge()
      .then((started) => {
        bridgeActive = Boolean(started);
      })
      .catch((err) => {
        console.error('[BRIDGE] Failed to start Neon bridge:', err.message);
      });
  } else {
    console.log('[BRIDGE] Neon polling bridge disabled (Direct HTTPS mode — zero idle Neon compute).');
  }
});

async function shutdown(signal) {
  console.log(`[SERVER] Received ${signal}, shutting down gracefully...`);
  stopNeonBridge();
  waPool.shutdownAll();
  const forceExitTimer = setTimeout(() => process.exit(0), 5000);
  forceExitTimer.unref();
  server.close(async () => {
    await closeDbConnection();
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
