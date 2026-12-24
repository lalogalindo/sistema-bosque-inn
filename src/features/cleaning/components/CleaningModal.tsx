import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';

import { bosquePalette } from '../../../template/shared-theme/themePrimitives';
import type { RoomWithSession } from '../../rooms/api/rooms.client';
import { formatMoneyMxn } from '../../rooms/utils/formatters';
import { useToast } from '../../dashboard/ToastContext';
import type { CleaningSummary } from '../cleaning.types';
import { useCleaning } from '../hooks/useCleaning';
import CleaningChecklist from './CleaningChecklist';
import CleaningProgress from './CleaningProgress';

export type CleaningModalProps = {
  open: boolean;
  room: RoomWithSession | null;
  onClose: () => void;
  onCompleted: () => Promise<void> | void;
  onSummaryChange?: (roomId: string, summary: CleaningSummary) => void;
};

export default function CleaningModal({
  open,
  room,
  onClose,
  onCompleted,
  onSummaryChange,
}: CleaningModalProps) {
  const { showToast } = useToast();

  const {
    cycle,
    loading,
    error,
    pendingTaskIds,
    hasPendingUpdates,
    completing,
    totalTasks,
    completedTasks,
    isComplete,
    toggleTask,
    completeCleaning,
    reload,
  } = useCleaning({
    roomId: room?.id ?? null,
    open: open && Boolean(room),
    onSummaryChange,
  });

  if (!room) return null;

  const displayCost = cycle?.roomCost ?? room.cost;
  const displayTitle = room.name ? room.name : room.number;
  const effectiveTotal = cycle ? totalTasks : (room.cleaningSummary?.totalTasks ?? 0);
  const effectiveCompleted = cycle ? completedTasks : (room.cleaningSummary?.completedTasks ?? 0);
  const effectiveRemaining = Math.max(0, effectiveTotal - effectiveCompleted);

  const canComplete =
    Boolean(cycle) && !loading && isComplete && !hasPendingUpdates && !completing;

  const primaryLabel = completing
    ? 'Finalizando...'
    : !cycle && loading
      ? 'Cargando...'
      : effectiveRemaining === 0 && effectiveTotal > 0
        ? 'Terminar limpieza · Disponible'
        : effectiveRemaining === 1
          ? 'Falta 1 tarea'
          : `Faltan ${effectiveRemaining} tareas`;

  const handleClose = () => {
    if (completing) return;
    onClose();
  };

  const handleComplete = async () => {
    if (!canComplete) return;
    const ok = await completeCleaning();
    if (!ok) return;
    await onCompleted();
    showToast(`Habitación ${room.number} → DISPONIBLE`);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      maxWidth="sm"
      fullWidth
      aria-labelledby="cleaning-modal-title"
      slotProps={{
        paper: {
          sx: {
            borderRadius: '16px',
            overflow: 'hidden',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
          },
        },
      }}
    >
      {/* Franja superior semántica de POR ASEAR */}
      <Box
        sx={(theme) => ({
          height: 5,
          width: '100%',
          flexShrink: 0,
          bgcolor: (theme.palette.bosque ?? bosquePalette).status['POR ASEAR'].fg,
        })}
      />

      {/* Encabezado fijo */}
      <Box sx={{ px: 3, pt: 2.5, pb: 2, flexShrink: 0 }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 2,
          }}
        >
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
              id="cleaning-modal-title"
              variant="h3"
              component="h2"
              sx={{
                fontWeight: 700,
                color: 'text.primary',
                lineHeight: 1.15,
                mt: 0.25,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {displayTitle}
            </Typography>
          </Box>

          <IconButton
            onClick={handleClose}
            disabled={completing}
            aria-label="Cerrar checklist de limpieza"
            sx={(theme) => ({
              bgcolor: (theme.palette.bosque ?? bosquePalette).surfaceSecondary,
              '&:hover': {
                bgcolor: (theme.palette.bosque ?? bosquePalette).border,
              },
            })}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>

        <Stack
          direction="row"
          alignItems="center"
          spacing={1.5}
          flexWrap="wrap"
          useFlexGap
          sx={{ mt: 1.5, mb: 2 }}
        >
          <Box
            component="span"
            sx={(theme) => {
              const colors = (theme.palette.bosque ?? bosquePalette).status['POR ASEAR'];
              return {
                display: 'inline-flex',
                alignItems: 'center',
                px: 1.5,
                py: 0.5,
                borderRadius: '10px',
                bgcolor: colors.bg,
                color: colors.fg,
                fontSize: '0.72rem',
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
              };
            }}
          >
            POR ASEAR
          </Box>

          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Costo base:{' '}
            <Box
              component="strong"
              sx={{ color: 'text.primary', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
            >
              {formatMoneyMxn(displayCost)}
            </Box>
          </Typography>
        </Stack>

        <CleaningProgress
          label="Checklist de limpieza"
          completed={effectiveCompleted}
          total={effectiveTotal}
        />
      </Box>

      {/* Lista con scroll independiente */}
      <DialogContent
        sx={{
          px: 3,
          pt: 0.5,
          pb: 2.5,
          overflowY: 'auto',
          flex: 1,
        }}
      >
        {error && (
          <Alert
            severity="error"
            sx={{ mb: 2 }}
            action={
              !cycle ? (
                <Button color="inherit" size="small" onClick={reload}>
                  Reintentar
                </Button>
              ) : undefined
            }
          >
            {error}
          </Alert>
        )}

        {loading && !cycle ? (
          <Box sx={{ py: 6, display: 'flex', justifyContent: 'center' }}>
            <CircularProgress />
          </Box>
        ) : cycle ? (
          <CleaningChecklist
            tasks={cycle.checklist}
            pendingTaskIds={pendingTaskIds}
            disabled={completing}
            onToggle={toggleTask}
          />
        ) : null}
      </DialogContent>

      {/* Footer fijo */}
      <DialogActions
        sx={{
          px: 3,
          py: 2,
          gap: 1.25,
          flexShrink: 0,
          bgcolor: 'bosque.surfaceSecondary',
          borderTop: '1px solid',
          borderColor: 'divider',
          justifyContent: 'flex-end',
          flexWrap: 'wrap',
        }}
      >
        <Button
          variant="outlined"
          onClick={handleClose}
          disabled={completing}
          sx={{
            bgcolor: 'background.paper',
            borderColor: 'divider',
            color: 'text.primary',
            minHeight: 42,
            px: 2.25,
          }}
        >
          Seguir después
        </Button>

        <Button
          variant="contained"
          onClick={handleComplete}
          disabled={!canComplete}
          startIcon={completing ? <CircularProgress size={16} color="inherit" /> : undefined}
          sx={{
            minHeight: 42,
            px: 2.5,
            fontWeight: 700,
          }}
        >
          {primaryLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
