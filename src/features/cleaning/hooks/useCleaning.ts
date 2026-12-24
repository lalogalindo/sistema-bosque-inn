import { useCallback, useEffect, useRef, useState } from 'react';
import { cleaningService } from '../cleaning.service';
import type {
  CleaningChecklistItem,
  CleaningSummary,
  RoomCleaningCycle,
} from '../cleaning.types';

function toSummary(cycle: RoomCleaningCycle): CleaningSummary {
  return {
    cycleId: cycle.id,
    totalTasks: cycle.totalTasks,
    completedTasks: cycle.completedTasks,
    startedAt: cycle.startedAt,
  };
}

function recount(checklist: CleaningChecklistItem[]) {
  const totalTasks = checklist.length;
  const completedTasks = checklist.reduce((acc, item) => acc + (item.completed ? 1 : 0), 0);
  return { totalTasks, completedTasks };
}

export function useCleaning(options: {
  roomId: string | null;
  open: boolean;
  onSummaryChange?: (roomId: string, summary: CleaningSummary) => void;
}) {
  const { roomId, open, onSummaryChange } = options;

  const [cycle, setCycle] = useState<RoomCleaningCycle | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingTaskIds, setPendingTaskIds] = useState<Set<string>>(() => new Set());
  const [completing, setCompleting] = useState(false);

  const pendingRef = useRef<Set<string>>(new Set());
  const completingRef = useRef(false);
  const onSummaryChangeRef = useRef(onSummaryChange);
  onSummaryChangeRef.current = onSummaryChange;

  const load = useCallback(async (targetRoomId: string, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const data = await cleaningService.getRoomCleaning(targetRoomId, signal);
      if (signal?.aborted) return;
      setCycle(data);
      onSummaryChangeRef.current?.(targetRoomId, toSummary(data));
    } catch (err: unknown) {
      if (signal?.aborted) return;
      setError(err instanceof Error ? err.message : 'No se pudo cargar el checklist de limpieza.');
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!open || !roomId) {
      setCycle(null);
      setError(null);
      setLoading(false);
      pendingRef.current.clear();
      setPendingTaskIds(new Set());
      completingRef.current = false;
      setCompleting(false);
      return;
    }

    const controller = new AbortController();
    void load(roomId, controller.signal);
    return () => controller.abort();
  }, [open, roomId, load]);

  const toggleTask = useCallback(
    async (taskId: string, nextCompleted: boolean) => {
      if (!roomId || completingRef.current || pendingRef.current.has(taskId)) {
        return;
      }

      pendingRef.current.add(taskId);
      setPendingTaskIds(new Set(pendingRef.current));
      setError(null);

      // Optimistic update for this specific task
      setCycle((prev) => {
        if (!prev) return prev;
        const nextChecklist = prev.checklist.map((item) =>
          item.id === taskId ? { ...item, completed: nextCompleted } : item
        );
        const counts = recount(nextChecklist);
        const updated: RoomCleaningCycle = {
          ...prev,
          checklist: nextChecklist,
          totalTasks: counts.totalTasks,
          completedTasks: counts.completedTasks,
        };
        onSummaryChangeRef.current?.(roomId, toSummary(updated));
        return updated;
      });

      try {
        const serverCycle = await cleaningService.toggleTask(roomId, taskId, nextCompleted);
        pendingRef.current.delete(taskId);
        setPendingTaskIds(new Set(pendingRef.current));

        setCycle((prev) => {
          if (!prev) return serverCycle;
          // Preserve optimistic state for any OTHER tasks still in flight
          const mergedChecklist = serverCycle.checklist.map((serverItem) => {
            if (pendingRef.current.has(serverItem.id)) {
              const localItem = prev.checklist.find((x) => x.id === serverItem.id);
              return localItem ?? serverItem;
            }
            return serverItem;
          });
          const counts = recount(mergedChecklist);
          const merged: RoomCleaningCycle = {
            ...serverCycle,
            checklist: mergedChecklist,
            totalTasks: counts.totalTasks,
            completedTasks: counts.completedTasks,
          };
          onSummaryChangeRef.current?.(roomId, toSummary(merged));
          return merged;
        });
      } catch (err: unknown) {
        pendingRef.current.delete(taskId);
        setPendingTaskIds(new Set(pendingRef.current));

        // Revert only this task on persistence failure
        setCycle((prev) => {
          if (!prev) return prev;
          const revertedChecklist = prev.checklist.map((item) =>
            item.id === taskId ? { ...item, completed: !nextCompleted } : item
          );
          const counts = recount(revertedChecklist);
          const reverted: RoomCleaningCycle = {
            ...prev,
            checklist: revertedChecklist,
            totalTasks: counts.totalTasks,
            completedTasks: counts.completedTasks,
          };
          onSummaryChangeRef.current?.(roomId, toSummary(reverted));
          return reverted;
        });

        setError(
          err instanceof Error
            ? err.message
            : 'No se pudo guardar el cambio de la tarea. Intenta nuevamente.'
        );
      }
    },
    [roomId]
  );

  const completeCleaning = useCallback(async () => {
    if (!roomId || completingRef.current || pendingRef.current.size > 0) {
      return false;
    }

    completingRef.current = true;
    setCompleting(true);
    setError(null);

    try {
      await cleaningService.completeCleaning(roomId);
      return true;
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo finalizar la limpieza. Verifica que todas las tareas estén completadas.'
      );
      return false;
    } finally {
      completingRef.current = false;
      setCompleting(false);
    }
  }, [roomId]);

  const reload = useCallback(() => {
    if (!roomId) return;
    void load(roomId);
  }, [roomId, load]);

  const totalTasks = cycle?.totalTasks ?? 0;
  const completedTasks = cycle?.completedTasks ?? 0;
  const remainingTasks = Math.max(0, totalTasks - completedTasks);
  const isComplete = totalTasks > 0 && remainingTasks === 0;
  const hasPendingUpdates = pendingTaskIds.size > 0;

  return {
    cycle,
    loading,
    error,
    pendingTaskIds,
    hasPendingUpdates,
    completing,
    totalTasks,
    completedTasks,
    remainingTasks,
    isComplete,
    toggleTask,
    completeCleaning,
    reload,
  };
}
