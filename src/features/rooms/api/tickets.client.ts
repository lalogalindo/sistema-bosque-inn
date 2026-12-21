import { createIdempotencyKey, http } from '../../../api/httpClient';
import type {
  Ticket,
  TicketWithExtras,
  EntryType,
  ExtraItem,
  VehicleInfo,
} from '../rooms.api.types';
import { parseStrictMoney } from '../utils/formatters';

export function normalizeTicket(raw: Record<string, any>): Ticket {
  if (!raw || !raw.folio) {
    throw new Error('Ticket inválido: falta folio.');
  }
  const minutes = Number(raw.minutes);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    throw new Error('Ticket inválido: duración faltante.');
  }

  return {
    folio: String(raw.folio),
    roomId: String(raw.roomId ?? raw.room_id ?? ''),
    roomNumber: Number(raw.roomNumber ?? raw.room_number),
    createdAt: String(raw.createdAt ?? raw.created_at),
    minutes,
    entryType: (raw.entryType ?? raw.entry_type) as EntryType,
    baseCost: parseStrictMoney(raw.baseCost ?? raw.base_cost, 'baseCost'),
    timeExtraCost: parseStrictMoney(raw.timeExtraCost ?? raw.time_extra_cost, 'timeExtraCost'),
    extrasCost: parseStrictMoney(raw.extrasCost ?? raw.extras_cost, 'extrasCost'),
    totalCost: parseStrictMoney(raw.totalCost ?? raw.total_cost, 'totalCost'),
    statusAtIssue: (raw.statusAtIssue ?? raw.status_at_issue) as Ticket['statusAtIssue'],
    vehicle: raw.vehicle,
  };
}

export function normalizeExtra(raw: Record<string, any>): ExtraItem {
  return {
    id: String(raw.id),
    folio: raw.folio ? String(raw.folio) : undefined,
    at: String(raw.at),
    name: String(raw.name),
    qty: Number(raw.qty),
    unitPrice: parseStrictMoney(raw.unitPrice ?? raw.unit_price, 'unitPrice'),
    total: parseStrictMoney(raw.total, 'total'),
  };
}

export const ticketsApi = {
  create: (
    body: { roomId: string; minutes: number; entryType: EntryType },
    idempotencyKey?: string
  ) =>
    http
      .post<Record<string, any>>('/api/tickets', body, {
        idempotencyKey: idempotencyKey ?? createIdempotencyKey('ticket'),
      })
      .then(normalizeTicket),

  getByFolio: (folio: string, signal?: AbortSignal) =>
    http
      .get<Record<string, any>>(`/api/tickets/${encodeURIComponent(folio)}`, { signal })
      .then(normalizeTicket),

  getForPrint: (folio: string, signal?: AbortSignal): Promise<TicketWithExtras> =>
    http
      .get<Record<string, any>>(`/api/tickets/${encodeURIComponent(folio)}?includeExtras=true`, {
        signal,
      })
      .then((raw) => ({
        ...normalizeTicket(raw),
        extras: Array.isArray(raw.extras) ? raw.extras.map(normalizeExtra) : [],
      })),

  getActiveByRoom: (roomId: string) =>
    http
      .get<Record<string, any> | null>(`/api/rooms/${encodeURIComponent(roomId)}/ticket`)
      .then((raw) => (raw ? normalizeTicket(raw) : null)),

  getExtras: (folio: string, signal?: AbortSignal) =>
    http
      .get<Record<string, any>[]>(`/api/tickets/${encodeURIComponent(folio)}/extras`, { signal })
      .then((rows) => rows.map(normalizeExtra)),

  reprint: (roomId: string, expectedFolio?: string) =>
    http.post<{ ok: true; folio: string }>(
      `/api/rooms/${encodeURIComponent(roomId)}/reprint`,
      expectedFolio ? { expectedFolio } : {}
    ),

  extendTime: (
    roomId: string,
    minutesToAdd: number,
    opts?: { expectedSessionId?: string; expectedFolio?: string; idempotencyKey?: string }
  ) =>
    http.post<{ ok: true; folio: string; extraCost: number; endsAt: string; totalCost: number }>(
      `/api/rooms/${encodeURIComponent(roomId)}/extend`,
      {
        minutesToAdd,
        expectedSessionId: opts?.expectedSessionId,
        expectedFolio: opts?.expectedFolio,
      },
      { idempotencyKey: opts?.idempotencyKey ?? createIdempotencyKey('extend') }
    ),

  saleOpen: (
    roomId: string,
    description: string,
    amount: number,
    opts?: { expectedSessionId?: string; expectedFolio?: string; idempotencyKey?: string }
  ) =>
    http.post<{ ok: true; item: ExtraItem; totalCost: number }>(
      `/api/rooms/${encodeURIComponent(roomId)}/sales`,
      {
        description,
        amount,
        expectedSessionId: opts?.expectedSessionId,
        expectedFolio: opts?.expectedFolio,
      },
      { idempotencyKey: opts?.idempotencyKey ?? createIdempotencyKey('sale') }
    ),

  saveVehicle: (
    roomId: string,
    plate: string,
    photoDataUrl: string,
    opts?: { expectedSessionId?: string; expectedFolio?: string }
  ) =>
    http.post<{ ok: true; vehicle: VehicleInfo }>(
      `/api/rooms/${encodeURIComponent(roomId)}/vehicle`,
      {
        plate,
        photoDataUrl,
        expectedSessionId: opts?.expectedSessionId,
        expectedFolio: opts?.expectedFolio,
      }
    ),
};
