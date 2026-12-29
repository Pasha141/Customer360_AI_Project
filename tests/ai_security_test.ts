import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import { registerAiRoutes } from '../server/aiRoutes.ts';
import { registerAuthAndWorkspaceRoutes } from '../server/authService.ts';
import { createResendEmailService } from '../server/emailService.ts';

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

function startTestServer(
  app: express.Express
): Promise<{ server: ReturnType<express.Express['listen']>; baseUrl: string }> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind test server'));
        return;
      }
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
    server.on('error', reject);
  });
}

async function run(): Promise<void> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c360_ai_sec_test_'));
  const dbPath = path.join(tmpDir, 'test_ai_sec.db');
  const sentEmails: Array<{ to: string[]; text: string }> = [];
  let aiCallCount = 0;
  let lastPrompt = '';

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  const { requireAuth, closeDb } = registerAuthAndWorkspaceRoutes(app, {
    dbPath,
    emailService: createResendEmailService({
      send: async (payload) => {
        sentEmails.push({ to: payload.to, text: payload.text });
        return { id: `msg_${sentEmails.length}` };
      },
    }),
  });

  registerAiRoutes(app, requireAuth, {
    rateWindowMs: 60_000,
    rateMaxRequests: 4,
    generateText: async (prompt: string) => {
      aiCallCount += 1;
      lastPrompt = prompt;
      if (prompt.includes('9 structured findings')) {
        return JSON.stringify([
          {
            areaNumber: 1,
            whatHappened: 'Revenue grew.',
            aiInterpretation: 'Positive trend.',
            recommendedActions: ['Scale winners', 'Monitor churn'],
          },
        ]);
      }
      if (prompt.includes('Marketing Strategist')) {
        return JSON.stringify({
          channelMix: 'Email + WhatsApp',
          offerDesign: '10% bundle credit',
          timingCadence: 'Day 7 follow-up',
          rationale: 'Matches segment behavior.',
          actionPlan: ['Build list', 'Send wave 1', 'Measure lift'],
        });
      }
      if (prompt.includes('Commercial Diagnostician')) {
        return JSON.stringify({
          executiveSummary: 'Data health is strong.',
          aiHypotheses: ['Seasonal dip'],
          aiRecommendations: ['Fix capture gaps'],
        });
      }
      return 'Verified summary from isolated test stub.';
    },
  });

  const { server, baseUrl } = await startTestServer(app);
  const db = new DatabaseSync(dbPath);

  let testError: unknown;
  try {
    // 1. Unauthenticated requests to every /api/ai/* endpoint must return 401 and never invoke AI
    const aiEndpoints: Array<{ path: string; body: Record<string, unknown> }> = [
      { path: '/api/ai/insights', body: { question: 'What drove revenue?' } },
      { path: '/api/ai/analyst', body: { analyticsContext: { totalNetRevenue: 1000 } } },
      { path: '/api/ai/strategy', body: { segmentContext: { segmentName: 'Champions' } } },
      { path: '/api/ai/diagnostics', body: { diagnosticSummary: { healthScore: 90 } } },
      { path: '/api/ai/unknown-subpath', body: {} },
    ];

    for (const ep of aiEndpoints) {
      const res = await fetch(`${baseUrl}${ep.path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ep.body),
      });
      assert.equal(res.status, 401, `Expected 401 for unauthenticated ${ep.path}`);
      const json = (await res.json()) as { code?: string };
      assert.equal(json.code, 'UNAUTHORIZED');
    }
    assert.equal(aiCallCount, 0, 'Unauthenticated callers must never trigger AI generation');

    // Forged session cookie without CSRF must be rejected (403 CSRF_TOKEN_INVALID) and never invoke AI
    const badCookieNoCsrfRes = await fetch(`${baseUrl}/api/ai/insights`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: 'c360_session=forged_invalid_token_value',
      },
      body: JSON.stringify({ question: 'Hello' }),
    });
    assert.equal(badCookieNoCsrfRes.status, 403);
    assert.equal(((await badCookieNoCsrfRes.json()) as { code?: string }).code, 'CSRF_TOKEN_INVALID');
    assert.equal(aiCallCount, 0);

    // Forged session cookie WITH matching CSRF must return 401 SESSION_INVALID
    const badCookieWithCsrfRes = await fetch(`${baseUrl}/api/ai/insights`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: 'c360_session=forged_invalid_token_value; c360_csrf=dummy_csrf_token',
        'X-CSRF-Token': 'dummy_csrf_token',
      },
      body: JSON.stringify({ question: 'Hello' }),
    });
    assert.equal(badCookieWithCsrfRes.status, 401);
    assert.equal(((await badCookieWithCsrfRes.json()) as { code?: string }).code, 'SESSION_INVALID');
    assert.equal(aiCallCount, 0);

    // Forged Bearer token must also return 401 SESSION_INVALID
    const badBearerRes = await fetch(`${baseUrl}/api/ai/insights`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer forged.bearer.token',
      },
      body: JSON.stringify({ question: 'Hello' }),
    });
    assert.equal(badBearerRes.status, 401);
    assert.equal(((await badBearerRes.json()) as { code?: string }).code, 'SESSION_INVALID');
    assert.equal(aiCallCount, 0);

    // Register & verify an Analyst user
    const analystJar = new CookieJar();
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'AI Test Analyst',
        email: 'aianalyst@example.com',
        password: 'StrongPassword1',
        confirmPassword: 'StrongPassword1',
        termsAccepted: true,
        claimInitialAdmin: false,
      }),
    });
    assert.equal(regRes.status, 201);
    const otpMatch = /\b(\d{6})\b/.exec(sentEmails[sentEmails.length - 1].text);
    assert.ok(otpMatch);

    const verifyRes = await fetch(`${baseUrl}/api/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'aianalyst@example.com', otp: otpMatch[1] }),
    });
    assert.equal(verifyRes.status, 200);
    analystJar.ingest(verifyRes);
    const csrf = analystJar.get('c360_csrf');
    assert.ok(analystJar.get('c360_session') && csrf);

    // Confirm spoofed X-Forwarded-For does NOT override req.ip stored in auth_sessions
    const loginJar = new CookieJar();
    const loginWithSpoof = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '7.7.7.7, 203.0.113.99',
      },
      body: JSON.stringify({ email: 'aianalyst@example.com', password: 'StrongPassword1' }),
    });
    assert.equal(loginWithSpoof.status, 200);
    loginJar.ingest(loginWithSpoof);
    const storedIp = db
      .prepare('SELECT ip_address FROM auth_sessions ORDER BY rowid DESC LIMIT 1')
      .get() as { ip_address: string };
    assert.equal(storedIp.ip_address, '203.0.113.99', 'getClientIp must ignore spoofed leftmost X-Forwarded-For');

    // 2. Authenticated cookie request WITHOUT CSRF token must fail closed (403)
    const noCsrfRes = await fetch(`${baseUrl}/api/ai/insights`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: analystJar.header(),
      },
      body: JSON.stringify({ question: 'Check CSRF' }),
    });
    assert.equal(noCsrfRes.status, 403);
    assert.equal(((await noCsrfRes.json()) as { code?: string }).code, 'CSRF_TOKEN_INVALID');
    assert.equal(aiCallCount, 0);

    // 3. Authenticated Analyst can access ALL 4 AI endpoints, with PII scrubbing preserved
    const authedHeaders = (xff: string) => ({
      'Content-Type': 'application/json',
      Cookie: analystJar.header(),
      'X-CSRF-Token': csrf!,
      'X-Forwarded-For': xff,
    });

    const r1 = await fetch(`${baseUrl}/api/ai/insights`, {
      method: 'POST',
      headers: authedHeaders('1.1.1.1, 203.0.113.50'),
      body: JSON.stringify({
        question: 'Email test@secret.com or call +91 98765 43210 for CUST-9999',
        analyticsContext: {
          customerId: 'SECRET_CUST_ID',
          rawRows: [{ secret: true }],
          totalNetRevenue: 42000,
        },
      }),
    });
    assert.equal(r1.status, 200);
    assert.ok(!lastPrompt.includes('test@secret.com'), 'Email PII must be scrubbed');
    assert.ok(!lastPrompt.includes('98765'), 'Phone PII must be scrubbed');
    assert.ok(!lastPrompt.includes('CUST-9999'), 'Customer ID string must be scrubbed');
    assert.ok(!lastPrompt.includes('SECRET_CUST_ID'), 'customerId key must be stripped');
    assert.ok(!lastPrompt.includes('"rawRows"'), 'rawRows key must be stripped');

    const r2 = await fetch(`${baseUrl}/api/ai/analyst`, {
      method: 'POST',
      headers: authedHeaders('2.2.2.2, 203.0.113.50'),
      body: JSON.stringify({ analyticsContext: { totalNetRevenue: 42000 } }),
    });
    assert.equal(r2.status, 200);
    assert.ok(Array.isArray(((await r2.json()) as { findings?: unknown[] }).findings));

    const r3 = await fetch(`${baseUrl}/api/ai/strategy`, {
      method: 'POST',
      headers: authedHeaders('3.3.3.3, 203.0.113.50'),
      body: JSON.stringify({ segmentContext: { segmentName: 'Champions' } }),
    });
    assert.equal(r3.status, 200);
    assert.ok(((await r3.json()) as { strategy?: unknown }).strategy);

    const r4 = await fetch(`${baseUrl}/api/ai/diagnostics`, {
      method: 'POST',
      headers: authedHeaders('4.4.4.4, 203.0.113.50'),
      body: JSON.stringify({ diagnosticSummary: { healthScore: 95 } }),
    });
    assert.equal(r4.status, 200);
    assert.ok(((await r4.json()) as { enrichment?: unknown }).enrichment);
    assert.equal(aiCallCount, 4);

    // 4. Spoofed leftmost X-Forwarded-For MUST NOT bypass AI rate limit (all 4 hit 203.0.113.50 bucket)
    const r5Blocked = await fetch(`${baseUrl}/api/ai/insights`, {
      method: 'POST',
      headers: authedHeaders('5.5.5.5, 203.0.113.50'),
      body: JSON.stringify({ question: 'Attempt bypass via spoofed XFF' }),
    });
    assert.equal(r5Blocked.status, 429, 'Spoofed leftmost X-Forwarded-For must NOT bypass AI rate limit');
    assert.equal(((await r5Blocked.json()) as { code?: string }).code, 'RATE_LIMITED');
    assert.equal(aiCallCount, 4, 'Rate-limited request must not invoke Gemini');

    // A genuinely different proxy-resolved client IP still succeeds
    const rOtherIp = await fetch(`${baseUrl}/api/ai/insights`, {
      method: 'POST',
      headers: authedHeaders('6.6.6.6, 198.51.100.77'),
      body: JSON.stringify({ question: 'Different client IP should pass' }),
    });
    assert.equal(rOtherIp.status, 200);
    assert.equal(aiCallCount, 5);

    // 5. RBAC preserved: Analyst still blocked from /api/admin/users
    const adminDenied = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { Cookie: analystJar.header() },
    });
    assert.equal(adminDenied.status, 403);
    assert.equal(((await adminDenied.json()) as { code?: string }).code, 'FORBIDDEN_ADMIN');

    // 6. Spoofed leftmost X-Forwarded-For MUST NOT bypass Auth login rate limit
    for (let i = 1; i <= 8; i++) {
      const fail = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': `10.10.10.${i}, 203.0.113.88`,
        },
        body: JSON.stringify({ email: 'nonexistent@example.com', password: 'WrongPassword1' }),
      });
      assert.equal(fail.status, 401);
    }
    const ninthSpoofed = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '10.10.10.99, 203.0.113.88',
      },
      body: JSON.stringify({ email: 'nonexistent@example.com', password: 'WrongPassword1' }),
    });
    assert.equal(ninthSpoofed.status, 429, 'Spoofed leftmost X-Forwarded-For must NOT bypass login rate limit');
    assert.equal(((await ninthSpoofed.json()) as { code?: string }).code, 'RATE_LIMITED');

    // 7. Deactivated account is blocked from /api/ai/* immediately
    db.prepare("UPDATE users SET is_active = 0 WHERE email = 'aianalyst@example.com'").run();
    const deactivatedAi = await fetch(`${baseUrl}/api/ai/insights`, {
      method: 'POST',
      headers: authedHeaders('8.8.8.8, 198.51.100.22'),
      body: JSON.stringify({ question: 'Deactivated access check' }),
    });
    assert.equal(deactivatedAi.status, 403);
    assert.equal(((await deactivatedAi.json()) as { code?: string }).code, 'ACCOUNT_DEACTIVATED');
    assert.equal(aiCallCount, 5);

    console.log('ALL AI SECURITY, CSRF, RBAC, PII & XFF SPOOFING TESTS PASSED.');
  } catch (error) {
    testError = error;
    throw error;
  } finally {
    const cleanupErrors: unknown[] = [];
    try {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    } catch (error) {
      cleanupErrors.push(error);
    }
    try {
      db.close();
    } catch (error) {
      cleanupErrors.push(error);
    }
    try {
      await closeDb();
    } catch (error) {
      cleanupErrors.push(error);
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (error) {
      cleanupErrors.push(error);
    }
    if (cleanupErrors.length > 0) {
      if (testError !== undefined) {
        console.error('[AI security test] Cleanup also failed:', cleanupErrors);
      } else {
        throw new AggregateError(cleanupErrors, 'AI security test cleanup failed.');
      }
    }
  }
}

run().catch((err) => {
  console.error('AI security test failed:', err);
  process.exit(1);
});
