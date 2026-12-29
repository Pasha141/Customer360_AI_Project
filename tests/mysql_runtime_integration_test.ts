import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { registerAuthAndWorkspaceRoutes } from '../server/authService.ts';
import type { QueryResult } from 'mysql2/promise';
import type {
  AuthOtpRow,
  AuthUserRow,
  MysqlPoolLike,
  MysqlSqlValue,
} from '../server/authDbStore.ts';
import { createResendEmailService } from '../server/emailService.ts';

interface SentMessage {
  to: string[];
  subject: string;
  text: string;
}

interface SessionTableRow {
  token_hash: string;
  session_id: string;
  user_id: string;
  user_agent: string;
  ip_address: string;
  remember_me: number;
  expires_at: string;
  created_at: string;
  last_seen_at: string;
}

interface VerificationTokenTableRow {
  token_hash: string;
  user_id: string;
  purpose: string;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

interface OtpTableRow extends AuthOtpRow {
  created_at: string;
}

const ALLOWED_TABLES = new Set([
  'users',
  'auth_sessions',
  'verification_tokens',
  'otp_verifications',
]);

/**
 * In-memory MySQL-compatible MysqlPoolLike test double.
 * Enforces the 4 persistent auth tables, UNIQUE email & google_sub constraints,
 * ON DELETE CASCADE foreign keys, and records every SQL query for audit assertions.
 */
class InMemoryMysqlPool implements MysqlPoolLike {
  users = new Map<string, AuthUserRow>();
  sessions = new Map<string, SessionTableRow>();
  verificationTokens = new Map<string, VerificationTokenTableRow>();
  otps = new Map<string, OtpTableRow>();
  executedSql: Array<{ sql: string; params: unknown[] }> = [];
  failWithError: Error | null = null;
  ended = false;

  async query<T extends QueryResult = QueryResult>(
    sql: string,
    values: MysqlSqlValue[] = []
  ): Promise<[T, unknown]> {
    return this.execute<T>(sql, values);
  }

  async end(): Promise<void> {
    this.ended = true;
  }

  private assertTableAllowed(sql: string): void {
    const tableRefs = [
      ...sql.matchAll(/\b(?:FROM|INTO|UPDATE)\s+`?([a-zA-Z0-9_]+)`?/gi),
    ].map((m) => m[1].toLowerCase());
    for (const tbl of tableRefs) {
      assert.ok(
        ALLOWED_TABLES.has(tbl),
        `MySQL runtime query targeted unexpected table "${tbl}". SQL: ${sql}`
      );
    }
  }

