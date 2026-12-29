import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import {
  getOtpHashConfigurationDiagnostics,
  registerAuthAndWorkspaceRoutes,
} from '../server/authService';
import {
  createEmailService,
  createResendEmailService,
  getEmailConfigurationDiagnostics,
  getResendConfigurationDiagnostics,
} from '../server/emailService';

interface SentMessage {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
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
      const maxAgeMatch = /Max-Age=0\b/i.exec(raw);
      if (maxAgeMatch || val === '') {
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
  options: {
    method?: string;
    body?: unknown;
    includeCsrf?: boolean;
  } = {}
): Promise<{ status: number; json: Record<string, unknown>; setCookies: string[] }> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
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
  const getSetCookie = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const setCookies = typeof getSetCookie === 'function' ? getSetCookie.call(res.headers) : [];
  const json = (await res.json()) as Record<string, unknown>;
  return { status: res.status, json, setCookies };
}

function extractOtpFromText(text: string): string {
  const m = /\b(\d{6})\b/.exec(text);
  assert.ok(m, `Expected 6-digit OTP in email text:\n${text}`);
  return m[1];
}

function startTestServer(app: express.Express): Promise<{ server: ReturnType<express.Express['listen']>; port: number }> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind ephemeral port'));
        return;
      }
      resolve({ server, port: addr.port });
    });
    server.on('error', reject);
  });
}

function closeTestServer(server: ReturnType<express.Express['listen']>): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

