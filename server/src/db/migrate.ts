import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeDbPool, getDbPool, verifyDevDatabasePreflight } from './pool.js';
import { hashPassword, isArgon2Hash } from '../utils/password.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsDir = path.resolve(__dirname, '../../migrations');

function sha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

async function migratePlaintextPasswords() {
  const pool = getDbPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ id: string; username: string; password: string }>(
      `SELECT id, username, password FROM public.users FOR UPDATE`
    );

    let migratedCount = 0;
    for (const user of rows) {
      if (!isArgon2Hash(user.password)) {
        const hashed = await hashPassword(user.password);
        await client.query(`UPDATE public.users SET password = $1 WHERE id = $2`, [
          hashed,
          user.id,
        ]);
        migratedCount++;
      }
    }

    await client.query('COMMIT');
    console.log(
      `[migrate] Password check complete: ${migratedCount} account(s) migrated to Argon2id, ${rows.length - migratedCount} already hashed.`
    );
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function runMigrations(): Promise<void> {
  const pool = getDbPool();
  await verifyDevDatabasePreflight(pool, 'migrations');

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => /^\d+_.*\.sql$/.test(f))
    .sort();

  // Ensure schema_migrations exists before reading it
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.schema_migrations (
      version TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      checksum TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  const appliedRes = await pool.query<{ version: string; checksum: string }>(
    `SELECT version, checksum FROM public.schema_migrations`
  );
  const appliedMap = new Map(appliedRes.rows.map((r) => [r.version, r.checksum]));

  for (const file of files) {
    const version = file.split('_')[0];
    const fullPath = path.join(migrationsDir, file);
    const sql = fs.readFileSync(fullPath, 'utf8');
    const checksum = sha256(sql);

    if (appliedMap.has(version)) {
      if (appliedMap.get(version) !== checksum) {
        throw new Error(
          `Checksum mismatch for already-applied migration ${file}. Refusing to proceed.`
        );
      }
      console.log(`[migrate] Skipping already applied: ${file}`);
      continue;
    }

    console.log(`[migrate] Applying ${file}...`);
    const client = await pool.connect();
    try {
      await client.query(sql);
      await client.query(
        `INSERT INTO public.schema_migrations (version, name, checksum)
         VALUES ($1, $2, $3)
         ON CONFLICT (version) DO NOTHING`,
        [version, file, checksum]
      );
      console.log(`[migrate] Applied ${file}`);
    } finally {
      client.release();
    }
  }

  await migratePlaintextPasswords();
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  runMigrations()
    .then(async () => {
      await closeDbPool();
      console.log('[migrate] All DEV migrations completed successfully.');
    })
    .catch(async (err) => {
      await closeDbPool();
      console.error('[migrate] Failed:', err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
