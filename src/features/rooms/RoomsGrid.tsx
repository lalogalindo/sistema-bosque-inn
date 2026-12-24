import { useEffect, useState, useCallback, useRef } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CircularProgress from '@mui/material/CircularProgress';
import Alert from '@mui/material/Alert';
import Snackbar from '@mui/material/Snackbar';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';

import { useNavigate } from 'react-router-dom';
import RoomCard from './RoomCard';
import RoomModal from './RoomModal';
import { ROOM_STATUS_OPTIONS } from './RoomStatusMenu';
import type { RoomStatus } from './rooms.types';
import type { RoomWithSession } from './api/rooms.client';
import { getRooms, updateRoomStatus } from './services/rooms.service';
import { useToast } from '../dashboard/ToastContext';
import CleaningModal from '../cleaning/components/CleaningModal';
import { cleaningService } from '../cleaning/cleaning.service';
import type { CleaningSummary } from '../cleaning/cleaning.types';

type ExpiryNotification = {
  folio: string;
  message: string;
};

type ExitOccupiedConfirm = {
  room: RoomWithSession;
  nextStatus: RoomStatus;
};

export default function RoomsGrid() {
  const nav = useNavigate();
  const { showToast } = useToast();

  const [rooms, setRooms] = useState<RoomWithSession[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cleaningRoomId, setCleaningRoomId] = useState<string | null>(null);
  const [busyRooms, setBusyRooms] = useState<Record<string, boolean>>({});
  const [confirmExit, setConfirmExit] = useState<ExitOccupiedConfirm | null>(null);
  const [confirmingExit, setConfirmingExit] = useState(false);

  // Non-blocking accessible notifications deduplicated per folio
  const notifiedFoliosRef = useRef<Set<string>>(new Set());
  const inFlightRef = useRef<Set<string>>(new Set());
  const [notification, setNotification] = useState<ExpiryNotification | null>(null);

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    try {
      if (!opts?.silent) {
        setInitialLoading((prev) => prev);
      }
      setError(null);

      const data = await getRooms();
      const sortedRooms = [...data].sort((a, b) => a.number - b.number);
      setRooms(sortedRooms);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error cargando habitaciones');
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Silent refresh when window regains focus or becomes visible
  useEffect(() => {
    const onFocus = () => {
      void load({ silent: true });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void load({ silent: true });
      }
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [load]);

  const handleExpiryWarning = useCallback((roomNumber: number, folio: string) => {
    const storageKey = `alert15_${folio}`;
    if (notifiedFoliosRef.current.has(folio)) return;
    try {
      if (sessionStorage.getItem(storageKey)) {
        notifiedFoliosRef.current.add(folio);
        return;
      }
      sessionStorage.setItem(storageKey, '1');
    } catch {
      // ignore storage errors
    }
    notifiedFoliosRef.current.add(folio);
    setNotification({
      folio,
      message: `Habitación ${roomNumber}: quedan menos de 15 minutos (folio ${folio}).`,
    });
  }, []);

  const executeStatusChange = useCallback(
    async (room: RoomWithSession, nextStatus: RoomStatus) => {
      if (inFlightRef.current.has(room.id)) return;
      inFlightRef.current.add(room.id);
      setBusyRooms((prev) => ({ ...prev, [room.id]: true }));
      setError(null);

      try {
        await updateRoomStatus(room.id, nextStatus, {
          expectedSessionId: room.activeSession?.sessionId,
          expectedFolio: room.activeSession?.folio,
        });
        await load({ silent: true });
        showToast(`Habitación ${room.number} → ${nextStatus}`);

        // Automatically open CleaningModal after OCUPADA -> POR ASEAR
        if (room.status === 'OCUPADA' && nextStatus === 'POR ASEAR') {
          setCleaningRoomId(room.id);
        }
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'No se pudo cambiar el estado.';
        setError(msg);
        await load({ silent: true });
      } finally {
        inFlightRef.current.delete(room.id);
        setBusyRooms((prev) => {
          const next = { ...prev };
          delete next[room.id];
          return next;
        });
      }
    },
    [load, showToast]
  );

  const handleSelectStatus = useCallback(
    (room: RoomWithSession, nextStatus: RoomStatus) => {
      if (nextStatus === room.status) return;

      // Selecting OCUPADA opens check-in modal without modifying status prematurely
      if (nextStatus === 'OCUPADA') {
        setSelectedId(room.id);
        return;
      }

      // Leaving OCUPADA requires explicit confirmation before closing active session
      if (room.status === 'OCUPADA') {
        setConfirmExit({ room, nextStatus });
        return;
      }

      // Direct status transitions between DISPONIBLE, POR ASEAR and CERRADA
      void executeStatusChange(room, nextStatus);
    },
    [executeStatusChange]
  );

  const handleOpenSale = useCallback((room: RoomWithSession) => {
    setSelectedId(room.id);
  }, []);

  const handleOpenCleaning = useCallback((room: RoomWithSession) => {
    setCleaningRoomId(room.id);
  }, []);

  const handleCleaningSummaryChange = useCallback(
    (roomId: string, summary: CleaningSummary) => {
      setRooms((prev) =>
        prev.map((r) => (r.id === roomId ? { ...r, cleaningSummary: summary } : r))
      );
    },
    []
  );

  const handleCompleteCleaningFromCard = useCallback(
    async (room: RoomWithSession) => {
      if (inFlightRef.current.has(room.id)) return;
      inFlightRef.current.add(room.id);
      setBusyRooms((prev) => ({ ...prev, [room.id]: true }));
      setError(null);

      try {
        await cleaningService.completeCleaning(room.id);
        await load({ silent: true });
        showToast(`Habitación ${room.number} → DISPONIBLE`);
      } catch (e: unknown) {
        const msg =
          e instanceof Error
            ? e.message
            : 'No se pudo finalizar la limpieza de la habitación.';
        setError(msg);
        await load({ silent: true });
      } finally {
        inFlightRef.current.delete(room.id);
        setBusyRooms((prev) => {
          const next = { ...prev };
          delete next[room.id];
          return next;
        });
      }
    },
    [load, showToast]
  );

  const handleConfirmExit = async () => {
    if (!confirmExit || confirmingExit) return;
    setConfirmingExit(true);
    try {
      await executeStatusChange(confirmExit.room, confirmExit.nextStatus);
      setConfirmExit(null);
    } finally {
      setConfirmingExit(false);
    }
  };

  const selectedRoom = selectedId
    ? rooms.find((r) => r.id === selectedId) ?? null
    : null;

  const cleaningRoom = cleaningRoomId
    ? rooms.find((r) => r.id === cleaningRoomId) ?? null
    : null;

  return (
    <Box sx={{ width: '100%' }}>
      {/* Título grande serif + leyenda superior de cuatro estados */}
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'flex-end' }}
        spacing={1.5}
        sx={{ mb: 3 }}
      >
        <Typography component="h1" variant="h1" sx={{ color: 'text.primary' }}>
          Habitaciones
        </Typography>

        <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
          {ROOM_STATUS_OPTIONS.map((opt) => (
            <Stack key={opt.value} direction="row" alignItems="center" spacing={0.75}>
              <Box
                sx={(theme) => ({
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  bgcolor: theme.palette.bosque.status[opt.value].fg,
                  flexShrink: 0,
                })}
              />
              <Typography variant="body2" sx={{ color: 'text.secondary', fontSize: '0.84rem' }}>
                {opt.label}
              </Typography>
            </Stack>
          ))}
        </Stack>
      </Stack>

      {error && (
        <Alert
          severity="error"
          sx={{ mb: 2.5 }}
          action={
            <Button color="inherit" size="small" onClick={() => load()}>
              Reintentar
            </Button>
          }
        >
          {error}
        </Alert>
      )}

      {initialLoading ? (
        <Box sx={{ py: 8, display: 'flex', justifyContent: 'center' }}>
          <CircularProgress />
        </Box>
      ) : (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: '1fr',
              sm: 'repeat(auto-fill, minmax(340px, 1fr))',
            },
            gap: 2.5,
          }}
        >
          {rooms.map((room) => (
            <RoomCard
              key={room.id}
              room={room}
              busy={Boolean(busyRooms[room.id])}
              onSelectStatus={handleSelectStatus}
              onOpenSale={handleOpenSale}
              onOpenCleaning={handleOpenCleaning}
              onCompleteCleaning={handleCompleteCleaningFromCard}
              onExpiryWarning={handleExpiryWarning}
            />
          ))}
        </Box>
      )}

      {selectedRoom && (
        <RoomModal
          open={true}
          room={selectedRoom}
          onClose={() => setSelectedId(null)}
          onAfterChange={async (action) => {
            await load({ silent: true });

            if (action?.openCleaningRoomId) {
              setCleaningRoomId(action.openCleaningRoomId);
            }

            if (action?.goToPrintFolio) {
              nav(`/print/${encodeURIComponent(action.goToPrintFolio)}`);
            }
          }}
        />
      )}

      <CleaningModal
        open={Boolean(cleaningRoom)}
        room={cleaningRoom}
        onClose={() => setCleaningRoomId(null)}
        onCompleted={() => load({ silent: true })}
        onSummaryChange={handleCleaningSummaryChange}
      />

      {/* Confirmación para salir de OCUPADA */}
      <Dialog
        open={Boolean(confirmExit)}
        onClose={confirmingExit ? undefined : () => setConfirmExit(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontFamily: 'inherit', fontWeight: 700 }}>
          ¿Cambiar habitación {confirmExit?.room.number}?
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            La habitación cambiará de <strong>OCUPADA</strong> a{' '}
            <strong>{confirmExit?.nextStatus}</strong>. Se cerrará la sesión activa
            {confirmExit?.room.activeSession?.folio
              ? ` (folio ${confirmExit.room.activeSession.folio})`
              : ''}
            , conservando el ticket y todos los movimientos registrados.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, bgcolor: 'bosque.surfaceSecondary' }}>
          <Button onClick={() => setConfirmExit(null)} disabled={confirmingExit}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            onClick={handleConfirmExit}
            disabled={confirmingExit}
          >
            {confirmingExit ? <CircularProgress size={18} color="inherit" /> : 'Confirmar cambio'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Alerta no bloqueante de 15 minutos */}
      <Snackbar
        open={Boolean(notification)}
        autoHideDuration={8000}
        onClose={() => setNotification(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert
          onClose={() => setNotification(null)}
          severity="warning"
          variant="filled"
          role="status"
          aria-live="polite"
        >
          {notification?.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
