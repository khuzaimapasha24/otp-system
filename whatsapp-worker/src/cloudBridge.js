import os from 'node:os';
import { waPool } from './whatsapp.js';

export class CloudMobileBridge {
  constructor() {
    this.baseUrl = (process.env.CLOUD_API_URL || '').trim().replace(/\/+$/, '');
    this.token = (process.env.MOBILE_TOKEN || '').trim();
    this.userId = (process.env.MOBILE_USER_ID || '').trim();
    this.nodeId = (process.env.WORKER_NODE_ID || `mob-${os.hostname()}`).trim();
    this.nodeName = (process.env.WORKER_NODE_NAME || os.hostname() || 'Android Phone').trim();
    this.platform = (process.env.WORKER_PLATFORM || `${os.platform()}/${os.arch()}`).trim();

    this.role = 'STARTING';
    this.isLeader = false;
    this.leaderName = null;
    this.onlineNodes = [];
    this.lastError = null;
    this.authRevoked = false;

    this.stopped = false;
    this.heartbeatTimer = null;
    this.pollTimer = null;
    this.unsubscribeState = null;
    this.heartbeatInFlight = false;
    this.heartbeatStartedAt = 0;
    this.pendingStatePush = false;
    this.pollInFlight = false;
    this.pollStartedAt = 0;
  }

