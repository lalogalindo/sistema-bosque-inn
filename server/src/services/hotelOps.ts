import crypto from 'node:crypto';
import type pg from 'pg';
import {
  isAllowedManualStatusTransition,
  isValidEntryType,
  isValidExtendMinutes,
  isValidRentalMinutes,
  isValidRoomStatus,
  type EntryType,
  type RoomStatus,
} from '../config/businessRules.js';
import { HttpError, runWithIdempotency } from '../db/idempotency.js';
import { withTransaction } from '../db/pool.js';
import {
  addMoney,
  calculateExtensionCost,
  parseRequiredMoney,
  roundMoney,
} from '../utils/money.js';
import {
  normalizeActiveSession,
  normalizeExtraItem,
  normalizeTicket,
  type NormalizedExtraItem,
  type NormalizedTicket,
} from '../utils/normalizers.js';
import {
  maskPlate,
  normalizePlate,
  validateVehiclePhotoDataUrl,
} from '../utils/vehicle.js';
import {
  cancelActiveCleaningCycleInTx,
  startCleaningCycleInTx,
} from './cleaningOps.js';

async function generateUniqueFolio(client: pg.PoolClient, now: Date): Promise<string> {
  try {
    const seq = await client.query<{ val: string }>(
      `SELECT nextval('public.ticket_folio_seq')::text AS val`
    );
    return `HL-${now.getTime()}-${seq.rows[0].val}`;
  } catch {
    // Fallback if sequence migration has not been applied yet
    const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `HL-${now.getTime()}-${rand}`;
  }
}

async function lockActiveSessionForRoom(
  client: pg.PoolClient,
  roomId: string,
  expectedSessionId?: string,
  expectedFolio?: string
) {
  const roomRes = await client.query<{
    id: string;
    number: number;
    status: RoomStatus;
    cost: string;
  }>(
    `SELECT id, number, status, cost
     FROM public.rooms
     WHERE id = $1
     FOR UPDATE`,
    [roomId]
  );

  const room = roomRes.rows[0];
  if (!room) {
    throw new HttpError(404, 'Habitación no encontrada', 'ROOM_NOT_FOUND');
  }

  const sessRes = await client.query<Record<string, any>>(
    `SELECT sessionid, room_id, folio, started_at, ends_at,
            minutes_initial, minutes_added, entry_type,
            base_cost, time_extra_cost, extras_cost, total_cost, vehicle
     FROM public.active_sessions
     WHERE room_id = $1
     FOR UPDATE`,
    [roomId]
  );

  if (sessRes.rows.length === 0) {
    throw new HttpError(400, 'No hay sesión activa para esta habitación.', 'NO_ACTIVE_SESSION');
  }
  if (sessRes.rows.length > 1) {
    throw new HttpError(
      409,
      'Estado inconsistente: múltiples sesiones activas detectadas para la habitación.',
      'DUPLICATE_ACTIVE_SESSION'
    );
  }

  const session = sessRes.rows[0];

  if (expectedSessionId && String(session.sessionid) !== expectedSessionId) {
    throw new HttpError(
      409,
      'La ocupación de esta habitación cambió. Recarga para continuar.',
      'OCCUPANCY_MISMATCH'
    );
  }
  if (expectedFolio && String(session.folio) !== expectedFolio) {
    throw new HttpError(
      409,
      'El folio activo de esta habitación cambió. Recarga para continuar.',
      'OCCUPANCY_MISMATCH'
    );
  }

  return { room, session };
}

