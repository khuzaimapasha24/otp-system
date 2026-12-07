import crypto from 'node:crypto';
import os from 'node:os';
import { getPgPool } from './postgresAuthState.js';

const LEASE_KEY = 'primary';
const LEASE_TTL_SECONDS = Math.max(15, Number(process.env.WORKER_LEASE_TTL_SECONDS || 25));
const TICK_INTERVAL_MS = Math.max(3000, Number(process.env.WORKER_LEASE_TICK_MS || 8000));
const NODE_ONLINE_TTL_SECONDS = 40;

function defaultNodeId() {
  const host = os.hostname().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24) || 'node';
  const rand = crypto.randomBytes(3).toString('hex');
  return `${host}-${rand}`;
}

export class LeaderElection {
  constructor({ onBecomeLeader, onLoseLeadership, onStatusChange, getSentCount } = {}) {
    this.nodeId = (process.env.WORKER_NODE_ID || '').trim() || defaultNodeId();
    this.nodeName = (process.env.WORKER_NODE_NAME || '').trim() || os.hostname() || 'OTP Worker Node';
    this.platform = (process.env.WORKER_PLATFORM || '').trim() || `${os.platform()}/${os.arch()}`;
    this.onBecomeLeader = onBecomeLeader;
    this.onLoseLeadership = onLoseLeadership;
    this.onStatusChange = onStatusChange;
    this.getSentCount = getSentCount || (() => 0);

    this.role = 'STARTING'; // STARTING | ACTIVE | STANDBY | STOPPED
    this.leaderId = null;
    this.leaderName = null;
    this.leaseExpiresAt = null;
    this.onlineNodes = [];
    this.lastError = null;

    this.timer = null;
    this.stopped = false;
    this.ticking = false;
  }

  getState() {
    return {
      nodeId: this.nodeId,
      nodeName: this.nodeName,
      platform: this.platform,
      role: this.role,
      isLeader: this.role === 'ACTIVE',
      leaderId: this.leaderId,
      leaderName: this.leaderName,
      leaseExpiresAt: this.leaseExpiresAt,
      standbyCount: this.onlineNodes.filter((n) => n.role === 'STANDBY').length,
      onlineNodes: this.onlineNodes,
      lastError: this.lastError,
    };
  }

  async ensureTables(pool) {
    await pool.query(`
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
        node_name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'STANDBY',
        platform TEXT,
        otp_sent_count INTEGER NOT NULL DEFAULT 0,
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE wa_worker_nodes ADD COLUMN IF NOT EXISTS otp_sent_count INTEGER NOT NULL DEFAULT 0;
    `);
  }

  async loadSavedSentCount() {
    try {
      const pool = await getPgPool();
      if (!pool) return 0;
      const { rows } = await pool.query(
        `SELECT otp_sent_count FROM wa_worker_nodes WHERE node_id = $1 LIMIT 1`,
        [this.nodeId]
      );
      return Number(rows[0]?.otp_sent_count || 0);
    } catch {
      return 0;
    }
  }

  async registerNode(pool, role, otpSentCount = 0) {
    await pool.query(
      `INSERT INTO wa_worker_nodes (node_id, node_name, role, platform, otp_sent_count, last_seen_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (node_id) DO UPDATE SET
         node_name = EXCLUDED.node_name,
         role = EXCLUDED.role,
         platform = EXCLUDED.platform,
         otp_sent_count = GREATEST(wa_worker_nodes.otp_sent_count, EXCLUDED.otp_sent_count),
         last_seen_at = NOW()`,
      [this.nodeId, this.nodeName, role, this.platform, Number(otpSentCount || 0)]
    );
  }

  async refreshOnlineNodes(pool) {
    const { rows } = await pool.query(
      `SELECT node_id, node_name, role, platform, last_seen_at
       FROM wa_worker_nodes
       WHERE last_seen_at > NOW() - ($1 || ' seconds')::interval
       ORDER BY (CASE WHEN role = 'ACTIVE' THEN 0 ELSE 1 END), last_seen_at DESC`,
      [String(NODE_ONLINE_TTL_SECONDS)]
    );
    this.onlineNodes = rows.map((r) => ({
      nodeId: String(r.node_id),
      nodeName: String(r.node_name),
      role: String(r.role),
      platform: r.platform ? String(r.platform) : null,
      lastSeenAt: r.last_seen_at ? new Date(r.last_seen_at).toISOString() : null,
    }));
  }

