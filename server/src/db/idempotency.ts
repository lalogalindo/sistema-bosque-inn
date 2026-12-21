import crypto from 'node:crypto';
import type pg from 'pg';

export class HttpError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

export function hashRequestPayload(operation: string, payload: unknown): string {
  const canonical = JSON.stringify({ operation, payload });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export function normalizeIdempotencyKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 128) {
    throw new HttpError(400, 'Idempotency-Key excede longitud máxima (128).');
  }
  return trimmed;
}

export async function runWithIdempotency<T>(
  client: pg.PoolClient,
  opts: {
    key: string | null;
    operation: string;
    actorUserId: string;
    payloadForHash: unknown;
  },
  execute: () => Promise<{ statusCode: number; body: T }>
): Promise<{ statusCode: number; body: T; replayed: boolean }> {
  if (!opts.key) {
    const res = await execute();
    return { ...res, replayed: false };
  }

  const requestHash = hashRequestPayload(opts.operation, opts.payloadForHash);

  // Acquire advisory lock scoped to this idempotency key within the current transaction
  // so concurrent identical retries serialize cleanly.
  await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [opts.key]);

  const existing = await client.query<{
    operation: string;
    request_hash: string;
    status_code: number;
    response_body: T;
    expires_at: string;
  }>(
    `SELECT operation, request_hash, status_code, response_body, expires_at
     FROM public.idempotency_keys
     WHERE key = $1
     LIMIT 1`,
    [opts.key]
  );

  if (existing.rows[0]) {
    const row = existing.rows[0];
    if (new Date(row.expires_at).getTime() > Date.now()) {
      if (row.operation !== opts.operation || row.request_hash !== requestHash) {
        throw new HttpError(
          409,
          'La clave de idempotencia ya fue utilizada con parámetros diferentes.',
          'IDEMPOTENCY_CONFLICT'
        );
      }
      return {
        statusCode: row.status_code,
        body: row.response_body,
        replayed: true,
      };
    }
    // Expired key: delete and allow reuse
    await client.query(`DELETE FROM public.idempotency_keys WHERE key = $1`, [opts.key]);
  }

  const result = await execute();

  await client.query(
    `INSERT INTO public.idempotency_keys (key, operation, actor_user_id, request_hash, status_code, response_body)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      opts.key,
      opts.operation,
      opts.actorUserId,
      requestHash,
      result.statusCode,
      JSON.stringify(result.body),
    ]
  );

  return { ...result, replayed: false };
}
