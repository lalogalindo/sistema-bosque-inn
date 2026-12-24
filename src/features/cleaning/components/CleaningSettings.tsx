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
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ArrowDownwardRoundedIcon from '@mui/icons-material/ArrowDownwardRounded';
import ArrowUpwardRoundedIcon from '@mui/icons-material/ArrowUpwardRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';

import { bosquePalette } from '../../../template/shared-theme/themePrimitives';
import { useToast } from '../../dashboard/ToastContext';
import { cleaningService } from '../cleaning.service';
import type { CleaningTaskTemplate, CleaningTaskTemplateDraft } from '../cleaning.types';

let draftKeySeq = 1;
function nextDraftKey(): string {
  draftKeySeq += 1;
  return `draft-task-${draftKeySeq}`;
}

function toDrafts(tasks: CleaningTaskTemplate[]): CleaningTaskTemplateDraft[] {
  return [...tasks]
    .sort((a, b) => a.position - b.position)
    .map((t) => ({
      id: t.id,
      clientKey: t.id,
      name: t.name,
    }));
}

export default function CleaningSettings() {
  const { showToast } = useToast();

  const [originalTasks, setOriginalTasks] = React.useState<CleaningTaskTemplate[]>([]);
  const [drafts, setDrafts] = React.useState<CleaningTaskTemplateDraft[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [showValidation, setShowValidation] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<CleaningTaskTemplateDraft | null>(null);

  const loadTemplate = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await cleaningService.getTemplate();
      setOriginalTasks(data);
      setDrafts(toDrafts(data));
      setShowValidation(false);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'No se pudo cargar la plantilla de limpieza.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadTemplate();
  }, [loadTemplate]);

  const isDirty = React.useMemo(() => {
    if (drafts.length !== originalTasks.length) return true;
    const sortedOriginal = [...originalTasks].sort((a, b) => a.position - b.position);
    return drafts.some((d, i) => {
      const orig = sortedOriginal[i];
      return d.id !== orig.id || d.name.trim() !== orig.name;
    });
  }, [drafts, originalTasks]);

  const validationErrors = React.useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of drafts) {
      const trimmed = item.name.trim();
      if (!trimmed) {
        map[item.clientKey] = 'El nombre de la tarea es obligatorio.';
      } else if (trimmed.length > 120) {
        map[item.clientKey] = 'Máximo 120 caracteres.';
      }
    }
    return map;
  }, [drafts]);

  const hasValidationErrors = Object.keys(validationErrors).length > 0;

  const handleAddTask = () => {
    setError(null);
    setDrafts((prev) => [
      ...prev,
      {
        clientKey: nextDraftKey(),
        name: '',
      },
    ]);
  };

  const handleNameChange = (clientKey: string, value: string) => {
    setDrafts((prev) =>
      prev.map((item) => (item.clientKey === clientKey ? { ...item, name: value } : item))
    );
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= drafts.length) return;
    setDrafts((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    if (drafts.length <= 1) {
      setError('La plantilla debe tener al menos una tarea.');
      setDeleteTarget(null);
      return;
    }
    setDrafts((prev) => prev.filter((item) => item.clientKey !== deleteTarget.clientKey));
    setDeleteTarget(null);
  };

  const handleSave = async () => {
    setShowValidation(true);
    setError(null);

    if (drafts.length === 0) {
      setError('La plantilla debe contener al menos una tarea.');
      return;
    }

    if (hasValidationErrors) {
      setError('Revisa los campos marcados antes de guardar.');
      return;
    }

    setSaving(true);
    try {
      const saved = await cleaningService.saveTemplate(
        drafts.map((d) => ({
          ...(d.id ? { id: d.id } : {}),
          name: d.name.trim(),
        }))
      );
      setOriginalTasks(saved);
      setDrafts(toDrafts(saved));
      setShowValidation(false);
      showToast('Plantilla de limpieza guardada');
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'No se pudo guardar la plantilla de limpieza.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        spacing={1.5}
        sx={{ mb: 2 }}
      >
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          Tareas que el personal marca al limpiar una habitación. Solo el administrador puede editarlas.
        </Typography>

        <Button
          variant="contained"
          startIcon={<AddRoundedIcon />}
          onClick={handleAddTask}
          disabled={loading || saving || drafts.length >= 50}
          sx={{ flexShrink: 0 }}
        >
          Agregar tarea
        </Button>
      </Stack>

      {error && (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          action={
            loading ? undefined : (
              <Button color="inherit" size="small" onClick={() => void loadTemplate()}>
                Recargar
              </Button>
            )
          }
        >
          {error}
        </Alert>
      )}

      {loading ? (
        <Box sx={{ py: 6, display: 'flex', justifyContent: 'center' }}>
          <CircularProgress />
        </Box>
      ) : (
        <>
          <Paper
            elevation={0}
            sx={{
              borderRadius: '16px',
              border: '1px solid',
              borderColor: 'divider',
              overflow: 'hidden',
            }}
          >
            {drafts.map((item, idx) => {
              const fieldError = showValidation ? validationErrors[item.clientKey] : undefined;
              const isFirst = idx === 0;
              const isLast = idx === drafts.length - 1;
              const isOnlyTask = drafts.length <= 1;

              return (
                <React.Fragment key={item.clientKey}>
                  {idx > 0 && <Divider />}
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: { xs: 1, sm: 2 },
                      px: { xs: 1.5, sm: 2.5 },
                      py: 1.5,
                    }}
                  >
                    <Typography
                      variant="body2"
                      sx={{
                        width: 24,
                        textAlign: 'center',
                        fontWeight: 700,
                        color: 'text.secondary',
                        fontVariantNumeric: 'tabular-nums',
                        flexShrink: 0,
                      }}
                    >
                      {idx + 1}
                    </Typography>

                    <TextField
                      size="small"
                      fullWidth
                      value={item.name}
                      placeholder="Nombre de la tarea"
                      onChange={(e) => handleNameChange(item.clientKey, e.target.value)}
                      error={Boolean(fieldError)}
                      helperText={fieldError}
                      disabled={saving}
                      slotProps={{
                        htmlInput: {
                          maxLength: 120,
                          'aria-label': `Tarea ${idx + 1}`,
                        },
                      }}
                    />

                    <Stack direction="row" spacing={0.5} sx={{ flexShrink: 0 }}>
                      <IconButton
                        size="small"
                        onClick={() => handleMove(idx, -1)}
                        disabled={isFirst || saving}
                        title="Subir tarea"
                        aria-label={`Subir tarea ${idx + 1}`}
                        sx={{
                          border: '1px solid',
                          borderColor: 'divider',
                          borderRadius: '8px',
                        }}
                      >
                        <ArrowUpwardRoundedIcon fontSize="small" />
                      </IconButton>

                      <IconButton
                        size="small"
                        onClick={() => handleMove(idx, 1)}
                        disabled={isLast || saving}
                        title="Bajar tarea"
                        aria-label={`Bajar tarea ${idx + 1}`}
                        sx={{
                          border: '1px solid',
                          borderColor: 'divider',
                          borderRadius: '8px',
                        }}
                      >
                        <ArrowDownwardRoundedIcon fontSize="small" />
                      </IconButton>

                      <IconButton
                        size="small"
                        onClick={() => setDeleteTarget(item)}
                        disabled={isOnlyTask || saving}
                        title={
                          isOnlyTask
                            ? 'La plantilla debe tener al menos una tarea'
                            : 'Eliminar tarea'
                        }
                        aria-label={`Eliminar tarea ${idx + 1}`}
                        sx={(theme) => {
                          const closedColors = (theme.palette.bosque ?? bosquePalette).status.CERRADA;
                          return {
                            border: '1px solid',
                            borderColor: 'divider',
                            borderRadius: '8px',
                            '&:not(:disabled):hover': {
                              color: closedColors.fg,
                              borderColor: closedColors.fg,
                              bgcolor: closedColors.bg,
                            },
                          };
                        }}
                      >
                        <DeleteOutlineRoundedIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                  </Box>
                </React.Fragment>
              );
            })}
          </Paper>

          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1.5}
            sx={{ mt: 2 }}
          >
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              Los cambios se guardan y aplican únicamente a nuevos ciclos de limpieza.
            </Typography>

            <Button
              variant="contained"
              startIcon={
                saving ? <CircularProgress size={16} color="inherit" /> : <SaveOutlinedIcon />
              }
              onClick={handleSave}
              disabled={saving || !isDirty}
            >
              Guardar cambios
            </Button>
          </Stack>
        </>
      )}

      {/* Confirmación de eliminación */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontFamily: 'inherit', fontWeight: 700 }}>
          ¿Eliminar tarea?
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            ¿Deseas eliminar la tarea{' '}
            <strong>{deleteTarget?.name.trim() || 'sin nombre'}</strong> de la plantilla global?
            Los ciclos de limpieza que ya comenzaron conservarán sus tareas originales.
          </Typography>
        </DialogContent>
        <DialogActions
          sx={{
            px: 3,
            py: 2,
            bgcolor: 'bosque.surfaceSecondary',
            borderTop: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Button variant="text" onClick={() => setDeleteTarget(null)}>
            Cancelar
          </Button>
          <Button variant="contained" color="error" onClick={handleConfirmDelete}>
            Eliminar
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
