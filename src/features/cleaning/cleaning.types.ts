import type { RoomStatus } from '../rooms/rooms.types';

export type CleaningTaskTemplate = {
  id: string;
  name: string;
  position: number;
  createdAt: string;
  updatedAt: string;
};

export type CleaningTaskTemplateDraft = {
  id?: string;
  clientKey: string;
  name: string;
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

export type CompleteCleaningResponse = {
  ok: true;
  status: 'DISPONIBLE';
  cycleId: string;
};
