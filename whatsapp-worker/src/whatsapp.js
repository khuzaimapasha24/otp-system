import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  jidNormalizedUser,
  makeCacheableSignalKeyStore,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import {
  listStoredSessionIds,
  loadAuthState,
  sanitizeSessionId,
} from './postgresAuthState.js';

const logger = pino({ level: process.env.LOG_LEVEL || 'warn' });

// Cache Baileys WA Web version for 6 hours so reconnects & pairing don't block on GitHub HTTP calls
let cachedWaVersion = null;
let cachedWaVersionAt = 0;

async function getCachedWaVersion() {
  if (cachedWaVersion && Date.now() - cachedWaVersionAt < 6 * 60 * 60 * 1000) {
    return cachedWaVersion;
  }
  try {
    const latest = await fetchLatestBaileysVersion();
    cachedWaVersion = latest.version;
    cachedWaVersionAt = Date.now();
    return cachedWaVersion;
  } catch {
    return cachedWaVersion || [2, 3000, 1027934701];
  }
}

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

class WhatsAppSession {
  constructor(sessionId, onStateChange) {
    this.sessionId = sanitizeSessionId(sessionId);
    this.onStateChangeCallback = onStateChange;
    this.sock = null;
    this.clearAuthState = null;
    this.status = 'INITIALIZING'; // INITIALIZING | WAITING_QR | CONNECTED | DISCONNECTED
    this.qr = null;
    this.qrDataUrl = null;
    this.pairingCode = null;
    this.pairingPhone = null;
    this.pairingRequestedOnSock = false;
    this.saveCredsFn = null;
    this.credsSaveChain = Promise.resolve();
    this.user = null;
    this.storageMode = 'unknown';
    this.lastError = null;
    this.reconnectTimer = null;
    this.reconnectAttempt = 0;
    this.isStarting = false;
    this.started = false;

    this.sendQueue = [];
    this.isProcessingQueue = false;
    this.jidCache = new Map();
    this.avatarRetryTimer = null;
    this.avatarFetchInFlight = false;
    this.avatarFetchedAt = 0;
  }

  emitState() {
    if (this.onStateChangeCallback) {
      try {
        this.onStateChangeCallback(this.getStatus());
      } catch {
        // ignore listener errors
      }
    }
  }

  getStatus() {
    const isActuallyConnected = this.status === 'CONNECTED' && Boolean(this.sock);
    return {
      sessionId: this.sessionId,
      status: isActuallyConnected ? 'CONNECTED' : this.status === 'CONNECTED' ? 'DISCONNECTED' : this.status,
      connected: isActuallyConnected,
      qrDataUrl: this.status === 'WAITING_QR' ? this.qrDataUrl : null,
      pairingCode: !isActuallyConnected ? this.pairingCode : null,
      pairingPhone: !isActuallyConnected ? this.pairingPhone : null,
      user: isActuallyConnected ? this.user : null,
      storageMode: this.storageMode,
      lastError: this.lastError,
      queueLength: this.sendQueue.length,
      timestamp: new Date().toISOString(),
    };
  }

  queueCredsSave(saveFn = this.saveCredsFn) {
    if (!saveFn) return this.credsSaveChain;
    this.credsSaveChain = this.credsSaveChain
      .then(() => saveFn())
      .catch((err) => {
        this.lastError = `Failed to persist credentials: ${err.message}`;
        console.error(`[WA:${this.sessionId}] Failed saving credentials:`, err.message);
      });
    return this.credsSaveChain;
  }

  async flushCredsSave() {
    if (this.saveCredsFn) {
      await this.queueCredsSave(this.saveCredsFn);
    } else {
      await this.credsSaveChain;
    }
  }

  cleanupSocket(targetSock = this.sock) {
    if (!targetSock) return;
    if (this.sock === targetSock) {
      this.sock = null;
    }
    if (this.avatarRetryTimer) {
      clearTimeout(this.avatarRetryTimer);
      this.avatarRetryTimer = null;
    }
    try {
      targetSock.ev?.removeAllListeners?.('connection.update');
      targetSock.ev?.removeAllListeners?.('creds.update');
    } catch {
      // ignore
    }
    try {
      targetSock.end?.(undefined);
    } catch {
      // ignore socket close errors
    }
  }

