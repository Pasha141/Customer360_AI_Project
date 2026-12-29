import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import type { QueryResult, RowDataPacket } from 'mysql2/promise';
import {
  closeMysqlPool,
  getAuthDbDriver,
  getMysqlPool,
  type AuthDbDriver,
} from './mysqlAuthAdapter.ts';

export type { AuthDbDriver };

export interface AuthUserRow {
  id: string;
  full_name: string;
  email: string;
  password_hash: string;
  role: string;
  auth_provider?: string;
  google_sub?: string | null;
  is_verified: number;
  is_active: number;
  company_name: string;
  job_title: string;
  created_at: string;
  updated_at?: string;
  last_login_at: string | null;
}

export interface AuthOtpRow {
  id: string;
  user_id: string | null;
  email: string;
  purpose: string;
  otp_hash: string;
  attempts: number;
  max_attempts: number;
  resend_count: number;
  last_sent_at: string;
  expires_at: string;
  used_at: string | null;
}

export interface AuthSessionRow {
  token_hash: string;
  user_id: string;
  expires_at: string;
}

export interface AuthSessionListRow {
  token_hash: string;
  session_id: string;
  user_agent: string;
  ip_address: string;
  remember_me: number;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
}

export interface VerificationTokenRow {
  token_hash: string;
  user_id: string;
  expires_at: string;
  used_at: string | null;
}

export interface AdminUserListRow extends AuthUserRow {
  active_session_count: number;
}

export type MysqlSqlValue = string | number | boolean | null | Date | Buffer;

export interface MysqlQueryable {
  query<T extends QueryResult = QueryResult>(sql: string, values?: MysqlSqlValue[]): Promise<[T, unknown]>;
  execute<T extends QueryResult = QueryResult>(sql: string, values?: MysqlSqlValue[]): Promise<[T, unknown]>;
}

export interface MysqlPoolLike extends MysqlQueryable {
  end(): Promise<void>;
}

export class AuthDbUnavailableError extends Error {
  readonly code = 'AUTH_DB_UNAVAILABLE';
  readonly driver: AuthDbDriver;

  constructor(driver: AuthDbDriver, message: string) {
    super(message);
    this.name = 'AuthDbUnavailableError';
    this.driver = driver;
  }
}

export function isAuthDbUnavailableError(err: unknown): err is AuthDbUnavailableError {
  return err instanceof AuthDbUnavailableError;
}

function safeDiagnosticToken(value: unknown): string | undefined {
  return typeof value === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(value) ? value : undefined;
}

function logMysqlOperationFailure(operation: string, err: unknown): void {
  const field = (name: string): unknown => {
    if (typeof err !== 'object' || err === null) return undefined;
    return (err as Record<string, unknown>)[name];
  };
  const errorName = safeDiagnosticToken(err instanceof Error ? err.name : undefined);
  const errorCode = safeDiagnosticToken(field('code'));
  const errno = field('errno');
  const sqlState = safeDiagnosticToken(field('sqlState'));

  console.error('[auth-db] MySQL operation failed', {
    operation,
    errorName: errorName ?? 'UnknownError',
    errorCode: errorCode ?? null,
    errno: typeof errno === 'number' && Number.isSafeInteger(errno) ? errno : null,
    sqlState: sqlState ?? null,
  });
}

function getMysqlOperationContext(sql: string): string {
  const match = /^\s*(SELECT|INSERT|UPDATE|DELETE)\b[\s\S]*?\b(?:FROM|INTO|UPDATE)\s+`?([A-Za-z0-9_]+)`?/i.exec(sql);
  return match ? `${match[1].toUpperCase()} ${match[2]}` : 'SQL operation';
}

export interface AuthDbStore {
  readonly driver: AuthDbDriver;
  readonly dbPath: string;
  checkpoint(mode?: 'PASSIVE' | 'TRUNCATE'): void;
  close(): Promise<void>;

  // Users & roles
  countUsers(): Promise<number>;
  countAdmins(): Promise<number>;
  countOtherUsers(excludeUserId: string): Promise<number>;
  countOtherAdmins(excludeUserId: string): Promise<number>;
  getUserById(id: string): Promise<AuthUserRow | undefined>;
  getUserByEmail(email: string): Promise<AuthUserRow | undefined>;
  getUserByGoogleSub(googleSub: string): Promise<AuthUserRow | undefined>;
  getUserIdByEmail(email: string, excludeUserId?: string): Promise<string | undefined>;
  createUser(params: {
    id: string;
    fullName: string;
    email: string;
    passwordHash: string;
    role: 'admin' | 'analyst';
    authProvider: 'password' | 'google' | 'hybrid';
    googleSub?: string | null;
    isVerified: boolean;
    isActive: boolean;
    companyName?: string;
    jobTitle?: string;
    lastLoginAt?: string | null;
  }): Promise<void>;
  linkGoogleUser(params: {
    id: string;
    googleSub: string;
    nextProvider: 'google' | 'hybrid';
    displayNameFallback: string;
    nowIso: string;
  }): Promise<void>;
  updateUserPassword(params: {
    id: string;
    passwordHash: string;
    nextProvider: 'password' | 'hybrid';
    markVerified?: boolean;
    nowIso: string;
  }): Promise<void>;
  updateUserProfile(params: {
    id: string;
    fullName: string;
    companyName: string;
    jobTitle: string;
    nowIso: string;
  }): Promise<void>;
  updateUserEmail(params: { id: string; newEmail: string; nowIso: string }): Promise<void>;
  updateUserLastLogin(params: { id: string; markVerified?: boolean; nowIso: string }): Promise<void>;
  updateUserAdmin(params: {
    id: string;
    role: string;
    isActive: number;
    isVerified: number;
    nowIso: string;
  }): Promise<void>;
  deleteUser(id: string): Promise<void>;
  listAdminUsers(nowIso: string): Promise<AdminUserListRow[]>;

