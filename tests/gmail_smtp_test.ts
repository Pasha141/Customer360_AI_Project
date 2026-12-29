import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {
  createGmailEmailService,
  createEmailService,
  getEmailConfigurationDiagnostics,
  type GmailSmtpTransportOptions,
} from '../server/emailService.ts';
import { registerAuthAndWorkspaceRoutes } from '../server/authService.ts';

const GMAIL_USER = 'customer360.smtp.test@gmail.com';
const GMAIL_APP_PASSWORD = 'fake-app-password-for-tests';
const OTP_HASH_PEPPER = 'test-pepper-with-at-least-32-bytes-000000';
const TEMPLATE = { subject: 'Test message', html: '<p>Test</p>', text: 'Test' };

function configureGmail(overrides: Record<string, string | undefined> = {}): void {
  process.env.EMAIL_PROVIDER = 'gmail';
  process.env.GMAIL_USER = GMAIL_USER;
  process.env.GMAIL_APP_PASSWORD = GMAIL_APP_PASSWORD;
  process.env.EMAIL_FROM = `Customer360 AI <${GMAIL_USER}>`;
  delete process.env.GMAIL_SMTP_PORT;
  delete process.env.GMAIL_SMTP_TIMEOUT_MS;
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function extractOtp(text: string): string {
  const match = /\b(\d{6})\b/.exec(text);
  assert.ok(match, 'Mocked email should contain the generated OTP');
  return match[1];
}

async function runTests(): Promise<void> {
  const envNames = [
    'EMAIL_PROVIDER',
    'EMAIL_FROM',
    'GMAIL_USER',
    'GMAIL_APP_PASSWORD',
    'GMAIL_SMTP_PORT',
    'GMAIL_SMTP_TIMEOUT_MS',
    'OTP_HASH_PEPPER',
    'APP_URL',
  ];
  const previousEnv = Object.fromEntries(envNames.map((key) => [key, process.env[key]]));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c360_gmail_smtp_test_'));

  try {
    // Required settings fail closed and expose no credential values.
    configureGmail({ GMAIL_USER: undefined });
    assert.equal(createEmailService().isConfigured(), false);
    assert.match(createEmailService().getConfigError() ?? '', /GMAIL_USER/);

    configureGmail({ GMAIL_APP_PASSWORD: undefined });
    assert.equal(createEmailService().isConfigured(), false);
    assert.match(createEmailService().getConfigError() ?? '', /GMAIL_APP_PASSWORD/);

    configureGmail({ EMAIL_FROM: 'not a valid sender' });
    assert.equal(createEmailService().isConfigured(), false);
    assert.match(createEmailService().getConfigError() ?? '', /EMAIL_FROM/);

    configureGmail({ EMAIL_FROM: 'different-account@gmail.com' });
    assert.equal(createEmailService().isConfigured(), false, 'Unverified Gmail aliases are rejected');

    // Configuration is validated without constructing a live transport.
    configureGmail();
    let createdTransport = false;
    const lazyService = createEmailService({
      gmailTransportFactory: () => {
        createdTransport = true;
        return {
          sendMail: async () => ({
            messageId: 'mock-id',
            accepted: ['recipient@example.com'],
          }),
        };
      },
    });
    assert.equal(lazyService.isConfigured(), true);
    assert.equal(createdTransport, false, 'SMTP transport initialization must be lazy');

    // Default 465 uses implicit TLS; configured 587 requires STARTTLS.
    const smtpOptionsSeen: GmailSmtpTransportOptions[] = [];
    const sentMessages: Array<{ from: string; to: string[]; text: string }> = [];
    const service = createGmailEmailService((options) => {
      smtpOptionsSeen.push(options);
      return {
        sendMail: async (message) => {
          sentMessages.push(message);
          return {
            messageId: 'mock-gmail-message-id',
            accepted: message.to,
          };
        },
        verify: async () => true,
      };
    });
    const delivery = await service.sendTemplate(
      'registered-user@example.com',
      TEMPLATE,
      'registration_otp'
    );
    assert.equal(delivery.delivered, true);
    assert.equal(delivery.messageId, 'mock-gmail-message-id');
    assert.equal(smtpOptionsSeen[0].host, 'smtp.gmail.com');
    assert.equal(smtpOptionsSeen[0].port, 465);
    assert.equal(smtpOptionsSeen[0].secure, true);
    assert.equal(smtpOptionsSeen[0].connectionTimeout, 20000);
    assert.equal(smtpOptionsSeen[0].greetingTimeout, 20000);
    assert.equal(smtpOptionsSeen[0].socketTimeout, 20000);
    assert.equal(smtpOptionsSeen[0].auth.pass, GMAIL_APP_PASSWORD);
    assert.deepEqual(sentMessages[0].to, ['registered-user@example.com']);
    assert.equal((await service.verifyConnection()).verified, true);

    const unacceptedService = createGmailEmailService(() => ({
      sendMail: async () => ({ messageId: 'not-accepted' }),
    }));
    const unaccepted = await unacceptedService.sendTemplate('recipient@example.com', TEMPLATE);
    assert.equal(unaccepted.delivered, false, 'A message ID without SMTP acceptance is not delivery');

    configureGmail({ GMAIL_SMTP_PORT: '587', GMAIL_SMTP_TIMEOUT_MS: '9000' });
    const startTlsService = createEmailService({
      gmailTransportFactory: (options) => {
        smtpOptionsSeen.push(options);
        return {
          sendMail: async () => ({
            messageId: 'mock-starttls-id',
            accepted: ['recipient@example.com'],
          }),
        };
      },
    });
    await startTlsService.sendTemplate('recipient@example.com', TEMPLATE);
    assert.equal(smtpOptionsSeen[1].port, 587);
    assert.equal(smtpOptionsSeen[1].secure, false);
    assert.equal(smtpOptionsSeen[1].requireTLS, true);
    assert.equal(smtpOptionsSeen[1].socketTimeout, 9000);

    // Configuration diagnostics reveal only booleans and the selected port.
    const diagnostics = getEmailConfigurationDiagnostics({ environment: 'test' });
    assert.equal(diagnostics.provider, 'gmail');
    assert.equal(diagnostics.gmailUsernameConfigured, true);
    assert.equal(diagnostics.gmailAppPasswordConfigured, true);
    assert.equal(diagnostics.smtpPort, 587);
    assert.equal(diagnostics.configurationValid, true);
    assert.ok(!JSON.stringify(diagnostics).includes(GMAIL_USER));
    assert.ok(!JSON.stringify(diagnostics).includes(GMAIL_APP_PASSWORD));

    // SMTP authentication and timeout details are reduced to safe categories.
    configureGmail();
    const logLines: unknown[][] = [];
    const originalConsoleError = console.error;
    console.error = (...args: unknown[]) => logLines.push(args);
    try {
      const authFailureService = createEmailService({
        gmailTransportFactory: () => ({
          sendMail: async () => {
            throw Object.assign(
              new Error(`Authentication failed for ${GMAIL_USER}; ${GMAIL_APP_PASSWORD}; OTP 123456`),
              { code: 'EAUTH', responseCode: 535 }
            );
          },
        }),
      });
      const authFailure = await authFailureService.sendTemplate('recipient@example.com', TEMPLATE);
      assert.equal(authFailure.delivered, false);
      assert.equal(authFailure.code, 'EMAIL_DELIVERY_FAILED');
      assert.equal(authFailure.error, 'Unable to send email right now. Please try again later.');

      const timeoutService = createEmailService({
        gmailTransportFactory: () => ({
          sendMail: async () => {
            throw Object.assign(new Error(`Timeout ${GMAIL_APP_PASSWORD} OTP 123456`), {
              code: 'ETIMEDOUT',
            });
          },
        }),
      });
      const timeout = await timeoutService.sendTemplate('recipient@example.com', TEMPLATE);
      assert.equal(timeout.delivered, false);
      assert.equal(timeout.code, 'EMAIL_DELIVERY_FAILED');
    } finally {
      console.error = originalConsoleError;
    }
    const serializedLogs = JSON.stringify(logLines);
    assert.ok(serializedLogs.includes('authentication'));
    assert.ok(serializedLogs.includes('timeout'));
    assert.ok(!serializedLogs.includes(GMAIL_APP_PASSWORD));
    assert.ok(!serializedLogs.includes('123456'));
    assert.ok(!serializedLogs.includes(GMAIL_USER));

    // Explicit Gmail selection never invokes an injected Resend sender.
    let resendCalled = false;
    let gmailCalled = false;
    const noFallbackService = createEmailService({
      resendSender: {
        send: async () => {
          resendCalled = true;
          return { id: 'should-not-send' };
        },
      },
      gmailTransportFactory: () => ({
        sendMail: async () => {
          gmailCalled = true;
          throw Object.assign(new Error('SMTP rejected credentials'), { code: 'EAUTH' });
        },
      }),
    });
    const noFallback = await noFallbackService.sendTemplate('recipient@example.com', TEMPLATE);
    assert.equal(noFallback.delivered, false);
    assert.equal(gmailCalled, true);
    assert.equal(resendCalled, false);

    // Exercise registration and password-reset OTP routes through the injected mock SMTP transport.
    configureGmail();
    process.env.OTP_HASH_PEPPER = OTP_HASH_PEPPER;
    const emailMessages: Array<{ text: string; subject: string }> = [];
    const gmailService = createEmailService({
      gmailTransportFactory: () => ({
        sendMail: async (message) => {
          if (failNextAuthDelivery) {
            failNextAuthDelivery = false;
            throw Object.assign(new Error('SMTP authentication rejected'), { code: 'EAUTH' });
          }
          emailMessages.push({ text: message.text, subject: message.subject });
          return {
            messageId: `mock-auth-${emailMessages.length}`,
            accepted: message.to,
          };
        },
      }),
    });
    const app = express();
    app.use(express.json());
    const auth = registerAuthAndWorkspaceRoutes(app, {
      driver: 'sqlite',
      dbPath: path.join(tmpDir, 'auth.db'),
      emailService: gmailService,
    });
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve, reject) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
      listening.on('error', reject);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const baseUrl = `http://127.0.0.1:${address.port}`;

    let failNextAuthDelivery = false;
    const originalConsoleInfo = console.info;
    const originalConsoleErrorForFlow = console.error;
    const flowLogs: unknown[][] = [];
    console.info = (...args: unknown[]) => flowLogs.push(args);
    console.error = (...args: unknown[]) => flowLogs.push(args);
    try {
      const registrationResponse = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'SMTP Test User',
          email: 'smtp-test-user@example.com',
          password: 'StrongPassword1',
          confirmPassword: 'StrongPassword1',
          termsAccepted: true,
        }),
      });
      assert.equal(registrationResponse.status, 201);
      const registrationBody = await registrationResponse.json();
      assert.equal(emailMessages.length, 1);
      const registrationOtp = extractOtp(emailMessages[0].text);
      assert.ok(!JSON.stringify(registrationBody).includes(registrationOtp));

      const verificationResponse = await fetch(`${baseUrl}/api/auth/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'smtp-test-user@example.com', otp: registrationOtp }),
      });
      assert.equal(verificationResponse.status, 200);

      const resetResponse = await fetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'smtp-test-user@example.com' }),
      });
      assert.equal(resetResponse.status, 200);
      const resetBody = await resetResponse.json();
      assert.equal(emailMessages.length, 2);
      assert.match(emailMessages[1].subject, /password reset code/i);
      const resetOtp = extractOtp(emailMessages[1].text);
      assert.ok(!JSON.stringify(resetBody).includes(resetOtp));

      const resetVerificationResponse = await fetch(`${baseUrl}/api/auth/verify-reset-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'smtp-test-user@example.com', otp: resetOtp }),
      });
      assert.equal(resetVerificationResponse.status, 200);

      const failedRegistrationBody = {
        fullName: 'SMTP Retry User',
        email: 'smtp-retry-user@example.com',
        password: 'StrongPassword1',
        confirmPassword: 'StrongPassword1',
        termsAccepted: true,
      };
      failNextAuthDelivery = true;
      const failedRegistrationResponse = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(failedRegistrationBody),
      });
      assert.equal(failedRegistrationResponse.status, 502);
      const failedRegistrationJson = await failedRegistrationResponse.json();
      assert.equal(failedRegistrationJson.code, 'EMAIL_DELIVERY_FAILED');
      assert.ok(!JSON.stringify(failedRegistrationJson).includes(GMAIL_APP_PASSWORD));

      const retryRegistrationResponse = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(failedRegistrationBody),
      });
      assert.equal(retryRegistrationResponse.status, 201, 'Failed email delivery must not orphan a user');
      const allFlowLogs = JSON.stringify(flowLogs);
      assert.ok(!allFlowLogs.includes(registrationOtp));
      assert.ok(!allFlowLogs.includes(resetOtp));
      assert.ok(!allFlowLogs.includes(GMAIL_APP_PASSWORD));
    } finally {
      console.info = originalConsoleInfo;
      console.error = originalConsoleErrorForFlow;
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      await auth.closeDb();
    }
  } finally {
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log('ALL gmail_smtp_test checks passed.');
}

runTests().catch((error) => {
  console.error('gmail_smtp_test FAILED:', error);
  process.exit(1);
});
