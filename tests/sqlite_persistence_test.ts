import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import { registerAuthAndWorkspaceRoutes, resolveSqliteDbPath } from '../server/authService.ts';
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

function startMockGoogleServer(): Promise<{
  server: http.Server;
  baseUrl: string;
  setActiveProfile: (profile: { sub: string; email: string; email_verified: boolean; name: string }) => void;
}> {
  let activeProfile = {
    sub: 'google-sub-persist-admin-001',
    email: 'owner@example.com',
    email_verified: true,
    name: 'Workspace Owner',
  };

  const server = http.createServer((req, res) => {
    if (req.url === '/token' && req.method === 'POST') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ access_token: 'mock_access_token_123' }));
      return;
    }
    if (req.url === '/userinfo' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(activeProfile));
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });

  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind mock Google server'));
        return;
      }
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        setActiveProfile: (profile) => {
          activeProfile = profile;
        },
      });
    });
    server.on('error', reject);
  });
}

function bootAuthServer(dbPath: string, googleBaseUrl: string): Promise<{
  server: http.Server;
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  const sentEmails: Array<{ to: string[]; text: string }> = [];
  const handle = registerAuthAndWorkspaceRoutes(app, {
    dbPath,
    emailService: createResendEmailService({
      send: async (payload) => {
        sentEmails.push({ to: payload.to, text: payload.text });
        return { id: `msg_${sentEmails.length}` };
      },
    }),
    googleOAuth: {
      clientId: 'test-client-id',
      clientSecret: 'test-client-secret',
      authorizeUrl: `${googleBaseUrl}/auth`,
      tokenUrl: `${googleBaseUrl}/token`,
      userInfoUrl: `${googleBaseUrl}/userinfo`,
      redirectUri: 'http://127.0.0.1/auth/callback',
    },
  });

  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind test auth server'));
        return;
      }
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => {
              handle.closeDb();
              done();
            });
          }),
      });
    });
    server.on('error', reject);
  });
}

async function googleSignIn(baseUrl: string, jar: CookieJar): Promise<{ id: string; role: string; authProvider: string }> {
  const urlRes = await fetch(`${baseUrl}/api/auth/google/url?mode=signin&rememberMe=1&claimInitialAdmin=1&inIframe=1`);
  assert.equal(urlRes.status, 200);
  jar.ingest(urlRes);
  const { state, flowToken } = (await urlRes.json()) as { state: string; flowToken: string };

  const exRes = await fetch(`${baseUrl}/api/auth/google/exchange`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state, code: 'mock_code_abc', flowToken }),
  });
  assert.equal(exRes.status, 200);
  jar.ingest(exRes);
  const payload = (await exRes.json()) as { user: { id: string; role: string; authProvider: string } };
  return payload.user;
}

