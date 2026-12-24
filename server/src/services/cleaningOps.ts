import type pg from 'pg';
import type { RoomStatus } from '../config/businessRules.js';
import { HttpError } from '../db/idempotency.js';
import { getDbPool, withTransaction } from '../db/pool.js';
import { parseRequiredMoney } from '../utils/money.js';

export type CleaningTask = {
  id: string;
  name: string;
  position: number;
  createdAt: string;
  updatedAt: string;
};

export type CleaningChecklistItem = {
  id: string;
  name: string;
  position: number;
  completed: boolean;
  completedAt: string | null;
  completedBy: string | null;
};

export type CleaningSummary = {
  cycleId: string;
  totalTasks: number;
  completedTasks: number;
  startedAt: string;
};

export type RoomCleaningCycle = {
  id: string;
  roomId: string;
  roomNumber: number;
  roomName?: string;
  roomCost: number;
  roomStatus: RoomStatus;
  startedAt: string;
  completedAt: string | null;
  completedBy: string | null;
  checklist: CleaningChecklistItem[];
  totalTasks: number;
  completedTasks: number;
};

export type TemplateTaskInput = {
  id?: string;
  name: string;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateTemplateTasks(rawTasks: unknown): Array<{ id?: string; name: string }> {
  if (!Array.isArray(rawTasks)) {
    throw new HttpError(400, 'La plantilla de tareas debe ser una lista válida.');
  }
  if (rawTasks.length === 0) {
    throw new HttpError(400, 'La plantilla debe contener al menos una tarea.');
  }
  if (rawTasks.length > 50) {
    throw new HttpError(400, 'La plantilla no puede tener más de 50 tareas.');
  }

  const seenIds = new Set<string>();
  const validated: Array<{ id?: string; name: string }> = [];

  for (let i = 0; i < rawTasks.length; i += 1) {
    const item = rawTasks[i];
    if (!item || typeof item !== 'object') {
      throw new HttpError(400, `La tarea #${i + 1} tiene un formato inválido.`);
    }

    const rawName = (item as Record<string, unknown>).name;
    const trimmedName = typeof rawName === 'string' ? rawName.trim() : '';
    if (!trimmedName) {
      throw new HttpError(400, `El nombre de la tarea #${i + 1} no puede estar vacío.`);
    }
    if (trimmedName.length > 120) {
      throw new HttpError(400, `El nombre de la tarea #${i + 1} excede 120 caracteres.`);
    }

    const rawId = (item as Record<string, unknown>).id;
    let validId: string | undefined;
    if (typeof rawId === 'string' && rawId.trim()) {
      const normalizedId = rawId.trim();
      if (UUID_REGEX.test(normalizedId)) {
        if (seenIds.has(normalizedId)) {
          throw new HttpError(400, 'La plantilla contiene identificadores duplicados.');
        }
        seenIds.add(normalizedId);
        validId = normalizedId;
      }
    }

    validated.push({ id: validId, name: trimmedName });
  }

  return validated;
}

export function normalizeChecklist(raw: unknown): CleaningChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `task-${idx + 1}`;
      const name = typeof obj.name === 'string' ? obj.name : '';
      const position = Number.isFinite(Number(obj.position)) ? Number(obj.position) : idx + 1;
      const completed = Boolean(obj.completed);
      const completedAt = typeof obj.completedAt === 'string' ? obj.completedAt : null;
      const completedBy = typeof obj.completedBy === 'string' ? obj.completedBy : null;
      return {
        id,
        name,
        position,
        completed,
        completedAt,
        completedBy,
      };
    })
    .filter((item): item is CleaningChecklistItem => item !== null)
    .sort((a, b) => a.position - b.position);
}

export function buildChecklistSnapshot(
  tasks: Array<{ id: string; name: string; position: number }>
): CleaningChecklistItem[] {
  return [...tasks]
    .sort((a, b) => a.position - b.position)
    .map((t, index) => ({
      id: String(t.id),
      name: String(t.name),
      position: index + 1,
      completed: false,
      completedAt: null,
      completedBy: null,
    }));
}

export function summarizeChecklist(checklist: CleaningChecklistItem[]): {
  totalTasks: number;
  completedTasks: number;
  isComplete: boolean;
} {
  const totalTasks = checklist.length;
  const completedTasks = checklist.reduce((acc, item) => acc + (item.completed ? 1 : 0), 0);
  return {
    totalTasks,
    completedTasks,
    isComplete: totalTasks > 0 && completedTasks === totalTasks,
  };
}

