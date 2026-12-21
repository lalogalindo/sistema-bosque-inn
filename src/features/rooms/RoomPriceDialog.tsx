import * as React from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { RoomLog } from './rooms.api.types';
import { logsApi } from './api/logs.client';
import { updateRoomCost } from './services/rooms.service';
import { formatMoneyMxn, roundMoney } from './utils/formatters';

export default function RoomPriceDialog(props: {
  open: boolean;
  roomId: string;
  roomNumber: number;
  currentCost: number;
  onClose: () => void;
  onUpdated: () => Promise<void> | void;
}) {
  const { open, roomId, roomNumber, currentCost, onClose, onUpdated } = props;

  const [costInput, setCostInput] = React.useState(String(currentCost));
  const [confirmStep, setConfirmStep] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [history, setHistory] = React.useState<RoomLog[]>([]);
  const [loadingHistory, setLoadingHistory] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setCostInput(currentCost.toFixed(2));
    setConfirmStep(false);
    setError(null);
    setSaving(false);

    let active = true;
    setLoadingHistory(true);
    logsApi
      .list({ roomId })
      .then((logs) => {
        if (!active) return;
        setHistory(logs.filter((l) => l.type === 'PRICE_CHANGE').slice(0, 8));
      })
      .catch(() => {
        if (active) setHistory([]);
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });

    return () => {
      active = false;
    };
  }, [open, roomId, currentCost]);

  const parsedCost = Number(costInput);
  const isValidCost =
    costInput.trim() !== '' &&
    Number.isFinite(parsedCost) &&
    parsedCost > 0 &&
    parsedCost <= 100_000;
  const roundedCost = isValidCost ? roundMoney(parsedCost) : null;

  async function handleConfirmSave() {
    if (!isValidCost || roundedCost === null) {
      setError('Ingresa un precio válido mayor a $0.00 MXN.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateRoomCost(roomId, roundedCost);
      await onUpdated();
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'No se pudo actualizar el precio.');
      setConfirmStep(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="xs">
      <DialogTitle>Precio — Habitación {roomNumber}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}

          <Typography variant="body2" color="text.secondary">
            Precio actual: <strong>{formatMoneyMxn(currentCost)} MXN</strong>
          </Typography>

          {!confirmStep ? (
            <TextField
              label="Nuevo precio base"
              type="number"
              value={costInput}
              onChange={(e) => setCostInput(e.target.value)}
              fullWidth
              slotProps={{
                input: {
                  startAdornment: <InputAdornment position="start">$</InputAdornment>,
                  endAdornment: <InputAdornment position="end">MXN</InputAdornment>,
                },
                htmlInput: { min: 1, max: 100000, step: 0.5 },
              }}
              helperText="Aplica únicamente a rentas futuras."
            />
          ) : (
            <Alert severity="warning">
              ¿Confirmas cambiar el precio de Habitación {roomNumber} de{' '}
              <strong>{formatMoneyMxn(currentCost)} MXN</strong> a{' '}
              <strong>{roundedCost !== null ? formatMoneyMxn(roundedCost) : '—'} MXN</strong>?
              Los tickets y sesiones activas conservarán su monto original.
            </Alert>
          )}

          <Divider />
          <Box>
            <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 0.5 }}>
              Historial de cambios de precio
            </Typography>
            {loadingHistory ? (
              <CircularProgress size={18} />
            ) : history.length === 0 ? (
              <Typography variant="caption" color="text.secondary">
                Sin cambios registrados recientemente.
              </Typography>
            ) : (
              <List dense disablePadding>
                {history.map((item) => (
                  <ListItem key={item.id} disableGutters>
                    <ListItemText
                      primary={item.note || formatMoneyMxn(item.amount ?? 0)}
                      secondary={`${new Date(item.at).toLocaleString('es-MX')}${
                        item.actor ? ` · ${item.actor}` : ''
                      }`}
                    />
                  </ListItem>
                ))}
              </List>
            )}
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button
          onClick={confirmStep ? () => setConfirmStep(false) : onClose}
          disabled={saving}
        >
          {confirmStep ? 'Volver' : 'Cancelar'}
        </Button>
        {!confirmStep ? (
          <Button
            variant="contained"
            disabled={!isValidCost || roundedCost === currentCost}
            onClick={() => setConfirmStep(true)}
          >
            Continuar
          </Button>
        ) : (
          <Button variant="contained" onClick={handleConfirmSave} disabled={saving}>
            {saving ? <CircularProgress size={20} /> : 'Confirmar precio'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
