import { isValidRole, type UserRole } from '../config/businessRules.js';
import { HttpError } from '../db/idempotency.js';
import { getDbPool, withTransaction } from '../db/pool.js';
import { revokeAllUserSessions } from '../middleware/auth.js';
import { hashPassword } from '../utils/password.js';
import { parseTimeToMinutes, type UserScheduleRow } from '../utils/timezone.js';

export type PublicUser = {
  id: string;
  username: string;
  role: UserRole;
  is_active: boolean;
  allow_any_time: boolean;
  user_schedules: UserScheduleRow[];
};

function validateSchedules(schedules: unknown): UserScheduleRow[] {
  if (!Array.isArray(schedules) || schedules.length === 0 || schedules.length > 7) {
    throw new HttpError(400, 'Se requiere un horario válido (0-6).');
  }
  const seen = new Set<number>();
  const normalized: UserScheduleRow[] = [];

  for (const raw of schedules) {
    if (!raw || typeof raw !== 'object') {
      throw new HttpError(400, 'Registro de horario inválido.');
    }
    const day = Number((raw as any).day_of_week);
    if (!Number.isInteger(day) || day < 0 || day > 6 || seen.has(day)) {
      throw new HttpError(400, 'Días de horario duplicados o fuera de rango (0-6).');
    }
    seen.add(day);

    const startTime = String((raw as any).start_time ?? '').trim();
    const endTime = String((raw as any).end_time ?? '').trim();
    try {
      parseTimeToMinutes(startTime);
      parseTimeToMinutes(endTime);
    } catch {
      throw new HttpError(400, `Formato de hora inválido en día ${day}. Usa HH:MM.`);
    }

    normalized.push({
      day_of_week: day,
      is_working: Boolean((raw as any).is_working),
      start_time: startTime.slice(0, 5),
      end_time: endTime.slice(0, 5),
    });
  }

  return normalized.sort((a, b) => a.day_of_week - b.day_of_week);
}

export async function listUsersWithSchedules(): Promise<PublicUser[]> {
  const pool = getDbPool();
  const [usersRes, schedRes] = await Promise.all([
    pool.query<{
      id: string;
      username: string;
      role: UserRole;
      is_active: boolean;
      allow_any_time: boolean;
    }>(
      `SELECT id, username, role, is_active, allow_any_time
       FROM public.users
       ORDER BY username ASC`
    ),
    pool.query<UserScheduleRow & { user_id: string }>(
      `SELECT user_id, day_of_week, is_working,
              to_char(start_time::time, 'HH24:MI') AS start_time,
              to_char(end_time::time, 'HH24:MI') AS end_time
       FROM public.user_schedules
       ORDER BY day_of_week ASC`
    ),
  ]);

  const schedByUser = new Map<string, UserScheduleRow[]>();
  for (const row of schedRes.rows) {
    const list = schedByUser.get(row.user_id) ?? [];
    list.push({
      day_of_week: row.day_of_week,
      is_working: row.is_working,
      start_time: row.start_time,
      end_time: row.end_time,
    });
    schedByUser.set(row.user_id, list);
  }

  return usersRes.rows.map((u) => ({
    ...u,
    user_schedules: schedByUser.get(u.id) ?? [],
  }));
}

export async function createUserWithSchedules(args: {
  username: unknown;
  password: unknown;
  role: unknown;
  allow_any_time?: unknown;
  schedules: unknown;
}): Promise<PublicUser> {
  const username = typeof args.username === 'string' ? args.username.trim() : '';
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) {
    throw new HttpError(
      400,
      'Usuario inválido (3-40 caracteres: letras, números, punto, guion o guion bajo).'
    );
  }
  if (!isValidRole(args.role)) {
    throw new HttpError(400, 'Rol inválido. Permitidos: ADMIN o STAFF.');
  }

  const passwordPlain = typeof args.password === 'string' ? args.password : '';
  let passwordHash: string;
  try {
    passwordHash = await hashPassword(passwordPlain);
  } catch (err) {
    throw new HttpError(400, err instanceof Error ? err.message : 'Contraseña inválida.');
  }

  const schedules = validateSchedules(args.schedules);
  const allowAnyTime =
    typeof args.allow_any_time === 'boolean' ? args.allow_any_time : args.role === 'ADMIN';

  return withTransaction(async (client) => {
    const existing = await client.query(
      `SELECT id FROM public.users WHERE lower(username) = lower($1) LIMIT 1`,
      [username]
    );
    if (existing.rows.length > 0) {
      throw new HttpError(409, 'Ya existe un usuario con ese nombre.');
    }

    const userRes = await client.query<{
      id: string;
      username: string;
      role: UserRole;
      is_active: boolean;
      allow_any_time: boolean;
    }>(
      `INSERT INTO public.users (username, password, role, is_active, allow_any_time)
       VALUES ($1, $2, $3, true, $4)
       RETURNING id, username, role, is_active, allow_any_time`,
      [username, passwordHash, args.role, allowAnyTime]
    );
    const user = userRes.rows[0];

    for (const s of schedules) {
      await client.query(
        `INSERT INTO public.user_schedules (user_id, day_of_week, is_working, start_time, end_time)
         VALUES ($1, $2, $3, $4, $5)`,
        [user.id, s.day_of_week, s.is_working, s.start_time, s.end_time]
      );
    }

    return {
      ...user,
      user_schedules: schedules,
    };
  });
}