export function applyTaskToggleToChecklist(
  checklist: CleaningChecklistItem[],
  taskId: string,
  completed: boolean,
  actorUserId: string,
  nowIso: string
): CleaningChecklistItem[] {
  let found = false;
  const updated = checklist.map((item) => {
    if (item.id !== taskId) return item;
    found = true;
    return {
      ...item,
      completed,
      completedAt: completed ? nowIso : null,
      completedBy: completed ? actorUserId : null,
    };
  });

  if (!found) {
    throw new HttpError(404, 'Tarea de limpieza no encontrada en el ciclo activo.', 'TASK_NOT_FOUND');
  }

  return updated;
}

export function assertChecklistComplete(checklist: CleaningChecklistItem[]): void {
  const { totalTasks, completedTasks, isComplete } = summarizeChecklist(checklist);
  if (totalTasks === 0) {
    throw new HttpError(
      409,
      'El ciclo de limpieza no tiene tareas asignadas. Contacta al administrador.',
      'CLEANING_EMPTY'
    );
  }
  if (!isComplete) {
    const remaining = totalTasks - completedTasks;
    throw new HttpError(
      409,
      remaining === 1
        ? 'Falta 1 tarea por completar antes de finalizar la limpieza.'
        : `Faltan ${remaining} tareas por completar antes de finalizar la limpieza.`,
      'CLEANING_INCOMPLETE'
    );
  }
}

