import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { PoolClient } from 'pg';
import { loadEnv } from '../config/env.js';
import { getDbPool } from '../db/pool.js';
import type { UserRole } from '../config/businessRules.js';

export const SESSION_COOKIE_NAME = 'bosque_session';
export const CSRF_COOKIE_NAME = 'bosque_csrf';

export type AuthenticatedUser = {
  sessionId: string;
  userId: string;
  username: string;
  role: UserRole;
  csrfToken: string;
  expiresAt: string;
};

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedUser;
    }
  }
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateRandomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function setAuthCookies(
  res: Response,
  sessionToken: string,
  csrfToken: string,
  expiresAt: Date
): void {
  const env = loadEnv();
  const maxAgeMs = Math.max(0, expiresAt.getTime() - Date.now());
  const sameSite: 'lax' | 'none' = env.cookieSecure ? 'none' : 'lax';

  res.cookie(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite,
    path: '/',
    maxAge: maxAgeMs,
  });

  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    secure: env.cookieSecure,
    sameSite,
    path: '/',
    maxAge: maxAgeMs,
  });
}

export function clearAuthCookies(res: Response): void {
  const env = loadEnv();
  const sameSite: 'lax' | 'none' = env.cookieSecure ? 'none' : 'lax';
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite,
    path: '/',
  });
  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: false,
    secure: env.cookieSecure,
    sameSite,
    path: '/',
  });
}

export async function createUserSession(
  userId: string,
  client?: PoolClient
): Promise<{
  sessionId: string;
  sessionToken: string;
  csrfToken: string;
  expiresAt: Date;
}> {
  const env = loadEnv();
  const sessionToken = generateRandomToken(32);
  const tokenHash = hashSessionToken(sessionToken);
  const csrfToken = generateRandomToken(24);
  const expiresAt = new Date(Date.now() + env.sessionTtlHours * 3600 * 1000);

  const executor = client ?? getDbPool();
  const result = await executor.query<{ id: string }>(
    `INSERT INTO public.user_sessions (token_hash, csrf_token, user_id, expires_at)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [tokenHash, csrfToken, userId, expiresAt.toISOString()]
  );

  return {
    sessionId: result.rows[0].id,
    sessionToken,
    csrfToken,
    expiresAt,
  };
}

export async function revokeSessionByToken(sessionToken: string): Promise<void> {
  const tokenHash = hashSessionToken(sessionToken);
  await getDbPool().query(
    `UPDATE public.user_sessions
     SET revoked_at = now()
     WHERE token_hash = $1 AND revoked_at IS NULL`,
    [tokenHash]
  );
}

export async function revokeAllUserSessions(
  userId: string,
  client?: PoolClient
): Promise<void> {
  const executor = client ?? getDbPool();
  await executor.query(
    `UPDATE public.user_sessions
     SET revoked_at = now()
     WHERE user_id = $1 AND revoked_at IS NULL`,
    [userId]
  );
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof rawToken !== 'string' || rawToken.length < 32) {
      res.status(401).json({ message: 'Sesión no iniciada o expirada' });
      return;
    }

    const tokenHash = hashSessionToken(rawToken);
    const result = await getDbPool().query<{
      session_id: string;
      csrf_token: string;
      expires_at: string;
      revoked_at: string | null;
      user_id: string;
      username: string;
      role: UserRole;
      is_active: boolean;
    }>(
      `SELECT
         s.id AS session_id,
         s.csrf_token,
         s.expires_at,
         s.revoked_at,
         u.id AS user_id,
         u.username,
         u.role,
         u.is_active
       FROM public.user_sessions s
       JOIN public.users u ON u.id = s.user_id
       WHERE s.token_hash = $1
       LIMIT 1`,
      [tokenHash]
    );

    const row = result.rows[0];
    if (!row) {
      clearAuthCookies(res);
      res.status(401).json({ message: 'Sesión inválida o expirada' });
      return;
    }

    if (row.revoked_at !== null || new Date(row.expires_at).getTime() <= Date.now()) {
      clearAuthCookies(res);
      res.status(401).json({ message: 'Sesión expirada o revocada' });
      return;
    }

    if (!row.is_active) {
      clearAuthCookies(res);
      res.status(403).json({ message: 'Cuenta deshabilitada' });
      return;
    }

    req.auth = {
      sessionId: row.session_id,
      userId: row.user_id,
      username: row.username,
      role: row.role,
      csrfToken: row.csrf_token,
      expiresAt: new Date(row.expires_at).toISOString(),
    };

    next();
  } catch (err) {
    console.error('[auth] Session verification failed');
    res.status(500).json({ message: 'Error verificando sesión' });
  }
}

export function requireCsrf(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  if (!req.auth) {
    res.status(401).json({ message: 'Sesión requerida' });
    return;
  }

  const headerToken = req.header('x-csrf-token') ?? '';
  if (!headerToken || !safeEqual(headerToken, req.auth.csrfToken)) {
    res.status(403).json({ message: 'Token CSRF inválido o faltante' });
    return;
  }

  next();
}

export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!req.auth) {
    res.status(401).json({ message: 'Sesión requerida' });
    return;
  }
  if (req.auth.role !== 'ADMIN') {
    res.status(403).json({ message: 'Permisos insuficientes (requiere ADMIN)' });
    return;
  }
  next();
}
