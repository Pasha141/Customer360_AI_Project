import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PERSISTENT_AUTH_TABLES,
  checkAuthDbHealth,
  getAuthDbDriver,
  getMysqlPool,
  inspectMysqlConfig,
  splitSqlStatements,
} from '../server/mysqlAuthAdapter.ts';

function withEnv(vars: Record<string, string | undefined>, fn: () => void | Promise<void>) {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(vars)) {
    saved[key] = process.env[key];
    if (vars[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = vars[key];
    }
  }
  const restore = () => {
    for (const key of Object.keys(vars)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  };
  try {
    const result = fn();
    if (result && typeof (result as Promise<void>).then === 'function') {
      return (result as Promise<void>).finally(restore);
    }
    restore();
    return result;
  } catch (err) {
    restore();
    throw err;
  }
}

async function run() {
  // 1. Verify persistent auth tables constant strictly lists the 4 required tables
  assert.deepEqual(
    [...PERSISTENT_AUTH_TABLES],
    ['users', 'auth_sessions', 'verification_tokens', 'otp_verifications'],
    'PERSISTENT_AUTH_TABLES must strictly match the 4 auth tables'
  );

  // 2. Verify SQL migration file creates strictly schema_migrations + the 4 auth tables
  const migrationPath = path.resolve(process.cwd(), 'database', 'migrations', '001_init_mysql_auth.sql');
  assert.ok(fs.existsSync(migrationPath), '001_init_mysql_auth.sql must exist');
  const sqlText = fs.readFileSync(migrationPath, 'utf8');
  const statements = splitSqlStatements(sqlText);
  assert.ok(statements.length >= 4, 'Migration should produce at least 4 CREATE TABLE statements');

  const createdTables = statements
    .map((s) => /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+`?([a-zA-Z0-9_]+)`?/i.exec(s)?.[1])
    .filter((t): t is string => Boolean(t));

  const allowedTables = new Set(['schema_migrations', ...PERSISTENT_AUTH_TABLES]);
  for (const tbl of createdTables) {
    assert.ok(allowedTables.has(tbl), `Unexpected table in MySQL auth migration: ${tbl}`);
  }
  for (const requiredTbl of PERSISTENT_AUTH_TABLES) {
    assert.ok(createdTables.includes(requiredTbl), `Missing required auth table in migration: ${requiredTbl}`);
  }

  const otpHashMigrationPath = path.resolve(
    process.cwd(),
    'database',
    'migrations',
    '002_expand_otp_hash.sql'
  );
  assert.ok(fs.existsSync(otpHashMigrationPath), '002_expand_otp_hash.sql must exist');
  assert.deepEqual(
    splitSqlStatements(fs.readFileSync(otpHashMigrationPath, 'utf8').replace(/\r\n/g, '\n')),
    [
      'ALTER TABLE otp_verifications\n  MODIFY COLUMN otp_hash CHAR(97) COLLATE utf8mb4_unicode_ci NOT NULL',
    ],
    'OTP hash migration must only expand otp_hash and preserve its collation and nullability'
  );

  // 3. Verify splitSqlStatements strips SQL comments cleanly
  const sampleSplit = splitSqlStatements('-- leading comment\nSELECT 1; -- inline comment\nSELECT 2;\n');
  assert.deepEqual(sampleSplit, ['SELECT 1', 'SELECT 2']);

  // 4. Verify missing MySQL credentials fail closed (NO silent fallback to SQLite)
  await withEnv(
    {
      AUTH_DB_DRIVER: 'mysql',
      MYSQL_HOST: undefined,
      MYSQL_USER: undefined,
      MYSQL_PASSWORD: undefined,
      MYSQL_DATABASE: undefined,
      MYSQL_URL: undefined,
    },
    async () => {
      assert.equal(getAuthDbDriver(), 'mysql');
      const cfg = inspectMysqlConfig();
      assert.equal(cfg.driver, 'mysql');
      assert.equal(cfg.mysqlConfigured, false);
      assert.deepEqual(cfg.missingVars, ['MYSQL_HOST', 'MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_DATABASE']);

      assert.throws(() => getMysqlPool(), /Refusing to silently fall back/i);

      const health = await checkAuthDbHealth();
      assert.equal(health.driver, 'mysql');
      assert.equal(health.configured, false);
      assert.equal(health.healthy, false);
      assert.ok(health.message.includes('MYSQL_HOST'));
    }
  );

  // 5. Verify default sqlite driver health check stays clean and leak-free
  await withEnv(
    {
      AUTH_DB_DRIVER: 'sqlite',
      MYSQL_HOST: undefined,
      MYSQL_URL: undefined,
    },
    async () => {
      assert.equal(getAuthDbDriver(), 'sqlite');
      const health = await checkAuthDbHealth();
      assert.equal(health.driver, 'sqlite');
      assert.equal(health.healthy, true);
      assert.equal(health.configured, true);
      const serialized = JSON.stringify(health);
      assert.ok(!serialized.includes('password'), 'Health payload must not leak credential fields');
    }
  );

  console.log('ALL mysql_adapter_test checks passed (5/5).');
}

run().catch((err) => {
  console.error('mysql_adapter_test FAILED:', err);
  process.exit(1);
});
