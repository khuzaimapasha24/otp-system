import 'dotenv/config';
import crypto from 'node:crypto';
import cors from 'cors';
import express from 'express';
import { startNeonBridge, stopNeonBridge } from './neonBridge.js';
import { closeDbConnection } from './postgresAuthState.js';
import { waManager } from './whatsapp.js';

const app = express();
const PORT = Number(process.env.PORT || 4000);
const WORKER_SECRET = (process.env.WORKER_SECRET || '').trim();
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';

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

// Public health check for Render, Hugging Face Spaces, and uptime pings
app.get('/health', (_req, res) => {
  const state = waManager.getStatus();
  res.json({
    ok: true,
    service: 'whatsapp-otp-worker',
    status: state.status,
    connected: state.connected,
    uptimeSeconds: Math.floor(process.uptime()),
  });
});

app.get('/', (_req, res) => {
  res.json({
    ok: true,
    service: 'whatsapp-otp-worker',
    message: 'WhatsApp OTP Worker is operational.',
  });
});

// Protected: live connection status and QR code
app.get('/status', requireWorkerSecret, (_req, res) => {
  res.json(waManager.getStatus());
});

// Protected: dispatch WhatsApp message via serialized queue
app.post('/send', requireWorkerSecret, async (req, res) => {
  const { phone, message } = req.body || {};

  if (!phone || !message || typeof message !== 'string') {
    return res.status(400).json({ error: 'Both phone and message are required.' });
  }

  if (message.length > 1000) {
    return res.status(400).json({ error: 'Message cannot exceed 1,000 characters.' });
  }

  try {
    const result = await waManager.enqueueSend(phone, message);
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
app.post('/logout', requireWorkerSecret, async (_req, res) => {
  try {
    await waManager.logout();
    return res.json({ ok: true, message: 'WhatsApp session disconnected. Preparing a new QR code.' });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// Protected: trigger socket reconnection
app.post('/reconnect', requireWorkerSecret, async (_req, res) => {
  try {
    await waManager.reconnect();
    return res.json({ ok: true, message: 'Reconnecting WhatsApp session...' });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[SERVER] WhatsApp Worker listening on port ${PORT}`);
  startNeonBridge().catch((err) => {
    console.error('[BRIDGE] Failed to start Neon bridge:', err.message);
  });
  waManager.start();
});

async function shutdown(signal) {
  console.log(`[SERVER] Received ${signal}, shutting down gracefully...`);
  stopNeonBridge();
  server.close(async () => {
    await closeDbConnection();
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