async function run(): Promise<void> {
  // Confirm default DB path is independent of process.cwd()
  const prevCwd = process.cwd();
  const prevEnvDb = process.env.CUSTOMER360_SQLITE_PATH;
  delete process.env.CUSTOMER360_SQLITE_PATH;
  const expectedDefault = resolveSqliteDbPath();
  process.chdir(os.tmpdir());
  assert.equal(resolveSqliteDbPath(), expectedDefault, 'Default SQLite path must stay anchored regardless of cwd');
  process.chdir(prevCwd);
  if (prevEnvDb !== undefined) process.env.CUSTOMER360_SQLITE_PATH = prevEnvDb;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c360_persist_test_'));
  const dbPath = path.join(tmpDir, 'auth_persist.db');
  const mockGoogle = await startMockGoogleServer();

  try {
    // --- Boot #1: Google-first Admin signup -> Set Initial Password -> Logout -> Email Login ---
    const srv1 = await bootAuthServer(dbPath, mockGoogle.baseUrl);
    const jar1 = new CookieJar();
    const gUser = await googleSignIn(srv1.baseUrl, jar1);
    assert.equal(gUser.role, 'admin');
    assert.equal(gUser.authProvider, 'google');

    const initialPwd = 'InitialPass123';
    const setPwdRes = await fetch(`${srv1.baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: jar1.header(),
        'X-CSRF-Token': jar1.get('c360_csrf')!,
      },
      body: JSON.stringify({ currentPassword: '', newPassword: initialPwd, confirmPassword: initialPwd }),
    });
    assert.equal(setPwdRes.status, 200);
    const setPwdJson = (await setPwdRes.json()) as { user: { id: string; authProvider: string; hasPassword: boolean } };
    assert.equal(setPwdJson.user.id, gUser.id);
    assert.equal(setPwdJson.user.authProvider, 'hybrid');
    assert.equal(setPwdJson.user.hasPassword, true);

    // Logout -> Email login succeeds
    const logoutRes = await fetch(`${srv1.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: jar1.header(),
        'X-CSRF-Token': jar1.get('c360_csrf')!,
      },
    });
    assert.equal(logoutRes.status, 200);

    const jarEmail1 = new CookieJar();
    const loginRes1 = await fetch(`${srv1.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@example.com', password: initialPwd }),
    });
    assert.equal(loginRes1.status, 200);
    jarEmail1.ingest(loginRes1);
    const loginJson1 = (await loginRes1.json()) as { user: { id: string; role: string; authProvider: string } };
    assert.equal(loginJson1.user.id, gUser.id);
    assert.equal(loginJson1.user.role, 'admin');
    assert.equal(loginJson1.user.authProvider, 'hybrid');

    // Create a second Analyst account via Google to verify RBAC survives restart
    mockGoogle.setActiveProfile({
      sub: 'google-sub-persist-analyst-002',
      email: 'analyst@example.com',
      email_verified: true,
      name: 'Workspace Analyst',
    });
    const analystJar = new CookieJar();
    const analystUser = await googleSignIn(srv1.baseUrl, analystJar);
    assert.equal(analystUser.role, 'analyst');

    // Graceful shutdown must flush WAL into main .db file
    await srv1.close();
    assert.ok(fs.statSync(dbPath).size > 4096, 'Main SQLite file must contain checkpointed user pages after shutdown');

    // Simulate environment preserving only main .db file (no stale -wal/-shm sidecars)
    const walPath = `${dbPath}-wal`;
    const shmPath = `${dbPath}-shm`;
    if (fs.existsSync(walPath)) fs.unlinkSync(walPath);
    if (fs.existsSync(shmPath)) fs.unlinkSync(shmPath);

    // Direct inspection confirms hybrid record + local hash survived in main .db file alone
    const rawCheck = new DatabaseSync(dbPath, { readOnly: true });
    const persistedRow = rawCheck
      .prepare("SELECT id, role, auth_provider, CASE WHEN password_hash = '!google-oauth-only' THEN 0 ELSE 1 END AS has_pwd FROM users WHERE id = ?")
      .get(gUser.id) as { id: string; role: string; auth_provider: string; has_pwd: number };
    assert.equal(persistedRow.id, gUser.id);
    assert.equal(persistedRow.role, 'admin');
    assert.equal(persistedRow.auth_provider, 'hybrid');
    assert.equal(persistedRow.has_pwd, 1);
    rawCheck.close();

    // --- Boot #2 (Restart): Email login, Google login, and RBAC all persist ---
    mockGoogle.setActiveProfile({
      sub: 'google-sub-persist-admin-001',
      email: 'owner@example.com',
      email_verified: true,
      name: 'Workspace Owner',
    });
    const srv2 = await bootAuthServer(dbPath, mockGoogle.baseUrl);
    const jarEmail2 = new CookieJar();
    const loginRes2 = await fetch(`${srv2.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@example.com', password: initialPwd }),
    });
    assert.equal(loginRes2.status, 200);
    jarEmail2.ingest(loginRes2);
    const loginJson2 = (await loginRes2.json()) as { user: { id: string; role: string } };
    assert.equal(loginJson2.user.id, gUser.id);
    assert.equal(loginJson2.user.role, 'admin');

    // Google login resolves to the exact same user ID
    const jarGoogle2 = new CookieJar();
    const gUser2 = await googleSignIn(srv2.baseUrl, jarGoogle2);
    assert.equal(gUser2.id, gUser.id);
    assert.equal(gUser2.role, 'admin');
    assert.equal(gUser2.authProvider, 'hybrid');

    // Admin RBAC works; Analyst RBAC denied
    const adminListOk = await fetch(`${srv2.baseUrl}/api/admin/users`, {
      headers: { Cookie: jarEmail2.header() },
    });
    assert.equal(adminListOk.status, 200);

    const analystListDenied = await fetch(`${srv2.baseUrl}/api/admin/users`, {
      headers: { Cookie: analystJar.header() },
    });
    assert.equal(analystListDenied.status, 403);

    // Change password -> restart again
    const updatedPwd = 'UpdatedPass456';
    const changeRes = await fetch(`${srv2.baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: jarEmail2.header(),
        'X-CSRF-Token': jarEmail2.get('c360_csrf')!,
      },
      body: JSON.stringify({ currentPassword: initialPwd, newPassword: updatedPwd, confirmPassword: updatedPwd }),
    });
    assert.equal(changeRes.status, 200);
    await srv2.close();

    // --- Boot #3 (Second restart after password change) ---
    const srv3 = await bootAuthServer(dbPath, mockGoogle.baseUrl);
    const oldPwdFail = await fetch(`${srv3.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@example.com', password: initialPwd }),
    });
    assert.equal(oldPwdFail.status, 401);

    const newPwdOk = await fetch(`${srv3.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@example.com', password: updatedPwd }),
    });
    assert.equal(newPwdOk.status, 200);
    const newPwdJson = (await newPwdOk.json()) as { user: { id: string; role: string; authProvider: string } };
    assert.equal(newPwdJson.user.id, gUser.id);
    assert.equal(newPwdJson.user.role, 'admin');
    assert.equal(newPwdJson.user.authProvider, 'hybrid');

    await srv3.close();
    console.log('ALL SQLITE PERSISTENCE, WAL CHECKPOINT, RESTART & HYBRID AUTH TESTS PASSED.');
  } finally {
    await new Promise<void>((done) => mockGoogle.server.close(() => done()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('SQLite persistence test failed:', err);
  process.exit(1);
});
