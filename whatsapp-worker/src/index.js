import dotenv from 'dotenv';
const envArg = process.argv.find((a) => a.startsWith('--env-file='));
if (envArg) {
  dotenv.config({ path: envArg.slice('--env-file='.length), override: true });
}
dotenv.config({ path: '.env' });
dotenv.config({ path: '.env.local' });
import crypto from 'node:crypto';
import cors from 'cors';
import express from 'express';
import { CloudMobileBridge } from './cloudBridge.js';
import { LeaderElection } from './leaderElection.js';
import { forceHeartbeat, startNeonBridge, stopNeonBridge } from './neonBridge.js';
import { closeDbConnection, getPgPool } from './postgresAuthState.js';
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
const ENABLE_LEADER_ELECTION = (() => {
  const raw = (process.env.ENABLE_LEADER_ELECTION || '').trim().toLowerCase();
  if (raw === 'false' || raw === '0') return false;
  return ENABLE_NEON_BRIDGE;
})();

const IS_CLOUD_MOBILE_MODE = Boolean(
  (process.env.CLOUD_API_URL || '').trim() && (process.env.MOBILE_TOKEN || '').trim()
);
const cloudBridge = IS_CLOUD_MOBILE_MODE ? new CloudMobileBridge() : null;

let bridgeActive = false;
let isShuttingDown = false;

