import * as React from 'react';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';

import type { RoomStatus } from './rooms.types';
import type { RoomWithSession } from './api/rooms.client';
import RoomStatusMenu from './RoomStatusMenu';
import CleaningProgress from '../cleaning/components/CleaningProgress';
import { bosquePalette } from '../../template/shared-theme/themePrimitives';
import { formatMoneyMxn } from './utils/formatters';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

function RoomCountdown(props: {
  endsAtMs: number;
  folio: string;
  roomNumber: number;
  onExpiryWarning?: (roomNumber: number, folio: string) => void;
}) {
  const { endsAtMs, folio, roomNumber, onExpiryWarning } = props;
  const warnedFolioRef = React.useRef<string | null>(null);

  const [remainingMs, setRemainingMs] = React.useState<number>(() =>
    Math.max(0, endsAtMs - Date.now())
  );

  React.useEffect(() => {
    const tick = () => {
      const left = Math.max(0, endsAtMs - Date.now());
      setRemainingMs(left);

      if (left > 0 && left <= FIFTEEN_MINUTES_MS && warnedFolioRef.current !== folio) {
        warnedFolioRef.current = folio;
        onExpiryWarning?.(roomNumber, folio);
      }
    };

    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [endsAtMs, folio, roomNumber, onExpiryWarning]);

  const isExpired = remainingMs === 0;
  const isNearExpiry = !isExpired && remainingMs <= FIFTEEN_MINUTES_MS;

  return (
    <Stack
      direction="row"
      alignItems="center"
      spacing={0.75}
      sx={(theme) => {
        const statusColors = (theme.palette.bosque ?? bosquePalette).status;
        return {
          mt: 1,
          color: isExpired
            ? statusColors.CERRADA.fg
            : isNearExpiry
              ? statusColors.OCUPADA.fg
              : theme.palette.text.secondary,
        };
      }}
    >
      <AccessTimeRoundedIcon sx={{ fontSize: 15 }} />
      <Typography
        variant="caption"
        sx={{
          fontVariantNumeric: 'tabular-nums',
          fontWeight: isExpired || isNearExpiry ? 700 : 500,
          color: 'inherit',
        }}
      >
        {isExpired ? (
          'Tiempo vencido (00:00:00)'
        ) : (
          <>
            Restante: <strong>{formatRemaining(remainingMs)}</strong>
          </>
        )}
      </Typography>
    </Stack>
  );
}

const RoomCard = React.memo(function RoomCard(props: {
  room: RoomWithSession;
  busy?: boolean;
  onSelectStatus: (room: RoomWithSession, nextStatus: RoomStatus) => void;
  onOpenSale: (room: RoomWithSession) => void;
  onOpenCleaning?: (room: RoomWithSession) => void;
  onCompleteCleaning?: (room: RoomWithSession) => void;
  onExpiryWarning?: (roomNumber: number, folio: string) => void;
}) {
  const {
    room,
    busy = false,
    onSelectStatus,
    onOpenSale,
    onOpenCleaning,
    onCompleteCleaning,
    onExpiryWarning,
  } = props;

  const endsAtMs = room.activeSession?.endsAt
    ? new Date(room.activeSession.endsAt).getTime()
    : null;
  const folio = room.activeSession?.folio ?? null;
  const isClosed = room.status === 'CERRADA';
  const isOccupied = room.status === 'OCUPADA';
  const isCleaning = room.status === 'POR ASEAR';
  const isTaxi = isOccupied && String(room.activeSession?.entryType) === 'TAXI';
  const cleaningTotal = room.cleaningSummary?.totalTasks ?? 0;
  const cleaningCompleted = room.cleaningSummary?.completedTasks ?? 0;
  const isCleaningDone = isCleaning && cleaningTotal > 0 && cleaningCompleted >= cleaningTotal;

  return (
    <Card
      variant="outlined"
      sx={{
        borderRadius: '16px',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
      }}
    >
      {/* Franja superior de 5px según estado */}
      <Box
        sx={(theme) => ({
          height: 5,
          width: '100%',
          bgcolor: (theme.palette.bosque ?? bosquePalette).status[room.status].fg,
        })}
      />

      <CardContent sx={{ p: 2.5, display: 'flex', flexDirection: 'column', flex: 1 }}>
        <Box display="flex" justifyContent="space-between" alignItems="flex-start" gap={1.5}>
          <Box sx={{ minWidth: 0 }}>
            <Typography
              variant="overline"
              sx={{
                display: 'block',
                color: 'text.secondary',
                lineHeight: 1.2,
              }}
            >
              Habitación
            </Typography>
            <Typography
              variant="h3"
              component="h3"
              sx={{
                fontWeight: 700,
                color: 'text.primary',
                lineHeight: 1.15,
                mt: 0.25,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {room.name ? room.name : room.number}
            </Typography>
          </Box>

          <RoomStatusMenu
            status={room.status}
            roomNumber={room.number}
            loading={busy}
            onSelectStatus={(nextStatus) => onSelectStatus(room, nextStatus)}
            onOpenSale={isOccupied ? () => onOpenSale(room) : undefined}
          />
        </Box>

        <Box sx={{ mt: 2, display: 'flex', alignItems: 'baseline', gap: 0.75 }}>
          <Typography
            component="p"
            sx={{
              fontSize: '2rem',
              fontWeight: 800,
              lineHeight: 1.1,
              letterSpacing: '-0.02em',
              fontVariantNumeric: 'tabular-nums',
              color: isClosed ? 'text.secondary' : 'text.primary',
              opacity: isClosed ? 0.55 : 1,
            }}
          >
            {formatMoneyMxn(room.cost)}
          </Typography>
          <Typography
            variant="body2"
            sx={{
              color: 'text.secondary',
              opacity: isClosed ? 0.65 : 1,
            }}
          >
            MXN
          </Typography>
        </Box>

        {isOccupied && folio && (
          <Box
            sx={{
              mt: 2,
              px: 1.5,
              py: 1,
              borderRadius: '10px',
              bgcolor: 'bosque.surfaceSecondary',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
              flexWrap: 'wrap',
            }}
          >
            <Typography
              variant="caption"
              sx={{
                color: 'text.secondary',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              Folio:{' '}
              <Box component="strong" sx={{ color: 'text.primary', fontWeight: 700 }}>
                {folio}
              </Box>
            </Typography>
          </Box>
        )}

        {isTaxi && (
          <Stack
            direction="row"
            alignItems="center"
            spacing={0.75}
            sx={(theme) => ({
              mt: 1.25,
              px: 1.25,
              py: 0.75,
              borderRadius: '10px',
              bgcolor: theme.palette.bosque.status.TAXI.bg,
              color: theme.palette.bosque.status.TAXI.fg,
            })}
          >
            <WarningAmberRoundedIcon sx={{ fontSize: 16 }} />
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'inherit' }}>
              Entrada en taxi
            </Typography>
          </Stack>
        )}

        {isOccupied && endsAtMs !== null && folio && (
          <RoomCountdown
            endsAtMs={endsAtMs}
            folio={folio}
            roomNumber={room.number}
            onExpiryWarning={onExpiryWarning}
          />
        )}

        {isCleaning && (
          <Box sx={{ mt: 2 }}>
            <ButtonBase
              type="button"
              onClick={() => onOpenCleaning?.(room)}
              disabled={busy}
              aria-label={`Revisar checklist de limpieza de habitación ${room.number}`}
              sx={{
                width: '100%',
                display: 'block',
                textAlign: 'left',
                borderRadius: '10px',
                p: 0.5,
                mx: -0.5,
                transition: 'background-color 120ms ease',
                '&:hover': {
                  bgcolor: 'bosque.surfaceSecondary',
                },
              }}
            >
              <CleaningProgress
                label="Limpieza"
                completed={cleaningCompleted}
                total={cleaningTotal}
                counterSuffix="tareas"
              />
            </ButtonBase>

            <Button
              variant="outlined"
              fullWidth
              disabled={busy}
              onClick={() =>
                isCleaningDone ? onCompleteCleaning?.(room) : onOpenCleaning?.(room)
              }
              startIcon={busy ? <CircularProgress size={14} color="inherit" /> : undefined}
              sx={{
                mt: 1.5,
                minHeight: 42,
                borderRadius: '12px',
                borderColor: 'divider',
                color: 'text.primary',
                fontWeight: 700,
                bgcolor: 'background.paper',
                '&:hover': {
                  borderColor: 'text.primary',
                  bgcolor: 'bosque.surfaceSecondary',
                },
              }}
            >
              {isCleaningDone ? 'Terminar limpieza' : 'Abrir checklist'}
            </Button>
          </Box>
        )}
      </CardContent>
    </Card>
  );
});

export default RoomCard;

function formatRemaining(ms: number) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;

  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