export async function issueTicket(args: {
  roomId: string;
  minutes: number;
  entryType: EntryType;
  actorUserId: string;
  idempotencyKey: string | null;
}): Promise<{ statusCode: number; body: NormalizedTicket }> {
  const { roomId, minutes, entryType, actorUserId, idempotencyKey } = args;

  if (!roomId || typeof roomId !== 'string') {
    throw new HttpError(400, 'Habitación inválida.');
  }
  if (!isValidRentalMinutes(minutes)) {
    throw new HttpError(400, 'Duración de renta inválida. Opciones permitidas: 120, 240, 360 o 720 minutos.');
  }
  if (!isValidEntryType(entryType)) {
    throw new HttpError(400, 'Tipo de entrada inválido. Permitidos: CAR, WALKIN o TAXI.');
  }

  return withTransaction(async (client) => {
    const res = await runWithIdempotency(
      client,
      {
        key: idempotencyKey,
        operation: 'ISSUE_TICKET',
        actorUserId,
        payloadForHash: { roomId, minutes, entryType },
      },
      async () => {
        const roomRes = await client.query<{
          id: string;
          number: number;
          status: RoomStatus;
          cost: string;
        }>(
          `SELECT id, number, status, cost
           FROM public.rooms
           WHERE id = $1
           FOR UPDATE`,
          [roomId]
        );

        const room = roomRes.rows[0];
        if (!room) {
          throw new HttpError(404, 'Habitación no encontrada.');
        }
        if (room.status !== 'DISPONIBLE') {
          throw new HttpError(
            409,
            `Solo habitaciones DISPONIBLES pueden generar ticket (estado actual: ${room.status}).`,
            'ROOM_NOT_AVAILABLE'
          );
        }

        const existingSess = await client.query(
          `SELECT sessionid FROM public.active_sessions WHERE room_id = $1 FOR UPDATE`,
          [roomId]
        );
        if (existingSess.rows.length > 0) {
          throw new HttpError(
            409,
            'La habitación ya cuenta con una sesión activa.',
            'ROOM_ALREADY_OCCUPIED'
          );
        }

        const now = new Date();
        const ends = new Date(now.getTime() + minutes * 60_000);
        const folio = await generateUniqueFolio(client, now);
        const baseCost = parseRequiredMoney(room.cost, 'room.cost');

        await client.query(
          `INSERT INTO public.active_sessions (
             room_id, folio, started_at, ends_at,
             minutes_initial, minutes_added, entry_type,
             base_cost, time_extra_cost, extras_cost, total_cost,
             created_by_user
           )
           VALUES ($1, $2, $3, $4, $5, 0, $6, $7, 0, 0, $7, $8)`,
          [
            roomId,
            folio,
            now.toISOString(),
            ends.toISOString(),
            minutes,
            entryType,
            baseCost,
            actorUserId, // active_sessions.created_by_user is TEXT
          ]
        );

        const ticketRes = await client.query<Record<string, any>>(
          `INSERT INTO public.tickets (
             folio, room_id, room_number, created_at,
             minutes, entry_type,
             base_cost, time_extra_cost, extras_cost, total_cost,
             status_at_issue, created_by_user
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, 0, 0, $7, 'OCUPADA', $8::uuid)
           RETURNING *`,
          [
            folio,
            roomId,
            room.number,
            now.toISOString(),
            minutes,
            entryType,
            baseCost,
            actorUserId,
          ]
        );

        await client.query(`UPDATE public.rooms SET status = 'OCUPADA' WHERE id = $1`, [roomId]);

        await client.query(
          `INSERT INTO public.room_logs (
             room_id, room_number, type, from_status, to_status, folio, at, note, created_by_user
           )
           VALUES
             ($1, $2, 'STATUS_CHANGE', $3, 'OCUPADA', $4, $5, 'Ocupada por emisión de ticket', $6::uuid),
             ($1, $2, 'TICKET_ISSUED', NULL, NULL, $4, $5, $7, $6::uuid)`,
          [
            roomId,
            room.number,
            room.status,
            folio,
            now.toISOString(),
            actorUserId,
            `Tiempo: ${minutes} min, entrada: ${entryType}`,
          ]
        );

        // Update amount on TICKET_ISSUED log cleanly
        await client.query(
          `UPDATE public.room_logs
           SET amount = $1
           WHERE folio = $2 AND type = 'TICKET_ISSUED'`,
          [baseCost, folio]
        );

        return {
          statusCode: 201,
          body: normalizeTicket(ticketRes.rows[0]),
        };
      }
    );

    return { statusCode: res.statusCode, body: res.body };
  });
}

