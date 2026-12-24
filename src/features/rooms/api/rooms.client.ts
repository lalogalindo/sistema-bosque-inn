import { http } from '../../../api/httpClient';
import type { CleaningSummary } from '../../cleaning/cleaning.types';
import type { Room, RoomStatus } from '../rooms.types';
import type { ActiveSession, EntryType, VehicleInfo } from '../rooms.api.types';
import { parseStrictMoney } from '../utils/formatters';

export type RoomWithSession = Room & {
  activeSession: ActiveSession | null;
  cleaningSummary?: CleaningSummary | null;
};

export function normalizeActiveSession(raw: Record<string, any>): ActiveSession {
  const sessionId = raw.sessionId ?? raw.sessionid;
  if (!sessionId) {
    throw new Error('Sesión activa inválida: falta identificador de sesión.');
  }
  const folio = raw.folio;
  if (!folio) {
    throw new Error('Sesión activa inválida: falta folio.');
  }
  const roomId = raw.roomId ?? raw.room_id;
  const startedAt = raw.startedAt ?? raw.started_at;
  const endsAt = raw.endsAt ?? raw.ends_at;
  const minutesInitial = Number(raw.minutesInitial ?? raw.minutes_initial);
  const minutesAdded = Number(raw.minutesAdded ?? raw.minutes_added ?? 0);

  if (!startedAt || !endsAt || !Number.isFinite(minutesInitial) || minutesInitial <= 0) {
    throw new Error('Sesión activa inválida: tiempos incompletos.');
  }

  return {
    sessionId: String(sessionId),
    roomId: String(roomId ?? ''),
    folio: String(folio),
    startedAt: String(startedAt),
    endsAt: String(endsAt),
    minutesInitial,
    minutesAdded: Number.isFinite(minutesAdded) ? minutesAdded : 0,
    entryType: (raw.entryType ?? raw.entry_type) as EntryType,
    baseCost: parseStrictMoney(raw.baseCost ?? raw.base_cost, 'baseCost'),
    timeExtraCost: parseStrictMoney(raw.timeExtraCost ?? raw.time_extra_cost, 'timeExtraCost'),
    extrasCost: parseStrictMoney(raw.extrasCost ?? raw.extras_cost, 'extrasCost'),
    totalCost: parseStrictMoney(raw.totalCost ?? raw.total_cost, 'totalCost'),
    vehicle: raw.vehicle
      ? {
          plate: String(raw.vehicle.plate ?? ''),
          takenAt: String(raw.vehicle.takenAt ?? raw.vehicle.taken_at ?? ''),
          hasPhoto: Boolean(raw.vehicle.hasPhoto ?? raw.vehicle.photoDataUrl),
          photoDataUrl:
            typeof raw.vehicle.photoDataUrl === 'string'
              ? raw.vehicle.photoDataUrl
              : undefined,
        }
      : undefined,
  };
}

export function normalizeRoom(raw: Record<string, any>): RoomWithSession {
  if (Array.isArray(raw.active_sessions) && raw.active_sessions.length > 1) {
    throw new Error(`Habitación ${raw.number}: múltiples sesiones activas detectadas.`);
  }

  const rawSession =
    raw.activeSession ??
    (Array.isArray(raw.active_sessions) ? raw.active_sessions[0] : null) ??
    null;

  const rawCleaning = raw.cleaningSummary;
  const cleaningSummary: CleaningSummary | null =
    rawCleaning && typeof rawCleaning === 'object' && typeof rawCleaning.cycleId === 'string'
      ? {
          cycleId: String(rawCleaning.cycleId),
          totalTasks: Number(rawCleaning.totalTasks ?? 0),
          completedTasks: Number(rawCleaning.completedTasks ?? 0),
          startedAt: String(rawCleaning.startedAt ?? ''),
        }
      : null;

  return {
    id: String(raw.id),
    number: Number(raw.number),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : undefined,
    status: raw.status as RoomStatus,
    cost: parseStrictMoney(raw.cost, 'room.cost'),
    baseMinutes:
      raw.baseMinutes !== undefined || raw.base_minutes !== undefined
        ? Number(raw.baseMinutes ?? raw.base_minutes)
        : undefined,
    activeSession: rawSession ? normalizeActiveSession(rawSession) : null,
    cleaningSummary,
  };
}

export const roomsApi = {
  list: (signal?: AbortSignal) =>
    http
      .get<Record<string, any>[]>('/api/rooms', { signal })
      .then((rows) => rows.map(normalizeRoom)),

  getVehicle: (roomId: string, signal?: AbortSignal) =>
    http.get<VehicleInfo | null>(`/api/rooms/${encodeURIComponent(roomId)}/vehicle`, { signal }),

  setStatus: (
    roomId: string,
    status: RoomStatus,
    occupancy?: { expectedSessionId?: string; expectedFolio?: string }
  ) =>
    http.patch<{ ok: true; status: RoomStatus }>(
      `/api/rooms/${encodeURIComponent(roomId)}/status`,
      { status, ...occupancy }
    ),

  setCost: (roomId: string, cost: number) =>
    http.patch<{ ok: true; roomId: string; cost: number; previousCost: number }>(
      `/api/rooms/${encodeURIComponent(roomId)}/cost`,
      { cost }
    ),

  updateConfig: (
    roomId: string,
    body: { name: string; cost: number; baseMinutes: number }
  ) =>
    http.patch<{
      ok: true;
      roomId: string;
      name: string;
      cost: number;
      baseMinutes: number;
    }>(`/api/rooms/${encodeURIComponent(roomId)}/config`, body),
};