  async start() {
    if (this.isStarting) return;
    this.isStarting = true;
    this.started = true;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    // Always close and detach any previous socket before opening a new one
    this.cleanupSocket(this.sock);

    try {
      this.status = 'INITIALIZING';
      this.lastError = null;

      const { state, saveCreds, clearState, storageMode } = await loadAuthState(this.sessionId);
      this.saveCredsFn = saveCreds;
      this.clearAuthState = clearState;
      this.storageMode = storageMode;

      const version = await getCachedWaVersion();

      const sock = makeWASocket({
        version,
        auth: {
          creds: state.creds,
          keys: makeCacheableSignalKeyStore(state.keys, logger),
        },
        logger,
        browser: Browsers.ubuntu('Chrome'),
        syncFullHistory: false,
        markOnlineOnConnect: false,
        generateHighQualityLinkPreview: false,
        connectTimeoutMs: 30000,
        defaultQueryTimeoutMs: 30000,
      });

      this.sock = sock;
      this.pairingRequestedOnSock = false;

      sock.ev.on('creds.update', () => {
        // Always persist credentials sequentially even if a 515 restartRequired fires milliseconds later!
        this.queueCredsSave(saveCreds);
      });

      sock.ev.on('connection.update', async (update) => {
        // Ignore events from any superseded/stale socket so it cannot wipe out a live session
        if (this.sock !== sock) return;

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
          console.log(`[WA:${this.sessionId}] QR code ready for pairing.`);
          this.emitState();
        }

        if (connection === 'open') {
          this.status = 'CONNECTED';
          this.qr = null;
          this.qrDataUrl = null;
          this.pairingCode = null;
          this.pairingPhone = null;
          this.pairingRequestedOnSock = false;
          this.lastError = null;
          this.reconnectAttempt = 0;

          const rawId = sock.user?.id || '';
          const cleanPhone = rawId.split(':')[0].split('@')[0];
          this.user = {
            id: rawId,
            phone: cleanPhone,
            name: sock.user?.name || 'WhatsApp Device',
            avatarUrl: null,
            avatarDataUrl: null,
          };
          this.avatarFetchedAt = 0;
          console.log(`[WA:${this.sessionId}] Connected as +${cleanPhone} (${this.storageMode})`);
          this.emitState();
          this.refreshProfilePicture(sock, true);
        }

        if (connection === 'close') {
          const statusCode = lastDisconnect?.error?.output?.statusCode;
          const reason = lastDisconnect?.error?.message || `Code ${statusCode ?? 'unknown'}`;

          // CRITICAL: Flush any in-flight creds.update write BEFORE cleaning up or restarting socket!
          if (statusCode === DisconnectReason.restartRequired) {
            console.log(`[WA:${this.sessionId}] Pairing complete (515); flushing creds before reconnect...`);
            await this.flushCredsSave();
            this.cleanupSocket(sock);
            this.qr = null;
            this.qrDataUrl = null;
            this.pairingCode = null;
            this.pairingPhone = null;
            this.user = null;
            this.status = 'INITIALIZING';
            this.lastError = null;
            this.reconnectAttempt = 0;
            this.emitState();
            this.scheduleReconnect(1200);
            return;
          }

          this.cleanupSocket(sock);
          this.qr = null;
          this.qrDataUrl = null;
          this.user = null;

          console.warn(`[WA:${this.sessionId}] Connection closed: ${reason}`);
          this.status = 'DISCONNECTED';

          const isLoggedOut = statusCode === DisconnectReason.loggedOut;
          const isReplaced = statusCode === DisconnectReason.connectionReplaced;

          if (isLoggedOut) {
            this.lastError = 'Device was logged out. Generating a new QR code...';
            this.emitState();
            try {
              if (this.clearAuthState) {
                await this.clearAuthState();
              }
            } catch (err) {
              console.error(`[WA:${this.sessionId}] Failed clearing auth state:`, err);
            }
            this.reconnectAttempt = 0;
            this.scheduleReconnect(1500);
          } else if (isReplaced) {
            this.lastError =
              'WhatsApp session was replaced by another running worker instance. Stop any duplicate worker and click Reconnect.';
            console.error(`[WA:${this.sessionId}] Connection replaced by another instance.`);
            this.emitState();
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
      console.error(`[WA:${this.sessionId}] Startup error:`, err);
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
        const activeSock = this.sock;
        await activeSock.logout().catch(() => {});
        this.cleanupSocket(activeSock);
      }
    } finally {
      if (this.clearAuthState) {
        await this.clearAuthState();
      }
      this.status = 'INITIALIZING';
      this.qr = null;
      this.qrDataUrl = null;
      this.pairingCode = null;
      this.pairingPhone = null;
      this.pairingRequestedOnSock = false;
      this.user = null;
      this.lastError = null;
      this.emitState();
      this.scheduleReconnect(1200);
    }
  }

  async reconnect() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.cleanupSocket(this.sock);
    this.pairingCode = null;
    this.pairingPhone = null;
    this.pairingRequestedOnSock = false;
    this.reconnectAttempt = 0;
    await this.start();
  }

  async requestPairingCode(rawPhone) {
    const phone = normalizePhone(rawPhone);
    if (phone.length < 10 || phone.length > 15) {
      throw Object.assign(
        new Error('Enter a valid WhatsApp phone number with country code (e.g. +923001234567 or 03001234567).'),
        { statusCode: 400 }
      );
    }

    if (this.status === 'CONNECTED' && this.sock) {
      throw Object.assign(
        new Error('WhatsApp is already connected. Disconnect first to pair a different number.'),
        { statusCode: 400 }
      );
    }

    // Only restart socket if we don't already have a fresh WAITING_QR socket,
    // or if a previous pairing code already mutated creds.me on this socket.
    const needsFreshSocket =
      !this.sock ||
      this.pairingRequestedOnSock ||
      (this.status !== 'WAITING_QR' && this.status !== 'INITIALIZING');

    if (needsFreshSocket) {
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      this.cleanupSocket(this.sock);
      if (this.clearAuthState && this.pairingRequestedOnSock) {
        await this.clearAuthState().catch(() => {});
      }
      this.pairingCode = null;
      this.pairingPhone = null;
      this.pairingRequestedOnSock = false;
      this.reconnectAttempt = 0;
      await this.start();
    } else if (!this.started) {
      await this.start();
    }

    // Wait up to 15s for the WebSocket handshake to reach WAITING_QR (instant if already WAITING_QR!)
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      if (this.status === 'CONNECTED') {
        throw Object.assign(new Error('WhatsApp is already connected.'), { statusCode: 400 });
      }
      if (this.sock && this.status === 'WAITING_QR') {
        break;
      }
      await sleep(250);
    }

    if (!this.sock || this.sock.authState?.creds?.registered) {
      throw Object.assign(
        new Error('WhatsApp pairing socket is not ready yet. Please retry in a few seconds.'),
        { statusCode: 503 }
      );
    }

    try {
      this.pairingRequestedOnSock = true;
      const rawCode = String(await this.sock.requestPairingCode(phone)).trim().toUpperCase();
      const cleanCode = rawCode.replace(/[^A-Z0-9]/g, '');
      const formattedCode =
        cleanCode.length === 8
          ? `${cleanCode.slice(0, 4)}-${cleanCode.slice(4)}`
          : rawCode;
      this.pairingCode = cleanCode;
      this.pairingPhone = phone;
      console.log(`[WA:${this.sessionId}] Pairing code issued for +${phone}`);
      // Sync pairingCode immediately to Web Portal via wa_worker_state!
      this.emitState();
      return {
        code: cleanCode,
        formattedCode,
        phone,
      };
    } catch (err) {
      this.pairingRequestedOnSock = false;
      throw Object.assign(
        new Error(err?.message || 'Failed to generate WhatsApp pairing code. Please try again.'),
        { statusCode: 502 }
      );
    }
  }