export async function extendRoomTime(args: {
  roomId: string;
  minutesToAdd: number;
  expectedSessionId?: string;
  expectedFolio?: string;
  actorUserId: string;
  idempotencyKey: string | null;
}) {
  const { roomId, minutesToAdd, expectedSessionId, expectedFolio, actorUserId, idempotencyKey } =
    args;

  if (!isValidExtendMinutes(minutesToAdd)) {
    throw new HttpError(
      400,
      'Duración de extensión inválida. Opciones permitidas: 30, 60, 120 o 180 minutos.'
    );
  }

  return withTransaction(async (client) => {
    const res = await runWithIdempotency(
      client,
      {
        key: idempotencyKey,
        operation: 'EXTEND_TIME',
        actorUserId,
        payloadForHash: { roomId, minutesToAdd, expectedSessionId, expectedFolio },
      },
      async () => {
        const { room, session } = await lockActiveSessionForRoom(
          client,
          roomId,
          expectedSessionId,
          expectedFolio
        );

        if (room.status !== 'OCUPADA') {
          throw new HttpError(409, 'La habitación no está ocupada.');
        }

        const baseCost = parseRequiredMoney(session.base_cost, 'base_cost');
        const currentExtraTime = parseRequiredMoney(session.time_extra_cost, 'time_extra_cost');
        const currentExtras = parseRequiredMoney(session.extras_cost, 'extras_cost');
        const initialMinutes = Number(session.minutes_initial);
        const currentAdded = Number(session.minutes_added ?? 0);

        const extraCost = calculateExtensionCost(baseCost, minutesToAdd, initialMinutes);
        const newTimeExtraCost = addMoney(currentExtraTime, extraCost);
        const newTotalCost = addMoney(baseCost, newTimeExtraCost, currentExtras);
        const newMinutesAdded = currentAdded + minutesToAdd;

        // Always extend from previously registered ends_at (including expired sessions)
        const prevEndsMs = new Date(session.ends_at).getTime();
        const newEndsIso = new Date(prevEndsMs + minutesToAdd * 60_000).toISOString();

        const updatedSess = await client.query<Record<string, any>>(
          `UPDATE public.active_sessions
           SET minutes_added = $1,
               ends_at = $2,
               time_extra_cost = $3,
               total_cost = $4
           WHERE sessionid = $5
           RETURNING *`,
          [newMinutesAdded, newEndsIso, newTimeExtraCost, newTotalCost, session.sessionid]
        );

        const ticketUpdate = await client.query(
          `UPDATE public.tickets
           SET time_extra_cost = $1,
               total_cost = $2
           WHERE folio = $3`,
          [newTimeExtraCost, newTotalCost, session.folio]
        );
        if (ticketUpdate.rowCount === 0) {
          throw new HttpError(500, 'No se pudo actualizar el ticket asociado.');
        }

        await client.query(
          `INSERT INTO public.room_logs (
             room_id, room_number, type, folio, amount, at, note, created_by_user
           )
           VALUES ($1, $2, 'TIME_EXTENDED', $3, $4, now(), $5, $6::uuid)`,
          [
            roomId,
            room.number,
            session.folio,
            extraCost,
            `Se agregaron ${minutesToAdd} min`,
            actorUserId,
          ]
        );

        return {
          statusCode: 200,
          body: {
            ok: true as const,
            folio: String(session.folio),
            extraCost,
            endsAt: newEndsIso,
            totalCost: newTotalCost,
            activeSession: normalizeActiveSession(updatedSess.rows[0]),
          },
        };
      }
    );

    return { statusCode: res.statusCode, body: res.body };
  });
}

