import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  createAuthDbStore,
  isAuthDbUnavailableError,
  resolveSqliteDbPath,
  type AuthDbDriver,
  type AuthDbStore,
  type AuthOtpRow as OtpRow,
  type AuthUserRow as UserRow,
  type MysqlPoolLike,
} from './authDbStore.ts';
import { createEmailService, getAppUrl, type EmailService } from './emailService.ts';
import {
  buildChangeEmailOtpEmail,
  buildEmailChangedEmail,
  buildPasswordChangedEmail,
  buildPasswordResetOtpEmail,
  buildResendVerifyOtpEmail,
  buildSecurityNotificationEmail,
  buildWelcomeVerifyOtpEmail,
} from './emailTemplates.ts';

export { resolveSqliteDbPath };

export type UserRole = 'admin' | 'analyst';
export type AuthProvider = 'password' | 'google' | 'hybrid';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  authProvider: AuthProvider;
  hasPassword: boolean;
  isVerified: boolean;
  isActive: boolean;
  companyName: string;
  jobTitle: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface SessionInfo {
  id: string;
  userAgent: string;
  ipAddress: string;
  rememberMe: boolean;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
  authTokenHash?: string;
  authViaCookie?: boolean;
}


export interface GoogleOAuthTestOptions {
  clientId?: string;
  clientSecret?: string;
  authorizeUrl?: string;
  tokenUrl?: string;
  userInfoUrl?: string;
  redirectUri?: string;
}

export interface AuthServiceOptions {
  emailService?: EmailService;
  dbPath?: string;
  driver?: AuthDbDriver;
  authStore?: AuthDbStore;
  mysqlPool?: MysqlPoolLike;
  googleOAuth?: GoogleOAuthTestOptions;
}

const BCRYPT_ROUNDS = 12;
const STANDARD_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const REMEMBER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_TTL_MINUTES = 5;
const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const RESET_GRANT_TTL_MS = 10 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const MAX_OAUTH_PENDING_STATES = 1000;
const GOOGLE_OAUTH_ONLY_HASH = '!google-oauth-only';

const MAX_LOGIN_ATTEMPTS = 8;
const MAX_REGISTER_ATTEMPTS = 12;
const MAX_OTP_REQUESTS = 8;
const MAX_OTP_VERIFY_ATTEMPTS = 15;

const SESSION_COOKIE_NAME = 'c360_session';
const CSRF_COOKIE_NAME = 'c360_csrf';
const RESET_COOKIE_NAME = 'c360_reset';
const OAUTH_STATE_COOKIE_NAME = 'oauth_state_nonce';

const rateLimitStore = new Map<string, number[]>();
const cooldownStore = new Map<string, number>();

interface PendingOAuthState {
  nonceHash: string;
  flowTokenHash: string;
  codeVerifier: string;
  mode: 'signin' | 'signup';
  rememberMe: boolean;
  claimInitialAdmin: boolean;
  inIframe: boolean;
  expiresAt: number;
}

const globalOAuthStore = globalThis as typeof globalThis & {
  __c360OAuthPendingStates?: Map<string, PendingOAuthState>;
};
const oauthPendingStates = (globalOAuthStore.__c360OAuthPendingStates ??= new Map());

function checkRateLimit(bucketKey: string, limit: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const timestamps = (rateLimitStore.get(bucketKey) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (timestamps.length >= limit) {
    const oldest = timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - oldest)) / 1000));
    rateLimitStore.set(bucketKey, timestamps);
    return { allowed: false, retryAfterSec };
  }
  timestamps.push(now);
  rateLimitStore.set(bucketKey, timestamps);
  return { allowed: true, retryAfterSec: 0 };
}

function clearRateLimit(bucketKey: string): void {
  rateLimitStore.delete(bucketKey);
}

function checkCooldown(bucketKey: string): { ready: boolean; retryAfterSec: number } {
  const now = Date.now();
  const lastAt = cooldownStore.get(bucketKey) ?? 0;
  const elapsed = now - lastAt;
  if (lastAt > 0 && elapsed < OTP_COOLDOWN_MS) {
    return { ready: false, retryAfterSec: Math.max(1, Math.ceil((OTP_COOLDOWN_MS - elapsed) / 1000)) };
  }
  return { ready: true, retryAfterSec: 0 };
}

function markCooldown(bucketKey: string): void {
  cooldownStore.set(bucketKey, Date.now());
}

function getClientIp(req: Request): string {
  const ip = (req.ip || req.socket?.remoteAddress || 'unknown').trim();
  return ip ? ip.slice(0, 64) : 'unknown';
}

function getUserAgent(req: Request): string {
  const raw = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
  return raw.trim().slice(0, 220) || 'Unknown Browser';
}

function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

function safeEqualStrings(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!stored) return false;
  if (stored.startsWith('$2a$') || stored.startsWith('$2b$') || stored.startsWith('$2y$')) {
    return bcrypt.compare(password, stored);
  }
  // Legacy scrypt migration fallback (salt:hex)
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  const expectedBuf = Buffer.from(hexHash, 'hex');
  const actualBuf = crypto.scryptSync(password, salt, 64);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

const OTP_HASH_VERSION_PREFIX = 'p';
const OTP_HASH_PEPPER_MIN_BYTES = 32;

class OtpHashConfigurationError extends Error {
  constructor() {
    super('OTP hash security configuration is unavailable.');
    this.name = 'OtpHashConfigurationError';
  }
}

export function getOtpHashConfigurationDiagnostics(): {
  otpHashPepperConfigured: boolean;
  otpHashPepperValid: boolean;
} {
  const pepper = (process.env.OTP_HASH_PEPPER ?? '').trim();
  return {
    otpHashPepperConfigured: pepper.length > 0,
    otpHashPepperValid: Buffer.byteLength(pepper, 'utf8') >= OTP_HASH_PEPPER_MIN_BYTES,
  };
}

function requireOtpHashPepper(): string {
  const pepper = (process.env.OTP_HASH_PEPPER ?? '').trim();
  if (Buffer.byteLength(pepper, 'utf8') < OTP_HASH_PEPPER_MIN_BYTES) {
    throw new OtpHashConfigurationError();
  }
  return pepper;
}

function hashOtp(purpose: string, email: string, otp: string, pepper: string): string {
  const salt = crypto.randomBytes(16).toString('hex').slice(0, 31);
  const digest = crypto
    .createHmac('sha256', pepper)
    .update(`${salt}:${purpose}:${email.toLowerCase()}:${otp}`, 'utf8')
    .digest('hex');
  return `${OTP_HASH_VERSION_PREFIX}${salt}:${digest}`;
}

function verifyOtpHash(purpose: string, email: string, otp: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [storedSalt, expectedHex] = parts;
  if (!/^[0-9a-f]{64}$/.test(expectedHex)) return false;

  let actualHex: string;
  if (new RegExp(`^${OTP_HASH_VERSION_PREFIX}[0-9a-f]{31}$`).test(storedSalt)) {
    const pepper = requireOtpHashPepper();
    const salt = storedSalt.slice(OTP_HASH_VERSION_PREFIX.length);
    actualHex = crypto
      .createHmac('sha256', pepper)
      .update(`${salt}:${purpose}:${email.toLowerCase()}:${otp}`, 'utf8')
      .digest('hex');
  } else if (/^[0-9a-f]{32}$/.test(storedSalt)) {
    actualHex = crypto
      .createHmac('sha256', storedSalt)
      .update(`${purpose}:${email.toLowerCase()}:${otp}`, 'utf8')
      .digest('hex');
  } else {
    return false;
  }

  return safeEqualStrings(actualHex, expectedHex);
}

function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

function validateEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function validatePasswordComplexity(password: string): string | null {
  if (password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 128) {
    return 'Password must not exceed 128 characters.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter.';
  }
  if (!/\d/.test(password)) {
    return 'Password must include at least one number.';
  }
  return null;
}

function normalizeAuthProvider(raw: string | undefined, hasPwd: boolean): AuthProvider {
  if (raw === 'hybrid') return 'hybrid';
  if (raw === 'google') return hasPwd ? 'hybrid' : 'google';
  return 'password';
}

function rowHasLocalPassword(row: Pick<UserRow, 'password_hash'>): boolean {
  return Boolean(row.password_hash && row.password_hash !== GOOGLE_OAUTH_ONLY_HASH);
}

function toAuthUser(row: UserRow): AuthUser {
  const hasPassword = rowHasLocalPassword(row);
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role === 'admin' ? 'admin' : 'analyst',
    authProvider: normalizeAuthProvider(row.auth_provider, hasPassword),
    hasPassword,
    isVerified: row.is_verified === 1,
    isActive: row.is_active === 1,
    companyName: row.company_name ?? '',
    jobTitle: row.job_title ?? '',
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at ?? null,
  };
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function getCookieValues(cookieHeader: string | undefined, targetName: string): string[] {
  const out: string[] = [];
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key !== targetName) continue;
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!rawVal) continue;
    try {
      const decoded = decodeURIComponent(rawVal).trim();
      if (decoded) out.push(decoded);
    } catch {
      out.push(rawVal);
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const protoHeader = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim().toLowerCase();
  if (protoHeader === 'https') return true;
  const originHeader = String(req.headers.origin ?? '').toLowerCase();
  if (originHeader.startsWith('https://')) return true;
  const refererHeader = String(req.headers.referer ?? '').toLowerCase();
  if (refererHeader.startsWith('https://')) return true;
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (host && !host.startsWith('127.0.0.1') && !host.startsWith('localhost') && getAppUrl().startsWith('https://')) {
    return true;
  }
  return false;
}