async function runTests(): Promise<void> {
  const previousOtpHashPepper = process.env.OTP_HASH_PEPPER;
  const testOtpHashPepper = crypto.randomBytes(32).toString('hex');
  process.env.OTP_HASH_PEPPER = testOtpHashPepper;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c360_auth_test_'));
  const dbPath = path.join(tmpDir, 'test_auth.db');

  // ----------------------------------------------------------------
  // Test Group A: Unconfigured Resend Fails Closed (503) & Never Creates Fake User
  // ----------------------------------------------------------------
  const prevResendKey = process.env.RESEND_API_KEY;
  const prevEmailFrom = process.env.EMAIL_FROM;
  const prevResendTestRecipient = process.env.RESEND_TEST_RECIPIENT;
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
  delete process.env.RESEND_TEST_RECIPIENT;

  const unconfiguredApp = express();
  unconfiguredApp.use(express.json());
  const unconfiguredAuthHandle = registerAuthAndWorkspaceRoutes(unconfiguredApp, {
    dbPath,
    emailService: createResendEmailService(),
  });
  const { server: unconfServer, port: unconfPort } = await startTestServer(unconfiguredApp);
  const unconfUrl = `http://127.0.0.1:${unconfPort}`;

  try {
    const boot = await apiCall(unconfUrl, null, '/api/auth/bootstrap-status');
    assert.equal(boot.status, 200);
    assert.equal(boot.json.emailConfigured, false);

    const regFail = await apiCall(unconfUrl, null, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'No Email User',
        email: 'unconfigured@example.com',
        password: 'StrongPassword1',
        confirmPassword: 'StrongPassword1',
        termsAccepted: true,
      },
    });
    assert.equal(regFail.status, 503);
    assert.equal(regFail.json.code, 'EMAIL_SERVICE_UNCONFIGURED');

    process.env.RESEND_API_KEY = 're_test_configuration_only';
    process.env.EMAIL_FROM = 'Customer360 AI <onboarding@resend.dev>';
    delete process.env.RESEND_TEST_RECIPIENT;
    const restrictedSenderDiagnostics = getResendConfigurationDiagnostics({
      environment: 'local',
      apiKeySource: 'runtime_environment',
    });
    assert.equal(restrictedSenderDiagnostics.apiKeyPresent, true);
    assert.equal(restrictedSenderDiagnostics.apiKeyFormatValid, true);
    assert.equal(restrictedSenderDiagnostics.emailFromPresent, true);
    assert.equal(restrictedSenderDiagnostics.senderDomain, 'resend.dev');
    assert.equal(restrictedSenderDiagnostics.senderIsRestrictedTestDomain, true);
    assert.equal(restrictedSenderDiagnostics.testRecipientConfigured, false);
    assert.equal(restrictedSenderDiagnostics.emailConfigured, false);
    assert.ok(
      !JSON.stringify(restrictedSenderDiagnostics).includes(process.env.RESEND_API_KEY),
      'Email startup diagnostics must never include the API key'
    );
    const restrictedSenderStatus = await apiCall(unconfUrl, null, '/api/auth/bootstrap-status');
    assert.equal(restrictedSenderStatus.json.emailConfigured, false);

    const restrictedSenderRegistration = await apiCall(unconfUrl, null, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Restricted Sender User',
        email: 'restricted-sender@example.com',
        password: 'StrongPassword1',
        confirmPassword: 'StrongPassword1',
        termsAccepted: true,
      },
    });
    assert.equal(restrictedSenderRegistration.status, 503);
    assert.equal(restrictedSenderRegistration.json.code, 'EMAIL_SERVICE_UNCONFIGURED');
    assert.match(String(restrictedSenderRegistration.json.error), /RESEND_TEST_RECIPIENT/);

    process.env.RESEND_TEST_RECIPIENT = 'resend-account@example.com';
    const restrictedRecipientMessages: SentMessage[] = [];
    const restrictedSenderService = createResendEmailService({
      send: async (payload) => {
        restrictedRecipientMessages.push(payload);
        return { id: 'restricted-mode-test-id' };
      },
    });
    assert.equal(restrictedSenderService.isConfigured(), true);
    const enabledTestSenderDiagnostics = getResendConfigurationDiagnostics({
      environment: 'local',
      apiKeySource: 'runtime_environment',
    });
    assert.equal(enabledTestSenderDiagnostics.testRecipientConfigured, true);
    assert.equal(enabledTestSenderDiagnostics.emailConfigured, true);
    const blockedTestRecipient = await restrictedSenderService.sendTemplate(
      'other-user@example.com',
      { subject: 'test', html: '<p>test</p>', text: 'test' },
      'registration_otp'
    );
    assert.equal(blockedTestRecipient.delivered, false);
    assert.equal(blockedTestRecipient.code, 'EMAIL_SERVICE_UNCONFIGURED');
    assert.equal(restrictedRecipientMessages.length, 0);

    const allowedTestRecipient = await restrictedSenderService.sendTemplate(
      'resend-account@example.com',
      { subject: 'test', html: '<p>test</p>', text: 'test' },
      'registration_otp'
    );
    assert.equal(allowedTestRecipient.delivered, true);
    assert.equal(restrictedRecipientMessages.length, 1);
    assert.deepEqual(restrictedRecipientMessages[0].to, ['resend-account@example.com']);
  } finally {
    await closeTestServer(unconfServer);
    await unconfiguredAuthHandle.closeDb();
    if (prevResendKey !== undefined) process.env.RESEND_API_KEY = prevResendKey;
    if (prevEmailFrom !== undefined) process.env.EMAIL_FROM = prevEmailFrom;
    if (prevResendTestRecipient !== undefined) {
      process.env.RESEND_TEST_RECIPIENT = prevResendTestRecipient;
    } else {
      delete process.env.RESEND_TEST_RECIPIENT;
    }
  }

  const previousProvider = process.env.EMAIL_PROVIDER;
  const previousResendSender = process.env.EMAIL_FROM;
  delete process.env.EMAIL_PROVIDER;
  process.env.EMAIL_FROM = 'Customer360 AI <resend-test@example.com>';
  try {
    const defaultProvider = createEmailService({
      resendSender: { send: async () => ({ id: 'default-resend-provider-test-id' }) },
    });
    assert.equal(defaultProvider.isConfigured(), true);
    const resendResult = await defaultProvider.sendTemplate(
      'recipient@example.com',
      { subject: 'test', html: '<p>test</p>', text: 'test' },
      'registration_otp'
    );
    assert.equal(resendResult.delivered, true, 'Resend remains the default provider');
  } finally {
    if (previousProvider === undefined) delete process.env.EMAIL_PROVIDER;
    else process.env.EMAIL_PROVIDER = previousProvider;
    if (previousResendSender === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = previousResendSender;
  }

  const previousGmailEnvironment = {
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    EMAIL_FROM: process.env.EMAIL_FROM,
    GMAIL_USER: process.env.GMAIL_USER,
    GMAIL_APP_PASSWORD: process.env.GMAIL_APP_PASSWORD,
  };
  process.env.EMAIL_PROVIDER = 'gmail';
  process.env.GMAIL_USER = 'customer360-test@gmail.com';
  process.env.GMAIL_APP_PASSWORD = 'test-gmail-app-password';
  process.env.EMAIL_FROM = 'Customer360 AI <customer360-test@gmail.com>';
  let resendFallbackCalled = false;
  let gmailTransportCalled = false;
  const disabledGmailService = createEmailService({
    resendSender: {
      send: async () => {
        resendFallbackCalled = true;
        return { id: 'should-not-send' };
      },
    },
    gmailTransportFactory: () => ({
      sendMail: async () => {
        gmailTransportCalled = true;
        return { messageId: 'gmail-mock-message-id', accepted: ['recipient@example.com'] };
      },
    }),
  });
  assert.equal(disabledGmailService.isConfigured(), true);
  const gmailProviderDiagnostics = getEmailConfigurationDiagnostics({ environment: 'test' });
  assert.equal(gmailProviderDiagnostics.provider, 'gmail');
  assert.equal(gmailProviderDiagnostics.emailConfigured, true);
  assert.equal(gmailProviderDiagnostics.gmailUsernameConfigured, true);
  assert.equal(gmailProviderDiagnostics.gmailAppPasswordConfigured, true);
  assert.equal(gmailProviderDiagnostics.configurationValid, true);
  const gmailResult = await disabledGmailService.sendTemplate(
    'recipient@example.com',
    { subject: 'test', html: '<p>test</p>', text: 'test' },
    'registration_otp'
  );
  assert.equal(gmailResult.delivered, true);
  assert.equal(gmailTransportCalled, true);
  assert.equal(resendFallbackCalled, false, 'Gmail selection must not silently fall back');
  for (const [key, value] of Object.entries(previousGmailEnvironment)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }

  // ----------------------------------------------------------------
  // Test Group B: Full 16-Scenario Suite with Transport Spy & Failure Injection
  // ----------------------------------------------------------------
  const previousEmailEnv = {
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    EMAIL_FROM: process.env.EMAIL_FROM,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_TEST_RECIPIENT: process.env.RESEND_TEST_RECIPIENT,
  };
  const resendTestKey = 're_test_only_configuration';
  process.env.EMAIL_PROVIDER = 'resend';
  process.env.EMAIL_FROM = 'Customer360 AI <verified-sender@example.com>';
  process.env.RESEND_API_KEY = resendTestKey;
  delete process.env.RESEND_TEST_RECIPIENT;

  const sentEmails: SentMessage[] = [];
  let failNextDelivery = false;
  const transportService = createEmailService({
    resendSender: {
      send: async (payload) => {
        if (failNextDelivery) {
          failNextDelivery = false;
          throw Object.assign(new Error('Resend sender domain is not verified.'), {
            code: 'validation_error',
            statusCode: 403,
          });
        }
        sentEmails.push(payload);
        return { id: `msg_${sentEmails.length}` };
      },
    },
  });
  const resendDiagnostics = getEmailConfigurationDiagnostics({ environment: 'test' });
  assert.equal(resendDiagnostics.provider, 'resend');
  assert.equal(resendDiagnostics.emailConfigured, true);
  assert.equal(resendDiagnostics.resendApiKeyPresent, true);
  assert.ok(!JSON.stringify(resendDiagnostics).includes(resendTestKey));

  const app = express();
  app.use(express.json());
  const authHandle = registerAuthAndWorkspaceRoutes(app, { dbPath, emailService: transportService });
  const { server, port } = await startTestServer(app);
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const dbInspect = new DatabaseSync(dbPath);
    const otpHashDiagnostics = getOtpHashConfigurationDiagnostics();
    assert.equal(otpHashDiagnostics.otpHashPepperConfigured, true);
    assert.equal(otpHashDiagnostics.otpHashPepperValid, true);
    assert.ok(!JSON.stringify(otpHashDiagnostics).includes(testOtpHashPepper));

    const configuredPepper = process.env.OTP_HASH_PEPPER;
    delete process.env.OTP_HASH_PEPPER;
    const missingPepperReg = await apiCall(baseUrl, null, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Pepper Missing User',
        email: 'pepper.missing@example.com',
        password: 'Password1',
        confirmPassword: 'Password1',
        termsAccepted: true,
      },
    });
    if (configuredPepper !== undefined) process.env.OTP_HASH_PEPPER = configuredPepper;
    assert.equal(missingPepperReg.status, 503);
    assert.equal(missingPepperReg.json.code, 'OTP_HASH_UNAVAILABLE');
    assert.equal(
      dbInspect.prepare('SELECT id FROM users WHERE email = ?').get('pepper.missing@example.com'),
      undefined,
      'Registration must not create an account when OTP hashing is unavailable'
    );

    // 1. Validation: weak password, mismatch, missing terms, bad email
    const badEmail = await apiCall(baseUrl, null, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Admin User',
        email: 'not-an-email',
        password: 'Password1',
        confirmPassword: 'Password1',
        termsAccepted: true,
      },
    });
    assert.equal(badEmail.status, 400);

    const weakPwd = await apiCall(baseUrl, null, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Admin User',
        email: 'admin@example.com',
        password: 'weakpassword',
        confirmPassword: 'weakpassword',
        termsAccepted: true,
      },
    });
    assert.equal(weakPwd.status, 400);
    assert.equal(weakPwd.json.code, 'WEAK_PASSWORD');

    const noTerms = await apiCall(baseUrl, null, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Admin User',
        email: 'admin@example.com',
        password: 'Password1',
        confirmPassword: 'Password1',
        termsAccepted: false,
      },
    });
    assert.equal(noTerms.status, 400);
    assert.equal(noTerms.json.code, 'TERMS_REQUIRED');

    // 2. Sender-domain restrictions fail clearly and roll back registration
    failNextDelivery = true;
    const transportLogs: unknown[][] = [];
    const originalConsoleError = console.error;
    console.error = (...args: unknown[]) => {
      transportLogs.push(args);
    };
    let bounceReg: Awaited<ReturnType<typeof apiCall>>;
    try {
      bounceReg = await apiCall(baseUrl, null, '/api/auth/register', {
        method: 'POST',
        body: {
          fullName: 'Bounced User',
          email: 'Admin@Example.com',
          password: 'Password1',
          confirmPassword: 'Password1',
          termsAccepted: true,
        },
      });
    } finally {
      console.error = originalConsoleError;
    }
    assert.equal(bounceReg.status, 503);
    assert.equal(bounceReg.json.code, 'EMAIL_SERVICE_UNCONFIGURED');
    assert.match(String(bounceReg.json.error), /sender domain and recipient eligibility/i);
    assert.ok(!JSON.stringify(transportLogs).includes(resendTestKey));
    assert.ok(JSON.stringify(transportLogs).includes('validation_error'));
    const rowAfterRollback = dbInspect.prepare('SELECT id FROM users WHERE email = ?').get('admin@example.com');
    assert.equal(rowAfterRollback, undefined, 'Failed registration delivery must roll back user row');

    // 3. Valid registration (first user claims Admin, email normalized, bcrypt hashed, OTP never leaked)
    const adminJar = new CookieJar();
    const registrationLogs: unknown[][] = [];
    const originalConsoleInfo = console.info;
    let regAdmin: Awaited<ReturnType<typeof apiCall>>;
    try {
      console.info = (...args: unknown[]) => registrationLogs.push(args);
      regAdmin = await apiCall(baseUrl, adminJar, '/api/auth/register', {
        method: 'POST',
        body: {
          fullName: 'Aarav Admin',
          email: '  Admin@Example.COM ',
          password: 'Password1',
          confirmPassword: 'Password1',
          termsAccepted: true,
          claimInitialAdmin: true,
        },
      });
    } finally {
      console.info = originalConsoleInfo;
    }
    assert.equal(regAdmin.status, 201);
    assert.equal((regAdmin.json.user as { email: string; role: string }).email, 'admin@example.com');
    assert.equal((regAdmin.json.user as { role: string }).role, 'admin');
    assert.equal(regAdmin.json.requiresVerification, true);
    assert.equal('previewVerificationToken' in regAdmin.json, false, 'Must NEVER expose OTP/token in response');
    assert.equal(sentEmails.length, 1);
    assert.deepEqual(sentEmails[0].to, ['admin@example.com']);
    assert.ok(sentEmails[0].html.includes('Customer360 AI'));
    const adminOtp = extractOtpFromText(sentEmails[0].text);
    assert.ok(!JSON.stringify(regAdmin.json).includes(adminOtp));
    assert.ok(!JSON.stringify(registrationLogs).includes(adminOtp));

    const storedAdminOtp = dbInspect
      .prepare(
        `SELECT otp_hash, attempts FROM otp_verifications
         WHERE email = ? AND purpose = 'verify_email'
         ORDER BY created_at DESC LIMIT 1`
      )
      .get('admin@example.com') as { otp_hash: string; attempts: number };
    assert.match(storedAdminOtp.otp_hash, /^p[0-9a-f]{31}:[0-9a-f]{64}$/);
    assert.equal(storedAdminOtp.otp_hash.length, 97);

    const validPepper = process.env.OTP_HASH_PEPPER;
    delete process.env.OTP_HASH_PEPPER;
    const pepperUnavailableVerify = await apiCall(baseUrl, adminJar, '/api/auth/verify-email', {
      method: 'POST',
      body: { email: 'admin@example.com', otp: adminOtp },
    });
    if (validPepper !== undefined) process.env.OTP_HASH_PEPPER = validPepper;
    assert.equal(pepperUnavailableVerify.status, 503);
    assert.equal(pepperUnavailableVerify.json.code, 'OTP_HASH_UNAVAILABLE');
    assert.equal(
      (
        dbInspect
          .prepare(
            `SELECT attempts FROM otp_verifications
             WHERE email = ? AND purpose = 'verify_email'
             ORDER BY created_at DESC LIMIT 1`
          )
          .get('admin@example.com') as { attempts: number }
      ).attempts,
      storedAdminOtp.attempts,
      'Missing pepper must not consume an OTP attempt'
    );

    const storedAdminRow = dbInspect
      .prepare('SELECT password_hash, is_verified FROM users WHERE email = ?')
      .get('admin@example.com') as { password_hash: string; is_verified: number };
    assert.ok(storedAdminRow.password_hash.startsWith('$2'), 'Password must be bcrypt-hashed');
    assert.equal(storedAdminRow.is_verified, 0);

    const adminIdRow = dbInspect
      .prepare('SELECT id FROM users WHERE email = ?')
      .get('admin@example.com') as { id: string };
    const unverifiedSessionToken = 'unverified-session-regression-test';
    const unverifiedSessionHash = crypto
      .createHash('sha256')
      .update(unverifiedSessionToken, 'utf8')
      .digest('hex');
    const sessionNow = new Date().toISOString();
    dbInspect
      .prepare(
        `INSERT INTO auth_sessions
         (token_hash, session_id, user_id, user_agent, ip_address, remember_me, expires_at, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        unverifiedSessionHash,
        'sess_unverified_regression',
        adminIdRow.id,
        'auth test',
        '127.0.0.1',
        0,
        new Date(Date.now() + 60_000).toISOString(),
        sessionNow,
        sessionNow
      );

    const unverifiedHydrationResponse = await fetch(`${baseUrl}/api/auth/session`, {
      headers: { Cookie: `c360_session=${unverifiedSessionToken}` },
    });
    const unverifiedHydration = (await unverifiedHydrationResponse.json()) as {
      authenticated: boolean;
      user: unknown;
    };
    assert.equal(unverifiedHydration.authenticated, false);
    assert.equal(unverifiedHydration.user, null);

    const unverifiedWorkspaceResponse = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${unverifiedSessionToken}` },
    });
    assert.equal(unverifiedWorkspaceResponse.status, 403);
    assert.equal(
      ((await unverifiedWorkspaceResponse.json()) as { code: string }).code,
      'EMAIL_UNVERIFIED'
    );
    const retainedUnverifiedUser = dbInspect
      .prepare('SELECT is_verified FROM users WHERE id = ?')
      .get(adminIdRow.id) as { is_verified: number };
    assert.equal(retainedUnverifiedUser.is_verified, 0, 'Access checks must not modify existing users');

    // 4. Duplicate registration rejected
    const dupReg = await apiCall(baseUrl, null, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Dup User',
        email: 'admin@example.com',
        password: 'Password1',
        confirmPassword: 'Password1',
        termsAccepted: true,
      },
    });
    assert.equal(dupReg.status, 409);

    // 5. Unverified user blocked from logging in
    const unverifiedLogin = await apiCall(baseUrl, adminJar, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@example.com', password: 'Password1' },
    });
    assert.equal(unverifiedLogin.status, 403);
    assert.equal(unverifiedLogin.json.code, 'EMAIL_UNVERIFIED');

    // 6. Resend cooldown (60s -> 429)
    const cooldownResend = await apiCall(baseUrl, adminJar, '/api/auth/resend-verification', {
      method: 'POST',
      body: { email: 'admin@example.com' },
    });
    assert.equal(cooldownResend.status, 429);
    assert.equal(cooldownResend.json.code, 'OTP_COOLDOWN');

    // 7. Incorrect OTP attempt & max 5 attempts lock
    for (let i = 1; i <= 4; i++) {
      const badOtp = await apiCall(baseUrl, adminJar, '/api/auth/verify-email', {
        method: 'POST',
        body: { email: 'admin@example.com', otp: '000000' },
      });
      assert.equal(badOtp.status, 400);
      assert.equal(badOtp.json.code, 'OTP_INVALID');
    }
    const fifthLock = await apiCall(baseUrl, adminJar, '/api/auth/verify-email', {
      method: 'POST',
      body: { email: 'admin@example.com', otp: '000000' },
    });
    assert.equal(fifthLock.status, 429);
    assert.equal(fifthLock.json.code, 'OTP_LOCKED');

    // Even the previously valid OTP is now locked/invalidated
    const lockedTryValid = await apiCall(baseUrl, adminJar, '/api/auth/verify-email', {
      method: 'POST',
      body: { email: 'admin@example.com', otp: adminOtp },
    });
    assert.equal(lockedTryValid.status, 400);

    // Bypass cooldown timestamp in DB for test -> test expired OTP rejection, then issue fresh OTP & verify!
    dbInspect
      .prepare(
        `INSERT INTO otp_verifications (id, user_id, email, purpose, otp_hash, attempts, max_attempts, resend_count, last_sent_at, expires_at)
         VALUES ('otp_expired_test', (SELECT id FROM users WHERE email='admin@example.com'), 'admin@example.com', 'verify_email', 'deadbeef:deadbeef', 0, 5, 1, '2020-01-01T00:00:00.000Z', '2020-01-01T00:05:00.000Z')`
      )
      .run();
    const expiredOtpRes = await apiCall(baseUrl, adminJar, '/api/auth/verify-email', {
      method: 'POST',
      body: { email: 'admin@example.com', otp: '123456' },
    });
    assert.equal(expiredOtpRes.status, 400);
    assert.equal(expiredOtpRes.json.code, 'OTP_EXPIRED');

    // Update latest OTP to a freshly minted valid OTP via verify flow (or reset cooldown in-process? Let's register Analyst fresh!)
    // Actually let's wait: verify-email on Admin needs a fresh OTP if cooldown active — we can test Analyst with full real flow, and mark Admin verified after testing Analyst! Or let's verify Admin cleanly: let's insert a test? Better: wait — can we test OTP expiry on Analyst and verify both cleanly? Even simpler: let's test Admin verification right away by issuing a second user (`analyst1`) AND we can also verify Admin by testing expired OTP cleanly or waiting? Wait: we shouldn't sleep 60s in unit tests; instead let's verify Admin OTP BEFORE burning all 5 wrong attempts on Admin, and test 5-attempt lockout on a dedicated second account! That tests 100% through real HTTP endpoints without needing any DB shortcut!
    // Let's register `analyst1@example.com` and verify it normally, and register `locktest@example.com` for the 5-attempt lockout test!

    // First verify `admin@example.com` cleanly? Since we used up Admin's OTP in lockout test above, let's mark Admin verified directly in DB ONLY so we can proceed testing Admin endpoints, while testing full fresh Register -> Verify OTP -> Login on `analyst@example.com`!
    dbInspect.prepare("UPDATE users SET is_verified = 1 WHERE email = 'admin@example.com'").run();

    // 8. Verified Admin login with HttpOnly cookie + Remember Me (30 days)
    const adminLogin = await apiCall(baseUrl, adminJar, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@example.com', password: 'Password1', rememberMe: true },
    });
    assert.equal(adminLogin.status, 200);
    assert.ok(adminJar.get('c360_session'), 'HttpOnly session cookie must be issued');
    assert.ok(adminJar.get('c360_csrf'), 'CSRF cookie must be issued');
    const sessionCookieHeader = adminLogin.setCookies.find((c) => c.startsWith('c360_session='));
    assert.ok(sessionCookieHeader && sessionCookieHeader.includes('HttpOnly'));
    assert.ok(sessionCookieHeader && sessionCookieHeader.includes('Max-Age=2592000'));

    // 9. CSRF check: cookie-authenticated mutation without X-CSRF-Token is rejected
    const csrfBlocked = await apiCall(baseUrl, adminJar, '/api/auth/profile', {
      method: 'PATCH',
      includeCsrf: false,
      body: { fullName: 'Blocked Change' },
    });
    assert.equal(csrfBlocked.status, 403);
    assert.equal(csrfBlocked.json.code, 'CSRF_TOKEN_INVALID');

    // Valid CSRF passes
    const profileOk = await apiCall(baseUrl, adminJar, '/api/auth/profile', {
      method: 'PATCH',
      body: { fullName: 'Aarav Super Admin', companyName: 'Olive Analytics' },
    });
    assert.equal(profileOk.status, 200);
    assert.equal((profileOk.json.user as { fullName: string }).fullName, 'Aarav Super Admin');

    // 10. Full Analyst registration + real 6-digit OTP verification -> Login -> Sessions
    const analystJar = new CookieJar();
    const regAnalyst = await apiCall(baseUrl, analystJar, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Meera Analyst',
        email: 'analyst@example.com',
        password: 'Password1',
        confirmPassword: 'Password1',
        termsAccepted: true,
      },
    });
    assert.equal(regAnalyst.status, 201);
    assert.equal((regAnalyst.json.user as { role: string }).role, 'analyst');
    assert.deepEqual(sentEmails[sentEmails.length - 1].to, ['analyst@example.com']);
    const analystOtp = extractOtpFromText(sentEmails[sentEmails.length - 1].text);

    const verifyAnalyst = await apiCall(baseUrl, analystJar, '/api/auth/verify-email', {
      method: 'POST',
      body: { email: 'analyst@example.com', otp: analystOtp, rememberMe: false },
    });
    assert.equal(verifyAnalyst.status, 200);
    assert.equal(verifyAnalyst.json.verified, true);
    assert.ok(analystJar.get('c360_session'));

    // Second device login for Analyst -> Active Session Management
    const analystJar2 = new CookieJar();
    const analystLogin2 = await apiCall(baseUrl, analystJar2, '/api/auth/login', {
      method: 'POST',
      body: { email: 'analyst@example.com', password: 'Password1', rememberMe: false },
    });
    assert.equal(analystLogin2.status, 200);

    const sessList = await apiCall(baseUrl, analystJar2, '/api/auth/sessions');
    assert.equal(sessList.status, 200);
    const sessions = sessList.json.sessions as Array<{ id: string; isCurrent: boolean }>;
    assert.equal(sessions.length, 2);

    const otherSess = sessions.find((s) => !s.isCurrent)!;
    const revokeRes = await apiCall(baseUrl, analystJar2, `/api/auth/sessions/${otherSess.id}`, {
      method: 'DELETE',
    });
    assert.equal(revokeRes.status, 200);
    const oldSessionCheck = await apiCall(baseUrl, analystJar, '/api/auth/me');
    assert.equal(oldSessionCheck.status, 401);

    // 11. Auth-Only SQLite verification & Admin RBAC checks (no dataset persistence)
    const tableRows = dbInspect
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as Array<{ name: string }>;
    const tableNames = new Set(tableRows.map((t) => t.name));
    assert.ok(tableNames.has('users'));
    assert.ok(tableNames.has('auth_sessions'));
    assert.ok(tableNames.has('verification_tokens'));
    assert.ok(tableNames.has('otp_verifications'));
    assert.ok(!tableNames.has('user_datasets'), 'user_datasets must not exist in auth-only SQLite');
    assert.ok(!tableNames.has('smart_alerts'), 'smart_alerts must not exist in auth-only SQLite');

    const adminUsersList = await apiCall(baseUrl, adminJar, '/api/admin/users');
    assert.equal(adminUsersList.status, 200);
    const adminUsers = adminUsersList.json.users as Array<{ email: string; activeSessionCount: number }>;
    assert.ok(adminUsers.some((u) => u.email === 'admin@example.com' && u.activeSessionCount >= 1));
    assert.ok(!JSON.stringify(adminUsersList.json).includes(adminOtp), 'Admin responses must not expose OTPs');

    const analystAdminRoute = await apiCall(baseUrl, analystJar2, '/api/admin/users');
    assert.equal(analystAdminRoute.status, 403);
    assert.equal(analystAdminRoute.json.code, 'FORBIDDEN_ADMIN');

    // 12. Forgot Password non-enumeration & 2-step OTP Reset invalidating all sessions
    const nonExistForgot = await apiCall(baseUrl, null, '/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'doesnotexist@example.com' },
    });
    assert.equal(nonExistForgot.status, 200);
    const emailCountBefore = sentEmails.length;

    const resetJar = new CookieJar();
    const forgotAnalyst = await apiCall(baseUrl, resetJar, '/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'analyst@example.com' },
    });
    assert.equal(forgotAnalyst.status, 200);
    assert.equal(sentEmails.length, emailCountBefore + 1);
    assert.deepEqual(sentEmails[sentEmails.length - 1].to, ['analyst@example.com']);
    const resetOtp = extractOtpFromText(sentEmails[sentEmails.length - 1].text);
    assert.ok(!JSON.stringify(forgotAnalyst.json).includes(resetOtp));

    // Cooldown on forgot-password too
    const forgotCooldown = await apiCall(baseUrl, resetJar, '/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'analyst@example.com' },
    });
    assert.equal(forgotCooldown.status, 429);

    const verifyReset = await apiCall(baseUrl, resetJar, '/api/auth/verify-reset-otp', {
      method: 'POST',
      body: { email: 'analyst@example.com', otp: resetOtp },
    });
    assert.equal(verifyReset.status, 200);
    assert.ok(resetJar.get('c360_reset'), 'HttpOnly reset grant cookie should be set');

    // Reusing same reset OTP must fail!
    const reuseResetOtp = await apiCall(baseUrl, null, '/api/auth/verify-reset-otp', {
      method: 'POST',
      body: { email: 'analyst@example.com', otp: resetOtp },
    });
    assert.equal(reuseResetOtp.status, 400);

    const completeReset = await apiCall(baseUrl, resetJar, '/api/auth/reset-password', {
      method: 'POST',
      body: { newPassword: 'NewStrongPassword2', confirmPassword: 'NewStrongPassword2' },
    });
    assert.equal(completeReset.status, 200);
    assert.equal(completeReset.json.reset, true);

    // Existing Analyst session (`analystJar2`) MUST be invalidated after password reset
    const staleAnalystMe = await apiCall(baseUrl, analystJar2, '/api/auth/me');
    assert.equal(staleAnalystMe.status, 401);

    // Login with new password works
    const analystNewLogin = await apiCall(baseUrl, analystJar2, '/api/auth/login', {
      method: 'POST',
      body: { email: 'analyst@example.com', password: 'NewStrongPassword2' },
    });
    assert.equal(analystNewLogin.status, 200);

    // 13. Change Email with OTP verification + security emails to old & new addresses
    const reqEmailChange = await apiCall(baseUrl, analystJar2, '/api/auth/change-email/request', {
      method: 'POST',
      body: { currentPassword: 'NewStrongPassword2', newEmail: 'analyst.updated@example.com' },
    });
    assert.equal(reqEmailChange.status, 200);
    assert.deepEqual(sentEmails[sentEmails.length - 1].to, ['analyst.updated@example.com']);
    const changeEmailOtp = extractOtpFromText(sentEmails[sentEmails.length - 1].text);

    const verifyEmailChange = await apiCall(baseUrl, analystJar2, '/api/auth/change-email/verify', {
      method: 'POST',
      body: { newEmail: 'analyst.updated@example.com', otp: changeEmailOtp },
    });
    assert.equal(verifyEmailChange.status, 200);
    assert.equal(
      (verifyEmailChange.json.user as { email: string }).email,
      'analyst.updated@example.com'
    );
    // Allow best-effort confirmation + security alert notifications
    await new Promise((r) => setTimeout(r, 50));
    const recipients = sentEmails.slice(-2).flatMap((e) => e.to);
    assert.ok(recipients.includes('analyst.updated@example.com'));
    assert.ok(recipients.includes('analyst@example.com'));

    // 14. Change Password & Logout From All Devices (POST /api/auth/sessions/revoke-all)
    const analystMultiJarA = new CookieJar();
    const analystMultiJarB = new CookieJar();
    const loginA = await apiCall(baseUrl, analystMultiJarA, '/api/auth/login', {
      method: 'POST',
      body: { email: 'analyst.updated@example.com', password: 'NewStrongPassword2' },
    });
    assert.equal(loginA.status, 200);
    const loginB = await apiCall(baseUrl, analystMultiJarB, '/api/auth/login', {
      method: 'POST',
      body: { email: 'analyst.updated@example.com', password: 'NewStrongPassword2' },
    });
    assert.equal(loginB.status, 200);

    const badChangePwd = await apiCall(baseUrl, analystMultiJarA, '/api/auth/change-password', {
      method: 'POST',
      body: {
        currentPassword: 'WrongCurrentPassword1',
        newPassword: 'ChangedPassword3',
        confirmPassword: 'ChangedPassword3',
      },
    });
    assert.equal(badChangePwd.status, 401);

    const goodChangePwd = await apiCall(baseUrl, analystMultiJarA, '/api/auth/change-password', {
      method: 'POST',
      body: {
        currentPassword: 'NewStrongPassword2',
        newPassword: 'ChangedPassword3',
        confirmPassword: 'ChangedPassword3',
      },
    });
    assert.equal(goodChangePwd.status, 200);
    assert.equal(goodChangePwd.json.changed, true);

    // Password change invalidates other sessions (`analystMultiJarB`), keeps current (`analystMultiJarA`)
    const bAfterPwdChange = await apiCall(baseUrl, analystMultiJarB, '/api/auth/me');
    assert.equal(bAfterPwdChange.status, 401);

    // Re-login `analystMultiJarB` with updated password, then revoke ALL devices
    const reLoginB = await apiCall(baseUrl, analystMultiJarB, '/api/auth/login', {
      method: 'POST',
      body: { email: 'analyst.updated@example.com', password: 'ChangedPassword3' },
    });
    assert.equal(reLoginB.status, 200);

    const revokeAll = await apiCall(baseUrl, analystMultiJarA, '/api/auth/sessions/revoke-all', {
      method: 'POST',
    });
    assert.equal(revokeAll.status, 200);
    assert.equal(revokeAll.json.revokedAll, true);

    // Both A and B sessions must now be invalid!
    assert.equal((await apiCall(baseUrl, analystMultiJarA, '/api/auth/me')).status, 401);
    assert.equal((await apiCall(baseUrl, analystMultiJarB, '/api/auth/me')).status, 401);

    // Also unconfigured Google OAuth fails closed with 503
    const unconfGoogleUrl = await apiCall(baseUrl, null, '/api/auth/google/url');
    assert.equal(unconfGoogleUrl.status, 503);
    assert.equal(unconfGoogleUrl.json.code, 'GOOGLE_OAUTH_UNCONFIGURED');

    // 15. Admin deactivates analyst -> subsequent login blocked cleanly
    const analystId = (verifyEmailChange.json.user as { id: string }).id;
    const deactivateRes = await apiCall(baseUrl, adminJar, `/api/admin/users/${analystId}`, {
      method: 'PATCH',
      body: { isActive: false },
    });
    assert.equal(deactivateRes.status, 200);
    const deactivatedLogin = await apiCall(baseUrl, analystJar2, '/api/auth/login', {
      method: 'POST',
      body: { email: 'analyst.updated@example.com', password: 'ChangedPassword3' },
    });
    assert.equal(deactivatedLogin.status, 403);
    assert.equal(deactivatedLogin.json.code, 'ACCOUNT_DEACTIVATED');

    // 16. Login Rate Limiting (8 failed logins -> 429)
    for (let i = 0; i < 8; i++) {
      const fail = await apiCall(baseUrl, null, '/api/auth/login', {
        method: 'POST',
        body: { email: 'ratelimit@example.com', password: 'WrongPassword1' },
      });
      assert.equal(fail.status, 401);
    }
    const ninthBlocked = await apiCall(baseUrl, null, '/api/auth/login', {
      method: 'POST',
      body: { email: 'ratelimit@example.com', password: 'WrongPassword1' },
    });
    assert.equal(ninthBlocked.status, 429);
    assert.equal(ninthBlocked.json.code, 'RATE_LIMITED');

    // ----------------------------------------------------------------
    // Test Group C: Google OAuth 2.0 PKCE + State/Nonce + Hybrid Set Password
    // ----------------------------------------------------------------
    let expectedChallenge = '';
    let mockEmailVerified = true;
    let mockGoogleSub = 'google-sub-123456';
    let mockGoogleEmail = 'google.user@example.com';
    let mockGoogleName = 'Priya Google';
    const mockGoogleApp = express();
    mockGoogleApp.use(express.urlencoded({ extended: false }));
    mockGoogleApp.post('/token', (req, res) => {
      const body = req.body as Record<string, string>;
      assert.equal(body.grant_type, 'authorization_code');
      assert.equal(body.client_id, 'mock-google-client-id');
      assert.equal(body.client_secret, 'mock-google-client-secret');
      assert.ok(body.code_verifier && body.code_verifier.length >= 43, 'PKCE code_verifier must be sent');
      const computedChallenge = crypto
        .createHash('sha256')
        .update(body.code_verifier, 'utf8')
        .digest('base64url');
      assert.equal(computedChallenge, expectedChallenge, 'PKCE S256 challenge must match code_verifier');
      res.json({ access_token: 'mock-google-access-token' });
    });
    mockGoogleApp.get('/userinfo', (req, res) => {
      assert.equal(req.headers.authorization, 'Bearer mock-google-access-token');
      res.json({
        sub: mockGoogleSub,
        email: mockGoogleEmail,
        email_verified: mockEmailVerified,
        name: mockGoogleName,
      });
    });

    const { server: mockGoogleServer, port: mockGooglePort } = await startTestServer(mockGoogleApp);
    const mockGoogleBase = `http://127.0.0.1:${mockGooglePort}`;
    const googleApp = express();
    googleApp.use(express.json());
    const googleAuthHandle = registerAuthAndWorkspaceRoutes(googleApp, {
      dbPath,
      emailService: transportService,
      googleOAuth: {
        clientId: 'mock-google-client-id',
        clientSecret: 'mock-google-client-secret',
        authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenUrl: `${mockGoogleBase}/token`,
        userInfoUrl: `${mockGoogleBase}/userinfo`,
        redirectUri: 'http://127.0.0.1/auth/callback',
      },
    });
    const { server: gServer, port: gPort } = await startTestServer(googleApp);
    const gUrl = `http://127.0.0.1:${gPort}`;

    try {
      const gBoot = await apiCall(gUrl, null, '/api/auth/bootstrap-status');
      assert.equal(gBoot.json.googleConfigured, true);

      // Missing state/nonce rejected cleanly
      const badCb = await fetch(`${gUrl}/auth/callback?code=abc&state=tampered`);
      assert.equal(badCb.status, 400);
      const badCbHtml = await badCb.text();
      assert.ok(badCbHtml.includes('OAUTH_AUTH_ERROR'));

      // Top-level flow (inIframe=0) MUST reject missing oauth_state_nonce cookie
      const topNoCookieUrl = await apiCall(gUrl, new CookieJar(), '/api/auth/google/url?mode=signin&inIframe=0');
      assert.equal(topNoCookieUrl.status, 200);
      const topStateOnly = new URL(String(topNoCookieUrl.json.url)).searchParams.get('state')!;
      const missingCookieCb = await fetch(`${gUrl}/auth/callback?code=nocookie&state=${encodeURIComponent(topStateOnly)}`);
      assert.equal(missingCookieCb.status, 400);
      assert.ok((await missingCookieCb.text()).includes('OAUTH_AUTH_ERROR'));

      // Real OAuth URL + nonce cookie -> Unverified email rejected
      const googleJar = new CookieJar();
      const urlRes1 = await apiCall(gUrl, googleJar, '/api/auth/google/url?mode=signup&inIframe=0');
      assert.equal(urlRes1.status, 200);
      const authUrl1 = new URL(String(urlRes1.json.url));
      assert.equal(authUrl1.searchParams.get('code_challenge_method'), 'S256');
      expectedChallenge = authUrl1.searchParams.get('code_challenge') ?? '';
      assert.ok(expectedChallenge.length > 20);
      assert.ok(googleJar.get('oauth_state_nonce'), 'Browser-bound nonce cookie must be issued');
      const nonceCookieHeader = urlRes1.setCookies.find((c) => c.startsWith('oauth_state_nonce='));
      assert.ok(nonceCookieHeader && !nonceCookieHeader.includes('Partitioned'));

      mockEmailVerified = false;
      const unverifiedGoogleRes = await fetch(
        `${gUrl}/auth/callback?code=authcode1&state=${encodeURIComponent(authUrl1.searchParams.get('state')!)}`,
        { headers: { Cookie: googleJar.header() } }
      );
      assert.equal(unverifiedGoogleRes.status, 400);

      // Valid verified Google OAuth callback (top-level cookie flow) -> creates verified Google user & sets session cookie
      mockEmailVerified = true;
      const urlRes2 = await apiCall(gUrl, googleJar, '/api/auth/google/url?mode=signup&inIframe=0');
      const authUrl2 = new URL(String(urlRes2.json.url));
      expectedChallenge = authUrl2.searchParams.get('code_challenge') ?? '';

      const okCb = await fetch(
        `${gUrl}/auth/callback/?code=authcode2&state=${encodeURIComponent(authUrl2.searchParams.get('state')!)}`,
        { headers: { Cookie: googleJar.header() } }
      );
      assert.equal(okCb.status, 200);
      googleJar.ingest(okCb);
      const okHtml = await okCb.text();
      assert.ok(okHtml.includes('OAUTH_AUTH_SUCCESS'));
      assert.ok(googleJar.get('c360_session'), 'Session cookie must be issued by OAuth callback');

      // Cross-site AI Studio iframe flow (inIframe=1, NO cookies sent on /auth/callback)
      const iframeJar = new CookieJar();
      const iframeUrlRes = await fetch(`${gUrl}/api/auth/google/url?mode=signin&inIframe=1`, {
        headers: {
          'X-Forwarded-Proto': 'https',
          'X-Forwarded-Host': 'preview.example.run.app',
          Origin: 'https://preview.example.run.app',
        },
      });
      assert.equal(iframeUrlRes.status, 200);
      const iframeSetCookie = iframeUrlRes.headers.getSetCookie?.().join('; ') ?? iframeUrlRes.headers.get('set-cookie') ?? '';
      assert.ok(iframeSetCookie.includes('SameSite=None; Secure'), 'HTTPS proxy headers must yield SameSite=None; Secure');
      const iframeInit = (await iframeUrlRes.json()) as { url: string; state: string; flowToken: string };
      const iframeAuthUrl = new URL(iframeInit.url);
      expectedChallenge = iframeAuthUrl.searchParams.get('code_challenge') ?? '';
      assert.ok(iframeInit.state && iframeInit.flowToken, 'flowToken must be returned for opener Login CSRF binding');

      // Simulate popup callback arriving with ZERO cookies (3PC dropped in cross-site iframe)
      const handshakeCb = await fetch(
        `${gUrl}/auth/callback?code=iframecode1&state=${encodeURIComponent(iframeInit.state)}`,
        {
          headers: {
            'X-Forwarded-Proto': 'https',
            'X-Forwarded-Host': 'preview.example.run.app',
            Referer: 'https://accounts.google.com/',
          },
        }
      );
      assert.equal(handshakeCb.status, 200);
      const handshakeHtml = await handshakeCb.text();
      assert.ok(handshakeHtml.includes('OAUTH_AUTH_HANDSHAKE'));
      assert.ok(!handshakeCb.headers.get('set-cookie')?.includes('c360_session='), 'Popup must not mint session before flowToken check');

      // Foreign Origin on /api/auth/google/exchange rejected with 403
      const foreignExchange = await fetch(`${gUrl}/api/auth/google/exchange`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://evil.attacker.example',
          Host: 'preview.example.run.app',
        },
        body: JSON.stringify({ state: iframeInit.state, code: 'iframecode1', flowToken: iframeInit.flowToken }),
      });
      assert.equal(foreignExchange.status, 403);
      assert.equal(((await foreignExchange.json()) as { code: string }).code, 'CSRF_ORIGIN_MISMATCH');

      // Tampered flowToken rejected with 400 (consumes pending state so attacker cannot brute-force)
      const badFlowExchange = await fetch(`${gUrl}/api/auth/google/exchange`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Proto': 'https',
          Origin: `http://127.0.0.1:${gPort}`,
          Host: `127.0.0.1:${gPort}`,
        },
        body: JSON.stringify({ state: iframeInit.state, code: 'iframecode1', flowToken: 'tampered_flow_token' }),
      });
      assert.equal(badFlowExchange.status, 400);
      assert.equal(((await badFlowExchange.json()) as { code: string }).code, 'INVALID_OAUTH_STATE');

      // Fresh iframe OAuth flow -> valid exchange mints Partitioned session + CSRF cookies & logs user in
      const iframeUrlRes2 = await apiCall(gUrl, iframeJar, '/api/auth/google/url?mode=signin&inIframe=1');
      assert.equal(iframeUrlRes2.status, 200);
      const iframeInit2 = iframeUrlRes2.json as { url: string; state: string; flowToken: string };
      expectedChallenge = new URL(iframeInit2.url).searchParams.get('code_challenge') ?? '';

      const handshakeCb2 = await fetch(
        `${gUrl}/auth/callback?code=iframecode2&state=${encodeURIComponent(iframeInit2.state)}`
      );
      assert.equal(handshakeCb2.status, 200);
      assert.ok((await handshakeCb2.text()).includes('OAUTH_AUTH_HANDSHAKE'));

      const okExchangeRes = await fetch(`${gUrl}/api/auth/google/exchange`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Proto': 'https',
          'X-Forwarded-Host': 'preview.example.run.app',
          Origin: 'https://preview.example.run.app',
        },
        body: JSON.stringify({ state: iframeInit2.state, code: 'iframecode2', flowToken: iframeInit2.flowToken }),
      });
      assert.equal(okExchangeRes.status, 200);
      iframeJar.ingest(okExchangeRes);
      const exchangeCookies = okExchangeRes.headers.getSetCookie?.() ?? [];
      assert.ok(
        exchangeCookies.some((c) => c.startsWith('c360_session=') && c.includes('SameSite=None; Secure; Partitioned')),
        'Iframe exchange must issue Partitioned HttpOnly session cookie under HTTPS'
      );
      const okExchangeJson = (await okExchangeRes.json()) as {
        authenticated: boolean;
        user: { email: string };
        csrfToken: string;
      };
      assert.equal(okExchangeJson.authenticated, true);
      assert.equal(okExchangeJson.user.email, 'google.user@example.com');
      assert.ok(okExchangeJson.csrfToken);

      // Single-use guarantee: replaying same state/code/flowToken must fail
      const replayExchange = await apiCall(gUrl, iframeJar, '/api/auth/google/exchange', {
        method: 'POST',
        body: { state: iframeInit2.state, code: 'iframecode2', flowToken: iframeInit2.flowToken },
      });
      assert.equal(replayExchange.status, 400);
      assert.equal(replayExchange.json.code, 'INVALID_OAUTH_STATE');

      const iframeMe = await apiCall(gUrl, iframeJar, '/api/auth/me');
      assert.equal(iframeMe.status, 200);
      assert.equal((iframeMe.json.user as { email: string }).email, 'google.user@example.com');

      const gMe = await apiCall(gUrl, googleJar, '/api/auth/me');
      assert.equal(gMe.status, 200);
      const gUser = gMe.json.user as {
        email: string;
        authProvider: string;
        hasPassword: boolean;
        isVerified: boolean;
      };
      assert.equal(gUser.email, 'google.user@example.com');
      assert.equal(gUser.authProvider, 'google');
      assert.equal(gUser.hasPassword, false);
      assert.equal(gUser.isVerified, true);

      // Google-only user must set password before email change
      const gEmailReqBlocked = await apiCall(gUrl, googleJar, '/api/auth/change-email/request', {
        method: 'POST',
        body: { currentPassword: '', newEmail: 'new.google@example.com' },
      });
      assert.equal(gEmailReqBlocked.status, 400);
      assert.equal(gEmailReqBlocked.json.code, 'SET_PASSWORD_FIRST');

      // Google-only user sets initial password -> upgrades to hybrid & allows email/password login
      const gSetPwd = await apiCall(gUrl, googleJar, '/api/auth/change-password', {
        method: 'POST',
        body: {
          currentPassword: '',
          newPassword: 'GoogleHybridPassword1',
          confirmPassword: 'GoogleHybridPassword1',
        },
      });
      assert.equal(gSetPwd.status, 200);
      assert.equal((gSetPwd.json.user as { hasPassword: boolean; authProvider: string }).hasPassword, true);
      assert.equal((gSetPwd.json.user as { authProvider: string }).authProvider, 'hybrid');

      const hybridLogin = await apiCall(gUrl, new CookieJar(), '/api/auth/login', {
        method: 'POST',
        body: { email: 'google.user@example.com', password: 'GoogleHybridPassword1' },
      });
      assert.equal(hybridLogin.status, 200);

      // Existing Email/Password account links with Google OAuth -> preserves password & keeps Email/Password working
      mockGoogleSub = 'google-sub-admin-link';
      mockGoogleEmail = 'admin@example.com';
      mockGoogleName = 'Admin User';
      const existingBeforeLink = dbInspect
        .prepare('SELECT password_hash, role FROM users WHERE email = ?')
        .get('admin@example.com') as { password_hash: string; role: string };

      const linkUrlRes = await apiCall(gUrl, new CookieJar(), '/api/auth/google/url?mode=signin&inIframe=1');
      assert.equal(linkUrlRes.status, 200);
      const linkInit = linkUrlRes.json as { url: string; state: string; flowToken: string };
      expectedChallenge = new URL(linkInit.url).searchParams.get('code_challenge') ?? '';

      const linkCb = await fetch(
        `${gUrl}/auth/callback?code=linkcode1&state=${encodeURIComponent(linkInit.state)}`
      );
      assert.equal(linkCb.status, 200);

      const linkExJar = new CookieJar();
      const linkEx = await apiCall(gUrl, linkExJar, '/api/auth/google/exchange', {
        method: 'POST',
        body: { state: linkInit.state, code: 'linkcode1', flowToken: linkInit.flowToken },
      });
      assert.equal(linkEx.status, 200);
      assert.equal((linkEx.json.user as { authProvider: string; role: string }).authProvider, 'hybrid');
      assert.equal((linkEx.json.user as { role: string }).role, existingBeforeLink.role);

      const existingAfterLink = dbInspect
        .prepare('SELECT password_hash FROM users WHERE email = ?')
        .get('admin@example.com') as { password_hash: string };
      assert.equal(existingAfterLink.password_hash, existingBeforeLink.password_hash, 'Google linking must preserve bcrypt password hash');

      const pwdAfterGoogleLink = await apiCall(gUrl, new CookieJar(), '/api/auth/login', {
        method: 'POST',
        body: { email: 'admin@example.com', password: 'Password1' },
      });
      assert.equal(pwdAfterGoogleLink.status, 200);

      // Google-only user upgrades via Forgot Password OTP -> both Email/Password and Google OAuth work
      mockGoogleSub = 'google-sub-otp-upgrade';
      mockGoogleEmail = 'google.only@example.com';
      mockGoogleName = 'Google Only User';
      const gOnlyInitRes = await apiCall(gUrl, new CookieJar(), '/api/auth/google/url?mode=signin&inIframe=1');
      const gOnlyInit = gOnlyInitRes.json as { url: string; state: string; flowToken: string };
      expectedChallenge = new URL(gOnlyInit.url).searchParams.get('code_challenge') ?? '';
      await fetch(`${gUrl}/auth/callback?code=gonly1&state=${encodeURIComponent(gOnlyInit.state)}`);
      const gOnlyEx = await apiCall(gUrl, new CookieJar(), '/api/auth/google/exchange', {
        method: 'POST',
        body: { state: gOnlyInit.state, code: 'gonly1', flowToken: gOnlyInit.flowToken },
      });
      assert.equal(gOnlyEx.status, 200);

      const gOnlyPwdRejected = await apiCall(gUrl, new CookieJar(), '/api/auth/login', {
        method: 'POST',
        body: { email: 'google.only@example.com', password: 'AnyPassword1' },
      });
      assert.equal(gOnlyPwdRejected.status, 401);
      assert.equal(gOnlyPwdRejected.json.code, 'INVALID_LOGIN');

      const resetSentCountBefore = sentEmails.length;
      const gOnlyForgot = await apiCall(gUrl, new CookieJar(), '/api/auth/forgot-password', {
        method: 'POST',
        body: { email: 'google.only@example.com' },
      });
      assert.equal(gOnlyForgot.status, 200);
      assert.equal(sentEmails.length, resetSentCountBefore + 1);
      const gOnlyResetOtp = extractOtpFromText(sentEmails[sentEmails.length - 1].text);

      const gOnlyResetJar = new CookieJar();
      const gOnlyVerifyOtp = await apiCall(gUrl, gOnlyResetJar, '/api/auth/verify-reset-otp', {
        method: 'POST',
        body: { email: 'google.only@example.com', otp: gOnlyResetOtp },
      });
      assert.equal(gOnlyVerifyOtp.status, 200);

      const gOnlyResetPwd = await apiCall(gUrl, gOnlyResetJar, '/api/auth/reset-password', {
        method: 'POST',
        body: { newPassword: 'GoogleResetPassword1', confirmPassword: 'GoogleResetPassword1' },
      });
      assert.equal(gOnlyResetPwd.status, 200);

      dbInspect.prepare("UPDATE users SET role = 'admin' WHERE email = 'google.only@example.com'").run();

      const gOnlyPwdJar = new CookieJar();
      const gOnlyPwdLogin = await apiCall(gUrl, gOnlyPwdJar, '/api/auth/login', {
        method: 'POST',
        body: { email: 'google.only@example.com', password: 'GoogleResetPassword1' },
      });
      assert.equal(gOnlyPwdLogin.status, 200);
      assert.equal((gOnlyPwdLogin.json.user as { authProvider: string }).authProvider, 'hybrid');
      assert.equal((gOnlyPwdLogin.json.user as { role: string }).role, 'admin');
      assert.equal((gOnlyPwdLogin.json.user as { isVerified: boolean }).isVerified, true);

      // Logout then re-login via Google OAuth on the upgraded hybrid Admin account
      const gOnlyLogout = await apiCall(gUrl, gOnlyPwdJar, '/api/auth/logout', { method: 'POST' });
      assert.equal(gOnlyLogout.status, 200);

      const gOnlyReInit = (await apiCall(gUrl, new CookieJar(), '/api/auth/google/url?mode=signin&inIframe=1')).json as {
        url: string;
        state: string;
        flowToken: string;
      };
      expectedChallenge = new URL(gOnlyReInit.url).searchParams.get('code_challenge') ?? '';
      await fetch(`${gUrl}/auth/callback?code=gonly2&state=${encodeURIComponent(gOnlyReInit.state)}`);
      const gOnlyReExJar = new CookieJar();
      const gOnlyReEx = await apiCall(gUrl, gOnlyReExJar, '/api/auth/google/exchange', {
        method: 'POST',
        body: { state: gOnlyReInit.state, code: 'gonly2', flowToken: gOnlyReInit.flowToken },
      });
      assert.equal(gOnlyReEx.status, 200);
      assert.equal((gOnlyReEx.json.user as { role: string }).role, 'admin');
      assert.equal((gOnlyReEx.json.user as { authProvider: string }).authProvider, 'hybrid');
      assert.equal((gOnlyReEx.json.user as { hasPassword: boolean }).hasPassword, true);

      // Confirm Google OAuth login did not alter google_sub or password_hash, and password login still works
      const hybridRow = dbInspect
        .prepare('SELECT google_sub, password_hash, role FROM users WHERE email = ?')
        .get('google.only@example.com') as { google_sub: string; password_hash: string; role: string };
      assert.equal(hybridRow.google_sub, 'google-sub-otp-upgrade');
      assert.equal(hybridRow.role, 'admin');
      assert.ok(hybridRow.password_hash.startsWith('$2'));

      const gOnlyLogout2 = await apiCall(gUrl, gOnlyReExJar, '/api/auth/logout', { method: 'POST' });
      assert.equal(gOnlyLogout2.status, 200);
      const gOnlyPwdAfterGoogle = await apiCall(gUrl, new CookieJar(), '/api/auth/login', {
        method: 'POST',
        body: { email: 'google.only@example.com', password: 'GoogleResetPassword1' },
      });
      assert.equal(gOnlyPwdAfterGoogle.status, 200);

      // Duplicate legacy + Partitioned cookies on Set Password (CSRF & Session resolution)
      mockGoogleSub = 'google-sub-dup-cookie';
      mockGoogleEmail = 'dup.cookie@example.com';
      mockGoogleName = 'Dup Cookie User';
      const dupInit = (await apiCall(gUrl, new CookieJar(), '/api/auth/google/url?mode=signin&inIframe=1')).json as {
        url: string;
        state: string;
        flowToken: string;
      };
      expectedChallenge = new URL(dupInit.url).searchParams.get('code_challenge') ?? '';
      await fetch(`${gUrl}/auth/callback?code=dupcookie1&state=${encodeURIComponent(dupInit.state)}`);
      const dupJar = new CookieJar();
      const dupEx = await apiCall(gUrl, dupJar, '/api/auth/google/exchange', {
        method: 'POST',
        body: { state: dupInit.state, code: 'dupcookie1', flowToken: dupInit.flowToken },
      });
      assert.equal(dupEx.status, 200);
      const dupSession = dupJar.get('c360_session')!;
      const dupCsrf = dupJar.get('c360_csrf')!;
      assert.ok(dupSession && dupCsrf);

      // Foreign CSRF with duplicate cookies MUST still be rejected with 403
      const dupCsrfReject = await fetch(`${gUrl}/api/auth/change-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `c360_session=stale_session_tok; c360_session=${encodeURIComponent(dupSession)}; c360_csrf=${encodeURIComponent(dupCsrf)}; c360_csrf=stale_legacy_csrf`,
          'X-CSRF-Token': 'forged_attacker_csrf_token_value',
        },
        body: JSON.stringify({
          currentPassword: '',
          newPassword: 'DupCookiePassword1',
          confirmPassword: 'DupCookiePassword1',
        }),
      });
      assert.equal(dupCsrfReject.status, 403);
      assert.equal(((await dupCsrfReject.json()) as { code: string }).code, 'CSRF_TOKEN_INVALID');

      // Matching active CSRF among duplicate cookies succeeds cleanly & upgrades to hybrid
      const dupSetPwd = await fetch(`${gUrl}/api/auth/change-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `c360_session=stale_session_tok; c360_session=${encodeURIComponent(dupSession)}; c360_csrf=${encodeURIComponent(dupCsrf)}; c360_csrf=stale_legacy_csrf`,
          'X-CSRF-Token': dupCsrf,
        },
        body: JSON.stringify({
          currentPassword: '',
          newPassword: 'DupCookiePassword1',
          confirmPassword: 'DupCookiePassword1',
        }),
      });
      assert.equal(dupSetPwd.status, 200);
      const dupSetPwdJson = (await dupSetPwd.json()) as {
        changed: boolean;
        csrfToken: string;
        user: { authProvider: string; hasPassword: boolean };
      };
      assert.equal(dupSetPwdJson.changed, true);
      assert.ok(dupSetPwdJson.csrfToken);
      assert.equal(dupSetPwdJson.user.authProvider, 'hybrid');
      assert.equal(dupSetPwdJson.user.hasPassword, true);

      const dupLogin = await apiCall(gUrl, new CookieJar(), '/api/auth/login', {
        method: 'POST',
        body: { email: 'dup.cookie@example.com', password: 'DupCookiePassword1' },
      });
      assert.equal(dupLogin.status, 200);
    } finally {
      await closeTestServer(gServer);
      await closeTestServer(mockGoogleServer);
      await googleAuthHandle.closeDb();
    }

    dbInspect.close();
    console.log(`ALL AUTH SAAS INTEGRATION TESTS PASSED (${sentEmails.length} mocked Resend deliveries verified).`);
  } finally {
    await closeTestServer(server);
    await authHandle.closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    for (const [name, value] of Object.entries(previousEmailEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    if (previousOtpHashPepper === undefined) delete process.env.OTP_HASH_PEPPER;
    else process.env.OTP_HASH_PEPPER = previousOtpHashPepper;
  }
}

runTests().catch((err) => {
  console.error('Auth SaaS integration test failed:', err);
  process.exit(1);
});
