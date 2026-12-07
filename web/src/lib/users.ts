import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getDbPool } from './db';

export type UserRole = 'admin' | 'user';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  passwordHash: string;
  passwordSalt: string;
  role: UserRole;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: UserRole;
  createdAt: string;
}

const LOCAL_USERS_FILE = path.resolve(process.cwd(), '.local-users.json');

function normalizeEmail(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

export function normalizePhoneIdentifier(raw: string): string {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('03')) {
    digits = `92${digits.slice(1)}`;
  }
  return digits;
}

function getPhoneCandidates(raw: string): string[] {
  const rawDigits = String(raw || '').replace(/\D/g, '');
  const normalized = normalizePhoneIdentifier(raw);
  const set = new Set<string>();
  if (normalized.length >= 7) set.add(normalized);
  if (rawDigits.length >= 7) set.add(rawDigits);
  if (normalized.startsWith('92') && normalized.length === 12) {
    set.add(`0${normalized.slice(2)}`);
  }
  return Array.from(set);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function normalizeRole(raw?: string | null): UserRole {
  return raw === 'admin' ? 'admin' : 'user';
}

function toPublic(user: UserRecord): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone || null,
    role: normalizeRole(user.role),
    createdAt: user.createdAt,
  };
}

function mapDbRowToPublic(row: Record<string, unknown>): PublicUser {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    phone: row.phone ? String(row.phone) : null,
    role: normalizeRole(row.role as string | undefined),
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

async function readLocalUsers(): Promise<UserRecord[]> {
  try {
    const raw = await fs.readFile(LOCAL_USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((u) => ({
      ...u,
      role: normalizeRole(u.role),
    }));
  } catch {
    return [];
  }
}

async function writeLocalUsers(users: UserRecord[]): Promise<void> {
  await fs.writeFile(LOCAL_USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
}

/**
 * Ensures at least one admin exists when users are present (promotes ADMIN_EMAIL or earliest user).
 */
async function ensureAdminExistsInDb(): Promise<void> {
  const pool = await getDbPool();
  if (!pool) return;

  const { rows: adminRows } = await pool.query(
    `SELECT id FROM users WHERE role = 'admin' LIMIT 1`
  );
  if (adminRows.length > 0) return;

  const configuredAdmin = normalizeEmail(process.env.ADMIN_EMAIL || '');
  if (configuredAdmin) {
    const res = await pool.query(
      `UPDATE users SET role = 'admin' WHERE email = $1`,
      [configuredAdmin]
    );
    if ((res.rowCount ?? 0) > 0) return;
  }

  await pool.query(`
    UPDATE users
    SET role = 'admin'
    WHERE id = (SELECT id FROM users ORDER BY created_at ASC LIMIT 1)
  `);
}

async function ensureAdminExistsLocal(users: UserRecord[]): Promise<boolean> {
  if (users.length === 0 || users.some((u) => u.role === 'admin')) return false;

  const configuredAdmin = normalizeEmail(process.env.ADMIN_EMAIL || '');
  const target =
    (configuredAdmin && users.find((u) => u.email === configuredAdmin)) || users[0];

  if (target) {
    target.role = 'admin';
    return true;
  }
  return false;
}

export async function createUserAccount(input: {
  name: string;
  email: string;
  phone?: string;
  password: string;
  role?: UserRole;
}): Promise<{ ok: true; user: PublicUser } | { ok: false; error: string; status: number }> {
  const name = String(input.name || '').trim().slice(0, 60);
  const email = normalizeEmail(input.email);
  const rawPhone = String(input.phone || '').trim();
  const phone = rawPhone ? normalizePhoneIdentifier(rawPhone) : null;
  const password = String(input.password || '');

  if (name.length < 2) {
    return { ok: false, error: 'Please enter a full name (at least 2 characters).', status: 400 };
  }

  if (!isValidEmail(email)) {
    return { ok: false, error: 'Please enter a valid email address.', status: 400 };
  }

  if (phone && (phone.length < 10 || phone.length > 15)) {
    return { ok: false, error: 'Enter a valid phone number (e.g. +923001234567).', status: 400 };
  }

  if (password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters long.', status: 400 };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPassword(password, salt);

  const pool = await getDbPool();
  if (pool) {
    const existing = await pool.query('SELECT id FROM users WHERE email = $1 LIMIT 1', [email]);
    if (existing.rows.length > 0) {
      return {
        ok: false,
        error: 'An account with this email already exists.',
        status: 409,
      };
    }

    if (phone) {
      const existingPhone = await pool.query('SELECT id FROM users WHERE phone = $1 LIMIT 1', [phone]);
      if (existingPhone.rows.length > 0) {
        return {
          ok: false,
          error: 'An account with this phone number already exists.',
          status: 409,
        };
      }
    }

    const { rows: countRows } = await pool.query('SELECT COUNT(*)::int AS total FROM users');
    const isFirstUser = Number(countRows[0]?.total || 0) === 0;
    const role: UserRole = input.role ? normalizeRole(input.role) : isFirstUser ? 'admin' : 'user';

    const user: UserRecord = {
      id: crypto.randomUUID(),
      name,
      email,
      phone,
      passwordHash,
      passwordSalt: salt,
      role,
      createdAt: new Date().toISOString(),
    };

    await pool.query(
      `INSERT INTO users (id, name, email, phone, password_hash, password_salt, role, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [user.id, user.name, user.email, user.phone || null, user.passwordHash, user.passwordSalt, user.role, user.createdAt]
    );
    return { ok: true, user: toPublic(user) };
  }

  const users = await readLocalUsers();
  if (users.some((u) => u.email === email)) {
    return {
      ok: false,
      error: 'An account with this email already exists.',
      status: 409,
    };
  }
  if (phone && users.some((u) => u.phone && normalizePhoneIdentifier(u.phone) === phone)) {
    return {
      ok: false,
      error: 'An account with this phone number already exists.',
      status: 409,
    };
  }

  const isFirstUser = users.length === 0;
  const role: UserRole = input.role ? normalizeRole(input.role) : isFirstUser ? 'admin' : 'user';

  const user: UserRecord = {
    id: crypto.randomUUID(),
    name,
    email,
    phone,
    passwordHash,
    passwordSalt: salt,
    role,
    createdAt: new Date().toISOString(),
  };

  users.push(user);
  await writeLocalUsers(users);
  return { ok: true, user: toPublic(user) };
}

export async function authenticateUser(input: {
  identifier?: string;
  email?: string;
  password: string;
}): Promise<{ ok: true; user: PublicUser } | { ok: false; error: string }> {
  const rawIdentifier = String(input.identifier ?? input.email ?? '').trim();
  const password = String(input.password || '');

  if (!rawIdentifier || !password) {
    return { ok: false, error: 'Enter your email or phone number and password.' };
  }

  const isEmailLogin = rawIdentifier.includes('@');
  const email = isEmailLogin ? normalizeEmail(rawIdentifier) : '';
  const phoneCandidates = isEmailLogin ? [] : getPhoneCandidates(rawIdentifier);

  if (isEmailLogin && !isValidEmail(email)) {
    return { ok: false, error: 'Enter a valid email address or phone number.' };
  }
  if (!isEmailLogin && phoneCandidates.length === 0) {
    return { ok: false, error: 'Enter a valid email address or phone number.' };
  }

  let record: UserRecord | null = null;
  const pool = await getDbPool();
  if (pool) {
    await ensureAdminExistsInDb();
    let row: Record<string, unknown> | undefined;

    if (isEmailLogin) {
      const { rows } = await pool.query(
        `SELECT id, name, email, phone, password_hash, password_salt, role, created_at
         FROM users WHERE email = $1 LIMIT 1`,
        [email]
      );
      row = rows[0];
    } else {
      // 1) Look up directly in users.phone
      const { rows } = await pool.query(
        `SELECT id, name, email, phone, password_hash, password_salt, role, created_at
         FROM users WHERE phone = ANY($1::text[]) LIMIT 1`,
        [phoneCandidates]
      );
      row = rows[0];

      // 2) Fallback: match user's paired WhatsApp phone in wa_worker_state!
      if (!row) {
        const waMatch = await pool.query(
          `SELECT u.id, u.name, u.email, u.phone, u.password_hash, u.password_salt, u.role, u.created_at,
                  w.user_json->>'phone' AS wa_phone
           FROM users u
           JOIN wa_worker_state w ON w.id = u.id
           WHERE w.user_json->>'phone' = ANY($1::text[])
           LIMIT 1`,
          [phoneCandidates]
        );
        const matchedRow = waMatch.rows[0];
        if (matchedRow) {
          const matchedWaPhone = normalizePhoneIdentifier(String(matchedRow.wa_phone || ''));
          if (matchedWaPhone && !matchedRow.phone) {
            await pool
              .query('UPDATE users SET phone = $1 WHERE id = $2 AND phone IS NULL', [
                matchedWaPhone,
                matchedRow.id,
              ])
              .catch(() => {});
            matchedRow.phone = matchedWaPhone;
          }
          row = matchedRow;
        }
      }
    }

    if (row) {
      record = {
        id: String(row.id),
        name: String(row.name),
        email: String(row.email),
        phone: row.phone ? String(row.phone) : null,
        passwordHash: String(row.password_hash),
        passwordSalt: String(row.password_salt),
        role: normalizeRole(row.role as string | undefined),
        createdAt: new Date(String(row.created_at)).toISOString(),
      };
    }
  } else {
    const users = await readLocalUsers();
    if (await ensureAdminExistsLocal(users)) {
      await writeLocalUsers(users);
    }
    record = isEmailLogin
      ? users.find((u) => u.email === email) || null
      : users.find((u) => u.phone && phoneCandidates.includes(normalizePhoneIdentifier(u.phone))) || null;
  }

  if (!record) {
    return { ok: false, error: 'Invalid email/phone or password.' };
  }

  const candidateHash = hashPassword(password, record.passwordSalt);
  const match = crypto.timingSafeEqual(
    Buffer.from(candidateHash, 'hex'),
    Buffer.from(record.passwordHash, 'hex')
  );

  if (!match) {
    return { ok: false, error: 'Invalid email/phone or password.' };
  }

  return { ok: true, user: toPublic(record) };
}

export async function getUserById(id: string): Promise<PublicUser | null> {
  const pool = await getDbPool();
  if (pool) {
    await ensureAdminExistsInDb();
    const { rows } = await pool.query(
      `SELECT id, name, email, role, created_at FROM users WHERE id = $1 LIMIT 1`,
      [id]
    );
    return rows[0] ? mapDbRowToPublic(rows[0]) : null;
  }

  const users = await readLocalUsers();
  if (await ensureAdminExistsLocal(users)) {
    await writeLocalUsers(users);
  }
  const found = users.find((u) => u.id === id);
  return found ? toPublic(found) : null;
}

export async function listUsers(): Promise<PublicUser[]> {
  const pool = await getDbPool();
  if (pool) {
    await ensureAdminExistsInDb();
    const { rows } = await pool.query(
      `SELECT id, name, email, role, created_at FROM users ORDER BY created_at DESC`
    );
    return rows.map((row) => mapDbRowToPublic(row));
  }

  const users = await readLocalUsers();
  if (await ensureAdminExistsLocal(users)) {
    await writeLocalUsers(users);
  }
  return [...users]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map(toPublic);
}

export async function updateUserAccount(
  id: string,
  input: {
    name?: string;
    email?: string;
    role?: UserRole;
    password?: string;
  }
): Promise<{ ok: true; user: PublicUser } | { ok: false; error: string; status: number }> {
  const name = input.name !== undefined ? String(input.name).trim().slice(0, 60) : undefined;
  const email = input.email !== undefined ? normalizeEmail(input.email) : undefined;
  const role = input.role !== undefined ? normalizeRole(input.role) : undefined;
  const password = input.password !== undefined ? String(input.password) : undefined;

  if (name !== undefined && name.length < 2) {
    return { ok: false, error: 'Name must be at least 2 characters long.', status: 400 };
  }
  if (email !== undefined && !isValidEmail(email)) {
    return { ok: false, error: 'Please enter a valid email address.', status: 400 };
  }
  if (password !== undefined && password.length > 0 && password.length < 6) {
    return { ok: false, error: 'New password must be at least 6 characters long.', status: 400 };
  }

  const pool = await getDbPool();
  if (pool) {
    const { rows } = await pool.query(
      `SELECT id, name, email, password_hash, password_salt, role, created_at
       FROM users WHERE id = $1 LIMIT 1`,
      [id]
    );
    const current = rows[0];
    if (!current) {
      return { ok: false, error: 'User not found.', status: 404 };
    }

    const nextEmail = email ?? String(current.email);
    if (nextEmail !== String(current.email)) {
      const dup = await pool.query('SELECT id FROM users WHERE email = $1 AND id <> $2 LIMIT 1', [
        nextEmail,
        id,
      ]);
      if (dup.rows.length > 0) {
        return { ok: false, error: 'Another user already uses this email address.', status: 409 };
      }
    }

    const currentRole = normalizeRole(current.role);
    const nextRole = role ?? currentRole;
    if (currentRole === 'admin' && nextRole !== 'admin') {
      const { rows: adminCountRows } = await pool.query(
        `SELECT COUNT(*)::int AS total FROM users WHERE role = 'admin'`
      );
      if (Number(adminCountRows[0]?.total || 0) <= 1) {
        return {
          ok: false,
          error: 'Cannot demote the only remaining admin account.',
          status: 400,
        };
      }
    }

    const nextName = name ?? String(current.name);
    let nextHash = String(current.password_hash);
    let nextSalt = String(current.password_salt);
    if (password && password.length > 0) {
      nextSalt = crypto.randomBytes(16).toString('hex');
      nextHash = hashPassword(password, nextSalt);
    }

    const { rows: updatedRows } = await pool.query(
      `UPDATE users
       SET name = $1, email = $2, role = $3, password_hash = $4, password_salt = $5
       WHERE id = $6
       RETURNING id, name, email, role, created_at`,
      [nextName, nextEmail, nextRole, nextHash, nextSalt, id]
    );

    return { ok: true, user: mapDbRowToPublic(updatedRows[0]) };
  }

  const users = await readLocalUsers();
  const idx = users.findIndex((u) => u.id === id);
  if (idx === -1) {
    return { ok: false, error: 'User not found.', status: 404 };
  }

  const current = users[idx];
  const nextEmail = email ?? current.email;
  if (nextEmail !== current.email && users.some((u) => u.email === nextEmail && u.id !== id)) {
    return { ok: false, error: 'Another user already uses this email address.', status: 409 };
  }

  const nextRole = role ?? current.role;
  if (current.role === 'admin' && nextRole !== 'admin') {
    const adminCount = users.filter((u) => u.role === 'admin').length;
    if (adminCount <= 1) {
      return {
        ok: false,
        error: 'Cannot demote the only remaining admin account.',
        status: 400,
      };
    }
  }

  let nextHash = current.passwordHash;
  let nextSalt = current.passwordSalt;
  if (password && password.length > 0) {
    nextSalt = crypto.randomBytes(16).toString('hex');
    nextHash = hashPassword(password, nextSalt);
  }

  const updated: UserRecord = {
    ...current,
    name: name ?? current.name,
    email: nextEmail,
    role: nextRole,
    passwordHash: nextHash,
    passwordSalt: nextSalt,
  };
  users[idx] = updated;
  await writeLocalUsers(users);
  return { ok: true, user: toPublic(updated) };
}

export async function deleteUserAccount(
  id: string,
  actingAdminId: string
): Promise<{ ok: true; deletedUser: PublicUser } | { ok: false; error: string; status: number }> {
  if (id === actingAdminId) {
    return { ok: false, error: 'You cannot delete your own active admin account.', status: 400 };
  }

  const pool = await getDbPool();
  if (pool) {
    const { rows } = await pool.query(
      `SELECT id, name, email, role, created_at FROM users WHERE id = $1 LIMIT 1`,
      [id]
    );
    const target = rows[0];
    if (!target) {
      return { ok: false, error: 'User not found.', status: 404 };
    }

    if (normalizeRole(target.role) === 'admin') {
      const { rows: adminCountRows } = await pool.query(
        `SELECT COUNT(*)::int AS total FROM users WHERE role = 'admin'`
      );
      if (Number(adminCountRows[0]?.total || 0) <= 1) {
        return {
          ok: false,
          error: 'Cannot delete the only remaining admin account.',
          status: 400,
        };
      }
    }

    await pool.query('DELETE FROM users WHERE id = $1', [id]);
    return { ok: true, deletedUser: mapDbRowToPublic(target) };
  }

  const users = await readLocalUsers();
  const idx = users.findIndex((u) => u.id === id);
  if (idx === -1) {
    return { ok: false, error: 'User not found.', status: 404 };
  }

  const target = users[idx];
  if (target.role === 'admin' && users.filter((u) => u.role === 'admin').length <= 1) {
    return { ok: false, error: 'Cannot delete the only remaining admin account.', status: 400 };
  }

  users.splice(idx, 1);
  await writeLocalUsers(users);
  return { ok: true, deletedUser: toPublic(target) };
}
