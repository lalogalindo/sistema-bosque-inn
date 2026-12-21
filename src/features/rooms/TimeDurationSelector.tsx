import * as React from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Grid from '@mui/material/Grid';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { EntryType, TimeOption } from './rooms.api.types';
import {
  formatExactDuration,
  formatMoneyMxn,
  formatTimeInTimezone,
} from './utils/formatters';

export type TimeDurationSelectorProps = {
  label: string;
  options: TimeOption[];
  selectedMinutes: number | null;
  onSelect: (minutes: number) => void;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  disabled?: boolean;
  // Summary display fields
  roomNumber: number;
  basePrice: number;
  expectedCharge: number | null;
  estimatedCheckoutAt: Date | null;
  entryType?: EntryType;
  timezone?: string;
};

export default function TimeDurationSelector(props: TimeDurationSelectorProps) {
  const {
    label,
    options,
    selectedMinutes,
    onSelect,
    loading,
    error,
    onRetry,
    disabled = false,
    roomNumber,
    basePrice,
    expectedCharge,
    estimatedCheckoutAt,
    entryType,
    timezone = 'America/Mexico_City',
  } = props;

  const groupId = React.useId();

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (disabled || options.length === 0) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIdx = (idx + 1) % options.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIdx = (idx - 1 + options.length) % options.length;
    }
    if (nextIdx !== -1) {
      e.preventDefault();
      onSelect(options[nextIdx].minutes);
    }
  };

  const selectedOption = options.find((o) => o.minutes === selectedMinutes) ?? null;

  return (
    <Box>
      <Typography
        id={groupId}
        variant="subtitle2"
        fontWeight={700}
        sx={{ mb: 1 }}
      >
        {label}
      </Typography>

      {loading && (
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ py: 2 }}>
          <CircularProgress size={20} />
          <Typography variant="body2" color="text.secondary">
            Cargando opciones de tiempo...
          </Typography>
        </Stack>
      )}

      {!loading && error && (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={onRetry} disabled={disabled}>
              Reintentar
            </Button>
          }
          sx={{ mb: 1 }}
        >
          {error}
        </Alert>
      )}

      {!loading && !error && options.length === 0 && (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" onClick={onRetry} disabled={disabled}>
              Reintentar
            </Button>
          }
          sx={{ mb: 1 }}
        >
          No hay opciones de tiempo configuradas disponibles.
        </Alert>
      )}

      {!loading && !error && options.length > 0 && (
        <>
          <Grid
            container
            spacing={1}
            role="radiogroup"
            aria-labelledby={groupId}
          >
            {options.map((opt, idx) => {
              const isSelected = opt.minutes === selectedMinutes;
              const displayLabel = formatExactDuration(opt.minutes);
              return (
                <Grid key={`${opt.id}-${opt.minutes}`} size={{ xs: 6, sm: 3 }}>
                  <Button
                    role="radio"
                    aria-checked={isSelected}
                    fullWidth
                    variant={isSelected ? 'contained' : 'outlined'}
                    color={isSelected ? 'primary' : 'inherit'}
                    disabled={disabled}
                    onClick={() => onSelect(opt.minutes)}
                    onKeyDown={(e) => handleKeyDown(e, idx)}
                    sx={{
                      minHeight: 46,
                      fontWeight: isSelected ? 700 : 500,
                      textTransform: 'none',
                      borderWidth: isSelected ? 2 : 1,
                    }}
                  >
                    {displayLabel}
                  </Button>
                </Grid>
              );
            })}
          </Grid>

          {selectedOption && (
            <Paper
              variant="outlined"
              sx={{
                mt: 1.5,
                p: 1.5,
                borderRadius: 2,
                bgcolor: 'action.hover',
              }}
            >
              <Grid container spacing={1}>
                <Grid size={{ xs: 6 }}>
                  <Typography variant="caption" color="text.secondary" display="block">
                    Habitación
                  </Typography>
                  <Typography variant="body2" fontWeight={700}>
                    Habitación {roomNumber}
                  </Typography>
                </Grid>

                <Grid size={{ xs: 6 }}>
                  <Typography variant="caption" color="text.secondary" display="block">
                    Duración seleccionada
                  </Typography>
                  <Typography variant="body2" fontWeight={700}>
                    {formatExactDuration(selectedOption.minutes)}
                  </Typography>
                </Grid>

                <Grid size={{ xs: 6 }}>
                  <Typography variant="caption" color="text.secondary" display="block">
                    Precio base actual
                  </Typography>
                  <Typography variant="body2" fontWeight={600}>
                    {formatMoneyMxn(basePrice)} MXN
                  </Typography>
                </Grid>

                <Grid size={{ xs: 6 }}>
                  <Typography variant="caption" color="text.secondary" display="block">
                    Cobro estimado
                  </Typography>
                  <Typography variant="body2" fontWeight={700} color="primary.main">
                    {expectedCharge !== null ? `${formatMoneyMxn(expectedCharge)} MXN` : '—'}
                  </Typography>
                </Grid>

                <Grid size={{ xs: 6 }}>
                  <Typography variant="caption" color="text.secondary" display="block">
                    Salida estimada
                  </Typography>
                  <Typography variant="body2" fontWeight={600}>
                    {estimatedCheckoutAt
                      ? formatTimeInTimezone(estimatedCheckoutAt, timezone)
                      : '—'}
                  </Typography>
                </Grid>

                {entryType && (
                  <Grid size={{ xs: 6 }}>
                    <Typography variant="caption" color="text.secondary" display="block">
                      Tipo de entrada
                    </Typography>
                    <Typography variant="body2" fontWeight={600}>
                      {entryType === 'CAR' ? 'En coche' : 'Caminando'}
                    </Typography>
                  </Grid>
                )}
              </Grid>
            </Paper>
          )}
        </>
      )}
    </Box>
  );
}