  async tick() {
    if (this.stopped || this.ticking) return;
    this.ticking = true;

    try {
      const pool = await getPgPool();
      if (!pool) {
        // Local file-only mode (no database) — act as sole active leader
        if (this.role !== 'ACTIVE') {
          this.role = 'ACTIVE';
          this.leaderId = this.nodeId;
          this.leaderName = this.nodeName;
          this.lastError = null;
          await this.onBecomeLeader?.();
          this.onStatusChange?.(this.getState());
        }
        return;
      }

      // Atomically acquire lease if expired/vacant, or renew if we already hold it
      const { rows } = await pool.query(
        `INSERT INTO wa_worker_lease (lease_key, holder_id, holder_name, device_info, acquired_at, expires_at)
         VALUES ($1, $2, $3, $4, NOW(), NOW() + ($5 || ' seconds')::interval)
         ON CONFLICT (lease_key) DO UPDATE SET
           holder_id = EXCLUDED.holder_id,
           holder_name = EXCLUDED.holder_name,
           device_info = EXCLUDED.device_info,
           acquired_at = CASE
             WHEN wa_worker_lease.holder_id = EXCLUDED.holder_id THEN wa_worker_lease.acquired_at
             ELSE NOW()
           END,
           expires_at = EXCLUDED.expires_at
         WHERE wa_worker_lease.holder_id = $2
            OR wa_worker_lease.expires_at < NOW()
         RETURNING holder_id, holder_name, expires_at`,
        [LEASE_KEY, this.nodeId, this.nodeName, this.platform, String(LEASE_TTL_SECONDS)]
      );

      const wonLease = Boolean(rows[0] && rows[0].holder_id === this.nodeId);
      const prevRole = this.role;

      if (wonLease) {
        this.leaderId = this.nodeId;
        this.leaderName = this.nodeName;
        this.leaseExpiresAt = rows[0].expires_at
          ? new Date(rows[0].expires_at).toISOString()
          : null;
        this.role = 'ACTIVE';
        this.lastError = null;
        await this.registerNode(pool, 'ACTIVE', this.getSentCount());
        await this.refreshOnlineNodes(pool);

        if (prevRole !== 'ACTIVE') {
          console.log(`[LEADER] Acquired leadership (${this.nodeName} / ${this.nodeId}). Activating WhatsApp worker...`);
          await this.onBecomeLeader?.();
        }
      } else {
        // Another healthy node currently holds the lease -> stay in HOT STANDBY
        const cur = await pool.query(
          `SELECT holder_id, holder_name, expires_at FROM wa_worker_lease WHERE lease_key = $1 LIMIT 1`,
          [LEASE_KEY]
        );
        this.leaderId = cur.rows[0]?.holder_id || null;
        this.leaderName = cur.rows[0]?.holder_name || 'Another Device';
        this.leaseExpiresAt = cur.rows[0]?.expires_at
          ? new Date(cur.rows[0].expires_at).toISOString()
          : null;
        this.role = 'STANDBY';
        this.lastError = null;
        await this.registerNode(pool, 'STANDBY', this.getSentCount());
        await this.refreshOnlineNodes(pool);

        if (prevRole === 'ACTIVE') {
          console.warn(`[LEADER] Lost leadership to ${this.leaderName}. Stepping down to HOT STANDBY...`);
          await this.onLoseLeadership?.();
        } else if (prevRole === 'STARTING') {
          console.log(`[LEADER] Entering HOT STANDBY (current leader: ${this.leaderName}).`);
        }
      }

      this.onStatusChange?.(this.getState());
    } catch (err) {
      this.lastError = err?.message || 'Leader election database error';
      console.warn('[LEADER] Election tick error:', this.lastError);
      // Safety: if we were ACTIVE and lost DB connectivity for too long, step down once lease expires
      if (this.role === 'ACTIVE' && this.leaseExpiresAt) {
        const expMs = new Date(this.leaseExpiresAt).getTime();
        if (Date.now() > expMs - 2000) {
          console.warn('[LEADER] Lease expired during network outage. Stepping down to avoid WhatsApp conflict.');
          this.role = 'STANDBY';
          await this.onLoseLeadership?.();
          this.onStatusChange?.(this.getState());
        }
      }
    } finally {
      this.ticking = false;
    }
  }

  async start() {
    this.stopped = false;
    const pool = await getPgPool().catch(() => null);
    if (pool) {
      await this.ensureTables(pool);
    }
    await this.tick();
    this.timer = setInterval(() => {
      this.tick();
    }, TICK_INTERVAL_MS);
  }

  async stop() {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }

    const wasActive = this.role === 'ACTIVE';
    this.role = 'STOPPED';

    if (wasActive) {
      await this.onLoseLeadership?.();
    }

    try {
      const pool = await getPgPool();
      if (pool) {
        // Release lease immediately so standby node can take over right away
        await pool.query(
          `DELETE FROM wa_worker_lease WHERE lease_key = $1 AND holder_id = $2`,
          [LEASE_KEY, this.nodeId]
        );
        await pool.query(
          `UPDATE wa_worker_nodes SET role = 'STOPPED', otp_sent_count = GREATEST(otp_sent_count, $2) WHERE node_id = $1`,
          [this.nodeId, Number(this.getSentCount() || 0)]
        );
      }
    } catch {
      // ignore cleanup errors on shutdown
    }
  }
}
