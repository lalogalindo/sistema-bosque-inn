import { useEffect, useState, useCallback, useRef } from 'react';
import Grid from '@mui/material/Grid';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import CircularProgress from '@mui/material/CircularProgress';
import Alert from '@mui/material/Alert';
import Snackbar from '@mui/material/Snackbar';
import Button from '@mui/material/Button';

import { useNavigate } from 'react-router-dom';
import RoomCard from './RoomCard';
import RoomModal from './RoomModal';
import type { RoomWithSession } from './api/rooms.client';
import { getRooms } from './services/rooms.service';

type ExpiryNotification = {
  folio: string;
  message: string;
};

export default function RoomsGrid() {
  const nav = useNavigate();

  const [rooms, setRooms] = useState<RoomWithSession[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Non-blocking accessible notifications deduplicated per folio
  const notifiedFoliosRef = useRef<Set<string>>(new Set());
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

  const selectedRoom = selectedId
    ? rooms.find((r) => r.id === selectedId) ?? null
    : null;

  return (
    <Box sx={{ width: '100%', maxWidth: { sm: '100%', md: '1700px' } }}>
      <Typography component="h2" variant="h6" sx={{ mb: 2 }}>
        Habitaciones
      </Typography>

      {error && (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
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
        <Box sx={{ py: 6, display: 'flex', justifyContent: 'center' }}>
          <CircularProgress />
        </Box>
      ) : (
        <Grid container spacing={3}>
          {rooms.map((room) => (
            <Grid key={room.id} size={{ xs: 12, md: 6 }}>
              <RoomCard
                room={room}
                onClick={() => setSelectedId(room.id)}
                onExpiryWarning={handleExpiryWarning}
              />
            </Grid>
          ))}
        </Grid>
      )}

      {selectedRoom && (
        <RoomModal
          open={true}
          room={selectedRoom}
          onClose={() => setSelectedId(null)}
          onAfterChange={async (action) => {
            await load({ silent: true });

            if (action?.goToPrintFolio) {
              nav(`/print/${encodeURIComponent(action.goToPrintFolio)}`);
            }
          }}
        />
      )}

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
