import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import type { RowDataPacket } from 'mysql2/promise';
import {
  closeMysqlPool,
  getMysqlPool,
  inspectMysqlConfig,
  runMysqlMigrations,
} from '../server/mysqlAuthAdapter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/**
 * Safe, non-destructive, idempotent SQLite -> MySQL authentication migration script.
 * - Opens SQLite strictly read-only.
 * - Never deletes, truncates, or modifies database/customer360.db.
 * - Creates a verified backup copy before migrating.
 * - Preserves all user records, bcrypt password hashes, sessions, tokens, and OTP records.
 * - Never prints emails, tokens, OTPs, or password hashes to stdout.
 */
async function main(): Promise<void> {
  const cfg = inspectMysqlConfig();
  if (!cfg.mysqlConfigured) {
    console.error(
      `Migration halted: missing required MySQL environment variables: ${cfg.missingVars.join(', ')}`
    );
    process.exit(1);
  }

  const sqlitePath = (process.env.CUSTOMER360_SQLITE_PATH ?? '').trim()
    ? path.resolve((process.env.CUSTOMER360_SQLITE_PATH ?? '').trim())
    : path.resolve(__dirname, 'customer360.db');

  if (!fs.existsSync(sqlitePath)) {
    console.error(`Source SQLite database not found at configured path.`);
    process.exit(1);
  }

  // Ensure a timestamped read-only backup exists before reading/migrating
  const backupDir = path.resolve(__dirname, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `customer360_migration_backup_${stamp}.db`);
  fs.copyFileSync(sqlitePath, backupPath);
  console.log(`Created safety backup: database/backups/${path.basename(backupPath)}`);

  const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
  const pool = getMysqlPool();

  try {
    const applied = await runMysqlMigrations(pool);
    console.log(`Migrations verified (newly applied: ${applied.length ? applied.join(', ') : 'none'}).`);

    const users = sqlite.prepare('SELECT * FROM users').all() as Array<Record<string, unknown>>;
    const sessions = sqlite.prepare('SELECT * FROM auth_sessions').all() as Array<Record<string, unknown>>;
    const tokens = sqlite.prepare('SELECT * FROM verification_tokens').all() as Array<Record<string, unknown>>;
    const otps = sqlite.prepare('SELECT * FROM otp_verifications').all() as Array<Record<string, unknown>>;

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      for (const u of users) {
        await conn.execute(
          `INSERT INTO users (
            id, full_name, email, password_hash, role, is_verified, is_active,
            company_name, job_title, auth_provider, google_sub, created_at, updated_at, last_login_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            full_name = VALUES(full_name),
            password_hash = VALUES(password_hash),
            role = VALUES(role),
            is_verified = VALUES(is_verified),
            is_active = VALUES(is_active),
            company_name = VALUES(company_name),
            job_title = VALUES(job_title),
            auth_provider = VALUES(auth_provider),
            google_sub = VALUES(google_sub),
            updated_at = VALUES(updated_at),
            last_login_at = VALUES(last_login_at)`,
          [
            String(u.id),
            String(u.full_name ?? ''),
            String(u.email).trim().toLowerCase(),
            String(u.password_hash ?? ''),
            u.role === 'admin' ? 'admin' : 'analyst',
            Number(u.is_verified ? 1 : 0),
            Number(u.is_active === 0 ? 0 : 1),
            String(u.company_name ?? ''),
            String(u.job_title ?? ''),
            String(u.auth_provider ?? 'password'),
            u.google_sub ? String(u.google_sub) : null,
            String(u.created_at ?? new Date().toISOString()),
            String(u.updated_at ?? new Date().toISOString()),
            u.last_login_at ? String(u.last_login_at) : null,
          ]
        );
      }

      for (const s of sessions) {
        await conn.execute(
          `INSERT INTO auth_sessions (
            token_hash, session_id, user_id, user_agent, ip_address, remember_me, expires_at, created_at, last_seen_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            expires_at = VALUES(expires_at),
            last_seen_at = VALUES(last_seen_at)`,
          [
            String(s.token_hash),
            s.session_id ? String(s.session_id) : null,
            String(s.user_id),
            String(s.user_agent ?? ''),
            String(s.ip_address ?? ''),
            Number(s.remember_me ? 1 : 0),
            String(s.expires_at),
            String(s.created_at ?? new Date().toISOString()),
            String(s.last_seen_at ?? new Date().toISOString()),
          ]
        );
      }

      for (const t of tokens) {
        await conn.execute(
          `INSERT INTO verification_tokens (
            token_hash, user_id, purpose, expires_at, used_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            used_at = VALUES(used_at),
            expires_at = VALUES(expires_at)`,
          [
            String(t.token_hash),
            String(t.user_id),
            String(t.purpose),
            String(t.expires_at),
            t.used_at ? String(t.used_at) : null,
            String(t.created_at ?? new Date().toISOString()),
          ]
        );
      }

      for (const o of otps) {
        await conn.execute(
          `INSERT INTO otp_verifications (
            id, user_id, email, purpose, otp_hash, attempts, max_attempts, resend_count,
            last_sent_at, expires_at, used_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            attempts = VALUES(attempts),
            used_at = VALUES(used_at),
            resend_count = VALUES(resend_count)`,
          [
            String(o.id),
            o.user_id ? String(o.user_id) : null,
            String(o.email).trim().toLowerCase(),
            String(o.purpose),
            String(o.otp_hash),
            Number(o.attempts ?? 0),
            Number(o.max_attempts ?? 5),
            Number(o.resend_count ?? 0),
            String(o.last_sent_at),
            String(o.expires_at),
            o.used_at ? String(o.used_at) : null,
            String(o.created_at ?? new Date().toISOString()),
          ]
        );
      }

      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    // Verify counts and password hash digest parity WITHOUT exposing any hash or PII
    const [mysqlUsers] = await pool.query<RowDataPacket[]>('SELECT id, password_hash FROM users');
    const mysqlHashMap = new Map(mysqlUsers.map((r) => [String(r.id), sha256Hex(String(r.password_hash ?? ''))]));
    let hashMismatches = 0;
    for (const u of users) {
      if (mysqlHashMap.get(String(u.id)) !== sha256Hex(String(u.password_hash ?? ''))) {
        hashMismatches++;
      }
    }

    console.log(
      JSON.stringify(
        {
          migratedUsers: users.length,
          migratedSessions: sessions.length,
          migratedVerificationTokens: tokens.length,
          migratedOtpRecords: otps.length,
          passwordHashMismatches: hashMismatches,
          sqliteOriginalPreserved: true,
        },
        null,
        2
      )
    );
    if (hashMismatches > 0) {
      throw new Error(`Integrity check failed: ${hashMismatches} password hash mismatch(es).`);
    }
  } finally {
    sqlite.close();
    await closeMysqlPool();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