  async execute<T extends QueryResult = QueryResult>(
    sql: string,
    values: MysqlSqlValue[] = []
  ): Promise<[T, unknown]> {
    const norm = sql.replace(/\s+/g, ' ').trim();
    this.executedSql.push({ sql: norm, params: [...values] });
    this.assertTableAllowed(norm);

    if (this.failWithError) {
      throw this.failWithError;
    }

    // --- USERS ---
    if (/^SELECT COUNT\(\*\) AS cnt FROM users$/i.test(norm)) {
      return [[{ cnt: this.users.size }] as unknown as T, undefined];
    }
    if (/^SELECT COUNT\(\*\) AS cnt FROM users WHERE role = 'admin'$/i.test(norm)) {
      const cnt = [...this.users.values()].filter((u) => u.role === 'admin').length;
      return [[{ cnt }] as unknown as T, undefined];
    }
    if (/^SELECT COUNT\(\*\) AS cnt FROM users WHERE id != \?$/i.test(norm)) {
      const [excludeId] = values as [string];
      const cnt = [...this.users.values()].filter((u) => u.id !== excludeId).length;
      return [[{ cnt }] as unknown as T, undefined];
    }
    if (/^SELECT COUNT\(\*\) AS cnt FROM users WHERE role = 'admin' AND id != \?$/i.test(norm)) {
      const [excludeId] = values as [string];
      const cnt = [...this.users.values()].filter(
        (u) => u.role === 'admin' && u.id !== excludeId
      ).length;
      return [[{ cnt }] as unknown as T, undefined];
    }
    if (/^SELECT \* FROM users WHERE id = \? LIMIT 1$/i.test(norm)) {
      const [id] = values as [string];
      const row = this.users.get(id);
      return [(row ? [{ ...row }] : []) as unknown as T, undefined];
    }
    if (/^SELECT \* FROM users WHERE LOWER\(TRIM\(email\)\) = \? LIMIT 1$/i.test(norm)) {
      const [email] = values as [string];
      const row = [...this.users.values()].find(
        (u) => u.email.trim().toLowerCase() === email.trim().toLowerCase()
      );
      return [(row ? [{ ...row }] : []) as unknown as T, undefined];
    }
    if (/^SELECT \* FROM users WHERE google_sub = \? LIMIT 1$/i.test(norm)) {
      const [googleSub] = values as [string];
      const row = [...this.users.values()].find((u) => u.google_sub === googleSub);
      return [(row ? [{ ...row }] : []) as unknown as T, undefined];
    }
    if (/^SELECT id FROM users WHERE LOWER\(TRIM\(email\)\) = \? AND id != \? LIMIT 1$/i.test(norm)) {
      const [email, excludeId] = values as [string, string];
      const row = [...this.users.values()].find(
        (u) => u.email.trim().toLowerCase() === email.trim().toLowerCase() && u.id !== excludeId
      );
      return [(row ? [{ id: row.id }] : []) as unknown as T, undefined];
    }
    if (/^SELECT id FROM users WHERE LOWER\(TRIM\(email\)\) = \? LIMIT 1$/i.test(norm)) {
      const [email] = values as [string];
      const row = [...this.users.values()].find(
        (u) => u.email.trim().toLowerCase() === email.trim().toLowerCase()
      );
      return [(row ? [{ id: row.id }] : []) as unknown as T, undefined];
    }
    if (/^INSERT INTO users /i.test(norm)) {
      const [
        id,
        full_name,
        email,
        password_hash,
        role,
        auth_provider,
        google_sub,
        is_verified,
        is_active,
        company_name,
        job_title,
        created_at,
        updated_at,
        last_login_at,
      ] = values as [
        string,
        string,
        string,
        string,
        string,
        string,
        string | null,
        number,
        number,
        string,
        string,
        string,
        string,
        string | null,
      ];
      const normalizedEmail = email.trim().toLowerCase();
      for (const existing of this.users.values()) {
        if (existing.email.trim().toLowerCase() === normalizedEmail) {
          throw new Error('ER_DUP_ENTRY: Duplicate entry for users.email');
        }
        if (google_sub && existing.google_sub === google_sub) {
          throw new Error('ER_DUP_ENTRY: Duplicate entry for users.google_sub');
        }
      }
      this.users.set(id, {
        id,
        full_name,
        email: normalizedEmail,
        password_hash,
        role,
        auth_provider,
        google_sub,
        is_verified,
        is_active,
        company_name,
        job_title,
        created_at,
        updated_at,
        last_login_at,
      });
      return [[{ affectedRows: 1 }] as unknown as T, undefined];
    }
    if (/^UPDATE users SET google_sub = COALESCE/i.test(norm)) {
      const [googleSub, nextProvider, displayNameFallback, lastLoginAt, updatedAt, id] = values as [
        string,
        string,
        string,
        string,
        string,
        string,
      ];
      const u = this.users.get(id);
      if (u) {
        if (!u.google_sub) {
          for (const other of this.users.values()) {
            if (other.id !== id && other.google_sub === googleSub) {
              throw new Error('ER_DUP_ENTRY: Duplicate entry for users.google_sub');
            }
          }
          u.google_sub = googleSub;
        }
        u.auth_provider = nextProvider;
        u.is_verified = 1;
        if (u.full_name.trim().length < 2) u.full_name = displayNameFallback;
        u.last_login_at = lastLoginAt;
        u.updated_at = updatedAt;
      }
      return [[{ affectedRows: u ? 1 : 0 }] as unknown as T, undefined];
    }
    if (/^UPDATE users SET password_hash = \?, auth_provider = \?, is_verified = 1, updated_at = \? WHERE id = \?$/i.test(norm)) {
      const [passwordHash, nextProvider, updatedAt, id] = values as [string, string, string, string];
      const u = this.users.get(id);
      if (u) {
        u.password_hash = passwordHash;
        u.auth_provider = nextProvider;
        u.is_verified = 1;
        u.updated_at = updatedAt;
      }
      return [[{ affectedRows: u ? 1 : 0 }] as unknown as T, undefined];
    }
    if (/^UPDATE users SET password_hash = \?, auth_provider = \?, updated_at = \? WHERE id = \?$/i.test(norm)) {
      const [passwordHash, nextProvider, updatedAt, id] = values as [string, string, string, string];
      const u = this.users.get(id);
      if (u) {
        u.password_hash = passwordHash;
        u.auth_provider = nextProvider;
        u.updated_at = updatedAt;
      }
      return [[{ affectedRows: u ? 1 : 0 }] as unknown as T, undefined];
    }
    if (/^UPDATE users SET full_name = \?, company_name = \?, job_title = \?, updated_at = \? WHERE id = \?$/i.test(norm)) {
      const [fullName, companyName, jobTitle, updatedAt, id] = values as [
        string,
        string,
        string,
        string,
        string,
      ];
      const u = this.users.get(id);
      if (u) {
        u.full_name = fullName;
        u.company_name = companyName;
        u.job_title = jobTitle;
        u.updated_at = updatedAt;
      }
      return [[{ affectedRows: u ? 1 : 0 }] as unknown as T, undefined];
    }
    if (/^UPDATE users SET email = \?, is_verified = 1, updated_at = \? WHERE id = \?$/i.test(norm)) {
      const [newEmail, updatedAt, id] = values as [string, string, string];
      const u = this.users.get(id);
      if (u) {
        const normalized = newEmail.trim().toLowerCase();
        for (const other of this.users.values()) {
          if (other.id !== id && other.email === normalized) {
            throw new Error('ER_DUP_ENTRY: Duplicate entry for users.email');
          }
        }
        u.email = normalized;
        u.is_verified = 1;
        u.updated_at = updatedAt;
      }
      return [[{ affectedRows: u ? 1 : 0 }] as unknown as T, undefined];
    }
    if (/^UPDATE users SET is_verified = 1, last_login_at = \?, updated_at = \? WHERE id = \?$/i.test(norm)) {
      const [lastLoginAt, updatedAt, id] = values as [string, string, string];
      const u = this.users.get(id);
      if (u) {
        u.is_verified = 1;
        u.last_login_at = lastLoginAt;
        u.updated_at = updatedAt;
      }
      return [[{ affectedRows: u ? 1 : 0 }] as unknown as T, undefined];
    }
    if (/^UPDATE users SET last_login_at = \? WHERE id = \?$/i.test(norm)) {
      const [lastLoginAt, id] = values as [string, string];
      const u = this.users.get(id);
      if (u) u.last_login_at = lastLoginAt;
      return [[{ affectedRows: u ? 1 : 0 }] as unknown as T, undefined];
    }
    if (/^UPDATE users SET role = \?, is_active = \?, is_verified = \?, updated_at = \? WHERE id = \?$/i.test(norm)) {
      const [role, isActive, isVerified, updatedAt, id] = values as [
        string,
        number,
        number,
        string,
        string,
      ];
      const u = this.users.get(id);
      if (u) {
        u.role = role;
        u.is_active = isActive;
        u.is_verified = isVerified;
        u.updated_at = updatedAt;
      }
      return [[{ affectedRows: u ? 1 : 0 }] as unknown as T, undefined];
    }
    if (/^DELETE FROM users WHERE id = \?$/i.test(norm)) {
      const [id] = values as [string];
      const deleted = this.users.delete(id);
      // Enforce ON DELETE CASCADE foreign keys
      if (deleted) {
        for (const [k, s] of this.sessions.entries()) {
          if (s.user_id === id) this.sessions.delete(k);
        }
        for (const [k, t] of this.verificationTokens.entries()) {
          if (t.user_id === id) this.verificationTokens.delete(k);
        }
        for (const [k, o] of this.otps.entries()) {
          if (o.user_id === id) this.otps.delete(k);
        }
      }
      return [[{ affectedRows: deleted ? 1 : 0 }] as unknown as T, undefined];
    }
    if (/FROM users u ORDER BY u\.created_at DESC$/i.test(norm)) {
      const [nowIso] = values as [string];
      const rows = [...this.users.values()]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((u) => ({
          ...u,
          active_session_count: [...this.sessions.values()].filter(
            (s) => s.user_id === u.id && s.expires_at > nowIso
          ).length,
        }));
      return [rows as unknown as T, undefined];
    }

    // --- AUTH_SESSIONS ---
    if (/^INSERT INTO auth_sessions /i.test(norm)) {
      const [
        token_hash,
        session_id,
        user_id,
        user_agent,
        ip_address,
        remember_me,
        expires_at,
        created_at,
        last_seen_at,
      ] = values as [string, string, string, string, string, number, string, string, string];
      assert.ok(this.users.has(user_id), `FK violation: auth_sessions.user_id=${user_id} missing`);
      this.sessions.set(token_hash, {
        token_hash,
        session_id,
        user_id,
        user_agent,
        ip_address,
        remember_me,
        expires_at,
        created_at,
        last_seen_at,
      });
      return [[{ affectedRows: 1 }] as unknown as T, undefined];
    }
    if (/^SELECT token_hash, user_id, expires_at FROM auth_sessions WHERE token_hash = \? LIMIT 1$/i.test(norm)) {
      const [tokenHash] = values as [string];
      const s = this.sessions.get(tokenHash);
      return [
        (s ? [{ token_hash: s.token_hash, user_id: s.user_id, expires_at: s.expires_at }] : []) as unknown as T,
        undefined,
      ];
    }
    if (/^UPDATE auth_sessions SET last_seen_at = \? WHERE token_hash = \?$/i.test(norm)) {
      const [nowIso, tokenHash] = values as [string, string];
      const s = this.sessions.get(tokenHash);
      if (s) s.last_seen_at = nowIso;
      return [[{ affectedRows: s ? 1 : 0 }] as unknown as T, undefined];
    }
    if (/FROM auth_sessions WHERE user_id = \? ORDER BY last_seen_at DESC$/i.test(norm)) {
      const [userId] = values as [string];
      const rows = [...this.sessions.values()]
        .filter((s) => s.user_id === userId)
        .sort((a, b) => b.last_seen_at.localeCompare(a.last_seen_at))
        .map((s) => ({
          token_hash: s.token_hash,
          session_id: s.session_id || s.token_hash,
          user_agent: s.user_agent,
          ip_address: s.ip_address,
          remember_me: s.remember_me,
          created_at: s.created_at,
          last_seen_at: s.last_seen_at,
          expires_at: s.expires_at,
        }));
      return [rows as unknown as T, undefined];
    }
    if (/^SELECT token_hash FROM auth_sessions WHERE session_id = \? AND user_id = \? LIMIT 1$/i.test(norm)) {
      const [sessionId, userId] = values as [string, string];
      const s = [...this.sessions.values()].find(
        (row) => row.session_id === sessionId && row.user_id === userId
      );
      return [(s ? [{ token_hash: s.token_hash }] : []) as unknown as T, undefined];
    }
    if (/^DELETE FROM auth_sessions WHERE token_hash = \? AND user_id = \?$/i.test(norm)) {
      const [tokenHash, userId] = values as [string, string];
      const s = this.sessions.get(tokenHash);
      if (s && s.user_id === userId) this.sessions.delete(tokenHash);
      return [[{ affectedRows: s && s.user_id === userId ? 1 : 0 }] as unknown as T, undefined];
    }
    if (/^DELETE FROM auth_sessions WHERE token_hash = \?$/i.test(norm)) {
      const [tokenHash] = values as [string];
      const deleted = this.sessions.delete(tokenHash);
      return [[{ affectedRows: deleted ? 1 : 0 }] as unknown as T, undefined];
    }
    if (/^DELETE FROM auth_sessions WHERE user_id = \?$/i.test(norm)) {
      const [userId] = values as [string];
      let affected = 0;
      for (const [k, s] of this.sessions.entries()) {
        if (s.user_id === userId) {
          this.sessions.delete(k);
          affected++;
        }
      }
      return [[{ affectedRows: affected }] as unknown as T, undefined];
    }
    if (/^DELETE FROM auth_sessions WHERE user_id = \? AND token_hash != \?$/i.test(norm)) {
      const [userId, keepHash] = values as [string, string];
      let affected = 0;
      for (const [k, s] of this.sessions.entries()) {
        if (s.user_id === userId && k !== keepHash) {
          this.sessions.delete(k);
          affected++;
        }
      }
      return [[{ affectedRows: affected }] as unknown as T, undefined];
    }

    // --- OTP_VERIFICATIONS ---
    if (/^SELECT resend_count FROM otp_verifications WHERE email = \? AND purpose = \? ORDER BY created_at DESC LIMIT 1$/i.test(norm)) {
      const [email, purpose] = values as [string, string];
      const rows = [...this.otps.values()]
        .filter((o) => o.email === email && o.purpose === purpose)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
      return [(rows[0] ? [{ resend_count: rows[0].resend_count }] : []) as unknown as T, undefined];
    }
    if (/^UPDATE otp_verifications SET used_at = \? WHERE email = \? AND purpose = \? AND used_at IS NULL$/i.test(norm)) {
      const [usedAt, email, purpose] = values as [string, string, string];
      let affected = 0;
      for (const o of this.otps.values()) {
        if (o.email === email && o.purpose === purpose && o.used_at === null) {
          o.used_at = usedAt;
          affected++;
        }
      }
      return [[{ affectedRows: affected }] as unknown as T, undefined];
    }
    if (/^INSERT INTO otp_verifications /i.test(norm)) {
      const [
        id,
        user_id,
        email,
        purpose,
        otp_hash,
        max_attempts,
        resend_count,
        last_sent_at,
        expires_at,
        created_at,
      ] = values as [
        string,
        string | null,
        string,
        string,
        string,
        number,
        number,
        string,
        string,
        string,
      ];
      if (user_id) {
        assert.ok(this.users.has(user_id), `FK violation: otp_verifications.user_id=${user_id} missing`);
      }
      this.otps.set(id, {
        id,
        user_id,
        email,
        purpose,
        otp_hash,
        attempts: 0,
        max_attempts,
        resend_count,
        last_sent_at,
        expires_at,
        used_at: null,
        created_at,
      });
      return [[{ affectedRows: 1 }] as unknown as T, undefined];
    }
    if (/FROM otp_verifications WHERE email = \? AND purpose = \? AND user_id = \? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1$/i.test(norm)) {
      const [email, purpose, userId] = values as [string, string, string];
      const rows = [...this.otps.values()]
        .filter(
          (o) =>
            o.email === email &&
            o.purpose === purpose &&
            o.user_id === userId &&
            o.used_at === null
        )
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
      return [(rows[0] ? [{ ...rows[0] }] : []) as unknown as T, undefined];
    }
    if (/FROM otp_verifications WHERE email = \? AND purpose = \? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1$/i.test(norm)) {
      const [email, purpose] = values as [string, string];
      const rows = [...this.otps.values()]
        .filter((o) => o.email === email && o.purpose === purpose && o.used_at === null)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
      return [(rows[0] ? [{ ...rows[0] }] : []) as unknown as T, undefined];
    }
    if (/^UPDATE otp_verifications SET used_at = \? WHERE id = \?$/i.test(norm)) {
      const [usedAt, id] = values as [string, string];
      const o = this.otps.get(id);
      if (o) o.used_at = usedAt;
      return [[{ affectedRows: o ? 1 : 0 }] as unknown as T, undefined];
    }
    if (/^UPDATE otp_verifications SET attempts = \?, used_at = \? WHERE id = \?$/i.test(norm)) {
      const [attempts, usedAt, id] = values as [number, string, string];
      const o = this.otps.get(id);
      if (o) {
        o.attempts = attempts;
        o.used_at = usedAt;
      }
      return [[{ affectedRows: o ? 1 : 0 }] as unknown as T, undefined];
    }
    if (/^UPDATE otp_verifications SET attempts = \? WHERE id = \?$/i.test(norm)) {
      const [attempts, id] = values as [number, string];
      const o = this.otps.get(id);
      if (o) o.attempts = attempts;
      return [[{ affectedRows: o ? 1 : 0 }] as unknown as T, undefined];
    }

    // --- VERIFICATION_TOKENS ---
    if (/^UPDATE verification_tokens SET used_at = \? WHERE user_id = \? AND purpose = 'reset_password' AND used_at IS NULL$/i.test(norm)) {
      const [usedAt, userId] = values as [string, string];
      let affected = 0;
      for (const t of this.verificationTokens.values()) {
        if (t.user_id === userId && t.purpose === 'reset_password' && t.used_at === null) {
          t.used_at = usedAt;
          affected++;
        }
      }
      return [[{ affectedRows: affected }] as unknown as T, undefined];
    }
    if (/^INSERT INTO verification_tokens \(token_hash, user_id, purpose, expires_at, created_at\) VALUES \(\?, \?, 'reset_password', \?, \?\)$/i.test(norm)) {
      const [token_hash, user_id, expires_at, created_at] = values as [
        string,
        string,
        string,
        string,
      ];
      assert.ok(this.users.has(user_id), `FK violation: verification_tokens.user_id=${user_id} missing`);
      this.verificationTokens.set(token_hash, {
        token_hash,
        user_id,
        purpose: 'reset_password',
        expires_at,
        used_at: null,
        created_at,
      });
      return [[{ affectedRows: 1 }] as unknown as T, undefined];
    }
    if (/^SELECT token_hash, user_id, expires_at, used_at FROM verification_tokens WHERE token_hash = \? AND purpose = 'reset_password' LIMIT 1$/i.test(norm)) {
      const [tokenHash] = values as [string];
      const t = this.verificationTokens.get(tokenHash);
      return [
        (t && t.purpose === 'reset_password'
          ? [{ token_hash: t.token_hash, user_id: t.user_id, expires_at: t.expires_at, used_at: t.used_at }]
          : []) as unknown as T,
        undefined,
      ];
    }
    if (/^UPDATE verification_tokens SET used_at = \? WHERE token_hash = \?$/i.test(norm)) {
      const [usedAt, tokenHash] = values as [string, string];
      const t = this.verificationTokens.get(tokenHash);
      if (t) t.used_at = usedAt;
      return [[{ affectedRows: t ? 1 : 0 }] as unknown as T, undefined];
    }

    throw new Error(`Unrecognized SQL statement in InMemoryMysqlPool: ${norm}`);
  }
}

class CookieJar {
  private map = new Map<string, string>();

