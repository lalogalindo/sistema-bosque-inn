import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import {
  EXTEND_TIME_OPTIONS,
  RENTAL_TIME_OPTIONS,
  type EntryType,
  type UserRole,
} from './config/businessRules.js';
import { loadEnv } from './config/env.js';
import { HttpError, normalizeIdempotencyKey } from './db/idempotency.js';
import { getDbPool } from './db/pool.js';
import {
  clearAuthCookies,
  createUserSession,
  requireAdmin,
  requireAuth,
  requireCsrf,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
  setAuthCookies,
} from './middleware/auth.js';
import {
  extendRoomTime,
  issueTicket,
  recordGeneralSale,
  recordTicketReprint,
  saveRoomVehicle,
  updateRoomConfig,
  updateRoomCost,
  updateRoomStatus,
} from './services/hotelOps.js';
import {
  createUserWithSchedules,
  deleteUser,
  listUsersWithSchedules,
  resetUserPassword,
  updateUserProfileAndSchedules,
} from './services/usersOps.js';
import {
  completeRoomCleaning,
  getActiveCleaningSummaries,
  getRoomCleaningCycle,
  listCleaningTemplate,
  saveCleaningTemplate,
  toggleCleaningTask,
} from './services/cleaningOps.js';
import { parseRequiredMoney, roundMoney } from './utils/money.js';
import {
  normalizeExtraItem,
  normalizeRoom,
  normalizeTicket,
} from './utils/normalizers.js';
import { verifyPassword } from './utils/password.js';
import {
  formatZonedDateYmd,
  getDateRangeUtc,
  isWithinSchedule,
  type UserScheduleRow,
} from './utils/timezone.js';

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