export async function recordGeneralSale(args: {
  roomId: string;
  description: string;
  amount: number;
  expectedSessionId?: string;
  expectedFolio?: string;
  actorUserId: string;
  idempotencyKey: string | null;
}): Promise<{ statusCode: number; body: { ok: true; item: NormalizedExtraItem; totalCost: number } }> {
  const {
    roomId,
    description,
    amount,
    expectedSessionId,
    expectedFolio,
    actorUserId,
    idempotencyKey,
  } = args;

  const cleanDesc = typeof description === 'string' ? description.trim() : '';
  if (!cleanDesc || cleanDesc.length > 200) {
    throw new HttpError(400, 'Descripción requerida (máximo 200 caracteres).');
  }

  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 100_000) {
    throw new HttpError(400, 'El monto de venta debe ser un número mayor a 0 y válido.');
  }
  const saleTotal = roundMoney(numericAmount);

  return withTransaction(async (client) => {
    const res = await runWithIdempotency(
      client,
      {
        key: idempotencyKey,
        operation: 'RECORD_SALE',
        actorUserId,
        payloadForHash: {
          roomId,
          description: cleanDesc,
          amount: saleTotal,
          expectedSessionId,
          expectedFolio,
        },
      },
      async () => {
        const { room, session } = await lockActiveSessionForRoom(
          client,
          roomId,
          expectedSessionId,
          expectedFolio
        );

        if (room.status !== 'OCUPADA') {
          throw new HttpError(409, 'La habitación no está ocupada.');
        }

        const baseCost = parseRequiredMoney(session.base_cost, 'base_cost');
        const timeExtraCost = parseRequiredMoney(session.time_extra_cost, 'time_extra_cost');
        const currentExtras = parseRequiredMoney(session.extras_cost, 'extras_cost');

        const newExtrasCost = addMoney(currentExtras, saleTotal);
        const newTotalCost = addMoney(baseCost, timeExtraCost, newExtrasCost);

        const itemRes = await client.query<Record<string, any>>(
          `INSERT INTO public.extra_items (
             folio, at, name, qty, unit_price, total, created_by_user
           )
           VALUES ($1, now(), $2, 1, $3, $3, $4::uuid)
           RETURNING *`,
          [session.folio, cleanDesc, saleTotal, actorUserId]
        );

        await client.query(
          `UPDATE public.active_sessions
           SET extras_cost = $1, total_cost = $2
           WHERE sessionid = $3`,
          [newExtrasCost, newTotalCost, session.sessionid]
        );

        const ticketUpd = await client.query(
          `UPDATE public.tickets
           SET extras_cost = $1, total_cost = $2
           WHERE folio = $3`,
          [newExtrasCost, newTotalCost, session.folio]
        );
        if (ticketUpd.rowCount === 0) {
          throw new HttpError(500, 'No se pudo actualizar el total del ticket.');
        }

        await client.query(
          `INSERT INTO public.room_logs (
             room_id, room_number, type, folio, amount, at, note, created_by_user
           )
           VALUES ($1, $2, 'EXTRA_SOLD', $3, $4, now(), $5, $6::uuid)`,
          [roomId, room.number, session.folio, saleTotal, cleanDesc, actorUserId]
        );

        return {
          statusCode: 200,
          body: {
            ok: true as const,
            item: normalizeExtraItem(itemRes.rows[0]),
            totalCost: newTotalCost,
          },
        };
      }
    );

    return { statusCode: res.statusCode, body: res.body };
  });
}

export async function saveRoomVehicle(args: {
  roomId: string;
  plate: unknown;
  photoDataUrl: unknown;
  expectedSessionId?: string;
  expectedFolio?: string;
  actorUserId: string;
}) {
  const { roomId, expectedSessionId, expectedFolio, actorUserId } = args;

  let plate: string;
  let validatedPhoto: string;
  try {
    plate = normalizePlate(args.plate);
    validatedPhoto = validateVehiclePhotoDataUrl(args.photoDataUrl);
  } catch (err) {
    throw new HttpError(400, err instanceof Error ? err.message : 'Datos de vehículo inválidos.');
  }

  return withTransaction(async (client) => {
    const { room, session } = await lockActiveSessionForRoom(
      client,
      roomId,
      expectedSessionId,
      expectedFolio
    );

    if (room.status !== 'OCUPADA') {
      throw new HttpError(409, 'La habitación no está ocupada.');
    }

    const takenAt = new Date().toISOString();
    // Single source of truth for full photo is tickets.vehicle (historical record preserved).
    // active_sessions.vehicle stores lightweight metadata without duplicating base64 image data.
    const fullVehicle = { plate, photoDataUrl: validatedPhoto, takenAt };
    const sessionVehicleMeta = { plate, takenAt, hasPhoto: true };

    await client.query(
      `UPDATE public.tickets SET vehicle = $1::jsonb WHERE folio = $2`,
      [JSON.stringify(fullVehicle), session.folio]
    );

    await client.query(
      `UPDATE public.active_sessions SET vehicle = $1::jsonb WHERE sessionid = $2`,
      [JSON.stringify(sessionVehicleMeta), session.sessionid]
    );

    await client.query(
      `INSERT INTO public.room_logs (
         room_id, room_number, type, folio, at, note, created_by_user
       )
       VALUES ($1, $2, 'VEHICLE_REGISTERED', $3, now(), $4, $5::uuid)`,
      [
        roomId,
        room.number,
        session.folio,
        `Vehículo registrado (${maskPlate(plate)})`,
        actorUserId,
      ]
    );

    return {
      ok: true as const,
      vehicle: { plate, takenAt, hasPhoto: true },
    };
  });
}

