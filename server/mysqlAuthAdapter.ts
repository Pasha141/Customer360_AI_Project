import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql, { type Pool, type PoolOptions, type RowDataPacket } from 'mysql2/promise';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type AuthDbDriver = 'sqlite' | 'mysql';

export interface MysqlConfigSummary {
  driver: AuthDbDriver;
  mysqlConfigured: boolean;
  missingVars: string[];
  sslEnabled: boolean;
}

export interface AuthDbHealthStatus {
  driver: AuthDbDriver;
  configured: boolean;
  healthy: boolean;
  migrationVersion: string | null;
  message: string;
}

export const PERSISTENT_AUTH_TABLES = [
  'users',
  'auth_sessions',
  'verification_tokens',
  'otp_verifications',
] as const;

export function getAuthDbDriver(): AuthDbDriver {
  const raw = (process.env.AUTH_DB_DRIVER ?? '').trim().toLowerCase();
  if (raw === 'mysql') return 'mysql';
  if (raw === 'sqlite') return 'sqlite';
  // If MYSQL_HOST or MYSQL_URL is explicitly supplied without AUTH_DB_DRIVER, prefer MySQL.
  if ((process.env.MYSQL_HOST ?? '').trim() || (process.env.MYSQL_URL ?? '').trim()) {
    return 'mysql';
  }
  return 'sqlite';
}

export function inspectMysqlConfig(): MysqlConfigSummary {
  const driver = getAuthDbDriver();
  const hasUrl = Boolean((process.env.MYSQL_URL ?? '').trim());
  const required = ['MYSQL_HOST', 'MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_DATABASE'];
  const missingVars = hasUrl
    ? []
    : required.filter((name) => !(process.env[name] ?? '').trim());

  const sslRaw = (process.env.MYSQL_SSL ?? '').trim().toLowerCase();
  const sslEnabled = sslRaw === 'true' || sslRaw === '1' || sslRaw === 'required' || Boolean((process.env.MYSQL_SSL_CA ?? '').trim());

  return {
    driver,
    mysqlConfigured: missingVars.length === 0,
    missingVars,
    sslEnabled,
  };
}

function buildPoolOptions(): PoolOptions {
  const summary = inspectMysqlConfig();
  if (!summary.mysqlConfigured) {
    throw new Error(
      `MySQL authentication database is selected, but required environment variables are missing: ${summary.missingVars.join(', ')}. Refusing to silently fall back to ephemeral SQLite.`
    );
  }

  const sslCa = (process.env.MYSQL_SSL_CA ?? '').trim();
  const sslOptions = summary.sslEnabled
    ? {
        rejectUnauthorized: (process.env.MYSQL_SSL_REJECT_UNAUTHORIZED ?? 'true').trim().toLowerCase() !== 'false',
        ...(sslCa ? { ca: fs.existsSync(sslCa) ? fs.readFileSync(sslCa, 'utf8') : sslCa } : {}),
      }
    : undefined;

  const limitRaw = Number(process.env.MYSQL_POOL_LIMIT ?? '10');
  const connectionLimit = Number.isFinite(limitRaw) && limitRaw >= 1 && limitRaw <= 50 ? Math.floor(limitRaw) : 10;

  const rawUrl = (process.env.MYSQL_URL ?? '').trim();
  if (rawUrl) {
    return {
      uri: rawUrl,
      waitForConnections: true,
      connectionLimit,
      queueLimit: 0,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000,
      multipleStatements: false,
      ...(sslOptions ? { ssl: sslOptions } : {}),
    };
  }

  const portRaw = Number(process.env.MYSQL_PORT ?? '3306');
  const port = Number.isFinite(portRaw) && portRaw > 0 && portRaw <= 65535 ? Math.floor(portRaw) : 3306;

  return {
    host: (process.env.MYSQL_HOST ?? '').trim(),
    port,
    user: (process.env.MYSQL_USER ?? '').trim(),
    password: (process.env.MYSQL_PASSWORD ?? '').trim(),
    database: (process.env.MYSQL_DATABASE ?? '').trim(),
    waitForConnections: true,
    connectionLimit,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    multipleStatements: false,
    ...(sslOptions ? { ssl: sslOptions } : {}),
  };
}

let sharedPool: Pool | null = null;

export function getMysqlPool(): Pool {
  if (!sharedPool) {
    sharedPool = mysql.createPool(buildPoolOptions());
  }
  return sharedPool;
}

export async function closeMysqlPool(): Promise<void> {
  if (sharedPool) {
    const p = sharedPool;
    sharedPool = null;
    await p.end();
  }
}

export function splitSqlStatements(sqlText: string): string[] {
  return sqlText
    .replace(/--[^\r\n]*/g, '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Runs all versioned *.sql files under database/migrations/ in sorted order.
 * Idempotent: tracks applied versions inside schema_migrations.
 */
export async function runMysqlMigrations(pool?: Pool): Promise<string[]> {
  const activePool = pool ?? getMysqlPool();
  const migrationsDir = path.resolve(__dirname, '..', 'database', 'migrations');
  if (!fs.existsSync(migrationsDir)) {
    throw new Error('Migrations directory not found.');
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const conn = await activePool.getConnection();
  const newlyApplied: string[] = [];
  try {
    await conn.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(64) PRIMARY KEY,
        applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );

    const [appliedRows] = await conn.query<RowDataPacket[]>('SELECT version FROM schema_migrations');
    const appliedSet = new Set(appliedRows.map((r) => String(r.version)));

    for (const file of files) {
      const version = path.basename(file, '.sql');
      if (appliedSet.has(version)) continue;

      const sqlText = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      const statements = splitSqlStatements(sqlText);
      for (const stmt of statements) {
        await conn.query(stmt);
      }
      await conn.execute('INSERT INTO schema_migrations (version) VALUES (?)', [version]);
      newlyApplied.push(version);
    }
    return newlyApplied;
  } finally {
    conn.release();
  }
}

/**
 * Sanitized health/readiness check — never exposes hostnames, usernames, passwords, or raw SQL errors.
 */
export async function checkAuthDbHealth(): Promise<AuthDbHealthStatus> {
  const cfg = inspectMysqlConfig();
  if (cfg.driver === 'sqlite') {
    return {
      driver: 'sqlite',
      configured: true,
      healthy: true,
      migrationVersion: null,
      message: 'Local SQLite auth database active (configure MYSQL_* env vars to enable external persistent MySQL).',
    };
  }

  if (!cfg.mysqlConfigured) {
    return {
      driver: 'mysql',
      configured: false,
      healthy: false,
      migrationVersion: null,
      message: `Missing required MySQL env vars: ${cfg.missingVars.join(', ')}`,
    };
  }

  try {
    const pool = getMysqlPool();
    await pool.query('SELECT 1 AS ok');
    const [migRows] = await pool.query<RowDataPacket[]>(
      'SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1'
    );
    return {
      driver: 'mysql',
      configured: true,
      healthy: true,
      migrationVersion: migRows.length > 0 ? String(migRows[0].version) : null,
      message: 'External MySQL authentication database connected and ready.',
    };
  } catch {
    return {
      driver: 'mysql',
      configured: true,
      healthy: false,
      migrationVersion: null,
      message: 'External MySQL authentication database connection failed. Check host, credentials, and SSL settings.',
    };
  }
}