  async api(path, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs || 15000);
    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        method: options.method || 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.token}`,
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        this.authRevoked = true;
        this.lastError = data?.error || 'Session expired. Please sign in again.';
      }
      if (!res.ok) {
        throw Object.assign(new Error(data?.error || `HTTP ${res.status}`), { statusCode: res.status });
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  getState() {
    return {
      nodeId: this.nodeId,
      nodeName: this.nodeName,
      platform: this.platform,
      role: this.role,
      isLeader: this.isLeader,
      leaderName: this.leaderName,
      standbyCount: Math.max(0, this.onlineNodes.length - 1),
      onlineNodes: this.onlineNodes,
      lastError: this.lastError,
      authRevoked: this.authRevoked,
    };
  }

  async start() {
    this.stopped = false;
    console.log(`[CLOUD] Starting isolated Mobile SaaS worker (user=${this.userId}, node=${this.nodeName})`);

    // Ensure userId is confirmed from server if not provided
    if (!this.userId) {
      try {
        const me = await this.api('/api/mobile/me');
        if (me?.user?.id) this.userId = String(me.user.id);
      } catch (err) {
        this.lastError = err.message;
        console.error('[CLOUD] Failed verifying mobile token:', err.message);
      }
    }

    this.unsubscribeState = waPool.onStateChange((snapshot) => {
      if (snapshot.sessionId === this.userId && this.isLeader) {
        this.heartbeat(snapshot);
      }
    });

    await this.heartbeat();

    this.heartbeatTimer = setInterval(() => {
      this.heartbeat();
    }, 10000);

    const pollIntervalMs = Math.max(1000, Number(process.env.CLOUD_POLL_INTERVAL_MS || 1500));
    this.pollTimer = setInterval(() => {
      this.pollJobs();
    }, pollIntervalMs);
  }

  async heartbeat(explicitSnapshot = null) {
    if (this.stopped || this.authRevoked) return;
    if (this.heartbeatInFlight) {
      if (Date.now() - this.heartbeatStartedAt < 20000) {
        this.pendingStatePush = true;
        return;
      }
    }
    this.heartbeatInFlight = true;
    this.heartbeatStartedAt = Date.now();

    try {
      const snap =
        explicitSnapshot ||
        (this.isLeader && this.userId ? waPool.getSession(this.userId, { autoStart: false }).getStatus() : null);

      const res = await this.api('/api/mobile/heartbeat', {
        method: 'POST',
        body: {
          nodeId: this.nodeId,
          nodeName: this.nodeName,
          platform: this.platform,
          otpSentCount: waPool.totalSentCount,
          sessionSnapshot: snap
            ? {
                status: snap.status,
                connected: snap.connected,
                qrDataUrl: snap.qrDataUrl || null,
                pairingCode: snap.pairingCode || null,
                pairingPhone: snap.pairingPhone || null,
                user: snap.user || null,
                lastError: snap.lastError || null,
                queueLength: snap.queueLength || 0,
              }
            : null,
        },
      });

      const wasLeader = this.isLeader;
      this.isLeader = Boolean(res.isLeader);
      this.role = this.isLeader ? 'ACTIVE' : 'STANDBY';
      this.leaderName = res.leaderName || this.nodeName;
      this.onlineNodes = Array.isArray(res.onlineNodes) ? res.onlineNodes : [];
      this.lastError = null;

      if (Number(res.savedOtpSentCount || 0) > waPool.totalSentCount) {
        waPool.totalSentCount = Number(res.savedOtpSentCount);
      }

      if (!wasLeader && this.isLeader && this.userId) {
        console.log(`[CLOUD] Elected ACTIVE LEADER for user ${this.userId}! Starting personal WhatsApp session...`);
        waPool.getSession(this.userId, { autoStart: true });
      } else if (wasLeader && !this.isLeader) {
        console.warn(`[CLOUD] Leadership taken over by "${this.leaderName}"; switching to HOT STANDBY.`);
        waPool.shutdownAll();
      }
    } catch (err) {
      this.lastError = err.message;
      console.warn('[CLOUD] Heartbeat warning:', err.message);
    } finally {
      this.heartbeatInFlight = false;
      if (this.pendingStatePush && !this.stopped) {
        this.pendingStatePush = false;
        setImmediate(() => this.heartbeat());
      }
    }
  }

  async pollJobs() {
    if (this.stopped || !this.isLeader || this.authRevoked || !this.userId) return;
    if (this.pollInFlight) {
      if (Date.now() - this.pollStartedAt < 20000) return;
    }
    this.pollInFlight = true;
    this.pollStartedAt = Date.now();

    try {
      const res = await this.api('/api/mobile/jobs', {
        method: 'POST',
        body: { action: 'poll' },
        timeoutMs: 12000,
      });
      const jobs = Array.isArray(res.jobs) ? res.jobs : [];
      if (jobs.length > 0) {
        await Promise.allSettled(jobs.map((job) => this.executeJob(job)));
        await this.heartbeat();
      }
    } catch (err) {
      console.warn('[CLOUD] Job poll warning:', err.message);
    } finally {
      this.pollInFlight = false;
    }
  }

  async executeJob(job) {
    const payload =
      typeof job.payload === 'string' ? JSON.parse(job.payload || '{}') : (job.payload || {});
    // Strictly enforce own userId even locally
    const sessionId = this.userId;

    try {
      let result = { ok: true };
      if (job.type === 'SEND') {
        const { phone, message } = payload;
        if (!phone || !message || typeof message !== 'string') {
          throw Object.assign(new Error('Both phone and message are required.'), { statusCode: 400 });
        }
        const sendRes = await waPool.enqueueSend(sessionId, phone, message);
        result = { ok: true, ...sendRes };
      } else if (job.type === 'LOGOUT') {
        await waPool.logout(sessionId);
        result = { ok: true, message: 'WhatsApp session disconnected. Preparing a new QR code.' };
      } else if (job.type === 'RECONNECT') {
        await waPool.reconnect(sessionId);
        result = { ok: true, message: 'Reconnecting WhatsApp session...' };
      } else if (job.type === 'PAIR_CODE') {
        const pairRes = await waPool.requestPairingCode(sessionId, payload.phone);
        result = { ok: true, ...pairRes };
      } else if (job.type === 'STATUS') {
        result = waPool.getStatus(sessionId);
      } else {
        throw Object.assign(new Error(`Unsupported job type: ${job.type}`), { statusCode: 400 });
      }

      await this.api('/api/mobile/jobs', {
        method: 'POST',
        body: { action: 'complete', jobId: job.id, ok: true, httpStatus: 200, result },
      });
    } catch (err) {
      await this.api('/api/mobile/jobs', {
        method: 'POST',
        body: {
          action: 'complete',
          jobId: job.id,
          ok: false,
          httpStatus: Number(err?.statusCode) || 500,
          errorMessage: err?.message || 'Failed to execute job.',
        },
      }).catch(() => {});
    }
  }

  async fetchActivityLogs(category = 'ALL', limit = 60) {
    const res = await this.api(
      `/api/mobile/activity-logs?category=${encodeURIComponent(category)}&limit=${encodeURIComponent(limit)}`
    );
    return Array.isArray(res.logs) ? res.logs : [];
  }

  async stop() {
    this.stopped = true;
    if (this.unsubscribeState) {
      this.unsubscribeState();
      this.unsubscribeState = null;
    }
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.heartbeatTimer = null;
    this.pollTimer = null;

    waPool.shutdownAll();

    if (this.token && this.baseUrl) {
      await this.api('/api/mobile/heartbeat', {
        method: 'POST',
        body: { nodeId: this.nodeId, releaseLease: true },
        timeoutMs: 5000,
      }).catch(() => {});
    }
  }
}
