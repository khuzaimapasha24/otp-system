import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import { loadAuthState } from './postgresAuthState.js';

const logger = pino({ level: process.env.LOG_LEVEL || 'warn' });

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizePhone(input) {
  let digits = String(input || '').replace(/\D/g, '');
  // Auto-normalize Pakistani local mobile format (03XXXXXXXXX -> 923XXXXXXXXX)
  if (digits.length === 11 && digits.startsWith('03')) {
    digits = `92${digits.slice(1)}`;
  }
  return digits;
}

class WhatsAppManager {
  constructor() {
    this.sock = null;
    this.clearAuthState = null;
    this.status = 'INITIALIZING'; // INITIALIZING | WAITING_QR | CONNECTED | DISCONNECTED
    this.qr = null;
    this.qrDataUrl = null;
    this.user = null;
    this.storageMode = 'unknown';
    this.lastError = null;
    this.reconnectTimer = null;
    this.reconnectAttempt = 0;
    this.isStarting = false;

    // Serial send queue with natural pacing to protect the WhatsApp account
    this.sendQueue = [];
    this.isProcessingQueue = false;
    this.jidCache = new Map();
    this.stateListeners = new Set();
  }

  onStateChange(listener) {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  emitState() {
    const snapshot = this.getStatus();
    for (const listener of this.stateListeners) {
      try {
        listener(snapshot);
      } catch {
        // ignore listener errors
      }
    }
  }

  getStatus() {
    return {
      status: this.status,
      connected: this.status === 'CONNECTED',
      qrDataUrl: this.status === 'WAITING_QR' ? this.qrDataUrl : null,
      user: this.user,
      storageMode: this.storageMode,
      lastError: this.lastError,
      queueLength: this.sendQueue.length,
      timestamp: new Date().toISOString(),
    };
  }

  async start() {
    if (this.isStarting) return;
    this.isStarting = true;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    try {
      this.status = 'INITIALIZING';
      this.lastError = null;

      const { state, saveCreds, clearState, storageMode } = await loadAuthState();
      this.clearAuthState = clearState;
      this.storageMode = storageMode;

      let version;
      try {
        const latest = await fetchLatestBaileysVersion();
        version = latest.version;
      } catch {
        version = [2, 3000, 1015901307];
      }

      const sock = makeWASocket({
        version,
        auth: {
          creds: state.creds,
          keys: makeCacheableSignalKeyStore(state.keys, logger),
        },
        logger,
        browser: Browsers.ubuntu('OTP Service'),
        syncFullHistory: false,
        markOnlineOnConnect: false,
        generateHighQualityLinkPreview: false,
        connectTimeoutMs: 30000,
        defaultQueryTimeoutMs: 30000,
      });

      this.sock = sock;

      sock.ev.on('creds.update', async () => {
        try {
          await saveCreds();
        } catch (err) {
          this.lastError = `Failed to persist credentials: ${err.message}`;
          console.error('[WA] Failed saving credentials:', err);
        }
      });

      sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          this.qr = qr;
          this.status = 'WAITING_QR';
          this.user = null;
          this.lastError = null;
          try {
            this.qrDataUrl = await QRCode.toDataURL(qr, {
              width: 320,
              margin: 2,
              errorCorrectionLevel: 'M',
              color: { dark: '#090d16', light: '#ffffff' },
            });
          } catch (err) {
            this.lastError = `Failed to render QR code: ${err.message}`;
          }
          console.log('[WA] QR code ready for pairing.');
          this.emitState();
        }

        if (connection === 'open') {
          this.status = 'CONNECTED';
          this.qr = null;
          this.qrDataUrl = null;
          this.lastError = null;
          this.reconnectAttempt = 0;

          const rawId = sock.user?.id || '';
          const cleanPhone = rawId.split(':')[0].split('@')[0];
          this.user = {
            id: rawId,
            phone: cleanPhone,
            name: sock.user?.name || 'WhatsApp Device',
          };
          console.log(`[WA] Connected as +${cleanPhone} (storage: ${this.storageMode})`);
          this.emitState();
        }

        if (connection === 'close') {
          const statusCode = lastDisconnect?.error?.output?.statusCode;
          const reason = lastDisconnect?.error?.message || `Code ${statusCode ?? 'unknown'}`;

          this.sock = null;
          this.qr = null;
          this.qrDataUrl = null;
          this.user = null;

          // WhatsApp requires a one-time socket restart immediately after initial QR pairing
          if (statusCode === DisconnectReason.restartRequired) {
            console.log('[WA] Pairing complete; restarting socket to finalize connection...');
            this.status = 'INITIALIZING';
            this.lastError = null;
            this.reconnectAttempt = 0;
            this.emitState();
            this.scheduleReconnect(600);
            return;
          }

          console.warn(`[WA] Connection closed: ${reason}`);
          this.status = 'DISCONNECTED';

          const isLoggedOut = statusCode === DisconnectReason.loggedOut;
          if (isLoggedOut) {
            this.lastError = 'Device was logged out. Generating a new QR code...';
            this.emitState();
            try {
              if (this.clearAuthState) {
                await this.clearAuthState();
              }
            } catch (err) {
              console.error('[WA] Failed clearing auth state:', err);
            }
            this.reconnectAttempt = 0;
            this.scheduleReconnect(1500);
          } else {
            this.lastError = `Connection interrupted (${reason}). Reconnecting...`;
            this.emitState();
            this.reconnectAttempt += 1;
            const delay = Math.min(3000 * this.reconnectAttempt, 15000);
            this.scheduleReconnect(delay);
          }
        }
      });
    } catch (err) {
      this.status = 'DISCONNECTED';
      this.lastError = `Startup error: ${err.message}`;
      console.error('[WA] Startup error:', err);
      this.scheduleReconnect(5000);
    } finally {
      this.isStarting = false;
    }
  }

  scheduleReconnect(delayMs) {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.start();
    }, delayMs);
  }

  async logout() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    try {
      if (this.sock) {
        await this.sock.logout().catch(() => {});
        this.sock.end?.(undefined);
        this.sock = null;
      }
    } finally {
      if (this.clearAuthState) {
        await this.clearAuthState();
      }
      this.status = 'INITIALIZING';
      this.qr = null;
      this.qrDataUrl = null;
      this.user = null;
      this.lastError = null;
      this.scheduleReconnect(1200);
    }
  }

  async reconnect() {
    if (this.sock) {
      try {
        this.sock.end?.(undefined);
      } catch {
        // ignore socket close errors
      }
      this.sock = null;
    }
    this.reconnectAttempt = 0;
    await this.start();
  }

  enqueueSend(phone, message) {
    return new Promise((resolve, reject) => {
      if (this.status !== 'CONNECTED' || !this.sock) {
        return reject(
          Object.assign(
            new Error('WhatsApp is not connected. Please scan the QR code from the dashboard first.'),
            { statusCode: 503 }
          )
        );
      }

      const normalized = normalizePhone(phone);
      if (normalized.length < 10 || normalized.length > 15) {
        return reject(
          Object.assign(
            new Error('Invalid phone number. Provide a valid number with country code (e.g., 923001234567).'),
            { statusCode: 400 }
          )
        );
      }

      if (this.sendQueue.length >= 50) {
        return reject(
          Object.assign(new Error('Message queue is full. Please retry in a few seconds.'), {
            statusCode: 429,
          })
        );
      }

      this.sendQueue.push({ phone: normalized, message, resolve, reject });
      this.processQueue();
    });
  }

  async processQueue() {
    if (this.isProcessingQueue) return;
    this.isProcessingQueue = true;

    while (this.sendQueue.length > 0) {
      const job = this.sendQueue.shift();
      try {
        if (this.status !== 'CONNECTED' || !this.sock) {
          throw Object.assign(
            new Error('WhatsApp disconnected while processing the queue. Please wait for reconnection.'),
            { statusCode: 503 }
          );
        }

        const t0 = Date.now();
        const jid = `${job.phone}@s.whatsapp.net`;
        const cached = this.jidCache.get(job.phone);
        let targetJid = cached && cached.expiresAt > Date.now() ? cached.jid : null;

        if (!targetJid) {
          const checkPromise = this.sock.onWhatsApp(jid);
          const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve('TIMEOUT'), 6000));
          const results = await Promise.race([checkPromise, timeoutPromise]);

          if (results === 'TIMEOUT') {
            targetJid = jid;
          } else {
            const check = Array.isArray(results) ? results[0] : null;
            if (!check?.exists) {
              throw Object.assign(
                new Error(`The phone number +${job.phone} is not registered on WhatsApp.`),
                { statusCode: 400 }
              );
            }
            targetJid = check.jid || jid;
            this.jidCache.set(job.phone, {
              jid: targetJid,
              expiresAt: Date.now() + 24 * 60 * 60 * 1000,
            });
          }
        }

        const sent = await this.sock.sendMessage(targetJid, { text: job.message });
        const masked = `+${job.phone.slice(0, 4)}****${job.phone.slice(-3)}`;
        console.log(`[WA] Sent message to ${masked} in ${Date.now() - t0}ms`);
        job.resolve({
          messageId: sent?.key?.id || null,
          jid: targetJid,
          phone: job.phone,
        });
      } catch (err) {
        job.reject(err);
      }

      // Natural pacing between consecutive sends to protect the WhatsApp account
      if (this.sendQueue.length > 0) {
        const jitter = 1200 + Math.floor(Math.random() * 800);
        await sleep(jitter);
      }
    }

    this.isProcessingQueue = false;
  }
}

export const waManager = new WhatsAppManager();
