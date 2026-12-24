import type { EntryType, RoomStatus } from '../config/businessRules.js';
import { parseRequiredMoney } from './money.js';

export type NormalizedVehicleSummary = {
  plate: string;
  takenAt: string;
  hasPhoto: boolean;
  photoDataUrl?: string;
};

export type NormalizedActiveSession = {
  sessionId: string;
  roomId: string;
  folio: string;
  startedAt: string;
  endsAt: string;
  minutesInitial: number;
  minutesAdded: number;
  entryType: EntryType;
  baseCost: number;
  timeExtraCost: number;
  extrasCost: number;
  totalCost: number;
  vehicle?: NormalizedVehicleSummary;
};

export type NormalizedCleaningSummary = {
  cycleId: string;
  totalTasks: number;
  completedTasks: number;
  startedAt: string;
};

export type NormalizedRoom = {
  id: string;
  number: number;
  name?: string;
  status: RoomStatus;
  cost: number;
  baseMinutes?: number;
  activeSession: NormalizedActiveSession | null;
  cleaningSummary: NormalizedCleaningSummary | null;
};

export type NormalizedTicket = {
  folio: string;
  roomId: string;
  roomNumber: number;
  createdAt: string;
  minutes: number;
  entryType: EntryType;
  baseCost: number;
  timeExtraCost: number;
  extrasCost: number;
  totalCost: number;
  statusAtIssue: RoomStatus;
  vehicle?: NormalizedVehicleSummary;
};

export type NormalizedExtraItem = {
  id: string;
  folio: string;
  at: string;
  name: string;
  qty: number;
  unitPrice: number;
  total: number;
};

function normalizeVehicle(
  raw: any,
  includePhoto: boolean
): NormalizedVehicleSummary | undefined {
  if (!raw || typeof raw !== 'object' || !raw.plate) return undefined;
  const summary: NormalizedVehicleSummary = {
    plate: String(raw.plate),
    takenAt: String(raw.takenAt ?? raw.taken_at ?? ''),
    hasPhoto: Boolean(raw.hasPhoto ?? raw.photoDataUrl),
  };
  if (includePhoto && typeof raw.photoDataUrl === 'string' && raw.photoDataUrl) {
    summary.photoDataUrl = raw.photoDataUrl;
  }
  return summary;
}

export function normalizeActiveSession(
  raw: Record<string, any>,
  opts: { includePhoto?: boolean } = {}
): NormalizedActiveSession {
  const sessionId = raw.sessionId ?? raw.sessionid;
  if (!sessionId) {
    throw new Error('Active session missing sessionId');
  }
  return {
    sessionId: String(sessionId),
    roomId: String(raw.roomId ?? raw.room_id),
    folio: String(raw.folio),
    startedAt: new Date(raw.startedAt ?? raw.started_at).toISOString(),
    endsAt: new Date(raw.endsAt ?? raw.ends_at).toISOString(),
    minutesInitial: Number(raw.minutesInitial ?? raw.minutes_initial),
    minutesAdded: Number(raw.minutesAdded ?? raw.minutes_added ?? 0),
    entryType: (raw.entryType ?? raw.entry_type) as EntryType,
    baseCost: parseRequiredMoney(raw.baseCost ?? raw.base_cost, 'base_cost'),
    timeExtraCost: parseRequiredMoney(raw.timeExtraCost ?? raw.time_extra_cost, 'time_extra_cost'),
    extrasCost: parseRequiredMoney(raw.extrasCost ?? raw.extras_cost, 'extras_cost'),
    totalCost: parseRequiredMoney(raw.totalCost ?? raw.total_cost, 'total_cost'),
    vehicle: normalizeVehicle(raw.vehicle, Boolean(opts.includePhoto)),
  };
}

export function normalizeRoom(
  raw: Record<string, any>,
  sessionRaw?: Record<string, any> | null,
  cleaningSummary?: NormalizedCleaningSummary | null
): NormalizedRoom {
  const baseMinutesRaw = raw.baseMinutes ?? raw.base_minutes;
  return {
    id: String(raw.id),
    number: Number(raw.number),
    ...(typeof raw.name === 'string' && raw.name.trim() ? { name: raw.name.trim() } : {}),
    status: raw.status as RoomStatus,
    cost: parseRequiredMoney(raw.cost, 'room.cost'),
    ...(baseMinutesRaw !== undefined && baseMinutesRaw !== null
      ? { baseMinutes: Number(baseMinutesRaw) }
      : {}),
    activeSession: sessionRaw ? normalizeActiveSession(sessionRaw, { includePhoto: false }) : null,
    cleaningSummary: cleaningSummary ?? null,
  };
}

export function normalizeTicket(
  raw: Record<string, any>,
  opts: { includePhoto?: boolean } = {}
): NormalizedTicket {
  return {
    folio: String(raw.folio),
    roomId: String(raw.roomId ?? raw.room_id),
    roomNumber: Number(raw.roomNumber ?? raw.room_number),
    createdAt: new Date(raw.createdAt ?? raw.created_at).toISOString(),
    minutes: Number(raw.minutes),
    entryType: (raw.entryType ?? raw.entry_type) as EntryType,
    baseCost: parseRequiredMoney(raw.baseCost ?? raw.base_cost, 'base_cost'),
    timeExtraCost: parseRequiredMoney(raw.timeExtraCost ?? raw.time_extra_cost, 'time_extra_cost'),
    extrasCost: parseRequiredMoney(raw.extrasCost ?? raw.extras_cost, 'extras_cost'),
    totalCost: parseRequiredMoney(raw.totalCost ?? raw.total_cost, 'total_cost'),
    statusAtIssue: (raw.statusAtIssue ?? raw.status_at_issue) as RoomStatus,
    vehicle: normalizeVehicle(raw.vehicle, Boolean(opts.includePhoto)),
  };
}

export function normalizeExtraItem(raw: Record<string, any>): NormalizedExtraItem {
  return {
    id: String(raw.id),
    folio: String(raw.folio),
    at: new Date(raw.at).toISOString(),
    name: String(raw.name),
    qty: Number(raw.qty),
    unitPrice: parseRequiredMoney(raw.unitPrice ?? raw.unit_price, 'unit_price'),
    total: parseRequiredMoney(raw.total, 'total'),
  };
}
