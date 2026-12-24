export const ALLOWED_RENTAL_MINUTES = [120, 240, 360, 720] as const;
export const DEFAULT_RENTAL_MINUTES = 240;

export const ALLOWED_EXTEND_MINUTES = [30, 60, 120, 180] as const;
export const DEFAULT_EXTEND_MINUTES = 120;

export const ALLOWED_ENTRY_TYPES = ['CAR', 'WALKIN', 'TAXI'] as const;
export type EntryType = (typeof ALLOWED_ENTRY_TYPES)[number];

export const ALLOWED_ROOM_STATUSES = [
  'DISPONIBLE',
  'OCUPADA',
  'POR ASEAR',
  'CERRADA',
] as const;
export type RoomStatus = (typeof ALLOWED_ROOM_STATUSES)[number];

export const ALLOWED_ROLES = ['ADMIN', 'STAFF'] as const;
export type UserRole = (typeof ALLOWED_ROLES)[number];

export const RENTAL_TIME_OPTIONS = [
  { id: '2h', label: '2 horas', minutes: 120 },
  { id: '4h', label: '4 horas', minutes: 240 },
  { id: '6h', label: '6 horas', minutes: 360 },
  { id: '12h', label: '12 horas', minutes: 720 },
] as const;

export const EXTEND_TIME_OPTIONS = [
  { id: '30m', label: '30 minutos', minutes: 30 },
  { id: '1h', label: '1 hora', minutes: 60 },
  { id: '2h', label: '2 horas', minutes: 120 },
  { id: '3h', label: '3 horas', minutes: 180 },
] as const;

export function isValidRentalMinutes(minutes: unknown): minutes is number {
  return (
    typeof minutes === 'number' &&
    Number.isInteger(minutes) &&
    (ALLOWED_RENTAL_MINUTES as readonly number[]).includes(minutes)
  );
}

export function isValidExtendMinutes(minutes: unknown): minutes is number {
  return (
    typeof minutes === 'number' &&
    Number.isInteger(minutes) &&
    (ALLOWED_EXTEND_MINUTES as readonly number[]).includes(minutes)
  );
}

export function isValidEntryType(entryType: unknown): entryType is EntryType {
  return (
    typeof entryType === 'string' &&
    (ALLOWED_ENTRY_TYPES as readonly string[]).includes(entryType)
  );
}

export function isValidRoomStatus(status: unknown): status is RoomStatus {
  return (
    typeof status === 'string' &&
    (ALLOWED_ROOM_STATUSES as readonly string[]).includes(status)
  );
}

export function isValidRole(role: unknown): role is UserRole {
  return (
    typeof role === 'string' &&
    (ALLOWED_ROLES as readonly string[]).includes(role)
  );
}

/**
 * Validates allowed status transitions via PATCH /api/rooms/:id/status.
 * Note:
 * - Transitioning TO 'OCUPADA' is only allowed via POST /api/tickets.
 * - Transitioning FROM 'POR ASEAR' TO 'DISPONIBLE' is only allowed via POST /api/rooms/:id/cleaning/complete.
 */
export function isAllowedManualStatusTransition(
  fromStatus: RoomStatus,
  toStatus: RoomStatus
): boolean {
  if (toStatus === 'OCUPADA') {
    return false;
  }
  if (fromStatus === 'POR ASEAR' && toStatus === 'DISPONIBLE') {
    return false;
  }
  if (fromStatus === toStatus) {
    return false;
  }
  return ALLOWED_ROOM_STATUSES.includes(toStatus);
}