  ingest(res: Response): void {
    const getSetCookie = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
    const rawList = typeof getSetCookie === 'function' ? getSetCookie.call(res.headers) : [];
    for (const raw of rawList) {
      const firstPart = raw.split(';')[0] ?? '';
      const eqIdx = firstPart.indexOf('=');
      if (eqIdx <= 0) continue;
      const name = firstPart.slice(0, eqIdx).trim();
      const val = firstPart.slice(eqIdx + 1).trim();
      if (/Max-Age=0\b/i.test(raw) || val === '') {
        this.map.delete(name);
      } else {
        this.map.set(name, decodeURIComponent(val));
      }
    }
  }

  get(name: string): string | undefined {
    return this.map.get(name);
  }

  header(): string {
    return Array.from(this.map.entries())
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('; ');
  }
}

async function apiCall(
  baseUrl: string,
  jar: CookieJar | null,
  endpoint: string,
  options: { method?: string; body?: unknown; includeCsrf?: boolean } = {}
): Promise<{ status: number; json: Record<string, unknown> }> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (jar) {
    const cookieStr = jar.header();
    if (cookieStr) headers['Cookie'] = cookieStr;
    if (options.includeCsrf !== false && method !== 'GET') {
      const csrf = jar.get('c360_csrf');
      if (csrf) headers['X-CSRF-Token'] = csrf;
    }
  }
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  if (jar) jar.ingest(res);
  const json = (await res.json()) as Record<string, unknown>;
  return { status: res.status, json };
}

