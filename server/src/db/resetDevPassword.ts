import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { closeDbPool, getDbPool, verifyDevDatabasePreflight } from './pool.js';
import { hashPassword } from '../utils/password.js';

function parseUsernameArg(): string {
  const idx = process.argv.indexOf('--username');
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1].trim();
  }
  const positional = process.argv[2]?.trim();
  if (positional && !positional.startsWith('--')) {
    return positional;
  }
  throw new Error('Uso: npm --prefix server run reset-dev-password -- --username <usuario>');
}

async function readNewPassword(): Promise<string> {
  if (process.env.DEV_NEW_PASSWORD) {
    return process.env.DEV_NEW_PASSWORD;
  }
  const rl = readline.createInterface({ input, output });
  try {
    const answer = await rl.question('Nueva contraseña (mín. 6 caracteres): ');
    return answer;
  } finally {
    rl.close();
  }
}

async function main() {
  const username = parseUsernameArg();
  const newPassword = await readNewPassword();

  const pool = getDbPool();
  try {
    await verifyDevDatabasePreflight(pool, 'migrations');
    const hashed = await hashPassword(newPassword);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query<{ id: string }>(
        `UPDATE public.users SET password = $1 WHERE lower(username) = lower($2) RETURNING id`,
        [hashed, username]
      );
      if (res.rowCount === 0) {
        throw new Error(`Usuario "${username}" no encontrado en la base DEV.`);
      }
      await client.query(
        `UPDATE public.user_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
        [res.rows[0].id]
      );
      await client.query('COMMIT');
      console.log(`[reset-dev-password] Contraseña actualizada (Argon2id) y sesiones revocadas para "${username}".`);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } finally {
    await closeDbPool();
  }
}

main().catch((err) => {
  console.error('[reset-dev-password] Error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