export function createApp() {
  const env = loadEnv();
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Strict CORS restricted to configured origins
  app.use(
    cors({
      origin(origin, callback) {
        // Allow non-browser clients (curl/server-to-server) with no Origin header
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.corsAllowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new HttpError(403, 'Origen CORS no permitido'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Idempotency-Key'],
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '4mb' }));

  // Rate limiter for authentication endpoint
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { message: 'Demasiados intentos de inicio de sesión. Intenta más tarde.' },
  });

  // -------- HEALTH CHECK (minimal public response using real DB count) --------
  app.get(
    '/health',
    asyncHandler(async (_req, res) => {
      try {
        const result = await getDbPool().query<{ rooms_count: number }>(
          `SELECT COUNT(*)::int AS rooms_count FROM public.rooms`
        );
        const count = result.rows[0]?.rooms_count;
        if (typeof count !== 'number') {
          res.status(503).json({ status: 'error', database: 'disconnected' });
          return;
        }
        res.json({ status: 'ok', database: 'connected' });
      } catch {
        res.status(503).json({ status: 'error', database: 'disconnected' });
      }
    })
  );

  // -------- AUTH --------
  app.post(
    '/api/auth/login',
    loginLimiter,
    asyncHandler(async (req, res) => {
      const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!username || !password) {
        res.status(400).json({ message: 'Usuario y contraseña requeridos' });
        return;
      }

      const pool = getDbPool();
      const userRes = await pool.query<{
        id: string;
        username: string;
        password: string;
        role: UserRole;
        is_active: boolean;
        allow_any_time: boolean;
      }>(
        `SELECT id, username, password, role, is_active, allow_any_time
         FROM public.users
         WHERE lower(username) = lower($1)
         LIMIT 1`,
        [username]
      );

      const user = userRes.rows[0];
      if (!user) {
        res.status(401).json({ message: 'Usuario o contraseña incorrectos' });
        return;
      }

      const validPassword = await verifyPassword(user.password, password);
      if (!validPassword) {
        res.status(401).json({ message: 'Usuario o contraseña incorrectos' });
        return;
      }

      if (!user.is_active) {
        res.status(403).json({ message: 'Login no disponible' });
        return;
      }

      if (!user.allow_any_time) {
        const schedRes = await pool.query<UserScheduleRow>(
          `SELECT day_of_week, is_working,
                  to_char(start_time::time, 'HH24:MI') AS start_time,
                  to_char(end_time::time, 'HH24:MI') AS end_time
           FROM public.user_schedules
           WHERE user_id = $1`,
          [user.id]
        );
        if (!isWithinSchedule(new Date(), schedRes.rows, env.hotelTimezone)) {
          res.status(403).json({ message: 'Login no disponible fuera de tu horario asignado' });
          return;
        }
      }

      const session = await createUserSession(user.id);
      setAuthCookies(res, session.sessionToken, session.csrfToken, session.expiresAt);

      res.json({
        id: user.id,
        username: user.username,
        role: user.role,
        csrfToken: session.csrfToken,
        expiresAt: session.expiresAt.toISOString(),
      });
    })
  );

  app.get('/api/auth/me', requireAuth, (req, res) => {
    const auth = req.auth!;
    res.json({
      id: auth.userId,
      username: auth.username,
      role: auth.role,
      csrfToken: auth.csrfToken,
      expiresAt: auth.expiresAt,
    });
  });

  app.post(
    '/api/auth/logout',
    asyncHandler(async (req, res) => {
      const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
      if (typeof rawToken === 'string' && rawToken.length >= 32) {
        await revokeSessionByToken(rawToken);
      }
      clearAuthCookies(res);
      res.json({ ok: true });
    })
  );

  // All remaining /api routes require a valid server session + CSRF token on mutations
  app.use('/api', requireAuth, requireCsrf);

  // -------- CONFIG --------
  app.get(
    '/api/config',
    asyncHandler(async (_req, res) => {
      const countRes = await getDbPool().query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM public.rooms`
      );
      res.json({
        currency: 'MXN',
        timezone: env.hotelTimezone,
        roomsCount: countRes.rows[0]?.cnt ?? 10,
        rentalTimeOptions: RENTAL_TIME_OPTIONS,
        extendTimeOptions: EXTEND_TIME_OPTIONS,
      });
    })
  );

  // -------- ROOMS (optimized dashboard query without base64 photos) --------
  app.get(
    '/api/rooms',
    asyncHandler(async (_req, res) => {
      const pool = getDbPool();
      const [roomsRes, sessionsRes, cleaningByRoom] = await Promise.all([
        pool.query<Record<string, any>>(
          `SELECT *
           FROM public.rooms
           ORDER BY number ASC`
        ),
        pool.query<Record<string, any>>(
          `SELECT
             sessionid,
             room_id,
             folio,
             started_at,
             ends_at,
             minutes_initial,
             minutes_added,
             entry_type,
             base_cost,
             time_extra_cost,
             extras_cost,
             total_cost,
             CASE
               WHEN vehicle IS NOT NULL THEN jsonb_build_object(
                 'plate', vehicle->>'plate',
                 'takenAt', COALESCE(vehicle->>'takenAt', vehicle->>'taken_at', ''),
                 'hasPhoto', (COALESCE(vehicle->>'hasPhoto', '') = 'true' OR COALESCE(vehicle->>'photoDataUrl', '') <> '')
               )
               ELSE NULL
             END AS vehicle
           FROM public.active_sessions`
        ),
        getActiveCleaningSummaries(pool),
      ]);

      const sessionsByRoom = new Map<string, Record<string, any>[]>();
      for (const s of sessionsRes.rows) {
        const list = sessionsByRoom.get(s.room_id) ?? [];
        list.push(s);
        sessionsByRoom.set(s.room_id, list);
      }

      const mapped = roomsRes.rows.map((r) => {
        const list = sessionsByRoom.get(r.id) ?? [];
        if (list.length > 1) {
          throw new HttpError(
            409,
            `Integridad comprometida: habitación ${r.number} tiene ${list.length} sesiones activas.`,
            'DUPLICATE_ACTIVE_SESSION'
          );
        }
        const cleaningSummary =
          r.status === 'POR ASEAR' ? (cleaningByRoom.get(r.id) ?? null) : null;
        return normalizeRoom(r, list[0] ?? null, cleaningSummary);
      });

      res.json(mapped);
    })
  );

  app.get(
    '/api/rooms/:id/vehicle',
    asyncHandler(async (req, res) => {
      const roomId = String(req.params.id);
      const result = await getDbPool().query<{ vehicle: any }>(
        `SELECT t.vehicle
         FROM public.active_sessions s
         JOIN public.tickets t ON t.folio = s.folio
         WHERE s.room_id = $1
         LIMIT 1`,
        [roomId]
      );
      const vehicle = result.rows[0]?.vehicle ?? null;
      if (!vehicle || !vehicle.plate) {
        res.json(null);
        return;
      }
      res.json({
        plate: String(vehicle.plate),
        photoDataUrl: typeof vehicle.photoDataUrl === 'string' ? vehicle.photoDataUrl : '',
        takenAt: String(vehicle.takenAt ?? ''),
      });
    })
  );

  app.patch(
    '/api/rooms/:id/status',
    asyncHandler(async (req, res) => {
      const result = await updateRoomStatus({
        roomId: String(req.params.id),
        status: req.body?.status,
        expectedSessionId: req.body?.expectedSessionId,
        expectedFolio: req.body?.expectedFolio,
        actorUserId: req.auth!.userId,
      });
      res.json(result);
    })
  );

  app.patch(
    '/api/rooms/:id/cost',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const result = await updateRoomCost({
        roomId: String(req.params.id),
        cost: req.body?.cost,
        actorUserId: req.auth!.userId,
      });
      res.json(result);
    })
  );

  app.patch(
    '/api/rooms/:id/config',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const result = await updateRoomConfig({
        roomId: String(req.params.id),
        name: req.body?.name,
        cost: req.body?.cost,
        baseMinutes: req.body?.baseMinutes,
        actorUserId: req.auth!.userId,
      });
      res.json(result);
    })
  );

  // -------- CLEANING CHECKLIST --------
  app.get(
    '/api/cleaning/template',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const tasks = await listCleaningTemplate();
      res.json(tasks);
    })
  );

  app.put(
    '/api/cleaning/template',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const tasks = await saveCleaningTemplate(req.body?.tasks);
      res.json(tasks);
    })
  );

  app.get(
    '/api/rooms/:id/cleaning',
    asyncHandler(async (req, res) => {
      const cycle = await getRoomCleaningCycle(String(req.params.id));
      res.json(cycle);
    })
  );

  app.patch(
    '/api/rooms/:id/cleaning/tasks/:taskId',
    asyncHandler(async (req, res) => {
      const cycle = await toggleCleaningTask({
        roomId: String(req.params.id),
        taskId: String(req.params.taskId),
        completed: req.body?.completed,
        actorUserId: req.auth!.userId,
      });
      res.json(cycle);
    })
  );

  app.post(
    '/api/rooms/:id/cleaning/complete',
    asyncHandler(async (req, res) => {
      const result = await completeRoomCleaning({
        roomId: String(req.params.id),
        actorUserId: req.auth!.userId,
      });
      res.json(result);
    })
  );

  // -------- TICKETS & ROOM OPERATIONS --------
  app.post(
    '/api/tickets',
    asyncHandler(async (req, res) => {
      const idempotencyKey = normalizeIdempotencyKey(req.header('idempotency-key'));
      const result = await issueTicket({
        roomId: String(req.body?.roomId ?? ''),
        minutes: Number(req.body?.minutes),
        entryType: req.body?.entryType as EntryType,
        actorUserId: req.auth!.userId,
        idempotencyKey,
      });
      res.status(result.statusCode).json(result.body);
    })
  );

  app.get(
    '/api/tickets/:folio',
    asyncHandler(async (req, res) => {
      const folio = String(req.params.folio);
      const includeExtras = req.query.includeExtras === 'true';
      const pool = getDbPool();

      const ticketPromise = pool.query<Record<string, any>>(
        `SELECT folio, room_id, room_number, created_at, minutes, entry_type,
                base_cost, time_extra_cost, extras_cost, total_cost, status_at_issue
         FROM public.tickets
         WHERE folio = $1
         LIMIT 1`,
        [folio]
      );

      if (includeExtras) {
        const [tRes, eRes] = await Promise.all([
          ticketPromise,
          pool.query<Record<string, any>>(
            `SELECT id, folio, at, name, qty, unit_price, total
             FROM public.extra_items
             WHERE folio = $1
             ORDER BY at ASC`,
            [folio]
          ),
        ]);
        if (!tRes.rows[0]) {
          res.status(404).json({ message: 'Ticket no encontrado' });
          return;
        }
        res.json({
          ...normalizeTicket(tRes.rows[0]),
          extras: eRes.rows.map(normalizeExtraItem),
        });
        return;
      }

      const tRes = await ticketPromise;
      if (!tRes.rows[0]) {
        res.status(404).json({ message: 'Ticket no encontrado' });
        return;
      }
      res.json(normalizeTicket(tRes.rows[0]));
    })
  );

  app.get(
    '/api/tickets/:folio/extras',
    asyncHandler(async (req, res) => {
      const folio = String(req.params.folio);
      const eRes = await getDbPool().query<Record<string, any>>(
        `SELECT id, folio, at, name, qty, unit_price, total
         FROM public.extra_items
         WHERE folio = $1
         ORDER BY at ASC`,
        [folio]
      );
      res.json(eRes.rows.map(normalizeExtraItem));
    })
  );

  app.get(
    '/api/rooms/:id/ticket',
    asyncHandler(async (req, res) => {
      const roomId = String(req.params.id);
      const tRes = await getDbPool().query<Record<string, any>>(
        `SELECT t.folio, t.room_id, t.room_number, t.created_at, t.minutes, t.entry_type,
                t.base_cost, t.time_extra_cost, t.extras_cost, t.total_cost, t.status_at_issue
         FROM public.active_sessions s
         JOIN public.tickets t ON t.folio = s.folio
         WHERE s.room_id = $1
         LIMIT 1`,
        [roomId]
      );
      res.json(tRes.rows[0] ? normalizeTicket(tRes.rows[0]) : null);
    })
  );

  app.post(
    '/api/rooms/:id/reprint',
    asyncHandler(async (req, res) => {
      const result = await recordTicketReprint({
        roomId: String(req.params.id),
        expectedFolio: req.body?.expectedFolio,
        actorUserId: req.auth!.userId,
      });
      res.json(result);
    })
  );

  app.post(
    '/api/rooms/:id/extend',
    asyncHandler(async (req, res) => {
      const idempotencyKey = normalizeIdempotencyKey(req.header('idempotency-key'));
      const result = await extendRoomTime({
        roomId: String(req.params.id),
        minutesToAdd: Number(req.body?.minutesToAdd),
        expectedSessionId: req.body?.expectedSessionId,
        expectedFolio: req.body?.expectedFolio,
        actorUserId: req.auth!.userId,
        idempotencyKey,
      });
      res.status(result.statusCode).json(result.body);
    })
  );

  app.post(
    '/api/rooms/:id/sales',
    asyncHandler(async (req, res) => {
      const idempotencyKey = normalizeIdempotencyKey(req.header('idempotency-key'));
      const result = await recordGeneralSale({
        roomId: String(req.params.id),
        description: req.body?.description,
        amount: Number(req.body?.amount),
        expectedSessionId: req.body?.expectedSessionId,
        expectedFolio: req.body?.expectedFolio,
        actorUserId: req.auth!.userId,
        idempotencyKey,
      });
      res.status(result.statusCode).json(result.body);
    })
  );

  app.post(
    '/api/rooms/:id/vehicle',
    asyncHandler(async (req, res) => {
      const result = await saveRoomVehicle({
        roomId: String(req.params.id),
        plate: req.body?.plate,
        photoDataUrl: req.body?.photoDataUrl,
        expectedSessionId: req.body?.expectedSessionId,
        expectedFolio: req.body?.expectedFolio,
        actorUserId: req.auth!.userId,
      });
      res.json(result);
    })
  );

  // -------- AUDIT LOGS (ADMIN ONLY) --------
  app.get(
    '/api/logs',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const roomId = typeof req.query.roomId === 'string' ? req.query.roomId.trim() : '';
      const from = typeof req.query.from === 'string' ? req.query.from.trim() : '';
      const to = typeof req.query.to === 'string' ? req.query.to.trim() : '';
      const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50)));

      const params: unknown[] = [];
      const where: string[] = [];

      if (roomId) {
        params.push(roomId);
        where.push(`l.room_id = $${params.length}`);
      }
      if (from) {
        params.push(from);
        where.push(`l.at >= $${params.length}::timestamptz`);
      }
      if (to) {
        params.push(to);
        where.push(`l.at < $${params.length}::timestamptz`);
      }
      params.push(limit);

      const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const result = await getDbPool().query(
        `SELECT l.id, l.room_id, l.room_number, l.at, l.type,
                l.from_status, l.to_status, l.folio, l.amount, l.note,
                u.username AS actor_username
         FROM public.room_logs l
         LEFT JOIN public.users u ON u.id = l.created_by_user
         ${whereSql}
         ORDER BY l.at DESC
         LIMIT $${params.length}`,
        params
      );

      res.json(
        result.rows.map((r) => ({
          id: r.id,
          roomId: r.room_id,
          roomNumber: Number(r.room_number),
          at: new Date(r.at).toISOString(),
          type: r.type,
          fromStatus: r.from_status ?? undefined,
          toStatus: r.to_status ?? undefined,
          folio: r.folio ?? undefined,
          amount: r.amount !== null && r.amount !== undefined ? parseRequiredMoney(r.amount, 'amount') : undefined,
          note: r.note ?? undefined,
          actor: r.actor_username ?? undefined,
        }))
      );
    })
  );

  // -------- ADMIN: USERS CRUD --------
  app.get(
    '/api/admin/users',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const users = await listUsersWithSchedules();
      res.json(users);
    })
  );

  app.post(
    '/api/admin/users',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const user = await createUserWithSchedules({
        username: req.body?.username,
        password: req.body?.password,
        role: req.body?.role,
        allow_any_time: req.body?.allow_any_time,
        schedules: req.body?.schedules,
      });
      res.status(201).json(user);
    })
  );

  app.patch(
    '/api/admin/users/:id',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const result = await updateUserProfileAndSchedules({
        userId: String(req.params.id),
        actorUserId: req.auth!.userId,
        is_active: req.body?.is_active,
        allow_any_time: req.body?.allow_any_time,
        role: req.body?.role,
        schedules: req.body?.schedules,
        password: req.body?.password,
      });
      res.json(result);
    })
  );

  app.post(
    '/api/admin/users/:id/reset-password',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const result = await resetUserPassword({
        userId: String(req.params.id),
        newPassword: req.body?.newPassword,
      });
      res.json(result);
    })
  );

  app.delete(
    '/api/admin/users/:id',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const result = await deleteUser({
        userId: String(req.params.id),
        actorUserId: req.auth!.userId,
      });
      res.json(result);
    })
  );

  // -------- ADMIN: REPORTS (CORTE DE CAJA) --------
  app.get(
    '/api/admin/reports/details',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const todayYmd = formatZonedDateYmd(new Date(), env.hotelTimezone);
      const fromDate =
        typeof req.query.fromDate === 'string' && req.query.fromDate.trim()
          ? req.query.fromDate.trim()
          : todayYmd;
      const toDate =
        typeof req.query.toDate === 'string' && req.query.toDate.trim()
          ? req.query.toDate.trim()
          : fromDate;
      const roomId = typeof req.query.roomId === 'string' ? req.query.roomId.trim() : '';

      const page = Math.max(1, Number(req.query.page || 1) || 1);
      const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 25) || 25));
      const offset = (page - 1) * pageSize;

      let range: { fromUtcIso: string; toExclusiveUtcIso: string };
      try {
        range = getDateRangeUtc(fromDate, toDate, env.hotelTimezone);
      } catch (err) {
        throw new HttpError(
          400,
          err instanceof Error ? err.message : 'Rango de fechas inválido (usa YYYY-MM-DD).'
        );
      }

      const params: unknown[] = [range.fromUtcIso, range.toExclusiveUtcIso];
      let roomFilterSql = '';
      if (roomId) {
        params.push(roomId);
        roomFilterSql = ` AND room_id = $${params.length}`;
      }

      const pool = getDbPool();
      const [aggRes, dailyRes, pageRes, roomsRes] = await Promise.all([
        // Aggregates across the ENTIRE filtered dataset
        pool.query<{
          ticket_count: number;
          base_total: string;
          time_extra_total: string;
          extras_total: string;
          grand_total: string;
        }>(
          `SELECT
             COUNT(*)::int AS ticket_count,
             COALESCE(SUM(base_cost), 0)::text AS base_total,
             COALESCE(SUM(time_extra_cost), 0)::text AS time_extra_total,
             COALESCE(SUM(extras_cost), 0)::text AS extras_total,
             COALESCE(SUM(total_cost), 0)::text AS grand_total
           FROM public.tickets
           WHERE created_at >= $1::timestamptz
             AND created_at < $2::timestamptz
             ${roomFilterSql}`,
          params
        ),
        // Daily breakdown grouped in hotel timezone across the entire filtered dataset
        pool.query<{
          day: string;
          base: string;
          extra: string;
          sales: string;
          total: string;
          count: number;
        }>(
          `SELECT
             to_char(created_at AT TIME ZONE '${env.hotelTimezone}', 'YYYY-MM-DD') AS day,
             COALESCE(SUM(base_cost), 0)::text AS base,
             COALESCE(SUM(time_extra_cost), 0)::text AS extra,
             COALESCE(SUM(extras_cost), 0)::text AS sales,
             COALESCE(SUM(total_cost), 0)::text AS total,
             COUNT(*)::int AS count
           FROM public.tickets
           WHERE created_at >= $1::timestamptz
             AND created_at < $2::timestamptz
             ${roomFilterSql}
           GROUP BY 1
           ORDER BY 1 ASC`,
          params
        ),
        // Paginated ticket rows (excluding sensitive/unnecessary fields such as vehicle)
        pool.query<{
          folio: string;
          room_id: string;
          room_number: number;
          created_at: string;
          minutes: number;
          entry_type: EntryType;
          base_cost: string;
          time_extra_cost: string;
          extras_cost: string;
          total_cost: string;
        }>(
          `SELECT folio, room_id, room_number, created_at, minutes, entry_type,
                  base_cost, time_extra_cost, extras_cost, total_cost
           FROM public.tickets
           WHERE created_at >= $1::timestamptz
             AND created_at < $2::timestamptz
             ${roomFilterSql}
           ORDER BY created_at DESC, folio DESC
           LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
          [...params, pageSize, offset]
        ),
        // Live room status snapshot (including active entry_type for taxi badge)
        pool.query<Record<string, any>>(
          `SELECT r.*, s.entry_type
           FROM public.rooms r
           LEFT JOIN public.active_sessions s ON s.room_id = r.id
           ORDER BY r.number ASC`
        ),
      ]);

      const agg = aggRes.rows[0];
      const count = agg?.ticket_count ?? 0;
      const base = parseRequiredMoney(agg?.base_total ?? '0', 'base_total');
      const extra = parseRequiredMoney(agg?.time_extra_total ?? '0', 'time_extra_total');
      const sales = parseRequiredMoney(agg?.extras_total ?? '0', 'extras_total');
      const total = parseRequiredMoney(agg?.grand_total ?? '0', 'grand_total');
      const avg = count > 0 ? roundMoney(total / count) : 0;

      res.json({
        timezone: env.hotelTimezone,
        accountingCriterion:
          'Los ingresos se agrupan por fecha de emisión del ticket; las extensiones y ventas posteriores actualizan el total del folio original.',
        dateRange: {
          fromDate,
          toDate,
          fromUtcIso: range.fromUtcIso,
          toExclusiveUtcIso: range.toExclusiveUtcIso,
        },
        summary: {
          total,
          base,
          extra,
          sales,
          count,
          avg,
        },
        dailyBreakdown: dailyRes.rows.map((d) => ({
          day: d.day,
          base: parseRequiredMoney(d.base, 'daily.base'),
          extra: parseRequiredMoney(d.extra, 'daily.extra'),
          sales: parseRequiredMoney(d.sales, 'daily.sales'),
          total: parseRequiredMoney(d.total, 'daily.total'),
          count: d.count,
        })),
        tickets: pageRes.rows.map((t) => ({
          folio: t.folio,
          roomId: t.room_id,
          roomNumber: Number(t.room_number),
          createdAt: new Date(t.created_at).toISOString(),
          minutes: Number(t.minutes),
          entryType: t.entry_type,
          baseCost: parseRequiredMoney(t.base_cost, 'base_cost'),
          timeExtraCost: parseRequiredMoney(t.time_extra_cost, 'time_extra_cost'),
          extrasCost: parseRequiredMoney(t.extras_cost, 'extras_cost'),
          totalCost: parseRequiredMoney(t.total_cost, 'total_cost'),
        })),
        pagination: {
          page,
          pageSize,
          totalItems: count,
          totalPages: Math.max(1, Math.ceil(count / pageSize)),
        },
        rooms: roomsRes.rows.map((r) => ({
          id: r.id,
          number: Number(r.number),
          ...(typeof r.name === 'string' && r.name.trim() ? { name: r.name.trim() } : {}),
          status: r.status,
          entryType: r.entry_type ?? null,
        })),
      });
    })
  );

  // -------- CENTRALIZED SAFE ERROR HANDLER --------
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({
        message: err.message,
        ...(err.code ? { code: err.code } : {}),
      });
      return;
    }

    // Handle PostgreSQL unique/check violations cleanly without leaking SQL internals
    const pgCode = (err as any)?.code;
    if (pgCode === '23505') {
      res.status(409).json({
        message: 'Conflicto de concurrencia o registro duplicado. Intenta nuevamente.',
        code: 'CONFLICT',
      });
      return;
    }
    if (pgCode === '23514' || pgCode === '22P02') {
      res.status(400).json({
        message: 'Datos inválidos para la operación solicitada.',
        code: 'INVALID_DATA',
      });
      return;
    }

    // Never leak stack traces, credentials, or SQL strings to clients
    console.error('[server] Unhandled error:', err instanceof Error ? err.message : 'Unknown error');
    res.status(500).json({ message: 'Error interno del servidor' });
  });

  return app;
}