  // Sessions
  createSession(params: {
    tokenHash: string;
    sessionId: string;
    userId: string;
    userAgent: string;
    ipAddress: string;
    rememberMe: boolean;
    expiresAt: string;
    nowIso: string;
  }): Promise<void>;
  getSessionByTokenHash(tokenHash: string): Promise<AuthSessionRow | undefined>;
  touchSession(tokenHash: string, nowIso: string): Promise<void>;
  listSessionsByUser(userId: string): Promise<AuthSessionListRow[]>;
  getSessionTokenHashByIdAndUser(sessionId: string, userId: string): Promise<string | undefined>;
  deleteSessionByTokenHash(tokenHash: string, userId?: string): Promise<void>;
  deleteSessionsByUser(userId: string): Promise<void>;
  deleteOtherSessions(userId: string, keepTokenHash: string): Promise<void>;

  // OTPs
  getLatestOtpResendCount(email: string, purpose: string): Promise<number>;
  invalidateActiveOtps(email: string, purpose: string, usedAtIso: string): Promise<void>;
  createOtp(params: {
    id: string;
    userId: string | null;
    email: string;
    purpose: 'verify_email' | 'reset_password' | 'change_email';
    otpHash: string;
    maxAttempts: number;
    resendCount: number;
    lastSentAt: string;
    expiresAt: string;
    nowIso: string;
  }): Promise<void>;
  getLatestActiveOtp(
    email: string,
    purpose: 'verify_email' | 'reset_password' | 'change_email',
    userId?: string
  ): Promise<AuthOtpRow | undefined>;
  markOtpUsed(id: string, usedAtIso: string): Promise<void>;
  updateOtpAttempts(id: string, attempts: number, usedAtIso?: string): Promise<void>;

  // Verification tokens (reset grant)
  invalidateResetGrants(userId: string, usedAtIso: string): Promise<void>;
  createResetGrant(tokenHash: string, userId: string, expiresAt: string, nowIso: string): Promise<void>;
  getResetGrant(tokenHash: string): Promise<VerificationTokenRow | undefined>;
  markResetGrantUsed(tokenHash: string, usedAtIso: string): Promise<void>;
}

const AUTH_STORE_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_SQLITE_DB_PATH = path.resolve(AUTH_STORE_DIR, '..', 'database', 'customer360.db');

