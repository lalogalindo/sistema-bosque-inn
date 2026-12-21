import * as React from 'react';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import CardActionArea from '@mui/material/CardActionArea';

import type { Room } from './rooms.types';
import type { RoomWithSession } from './api/rooms.client';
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

  return (
    <Typography
      variant="body2"
      sx={{ mt: 0.5, color: isExpired ? 'error.main' : 'text.primary' }}
    >
      {isExpired ? (
        <strong>Tiempo vencido (00:00:00)</strong>
      ) : (
        <>
          Tiempo restante: <strong>{formatRemaining(remainingMs)}</strong>
        </>
      )}
    </Typography>
  );
}

const RoomCard = React.memo(function RoomCard(props: {
  room: RoomWithSession;
  onClick: () => void;
  onExpiryWarning?: (roomNumber: number, folio: string) => void;
}) {
  const { room, onClick, onExpiryWarning } = props;

  const endsAtMs = room.activeSession?.endsAt
    ? new Date(room.activeSession.endsAt).getTime()
    : null;
  const folio = room.activeSession?.folio ?? null;

  return (
    <Card variant="outlined" sx={{ borderRadius: 3 }}>
      <CardActionArea onClick={onClick} sx={{ borderRadius: 3 }}>
        <CardContent>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="h6" fontWeight={700}>
              Habitación {room.number}
            </Typography>

            <Chip label={room.status} color={statusColor(room.status)} size="small" />
          </Box>

          <Typography variant="h4" fontWeight={800} sx={{ mt: 2 }}>
            {formatMoneyMxn(room.cost)}
          </Typography>

          {room.status === 'OCUPADA' && folio && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Folio: <strong>{folio}</strong>
            </Typography>
          )}

          {room.status === 'OCUPADA' && endsAtMs !== null && folio && (
            <RoomCountdown
              endsAtMs={endsAtMs}
              folio={folio}
              roomNumber={room.number}
              onExpiryWarning={onExpiryWarning}
            />
          )}
        </CardContent>
      </CardActionArea>
    </Card>
  );
});

export default RoomCard;

function statusColor(
  status: Room['status']
): 'success' | 'warning' | 'error' | 'default' {
  switch (status) {
    case 'DISPONIBLE':
      return 'success';
    case 'OCUPADA':
      return 'warning';
    case 'POR ASEAR':
      return 'default';
    case 'CERRADA':
      return 'error';
    default:
      return 'default';
  }
}

function formatRemaining(ms: number) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;

  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