const election = new LeaderElection({
  getSentCount: () => waPool.totalSentCount,
  onBecomeLeader: async () => {
    if (isShuttingDown) return;
    const savedCount = await election.loadSavedSentCount();
    if (savedCount > waPool.totalSentCount) {
      waPool.totalSentCount = savedCount;
    }
    await waPool.initExistingSessions();
    if (ENABLE_NEON_BRIDGE) {
      const started = await startNeonBridge();
      bridgeActive = Boolean(started);
    }
  },
  onLoseLeadership: async () => {
    stopNeonBridge();
    bridgeActive = false;
    waPool.shutdownAll();
  },
});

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
  const nodeState = IS_CLOUD_MOBILE_MODE ? cloudBridge.getState() : election.getState();
  if (IS_CLOUD_MOBILE_MODE ? nodeState.isLeader : (!ENABLE_LEADER_ELECTION || nodeState.isLeader)) {
    waPool.ensureAliveAll();
  }
  const sessions = waPool.getAllStatuses();
  const connectedCount = sessions.filter((s) => s.connected).length;
  res.json({
    ok: true,
    service: 'whatsapp-otp-worker',
    role: IS_CLOUD_MOBILE_MODE ? nodeState.role : (ENABLE_LEADER_ELECTION ? nodeState.role : 'ACTIVE'),
    nodeId: nodeState.nodeId,
    nodeName: nodeState.nodeName,
    leaderName: nodeState.leaderName,
    standbyCount: nodeState.standbyCount,
    sessionsCount: sessions.length,
    connectedCount,
    otpSentCount: waPool.totalSentCount,
    bridgeActive: IS_CLOUD_MOBILE_MODE ? true : bridgeActive,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// Local loopback status endpoint for the Android Mobile Worker App UI
app.get('/node-status', (req, res) => {
  const ip = req.socket?.remoteAddress || '';
  const isLoopback = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
  if (!isLoopback) {
    return requireWorkerSecret(req, res, () => sendNodeStatus(res));
  }
  return sendNodeStatus(res);
});

// Local loopback graceful shutdown endpoint for the Android Mobile Worker App Stop button
app.post('/shutdown', (req, res) => {
  const ip = req.socket?.remoteAddress || '';
  const isLoopback = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
  if (!isLoopback) {
    return res.status(403).json({ error: 'Loopback only.' });
  }
  res.json({ ok: true, message: 'Shutting down gracefully and releasing leader lease...' });
  setTimeout(() => shutdown('APP_STOP'), 100);
});

// Local loopback keepalive triggered by Android Foreground Service / NetworkCallback
app.post('/keepalive', async (req, res) => {
  const ip = req.socket?.remoteAddress || '';
  const isLoopback = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
  if (!isLoopback) {
    return res.status(403).json({ error: 'Loopback only.' });
  }
  const nodeState = IS_CLOUD_MOBILE_MODE ? cloudBridge.getState() : election.getState();
  if (IS_CLOUD_MOBILE_MODE) {
    if (nodeState.isLeader) waPool.ensureAliveAll();
    cloudBridge.heartbeat().catch(() => {});
  } else if (!ENABLE_LEADER_ELECTION || nodeState.isLeader) {
    waPool.ensureAliveAll();
    forceHeartbeat().catch(() => {});
  }
  return res.json({ ok: true, role: nodeState.role, bridgeActive: IS_CLOUD_MOBILE_MODE ? true : bridgeActive });
});

// Local loopback Activity Logs endpoint for the Android Mobile App Activity Logs tab
app.get('/activity-logs', async (req, res) => {
  const ip = req.socket?.remoteAddress || '';
  const isLoopback = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
  if (!isLoopback) {
    return requireWorkerSecret(req, res, () => handleActivityLogs(req, res));
  }
  return handleActivityLogs(req, res);
});

async function handleActivityLogs(req, res) {
  try {
    const rawCat = String(req.query.category || 'ALL').trim().toUpperCase();
    const limit = Math.min(100, Math.max(10, Number(req.query.limit || 50)));

    if (IS_CLOUD_MOBILE_MODE) {
      const logs = await cloudBridge.fetchActivityLogs(rawCat, limit);
      return res.json({ ok: true, logs });
    }

    const pool = await getPgPool();
    if (!pool) {
      return res.json({ ok: true, logs: [] });
    }
    const validCategories = ['OTP', 'WHATSAPP', 'AUTH', 'API_KEY'];

    let rows;
    if (validCategories.includes(rawCat)) {
      const result = await pool.query(
        `SELECT id, category, actor, target, action, status, code, detail, created_at
         FROM activity_logs
         WHERE category = $1
         ORDER BY created_at DESC
         LIMIT $2`,
        [rawCat, limit]
      );
      rows = result.rows;
    } else {
      const result = await pool.query(
        `SELECT id, category, actor, target, action, status, code, detail, created_at
         FROM activity_logs
         ORDER BY created_at DESC
         LIMIT $1`,
        [limit]
      );
      rows = result.rows;
    }

    return res.json({
      ok: true,
      logs: rows.map((r) => ({
        id: String(r.id),
        category: String(r.category || 'OTP'),
        actor: String(r.actor || ''),
        target: String(r.target || ''),
        action: String(r.action || ''),
        status: String(r.status || 'SUCCESS'),
        code: String(r.code || ''),
        detail: r.detail ? String(r.detail) : '',
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
      })),
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'Failed to load logs', logs: [] });
  }
}

function sendNodeStatus(res) {
  const nodeState = IS_CLOUD_MOBILE_MODE ? cloudBridge.getState() : election.getState();
  const sessions = waPool.getAllStatuses().map((s) => ({
    sessionId: s.sessionId,
    status: s.status,
    connected: s.connected,
    phone: s.user?.phone || null,
    name: s.user?.name || null,
    avatarDataUrl: s.user?.avatarDataUrl || null,
    qrDataUrl: s.status === 'WAITING_QR' ? (s.qrDataUrl || null) : null,
    lastError: s.lastError || null,
  }));
  res.json({
    ok: true,
    ...nodeState,
    bridgeActive: IS_CLOUD_MOBILE_MODE ? true : bridgeActive,
    otpSentCount: waPool.totalSentCount,
    uptimeSeconds: Math.floor(process.uptime()),
    sessions,
    timestamp: new Date().toISOString(),
  });
}

app.get('/', (_req, res) => {
  const nodeState = election.getState();
  res.json({
    ok: true,
    service: 'whatsapp-otp-worker',
    role: ENABLE_LEADER_ELECTION ? nodeState.role : 'ACTIVE',
    nodeName: nodeState.nodeName,
    message: 'WhatsApp OTP Worker is operational (multi-session + failover mode).',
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

// Link with phone number instead (8-character WhatsApp pairing code)
// Accessible via loopback (Android App UI) or protected by WORKER_SECRET
app.post('/pair-code', async (req, res) => {
  const ip = req.socket?.remoteAddress || '';
  const isLoopback = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
  const handler = async () => {
    const fallbackSession = IS_CLOUD_MOBILE_MODE && cloudBridge?.userId ? cloudBridge.userId : 'default';
    const sessionId = String(req.body?.sessionId || req.query.sessionId || fallbackSession);
    const phone = String(req.body?.phone || '').trim();
    if (!phone) {
      return res.status(400).json({ ok: false, error: 'Phone number is required.' });
    }
    try {
      const result = await waPool.requestPairingCode(sessionId, phone);
      return res.json({ ok: true, ...result });
    } catch (err) {
      const statusCode = Number(err?.statusCode) || 500;
      return res.status(statusCode).json({
        ok: false,
        error: err?.message || 'Failed to generate WhatsApp pairing code.',
      });
    }
  };
  if (isLoopback) return handler();
  return requireWorkerSecret(req, res, handler);
});

const server = app.listen(PORT, '0.0.0.0', async () => {
  const nodeLabel = IS_CLOUD_MOBILE_MODE ? cloudBridge.nodeName : election.nodeName;
  console.log(`[SERVER] WhatsApp Worker listening on port ${PORT} (node=${nodeLabel}, mode=${IS_CLOUD_MOBILE_MODE ? 'cloud-saas' : 'direct-pg'})`);
  if (IS_CLOUD_MOBILE_MODE) {
    cloudBridge.start().catch((err) => {
      console.error('[CLOUD] Failed to start cloud mobile bridge:', err.message);
    });
  } else if (ENABLE_LEADER_ELECTION) {
    election.start().catch((err) => {
      console.error('[LEADER] Failed to start leader election:', err.message);
    });
  } else {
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
  }
});

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[SERVER] Received ${signal}, shutting down gracefully...`);
  const forceExitTimer = setTimeout(() => process.exit(0), 5000);
  forceExitTimer.unref();
  try {
    if (IS_CLOUD_MOBILE_MODE) {
      await cloudBridge.stop();
    } else if (ENABLE_LEADER_ELECTION) {
      await election.stop();
    } else {
      stopNeonBridge();
      waPool.shutdownAll();
    }
  } catch {
    // ignore
  }
  server.close(async () => {
    await closeDbConnection();
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Prevent transient Baileys / WebSocket / fetch rejections from terminating Node 24 on Android!
process.on('unhandledRejection', (reason) => {
  console.error('[SERVER] Caught unhandledRejection (process kept alive):', reason instanceof Error ? reason.message : reason);
});
process.on('uncaughtException', (err) => {
  console.error('[SERVER] Caught uncaughtException (process kept alive):', err?.message || err);
});