export function resolveSqliteDbPath(customDbPath?: string): string {
  const envDb = (process.env.CUSTOMER360_SQLITE_PATH ?? '').trim();
  const resolved = customDbPath || envDb;
  return resolved ? path.resolve(resolved) : DEFAULT_SQLITE_DB_PATH;
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

function openSharedSqlite(customDbPath?: string): { db: DatabaseSync; dbPath: string } {
  const dbPath = resolveSqliteDbPath(customDbPath);
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = FULL;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'analyst' CHECK (role IN ('admin', 'analyst')),
      is_verified INTEGER NOT NULL DEFAULT 0 CHECK (is_verified IN (0, 1)),
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      company_name TEXT NOT NULL DEFAULT '',
      job_title TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS auth_sessions (
      token_hash TEXT PRIMARY KEY,
      session_id TEXT,
      user_id TEXT NOT NULL,
      user_agent TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      remember_me INTEGER NOT NULL DEFAULT 0 CHECK (remember_me IN (0, 1)),
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions (user_id);

    CREATE TABLE IF NOT EXISTS verification_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS otp_verifications (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      email TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK (purpose IN ('verify_email', 'reset_password', 'change_email')),
      otp_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      resend_count INTEGER NOT NULL DEFAULT 0,
      last_sent_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_otp_verifications_lookup
    ON otp_verifications (email, purpose, created_at DESC);

    DROP TABLE IF EXISTS smart_alerts;
    DROP TABLE IF EXISTS user_datasets;
  `);

  ensureColumn(db, 'users', 'auth_provider', "TEXT NOT NULL DEFAULT 'password'");
  ensureColumn(db, 'users', 'google_sub', 'TEXT');
  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users (google_sub) WHERE google_sub IS NOT NULL;'
  );
  ensureColumn(db, 'auth_sessions', 'session_id', 'TEXT');
  ensureColumn(db, 'auth_sessions', 'user_agent', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'auth_sessions', 'ip_address', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'auth_sessions', 'remember_me', 'INTEGER NOT NULL DEFAULT 0');
  db.exec(
    "UPDATE auth_sessions SET session_id = 'sess_' || substr(token_hash, 1, 16) WHERE session_id IS NULL;"
  );

  return { db, dbPath };
}

export function createSqliteAuthStore(customDbPath?: string, logBootInfo = true): AuthDbStore {
  const { db, dbPath } = openSharedSqlite(customDbPath);
  let dbClosed = false;

  if (logBootInfo && !customDbPath) {
    try {
      const bootCounts = db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
      const usingCustomPath = Boolean((process.env.CUSTOMER360_SQLITE_PATH || '').trim());
      console.info('[Customer360 Auth] SQLite auth database opened', {
        dbPath,
        userCount: Number(bootCounts.cnt),
        customPathConfigured: usingCustomPath,
      });
    } catch {
      // ignore boot diagnostic failure
    }
  }

  return {
    driver: 'sqlite',
    dbPath,

    checkpoint(mode: 'PASSIVE' | 'TRUNCATE' = 'PASSIVE'): void {
      try {
        db.exec(`PRAGMA wal_checkpoint(${mode});`);
      } catch (err) {
        console.warn(
          '[Customer360 Auth] SQLite WAL checkpoint warning:',
          err instanceof Error ? err.message : String(err)
        );
      }
    },

    async close(): Promise<void> {
      if (dbClosed) return;
      dbClosed = true;
      try {
        db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      } catch (err) {
        console.warn(
          '[Customer360 Auth] Final WAL checkpoint warning:',
          err instanceof Error ? err.message : String(err)
        );
      }
      try {
        db.close();
      } catch {
        // ignore close errors on shutdown
      }
    },

    async countUsers(): Promise<number> {
      const row = db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
      return Number(row.cnt);
    },

    async countAdmins(): Promise<number> {
      const row = db
        .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'")
        .get() as { cnt: number };
      return Number(row.cnt);
    },

    async countOtherUsers(excludeUserId: string): Promise<number> {
      const row = db
        .prepare('SELECT COUNT(*) AS cnt FROM users WHERE id != ?')
        .get(excludeUserId) as { cnt: number };
      return Number(row.cnt);
    },

    async countOtherAdmins(excludeUserId: string): Promise<number> {
      const row = db
        .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND id != ?")
        .get(excludeUserId) as { cnt: number };
      return Number(row.cnt);
    },

    async getUserById(id: string): Promise<AuthUserRow | undefined> {
      return db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').get(id) as AuthUserRow | undefined;
    },

    async getUserByEmail(email: string): Promise<AuthUserRow | undefined> {
      return db
        .prepare('SELECT * FROM users WHERE lower(trim(email)) = ? LIMIT 1')
        .get(email.trim().toLowerCase()) as AuthUserRow | undefined;
    },

    async getUserByGoogleSub(googleSub: string): Promise<AuthUserRow | undefined> {
      return db
        .prepare('SELECT * FROM users WHERE google_sub = ? LIMIT 1')
        .get(googleSub) as AuthUserRow | undefined;
    },

    async getUserIdByEmail(email: string, excludeUserId?: string): Promise<string | undefined> {
      const normalized = email.trim().toLowerCase();
      const row = (excludeUserId
        ? db
            .prepare('SELECT id FROM users WHERE lower(trim(email)) = ? AND id != ? LIMIT 1')
            .get(normalized, excludeUserId)
        : db.prepare('SELECT id FROM users WHERE lower(trim(email)) = ? LIMIT 1').get(normalized)) as
        | { id: string }
        | undefined;
      return row?.id;
    },

    async createUser(params): Promise<void> {
      db.prepare(
        `INSERT INTO users
         (id, full_name, email, password_hash, role, auth_provider, google_sub, is_verified, is_active, company_name, job_title, created_at, updated_at, last_login_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, ?)`
      ).run(
        params.id,
        params.fullName,
        params.email.trim().toLowerCase(),
        params.passwordHash,
        params.role,
        params.authProvider,
        params.googleSub ?? null,
        params.isVerified ? 1 : 0,
        params.isActive ? 1 : 0,
        params.companyName ?? '',
        params.jobTitle ?? '',
        params.lastLoginAt ?? null
      );
    },

    async linkGoogleUser(params): Promise<void> {
      db.prepare(
        `UPDATE users
         SET google_sub = COALESCE(google_sub, ?),
             auth_provider = ?,
             is_verified = 1,
             full_name = CASE WHEN length(trim(full_name)) < 2 THEN ? ELSE full_name END,
             last_login_at = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        params.googleSub,
        params.nextProvider,
        params.displayNameFallback,
        params.nowIso,
        params.nowIso,
        params.id
      );
    },

    async updateUserPassword(params): Promise<void> {
      if (params.markVerified) {
        db.prepare(
          'UPDATE users SET password_hash = ?, auth_provider = ?, is_verified = 1, updated_at = ? WHERE id = ?'
        ).run(params.passwordHash, params.nextProvider, params.nowIso, params.id);
      } else {
        db.prepare(
          'UPDATE users SET password_hash = ?, auth_provider = ?, updated_at = ? WHERE id = ?'
        ).run(params.passwordHash, params.nextProvider, params.nowIso, params.id);
      }
    },

    async updateUserProfile(params): Promise<void> {
      db.prepare(
        'UPDATE users SET full_name = ?, company_name = ?, job_title = ?, updated_at = ? WHERE id = ?'
      ).run(params.fullName, params.companyName, params.jobTitle, params.nowIso, params.id);
    },

    async updateUserEmail(params): Promise<void> {
      db.prepare('UPDATE users SET email = ?, is_verified = 1, updated_at = ? WHERE id = ?').run(
        params.newEmail.trim().toLowerCase(),
        params.nowIso,
        params.id
      );
    },

    async updateUserLastLogin(params): Promise<void> {
      if (params.markVerified) {
        db.prepare(
          'UPDATE users SET is_verified = 1, last_login_at = ?, updated_at = ? WHERE id = ?'
        ).run(params.nowIso, params.nowIso, params.id);
      } else {
        db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(params.nowIso, params.id);
      }
    },

    async updateUserAdmin(params): Promise<void> {
      db.prepare(
        'UPDATE users SET role = ?, is_active = ?, is_verified = ?, updated_at = ? WHERE id = ?'
      ).run(params.role, params.isActive, params.isVerified, params.nowIso, params.id);
    },

    async deleteUser(id: string): Promise<void> {
      db.prepare('DELETE FROM users WHERE id = ?').run(id);
    },

    async listAdminUsers(nowIso: string): Promise<AdminUserListRow[]> {
      return db
        .prepare(
          `SELECT u.id, u.full_name, u.email, u.password_hash, u.role, u.auth_provider, u.google_sub,
                  u.is_verified, u.is_active, u.company_name, u.job_title, u.created_at, u.last_login_at,
                  (SELECT COUNT(*) FROM auth_sessions s WHERE s.user_id = u.id AND s.expires_at > ?) AS active_session_count
           FROM users u
           ORDER BY u.created_at DESC`
        )
        .all(nowIso) as unknown as AdminUserListRow[];
    },

    async createSession(params): Promise<void> {
      db.prepare(
        `INSERT INTO auth_sessions
         (token_hash, session_id, user_id, user_agent, ip_address, remember_me, expires_at, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        params.tokenHash,
        params.sessionId,
        params.userId,
        params.userAgent,
        params.ipAddress,
        params.rememberMe ? 1 : 0,
        params.expiresAt,
        params.nowIso,
        params.nowIso
      );
    },

    async getSessionByTokenHash(tokenHash: string): Promise<AuthSessionRow | undefined> {
      return db
        .prepare('SELECT token_hash, user_id, expires_at FROM auth_sessions WHERE token_hash = ? LIMIT 1')
        .get(tokenHash) as AuthSessionRow | undefined;
    },

    async touchSession(tokenHash: string, nowIso: string): Promise<void> {
      db.prepare('UPDATE auth_sessions SET last_seen_at = ? WHERE token_hash = ?').run(
        nowIso,
        tokenHash
      );
    },

    async listSessionsByUser(userId: string): Promise<AuthSessionListRow[]> {
      return db
        .prepare(
          `SELECT token_hash, COALESCE(session_id, token_hash) AS session_id,
                  user_agent, ip_address, remember_me, created_at, last_seen_at, expires_at
           FROM auth_sessions
           WHERE user_id = ?
           ORDER BY last_seen_at DESC`
        )
        .all(userId) as unknown as AuthSessionListRow[];
    },

    async getSessionTokenHashByIdAndUser(
      sessionId: string,
      userId: string
    ): Promise<string | undefined> {
      const row = db
        .prepare('SELECT token_hash FROM auth_sessions WHERE session_id = ? AND user_id = ? LIMIT 1')
        .get(sessionId, userId) as { token_hash: string } | undefined;
      return row?.token_hash;
    },

    async deleteSessionByTokenHash(tokenHash: string, userId?: string): Promise<void> {
      if (userId) {
        db.prepare('DELETE FROM auth_sessions WHERE token_hash = ? AND user_id = ?').run(
          tokenHash,
          userId
        );
      } else {
        db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(tokenHash);
      }
    },

    async deleteSessionsByUser(userId: string): Promise<void> {
      db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(userId);
    },

    async deleteOtherSessions(userId: string, keepTokenHash: string): Promise<void> {
      db.prepare('DELETE FROM auth_sessions WHERE user_id = ? AND token_hash != ?').run(
        userId,
        keepTokenHash
      );
    },

    async getLatestOtpResendCount(email: string, purpose: string): Promise<number> {
      const row = db
        .prepare(
          `SELECT resend_count FROM otp_verifications
           WHERE email = ? AND purpose = ?
           ORDER BY created_at DESC LIMIT 1`
        )
        .get(email, purpose) as { resend_count: number } | undefined;
      return Number(row?.resend_count ?? 0);
    },

    async invalidateActiveOtps(email: string, purpose: string, usedAtIso: string): Promise<void> {
      db.prepare(
        `UPDATE otp_verifications SET used_at = ?
         WHERE email = ? AND purpose = ? AND used_at IS NULL`
      ).run(usedAtIso, email, purpose);
    },

    async createOtp(params): Promise<void> {
      db.prepare(
        `INSERT INTO otp_verifications
         (id, user_id, email, purpose, otp_hash, attempts, max_attempts, resend_count, last_sent_at, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`
      ).run(
        params.id,
        params.userId,
        params.email,
        params.purpose,
        params.otpHash,
        params.maxAttempts,
        params.resendCount,
        params.lastSentAt,
        params.expiresAt,
        params.nowIso
      );
    },

    async getLatestActiveOtp(email, purpose, userId): Promise<AuthOtpRow | undefined> {
      return (userId
        ? db
            .prepare(
              `SELECT id, user_id, email, purpose, otp_hash, attempts, max_attempts, resend_count, last_sent_at, expires_at, used_at
               FROM otp_verifications
               WHERE email = ? AND purpose = ? AND user_id = ? AND used_at IS NULL
               ORDER BY created_at DESC LIMIT 1`
            )
            .get(email, purpose, userId)
        : db
            .prepare(
              `SELECT id, user_id, email, purpose, otp_hash, attempts, max_attempts, resend_count, last_sent_at, expires_at, used_at
               FROM otp_verifications
               WHERE email = ? AND purpose = ? AND used_at IS NULL
               ORDER BY created_at DESC LIMIT 1`
            )
            .get(email, purpose)) as AuthOtpRow | undefined;
    },

    async markOtpUsed(id: string, usedAtIso: string): Promise<void> {
      db.prepare('UPDATE otp_verifications SET used_at = ? WHERE id = ?').run(usedAtIso, id);
    },

    async updateOtpAttempts(id: string, attempts: number, usedAtIso?: string): Promise<void> {
      if (usedAtIso) {
        db.prepare('UPDATE otp_verifications SET attempts = ?, used_at = ? WHERE id = ?').run(
          attempts,
          usedAtIso,
          id
        );
      } else {
        db.prepare('UPDATE otp_verifications SET attempts = ? WHERE id = ?').run(attempts, id);
      }
    },

    async invalidateResetGrants(userId: string, usedAtIso: string): Promise<void> {
      db.prepare(
        "UPDATE verification_tokens SET used_at = ? WHERE user_id = ? AND purpose = 'reset_password' AND used_at IS NULL"
      ).run(usedAtIso, userId);
    },

    async createResetGrant(
      tokenHash: string,
      userId: string,
      expiresAt: string,
      nowIso: string
    ): Promise<void> {
      db.prepare(
        "INSERT INTO verification_tokens (token_hash, user_id, purpose, expires_at, created_at) VALUES (?, ?, 'reset_password', ?, ?)"
      ).run(tokenHash, userId, expiresAt, nowIso);
    },

    async getResetGrant(tokenHash: string): Promise<VerificationTokenRow | undefined> {
      return db
        .prepare(
          `SELECT token_hash, user_id, expires_at, used_at
           FROM verification_tokens
           WHERE token_hash = ? AND purpose = 'reset_password'
           LIMIT 1`
        )
        .get(tokenHash) as VerificationTokenRow | undefined;
    },

    async markResetGrantUsed(tokenHash: string, usedAtIso: string): Promise<void> {
      db.prepare('UPDATE verification_tokens SET used_at = ? WHERE token_hash = ?').run(
        usedAtIso,
        tokenHash
      );
    },
  };
}

/**
 * External MySQL 8 / TiDB Cloud authentication store.
 * - Strictly zero SQLite imports, opens, or silent fallbacks.
 * - Uses parameterized queries exclusively against the 4 persistent auth tables.
 * - Fails closed with AuthDbUnavailableError whenever credentials are missing or MySQL is unreachable.
 */
export function createMysqlAuthStore(options: {
  pool?: MysqlPoolLike;
  closeOwnedPool?: boolean;
} = {}): AuthDbStore {
  const injectedPool = options.pool;
  const closeOwnedPool = options.closeOwnedPool ?? Boolean(!injectedPool);
  let closed = false;

  const acquirePool = (): MysqlPoolLike => {
    if (closed) {
      throw new AuthDbUnavailableError('mysql', 'MySQL authentication database connection is closed.');
    }
    if (injectedPool) return injectedPool;
    try {
      return getMysqlPool();
    } catch (err) {
      logMysqlOperationFailure('pool.acquire', err);
      throw new AuthDbUnavailableError(
        'mysql',
        'MySQL authentication database is not configured. Refusing to fall back to SQLite.'
      );
    }
  };

  const runExec = async (sql: string, params: MysqlSqlValue[] = []): Promise<void> => {
    const pool = acquirePool();
    try {
      await pool.execute(sql, params);
    } catch (err) {
      if (err instanceof AuthDbUnavailableError) throw err;
      logMysqlOperationFailure(getMysqlOperationContext(sql), err);
      throw new AuthDbUnavailableError(
        'mysql',
        'External MySQL authentication database is unavailable. Please try again later.'
      );
    }
  };

  const runRows = async <T extends RowDataPacket>(sql: string, params: MysqlSqlValue[] = []): Promise<T[]> => {
    const pool = acquirePool();
    try {
      const [rows] = await pool.execute<T[]>(sql, params);
      return Array.isArray(rows) ? rows : [];
    } catch (err) {
      if (err instanceof AuthDbUnavailableError) throw err;
      logMysqlOperationFailure(getMysqlOperationContext(sql), err);
      throw new AuthDbUnavailableError(
        'mysql',
        'External MySQL authentication database is unavailable. Please try again later.'
      );
    }
  };

  return {
    driver: 'mysql',
    dbPath: '(mysql-external)',

    checkpoint(): void {
      // No-op for MySQL (ACID durability handled by InnoDB/MySQL server).
    },

    async close(): Promise<void> {
      if (closed) return;
      closed = true;
      if (injectedPool) {
        if (closeOwnedPool) await injectedPool.end().catch(() => undefined);
      } else {
        await closeMysqlPool().catch(() => undefined);
      }
    },

    async countUsers(): Promise<number> {
      const rows = await runRows<RowDataPacket>('SELECT COUNT(*) AS cnt FROM users');
      return Number(rows[0]?.cnt ?? 0);
    },

    async countAdmins(): Promise<number> {
      const rows = await runRows<RowDataPacket>(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'"
      );
      return Number(rows[0]?.cnt ?? 0);
    },

    async countOtherUsers(excludeUserId: string): Promise<number> {
      const rows = await runRows<RowDataPacket>(
        'SELECT COUNT(*) AS cnt FROM users WHERE id != ?',
        [excludeUserId]
      );
      return Number(rows[0]?.cnt ?? 0);
    },

    async countOtherAdmins(excludeUserId: string): Promise<number> {
      const rows = await runRows<RowDataPacket>(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND id != ?",
        [excludeUserId]
      );
      return Number(rows[0]?.cnt ?? 0);
    },

    async getUserById(id: string): Promise<AuthUserRow | undefined> {
      const rows = await runRows<RowDataPacket>('SELECT * FROM users WHERE id = ? LIMIT 1', [id]);
      return rows[0] as AuthUserRow | undefined;
    },

    async getUserByEmail(email: string): Promise<AuthUserRow | undefined> {
      const rows = await runRows<RowDataPacket>(
        'SELECT * FROM users WHERE LOWER(TRIM(email)) = ? LIMIT 1',
        [email.trim().toLowerCase()]
      );
      return rows[0] as AuthUserRow | undefined;
    },

    async getUserByGoogleSub(googleSub: string): Promise<AuthUserRow | undefined> {
      const rows = await runRows<RowDataPacket>(
        'SELECT * FROM users WHERE google_sub = ? LIMIT 1',
        [googleSub]
      );
      return rows[0] as AuthUserRow | undefined;
    },

    async getUserIdByEmail(email: string, excludeUserId?: string): Promise<string | undefined> {
      const normalized = email.trim().toLowerCase();
      const rows = excludeUserId
        ? await runRows<RowDataPacket>(
            'SELECT id FROM users WHERE LOWER(TRIM(email)) = ? AND id != ? LIMIT 1',
            [normalized, excludeUserId]
          )
        : await runRows<RowDataPacket>(
            'SELECT id FROM users WHERE LOWER(TRIM(email)) = ? LIMIT 1',
            [normalized]
          );
      return rows[0]?.id ? String(rows[0].id) : undefined;
    },

    async createUser(params): Promise<void> {
      const nowIso = new Date().toISOString();
      await runExec(
        `INSERT INTO users
         (id, full_name, email, password_hash, role, auth_provider, google_sub, is_verified, is_active, company_name, job_title, created_at, updated_at, last_login_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          params.id,
          params.fullName,
          params.email.trim().toLowerCase(),
          params.passwordHash,
          params.role,
          params.authProvider,
          params.googleSub ?? null,
          params.isVerified ? 1 : 0,
          params.isActive ? 1 : 0,
          params.companyName ?? '',
          params.jobTitle ?? '',
          nowIso,
          nowIso,
          params.lastLoginAt ?? null,
        ]
      );
    },

    async linkGoogleUser(params): Promise<void> {
      await runExec(
        `UPDATE users
         SET google_sub = COALESCE(google_sub, ?),
             auth_provider = ?,
             is_verified = 1,
             full_name = CASE WHEN CHAR_LENGTH(TRIM(full_name)) < 2 THEN ? ELSE full_name END,
             last_login_at = ?,
             updated_at = ?
         WHERE id = ?`,
        [
          params.googleSub,
          params.nextProvider,
          params.displayNameFallback,
          params.nowIso,
          params.nowIso,
          params.id,
        ]
      );
    },

    async updateUserPassword(params): Promise<void> {
      if (params.markVerified) {
        await runExec(
          'UPDATE users SET password_hash = ?, auth_provider = ?, is_verified = 1, updated_at = ? WHERE id = ?',
          [params.passwordHash, params.nextProvider, params.nowIso, params.id]
        );
      } else {
        await runExec(
          'UPDATE users SET password_hash = ?, auth_provider = ?, updated_at = ? WHERE id = ?',
          [params.passwordHash, params.nextProvider, params.nowIso, params.id]
        );
      }
    },

    async updateUserProfile(params): Promise<void> {
      await runExec(
        'UPDATE users SET full_name = ?, company_name = ?, job_title = ?, updated_at = ? WHERE id = ?',
        [params.fullName, params.companyName, params.jobTitle, params.nowIso, params.id]
      );
    },

    async updateUserEmail(params): Promise<void> {
      await runExec('UPDATE users SET email = ?, is_verified = 1, updated_at = ? WHERE id = ?', [
        params.newEmail.trim().toLowerCase(),
        params.nowIso,
        params.id,
      ]);
    },

    async updateUserLastLogin(params): Promise<void> {
      if (params.markVerified) {
        await runExec(
          'UPDATE users SET is_verified = 1, last_login_at = ?, updated_at = ? WHERE id = ?',
          [params.nowIso, params.nowIso, params.id]
        );
      } else {
        await runExec('UPDATE users SET last_login_at = ? WHERE id = ?', [params.nowIso, params.id]);
      }
    },

    async updateUserAdmin(params): Promise<void> {
      await runExec(
        'UPDATE users SET role = ?, is_active = ?, is_verified = ?, updated_at = ? WHERE id = ?',
        [params.role, params.isActive, params.isVerified, params.nowIso, params.id]
      );
    },

    async deleteUser(id: string): Promise<void> {
      await runExec('DELETE FROM users WHERE id = ?', [id]);
    },

    async listAdminUsers(nowIso: string): Promise<AdminUserListRow[]> {
      const rows = await runRows<RowDataPacket>(
        `SELECT u.id, u.full_name, u.email, u.password_hash, u.role, u.auth_provider, u.google_sub,
                u.is_verified, u.is_active, u.company_name, u.job_title, u.created_at, u.last_login_at,
                (SELECT COUNT(*) FROM auth_sessions s WHERE s.user_id = u.id AND s.expires_at > ?) AS active_session_count
         FROM users u
         ORDER BY u.created_at DESC`,
        [nowIso]
      );
      return rows as unknown as AdminUserListRow[];
    },

    async createSession(params): Promise<void> {
      await runExec(
        `INSERT INTO auth_sessions
         (token_hash, session_id, user_id, user_agent, ip_address, remember_me, expires_at, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          params.tokenHash,
          params.sessionId,
          params.userId,
          params.userAgent,
          params.ipAddress,
          params.rememberMe ? 1 : 0,
          params.expiresAt,
          params.nowIso,
          params.nowIso,
        ]
      );
    },

    async getSessionByTokenHash(tokenHash: string): Promise<AuthSessionRow | undefined> {
      const rows = await runRows<RowDataPacket>(
        'SELECT token_hash, user_id, expires_at FROM auth_sessions WHERE token_hash = ? LIMIT 1',
        [tokenHash]
      );
      return rows[0] as AuthSessionRow | undefined;
    },

    async touchSession(tokenHash: string, nowIso: string): Promise<void> {
      await runExec('UPDATE auth_sessions SET last_seen_at = ? WHERE token_hash = ?', [
        nowIso,
        tokenHash,
      ]);
    },

    async listSessionsByUser(userId: string): Promise<AuthSessionListRow[]> {
      const rows = await runRows<RowDataPacket>(
        `SELECT token_hash, COALESCE(session_id, token_hash) AS session_id,
                user_agent, ip_address, remember_me, created_at, last_seen_at, expires_at
         FROM auth_sessions
         WHERE user_id = ?
         ORDER BY last_seen_at DESC`,
        [userId]
      );
      return rows as unknown as AuthSessionListRow[];
    },

    async getSessionTokenHashByIdAndUser(
      sessionId: string,
      userId: string
    ): Promise<string | undefined> {
      const rows = await runRows<RowDataPacket>(
        'SELECT token_hash FROM auth_sessions WHERE session_id = ? AND user_id = ? LIMIT 1',
        [sessionId, userId]
      );
      return rows[0]?.token_hash ? String(rows[0].token_hash) : undefined;
    },

    async deleteSessionByTokenHash(tokenHash: string, userId?: string): Promise<void> {
      if (userId) {
        await runExec('DELETE FROM auth_sessions WHERE token_hash = ? AND user_id = ?', [
          tokenHash,
          userId,
        ]);
      } else {
        await runExec('DELETE FROM auth_sessions WHERE token_hash = ?', [tokenHash]);
      }
    },

    async deleteSessionsByUser(userId: string): Promise<void> {
      await runExec('DELETE FROM auth_sessions WHERE user_id = ?', [userId]);
    },

    async deleteOtherSessions(userId: string, keepTokenHash: string): Promise<void> {
      await runExec('DELETE FROM auth_sessions WHERE user_id = ? AND token_hash != ?', [
        userId,
        keepTokenHash,
      ]);
    },

    async getLatestOtpResendCount(email: string, purpose: string): Promise<number> {
      const rows = await runRows<RowDataPacket>(
        `SELECT resend_count FROM otp_verifications
         WHERE email = ? AND purpose = ?
         ORDER BY created_at DESC LIMIT 1`,
        [email, purpose]
      );
      return Number(rows[0]?.resend_count ?? 0);
    },

    async invalidateActiveOtps(email: string, purpose: string, usedAtIso: string): Promise<void> {
      await runExec(
        `UPDATE otp_verifications SET used_at = ?
         WHERE email = ? AND purpose = ? AND used_at IS NULL`,
        [usedAtIso, email, purpose]
      );
    },

    async createOtp(params): Promise<void> {
      await runExec(
        `INSERT INTO otp_verifications
         (id, user_id, email, purpose, otp_hash, attempts, max_attempts, resend_count, last_sent_at, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
        [
          params.id,
          params.userId,
          params.email,
          params.purpose,
          params.otpHash,
          params.maxAttempts,
          params.resendCount,
          params.lastSentAt,
          params.expiresAt,
          params.nowIso,
        ]
      );
    },

    async getLatestActiveOtp(email, purpose, userId): Promise<AuthOtpRow | undefined> {
      const rows = userId
        ? await runRows<RowDataPacket>(
            `SELECT id, user_id, email, purpose, otp_hash, attempts, max_attempts, resend_count, last_sent_at, expires_at, used_at
             FROM otp_verifications
             WHERE email = ? AND purpose = ? AND user_id = ? AND used_at IS NULL
             ORDER BY created_at DESC LIMIT 1`,
            [email, purpose, userId]
          )
        : await runRows<RowDataPacket>(
            `SELECT id, user_id, email, purpose, otp_hash, attempts, max_attempts, resend_count, last_sent_at, expires_at, used_at
             FROM otp_verifications
             WHERE email = ? AND purpose = ? AND used_at IS NULL
             ORDER BY created_at DESC LIMIT 1`,
            [email, purpose]
          );
      return rows[0] as AuthOtpRow | undefined;
    },

    async markOtpUsed(id: string, usedAtIso: string): Promise<void> {
      await runExec('UPDATE otp_verifications SET used_at = ? WHERE id = ?', [usedAtIso, id]);
    },

    async updateOtpAttempts(id: string, attempts: number, usedAtIso?: string): Promise<void> {
      if (usedAtIso) {
        await runExec('UPDATE otp_verifications SET attempts = ?, used_at = ? WHERE id = ?', [
          attempts,
          usedAtIso,
          id,
        ]);
      } else {
        await runExec('UPDATE otp_verifications SET attempts = ? WHERE id = ?', [attempts, id]);
      }
    },

    async invalidateResetGrants(userId: string, usedAtIso: string): Promise<void> {
      await runExec(
        "UPDATE verification_tokens SET used_at = ? WHERE user_id = ? AND purpose = 'reset_password' AND used_at IS NULL",
        [usedAtIso, userId]
      );
    },

    async createResetGrant(
      tokenHash: string,
      userId: string,
      expiresAt: string,
      nowIso: string
    ): Promise<void> {
      await runExec(
        "INSERT INTO verification_tokens (token_hash, user_id, purpose, expires_at, created_at) VALUES (?, ?, 'reset_password', ?, ?)",
        [tokenHash, userId, expiresAt, nowIso]
      );
    },

    async getResetGrant(tokenHash: string): Promise<VerificationTokenRow | undefined> {
      const rows = await runRows<RowDataPacket>(
        `SELECT token_hash, user_id, expires_at, used_at
         FROM verification_tokens
         WHERE token_hash = ? AND purpose = 'reset_password'
         LIMIT 1`,
        [tokenHash]
      );
      return rows[0] as VerificationTokenRow | undefined;
    },

    async markResetGrantUsed(tokenHash: string, usedAtIso: string): Promise<void> {
      await runExec('UPDATE verification_tokens SET used_at = ? WHERE token_hash = ?', [
        usedAtIso,
        tokenHash,
      ]);
    },
  };
}

export function createAuthDbStore(options: {
  driver?: AuthDbDriver;
  dbPath?: string;
  mysqlPool?: MysqlPoolLike;
} = {}): AuthDbStore {
  if (options.mysqlPool) {
    return createMysqlAuthStore({ pool: options.mysqlPool, closeOwnedPool: false });
  }
  const explicitDriver = options.driver;
  if (explicitDriver === 'mysql') {
    console.info('[Customer360 Auth] MySQL authentication adapter selected (strict no-SQLite-fallback mode).');
    return createMysqlAuthStore();
  }
  if (explicitDriver === 'sqlite' || options.dbPath) {
    return createSqliteAuthStore(options.dbPath);
  }
  const envDriver = getAuthDbDriver();
  if (envDriver === 'mysql') {
    console.info('[Customer360 Auth] MySQL authentication adapter selected (strict no-SQLite-fallback mode).');
    return createMysqlAuthStore();
  }
  return createSqliteAuthStore();
}