export async function updateUserProfileAndSchedules(args: {
  userId: string;
  actorUserId: string;
  is_active?: unknown;
  allow_any_time?: unknown;
  role?: unknown;
  schedules?: unknown;
  password?: unknown;
}): Promise<{ ok: true }> {
  // Strictly separate password reset from profile updates
  if (args.password !== undefined) {
    throw new HttpError(
      400,
      'El cambio de contraseña debe realizarse mediante el endpoint de restablecimiento de contraseña.'
    );
  }

  if (args.role !== undefined && !isValidRole(args.role)) {
    throw new HttpError(400, 'Rol inválido.');
  }

  const schedules = args.schedules !== undefined ? validateSchedules(args.schedules) : null;

  return withTransaction(async (client) => {
    const currentRes = await client.query<{
      id: string;
      role: UserRole;
      is_active: boolean;
      allow_any_time: boolean;
    }>(
      `SELECT id, role, is_active, allow_any_time
       FROM public.users
       WHERE id = $1
       FOR UPDATE`,
      [args.userId]
    );

    const current = currentRes.rows[0];
    if (!current) {
      throw new HttpError(404, 'Usuario no encontrado.');
    }

    const nextActive =
      typeof args.is_active === 'boolean' ? args.is_active : current.is_active;
    const nextAllowAnyTime =
      typeof args.allow_any_time === 'boolean' ? args.allow_any_time : current.allow_any_time;
    const nextRole = (args.role as UserRole | undefined) ?? current.role;

    if (args.userId === args.actorUserId && (!nextActive || nextRole !== 'ADMIN')) {
      throw new HttpError(400, 'No puedes desactivar ni quitar privilegios ADMIN a tu propia cuenta.');
    }

    await client.query(
      `UPDATE public.users
       SET is_active = $1, allow_any_time = $2, role = $3
       WHERE id = $4`,
      [nextActive, nextAllowAnyTime, nextRole, args.userId]
    );

    if (schedules) {
      for (const s of schedules) {
        const upd = await client.query(
          `UPDATE public.user_schedules
           SET is_working = $1, start_time = $2, end_time = $3
           WHERE user_id = $4 AND day_of_week = $5`,
          [s.is_working, s.start_time, s.end_time, args.userId, s.day_of_week]
        );
        if (upd.rowCount === 0) {
          await client.query(
            `INSERT INTO public.user_schedules (user_id, day_of_week, is_working, start_time, end_time)
             VALUES ($1, $2, $3, $4, $5)`,
            [args.userId, s.day_of_week, s.is_working, s.start_time, s.end_time]
          );
        }
      }
    }

    // Revoke active sessions immediately if user was deactivated
    if (!nextActive) {
      await revokeAllUserSessions(args.userId, client);
    }

    return { ok: true as const };
  });
}

export async function resetUserPassword(args: {
  userId: string;
  newPassword: unknown;
}): Promise<{ ok: true }> {
  const plain = typeof args.newPassword === 'string' ? args.newPassword : '';
  let hashed: string;
  try {
    hashed = await hashPassword(plain);
  } catch (err) {
    throw new HttpError(400, err instanceof Error ? err.message : 'Contraseña inválida.');
  }

  return withTransaction(async (client) => {
    const res = await client.query(
      `UPDATE public.users SET password = $1 WHERE id = $2 RETURNING id`,
      [hashed, args.userId]
    );
    if (res.rowCount === 0) {
      throw new HttpError(404, 'Usuario no encontrado.');
    }
    await revokeAllUserSessions(args.userId, client);
    return { ok: true as const };
  });
}

export async function deleteUser(args: {
  userId: string;
  actorUserId: string;
}): Promise<{ ok: true }> {
  if (args.userId === args.actorUserId) {
    throw new HttpError(400, 'No puedes eliminar tu propia cuenta.');
  }
  return withTransaction(async (client) => {
    await revokeAllUserSessions(args.userId, client);
    const res = await client.query(`DELETE FROM public.users WHERE id = $1 RETURNING id`, [
      args.userId,
    ]);
    if (res.rowCount === 0) {
      throw new HttpError(404, 'Usuario no encontrado.');
    }
    return { ok: true as const };
  });
}
