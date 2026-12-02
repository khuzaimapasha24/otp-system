import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getDbPool } from './db';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

const LOCAL_USERS_FILE = path.resolve(process.cwd(), '.local-users.json');

function normalizeEmail(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function toPublic(user: UserRecord): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  };
}

async function readLocalUsers(): Promise<UserRecord[]> {
  try {
    const raw = await fs.readFile(LOCAL_USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeLocalUsers(users: UserRecord[]): Promise<void> {
  await fs.writeFile(LOCAL_USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
}

export async function createUserAccount(input: {
  name: string;
  email: string;
  password: string;
}): Promise<{ ok: true; user: PublicUser } | { ok: false; error: string; status: number }> {
  const name = String(input.name || '').trim().slice(0, 60);
  const email = normalizeEmail(input.email);
  const password = String(input.password || '');

  if (name.length < 2) {
    return { ok: false, error: 'Please enter your full name (at least 2 characters).', status: 400 };
  }

  if (!isValidEmail(email)) {
    return { ok: false, error: 'Please enter a valid email address.', status: 400 };
  }

  if (password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters long.', status: 400 };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPassword(password, salt);

  const user: UserRecord = {
    id: crypto.randomUUID(),
    name,
    email,
    passwordHash,
    passwordSalt: salt,
    createdAt: new Date().toISOString(),
  };

  const pool = await getDbPool();
  if (pool) {
    const existing = await pool.query('SELECT id FROM users WHERE email = $1 LIMIT 1', [email]);
    if (existing.rows.length > 0) {
      return {
        ok: false,
        error: 'An account with this email already exists. Please sign in instead.',
        status: 409,
      };
    }
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, password_salt, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [user.id, user.name, user.email, user.passwordHash, user.passwordSalt, user.createdAt]
    );
    return { ok: true, user: toPublic(user) };
  }

  const users = await readLocalUsers();
  if (users.some((u) => u.email === email)) {
    return {
      ok: false,
      error: 'An account with this email already exists. Please sign in instead.',
      status: 409,
    };
  }
  users.push(user);
  await writeLocalUsers(users);
  return { ok: true, user: toPublic(user) };
}

export async function authenticateUser(input: {
  email: string;
  password: string;
}): Promise<{ ok: true; user: PublicUser } | { ok: false; error: string }> {
  const email = normalizeEmail(input.email);
  const password = String(input.password || '');

  if (!isValidEmail(email) || !password) {
    return { ok: false, error: 'Enter your email address and password.' };
  }

  let record: UserRecord | null = null;
  const pool = await getDbPool();
  if (pool) {
    const { rows } = await pool.query(
      `SELECT id, name, email, password_hash, password_salt, created_at
       FROM users WHERE email = $1 LIMIT 1`,
      [email]
    );
    if (rows[0]) {
      record = {
        id: rows[0].id,
        name: rows[0].name,
        email: rows[0].email,
        passwordHash: rows[0].password_hash,
        passwordSalt: rows[0].password_salt,
        createdAt: new Date(rows[0].created_at).toISOString(),
      };
    }
  } else {
    const users = await readLocalUsers();
    record = users.find((u) => u.email === email) || null;
  }

  if (!record) {
    return { ok: false, error: 'Invalid email or password.' };
  }

  const candidateHash = hashPassword(password, record.passwordSalt);
  const match = crypto.timingSafeEqual(
    Buffer.from(candidateHash, 'hex'),
    Buffer.from(record.passwordHash, 'hex')
  );

  if (!match) {
    return { ok: false, error: 'Invalid email or password.' };
  }

  return { ok: true, user: toPublic(record) };
}
