import fs from 'node:fs';
import path from 'node:path';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { loadEnv, verifyDatabaseUrlMatchesProjectRef } from '../config/env.js';

const { Pool } = pg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const supabaseCaPath = path.resolve(__dirname, '../../certs/prod-ca-2021.crt');

let poolInstance: pg.Pool | null = null;

function buildVerifiedSslConfig(): tls.ConnectionOptions {
  const caCerts: string[] = [...tls.rootCertificates];
  if (fs.existsSync(supabaseCaPath)) {
    caCerts.push(fs.readFileSync(supabaseCaPath, 'utf8'));
  }
  return {
    rejectUnauthorized: true,
    ca: caCerts,
  };
}

function buildConnectionStringForVerifiedTls(rawUrl: string): string {
  // Remove sslmode query parameter if present so node-postgres uses our explicit
  // verified TLS object (`ssl: { rejectUnauthorized: true }`) without downgrading.
  const url = new URL(rawUrl);
  url.searchParams.delete('sslmode');
  return url.toString();
}

export function getDbPool(): pg.Pool {
  if (poolInstance) return poolInstance;

  const env = loadEnv();
  if (!env.databaseUrl) {
    throw new Error('Database URL is not configured for transactional PostgreSQL access.');
  }

  if (env.isDevelopment && env.devProjectRef) {
    verifyDatabaseUrlMatchesProjectRef(env.databaseUrl, env.devProjectRef);
  }

  const connectionString = buildConnectionStringForVerifiedTls(env.databaseUrl);

  poolInstance = new Pool({
    connectionString,
    ssl: buildVerifiedSslConfig(),
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  poolInstance.on('error', (err) => {
    console.error('[db] Unexpected idle PostgreSQL client error:', err.message);
  });

  return poolInstance;
}

export async function closeDbPool(): Promise<void> {
  if (poolInstance) {
    const p = poolInstance;
    poolInstance = null;
    await p.end();
  }
}

export async function withTransaction<T>(
  fn: (client: pg.PoolClient) => Promise<T>,
  isolationLevel: 'READ COMMITTED' | 'SERIALIZABLE' = 'READ COMMITTED'
): Promise<T> {
  const pool = getDbPool();
  const client = await pool.connect();
  try {
    await client.query(`BEGIN ISOLATION LEVEL ${isolationLevel}`);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback errors after connection drop
    }
    throw err;
  } finally {
    client.release();
  }
}

const EXPECTED_TABLES = [
  'rooms',
  'users',
  'user_schedules',
  'tickets',
  'active_sessions',
  'extra_items',
  'room_logs',
] as const;

const EXPECTED_DEV_USERS = [
  'dev_admin',
  'dev_recepcion',
  'dev_noche',
  'dev_inactivo',
] as const;

export async function verifyDevDatabasePreflight(
  pool: pg.Pool,
  purpose: 'migrations' | 'tests'
): Promise<void> {
  const env = loadEnv();
  if (!env.isDevelopment) {
    throw new Error(`Refusing to run ${purpose} outside development environment.`);
  }
  if (!env.devProjectRef) {
    throw new Error('Missing DEV_SUPABASE_PROJECT_REF.');
  }
  verifyDatabaseUrlMatchesProjectRef(env.databaseUrl, env.devProjectRef);

  if (purpose === 'migrations' && !env.allowDevMigrations) {
    throw new Error('ALLOW_DEV_MIGRATIONS must be "true" to execute migrations.');
  }
  if (purpose === 'tests' && !env.allowDevTests) {
    throw new Error('ALLOW_DEV_TESTS must be "true" to execute integration tests.');
  }

  // Verify client-side TLS is active and certificate-verified on the active socket
  const client = await pool.connect();
  try {
    const stream = (client as any)?.connection?.stream;
    if (!stream?.encrypted || stream?.authorized !== true) {
      throw new Error('PostgreSQL connection is not using verified TLS. Aborting.');
    }
  } finally {
    client.release();
  }

  // Verify expected application tables exist
  const tablesRes = await pool.query<{ table_name: string }>(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
    [EXPECTED_TABLES]
  );
  const foundTables = new Set(tablesRes.rows.map((r) => r.table_name));
  for (const t of EXPECTED_TABLES) {
    if (!foundTables.has(t)) {
      throw new Error(`Expected application table missing in DEV database: ${t}`);
    }
  }

  // Verify synthetic DEV identifiers exist
  const usersRes = await pool.query<{ username: string }>(
    `SELECT username FROM public.users WHERE username = ANY($1::text[])`,
    [EXPECTED_DEV_USERS]
  );
  const foundUsers = new Set(usersRes.rows.map((r) => r.username));
  for (const u of EXPECTED_DEV_USERS) {
    if (!foundUsers.has(u)) {
      throw new Error(
        `Synthetic DEV user "${u}" not found. Refusing write to avoid touching non-DEV database.`
      );
    }
  }
}
