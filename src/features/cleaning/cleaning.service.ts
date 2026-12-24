import { http } from '../../api/httpClient';
import type {
  CleaningTaskTemplate,
  CompleteCleaningResponse,
  RoomCleaningCycle,
} from './cleaning.types';

export const cleaningService = {
  getTemplate: (signal?: AbortSignal) =>
    http.get<CleaningTaskTemplate[]>('/api/cleaning/template', { signal }),

  saveTemplate: (tasks: Array<{ id?: string; name: string }>) =>
    http.put<CleaningTaskTemplate[]>('/api/cleaning/template', { tasks }),

  getRoomCleaning: (roomId: string, signal?: AbortSignal) =>
    http.get<RoomCleaningCycle>(
      `/api/rooms/${encodeURIComponent(roomId)}/cleaning`,
      { signal }
    ),

  toggleTask: (roomId: string, taskId: string, completed: boolean) =>
    http.patch<RoomCleaningCycle>(
      `/api/rooms/${encodeURIComponent(roomId)}/cleaning/tasks/${encodeURIComponent(taskId)}`,
      { completed }
    ),

  completeCleaning: (roomId: string) =>
    http.post<CompleteCleaningResponse>(
      `/api/rooms/${encodeURIComponent(roomId)}/cleaning/complete`
    ),
};