function normalizeTaskRow(row: Record<string, any>): CleaningTask {
  return {
    id: String(row.id),
    name: String(row.name),
    position: Number(row.position),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function buildCycleResponse(
  room: { id: string; number: number; name?: string | null; status: RoomStatus; cost: string | number },
  cycleRow: Record<string, any>
): RoomCleaningCycle {
  const checklist = normalizeChecklist(cycleRow.checklist);
  const summary = summarizeChecklist(checklist);
  return {
    id: String(cycleRow.id),
    roomId: String(room.id),
    roomNumber: Number(room.number),
    ...(typeof room.name === 'string' && room.name.trim() ? { roomName: room.name.trim() } : {}),
    roomCost: parseRequiredMoney(room.cost, 'room.cost'),
    roomStatus: room.status,
    startedAt: new Date(cycleRow.started_at).toISOString(),
    completedAt: cycleRow.completed_at ? new Date(cycleRow.completed_at).toISOString() : null,
    completedBy: cycleRow.completed_by ? String(cycleRow.completed_by) : null,
    checklist,
    totalTasks: summary.totalTasks,
    completedTasks: summary.completedTasks,
  };
}

export async function listCleaningTemplate(): Promise<CleaningTask[]> {
  const res = await getDbPool().query<Record<string, any>>(
    `SELECT id, name, position, created_at, updated_at
     FROM public.cleaning_tasks
     ORDER BY position ASC, created_at ASC`
  );
  return res.rows.map(normalizeTaskRow);
}

export async function saveCleaningTemplate(rawTasks: unknown): Promise<CleaningTask[]> {
  const validated = validateTemplateTasks(rawTasks);

  return withTransaction(async (client) => {
    const existingRes = await client.query<{ id: string }>(
      `SELECT id FROM public.cleaning_tasks FOR UPDATE`
    );
    const existingIds = new Set(existingRes.rows.map((r) => String(r.id)));

    const keptIds: string[] = [];

    for (let i = 0; i < validated.length; i += 1) {
      const task = validated[i];
      const position = i + 1;

      if (task.id && existingIds.has(task.id)) {
        await client.query(
          `UPDATE public.cleaning_tasks
           SET name = $1, position = $2, updated_at = now()
           WHERE id = $3::uuid`,
          [task.name, position, task.id]
        );
        keptIds.push(task.id);
      } else {
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO public.cleaning_tasks (name, position)
           VALUES ($1, $2)
           RETURNING id`,
          [task.name, position]
        );
        keptIds.push(String(inserted.rows[0].id));
      }
    }

    if (keptIds.length > 0) {
      await client.query(
        `DELETE FROM public.cleaning_tasks
         WHERE NOT (id = ANY($1::uuid[]))`,
        [keptIds]
      );
    }

    const finalRes = await client.query<Record<string, any>>(
      `SELECT id, name, position, created_at, updated_at
       FROM public.cleaning_tasks
       ORDER BY position ASC, created_at ASC`
    );

    return finalRes.rows.map(normalizeTaskRow);
  });
}

export async function cancelActiveCleaningCycleInTx(
  client: pg.PoolClient,
  roomId: string
): Promise<void> {
  await client.query(
    `UPDATE public.room_cleaning
     SET cancelled_at = now()
     WHERE room_id = $1
       AND completed_at IS NULL
       AND cancelled_at IS NULL`,
    [roomId]
  );
}

export async function startCleaningCycleInTx(
  client: pg.PoolClient,
  roomId: string
): Promise<Record<string, any>> {
  // Close any stale active cycle before starting a fresh one
  await cancelActiveCleaningCycleInTx(client, roomId);

  const tasksRes = await client.query<{ id: string; name: string; position: number }>(
    `SELECT id, name, position
     FROM public.cleaning_tasks
     ORDER BY position ASC, created_at ASC`
  );

  if (tasksRes.rows.length === 0) {
    throw new HttpError(
      409,
      'No hay tareas configuradas en la plantilla de limpieza. Contacta al administrador.',
      'CLEANING_TEMPLATE_EMPTY'
    );
  }

  const snapshot = buildChecklistSnapshot(tasksRes.rows);

  const inserted = await client.query<Record<string, any>>(
    `INSERT INTO public.room_cleaning (room_id, checklist, started_at)
     VALUES ($1, $2::jsonb, now())
     RETURNING id, room_id, checklist, started_at, completed_at, completed_by`,
    [roomId, JSON.stringify(snapshot)]
  );

  return inserted.rows[0];
}

export async function getActiveCleaningSummaries(
  pool: pg.Pool
): Promise<Map<string, CleaningSummary>> {
  const map = new Map<string, CleaningSummary>();
  try {
    const res = await pool.query<{
      id: string;
      room_id: string;
      started_at: string;
      total_tasks: number;
      completed_tasks: number;
    }>(
      `SELECT
         rc.id,
         rc.room_id,
         rc.started_at,
         jsonb_array_length(rc.checklist)::int AS total_tasks,
         COALESCE(
           (
             SELECT COUNT(*)::int
             FROM jsonb_array_elements(rc.checklist) AS elem
             WHERE (elem->>'completed')::boolean IS TRUE
           ),
           0
         ) AS completed_tasks
       FROM public.room_cleaning rc
       WHERE rc.completed_at IS NULL
         AND rc.cancelled_at IS NULL`
    );

    for (const row of res.rows) {
      map.set(String(row.room_id), {
        cycleId: String(row.id),
        totalTasks: Number(row.total_tasks),
        completedTasks: Number(row.completed_tasks),
        startedAt: new Date(row.started_at).toISOString(),
      });
    }
  } catch (err: any) {
    // Backwards-compatible during rollout if migration has not been executed yet
    if (err?.code === '42P01') {
      return map;
    }
    throw err;
  }

  return map;
}

export async function getRoomCleaningCycle(roomId: string): Promise<RoomCleaningCycle> {
  return withTransaction(async (client) => {
    const roomRes = await client.query<{
      id: string;
      number: number;
      name: string | null;
      status: RoomStatus;
      cost: string;
    }>(
      `SELECT id, number, name, status, cost
       FROM public.rooms
       WHERE id = $1
       FOR UPDATE`,
      [roomId]
    );

    const room = roomRes.rows[0];
    if (!room) {
      throw new HttpError(404, 'Habitación no encontrada.', 'ROOM_NOT_FOUND');
    }

    if (room.status !== 'POR ASEAR') {
      throw new HttpError(
        409,
        `La habitación ${room.number} no está en estado Por asear (estado actual: ${room.status}).`,
        'ROOM_NOT_CLEANING'
      );
    }

    const activeRes = await client.query<Record<string, any>>(
      `SELECT id, room_id, checklist, started_at, completed_at, completed_by
       FROM public.room_cleaning
       WHERE room_id = $1
         AND completed_at IS NULL
         AND cancelled_at IS NULL
       FOR UPDATE`,
      [roomId]
    );

    const cycleRow = activeRes.rows[0] ?? (await startCleaningCycleInTx(client, roomId));
    return buildCycleResponse(room, cycleRow);
  });
}

export async function toggleCleaningTask(args: {
  roomId: string;
  taskId: string;
  completed: unknown;
  actorUserId: string;
}): Promise<RoomCleaningCycle> {
  const { roomId, taskId, completed, actorUserId } = args;

  if (typeof completed !== 'boolean') {
    throw new HttpError(400, 'El estado de la tarea debe ser booleano.');
  }
  if (!taskId || typeof taskId !== 'string') {
    throw new HttpError(400, 'Identificador de tarea inválido.');
  }

  return withTransaction(async (client) => {
    const roomRes = await client.query<{
      id: string;
      number: number;
      name: string | null;
      status: RoomStatus;
      cost: string;
    }>(
      `SELECT id, number, name, status, cost
       FROM public.rooms
       WHERE id = $1
       FOR UPDATE`,
      [roomId]
    );

    const room = roomRes.rows[0];
    if (!room) {
      throw new HttpError(404, 'Habitación no encontrada.', 'ROOM_NOT_FOUND');
    }
    if (room.status !== 'POR ASEAR') {
      throw new HttpError(
        409,
        `La habitación ${room.number} ya no está en estado Por asear.`,
        'ROOM_NOT_CLEANING'
      );
    }

    const cycleRes = await client.query<Record<string, any>>(
      `SELECT id, room_id, checklist, started_at, completed_at, completed_by
       FROM public.room_cleaning
       WHERE room_id = $1
         AND completed_at IS NULL
         AND cancelled_at IS NULL
       FOR UPDATE`,
      [roomId]
    );

    const cycleRow = cycleRes.rows[0];
    if (!cycleRow) {
      throw new HttpError(
        409,
        'No hay un ciclo de limpieza activo para esta habitación.',
        'NO_ACTIVE_CLEANING'
      );
    }

    const currentChecklist = normalizeChecklist(cycleRow.checklist);
    const updatedChecklist = applyTaskToggleToChecklist(
      currentChecklist,
      taskId,
      completed,
      actorUserId,
      new Date().toISOString()
    );

    const updatedRes = await client.query<Record<string, any>>(
      `UPDATE public.room_cleaning
       SET checklist = $1::jsonb
       WHERE id = $2::uuid
       RETURNING id, room_id, checklist, started_at, completed_at, completed_by`,
      [JSON.stringify(updatedChecklist), cycleRow.id]
    );

    return buildCycleResponse(room, updatedRes.rows[0]);
  });
}

export async function completeRoomCleaning(args: {
  roomId: string;
  actorUserId: string;
}): Promise<{ ok: true; status: 'DISPONIBLE'; cycleId: string }> {
  const { roomId, actorUserId } = args;

  return withTransaction(async (client) => {
    const roomRes = await client.query<{
      id: string;
      number: number;
      status: RoomStatus;
    }>(
      `SELECT id, number, status
       FROM public.rooms
       WHERE id = $1
       FOR UPDATE`,
      [roomId]
    );

    const room = roomRes.rows[0];
    if (!room) {
      throw new HttpError(404, 'Habitación no encontrada.', 'ROOM_NOT_FOUND');
    }
    if (room.status !== 'POR ASEAR') {
      throw new HttpError(
        409,
        `La habitación ${room.number} no está en estado Por asear (estado actual: ${room.status}).`,
        'ROOM_NOT_CLEANING'
      );
    }

    const cycleRes = await client.query<Record<string, any>>(
      `SELECT id, room_id, checklist, started_at, completed_at, completed_by
       FROM public.room_cleaning
       WHERE room_id = $1
         AND completed_at IS NULL
         AND cancelled_at IS NULL
       FOR UPDATE`,
      [roomId]
    );

    const cycleRow = cycleRes.rows[0];
    if (!cycleRow) {
      throw new HttpError(
        409,
        'No existe un ciclo de limpieza activo para completar.',
        'NO_ACTIVE_CLEANING'
      );
    }

    const checklist = normalizeChecklist(cycleRow.checklist);
    assertChecklistComplete(checklist);

    await client.query(
      `UPDATE public.room_cleaning
       SET completed_at = now(), completed_by = $2::uuid
       WHERE id = $1::uuid`,
      [cycleRow.id, actorUserId]
    );

    await client.query(
      `UPDATE public.rooms
       SET status = 'DISPONIBLE'
       WHERE id = $1`,
      [roomId]
    );

    await client.query(
      `INSERT INTO public.room_logs (
         room_id, room_number, type, from_status, to_status, at, note, created_by_user
       )
       VALUES ($1, $2, 'STATUS_CHANGE', 'POR ASEAR', 'DISPONIBLE', now(), 'Limpieza completada', $3::uuid)`,
      [roomId, room.number, actorUserId]
    );

    return {
      ok: true as const,
      status: 'DISPONIBLE' as const,
      cycleId: String(cycleRow.id),
    };
  });
}
