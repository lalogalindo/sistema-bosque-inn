import * as React from 'react';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Alert from '@mui/material/Alert';
import TextField from '@mui/material/TextField';
import MenuItem from '@mui/material/MenuItem';
import Divider from '@mui/material/Divider';
import Box from '@mui/material/Box';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import CircularProgress from '@mui/material/CircularProgress';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import PhotoCameraOutlinedIcon from '@mui/icons-material/PhotoCameraOutlined';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';

import { ApiError, createIdempotencyKey } from '../../api/httpClient';
import { getCurrentUser } from '../auth/auth.store';
import type { RoomStatus } from './rooms.types';
import type { EntryType, Ticket, TimeOption } from './rooms.api.types';
import type { RoomWithSession } from './api/rooms.client';
import {
  createTicket,
  getActiveTicketForRoom,
  logReprint,
  extendTimeForRoom,
  sellGeneralExtraForRoom,
  saveVehicleForRoom,
} from './services/tickets.service';
import { getRoomVehicle, updateRoomStatus } from './services/rooms.service';
import { getConfig } from './services/config.service';
import { readPlateFromImageDataUrl } from './plateOcr';
import RoomPriceDialog from './RoomPriceDialog';
import { useToast } from '../dashboard/ToastContext';
import { bosquePalette } from '../../template/shared-theme/themePrimitives';
import {
  calculateExtensionPreview,
  formatExactDuration,
  formatMoneyMxn,
  formatTimeInTimezone,
  pickDefaultMinutesByValue,
} from './utils/formatters';

const DEFAULT_RENTAL_MINUTES = 240;
const DEFAULT_EXTEND_MINUTES = 120;

const ENTRY_OPTIONS: Array<{ value: EntryType; label: string; isTaxi?: boolean }> = [
  { value: 'CAR', label: 'En coche' },
  { value: 'WALKIN', label: 'Caminando' },
  { value: 'TAXI', label: 'En taxi', isTaxi: true },
];

const BACKUP_STATUS_ACTIONS: Array<{ value: RoomStatus; label: string }> = [
  { value: 'DISPONIBLE', label: 'Disponible' },
  { value: 'POR ASEAR', label: 'Por asear' },
  { value: 'CERRADA', label: 'Cerrada' },
];

function MetricTile({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <Box
      sx={{
        p: 1.5,
        borderRadius: '12px',
        bgcolor: highlight ? 'bosque.primary' : 'bosque.surfaceSecondary',
        color: highlight ? '#ffffff' : 'text.primary',
        border: '1px solid',
        borderColor: highlight ? 'bosque.primary' : 'divider',
      }}
    >
      <Typography
        variant="overline"
        sx={{
          display: 'block',
          fontSize: '0.65rem',
          color: highlight ? 'bosque.sidebarText' : 'text.secondary',
          lineHeight: 1.2,
        }}
      >
        {label}
      </Typography>
      <Typography
        variant="subtitle1"
        sx={{
          fontWeight: 700,
          mt: 0.35,
          fontVariantNumeric: 'tabular-nums',
          color: 'inherit',
        }}
      >
        {value}
      </Typography>
    </Box>
  );
}