function extractOtp(text: string): string {
  const m = /\b(\d{6})\b/.exec(text);
  assert.ok(m, `Expected 6-digit OTP in email text:\n${text}`);
  return m[1];
}

function startServer(app: express.Express): Promise<{ server: ReturnType<express.Express['listen']>; url: string }> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind ephemeral port'));
        return;
      }
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
    server.on('error', reject);
  });
}

function withEnv<T>(vars: Record<string, string | undefined>, fn: () => Promise<T>): Promise<T> {
  const saved: Record<string, string | undefined> = {};
  for (const k of Object.keys(vars)) {
    saved[k] = process.env[k];
    if (vars[k] === undefined) delete process.env[k];
    else process.env[k] = vars[k];
  }
  return fn().finally(() => {
    for (const k of Object.keys(vars)) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });
}

async function runTests(): Promise<void> {
  const previousOtpHashPepper = process.env.OTP_HASH_PEPPER;
  process.env.OTP_HASH_PEPPER = crypto.randomBytes(32).toString('hex');

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c360_mysql_rt_'));
  const sentinelSqlitePath = path.join(tempDir, 'should_not_exist.db');

  // ------------------------------------------------------------------
  // 1. Full MySQL Runtime Integration (Zero SQLite touched!)
  // ------------------------------------------------------------------
  const pool = new InMemoryMysqlPool();
  const sentEmails: SentMessage[] = [];
  const emailService = createResendEmailService({
    send: async (payload) => {
      sentEmails.push({
        to: [...payload.to],
        subject: payload.subject,
        text: payload.text,
      });
      return { id: `mock_${crypto.randomUUID()}` };
    },
  });

  // Mock Google OAuth server
  let mockSub = 'google-sub-mysql-1';
  let mockEmail = 'google.mysql@example.com';
  let mockName = 'Google MySQL User';
  let expectedChallenge = '';
  const mockGoogleApp = express();
  mockGoogleApp.use(express.urlencoded({ extended: false }));
  mockGoogleApp.post('/token', (req, res) => {
    const verifier = String(req.body.code_verifier || '');
    if (expectedChallenge) {
      const computed = crypto.createHash('sha256').update(verifier).digest('base64url');
      assert.equal(computed, expectedChallenge, 'PKCE code_verifier mismatch');
    }
    res.json({ access_token: 'mock-mysql-gtoken', token_type: 'Bearer', expires_in: 3600 });
  });
  mockGoogleApp.get('/userinfo', (_req, res) => {
    res.json({ sub: mockSub, email: mockEmail, email_verified: true, name: mockName });
  });
  const mockGoogle = await startServer(mockGoogleApp);

  const mysqlApp = express();
  mysqlApp.use(express.json());
  const mysqlHandle = await withEnv({ CUSTOMER360_SQLITE_PATH: sentinelSqlitePath }, async () =>
    registerAuthAndWorkspaceRoutes(mysqlApp, {
      mysqlPool: pool,
      emailService,
      googleOAuth: {
        clientId: 'mock-client-id',
        clientSecret: 'mock-client-secret',
        authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenUrl: `${mockGoogle.url}/token`,
        userInfoUrl: `${mockGoogle.url}/userinfo`,
        redirectUri: 'http://127.0.0.1/auth/callback',
      },
    })
  );
  assert.equal(mysqlHandle.driver, 'mysql');
  assert.equal(mysqlHandle.dbPath, '(mysql-external)');
  assert.equal(fs.existsSync(sentinelSqlitePath), false, 'MySQL mode must NOT create any SQLite file');

  const srv = await startServer(mysqlApp);
  try {
    // 1a. Bootstrap status
    const boot = await apiCall(srv.url, null, '/api/auth/bootstrap-status');
    assert.equal(boot.status, 200);
    assert.equal(boot.json.dbDriver, 'mysql');
    assert.equal(boot.json.totalUsers, 0);
    assert.equal(boot.json.hasAdmin, false);

    // 1b. Register 1st user -> admin
    const adminEmail = 'mysql.rt.admin@example.com';
    const regAdmin = await apiCall(srv.url, null, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'MySQL Admin',
        email: adminEmail,
        password: 'AdminPassword1',
        confirmPassword: 'AdminPassword1',
        termsAccepted: true,
      },
    });
    assert.equal(regAdmin.status, 201);
    assert.equal(pool.users.size, 1);

    // Wrong OTP increments attempts; valid OTP verifies
    const adminOtp = extractOtp(sentEmails[sentEmails.length - 1].text);
    const badVerify = await apiCall(srv.url, null, '/api/auth/verify-email', {
      method: 'POST',
      body: { email: adminEmail, otp: adminOtp === '000000' ? '111111' : '000000' },
    });
    assert.equal(badVerify.status, 400);
    const adminOtpRow = [...pool.otps.values()].find(
      (o) => o.email === adminEmail && o.purpose === 'verify_email'
    );
    assert.equal(adminOtpRow?.attempts, 1);

    const adminJar1 = new CookieJar();
    const okVerify = await apiCall(srv.url, adminJar1, '/api/auth/verify-email', {
      method: 'POST',
      body: { email: adminEmail, otp: adminOtp },
    });
    assert.equal(okVerify.status, 200);
    assert.equal((okVerify.json.user as { role: string }).role, 'admin');

    // 1c. Register 2nd user -> analyst
    const analystEmail = 'mysql.rt.analyst@example.com';
    const regAnalyst = await apiCall(srv.url, null, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'MySQL Analyst',
        email: analystEmail,
        password: 'AnalystPassword1',
        confirmPassword: 'AnalystPassword1',
        termsAccepted: true,
      },
    });
    assert.equal(regAnalyst.status, 201);
    const analystOtp = extractOtp(sentEmails[sentEmails.length - 1].text);
    const analystJar = new CookieJar();
    const verifyAnalyst = await apiCall(srv.url, analystJar, '/api/auth/verify-email', {
      method: 'POST',
      body: { email: analystEmail, otp: analystOtp },
    });
    assert.equal(verifyAnalyst.status, 200);
    assert.equal((verifyAnalyst.json.user as { role: string }).role, 'analyst');

    // 1d. Invalid password login rejected
    const badLogin = await apiCall(srv.url, null, '/api/auth/login', {
      method: 'POST',
      body: { email: adminEmail, password: 'WrongPassword1' },
    });
    assert.equal(badLogin.status, 401);

    // 1e. Concurrent sessions (3 parallel logins + parallel /api/auth/me + revoke-one + revoke-others + logout)
    const adminJar2 = new CookieJar();
    const adminJar3 = new CookieJar();
    const loginResults = await Promise.all([
      apiCall(srv.url, adminJar1, '/api/auth/login', {
        method: 'POST',
        body: { email: adminEmail, password: 'AdminPassword1', rememberMe: true },
      }),
      apiCall(srv.url, adminJar2, '/api/auth/login', {
        method: 'POST',
        body: { email: adminEmail, password: 'AdminPassword1' },
      }),
      apiCall(srv.url, adminJar3, '/api/auth/login', {
        method: 'POST',
        body: { email: adminEmail, password: 'AdminPassword1' },
      }),
    ]);
    for (const r of loginResults) assert.equal(r.status, 200);

    const meResults = await Promise.all([
      apiCall(srv.url, adminJar1, '/api/auth/me'),
      apiCall(srv.url, adminJar2, '/api/auth/me'),
      apiCall(srv.url, adminJar3, '/api/auth/me'),
    ]);
    for (const r of meResults) assert.equal(r.status, 200);

    const sessList = await apiCall(srv.url, adminJar1, '/api/auth/sessions');
    assert.equal(sessList.status, 200);
    const sessions = sessList.json.sessions as Array<{ id: string; isCurrent: boolean }>;
    assert.ok(sessions.length >= 4, `Expected >= 4 active sessions, got ${sessions.length}`);

    const otherSession = sessions.find((s) => !s.isCurrent)!;
    const revokeOne = await apiCall(srv.url, adminJar1, `/api/auth/sessions/${otherSession.id}`, {
      method: 'DELETE',
    });
    assert.equal(revokeOne.status, 200);

    const revokeOthers = await apiCall(srv.url, adminJar1, '/api/auth/sessions/revoke-others', {
      method: 'POST',
    });
    assert.equal(revokeOthers.status, 200);

    const afterRevoke = await apiCall(srv.url, adminJar1, '/api/auth/sessions');
    assert.equal((afterRevoke.json.sessions as unknown[]).length, 1);

    // 1f. Google OAuth new user creation + initial password setup -> hybrid -> email/password login
    const gJar = new CookieJar();
    const gInit = await apiCall(srv.url, gJar, '/api/auth/google/url?mode=signup&inIframe=0');
    const gUrl = new URL(String(gInit.json.url));
    expectedChallenge = gUrl.searchParams.get('code_challenge') ?? '';
    const gCb = await fetch(
      `${srv.url}/auth/callback?code=g1&state=${encodeURIComponent(gUrl.searchParams.get('state')!)}`,
      { headers: { Cookie: gJar.header() } }
    );
    assert.equal(gCb.status, 200);
    gJar.ingest(gCb);

    const gMe = await apiCall(srv.url, gJar, '/api/auth/me');
    assert.equal(gMe.status, 200);
    assert.equal((gMe.json.user as { authProvider: string }).authProvider, 'google');
    assert.equal((gMe.json.user as { hasPassword: boolean }).hasPassword, false);

    // Set initial password (no currentPassword required for google-only user)
    const setPwd = await apiCall(srv.url, gJar, '/api/auth/change-password', {
      method: 'POST',
      body: { newPassword: 'HybridPassword1', confirmPassword: 'HybridPassword1' },
    });
    assert.equal(setPwd.status, 200);
    assert.equal((setPwd.json.user as { authProvider: string }).authProvider, 'hybrid');
    assert.equal((setPwd.json.user as { hasPassword: boolean }).hasPassword, true);

    // Sign in with email/password for the newly hybrid Google user
    const gPwdJar = new CookieJar();
    const gPwdLogin = await apiCall(srv.url, gPwdJar, '/api/auth/login', {
      method: 'POST',
      body: { email: mockEmail, password: 'HybridPassword1' },
    });
    assert.equal(gPwdLogin.status, 200);

    // Google OAuth lookup by existing google_sub
    const gSubInit = await apiCall(srv.url, new CookieJar(), '/api/auth/google/url?mode=signin&inIframe=1');
    const gSubUrl = new URL(String(gSubInit.json.url));
    expectedChallenge = gSubUrl.searchParams.get('code_challenge') ?? '';
    const gExchange = await apiCall(srv.url, new CookieJar(), '/api/auth/google/exchange', {
      method: 'POST',
      body: {
        state: gSubInit.json.state,
        flowToken: gSubInit.json.flowToken,
        code: 'g-sub-reuse',
      },
    });
    assert.equal(gExchange.status, 200);
    assert.equal((gExchange.json.user as { email: string }).email, mockEmail);

    // Google OAuth links to an existing password-only email account (analyst)
    mockSub = 'google-sub-linked-analyst';
    mockEmail = analystEmail;
    mockName = 'MySQL Analyst';
    const linkInit = await apiCall(srv.url, new CookieJar(), '/api/auth/google/url?mode=signin&inIframe=1');
    const linkUrl = new URL(String(linkInit.json.url));
    expectedChallenge = linkUrl.searchParams.get('code_challenge') ?? '';
    const linkExchange = await apiCall(srv.url, new CookieJar(), '/api/auth/google/exchange', {
      method: 'POST',
      body: {
        state: linkInit.json.state,
        flowToken: linkInit.json.flowToken,
        code: 'g-link-analyst',
      },
    });
    assert.equal(linkExchange.status, 200);
    assert.equal((linkExchange.json.user as { authProvider: string }).authProvider, 'hybrid');

    // 1g. Profile update + email change OTP
    const profRes = await apiCall(srv.url, adminJar1, '/api/auth/profile', {
      method: 'PATCH',
      body: { fullName: 'MySQL Admin Updated', companyName: 'C360 Labs', jobTitle: 'Lead Analyst' },
    });
    assert.equal(profRes.status, 200);
    assert.equal((profRes.json.user as { companyName: string }).companyName, 'C360 Labs');

    // 1h. Password change revokes other sessions
    const secondGJar = new CookieJar();
    await apiCall(srv.url, secondGJar, '/api/auth/login', {
      method: 'POST',
      body: { email: 'google.mysql@example.com', password: 'HybridPassword1' },
    });
    const changePwd = await apiCall(srv.url, gPwdJar, '/api/auth/change-password', {
      method: 'POST',
      body: {
        currentPassword: 'HybridPassword1',
        newPassword: 'HybridPassword2',
        confirmPassword: 'HybridPassword2',
      },
    });
    assert.equal(changePwd.status, 200);
    assert.equal((await apiCall(srv.url, secondGJar, '/api/auth/me')).status, 401);

    // A DB failure during forgot-password retains safe server diagnostics and a generic API response.
    pool.failWithError = Object.assign(new Error('do-not-log-this-diagnostic-sentinel'), {
      code: 'ER_ACCESS_DENIED_ERROR',
      errno: 1045,
      sqlState: '28000',
    });
    const diagnostics: unknown[][] = [];
    const originalConsoleError = console.error;
    console.error = (...args: unknown[]) => diagnostics.push(args);
    let failedForgot: Awaited<ReturnType<typeof apiCall>>;
    try {
      failedForgot = await apiCall(srv.url, null, '/api/auth/forgot-password', {
        method: 'POST',
        body: { email: 'google.mysql@example.com' },
      });
    } finally {
      console.error = originalConsoleError;
      pool.failWithError = null;
    }
    assert.equal(failedForgot.status, 503);
    assert.equal(failedForgot.json.code, 'AUTH_DB_UNAVAILABLE');
    const serializedDiagnostics = JSON.stringify(diagnostics);
    assert.match(serializedDiagnostics, /SELECT users/);
    assert.match(serializedDiagnostics, /ER_ACCESS_DENIED_ERROR/);
    assert.doesNotMatch(serializedDiagnostics, /do-not-log-this-diagnostic-sentinel/);

    // 1i. Forgot password -> OTP -> reset password invalidates all sessions
    const forgot = await apiCall(srv.url, null, '/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'google.mysql@example.com' },
    });
    assert.equal(forgot.status, 200);
    const storedResetOtp = [...pool.otps.values()].find(
      (row) => row.email === 'google.mysql@example.com' && row.purpose === 'reset_password'
    );
    assert.ok(storedResetOtp, 'Forgot password must store a reset OTP');
    assert.equal(storedResetOtp.otp_hash.length, 97, 'OTP hash must fit CHAR(97)');
    const resetOtp = extractOtp(sentEmails[sentEmails.length - 1].text);
    assert.match(storedResetOtp.otp_hash, /^p[0-9a-f]{31}:[0-9a-f]{64}$/);
    const legacySalt = '0123456789abcdef0123456789abcdef';
    const legacyDigest = crypto
      .createHmac('sha256', legacySalt)
      .update(`reset_password:google.mysql@example.com:${resetOtp}`, 'utf8')
      .digest('hex');
    storedResetOtp.otp_hash = `${legacySalt}:${legacyDigest}`;
    const resetJar = new CookieJar();
    const verifyReset = await apiCall(srv.url, resetJar, '/api/auth/verify-reset-otp', {
      method: 'POST',
      body: { email: 'google.mysql@example.com', otp: resetOtp },
    });
    assert.equal(verifyReset.status, 200);
    assert.ok(pool.verificationTokens.size >= 1, 'Reset grant must be stored in verification_tokens');
    const doReset = await apiCall(srv.url, resetJar, '/api/auth/reset-password', {
      method: 'POST',
      body: { newPassword: 'HybridPassword3', confirmPassword: 'HybridPassword3' },
    });
    assert.equal(doReset.status, 200);
    assert.equal((await apiCall(srv.url, gPwdJar, '/api/auth/me')).status, 401);
    const relogin = await apiCall(srv.url, new CookieJar(), '/api/auth/login', {
      method: 'POST',
      body: { email: 'google.mysql@example.com', password: 'HybridPassword3' },
    });
    assert.equal(relogin.status, 200);

    // 1j. RBAC & admin deactivation revokes sessions
    const analystAdminForbidden = await apiCall(srv.url, analystJar, '/api/admin/users');
    assert.equal(analystAdminForbidden.status, 403);
    const adminUsers = await apiCall(srv.url, adminJar1, '/api/admin/users');
    assert.equal(adminUsers.status, 200);
    const usersList = adminUsers.json.users as Array<{ id: string; email: string }>;
    assert.equal(usersList.length, 3);

    const analystRecord = usersList.find((u) => u.email === analystEmail)!;
    const deactivate = await apiCall(srv.url, adminJar1, `/api/admin/users/${analystRecord.id}`, {
      method: 'PATCH',
      body: { isActive: false },
    });
    assert.equal(deactivate.status, 200);
    assert.equal((await apiCall(srv.url, analystJar, '/api/auth/me')).status, 401);

    // 1k. Logout clears session in MySQL
    const logoutRes = await apiCall(srv.url, adminJar1, '/api/auth/logout', { method: 'POST' });
    assert.equal(logoutRes.status, 200);
    assert.equal((await apiCall(srv.url, adminJar1, '/api/auth/me')).status, 401);

    // 1l. Verify zero SQLite files were created & all SQL queries were parameterized
    assert.equal(fs.existsSync(sentinelSqlitePath), false, 'SQLite file must never be created in MySQL mode');
    assert.ok(pool.executedSql.length > 30, 'Expected MySQL pool to execute auth queries');
    for (const q of pool.executedSql) {
      assert.ok(!q.sql.includes(adminEmail), `SQL must be parameterized, leaked email: ${q.sql}`);
      assert.ok(!q.sql.includes('AdminPassword1'), `SQL must never contain plaintext passwords`);
    }

    // 1m. Verify MySQL connection failure fails closed (503 AUTH_DB_UNAVAILABLE, no leak, no fallback)
    const leakSentinelHost = 'secret-mysql-internal-host.invalid';
    const leakSentinelPass = 'super-secret-db-pass-xyz';
    pool.failWithError = new Error(
      `connect ECONNREFUSED ${leakSentinelHost}:3306 using password ${leakSentinelPass}`
    );
    const failLogin = await apiCall(srv.url, null, '/api/auth/login', {
      method: 'POST',
      body: { email: adminEmail, password: 'AdminPassword1' },
    });
    assert.equal(failLogin.status, 503);
    assert.equal(failLogin.json.code, 'AUTH_DB_UNAVAILABLE');
    const failText = JSON.stringify(failLogin.json);
    assert.ok(!failText.includes(leakSentinelHost), 'Error payload must not leak MySQL host');
    assert.ok(!failText.includes(leakSentinelPass), 'Error payload must not leak MySQL password');

    const failBoot = await apiCall(srv.url, null, '/api/auth/bootstrap-status');
    assert.equal(failBoot.status, 503);
    assert.equal(failBoot.json.code, 'AUTH_DB_UNAVAILABLE');

    const failReg = await apiCall(srv.url, null, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Fail User',
        email: 'mysql.down@example.com',
        password: 'StrongPassword1',
        confirmPassword: 'StrongPassword1',
        termsAccepted: true,
      },
    });
    assert.equal(failReg.status, 503);
    assert.equal(failReg.json.code, 'AUTH_DB_UNAVAILABLE');

    pool.failWithError = null;
    assert.equal(fs.existsSync(sentinelSqlitePath), false, 'SQLite fallback must never trigger on MySQL error');
  } finally {
    srv.server.close();
    mockGoogle.server.close();
    await mysqlHandle.closeDb();
  }

  // ------------------------------------------------------------------
  // 2. Missing MySQL env vars with driver: 'mysql' -> 503, zero SQLite
  // ------------------------------------------------------------------
  const unconfSqlitePath = path.join(tempDir, 'unconf_should_not_exist.db');
  const unconfApp = express();
  unconfApp.use(express.json());
  const unconfHandle = await withEnv(
    {
      AUTH_DB_DRIVER: 'mysql',
      MYSQL_HOST: undefined,
      MYSQL_USER: undefined,
      MYSQL_PASSWORD: undefined,
      MYSQL_DATABASE: undefined,
      MYSQL_URL: undefined,
      CUSTOMER360_SQLITE_PATH: unconfSqlitePath,
    },
    async () => registerAuthAndWorkspaceRoutes(unconfApp, { driver: 'mysql', emailService })
  );
  const unconfSrv = await startServer(unconfApp);
  try {
    const b = await apiCall(unconfSrv.url, null, '/api/auth/bootstrap-status');
    assert.equal(b.status, 503);
    assert.equal(b.json.code, 'AUTH_DB_UNAVAILABLE');

    const l = await apiCall(unconfSrv.url, null, '/api/auth/login', {
      method: 'POST',
      body: { email: 'x@example.com', password: 'Password1' },
    });
    assert.equal(l.status, 503);
    assert.equal(l.json.code, 'AUTH_DB_UNAVAILABLE');
    assert.equal(fs.existsSync(unconfSqlitePath), false, 'Unconfigured MySQL must NOT create SQLite file');
  } finally {
    unconfSrv.server.close();
    await unconfHandle.closeDb();
  }

  // ------------------------------------------------------------------
  // 3. Concurrent sessions on SQLite adapter path (default dev mode)
  // ------------------------------------------------------------------
  const sqliteDbPath = path.join(tempDir, 'sqlite_concurrent.db');
  const sqliteApp = express();
  sqliteApp.use(express.json());
  const sqliteHandle = registerAuthAndWorkspaceRoutes(sqliteApp, {
    driver: 'sqlite',
    dbPath: sqliteDbPath,
    emailService,
  });
  assert.equal(sqliteHandle.driver, 'sqlite');
  const sqliteSrv = await startServer(sqliteApp);
  try {
    const sEmail = 'sqlite.concurrent@example.com';
    const reg = await apiCall(sqliteSrv.url, null, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'SQLite Concurrent',
        email: sEmail,
        password: 'SqlitePassword1',
        confirmPassword: 'SqlitePassword1',
        termsAccepted: true,
      },
    });
    assert.equal(reg.status, 201);
    const otp = extractOtp(sentEmails[sentEmails.length - 1].text);
    const j1 = new CookieJar();
    assert.equal(
      (
        await apiCall(sqliteSrv.url, j1, '/api/auth/verify-email', {
          method: 'POST',
          body: { email: sEmail, otp },
        })
      ).status,
      200
    );

    const j2 = new CookieJar();
    const j3 = new CookieJar();
    const logins = await Promise.all([
      apiCall(sqliteSrv.url, j1, '/api/auth/login', {
        method: 'POST',
        body: { email: sEmail, password: 'SqlitePassword1' },
      }),
      apiCall(sqliteSrv.url, j2, '/api/auth/login', {
        method: 'POST',
        body: { email: sEmail, password: 'SqlitePassword1' },
      }),
      apiCall(sqliteSrv.url, j3, '/api/auth/login', {
        method: 'POST',
        body: { email: sEmail, password: 'SqlitePassword1' },
      }),
    ]);
    for (const r of logins) assert.equal(r.status, 200);

    const checks = await Promise.all([
      apiCall(sqliteSrv.url, j1, '/api/auth/me'),
      apiCall(sqliteSrv.url, j2, '/api/auth/me'),
      apiCall(sqliteSrv.url, j3, '/api/auth/me'),
    ]);
    for (const r of checks) assert.equal(r.status, 200);

    const revOthers = await apiCall(sqliteSrv.url, j1, '/api/auth/sessions/revoke-others', {
      method: 'POST',
    });
    assert.equal(revOthers.status, 200);
    assert.equal((await apiCall(sqliteSrv.url, j2, '/api/auth/me')).status, 401);
    assert.equal((await apiCall(sqliteSrv.url, j1, '/api/auth/me')).status, 200);
    assert.equal(fs.existsSync(sqliteDbPath), true);
  } finally {
    sqliteSrv.server.close();
    await sqliteHandle.closeDb();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  if (previousOtpHashPepper === undefined) delete process.env.OTP_HASH_PEPPER;
  else process.env.OTP_HASH_PEPPER = previousOtpHashPepper;

  console.log('ALL mysql_runtime_integration_test checks passed (MySQL full lifecycle, OAuth, RBAC, concurrent sessions, fail-closed 503, SQLite concurrent sessions).');
}

runTests().catch((err) => {
  console.error('mysql_runtime_integration_test FAILED:', err);
  process.exit(1);
});
