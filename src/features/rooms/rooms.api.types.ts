import type { RoomStatus } from './rooms.types';

export type EntryType = 'CAR' | 'WALKIN' | 'TAXI';

export type TimeOption = {
  id: string;
  label: string;
  minutes: number;
};

export type VehicleInfo = {
  plate: string;
  takenAt: string;
  hasPhoto?: boolean;
  photoDataUrl?: string;
};

export type Ticket = {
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
  vehicle?: VehicleInfo;
};

export type TicketWithExtras = Ticket & {
  extras: ExtraItem[];
};

export type ActiveSession = {
  sessionId: string;
  roomId?: string;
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

  vehicle?: VehicleInfo;
};

export type ExtraItem = {
  id: string;
  folio?: string;
  at: string;
  name: string;
  qty: number;
  unitPrice: number;
  total: number;
};

export type RoomLogEventType =
  | 'STATUS_CHANGE'
  | 'TICKET_ISSUED'
  | 'TICKET_REPRINTED'
  | 'TIME_EXTENDED'
  | 'EXTRA_SOLD'
  | 'VEHICLE_REGISTERED'
  | 'PRICE_CHANGE';

export type RoomLog = {
  id: string;
  at: string;
  roomId: string;
  roomNumber: number;
  type: RoomLogEventType;
  fromStatus?: RoomStatus;
  toStatus?: RoomStatus;
  folio?: string;
  note?: string;
  amount?: number;
  actor?: string;
};

export type HotelConfig = {
  currency: 'MXN';
  timezone?: string;
  roomsCount: number;
  rentalTimeOptions: TimeOption[];
  extendTimeOptions: TimeOption[];
};