  async downloadImageAsDataUrl(url, maxBytes = 250 * 1024) {
    if (!url || typeof url !== 'string') return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      const contentType = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
      if (!contentType.startsWith('image/')) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0 || buf.length > maxBytes) return null;
      return `data:${contentType};base64,${buf.toString('base64')}`;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async refreshProfilePicture(targetSock = this.sock, allowRetry = false) {
    if (!targetSock || this.sock !== targetSock || this.status !== 'CONNECTED' || !this.user) {
      return;
    }
    if (this.avatarFetchInFlight) return;
    this.avatarFetchInFlight = true;

    try {
      const candidateJids = [];
      if (targetSock.user?.id) candidateJids.push(jidNormalizedUser(targetSock.user.id));
      if (this.user.phone) {
        const pnJid = `${this.user.phone}@s.whatsapp.net`;
        if (!candidateJids.includes(pnJid)) candidateJids.push(pnJid);
      }

      let avatarUrl = null;
      let avatarDataUrl = null;

      for (const jid of candidateJids) {
        // Try full image first (crisp on retina), fall back to preview thumbnail if too large or unavailable
        for (const kind of ['image', 'preview']) {
          try {
            const url = await targetSock.profilePictureUrl(jid, kind, 10000);
            if (!url) continue;
            if (!avatarUrl) avatarUrl = url;
            const dataUrl = await this.downloadImageAsDataUrl(url, kind === 'image' ? 250 * 1024 : 150 * 1024);
            if (dataUrl) {
              avatarUrl = url;
              avatarDataUrl = dataUrl;
              break;
            }
          } catch {
            // Try next resolution / JID
          }
        }
        if (avatarDataUrl) break;
      }

      if (this.sock !== targetSock || !this.user) return;

      this.avatarFetchedAt = Date.now();
      const changed =
        this.user.avatarUrl !== avatarUrl || this.user.avatarDataUrl !== avatarDataUrl;

      if (avatarUrl || avatarDataUrl) {
        this.user = {
          ...this.user,
          avatarUrl,
          avatarDataUrl,
        };
        if (changed) {
          console.log(
            `[WA:${this.sessionId}] Profile picture synced (${avatarDataUrl ? `${Math.round(avatarDataUrl.length / 1024)}KB cached` : 'URL only'}).`
          );
          this.emitState();
        }
      } else if (allowRetry) {
        // Some newly paired sessions need a couple seconds before WA returns profile pic
        if (this.avatarRetryTimer) clearTimeout(this.avatarRetryTimer);
        this.avatarRetryTimer = setTimeout(() => {
          this.avatarRetryTimer = null;
          this.refreshProfilePicture(targetSock, false);
        }, 6000);
      }
    } finally {
      this.avatarFetchInFlight = false;
    }
  }