function serializeCookie(
  name: string,
  value: string,
  req: Request,
  options: {
    httpOnly: boolean;
    maxAgeSec?: number;
    path?: string;
    partitioned?: boolean;
  }
): string {
  const https = isHttpsRequest(req);
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${options.path ?? '/'}`];
  if (typeof options.maxAgeSec === 'number') {
    parts.push(`Max-Age=${Math.max(0, Math.floor(options.maxAgeSec))}`);
  }
  if (options.httpOnly) {
    parts.push('HttpOnly');
  }
  if (https) {
    parts.push('SameSite=None', 'Secure');
    if (options.partitioned !== false) {
      parts.push('Partitioned');
    }
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

function createGoogleOAuthState(params: {
  mode: 'signin' | 'signup';
  rememberMe: boolean;
  claimInitialAdmin: boolean;
  inIframe: boolean;
}): { state: string; nonce: string; flowToken: string; codeChallenge: string } {
  const now = Date.now();
  for (const [k, entry] of oauthPendingStates.entries()) {
    if (entry.expiresAt <= now) oauthPendingStates.delete(k);
  }
  while (oauthPendingStates.size >= MAX_OAUTH_PENDING_STATES) {
    const oldestKey = oauthPendingStates.keys().next().value;
    if (!oldestKey) break;
    oauthPendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const flowToken = crypto.randomBytes(32).toString('hex');
  const codeVerifier = crypto.randomBytes(48).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier, 'utf8').digest('base64url');

  oauthPendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    flowTokenHash: sha256Hex(flowToken),
    codeVerifier,
    mode: params.mode,
    rememberMe: params.rememberMe,
    claimInitialAdmin: params.claimInitialAdmin,
    inIframe: params.inIframe,
    expiresAt: now + OAUTH_STATE_TTL_MS,
  });
  return { state, nonce, flowToken, codeChallenge };
}

function inspectAndConsumeGoogleOAuthState(params: {
  incomingState: string | undefined;
  cookieNonce: string | undefined;
  flowToken?: string | undefined;
  requireConsume: boolean;
}): {
  ok: true;
  entry: PendingOAuthState;
} | {
  ok: false;
  reason: 'missing_state' | 'state_not_found' | 'state_expired' | 'missing_proof' | 'nonce_mismatch' | 'flow_token_mismatch';
} {
  if (!params.incomingState) {
    return { ok: false, reason: 'missing_state' };
  }
  const entry = oauthPendingStates.get(params.incomingState);
  if (!entry) {
    return { ok: false, reason: 'state_not_found' };
  }
  if (entry.expiresAt <= Date.now()) {
    oauthPendingStates.delete(params.incomingState);
    return { ok: false, reason: 'state_expired' };
  }

  if (params.flowToken !== undefined) {
    if (!params.flowToken || !safeEqualStrings(entry.flowTokenHash, sha256Hex(params.flowToken))) {
      if (params.requireConsume) oauthPendingStates.delete(params.incomingState);
      return { ok: false, reason: 'flow_token_mismatch' };
    }
    if (params.requireConsume) {
      oauthPendingStates.delete(params.incomingState);
    }
    return { ok: true, entry };
  }

  if (params.cookieNonce) {
    if (!safeEqualStrings(entry.nonceHash, sha256Hex(params.cookieNonce))) {
      oauthPendingStates.delete(params.incomingState);
      return { ok: false, reason: 'nonce_mismatch' };
    }
    if (params.requireConsume) {
      oauthPendingStates.delete(params.incomingState);
    }
    return { ok: true, entry };
  }

  if (entry.inIframe && !params.requireConsume) {
    // Browser blocked third-party oauth_state_nonce cookie inside cross-site iframe fetch;
    // keep entry unconsumed and defer proof verification to same-origin opener flowToken exchange.
    return { ok: true, entry };
  }

  return { ok: false, reason: 'missing_proof' };
}

function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Google authentication failed.' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusTitle = success ? 'Google Sign-In Complete' : 'Google Sign-In Failed';
  const statusText = success
    ? 'Authentication successful. Returning to your Customer360 AI workspace...'
    : errorMessage || 'Authentication failed. You can close this window and try again.';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${statusTitle}</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #E9DFC9; color: #343126; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; }
      .card { background: #F8F4E9; border: 1px solid #D5C8AF; border-radius: 12px; padding: 24px; max-width: 420px; text-align: center; box-shadow: 0 8px 24px rgba(52,49,38,0.08); }
      h1 { margin: 0 0 8px; font-size: 18px; color: #343B27; }
      p { margin: 0; font-size: 13px; color: #827968; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${statusTitle}</h1>
      <p>${statusText.replace(/</g, '&lt;')}</p>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
  </body>
</html>`;
}