export async function updateRoomStatus(args: {
  roomId: string;
  status: unknown;
  expectedSessionId?: string;
  expectedFolio?: string;
  actorUserId: string;
}) {
  const { roomId, status, expectedSessionId, expectedFolio, actorUserId } = args;

  if (!isValidRoomStatus(status)) {
    throw new HttpError(400, 'Estado de habitación inválido.');
  }

  return withTransaction(async (client) => {
    const roomRes = await client.query<{
      id: string;
      number: number;
      status: RoomStatus;
    }>(
      `SELECT id, number, status FROM public.rooms WHERE id = $1 FOR UPDATE`,
      [roomId]
    );

    const room = roomRes.rows[0];
    if (!room) {
      throw new HttpError(404, 'Habitación no encontrada.');
    }

    if (!isAllowedManualStatusTransition(room.status, status)) {
      throw new HttpError(
        room.status === 'POR ASEAR' && status === 'DISPONIBLE' ? 409 : 400,
        status === 'OCUPADA'
          ? 'Para ocupar una habitación debes generar un ticket.'
          : room.status === 'POR ASEAR' && status === 'DISPONIBLE'
            ? 'Debes completar y confirmar el checklist de limpieza para pasar a Disponible.'
            : `Transición de estado inválida (${room.status} -> ${status}).`,
        room.status === 'POR ASEAR' && status === 'DISPONIBLE'
          ? 'CLEANING_REQUIRED'
          : undefined
      );
    }

    let releasedFolio: string | null = null;
    if (room.status === 'OCUPADA') {
      const sessRes = await client.query<{ sessionid: string; folio: string }>(
        `SELECT sessionid, folio FROM public.active_sessions WHERE room_id = $1 FOR UPDATE`,
        [roomId]
      );
      const sess = sessRes.rows[0];
      if (sess) {
        if (expectedSessionId && sess.sessionid !== expectedSessionId) {
          throw new HttpError(
            409,
            'La ocupación de esta habitación cambió. Recarga antes de liberar.',
            'OCCUPANCY_MISMATCH'
          );
        }
        if (expectedFolio && sess.folio !== expectedFolio) {
          throw new HttpError(
            409,
            'El folio activo cambió. Recarga antes de liberar.',
            'OCCUPANCY_MISMATCH'
          );
        }
        releasedFolio = sess.folio;
      }
      await client.query(`DELETE FROM public.active_sessions WHERE room_id = $1`, [roomId]);
    }

    await client.query(`UPDATE public.rooms SET status = $1 WHERE id = $2`, [status, roomId]);

    if (status === 'POR ASEAR') {
      await startCleaningCycleInTx(client, roomId);
    } else if (room.status === 'POR ASEAR') {
      await cancelActiveCleaningCycleInTx(client, roomId);
    }

    await client.query(
      `INSERT INTO public.room_logs (
         room_id, room_number, type, from_status, to_status, folio, at, created_by_user
       )
       VALUES ($1, $2, 'STATUS_CHANGE', $3, $4, $5, now(), $6::uuid)`,
      [roomId, room.number, room.status, status, releasedFolio, actorUserId]
    );

    return { ok: true as const, status };
  });
}