  ensureAlive() {
    const isReplaced = Boolean(this.lastError && this.lastError.includes('replaced by another'));
    if (this.status === 'DISCONNECTED' && !this.isStarting && !this.reconnectTimer && !isReplaced) {
      console.log(`[WA:${this.sessionId}] Health check triggered self-healing reconnect...`);
      this.start();
    } else if (
      this.status === 'CONNECTED' &&
      this.sock &&
      this.user &&
      Date.now() - this.avatarFetchedAt > 30 * 60 * 1000
    ) {
      this.refreshProfilePicture(this.sock, false);
    }
  }

  shutdown() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.cleanupSocket(this.sock);
  }

  enqueueSend(phone, message) {
    return new Promise((resolve, reject) => {
      if (this.status !== 'CONNECTED' || !this.sock) {
        return reject(
          Object.assign(
            new Error('WhatsApp is not connected for this account. Please scan the QR code from your Overview page first.'),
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
        console.log(`[WA:${this.sessionId}] Sent message to ${masked} in ${Date.now() - t0}ms`);
        waPool.totalSentCount += 1;
        job.resolve({
          messageId: sent?.key?.id || null,
          jid: targetJid,
          phone: job.phone,
        });
      } catch (err) {
        job.reject(err);
      }

      if (this.sendQueue.length > 0) {
        const jitter = 1200 + Math.floor(Math.random() * 800);
        await sleep(jitter);
      }
    }

    this.isProcessingQueue = false;
  }
}

class WhatsAppSessionPool {
  constructor() {
    this.sessions = new Map();
    this.stateListeners = new Set();
    this.totalSentCount = 0;
  }

  onStateChange(listener) {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  emitState(snapshot) {
    for (const listener of this.stateListeners) {
      try {
        listener(snapshot);
      } catch {
        // ignore listener errors
      }
    }
  }

  getSession(rawSessionId = 'default', { autoStart = false } = {}) {
    const sessionId = sanitizeSessionId(rawSessionId);
    let session = this.sessions.get(sessionId);
    if (!session) {
      session = new WhatsAppSession(sessionId, (snapshot) => this.emitState(snapshot));
      this.sessions.set(sessionId, session);
    }
    if (autoStart && !session.started) {
      session.start();
    }
    return session;
  }

  async initExistingSessions() {
    try {
      const storedIds = await listStoredSessionIds();
      if (storedIds.length === 0) {
        console.log('[WA] No pre-existing sessions found; sessions will start on demand.');
        return;
      }
      console.log(`[WA] Resuming ${storedIds.length} stored WhatsApp session(s)...`);
      for (const sessionId of storedIds) {
        this.getSession(sessionId, { autoStart: true });
      }
    } catch (err) {
      console.error('[WA] Failed to enumerate stored sessions:', err.message);
    }
  }

  getStatus(rawSessionId = 'default') {
    const session = this.getSession(rawSessionId, { autoStart: true });
    return session.getStatus();
  }

  getAllStatuses() {
    return Array.from(this.sessions.values()).map((s) => s.getStatus());
  }

  enqueueSend(rawSessionId = 'default', phone, message) {
    const session = this.getSession(rawSessionId, { autoStart: true });
    return session.enqueueSend(phone, message);
  }

  logout(rawSessionId = 'default') {
    const session = this.getSession(rawSessionId, { autoStart: false });
    return session.logout();
  }

  reconnect(rawSessionId = 'default') {
    const session = this.getSession(rawSessionId, { autoStart: false });
    return session.reconnect();
  }

  requestPairingCode(rawSessionId = 'default', phone) {
    const session = this.getSession(rawSessionId, { autoStart: false });
    return session.requestPairingCode(phone);
  }

  ensureAliveAll() {
    for (const session of this.sessions.values()) {
      session.ensureAlive();
    }
  }

  shutdownAll() {
    for (const session of this.sessions.values()) {
      session.shutdown();
    }
    this.sessions.clear();
  }
}

export const waPool = new WhatsAppSessionPool();
