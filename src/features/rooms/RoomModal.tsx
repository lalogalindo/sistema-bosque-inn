import * as React from 'react';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Alert from '@mui/material/Alert';
import FormControl from '@mui/material/FormControl';
import FormLabel from '@mui/material/FormLabel';
import RadioGroup from '@mui/material/RadioGroup';
import FormControlLabel from '@mui/material/FormControlLabel';
import Radio from '@mui/material/Radio';
import TextField from '@mui/material/TextField';
import Divider from '@mui/material/Divider';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';

import { ApiError, createIdempotencyKey } from '../../api/httpClient';
import { getCurrentUser } from '../auth/auth.store';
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
import TimeDurationSelector from './TimeDurationSelector';
import RoomPriceDialog from './RoomPriceDialog';
import {
  calculateExtensionPreview,
  formatMoneyMxn,
  pickDefaultMinutesByValue,
} from './utils/formatters';

const DEFAULT_RENTAL_MINUTES = 240;
const DEFAULT_EXTEND_MINUTES = 120;

export default function RoomModal(props: {
  open: boolean;
  room: RoomWithSession;
  onClose: () => void;
  onAfterChange: (action?: { goToPrintFolio?: string }) => Promise<void> | void;
}) {
  const { open, room, onClose, onAfterChange } = props;
  const user = getCurrentUser();
  const isAdmin = user?.role === 'ADMIN';

  // Config state (single getConfig call per modal opening)
  const [rentalOptions, setRentalOptions] = React.useState<TimeOption[]>([]);
  const [extendOptions, setExtendOptions] = React.useState<TimeOption[]>([]);
  const [timezone, setTimezone] = React.useState<string>('America/Mexico_City');
  const [configLoading, setConfigLoading] = React.useState(false);
  const [configError, setConfigError] = React.useState<string | null>(null);
  const [configRetryNonce, setConfigRetryNonce] = React.useState(0);

  // User selections (preserved across background room refreshes)
  const [minutes, setMinutes] = React.useState<number | null>(null);
  const [minutesTouched, setMinutesTouched] = React.useState(false);
  const [entryType, setEntryType] = React.useState<EntryType>('CAR');

  const [minutesToAdd, setMinutesToAdd] = React.useState<number | null>(null);
  const [extendTouched, setExtendTouched] = React.useState(false);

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

  const isDisponible = room.status === 'DISPONIBLE' && !partialTicket;
  const isOcupada = room.status === 'OCUPADA' && !partialTicket;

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

  // Single getConfig() request per modal opening / retry, safe against stale responses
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
          return pickDefaultMinutesByValue(rOpts, DEFAULT_RENTAL_MINUTES);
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
  }, [open, room.id, configRetryNonce]);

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

      // If CAR with captured photo/plate, attach vehicle independently so failure never duplicates ticket
      if (entryType === 'CAR' && vehiclePhoto && plate.trim()) {
        try {
          await saveVehicleForRoom({
            roomId: room.id,
            plate: plate.trim(),
            photoDataUrl: vehiclePhoto,
            expectedFolio: ticket.folio,
          });
        } catch (vehErr: unknown) {
          // Partial completion: ticket IS issued, preserve folio & allow independent retry/print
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
      await onAfterChange();
      onClose();
    });
  }

  async function setStatus(status: RoomWithSession['status']) {
    await runExclusive(async () => {
      await updateRoomStatus(room.id, status, {
        expectedSessionId: room.activeSession?.sessionId,
        expectedFolio: room.activeSession?.folio,
      });
      await onAfterChange();
      onClose();
    });
  }

  const estimatedInitialCheckout = React.useMemo(() => {
    if (minutes === null) return null;
    return new Date(Date.now() + minutes * 60_000);
  }, [minutes]);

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
      <Dialog open={open} onClose={loading ? undefined : onClose} fullWidth maxWidth="sm">
        <DialogTitle>
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
            <span>
              Habitación {room.number} — {partialTicket ? 'OCUPADA' : room.status}
            </span>
            {isAdmin && (
              <Button
                size="small"
                variant="outlined"
                onClick={() => setPriceDialogOpen(true)}
                disabled={loading}
              >
                Editar precio
              </Button>
            )}
          </Stack>
        </DialogTitle>

        <DialogContent dividers>
          <Stack spacing={2}>
            {error && (
              <Alert severity={partialTicket ? 'warning' : 'error'}>{error}</Alert>
            )}

            <Typography variant="body2" color="text.secondary">
              Costo base actual: <strong>{formatMoneyMxn(room.cost)} MXN</strong>
            </Typography>

            {/* Partial completion recovery UI */}
            {partialTicket && (
              <>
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

                <Stack direction="row" spacing={1} flexWrap="wrap">
                  <Button
                    variant="contained"
                    onClick={handleRetryVehicleForPartialTicket}
                    disabled={loading || readingPlate}
                  >
                    Reintentar registro de vehículo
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
              </>
            )}

            {isOcupada && room.activeSession && (
              <Alert severity="info">
                <div>
                  Folio: <strong>{room.activeSession.folio}</strong>
                </div>
                <div>
                  Total acumulado:{' '}
                  <strong>{formatMoneyMxn(room.activeSession.totalCost)} MXN</strong>
                </div>
                <div>
                  Tiempo extra:{' '}
                  <strong>{formatMoneyMxn(room.activeSession.timeExtraCost)} MXN</strong>
                </div>
                <div>
                  Ventas/extras:{' '}
                  <strong>{formatMoneyMxn(room.activeSession.extrasCost)} MXN</strong>
                </div>
              </Alert>
            )}

            {isDisponible && (
              <>
                <Divider />
                <Typography fontWeight={700}>Generar ticket</Typography>

                <FormControl>
                  <FormLabel>Tipo de entrada</FormLabel>
                  <RadioGroup
                    row
                    value={entryType}
                    onChange={(e) => setEntryType(e.target.value as EntryType)}
                  >
                    <FormControlLabel value="CAR" control={<Radio />} label="En coche" />
                    <FormControlLabel value="WALKIN" control={<Radio />} label="Caminando" />
                  </RadioGroup>
                </FormControl>

                <TimeDurationSelector
                  label="Tiempo de renta"
                  options={rentalOptions}
                  selectedMinutes={minutes}
                  onSelect={(val) => {
                    setMinutesTouched(true);
                    setMinutes(val);
                  }}
                  loading={configLoading}
                  error={configError}
                  onRetry={() => setConfigRetryNonce((n) => n + 1)}
                  disabled={loading}
                  roomNumber={room.number}
                  basePrice={room.cost}
                  expectedCharge={minutes !== null ? room.cost : null}
                  estimatedCheckoutAt={estimatedInitialCheckout}
                  entryType={entryType}
                  timezone={timezone}
                />

                {entryType === 'CAR' && (
                  <>
                    <Divider />
                    <Typography fontWeight={700}>Placas (coche)</Typography>

                    <Button
                      variant="outlined"
                      component="label"
                      disabled={loading || readingPlate}
                    >
                      Tomar foto de placas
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
                      <Box sx={{ mt: 1 }}>
                        <img
                          src={vehiclePhoto}
                          alt="Foto de placas"
                          style={{
                            width: '100%',
                            borderRadius: 12,
                            border: '1px solid rgba(0,0,0,0.12)',
                          }}
                        />

                        <Stack direction="row" spacing={1} sx={{ mt: 1, alignItems: 'center' }}>
                          <Button
                            variant="outlined"
                            component="label"
                            disabled={loading || readingPlate}
                          >
                            Volver a tomar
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

                          <Button
                            variant="outlined"
                            disabled={!vehiclePhoto || loading || readingPlate}
                            onClick={handleReadPlateAgain}
                          >
                            Leer placa
                          </Button>

                          {readingPlate && <CircularProgress size={18} />}
                        </Stack>
                      </Box>
                    )}

                    <TextField
                      label="Placa detectada"
                      value={plate}
                      onChange={(e) => {
                        setPlateEditedManually(true);
                        setPlate(e.target.value.toUpperCase());
                      }}
                      fullWidth
                      helperText={
                        readingPlate
                          ? 'Leyendo placa...'
                          : 'Puedes corregirla manualmente si hace falta'
                      }
                    />
                  </>
                )}

                <Alert severity="info">
                  Al generar el ticket, la habitación cambiará a <strong>OCUPADA</strong>.
                </Alert>
              </>
            )}

            {isOcupada && (
              <>
                <Divider />
                <Typography fontWeight={700}>Acciones</Typography>

                <Stack direction="row" spacing={1} flexWrap="wrap">
                  <Button variant="outlined" onClick={handleReprint} disabled={loading}>
                    Reimprimir ticket
                  </Button>
                </Stack>

                <Divider />
                <TimeDurationSelector
                  label="Agregar tiempo"
                  options={extendOptions}
                  selectedMinutes={minutesToAdd}
                  onSelect={(val) => {
                    setExtendTouched(true);
                    setMinutesToAdd(val);
                  }}
                  loading={configLoading}
                  error={configError}
                  onRetry={() => setConfigRetryNonce((n) => n + 1)}
                  disabled={loading}
                  roomNumber={room.number}
                  basePrice={room.activeSession?.baseCost ?? room.cost}
                  expectedCharge={extendExpectedCharge}
                  estimatedCheckoutAt={estimatedExtendCheckout}
                  entryType={room.activeSession?.entryType}
                  timezone={timezone}
                />

                <Button
                  variant="contained"
                  onClick={handleExtendTime}
                  disabled={loading || !isExtendConfigValid}
                >
                  Agregar tiempo (cobra)
                </Button>

                <Divider />
                <Typography fontWeight={700}>Venta general</Typography>

                <TextField
                  label="¿Qué se vendió?"
                  value={saleDesc}
                  onChange={(e) => setSaleDesc(e.target.value)}
                  fullWidth
                  placeholder="Ej. 2 refrescos y papas, comida, etc..."
                />

                <TextField
                  label="¿Cuánto se cobró? (MXN)"
                  type="number"
                  value={saleAmount}
                  onChange={(e) => setSaleAmount(e.target.value)}
                  slotProps={{ htmlInput: { min: 0.5, step: 0.5 } }}
                  fullWidth
                />

                <Button variant="contained" onClick={handleGeneralSale} disabled={loading}>
                  Registrar venta (cobra)
                </Button>

                <Divider />
                <Typography fontWeight={700}>Placas (coche)</Typography>

                <Button
                  variant="outlined"
                  component="label"
                  disabled={loading || readingPlate}
                >
                  Tomar / cambiar foto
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
                  <Box sx={{ mt: 1 }}>
                    <img
                      src={vehiclePhoto}
                      alt="Foto de placas"
                      style={{
                        width: '100%',
                        borderRadius: 12,
                        border: '1px solid rgba(0,0,0,0.12)',
                      }}
                    />

                    <Stack direction="row" spacing={1} sx={{ mt: 1, alignItems: 'center' }}>
                      <Button
                        variant="outlined"
                        disabled={!vehiclePhoto || loading || readingPlate}
                        onClick={handleReadPlateAgain}
                      >
                        Leer placa
                      </Button>
                      {readingPlate && <CircularProgress size={18} />}
                    </Stack>
                  </Box>
                )}

                <TextField
                  label="Placa"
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
                >
                  Guardar placa y foto
                </Button>

                <Divider />
                <Typography fontWeight={700}>Cambiar estado</Typography>

                <Stack direction="row" spacing={1} flexWrap="wrap">
                  <Button
                    variant="outlined"
                    color="warning"
                    onClick={() => setStatus('POR ASEAR')}
                    disabled={loading}
                  >
                    Marcar POR ASEAR
                  </Button>
                  <Button
                    variant="outlined"
                    color="success"
                    onClick={() => setStatus('DISPONIBLE')}
                    disabled={loading}
                  >
                    Liberar (DISPONIBLE)
                  </Button>
                  <Button
                    variant="outlined"
                    color="error"
                    onClick={() => setStatus('CERRADA')}
                    disabled={loading}
                  >
                    CERRADA
                  </Button>
                </Stack>
              </>
            )}

            {!isDisponible && !isOcupada && !partialTicket && (
              <>
                <Divider />
                <Typography fontWeight={700}>Cambiar estado</Typography>
                <Stack direction="row" spacing={1} flexWrap="wrap">
                  <Button onClick={() => setStatus('DISPONIBLE')} disabled={loading}>
                    DISPONIBLE
                  </Button>
                  <Button onClick={() => setStatus('POR ASEAR')} disabled={loading}>
                    POR ASEAR
                  </Button>
                  <Button color="error" onClick={() => setStatus('CERRADA')} disabled={loading}>
                    CERRADA
                  </Button>
                </Stack>
              </>
            )}

            {room.activeSession?.folio && (
              <Typography variant="caption" color="text.secondary">
                Tiempo extra, ventas y placas se asocian al folio.
              </Typography>
            )}
          </Stack>
        </DialogContent>

        <DialogActions>
          <Button onClick={onClose} disabled={loading}>
            Cerrar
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