export default function RoomModal(props: {
  open: boolean;
  room: RoomWithSession;
  onClose: () => void;
  onAfterChange: (action?: {
    goToPrintFolio?: string;
    openCleaningRoomId?: string;
  }) => Promise<void> | void;
}) {
  const { open, room, onClose, onAfterChange } = props;
  const { showToast } = useToast();
  const user = getCurrentUser();
  const isAdmin = user?.role === 'ADMIN';

  // Config state (single getConfig call per modal opening)
  const [rentalOptions, setRentalOptions] = React.useState<TimeOption[]>([]);
  const [extendOptions, setExtendOptions] = React.useState<TimeOption[]>([]);
  const [timezone, setTimezone] = React.useState<string>('America/Mexico_City');
  const [configLoading, setConfigLoading] = React.useState(false);
  const [configError, setConfigError] = React.useState<string | null>(null);
  const [configRetryNonce, setConfigRetryNonce] = React.useState(0);

  // User selections
  const [minutes, setMinutes] = React.useState<number | null>(null);
  const [minutesTouched, setMinutesTouched] = React.useState(false);
  const [entryType, setEntryType] = React.useState<EntryType>('CAR');

  const [minutesToAdd, setMinutesToAdd] = React.useState<number | null>(null);
  const [extendTouched, setExtendTouched] = React.useState(false);

  // Occupied modal tabs: 0 = Tiempo y ventas, 1 = Placas
  const [occupiedTab, setOccupiedTab] = React.useState(0);

  // Open sale
  const [saleDesc, setSaleDesc] = React.useState('');
  const [saleAmount, setSaleAmount] = React.useState<string>('50');

  // Vehicle & OCR
  const [vehiclePhoto, setVehiclePhoto] = React.useState<string>('');
  const [plate, setPlate] = React.useState<string>('');
  const [readingPlate, setReadingPlate] = React.useState(false);
  const [plateEditedManually, setPlateEditedManually] = React.useState(false);

  // Partial completion when ticket succeeded but vehicle upload failed
  const [partialTicket, setPartialTicket] = React.useState<Ticket | null>(null);

  // Price editor (ADMIN only)
  const [priceDialogOpen, setPriceDialogOpen] = React.useState(false);

  // Operation state & double-submit protection
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const submittingRef = React.useRef(false);
  const ocrSeqRef = React.useRef(0);
  const ticketIdemKeyRef = React.useRef<string>(createIdempotencyKey('ticket'));

  const effectiveStatus: RoomStatus = partialTicket ? 'OCUPADA' : room.status;
  const isDisponible = room.status === 'DISPONIBLE' && !partialTicket;
  const isOcupada = room.status === 'OCUPADA' && !partialTicket;
  const preferredBaseMinutes = room.baseMinutes ?? DEFAULT_RENTAL_MINUTES;

  // Reset form state ONLY when opening modal or switching to a different room
  React.useEffect(() => {
    if (!open) return;

    ocrSeqRef.current += 1;
    submittingRef.current = false;
    ticketIdemKeyRef.current = createIdempotencyKey('ticket');

    setError(null);
    setLoading(false);
    setPartialTicket(null);
    setEntryType('CAR');
    setOccupiedTab(0);
    setMinutes(null);
    setMinutesTouched(false);
    setMinutesToAdd(null);
    setExtendTouched(false);
    setSaleDesc('');
    setSaleAmount('50');
    setPlateEditedManually(false);
    setReadingPlate(false);

    const existingVehicle = room.activeSession?.vehicle;
    setPlate(existingVehicle?.plate ?? '');
    setVehiclePhoto(existingVehicle?.photoDataUrl ?? '');
  }, [open, room.id]);

  // Fetch vehicle photo lazily only for occupied rooms that have a stored photo
  React.useEffect(() => {
    if (!open || room.status !== 'OCUPADA' || !room.activeSession?.vehicle?.hasPhoto) {
      return;
    }
    const controller = new AbortController();
    getRoomVehicle(room.id, controller.signal)
      .then((v) => {
        if (!v || controller.signal.aborted) return;
        setVehiclePhoto((prev) => prev || v.photoDataUrl || '');
        setPlate((prev) => prev || v.plate || '');
      })
      .catch(() => {
        // Non-blocking: plate metadata is still shown
      });
    return () => controller.abort();
  }, [open, room.id, room.status, room.activeSession?.folio, room.activeSession?.vehicle?.hasPhoto]);

  // Single getConfig() request per modal opening / retry
  React.useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setConfigLoading(true);
    setConfigError(null);

    getConfig(controller.signal)
      .then((cfg) => {
        if (controller.signal.aborted) return;
        const rOpts = Array.isArray(cfg.rentalTimeOptions) ? cfg.rentalTimeOptions : [];
        const eOpts = Array.isArray(cfg.extendTimeOptions) ? cfg.extendTimeOptions : [];
        setRentalOptions(rOpts);
        setExtendOptions(eOpts);
        if (cfg.timezone) setTimezone(cfg.timezone);

        setMinutes((prev) => {
          if (minutesTouched && prev !== null && rOpts.some((o) => o.minutes === prev)) {
            return prev;
          }
          return pickDefaultMinutesByValue(rOpts, preferredBaseMinutes);
        });

        setMinutesToAdd((prev) => {
          if (extendTouched && prev !== null && eOpts.some((o) => o.minutes === prev)) {
            return prev;
          }
          return pickDefaultMinutesByValue(eOpts, DEFAULT_EXTEND_MINUTES);
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setRentalOptions([]);
        setExtendOptions([]);
        setMinutes(null);
        setMinutesToAdd(null);
        setConfigError(
          err instanceof Error
            ? err.message
            : 'No se pudo cargar la configuración de tiempos.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setConfigLoading(false);
        }
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, room.id, configRetryNonce, preferredBaseMinutes]);

  // Reset ticket idempotency key when user changes selection parameters
  React.useEffect(() => {
    ticketIdemKeyRef.current = createIdempotencyKey('ticket');
  }, [room.id, minutes, entryType]);

  function fileToDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(new Error('No se pudo leer el archivo de imagen.'));
      r.readAsDataURL(file);
    });
  }

  async function handleVehiclePhotoChange(file?: File) {
    if (!file) return;
    setError(null);
    const seq = ++ocrSeqRef.current;

    try {
      const dataUrl = await fileToDataUrl(file);
      if (ocrSeqRef.current !== seq) return;
      setVehiclePhoto(dataUrl);
      setPlateEditedManually(false);

      setReadingPlate(true);
      const detected = await readPlateFromImageDataUrl(dataUrl);
      if (ocrSeqRef.current !== seq) return;
      if (detected) {
        setPlate((prev) => (plateEditedManually && prev.trim() ? prev : detected));
      }
    } catch (e: unknown) {
      if (ocrSeqRef.current === seq) {
        setError(e instanceof Error ? e.message : 'No se pudo procesar la foto.');
      }
    } finally {
      if (ocrSeqRef.current === seq) {
        setReadingPlate(false);
      }
    }
  }

  async function handleReadPlateAgain() {
    if (!vehiclePhoto) return;
    setError(null);
    const seq = ++ocrSeqRef.current;
    setReadingPlate(true);
    try {
      const detected = await readPlateFromImageDataUrl(vehiclePhoto);
      if (ocrSeqRef.current !== seq) return;
      if (detected) {
        setPlate(detected);
        setPlateEditedManually(false);
      }
    } catch (e: unknown) {
      if (ocrSeqRef.current === seq) {
        setError(e instanceof Error ? e.message : 'No se pudo leer la placa.');
      }
    } finally {
      if (ocrSeqRef.current === seq) {
        setReadingPlate(false);
      }
    }
  }

  async function handleConflictRefresh(err: unknown) {
    if (err instanceof ApiError && err.status === 409) {
      await onAfterChange();
    }
  }

  async function runExclusive(fn: () => Promise<void>) {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      await fn();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error al procesar la operación.');
      await handleConflictRefresh(e);
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  }

  const isRentalConfigValid =
    !configLoading &&
    !configError &&
    minutes !== null &&
    rentalOptions.some((o) => o.minutes === minutes);

  const isExtendConfigValid =
    !configLoading &&
    !configError &&
    minutesToAdd !== null &&
    extendOptions.some((o) => o.minutes === minutesToAdd);

  async function handleGenerate() {
    if (!isRentalConfigValid || minutes === null) {
      setError('Selecciona una duración válida antes de generar el ticket.');
      return;
    }

    await runExclusive(async () => {
      const ticket = await createTicket(
        { roomId: room.id, minutes, entryType },
        ticketIdemKeyRef.current
      );

      // Attach vehicle when CAR or TAXI has photo & plate
      if (entryType !== 'WALKIN' && vehiclePhoto && plate.trim()) {
        try {
          await saveVehicleForRoom({
            roomId: room.id,
            plate: plate.trim(),
            photoDataUrl: vehiclePhoto,
            expectedFolio: ticket.folio,
          });
        } catch (vehErr: unknown) {
          setPartialTicket(ticket);
          await onAfterChange();
          setError(
            `Ticket emitido con folio ${ticket.folio}, pero no se pudo registrar el vehículo: ${
              vehErr instanceof Error ? vehErr.message : 'Error de carga'
            }. Puedes reintentar el registro del vehículo o imprimir el ticket.`
          );
          return;
        }
      }

      showToast(`Ticket ${ticket.folio} generado`);
      await onAfterChange({ goToPrintFolio: ticket.folio });
      onClose();
    });
  }

  async function handleRetryVehicleForPartialTicket() {
    if (!partialTicket) return;
    await runExclusive(async () => {
      if (!vehiclePhoto) throw new Error('Toma o selecciona una foto primero.');
      if (!plate.trim()) throw new Error('Placa requerida.');

      await saveVehicleForRoom({
        roomId: room.id,
        plate: plate.trim(),
        photoDataUrl: vehiclePhoto,
        expectedFolio: partialTicket.folio,
      });

      const folio = partialTicket.folio;
      setPartialTicket(null);
      await onAfterChange({ goToPrintFolio: folio });
      onClose();
    });
  }

  async function handleSaveVehicleNow() {
    await runExclusive(async () => {
      if (!vehiclePhoto) throw new Error('Toma una foto primero.');
      if (!plate.trim()) throw new Error('Placa requerida.');

      await saveVehicleForRoom({
        roomId: room.id,
        plate: plate.trim(),
        photoDataUrl: vehiclePhoto,
        expectedSessionId: room.activeSession?.sessionId,
        expectedFolio: room.activeSession?.folio,
      });

      showToast('Placas y foto guardadas');
      await onAfterChange();
      onClose();
    });
  }

  async function handleReprint() {
    await runExclusive(async () => {
      const ticket = await getActiveTicketForRoom(room.id);
      if (!ticket) throw new Error('No hay ticket activo para esta habitación.');

      await logReprint(room.id, ticket.folio);
      await onAfterChange({ goToPrintFolio: ticket.folio });
      onClose();
    });
  }

  async function handleExtendTime() {
    if (!isExtendConfigValid || minutesToAdd === null) {
      setError('Selecciona un tiempo de extensión válido.');
      return;
    }
    await runExclusive(async () => {
      await extendTimeForRoom({
        roomId: room.id,
        minutesToAdd,
        expectedSessionId: room.activeSession?.sessionId,
        expectedFolio: room.activeSession?.folio,
      });
      showToast(`Tiempo agregado a habitación ${room.number}`);
      await onAfterChange();
      onClose();
    });
  }

  async function handleGeneralSale() {
    const parsedAmount = Number(saleAmount);
    if (!saleDesc.trim()) {
      setError('Ingresa la descripción de la venta.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Ingresa un monto mayor a $0.00 MXN.');
      return;
    }
    await runExclusive(async () => {
      await sellGeneralExtraForRoom({
        roomId: room.id,
        description: saleDesc.trim(),
        amount: parsedAmount,
        expectedSessionId: room.activeSession?.sessionId,
        expectedFolio: room.activeSession?.folio,
      });
      showToast('Venta registrada');
      await onAfterChange();
      onClose();
    });
  }

  async function setStatus(status: RoomStatus) {
    await runExclusive(async () => {
      await updateRoomStatus(room.id, status, {
        expectedSessionId: room.activeSession?.sessionId,
        expectedFolio: room.activeSession?.folio,
      });
      showToast(`Habitación ${room.number} → ${status}`);
      await onAfterChange(
        room.status === 'OCUPADA' && status === 'POR ASEAR'
          ? { openCleaningRoomId: room.id }
          : undefined
      );
      onClose();
    });
  }

  const estimatedExtendCheckout = React.useMemo(() => {
    if (minutesToAdd === null || !room.activeSession?.endsAt) return null;
    return new Date(new Date(room.activeSession.endsAt).getTime() + minutesToAdd * 60_000);
  }, [minutesToAdd, room.activeSession?.endsAt]);

  const extendExpectedCharge = React.useMemo(() => {
    if (minutesToAdd === null || !room.activeSession) return null;
    return calculateExtensionPreview(
      room.activeSession.baseCost,
      minutesToAdd,
      room.activeSession.minutesInitial
    );
  }, [minutesToAdd, room.activeSession]);

  return (
    <>
      <Dialog
        open={open}
        onClose={loading ? undefined : onClose}
        fullWidth
        maxWidth={false}
        slotProps={{
          paper: {
            sx: {
              width: '100%',
              maxWidth: 520,
              borderRadius: '20px',
              overflow: 'hidden',
              m: { xs: 1.5, sm: 3 },
            },
          },
        }}
      >
        {/* Franja superior de 6px según estado */}
        <Box
          sx={(theme) => ({
            height: 6,
            width: '100%',
            bgcolor: (theme.palette.bosque ?? bosquePalette).status[effectiveStatus].fg,
            flexShrink: 0,
          })}
        />

        {/* Encabezado común */}
        <Box sx={{ px: 3, pt: 2.5, pb: 2 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="overline" sx={{ color: 'text.secondary', display: 'block' }}>
                Habitación
              </Typography>
              <Typography
                variant="h3"
                component="h2"
                sx={{ fontWeight: 700, color: 'text.primary', lineHeight: 1.15 }}
              >
                {room.name ? room.name : room.number}
              </Typography>

              <Stack direction="row" spacing={1.25} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 1.25 }}>
                <Box
                  component="span"
                  sx={(theme) => {
                    const st = (theme.palette.bosque ?? bosquePalette).status[effectiveStatus];
                    return {
                      display: 'inline-flex',
                      alignItems: 'center',
                      px: 1.25,
                      py: 0.35,
                      borderRadius: '8px',
                      bgcolor: st.bg,
                      color: st.fg,
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                    };
                  }}
                >
                  {effectiveStatus}
                </Box>

                <Typography variant="body2" sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
                  Costo base:{' '}
                  <Box component="strong" sx={{ color: 'text.primary' }}>
                    {formatMoneyMxn(room.cost)}
                  </Box>
                </Typography>

                {isAdmin && (
                  <Button
                    size="small"
                    variant="text"
                    onClick={() => setPriceDialogOpen(true)}
                    disabled={loading}
                    sx={{ height: 26, px: 1, fontSize: '0.78rem', minWidth: 'auto' }}
                  >
                    Editar precio
                  </Button>
                )}
              </Stack>
            </Box>

            <IconButton
              aria-label="Cerrar modal"
              onClick={onClose}
              disabled={loading}
              sx={{
                width: 36,
                height: 36,
                borderRadius: '50%',
                border: 'none',
                bgcolor: 'bosque.surfaceSecondary',
                color: 'text.secondary',
                '&:hover': {
                  bgcolor: 'divider',
                  color: 'text.primary',
                },
              }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>

        <DialogContent sx={{ px: 3, pt: 0.5, pb: 3 }}>
          <Stack spacing={2.25}>
            {error && (
              <Alert severity={partialTicket ? 'warning' : 'error'}>{error}</Alert>
            )}

            {/* Recuperación parcial si ticket se emitió pero falló carga de vehículo */}
            {partialTicket && (
              <Stack spacing={2}>
                <Alert severity="info">
                  <div>
                    Folio emitido: <strong>{partialTicket.folio}</strong>
                  </div>
                  <div>
                    Total registrado:{' '}
                    <strong>{formatMoneyMxn(partialTicket.totalCost)} MXN</strong>
                  </div>
                </Alert>

                <TextField
                  label="Placa del vehículo"
                  value={plate}
                  onChange={(e) => {
                    setPlateEditedManually(true);
                    setPlate(e.target.value.toUpperCase());
                  }}
                  fullWidth
                />

                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  <Button
                    variant="contained"
                    onClick={handleRetryVehicleForPartialTicket}
                    disabled={loading || readingPlate}
                  >
                    Reintentar vehículo
                  </Button>
                  <Button
                    variant="outlined"
                    onClick={() => {
                      const f = partialTicket.folio;
                      onAfterChange({ goToPrintFolio: f });
                      onClose();
                    }}
                    disabled={loading}
                  >
                    Imprimir ticket ({partialTicket.folio})
                  </Button>
                </Stack>
              </Stack>
            )}

            {/* ─── DISPONIBLE: REGISTRO DE ENTRADA ─── */}
            {isDisponible && (
              <>
                <Typography variant="overline" sx={{ color: 'text.secondary', letterSpacing: '0.09em' }}>
                  Registro de entrada
                </Typography>

                {/* Selector de tiempo */}
                <Box>
                  <Typography variant="subtitle2" sx={{ mb: 0.75, color: 'text.primary' }}>
                    Tiempo
                  </Typography>

                  {configLoading ? (
                    <Stack direction="row" spacing={1.25} alignItems="center" sx={{ py: 1 }}>
                      <CircularProgress size={18} />
                      <Typography variant="body2" color="text.secondary">
                        Cargando opciones...
                      </Typography>
                    </Stack>
                  ) : configError ? (
                    <Alert
                      severity="error"
                      action={
                        <Button
                          color="inherit"
                          size="small"
                          onClick={() => setConfigRetryNonce((n) => n + 1)}
                        >
                          Reintentar
                        </Button>
                      }
                    >
                      {configError}
                    </Alert>
                  ) : rentalOptions.length === 0 ? (
                    <Alert
                      severity="warning"
                      action={
                        <Button
                          color="inherit"
                          size="small"
                          onClick={() => setConfigRetryNonce((n) => n + 1)}
                        >
                          Reintentar
                        </Button>
                      }
                    >
                      No hay opciones de tiempo configuradas disponibles.
                    </Alert>
                  ) : (
                    <TextField
                      select
                      fullWidth
                      size="medium"
                      value={minutes ?? ''}
                      disabled={loading}
                      onChange={(e) => {
                        setMinutesTouched(true);
                        setMinutes(Number(e.target.value));
                      }}
                    >
                      {rentalOptions.map((opt) => (
                        <MenuItem key={`${opt.id}-${opt.minutes}`} value={opt.minutes}>
                          {formatExactDuration(opt.minutes)}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                </Box>

                {/* Tarjetas seleccionables: En coche / Caminando / En taxi */}
                <Box>
                  <Typography variant="subtitle2" sx={{ mb: 0.75, color: 'text.primary' }}>
                    Entrada
                  </Typography>

                  <Box
                    role="radiogroup"
                    aria-label="Tipo de entrada"
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' },
                      gap: 1.25,
                    }}
                  >
                    {ENTRY_OPTIONS.map((opt) => {
                      const selected = entryType === opt.value;
                      return (
                        <ButtonBase
                          key={opt.value}
                          role="radio"
                          aria-checked={selected}
                          disabled={loading}
                          onClick={() => setEntryType(opt.value)}
                          sx={(theme) => {
                            const bp = theme.palette.bosque ?? bosquePalette;
                            const accent = opt.isTaxi ? bp.status.TAXI : bp.status.DISPONIBLE;
                            return {
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'flex-start',
                              gap: 1,
                              px: 1.5,
                              py: 1.35,
                              borderRadius: '12px',
                              border: '1.5px solid',
                              borderColor: selected ? accent.fg : bp.border,
                              bgcolor: selected ? accent.bg : bp.surface,
                              color: theme.palette.text.primary,
                              textAlign: 'left',
                              transition: 'border-color 120ms ease, background-color 120ms ease',
                              '&:hover': {
                                borderColor: selected ? accent.fg : theme.palette.text.secondary,
                              },
                            };
                          }}
                        >
                          {/* Radio circle */}
                          <Box
                            sx={(theme) => {
                              const bp = theme.palette.bosque ?? bosquePalette;
                              const accentFg = opt.isTaxi
                                ? bp.status.TAXI.fg
                                : bp.status.DISPONIBLE.fg;
                              return {
                                width: 18,
                                height: 18,
                                borderRadius: '50%',
                                border: '1.5px solid',
                                borderColor: selected ? accentFg : theme.palette.text.secondary,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              };
                            }}
                          >
                            {selected && (
                              <Box
                                sx={(theme) => {
                                  const bp = theme.palette.bosque ?? bosquePalette;
                                  return {
                                    width: 10,
                                    height: 10,
                                    borderRadius: '50%',
                                    bgcolor: opt.isTaxi
                                      ? bp.status.TAXI.fg
                                      : bp.status.DISPONIBLE.fg,
                                  };
                                }}
                              />
                            )}
                          </Box>

                          <Stack direction="row" spacing={0.5} alignItems="center">
                            <Typography
                              variant="body2"
                              sx={{ fontWeight: selected ? 700 : 500, fontSize: '0.88rem' }}
                            >
                              {opt.label}
                            </Typography>
                            {opt.isTaxi && (
                              <WarningAmberRoundedIcon
                                sx={(theme) => ({
                                  fontSize: 16,
                                  color: (theme.palette.bosque ?? bosquePalette).status.OCUPADA.fg,
                                })}
                              />
                            )}
                          </Stack>
                        </ButtonBase>
                      );
                    })}
                  </Box>
                </Box>

                {/* Placas (oculto para Caminando) */}
                {entryType !== 'WALKIN' && (
                  <Stack spacing={1.25}>
                    <Typography variant="overline" sx={{ color: 'text.secondary' }}>
                      Placas
                    </Typography>

                    <Button
                      component="label"
                      disabled={loading || readingPlate}
                      fullWidth
                      sx={{
                        py: 1.5,
                        borderRadius: '12px',
                        border: '1.5px dashed',
                        borderColor: 'divider',
                        bgcolor: 'bosque.surfaceSecondary',
                        color: 'text.secondary',
                        justifyContent: 'flex-start',
                        px: 2,
                        gap: 1.25,
                        '&:hover': {
                          bgcolor: 'bosque.surfaceSecondary',
                          borderColor: 'text.secondary',
                          color: 'text.primary',
                        },
                      }}
                    >
                      <PhotoCameraOutlinedIcon fontSize="small" />
                      <span>{vehiclePhoto ? 'Cambiar foto de placas' : 'Tomar foto de placas'}</span>
                      <input
                        hidden
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        capture="environment"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          e.currentTarget.value = '';
                          await handleVehiclePhotoChange(f);
                        }}
                      />
                    </Button>

                    {vehiclePhoto && (
                      <Box>
                        <Box
                          component="img"
                          src={vehiclePhoto}
                          alt="Foto de placas"
                          sx={{
                            width: '100%',
                            maxHeight: 200,
                            objectFit: 'cover',
                            borderRadius: '12px',
                            border: '1px solid',
                            borderColor: 'divider',
                            display: 'block',
                          }}
                        />
                        <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }}>
                          <Button
                            size="small"
                            variant="outlined"
                            disabled={!vehiclePhoto || loading || readingPlate}
                            onClick={handleReadPlateAgain}
                          >
                            Leer placa
                          </Button>
                          {readingPlate && <CircularProgress size={16} />}
                        </Stack>
                      </Box>
                    )}

                    <TextField
                      placeholder="Placa detectada"
                      value={plate}
                      onChange={(e) => {
                        setPlateEditedManually(true);
                        setPlate(e.target.value.toUpperCase());
                      }}
                      fullWidth
                      size="medium"
                      helperText={
                        readingPlate
                          ? 'Leyendo placa...'
                          : 'Puedes corregirla manualmente si hace falta.'
                      }
                    />
                  </Stack>
                )}

                {/* Aviso cálido con total estimado real */}
                <Stack
                  direction="row"
                  spacing={1.25}
                  alignItems="flex-start"
                  sx={(theme) => {
                    const st = (theme.palette.bosque ?? bosquePalette).status.OCUPADA;
                    return {
                      p: 1.75,
                      borderRadius: '12px',
                      bgcolor: st.bg,
                      color: st.fg,
                    };
                  }}
                >
                  <InfoOutlinedIcon sx={{ fontSize: 18, mt: 0.2, flexShrink: 0 }} />
                  <Typography variant="body2" sx={{ color: 'inherit', fontVariantNumeric: 'tabular-nums' }}>
                    Al generar el ticket, la habitación cambiará a <strong>OCUPADA</strong>.
                    <br />
                    Total estimado: <strong>{formatMoneyMxn(room.cost)}</strong>
                  </Typography>
                </Stack>
              </>
            )}

            {/* ─── OCUPADA: GESTIÓN DE TICKET ACTIVO ─── */}
            {isOcupada && room.activeSession && (
              <>
                {String(room.activeSession.entryType) === 'TAXI' && (
                  <Stack
                    direction="row"
                    alignItems="center"
                    spacing={1}
                    sx={(theme) => ({
                      px: 1.5,
                      py: 1,
                      borderRadius: '10px',
                      bgcolor: theme.palette.bosque.status.TAXI.bg,
                      color: theme.palette.bosque.status.TAXI.fg,
                    })}
                  >
                    <WarningAmberRoundedIcon sx={{ fontSize: 18 }} />
                    <Typography variant="body2" sx={{ fontWeight: 600, color: 'inherit' }}>
                      Estancia registrada con entrada en taxi
                    </Typography>
                  </Stack>
                )}

                {/* Cuatro indicadores */}
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, 1fr)',
                    gap: 1.25,
                  }}
                >
                  <MetricTile
                    label="Total"
                    value={formatMoneyMxn(room.activeSession.totalCost)}
                    highlight
                  />
                  <MetricTile
                    label="Tiempo extra"
                    value={formatMoneyMxn(room.activeSession.timeExtraCost)}
                  />
                  <MetricTile
                    label="Ventas / extras"
                    value={formatMoneyMxn(room.activeSession.extrasCost)}
                  />
                  <MetricTile label="Estado" value={room.status} />
                </Box>

                {/* Folio y Reimprimir */}
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  justifyContent="space-between"
                  alignItems={{ xs: 'flex-start', sm: 'center' }}
                  spacing={1}
                  sx={{
                    px: 1.75,
                    py: 1.25,
                    borderRadius: '12px',
                    bgcolor: 'bosque.surfaceSecondary',
                    border: '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <Typography variant="body2" sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
                    Folio:{' '}
                    <Box component="strong" sx={{ color: 'text.primary' }}>
                      {room.activeSession.folio}
                    </Box>
                  </Typography>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<PrintOutlinedIcon fontSize="small" />}
                    onClick={handleReprint}
                    disabled={loading}
                  >
                    Reimprimir ticket
                  </Button>
                </Stack>

                {/* Pestañas: Tiempo y ventas / Placas */}
                <Tabs
                  value={occupiedTab}
                  onChange={(_, v) => setOccupiedTab(v)}
                  aria-label="Secciones de habitación ocupada"
                >
                  <Tab label="Tiempo y ventas" />
                  <Tab label="Placas" />
                </Tabs>

                {occupiedTab === 0 && (
                  <Stack spacing={2.25}>
                    {/* Agregar tiempo */}
                    <Stack spacing={1.25}>
                      <Typography variant="subtitle2" sx={{ color: 'text.primary' }}>
                        Agregar tiempo
                      </Typography>

                      {configLoading ? (
                        <CircularProgress size={18} />
                      ) : configError ? (
                        <Alert
                          severity="error"
                          action={
                            <Button
                              color="inherit"
                              size="small"
                              onClick={() => setConfigRetryNonce((n) => n + 1)}
                            >
                              Reintentar
                            </Button>
                          }
                        >
                          {configError}
                        </Alert>
                      ) : (
                        <TextField
                          select
                          fullWidth
                          size="small"
                          value={minutesToAdd ?? ''}
                          disabled={loading || extendOptions.length === 0}
                          onChange={(e) => {
                            setExtendTouched(true);
                            setMinutesToAdd(Number(e.target.value));
                          }}
                        >
                          {extendOptions.map((opt) => (
                            <MenuItem key={`${opt.id}-${opt.minutes}`} value={opt.minutes}>
                              {formatExactDuration(opt.minutes)}
                            </MenuItem>
                          ))}
                        </TextField>
                      )}

                      {extendExpectedCharge !== null && (
                        <Typography
                          variant="caption"
                          sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}
                        >
                          Cobro estimado: <strong>{formatMoneyMxn(extendExpectedCharge)}</strong>
                          {estimatedExtendCheckout
                            ? ` · Nueva salida: ${formatTimeInTimezone(estimatedExtendCheckout, timezone)}`
                            : ''}
                        </Typography>
                      )}

                      <Button
                        variant="contained"
                        onClick={handleExtendTime}
                        disabled={loading || !isExtendConfigValid}
                        fullWidth
                      >
                        Agregar tiempo (cobra)
                      </Button>
                    </Stack>

                    <Divider />

                    {/* Venta general */}
                    <Stack spacing={1.25}>
                      <Typography variant="subtitle2" sx={{ color: 'text.primary' }}>
                        Venta general
                      </Typography>

                      <TextField
                        label="¿Qué se vendió?"
                        size="small"
                        value={saleDesc}
                        onChange={(e) => setSaleDesc(e.target.value)}
                        fullWidth
                        placeholder="Ej. 2 refrescos y papas, comida, etc."
                      />

                      <TextField
                        label="¿Cuánto se cobró? (MXN)"
                        size="small"
                        type="number"
                        value={saleAmount}
                        onChange={(e) => setSaleAmount(e.target.value)}
                        slotProps={{ htmlInput: { min: 0.5, step: 0.5 } }}
                        fullWidth
                      />

                      <Button
                        variant="contained"
                        onClick={handleGeneralSale}
                        disabled={loading}
                        fullWidth
                      >
                        Registrar venta (cobra)
                      </Button>
                    </Stack>
                  </Stack>
                )}

                {occupiedTab === 1 && (
                  <Stack spacing={1.5}>
                    <Button
                      component="label"
                      disabled={loading || readingPlate}
                      fullWidth
                      sx={{
                        py: 1.5,
                        borderRadius: '12px',
                        border: '1.5px dashed',
                        borderColor: 'divider',
                        bgcolor: 'bosque.surfaceSecondary',
                        color: 'text.secondary',
                        justifyContent: 'flex-start',
                        px: 2,
                        gap: 1.25,
                      }}
                    >
                      <PhotoCameraOutlinedIcon fontSize="small" />
                      <span>{vehiclePhoto ? 'Cambiar foto de placas' : 'Tomar foto de placas'}</span>
                      <input
                        hidden
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        capture="environment"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          e.currentTarget.value = '';
                          await handleVehiclePhotoChange(f);
                        }}
                      />
                    </Button>

                    {vehiclePhoto && (
                      <Box>
                        <Box
                          component="img"
                          src={vehiclePhoto}
                          alt="Foto de placas"
                          sx={{
                            width: '100%',
                            maxHeight: 220,
                            objectFit: 'cover',
                            borderRadius: '12px',
                            border: '1px solid',
                            borderColor: 'divider',
                            display: 'block',
                          }}
                        />
                        <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }}>
                          <Button
                            size="small"
                            variant="outlined"
                            disabled={!vehiclePhoto || loading || readingPlate}
                            onClick={handleReadPlateAgain}
                          >
                            Leer placa
                          </Button>
                          {readingPlate && <CircularProgress size={16} />}
                        </Stack>
                      </Box>
                    )}

                    <TextField
                      label="Placa"
                      size="small"
                      value={plate}
                      onChange={(e) => {
                        setPlateEditedManually(true);
                        setPlate(e.target.value.toUpperCase());
                      }}
                      fullWidth
                    />

                    <Button
                      variant="contained"
                      onClick={handleSaveVehicleNow}
                      disabled={loading || readingPlate}
                      fullWidth
                    >
                      Guardar placa y foto
                    </Button>
                  </Stack>
                )}
              </>
            )}

            {/* ─── POR ASEAR / CERRADA: RESPALDO FUNCIONAL ─── */}
            {!isDisponible && !isOcupada && !partialTicket && (
              <Stack spacing={1.5}>
                <Typography variant="overline" sx={{ color: 'text.secondary' }}>
                  Cambiar estado
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Para registrar una nueva entrada, la habitación debe estar en estado{' '}
                  <strong>DISPONIBLE</strong>.
                </Typography>

                <Stack spacing={1.25} sx={{ mt: 0.5 }}>
                  {BACKUP_STATUS_ACTIONS.map((act) => {
                    const isCurrent = room.status === act.value;
                    const blockedByCleaning =
                      room.status === 'POR ASEAR' && act.value === 'DISPONIBLE';
                    return (
                      <Button
                        key={act.value}
                        size="large"
                        variant="outlined"
                        disabled={loading || isCurrent || blockedByCleaning}
                        onClick={() => setStatus(act.value)}
                        sx={(theme) => ({
                          justifyContent: 'space-between',
                          py: 1.5,
                          px: 2,
                          height: 'auto',
                          borderRadius: '12px',
                          borderColor: isCurrent
                            ? theme.palette.bosque.border
                            : theme.palette.bosque.status[act.value].fg,
                          bgcolor: isCurrent
                            ? theme.palette.bosque.surfaceSecondary
                            : theme.palette.bosque.status[act.value].bg,
                          color: isCurrent
                            ? theme.palette.text.secondary
                            : theme.palette.bosque.status[act.value].fg,
                          '&:hover': {
                            bgcolor: theme.palette.bosque.status[act.value].bg,
                            borderColor: theme.palette.bosque.status[act.value].fg,
                          },
                        })}
                      >
                        <span>{act.label}</span>
                        {isCurrent && (
                          <Typography variant="caption" color="text.secondary">
                            Estado actual
                          </Typography>
                        )}
                      </Button>
                    );
                  })}
                </Stack>
              </Stack>
            )}
          </Stack>
        </DialogContent>

        {/* Footer de superficie secundaria */}
        <DialogActions
          sx={{
            px: 3,
            py: 2,
            bgcolor: 'bosque.surfaceSecondary',
            borderTop: '1px solid',
            borderColor: 'divider',
            gap: 1,
          }}
        >
          <Button variant="text" onClick={onClose} disabled={loading}>
            {isDisponible ? 'Cancelar' : 'Cerrar'}
          </Button>

          {isDisponible && (
            <Button
              onClick={handleGenerate}
              variant="contained"
              disabled={loading || !isRentalConfigValid}
            >
              {loading ? <CircularProgress size={20} color="inherit" /> : 'Generar ticket'}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      {isAdmin && (
        <RoomPriceDialog
          open={priceDialogOpen}
          roomId={room.id}
          roomNumber={room.number}
          currentCost={room.cost}
          onClose={() => setPriceDialogOpen(false)}
          onUpdated={() => onAfterChange()}
        />
      )}
    </>
  );
}