function renderOAuthHandshakeHtml(state: string, code: string): string {
  const payload = { type: 'OAUTH_AUTH_HANDSHAKE', state, code };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Completing Google Sign-In</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #E9DFC9; color: #343126; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; }
      .card { background: #F8F4E9; border: 1px solid #D5C8AF; border-radius: 12px; padding: 24px; max-width: 420px; text-align: center; box-shadow: 0 8px 24px rgba(52,49,38,0.08); }
      h1 { margin: 0 0 8px; font-size: 18px; color: #343B27; }
      p { margin: 0; font-size: 13px; color: #827968; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>Completing Google Sign-In</h1>
      <p id="status">Verifying workspace session and returning to Customer360 AI...</p>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          document.getElementById('status').textContent = 'Please initiate Google Sign-In from the Customer360 AI window with popups allowed.';
        }
      })();
    </script>
  </body>
</html>`;
}

function resolveGoogleOAuthConfig(override?: GoogleOAuthTestOptions): {
  configured: boolean;
  clientId: string;
  clientSecret: string;
  authorizeUrl: string;
  tokenUrl: string;
  userInfoUrl: string;
  redirectUri: string;
  configError: string | null;
} {
  const clientId = (override?.clientId ?? process.env['GOOGLE_CLIENT_ID'] ?? '').trim();
  const clientSecret = (override?.clientSecret ?? process.env['GOOGLE_CLIENT_SECRET'] ?? '').trim();
  const appBase = (getAppUrl() || 'http://localhost:3000').replace(/\/+$/, '');
  const redirectUri = override?.redirectUri ?? `${appBase}/auth/callback`;
  const authorizeUrl = override?.authorizeUrl ?? 'https://accounts.google.com/o/oauth2/v2/auth';
  const tokenUrl = override?.tokenUrl ?? 'https://oauth2.googleapis.com/token';
  const userInfoUrl = override?.userInfoUrl ?? 'https://openidconnect.googleapis.com/v1/userinfo';

  const placeholderIds = new Set(['', 'MY_GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_ID']);
  const placeholderSecrets = new Set(['', 'MY_GOOGLE_CLIENT_SECRET', 'GOOGLE_CLIENT_SECRET']);

  if (placeholderIds.has(clientId) || placeholderSecrets.has(clientSecret)) {
    return {
      configured: false,
      clientId: '',
      clientSecret: '',
      authorizeUrl,
      tokenUrl,
      userInfoUrl,
      redirectUri,
      configError:
        'Google OAuth is not configured (missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET in environment secrets).',
    };
  }

  return {
    configured: true,
    clientId,
    clientSecret,
    authorizeUrl,
    tokenUrl,
    userInfoUrl,
    redirectUri,
    configError: null,
  };
}

function appendSetCookie(res: Response, cookieString: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookieString);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieString]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieString]);
  }
}


function isAllowedOrigin(req: Request): boolean {
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (!originHeader) return true;

  let originHost = '';
  try {
    originHost = new URL(originHeader).host.toLowerCase();
  } catch {
    return false;
  }

  const forwardedHost = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (forwardedHost && originHost === forwardedHost) {
    return true;
  }

  const appUrl = getAppUrl();
  if (appUrl) {
    try {
      if (new URL(appUrl).host.toLowerCase() === originHost) return true;
    } catch {
      // ignore invalid APP_URL
    }
  }
  return false;
}

export interface AuthServiceHandle {
  requireAuth: (req: AuthenticatedRequest, res: Response, next: NextFunction) => void;
  driver: AuthDbDriver;
  dbPath: string;
  checkpointDb: (mode?: 'PASSIVE' | 'TRUNCATE') => void;
  closeDb: () => Promise<void>;
}

export function registerAuthAndWorkspaceRoutes(app: Express, options: AuthServiceOptions = {}): AuthServiceHandle {
  const store =
    options.authStore ??
    createAuthDbStore({
      driver: options.driver,
      dbPath: options.dbPath,
      mysqlPool: options.mysqlPool,
    });
  const dbPath = store.dbPath;
  const emailService = options.emailService ?? createEmailService();

  const checkpointDb = (mode: 'PASSIVE' | 'TRUNCATE' = 'PASSIVE'): void => {
    store.checkpoint(mode);
  };

  const closeDb = async (): Promise<void> => {
    await store.close();
  };

  const sendAuthDbError = (res: Response, err: unknown): void => {
    if (err instanceof OtpHashConfigurationError) {
      res.status(503).json({
        error: 'Email verification is temporarily unavailable. Please contact support.',
        code: 'OTP_HASH_UNAVAILABLE',
      });
      return;
    }
    if (isAuthDbUnavailableError(err)) {
      res.status(503).json({
        error: err.message,
        code: 'AUTH_DB_UNAVAILABLE',
      });
      return;
    }
    console.error('[Customer360 Auth] Unexpected authentication error:', err instanceof Error ? err.message : 'Unknown error');
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Authentication service encountered an unexpected error.',
        code: 'AUTH_INTERNAL_ERROR',
      });
    }
  };

  const handleAsync =
    <Req extends Request>(fn: (req: Req, res: Response) => Promise<void>) =>
    (req: Req, res: Response): void => {
      void fn(req, res).catch((err) => sendAuthDbError(res, err));
    };

  const issueCsrfCookie = (req: Request, res: Response): string => {
    const cookies = parseCookies(req.headers.cookie);
    const existing = cookies[CSRF_COOKIE_NAME];
    const csrfToken = existing && existing.length >= 24 ? existing : crypto.randomBytes(24).toString('hex');
    appendSetCookie(
      res,
      serializeCookie(CSRF_COOKIE_NAME, csrfToken, req, {
        httpOnly: false,
        maxAgeSec: 30 * 24 * 60 * 60,
        path: '/',
      })
    );
    return csrfToken;
  };

  const verifyCsrfAndOrigin = (req: Request, res: Response): boolean => {
    if (!isAllowedOrigin(req)) {
      console.warn('[Customer360 Auth] CSRF rejected', {
        reason: 'origin_mismatch',
        path: req.path,
        method: req.method,
      });
      res.status(403).json({
        error: 'Cross-origin request rejected by CSRF origin policy.',
        code: 'CSRF_ORIGIN_MISMATCH',
      });
      return false;
    }
    const cookieTokens = getCookieValues(req.headers.cookie, CSRF_COOKIE_NAME);
    const headerToken =
      typeof req.headers['x-csrf-token'] === 'string' ? req.headers['x-csrf-token'].trim() : '';

    if (cookieTokens.length === 0 || !headerToken || !cookieTokens.some((tok) => safeEqualStrings(tok, headerToken))) {
      const reason =
        cookieTokens.length === 0
          ? 'missing_csrf_cookie'
          : !headerToken
            ? 'missing_csrf_header'
            : 'csrf_mismatch';
      console.warn('[Customer360 Auth] CSRF rejected', {
        reason,
        path: req.path,
        method: req.method,
        cookieCount: cookieTokens.length,
      });
      res.status(403).json({
        error: 'Security verification token missing or expired. Refresh and retry.',
        code: 'CSRF_TOKEN_INVALID',
      });
      return false;
    }
    return true;
  };

  const createSessionAndSetCookies = async (
    req: Request,
    res: Response,
    userId: string,
    rememberMe: boolean
  ): Promise<{ csrfToken: string; expiresAt: string; sessionId: string }> => {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256Hex(rawToken);
    const sessionId = `sess_${crypto.randomUUID()}`;
    const ttlMs = rememberMe ? REMEMBER_SESSION_TTL_MS : STANDARD_SESSION_TTL_MS;
    const maxAgeSec = Math.floor(ttlMs / 1000);
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + ttlMs).toISOString();

    await store.createSession({
      tokenHash,
      sessionId,
      userId,
      userAgent: getUserAgent(req),
      ipAddress: getClientIp(req),
      rememberMe,
      expiresAt,
      nowIso,
    });

    appendSetCookie(
      res,
      serializeCookie(SESSION_COOKIE_NAME, rawToken, req, {
        httpOnly: true,
        maxAgeSec,
        path: '/',
      })
    );
    const csrfToken = issueCsrfCookie(req, res);
    return { csrfToken, expiresAt, sessionId };
  };

  const clearAuthCookies = (req: Request, res: Response): void => {
    appendSetCookie(
      res,
      serializeCookie(SESSION_COOKIE_NAME, '', req, {
        httpOnly: true,
        maxAgeSec: 0,
        path: '/',
      })
    );
  };

  const issueOtpRecord = async (params: {
    userId: string | null;
    email: string;
    purpose: 'verify_email' | 'reset_password' | 'change_email';
  }): Promise<{ otpId: string; otp: string }> => {
    const pepper = requireOtpHashPepper();
    const prevCount = await store.getLatestOtpResendCount(params.email, params.purpose);

    const nowIso = new Date().toISOString();
    await store.invalidateActiveOtps(params.email, params.purpose, nowIso);

    const otpId = `otp_${crypto.randomUUID()}`;
    const otp = generateSixDigitOtp();
    const otpHash = hashOtp(params.purpose, params.email, otp, pepper);
    const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();
    const resendCount = prevCount + 1;

    await store.createOtp({
      id: otpId,
      userId: params.userId,
      email: params.email,
      purpose: params.purpose,
      otpHash,
      maxAttempts: OTP_MAX_ATTEMPTS,
      resendCount,
      lastSentAt: nowIso,
      expiresAt,
      nowIso,
    });

    return { otpId, otp };
  };

  const issueResetGrantToken = async (userId: string): Promise<string> => {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + RESET_GRANT_TTL_MS).toISOString();
    const nowIso = new Date().toISOString();
    await store.invalidateResetGrants(userId, nowIso);
    await store.createResetGrant(tokenHash, userId, expiresAt, nowIso);
    return rawToken;
  };

  const verifyOtpSubmission = async (params: {
    email: string;
    purpose: 'verify_email' | 'reset_password' | 'change_email';
    otp: string;
    userId?: string;
  }): Promise<
    | { ok: true; row: OtpRow }
    | { ok: false; status: number; code: string; error: string }
  > => {
    const row = await store.getLatestActiveOtp(params.email, params.purpose, params.userId);

    if (!row) {
      return {
        ok: false,
        status: 400,
        code: 'OTP_INVALID',
        error: 'Invalid or already used 6-digit verification code. Request a fresh code.',
      };
    }

    if (Date.parse(row.expires_at) <= Date.now()) {
      await store.markOtpUsed(row.id, new Date().toISOString());
      return {
        ok: false,
        status: 400,
        code: 'OTP_EXPIRED',
        error: 'Verification code has expired (5-minute limit). Request a new code.',
      };
    }

    if (row.attempts >= row.max_attempts) {
      await store.markOtpUsed(row.id, new Date().toISOString());
      return {
        ok: false,
        status: 429,
        code: 'OTP_LOCKED',
        error: 'Maximum verification attempts exceeded. Please request a new 6-digit code.',
      };
    }

    if (!verifyOtpHash(params.purpose, params.email, params.otp, row.otp_hash)) {
      const nextAttempts = row.attempts + 1;
      if (nextAttempts >= row.max_attempts) {
        await store.updateOtpAttempts(row.id, nextAttempts, new Date().toISOString());
        return {
          ok: false,
          status: 429,
          code: 'OTP_LOCKED',
          error: 'Too many incorrect codes entered. This OTP has been invalidated—request a new code.',
        };
      }
      await store.updateOtpAttempts(row.id, nextAttempts);
      const remaining = row.max_attempts - nextAttempts;
      return {
        ok: false,
        status: 400,
        code: 'OTP_INVALID',
        error: `Incorrect 6-digit code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      };
    }

    return { ok: true, row };
  };

  const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    void (async () => {
      const cookieTokens = getCookieValues(req.headers.cookie, SESSION_COOKIE_NAME);
      const authHeader = req.headers.authorization || '';
      const bearerMatch = /^Bearer\s+([A-Za-z0-9._-]+)$/i.exec(authHeader.trim());

      const viaCookie = cookieTokens.length > 0;
      const candidates = viaCookie ? cookieTokens : bearerMatch?.[1] ? [bearerMatch[1]] : [];

      if (candidates.length === 0) {
        res.status(401).json({ error: 'Authentication required. Please sign in.', code: 'UNAUTHORIZED' });
        return;
      }

      if (viaCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())) {
        if (!verifyCsrfAndOrigin(req, res)) {
          return;
        }
      }

      let matchedHash = '';
      let sessionRow: { token_hash: string; user_id: string; expires_at: string } | undefined;
      let sawExpired = false;
      for (const candidate of candidates) {
        const candidateHash = sha256Hex(candidate);
        const row = await store.getSessionByTokenHash(candidateHash);
        if (!row) continue;
        if (Date.parse(row.expires_at) <= Date.now()) {
          await store.deleteSessionByTokenHash(candidateHash);
          sawExpired = true;
          continue;
        }
        matchedHash = candidateHash;
        sessionRow = row;
        break;
      }

      if (!sessionRow) {
        if (viaCookie) clearAuthCookies(req, res);
        if (sawExpired) {
          res.status(401).json({ error: 'Session expired. Please sign in again.', code: 'SESSION_EXPIRED' });
        } else {
          res.status(401).json({ error: 'Invalid or expired session. Please sign in again.', code: 'SESSION_INVALID' });
        }
        return;
      }
      const tokenHash = matchedHash;

      const userRow = await store.getUserById(sessionRow.user_id);

      if (!userRow) {
        await store.deleteSessionByTokenHash(tokenHash);
        if (viaCookie) clearAuthCookies(req, res);
        res.status(401).json({ error: 'Account not found.', code: 'ACCOUNT_NOT_FOUND' });
        return;
      }

      if (userRow.is_active !== 1) {
        await store.deleteSessionsByUser(userRow.id);
        if (viaCookie) clearAuthCookies(req, res);
        res.status(403).json({
          error: 'This account has been deactivated by an administrator.',
          code: 'ACCOUNT_DEACTIVATED',
        });
        return;
      }

      if (userRow.is_verified !== 1) {
        if (viaCookie) clearAuthCookies(req, res);
        res.status(403).json({
          error: 'Please verify your email address with the 6-digit OTP before accessing your workspace.',
          code: 'EMAIL_UNVERIFIED',
        });
        return;
      }

      await store.touchSession(tokenHash, new Date().toISOString());
      req.authUser = toAuthUser(userRow);
      req.authTokenHash = tokenHash;
      req.authViaCookie = viaCookie;
      next();
    })().catch((err) => sendAuthDbError(res, err));
  };

  const requireAdmin = (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || req.authUser.role !== 'admin') {
      res.status(403).json({ error: 'Administrator privileges required.', code: 'FORBIDDEN_ADMIN' });
      return;
    }
    next();
  };

  app.get('/api/auth/csrf', (req: Request, res: Response) => {
    const csrfToken = issueCsrfCookie(req, res);
    res.json({ csrfToken });
  });

  app.get(
    '/api/auth/bootstrap-status',
    handleAsync(async (req: Request, res: Response) => {
      const [adminCount, totalUsers] = await Promise.all([store.countAdmins(), store.countUsers()]);
      const csrfToken = issueCsrfCookie(req, res);
      const googleCfg = resolveGoogleOAuthConfig(options.googleOAuth);
      res.json({
        hasAdmin: adminCount > 0,
        totalUsers,
        dbDriver: store.driver,
        emailConfigured: emailService.isConfigured(),
        emailConfigError: emailService.getConfigError(),
        googleConfigured: googleCfg.configured,
        googleConfigError: googleCfg.configError,
        googleRedirectUri: googleCfg.redirectUri,
        csrfToken,
      });
    })
  );

  const completeGoogleOAuthCode = async (params: {
    req: Request;
    res: Response;
    code: string;
    pending: PendingOAuthState;
    googleCfg: ReturnType<typeof resolveGoogleOAuthConfig>;
  }): Promise<{ ok: true; user: AuthUser; csrfToken: string } | { ok: false; status: number; message: string }> => {
    const tokenResp = await fetch(params.googleCfg.tokenUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: params.googleCfg.clientId,
        client_secret: params.googleCfg.clientSecret,
        code: params.code,
        code_verifier: params.pending.codeVerifier,
        redirect_uri: params.googleCfg.redirectUri,
      }),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Google token exchange failed.');
    }

    const profileResp = await fetch(params.googleCfg.userInfoUrl, {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: 'application/json',
      },
    });
    const profile = (await profileResp.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    const googleSub = typeof profile.sub === 'string' ? profile.sub.trim() : '';
    const email = normalizeEmail(profile.email);
    if (!profileResp.ok || !googleSub || !validateEmail(email) || profile.email_verified !== true) {
      return {
        ok: false,
        status: 400,
        message: 'Google did not return a verified primary email address for this account.',
      };
    }

    const displayNameRaw = typeof profile.name === 'string' ? profile.name.trim() : '';
    const displayName = displayNameRaw.length >= 2 ? displayNameRaw.slice(0, 80) : email.split('@')[0];

    let userRow = await store.getUserByGoogleSub(googleSub);

    if (!userRow) {
      userRow = await store.getUserByEmail(email);
    }

    const nowIso = new Date().toISOString();
    if (userRow) {
      if (userRow.is_active !== 1) {
        return {
          ok: false,
          status: 403,
          message: 'This account has been deactivated by an administrator.',
        };
      }
      const nextProvider: AuthProvider = rowHasLocalPassword(userRow) ? 'hybrid' : 'google';
      await store.linkGoogleUser({
        id: userRow.id,
        googleSub,
        nextProvider,
        displayNameFallback: displayName,
        nowIso,
      });
      userRow = (await store.getUserById(userRow.id)) as UserRow;
    } else {
      const noAdminYet = (await store.countAdmins()) === 0;
      const assignedRole: UserRole = noAdminYet && params.pending.claimInitialAdmin ? 'admin' : 'analyst';
      const userId = `usr_${crypto.randomUUID()}`;

      await store.createUser({
        id: userId,
        fullName: displayName,
        email,
        passwordHash: GOOGLE_OAUTH_ONLY_HASH,
        role: assignedRole,
        authProvider: 'google',
        googleSub,
        isVerified: true,
        isActive: true,
        lastLoginAt: nowIso,
      });

      userRow = (await store.getUserById(userId)) as UserRow;
    }

    checkpointDb('PASSIVE');
    const session = await createSessionAndSetCookies(params.req, params.res, userRow.id, params.pending.rememberMe);
    return {
      ok: true,
      user: toAuthUser(userRow),
      csrfToken: session.csrfToken,
    };
  };

  app.get('/api/auth/google/url', (req: Request, res: Response) => {
    const googleCfg = resolveGoogleOAuthConfig(options.googleOAuth);
    if (!googleCfg.configured) {
      res.status(503).json({
        error:
          googleCfg.configError ??
          'Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Settings > Secrets.',
        code: 'GOOGLE_OAUTH_UNCONFIGURED',
      });
      return;
    }

    const mode = req.query['mode'] === 'signup' ? 'signup' : 'signin';
    const rememberMe = req.query['rememberMe'] !== '0';
    const claimInitialAdmin = req.query['claimInitialAdmin'] !== '0';
    const inIframe = req.query['inIframe'] === '1';

    const { state, nonce, flowToken, codeChallenge } = createGoogleOAuthState({
      mode,
      rememberMe,
      claimInitialAdmin,
      inIframe,
    });

    appendSetCookie(
      res,
      serializeCookie(OAUTH_STATE_COOKIE_NAME, nonce, req, {
        httpOnly: true,
        maxAgeSec: Math.floor(OAUTH_STATE_TTL_MS / 1000),
        path: '/',
        partitioned: false,
      })
    );

    const params = new URLSearchParams({
      client_id: googleCfg.clientId,
      redirect_uri: googleCfg.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });

    res.json({
      url: `${googleCfg.authorizeUrl}?${params.toString()}`,
      state,
      flowToken,
    });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req: Request, res: Response) => {
    const googleCfg = resolveGoogleOAuthConfig(options.googleOAuth);
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const cookies = parseCookies(req.headers.cookie);
    const stateNonce = cookies[OAUTH_STATE_COOKIE_NAME];

    appendSetCookie(
      res,
      serializeCookie(OAUTH_STATE_COOKIE_NAME, '', req, {
        httpOnly: true,
        maxAgeSec: 0,
        path: '/',
        partitioned: false,
      })
    );
    appendSetCookie(
      res,
      serializeCookie(OAUTH_STATE_COOKIE_NAME, '', req, {
        httpOnly: true,
        maxAgeSec: 0,
        path: '/auth/callback',
        partitioned: false,
      })
    );

    if (!googleCfg.configured) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Google OAuth credentials are not configured on this server.'));
      return;
    }

    if (error) {
      const msg =
        error === 'access_denied'
          ? 'Google sign-in was cancelled.'
          : `Google sign-in failed (${error}).`;
      res.status(400).type('html').send(renderOAuthCallbackHtml(false, msg));
      return;
    }

    if (!code) {
      console.warn('[Customer360 Google OAuth] Callback missing authorization code', {
        hasState: Boolean(state),
        hasNonceCookie: Boolean(stateNonce),
      });
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Missing Google authorization code. Please retry.'));
      return;
    }

    const inspectResult = inspectAndConsumeGoogleOAuthState({
      incomingState: state,
      cookieNonce: stateNonce,
      requireConsume: false,
    });

    if (!inspectResult.ok) {
      console.warn('[Customer360 Google OAuth] State validation failed on callback', {
        reason: inspectResult.reason,
        hasState: Boolean(state),
        hasNonceCookie: Boolean(stateNonce),
      });
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Invalid or expired Google OAuth security state. Please retry.'));
      return;
    }

    if (inspectResult.entry.inIframe || !stateNonce) {
      // Cross-site iframe (e.g. AI Studio Preview): defer token exchange and session cookie creation
      // to POST /api/auth/google/exchange from window.opener so flowToken validates Login CSRF and
      // HttpOnly Partitioned cookies are issued directly inside the iframe cookie partition.
      res.status(200).type('html').send(renderOAuthHandshakeHtml(state!, code));
      return;
    }

    const consumed = inspectAndConsumeGoogleOAuthState({
      incomingState: state,
      cookieNonce: stateNonce,
      requireConsume: true,
    });
    if (!consumed.ok) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Invalid or expired Google OAuth security state. Please retry.'));
      return;
    }

    try {
      const result = await completeGoogleOAuthCode({
        req,
        res,
        code,
        pending: consumed.entry,
        googleCfg,
      });
      if (!result.ok) {
        res.status(result.status).type('html').send(renderOAuthCallbackHtml(false, result.message));
        return;
      }
      res.status(200).type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      if (isAuthDbUnavailableError(err)) {
        res
          .status(503)
          .type('html')
          .send(renderOAuthCallbackHtml(false, err.message));
        return;
      }
      console.error('[Customer360 Google OAuth] Callback error:', err);
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Google sign-in could not be completed. Please try again.'));
    }
  });

  app.post('/api/auth/google/exchange', async (req: Request, res: Response) => {
    if (!isAllowedOrigin(req)) {
      res.status(403).json({
        error: 'Cross-origin OAuth exchange rejected.',
        code: 'CSRF_ORIGIN_MISMATCH',
      });
      return;
    }

    const googleCfg = resolveGoogleOAuthConfig(options.googleOAuth);
    if (!googleCfg.configured) {
      res.status(503).json({
        error: 'Google OAuth credentials are not configured.',
        code: 'GOOGLE_OAUTH_UNCONFIGURED',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      state?: unknown;
      code?: unknown;
      flowToken?: unknown;
    };
    const state = typeof body.state === 'string' ? body.state.trim() : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const flowToken = typeof body.flowToken === 'string' ? body.flowToken.trim() : '';

    if (!code || !state || !flowToken) {
      res.status(400).json({
        error: 'Missing Google OAuth verification parameters.',
        code: 'BAD_OAUTH_EXCHANGE',
      });
      return;
    }

    const consumed = inspectAndConsumeGoogleOAuthState({
      incomingState: state,
      cookieNonce: undefined,
      flowToken,
      requireConsume: true,
    });
    if (!consumed.ok) {
      console.warn('[Customer360 Google OAuth] Exchange state validation failed', {
        reason: consumed.reason,
      });
      res.status(400).json({
        error: 'Invalid or expired Google OAuth security state. Please retry.',
        code: 'INVALID_OAUTH_STATE',
      });
      return;
    }

    try {
      const result = await completeGoogleOAuthCode({
        req,
        res,
        code,
        pending: consumed.entry,
        googleCfg,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.message, code: 'GOOGLE_AUTH_REJECTED' });
        return;
      }
      res.json({
        authenticated: true,
        user: result.user,
        csrfToken: result.csrfToken,
      });
    } catch (err) {
      if (isAuthDbUnavailableError(err)) {
        sendAuthDbError(res, err);
        return;
      }
      console.error('[Customer360 Google OAuth] Exchange error:', err);
      res.status(500).json({
        error: 'Google sign-in could not be completed. Please try again.',
        code: 'GOOGLE_EXCHANGE_FAILED',
      });
    }
  });

  app.post(
    '/api/auth/register',
    handleAsync(async (req: Request, res: Response) => {
      const ip = getClientIp(req);
      const rl = checkRateLimit(`register:${ip}`, MAX_REGISTER_ATTEMPTS);
      if (!rl.allowed) {
        res.status(429).json({
          error: `Too many registration attempts. Please try again in ${rl.retryAfterSec}s.`,
          code: 'RATE_LIMITED',
        });
        return;
      }

      const body = (req.body ?? {}) as {
        fullName?: unknown;
        email?: unknown;
        password?: unknown;
        confirmPassword?: unknown;
        termsAccepted?: unknown;
        claimInitialAdmin?: unknown;
        companyName?: unknown;
        jobTitle?: unknown;
      };

      const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
      const email = normalizeEmail(body.email);
      const password = typeof body.password === 'string' ? body.password : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
      const termsAccepted = body.termsAccepted === true;
      const companyName = typeof body.companyName === 'string' ? body.companyName.trim().slice(0, 80) : '';
      const jobTitle = typeof body.jobTitle === 'string' ? body.jobTitle.trim().slice(0, 80) : '';

      if (fullName.length < 2) {
        res.status(400).json({ error: 'Full name must be at least 2 characters.', code: 'BAD_NAME' });
        return;
      }
      if (!validateEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.', code: 'BAD_EMAIL' });
        return;
      }
      const pwdIssue = validatePasswordComplexity(password);
      if (pwdIssue) {
        res.status(400).json({ error: pwdIssue, code: 'WEAK_PASSWORD' });
        return;
      }
      if (password !== confirmPassword) {
        res.status(400).json({ error: 'Password and confirm password do not match.', code: 'PASSWORD_MISMATCH' });
        return;
      }
      if (!termsAccepted) {
        res.status(400).json({
          error: 'You must accept the Terms of Service and Privacy Policy to register.',
          code: 'TERMS_REQUIRED',
        });
        return;
      }

      const existing = await store.getUserIdByEmail(email);
      if (existing) {
        res.status(409).json({ error: 'An account with this email address already exists.', code: 'EMAIL_EXISTS' });
        return;
      }

      if (!emailService.isConfigured()) {
        res.status(503).json({
          error: emailService.getConfigError() ?? 'Transactional email service is not configured.',
          code: 'EMAIL_SERVICE_UNCONFIGURED',
        });
        return;
      }

      requireOtpHashPepper();

      const noAdminYet = (await store.countAdmins()) === 0;
      const assignedRole: UserRole = noAdminYet && body.claimInitialAdmin !== false ? 'admin' : 'analyst';

      const userId = `usr_${crypto.randomUUID()}`;
      const passwordHash = await hashPassword(password);

      await store.createUser({
        id: userId,
        fullName,
        email,
        passwordHash,
        role: assignedRole,
        authProvider: 'password',
        isVerified: false,
        isActive: true,
        companyName,
        jobTitle,
      });

      const { otp } = await issueOtpRecord({ userId, email, purpose: 'verify_email' });
      const template = buildWelcomeVerifyOtpEmail({
        fullName,
        otp,
        expiresMinutes: OTP_TTL_MINUTES,
        appUrl: getAppUrl(),
      });
      const sendResult = await emailService.sendTemplate(email, template, 'registration_otp');

      if (!sendResult.delivered) {
        await store.deleteUser(userId);
        const status = sendResult.code === 'EMAIL_SERVICE_UNCONFIGURED' ? 503 : 502;
        res.status(status).json({
          error:
            sendResult.error ??
            'Unable to send verification email. Registration cancelled cleanly; please retry.',
          code: sendResult.code ?? 'EMAIL_DELIVERY_FAILED',
        });
        return;
      }

      markCooldown(`verify:${email}`);
      const createdRow = (await store.getUserById(userId)) as UserRow;
      const csrfToken = issueCsrfCookie(req, res);

      res.status(201).json({
        user: toAuthUser(createdRow),
        requiresVerification: true,
        resendCooldownSec: Math.ceil(OTP_COOLDOWN_MS / 1000),
        otpExpiresMinutes: OTP_TTL_MINUTES,
        csrfToken,
        message: `Verification code sent to ${email}. Enter the 6-digit OTP to activate your workspace.`,
      });
    })
  );

  app.post(
    '/api/auth/verify-email',
    handleAsync(async (req: Request, res: Response) => {
      const body = (req.body ?? {}) as { email?: unknown; otp?: unknown; rememberMe?: unknown };
      const email = normalizeEmail(body.email);
      const otp = typeof body.otp === 'string' ? body.otp.trim() : '';
      const rememberMe = body.rememberMe === true;

      const ip = getClientIp(req);
      const rl = checkRateLimit(`verify-otp:${ip}:${email}`, MAX_OTP_VERIFY_ATTEMPTS);
      if (!rl.allowed) {
        res.status(429).json({
          error: `Too many verification attempts. Try again in ${rl.retryAfterSec}s.`,
          code: 'RATE_LIMITED',
        });
        return;
      }

      if (!validateEmail(email)) {
        res.status(400).json({ error: 'Registered email address is required.', code: 'BAD_EMAIL' });
        return;
      }
      if (!/^\d{6}$/.test(otp)) {
        res.status(400).json({ error: 'Please enter a valid 6-digit numeric verification code.', code: 'BAD_OTP' });
        return;
      }

      const userRow = await store.getUserByEmail(email);
      if (!userRow) {
        res.status(400).json({ error: 'Invalid or expired verification code.', code: 'OTP_INVALID' });
        return;
      }
      if (userRow.is_active !== 1) {
        res.status(403).json({ error: 'Account is deactivated.', code: 'ACCOUNT_DEACTIVATED' });
        return;
      }

      const check = await verifyOtpSubmission({ email, purpose: 'verify_email', otp });
      if (!check.ok) {
        res.status(check.status).json({ error: check.error, code: check.code });
        return;
      }

      const nowIso = new Date().toISOString();
      await store.markOtpUsed(check.row.id, nowIso);
      await store.updateUserLastLogin({ id: userRow.id, markVerified: true, nowIso });
      clearRateLimit(`verify-otp:${ip}:${email}`);
      checkpointDb('PASSIVE');

      const session = await createSessionAndSetCookies(req, res, userRow.id, rememberMe);
      const freshUser = (await store.getUserById(userRow.id)) as UserRow;

      res.json({
        verified: true,
        expiresAt: session.expiresAt,
        csrfToken: session.csrfToken,
        user: toAuthUser(freshUser),
      });
    })
  );

  app.post(
    '/api/auth/resend-verification',
    handleAsync(async (req: Request, res: Response) => {
      if (!emailService.isConfigured()) {
        res.status(503).json({
          error: emailService.getConfigError() ?? 'Transactional email service is not configured.',
          code: 'EMAIL_SERVICE_UNCONFIGURED',
        });
        return;
      }

      const body = (req.body ?? {}) as { email?: unknown };
      const email = normalizeEmail(body.email);
      if (!validateEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.', code: 'BAD_EMAIL' });
        return;
      }

      const ip = getClientIp(req);
      const rl = checkRateLimit(`resend:${ip}:${email}`, MAX_OTP_REQUESTS);
      if (!rl.allowed) {
        res.status(429).json({
          error: `Too many verification code requests. Try again in ${rl.retryAfterSec}s.`,
          code: 'RATE_LIMITED',
        });
        return;
      }

      const cooldown = checkCooldown(`verify:${email}`);
      if (!cooldown.ready) {
        res.status(429).json({
          error: `Please wait ${cooldown.retryAfterSec}s before requesting another verification code.`,
          code: 'OTP_COOLDOWN',
          retryAfterSec: cooldown.retryAfterSec,
        });
        return;
      }

      const userRow = await store.getUserByEmail(email);
      if (!userRow || userRow.is_verified === 1 || userRow.is_active !== 1) {
        markCooldown(`verify:${email}`);
        res.json({
          message: 'If an unverified account exists for that email, a fresh 6-digit verification code has been sent.',
          resendCooldownSec: Math.ceil(OTP_COOLDOWN_MS / 1000),
        });
        return;
      }

      const { otpId, otp } = await issueOtpRecord({ userId: userRow.id, email, purpose: 'verify_email' });
      const template = buildResendVerifyOtpEmail({
        fullName: userRow.full_name,
        otp,
        expiresMinutes: OTP_TTL_MINUTES,
        appUrl: getAppUrl(),
      });
      const sendResult = await emailService.sendTemplate(email, template, 'verification_resend_otp');

      if (!sendResult.delivered) {
        await store.markOtpUsed(otpId, new Date().toISOString());
        const status = sendResult.code === 'EMAIL_SERVICE_UNCONFIGURED' ? 503 : 502;
        res.status(status).json({
          error: sendResult.error ?? 'Failed to deliver verification email.',
          code: sendResult.code ?? 'EMAIL_DELIVERY_FAILED',
        });
        return;
      }

      markCooldown(`verify:${email}`);
      res.json({
        message: `A new 6-digit verification code has been sent to ${email}.`,
        resendCooldownSec: Math.ceil(OTP_COOLDOWN_MS / 1000),
        otpExpiresMinutes: OTP_TTL_MINUTES,
      });
    })
  );

  app.post(
    '/api/auth/login',
    handleAsync(async (req: Request, res: Response) => {
      const body = (req.body ?? {}) as {
        email?: unknown;
        password?: unknown;
        rememberMe?: unknown;
      };
      const email = normalizeEmail(body.email);
      const password = typeof body.password === 'string' ? body.password : '';
      const rememberMe = body.rememberMe === true;

      const ip = getClientIp(req);
      const bucket = `login:${ip}:${email}`;
      const rl = checkRateLimit(bucket, MAX_LOGIN_ATTEMPTS);
      if (!rl.allowed) {
        res.status(429).json({
          error: `Too many failed login attempts. Try again in ${rl.retryAfterSec}s.`,
          code: 'RATE_LIMITED',
        });
        return;
      }

      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.', code: 'BAD_CREDENTIALS' });
        return;
      }

      const userRow = await store.getUserByEmail(email);
      const validPwd = userRow ? await verifyPassword(password, userRow.password_hash) : false;
      if (!userRow || !validPwd) {
        const reason = !userRow
          ? 'user_not_found'
          : !rowHasLocalPassword(userRow)
            ? 'google_only_no_local_password'
            : 'password_mismatch';
        console.warn('[Customer360 Auth] Login rejected', { reason });
        res.status(401).json({ error: 'Invalid email or password.', code: 'INVALID_LOGIN' });
        return;
      }

      // Upgrade legacy scrypt hash seamlessly on verified login
      const nowIso = new Date().toISOString();
      if (!userRow.password_hash.startsWith('$2')) {
        const upgradedHash = await hashPassword(password);
        const nextProvider: AuthProvider =
          userRow.google_sub || userRow.auth_provider === 'google' || userRow.auth_provider === 'hybrid'
            ? 'hybrid'
            : 'password';
        await store.updateUserPassword({
          id: userRow.id,
          passwordHash: upgradedHash,
          nextProvider,
          nowIso,
        });
      }

      if (userRow.is_active !== 1) {
        res.status(403).json({
          error: 'This account has been deactivated by an administrator.',
          code: 'ACCOUNT_DEACTIVATED',
        });
        return;
      }

      if (userRow.is_verified !== 1) {
        res.status(403).json({
          error: 'Please verify your email address with the 6-digit OTP before signing in.',
          code: 'EMAIL_UNVERIFIED',
        });
        return;
      }

      clearRateLimit(bucket);
      const session = await createSessionAndSetCookies(req, res, userRow.id, rememberMe);
      await store.updateUserLastLogin({ id: userRow.id, nowIso });
      const freshRow = (await store.getUserById(userRow.id)) as UserRow;

      res.json({
        expiresAt: session.expiresAt,
        rememberMe,
        csrfToken: session.csrfToken,
        user: toAuthUser(freshRow),
      });
    })
  );

  app.post(
    '/api/auth/logout',
    requireAuth,
    handleAsync(async (req: AuthenticatedRequest, res: Response) => {
      if (req.authTokenHash) {
        await store.deleteSessionByTokenHash(req.authTokenHash);
      }
      clearAuthCookies(req, res);
      res.json({ loggedOut: true });
    })
  );

  app.post(
    '/api/auth/forgot-password',
    handleAsync(async (req: Request, res: Response) => {
      if (!emailService.isConfigured()) {
        res.status(503).json({
          error: emailService.getConfigError() ?? 'Transactional email service is not configured.',
          code: 'EMAIL_SERVICE_UNCONFIGURED',
        });
        return;
      }

      const body = (req.body ?? {}) as { email?: unknown };
      const email = normalizeEmail(body.email);
      if (!validateEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.', code: 'BAD_EMAIL' });
        return;
      }

      const ip = getClientIp(req);
      const rl = checkRateLimit(`forgot:${ip}:${email}`, MAX_OTP_REQUESTS);
      if (!rl.allowed) {
        res.status(429).json({
          error: `Too many password reset requests. Wait ${rl.retryAfterSec}s before trying again.`,
          code: 'RATE_LIMITED',
        });
        return;
      }

      const cooldown = checkCooldown(`reset:${email}`);
      if (!cooldown.ready) {
        res.status(429).json({
          error: `Please wait ${cooldown.retryAfterSec}s before requesting another password reset code.`,
          code: 'OTP_COOLDOWN',
          retryAfterSec: cooldown.retryAfterSec,
        });
        return;
      }

      const userRow = await store.getUserByEmail(email);
      if (!userRow || userRow.is_active !== 1) {
        markCooldown(`reset:${email}`);
        res.json({
          message: 'If an active account matches that email address, a 6-digit password reset code has been sent.',
          resendCooldownSec: Math.ceil(OTP_COOLDOWN_MS / 1000),
          otpExpiresMinutes: OTP_TTL_MINUTES,
        });
        return;
      }

      const { otpId, otp } = await issueOtpRecord({ userId: userRow.id, email, purpose: 'reset_password' });
      const template = buildPasswordResetOtpEmail({
        fullName: userRow.full_name,
        otp,
        expiresMinutes: OTP_TTL_MINUTES,
        appUrl: getAppUrl(),
      });
      const sendResult = await emailService.sendTemplate(email, template, 'password_reset_otp');

      if (!sendResult.delivered) {
        await store.markOtpUsed(otpId, new Date().toISOString());
        const status = sendResult.code === 'EMAIL_SERVICE_UNCONFIGURED' ? 503 : 502;
        res.status(status).json({
          error: sendResult.error ?? 'Failed to deliver password reset email.',
          code: sendResult.code ?? 'EMAIL_DELIVERY_FAILED',
        });
        return;
      }

      markCooldown(`reset:${email}`);
      res.json({
        message: 'If an active account matches that email address, a 6-digit password reset code has been sent.',
        resendCooldownSec: Math.ceil(OTP_COOLDOWN_MS / 1000),
        otpExpiresMinutes: OTP_TTL_MINUTES,
      });
    })
  );

  app.post(
    '/api/auth/verify-reset-otp',
    handleAsync(async (req: Request, res: Response) => {
      const body = (req.body ?? {}) as { email?: unknown; otp?: unknown };
      const email = normalizeEmail(body.email);
      const otp = typeof body.otp === 'string' ? body.otp.trim() : '';

      const ip = getClientIp(req);
      const rl = checkRateLimit(`verify-reset:${ip}:${email}`, MAX_OTP_VERIFY_ATTEMPTS);
      if (!rl.allowed) {
        res.status(429).json({
          error: `Too many reset code attempts. Try again in ${rl.retryAfterSec}s.`,
          code: 'RATE_LIMITED',
        });
        return;
      }

      if (!validateEmail(email) || !/^\d{6}$/.test(otp)) {
        res.status(400).json({
          error: 'Valid email address and 6-digit verification code are required.',
          code: 'BAD_OTP',
        });
        return;
      }

      const userRow = await store.getUserByEmail(email);
      if (!userRow || userRow.is_active !== 1) {
        res.status(400).json({ error: 'Invalid or expired password reset code.', code: 'OTP_INVALID' });
        return;
      }

      const check = await verifyOtpSubmission({ email, purpose: 'reset_password', otp });
      if (!check.ok) {
        res.status(check.status).json({ error: check.error, code: check.code });
        return;
      }

      const nowIso = new Date().toISOString();
      await store.markOtpUsed(check.row.id, nowIso);
      clearRateLimit(`verify-reset:${ip}:${email}`);

      const rawGrant = await issueResetGrantToken(userRow.id);
      appendSetCookie(
        res,
        serializeCookie(RESET_COOKIE_NAME, rawGrant, req, {
          httpOnly: true,
          maxAgeSec: Math.floor(RESET_GRANT_TTL_MS / 1000),
          path: '/api/auth',
        })
      );
      const csrfToken = issueCsrfCookie(req, res);

      res.json({
        verified: true,
        expiresInSec: Math.floor(RESET_GRANT_TTL_MS / 1000),
        csrfToken,
      });
    })
  );

  app.post(
    '/api/auth/reset-password',
    handleAsync(async (req: Request, res: Response) => {
      if (!verifyCsrfAndOrigin(req, res)) {
        return;
      }

      const cookies = parseCookies(req.headers.cookie);
      const rawGrant = cookies[RESET_COOKIE_NAME]?.trim() ?? '';
      if (!rawGrant) {
        res.status(401).json({
          error: 'Password reset verification expired or missing. Verify your 6-digit OTP first.',
          code: 'RESET_GRANT_MISSING',
        });
        return;
      }

      const body = (req.body ?? {}) as {
        newPassword?: unknown;
        confirmPassword?: unknown;
      };
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

      const pwdIssue = validatePasswordComplexity(newPassword);
      if (pwdIssue) {
        res.status(400).json({ error: pwdIssue, code: 'WEAK_PASSWORD' });
        return;
      }
      if (newPassword !== confirmPassword) {
        res.status(400).json({ error: 'New password and confirmation do not match.', code: 'PASSWORD_MISMATCH' });
        return;
      }

      const tokenHash = sha256Hex(rawGrant);
      const row = await store.getResetGrant(tokenHash);

      if (!row || row.used_at || Date.parse(row.expires_at) <= Date.now()) {
        appendSetCookie(
          res,
          serializeCookie(RESET_COOKIE_NAME, '', req, { httpOnly: true, maxAgeSec: 0, path: '/api/auth' })
        );
        res.status(400).json({
          error: 'Password reset authorization expired or already used. Request a new reset OTP.',
          code: 'RESET_GRANT_INVALID',
        });
        return;
      }

      const userRow = await store.getUserById(row.user_id);
      if (!userRow || userRow.is_active !== 1) {
        res.status(403).json({ error: 'Account unavailable.', code: 'ACCOUNT_UNAVAILABLE' });
        return;
      }

      const newHash = await hashPassword(newPassword);
      const nowIso = new Date().toISOString();
      const nextProvider: AuthProvider = userRow.google_sub || userRow.auth_provider === 'google' ? 'hybrid' : 'password';

      await store.updateUserPassword({
        id: row.user_id,
        passwordHash: newHash,
        nextProvider,
        markVerified: true,
        nowIso,
      });
      await store.markResetGrantUsed(tokenHash, nowIso);
      await store.deleteSessionsByUser(row.user_id);
      checkpointDb('PASSIVE');

      appendSetCookie(
        res,
        serializeCookie(RESET_COOKIE_NAME, '', req, { httpOnly: true, maxAgeSec: 0, path: '/api/auth' })
      );
      clearAuthCookies(req, res);

      if (emailService.isConfigured()) {
        void emailService
          .sendTemplate(
            userRow.email,
            buildPasswordChangedEmail({
              fullName: userRow.full_name,
              timestampIso: nowIso,
              appUrl: getAppUrl(),
            }),
            'password_changed'
          )
          .catch(() => undefined);
      }

      console.info('[Customer360 Auth] Password reset completed', { nextProvider });
      res.json({
        reset: true,
        message: 'Password updated cleanly. All previous sessions have been signed out. You may now sign in.',
      });
    })
  );

  app.get(
    '/api/auth/session',
    handleAsync(async (req: Request, res: Response) => {
      const cookieTokens = getCookieValues(req.headers.cookie, SESSION_COOKIE_NAME);
      const authHeader = req.headers.authorization || '';
      const bearerMatch = /^Bearer\s+([A-Za-z0-9._-]+)$/i.exec(authHeader.trim());
      const viaCookie = cookieTokens.length > 0;
      const candidates = viaCookie ? cookieTokens : bearerMatch?.[1] ? [bearerMatch[1]] : [];

      const csrfToken = issueCsrfCookie(req, res);
      if (candidates.length === 0) {
        res.json({ authenticated: false, user: null, csrfToken });
        return;
      }

      let tokenHash = '';
      let sessionRow: { token_hash: string; user_id: string; expires_at: string } | undefined;
      for (const candidate of candidates) {
        const candidateHash = sha256Hex(candidate);
        const row = await store.getSessionByTokenHash(candidateHash);
        if (!row) continue;
        if (Date.parse(row.expires_at) <= Date.now()) {
          await store.deleteSessionByTokenHash(candidateHash);
          continue;
        }
        tokenHash = candidateHash;
        sessionRow = row;
        break;
      }

      if (!sessionRow) {
        if (viaCookie) clearAuthCookies(req, res);
        res.json({ authenticated: false, user: null, csrfToken });
        return;
      }

      const userRow = await store.getUserById(sessionRow.user_id);

      if (!userRow || userRow.is_active !== 1) {
        await store.deleteSessionByTokenHash(tokenHash);
        if (viaCookie) clearAuthCookies(req, res);
        res.json({ authenticated: false, user: null, csrfToken });
        return;
      }

      if (userRow.is_verified !== 1) {
        if (viaCookie) clearAuthCookies(req, res);
        res.json({ authenticated: false, user: null, csrfToken });
        return;
      }

      await store.touchSession(tokenHash, new Date().toISOString());
      res.json({ authenticated: true, user: toAuthUser(userRow), csrfToken });
    })
  );

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const csrfToken = issueCsrfCookie(req, res);
    res.json({ user: req.authUser, csrfToken });
  });

  app.patch(
    '/api/auth/profile',
    requireAuth,
    handleAsync(async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const body = (req.body ?? {}) as {
        fullName?: unknown;
        companyName?: unknown;
        jobTitle?: unknown;
      };
      const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : user.fullName;
      const companyName = typeof body.companyName === 'string' ? body.companyName.trim().slice(0, 80) : user.companyName;
      const jobTitle = typeof body.jobTitle === 'string' ? body.jobTitle.trim().slice(0, 80) : user.jobTitle;

      if (fullName.length < 2) {
        res.status(400).json({ error: 'Full name must be at least 2 characters.', code: 'BAD_NAME' });
        return;
      }

      await store.updateUserProfile({
        id: user.id,
        fullName,
        companyName,
        jobTitle,
        nowIso: new Date().toISOString(),
      });

      const updated = (await store.getUserById(user.id)) as UserRow;
      res.json({ user: toAuthUser(updated) });
    })
  );

  app.post(
    '/api/auth/change-password',
    requireAuth,
    handleAsync(async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const body = (req.body ?? {}) as {
        currentPassword?: unknown;
        newPassword?: unknown;
        confirmPassword?: unknown;
      };
      const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

      const userRow = await store.getUserById(user.id);
      if (!userRow) {
        res.status(404).json({ error: 'Account not found.', code: 'ACCOUNT_NOT_FOUND' });
        return;
      }

      const hadLocalPassword = rowHasLocalPassword(userRow);
      if (hadLocalPassword) {
        const validCurrent = await verifyPassword(currentPassword, userRow.password_hash);
        if (!validCurrent) {
          res.status(401).json({ error: 'Current password is incorrect.', code: 'BAD_CURRENT_PASSWORD' });
          return;
        }
      }

      const pwdIssue = validatePasswordComplexity(newPassword);
      if (pwdIssue) {
        res.status(400).json({ error: pwdIssue, code: 'WEAK_PASSWORD' });
        return;
      }
      if (newPassword !== confirmPassword) {
        res.status(400).json({ error: 'New passwords do not match.', code: 'PASSWORD_MISMATCH' });
        return;
      }

      const updatedHash = await hashPassword(newPassword);
      const nextProvider: AuthProvider =
        userRow.google_sub || userRow.auth_provider === 'google' || userRow.auth_provider === 'hybrid'
          ? 'hybrid'
          : 'password';
      const nowIso = new Date().toISOString();
      await store.updateUserPassword({
        id: user.id,
        passwordHash: updatedHash,
        nextProvider,
        nowIso,
      });

      if (req.authTokenHash) {
        await store.deleteOtherSessions(user.id, req.authTokenHash);
      }

      const refreshedRow = (await store.getUserById(user.id)) as UserRow;
      checkpointDb('PASSIVE');

      if (emailService.isConfigured()) {
        void emailService
          .sendTemplate(
            user.email,
            buildPasswordChangedEmail({
              fullName: user.fullName,
              timestampIso: nowIso,
              appUrl: getAppUrl(),
            }),
            'password_updated'
          )
          .catch(() => undefined);
      }

      const csrfToken = issueCsrfCookie(req, res);
      console.info('[Customer360 Auth] Password set/updated', {
        hadLocalPassword,
        nextProvider,
      });

      res.json({
        changed: true,
        csrfToken,
        user: toAuthUser(refreshedRow),
        message: hadLocalPassword
          ? 'Password updated and other active sessions signed out.'
          : 'Account password set cleanly. You can now sign in with either Google or your email and password.',
      });
    })
  );

  app.post(
    '/api/auth/change-email/request',
    requireAuth,
    handleAsync(async (req: AuthenticatedRequest, res: Response) => {
      if (!emailService.isConfigured()) {
        res.status(503).json({
          error: emailService.getConfigError() ?? 'Transactional email service is not configured.',
          code: 'EMAIL_SERVICE_UNCONFIGURED',
        });
        return;
      }

      const user = req.authUser!;
      const body = (req.body ?? {}) as { currentPassword?: unknown; newEmail?: unknown };
      const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newEmail = normalizeEmail(body.newEmail);

      if (!validateEmail(newEmail)) {
        res.status(400).json({ error: 'Please enter a valid new email address.', code: 'BAD_EMAIL' });
        return;
      }
      if (newEmail === user.email) {
        res.status(400).json({ error: 'New email matches your current primary email.', code: 'SAME_EMAIL' });
        return;
      }

      const userRow = await store.getUserById(user.id);
      if (!userRow) {
        res.status(404).json({ error: 'Account not found.', code: 'ACCOUNT_NOT_FOUND' });
        return;
      }
      if (!rowHasLocalPassword(userRow)) {
        res.status(400).json({
          error: 'Set an account password in Privacy & Security first before changing your login email.',
          code: 'SET_PASSWORD_FIRST',
        });
        return;
      }
      const validCurrent = await verifyPassword(currentPassword, userRow.password_hash);
      if (!validCurrent) {
        res.status(401).json({ error: 'Current password is incorrect.', code: 'BAD_CURRENT_PASSWORD' });
        return;
      }

      const duplicate = await store.getUserIdByEmail(newEmail);
      if (duplicate) {
        res.status(409).json({ error: 'That email address is already registered.', code: 'EMAIL_EXISTS' });
        return;
      }

      const cooldown = checkCooldown(`change-email:${user.id}:${newEmail}`);
      if (!cooldown.ready) {
        res.status(429).json({
          error: `Please wait ${cooldown.retryAfterSec}s before requesting another confirmation code.`,
          code: 'OTP_COOLDOWN',
          retryAfterSec: cooldown.retryAfterSec,
        });
        return;
      }

      const { otpId, otp } = await issueOtpRecord({
        userId: user.id,
        email: newEmail,
        purpose: 'change_email',
      });

      const template = buildChangeEmailOtpEmail({
        fullName: user.fullName,
        newEmail,
        otp,
        expiresMinutes: OTP_TTL_MINUTES,
        appUrl: getAppUrl(),
      });
      const sendResult = await emailService.sendTemplate(newEmail, template, 'email_change_otp');

      if (!sendResult.delivered) {
        await store.markOtpUsed(otpId, new Date().toISOString());
        const status = sendResult.code === 'EMAIL_SERVICE_UNCONFIGURED' ? 503 : 502;
        res.status(status).json({
          error: sendResult.error ?? 'Failed to deliver confirmation code to new email address.',
          code: sendResult.code ?? 'EMAIL_DELIVERY_FAILED',
        });
        return;
      }

      markCooldown(`change-email:${user.id}:${newEmail}`);
      res.json({
        requested: true,
        newEmail,
        resendCooldownSec: Math.ceil(OTP_COOLDOWN_MS / 1000),
        otpExpiresMinutes: OTP_TTL_MINUTES,
        message: `6-digit confirmation code sent to ${newEmail}.`,
      });
    })
  );

  app.post(
    '/api/auth/change-email/verify',
    requireAuth,
    handleAsync(async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const body = (req.body ?? {}) as { newEmail?: unknown; otp?: unknown };
      const newEmail = normalizeEmail(body.newEmail);
      const otp = typeof body.otp === 'string' ? body.otp.trim() : '';

      if (!validateEmail(newEmail) || !/^\d{6}$/.test(otp)) {
        res.status(400).json({ error: 'Valid new email and 6-digit OTP code are required.', code: 'BAD_OTP' });
        return;
      }

      const check = await verifyOtpSubmission({
        email: newEmail,
        purpose: 'change_email',
        otp,
        userId: user.id,
      });
      if (!check.ok) {
        res.status(check.status).json({ error: check.error, code: check.code });
        return;
      }

      const duplicate = await store.getUserIdByEmail(newEmail, user.id);
      if (duplicate) {
        res.status(409).json({ error: 'That email address is already registered.', code: 'EMAIL_EXISTS' });
        return;
      }

      const previousEmail = user.email;
      const nowIso = new Date().toISOString();
      await store.markOtpUsed(check.row.id, nowIso);
      await store.updateUserEmail({ id: user.id, newEmail, nowIso });

      const updated = (await store.getUserById(user.id)) as UserRow;
      const updatedAuth = toAuthUser(updated);
      checkpointDb('PASSIVE');

      if (emailService.isConfigured()) {
        void emailService
          .sendTemplate(
            newEmail,
            buildEmailChangedEmail({
              fullName: user.fullName,
              newEmail,
              timestampIso: nowIso,
              appUrl: getAppUrl(),
            }),
            'email_changed'
          )
          .catch(() => undefined);
        void emailService
          .sendTemplate(
            previousEmail,
            buildSecurityNotificationEmail({
              fullName: user.fullName,
              headline: 'Primary Account Email Changed',
              message: `Your Customer360 AI account email was changed from ${previousEmail} to ${newEmail}.`,
              timestampIso: nowIso,
              appUrl: getAppUrl(),
            }),
            'account_email_changed_alert'
          )
          .catch(() => undefined);
      }

      res.json({
        changed: true,
        user: updatedAuth,
        message: `Primary account email updated to ${newEmail}.`,
      });
    })
  );

  app.get(
    '/api/auth/sessions',
    requireAuth,
    handleAsync(async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const rows = await store.listSessionsByUser(user.id);

      const nowMs = Date.now();
      const activeSessions: SessionInfo[] = [];
      for (const r of rows) {
        if (Date.parse(r.expires_at) <= nowMs) {
          await store.deleteSessionByTokenHash(r.token_hash);
          continue;
        }
        activeSessions.push({
          id: r.session_id,
          userAgent: r.user_agent || 'Unknown Browser',
          ipAddress: r.ip_address || 'unknown',
          rememberMe: r.remember_me === 1,
          createdAt: r.created_at,
          lastSeenAt: r.last_seen_at,
          expiresAt: r.expires_at,
          isCurrent: r.token_hash === req.authTokenHash,
        });
      }

      res.json({ sessions: activeSessions });
    })
  );

  app.delete(
    '/api/auth/sessions/:sessionId',
    requireAuth,
    handleAsync(async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const sessionId = String(req.params.sessionId || '').trim();
      const tokenHash = await store.getSessionTokenHashByIdAndUser(sessionId, user.id);

      if (!tokenHash) {
        res.status(404).json({ error: 'Session not found.', code: 'NOT_FOUND' });
        return;
      }

      await store.deleteSessionByTokenHash(tokenHash, user.id);
      const revokedCurrent = tokenHash === req.authTokenHash;
      if (revokedCurrent) {
        clearAuthCookies(req, res);
      }

      res.json({ revoked: true, sessionId, revokedCurrent });
    })
  );

  app.post(
    '/api/auth/sessions/revoke-others',
    requireAuth,
    handleAsync(async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      if (req.authTokenHash) {
        await store.deleteOtherSessions(user.id, req.authTokenHash);
      }
      res.json({ revokedOthers: true, message: 'All other active sessions have been signed out.' });
    })
  );

  app.post(
    '/api/auth/sessions/revoke-all',
    requireAuth,
    handleAsync(async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      await store.deleteSessionsByUser(user.id);
      clearAuthCookies(req, res);

      if (emailService.isConfigured()) {
        void emailService
          .sendTemplate(
            user.email,
            buildSecurityNotificationEmail({
              fullName: user.fullName,
              headline: 'All Device Sessions Signed Out',
              message: 'You signed out from all active devices and browsers for your Customer360 AI workspace.',
              timestampIso: new Date().toISOString(),
              appUrl: getAppUrl(),
            }),
            'sessions_revoked_alert'
          )
          .catch(() => undefined);
      }

      res.json({
        revokedAll: true,
        message: 'Signed out from all active devices and browsers.',
      });
    })
  );

  app.delete(
    '/api/auth/account',
    requireAuth,
    handleAsync(async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const body = (req.body ?? {}) as { password?: unknown };
      const password = typeof body.password === 'string' ? body.password : '';

      const userRow = await store.getUserById(user.id);
      if (!userRow) {
        res.status(404).json({ error: 'Account not found.', code: 'ACCOUNT_NOT_FOUND' });
        return;
      }
      if (!rowHasLocalPassword(userRow)) {
        res.status(400).json({
          error: 'Set an account password in Privacy & Security first before confirming account deletion.',
          code: 'SET_PASSWORD_FIRST',
        });
        return;
      }
      const validPwd = await verifyPassword(password, userRow.password_hash);
      if (!validPwd) {
        res.status(401).json({ error: 'Password confirmation failed.', code: 'BAD_PASSWORD' });
        return;
      }

      if (user.role === 'admin') {
        const [otherAdmins, totalOtherUsers] = await Promise.all([
          store.countOtherAdmins(user.id),
          store.countOtherUsers(user.id),
        ]);
        if (otherAdmins === 0 && totalOtherUsers > 0) {
          res.status(400).json({
            error: 'Promote another user to Admin before deleting the last Admin account.',
            code: 'LAST_ADMIN',
          });
          return;
        }
      }

      await store.deleteUser(user.id);
      checkpointDb('PASSIVE');
      clearAuthCookies(req, res);
      res.json({ deleted: true });
    })
  );

  // ------------------------------------------------------------------
  // Admin User Management Routes
  // ------------------------------------------------------------------
  app.get(
    '/api/admin/users',
    requireAuth,
    requireAdmin,
    handleAsync(async (_req: AuthenticatedRequest, res: Response) => {
      const rows = await store.listAdminUsers(new Date().toISOString());

      res.json({
        users: rows.map((r) => ({
          ...toAuthUser(r),
          activeSessionCount: Number(r.active_session_count ?? 0),
        })),
      });
    })
  );

  app.patch(
    '/api/admin/users/:userId',
    requireAuth,
    requireAdmin,
    handleAsync(async (req: AuthenticatedRequest, res: Response) => {
      const targetId = String(req.params.userId || '').trim();
      const actingAdmin = req.authUser!;
      const body = (req.body ?? {}) as { role?: unknown; isActive?: unknown; isVerified?: unknown };

      const targetRow = await store.getUserById(targetId);
      if (!targetRow) {
        res.status(404).json({ error: 'Target user not found.', code: 'NOT_FOUND' });
        return;
      }

      const nextRole =
        body.role === 'admin' || body.role === 'analyst' ? body.role : targetRow.role;
      const nextActive =
        typeof body.isActive === 'boolean' ? (body.isActive ? 1 : 0) : targetRow.is_active;
      const nextVerified =
        typeof body.isVerified === 'boolean' ? (body.isVerified ? 1 : 0) : targetRow.is_verified;

      if (targetId === actingAdmin.id && (nextRole !== 'admin' || nextActive !== 1)) {
        res.status(400).json({
          error: 'Administrators cannot demote or deactivate their own active account.',
          code: 'SELF_MODIFICATION_BLOCKED',
        });
        return;
      }

      await store.updateUserAdmin({
        id: targetId,
        role: nextRole,
        isActive: nextActive,
        isVerified: nextVerified,
        nowIso: new Date().toISOString(),
      });

      if (nextActive === 0) {
        await store.deleteSessionsByUser(targetId);
      }

      const updated = (await store.getUserById(targetId)) as UserRow;
      checkpointDb('PASSIVE');
      res.json({ user: toAuthUser(updated) });
    })
  );

  return { requireAuth, driver: store.driver, dbPath, checkpointDb, closeDb };
}