export async function updateRoomCost(args: {
  roomId: string;
  cost: unknown;
  actorUserId: string;
}) {
  const { roomId, cost, actorUserId } = args;
  const numericCost = Number(cost);
  if (!Number.isFinite(numericCost) || numericCost <= 0 || numericCost > 100_000) {
    throw new HttpError(400, 'El precio debe ser un monto válido mayor a $0.00 MXN.');
  }
  const newCost = roundMoney(numericCost);

  return withTransaction(async (client) => {
    const roomRes = await client.query<{
      id: string;
      number: number;
      cost: string;
    }>(`SELECT id, number, cost FROM public.rooms WHERE id = $1 FOR UPDATE`, [roomId]);

    const room = roomRes.rows[0];
    if (!room) {
      throw new HttpError(404, 'Habitación no encontrada.');
    }

    const oldCost = parseRequiredMoney(room.cost, 'room.cost');
    await client.query(`UPDATE public.rooms SET cost = $1 WHERE id = $2`, [newCost, roomId]);

    await client.query(
      `INSERT INTO public.room_logs (
         room_id, room_number, type, amount, at, note, created_by_user
       )
       VALUES ($1, $2, 'PRICE_CHANGE', $3, now(), $4, $5::uuid)`,
      [
        roomId,
        room.number,
        newCost,
        `Precio base actualizado de $${oldCost.toFixed(2)} a $${newCost.toFixed(2)} MXN`,
        actorUserId,
      ]
    );

    return { ok: true as const, roomId, cost: newCost, previousCost: oldCost };
  });
}

export async function updateRoomConfig(args: {
  roomId: string;
  name: unknown;
  cost: unknown;
  baseMinutes: unknown;
  actorUserId: string;
}) {
  const { roomId, name, cost, baseMinutes, actorUserId } = args;

  const trimmedName = typeof name === 'string' ? name.trim() : '';
  if (!trimmedName || trimmedName.length > 60) {
    throw new HttpError(400, 'El nombre de la habitación es obligatorio (máximo 60 caracteres).');
  }

  const numericCost = Number(cost);
  if (!Number.isFinite(numericCost) || numericCost <= 0 || numericCost > 100_000) {
    throw new HttpError(400, 'El costo debe ser un monto válido mayor a $0.00 MXN.');
  }
  const newCost = roundMoney(numericCost);

  const parsedMinutes = Math.round(Number(baseMinutes));
  if (!Number.isFinite(parsedMinutes) || parsedMinutes <= 0 || parsedMinutes > 24 * 60) {
    throw new HttpError(400, 'El tiempo base debe ser mayor a 0 y máximo 24 horas.');
  }

  return withTransaction(async (client) => {
    const roomRes = await client.query<{
      id: string;
      number: number;
      cost: string;
    }>(`SELECT id, number, cost FROM public.rooms WHERE id = $1 FOR UPDATE`, [roomId]);

    const room = roomRes.rows[0];
    if (!room) {
      throw new HttpError(404, 'Habitación no encontrada.');
    }

    const oldCost = parseRequiredMoney(room.cost, 'room.cost');

    await client.query(
      `UPDATE public.rooms
       SET name = $1, cost = $2, base_minutes = $3
       WHERE id = $4`,
      [trimmedName, newCost, parsedMinutes, roomId]
    );

    if (oldCost !== newCost) {
      await client.query(
        `INSERT INTO public.room_logs (
           room_id, room_number, type, amount, at, note, created_by_user
         )
         VALUES ($1, $2, 'PRICE_CHANGE', $3, now(), $4, $5::uuid)`,
        [
          roomId,
          room.number,
          newCost,
          `Configuración actualizada: ${trimmedName}, costo base $${oldCost.toFixed(2)} -> $${newCost.toFixed(2)} MXN, tiempo base ${parsedMinutes} min`,
          actorUserId,
        ]
      );
    }

    return {
      ok: true as const,
      roomId,
      name: trimmedName,
      cost: newCost,
      baseMinutes: parsedMinutes,
    };
  });
}

export async function recordTicketReprint(args: {
  roomId: string;
  expectedFolio?: string;
  actorUserId: string;
}) {
  const { roomId, expectedFolio, actorUserId } = args;

  return withTransaction(async (client) => {
    const { room, session } = await lockActiveSessionForRoom(
      client,
      roomId,
      undefined,
      expectedFolio
    );

    await client.query(
      `INSERT INTO public.room_logs (
         room_id, room_number, type, folio, at, note, created_by_user
       )
       VALUES ($1, $2, 'TICKET_REPRINTED', $3, now(), 'Reimpresión de ticket', $4::uuid)`,
      [roomId, room.number, session.folio, actorUserId]
    );

    return { ok: true as const, folio: String(session.folio) };
  });
}
