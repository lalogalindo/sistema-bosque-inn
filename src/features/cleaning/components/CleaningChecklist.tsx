import * as React from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Checkbox from '@mui/material/Checkbox';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CircularProgress from '@mui/material/CircularProgress';
import { bosquePalette } from '../../../template/shared-theme/themePrimitives';
import type { CleaningChecklistItem } from '../cleaning.types';

export type CleaningChecklistProps = {
  tasks: CleaningChecklistItem[];
  pendingTaskIds?: ReadonlySet<string>;
  disabled?: boolean;
  onToggle: (taskId: string, nextCompleted: boolean) => void;
};

const CleaningChecklist = React.memo(function CleaningChecklist({
  tasks,
  pendingTaskIds,
  disabled = false,
  onToggle,
}: CleaningChecklistProps) {
  return (
    <Box>
      <Stack spacing={1.25} role="group" aria-label="Tareas de limpieza">
        {tasks.map((task) => {
          const isPending = Boolean(pendingTaskIds?.has(task.id));
          const isDisabled = disabled || isPending;

          return (
            <ButtonBase
              key={task.id}
              type="button"
              role="checkbox"
              aria-checked={task.completed}
              disabled={isDisabled}
              onClick={() => onToggle(task.id, !task.completed)}
              sx={(theme) => {
                const palette = theme.palette.bosque ?? bosquePalette;
                const cleaningColors = palette.status['POR ASEAR'];

                return {
                  width: '100%',
                  minHeight: 52,
                  px: 1.75,
                  py: 1.25,
                  borderRadius: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-start',
                  gap: 1.5,
                  textAlign: 'left',
                  border: '1.5px solid',
                  borderColor: task.completed ? cleaningColors.fg : palette.border,
                  backgroundColor: task.completed ? cleaningColors.bg : palette.surface,
                  transition: 'background-color 150ms ease, border-color 150ms ease',
                  '&:hover:not(:disabled)': {
                    borderColor: cleaningColors.fg,
                    backgroundColor: task.completed
                      ? cleaningColors.bg
                      : palette.surfaceSecondary,
                  },
                  '&:focus-visible': {
                    outline: `2px solid ${cleaningColors.fg}`,
                    outlineOffset: 2,
                  },
                  '&:disabled': {
                    opacity: isPending ? 0.78 : 0.6,
                    cursor: 'not-allowed',
                  },
                };
              }}
            >
              {isPending ? (
                <Box
                  sx={{
                    width: 24,
                    height: 24,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <CircularProgress size={16} />
                </Box>
              ) : (
                <Checkbox
                  checked={task.completed}
                  tabIndex={-1}
                  disableRipple
                  inputProps={{ 'aria-hidden': true }}
                  sx={(theme) => {
                    const cleaningColors = (theme.palette.bosque ?? bosquePalette).status['POR ASEAR'];
                    return {
                      p: 0,
                      flexShrink: 0,
                      color: theme.palette.text.secondary,
                      '&.Mui-checked': {
                        color: cleaningColors.fg,
                      },
                      pointerEvents: 'none',
                    };
                  }}
                />
              )}

              <Typography
                variant="body1"
                sx={{
                  flex: 1,
                  fontSize: '0.95rem',
                  fontWeight: 500,
                  lineHeight: 1.35,
                  color: task.completed ? 'text.secondary' : 'text.primary',
                  textDecoration: task.completed ? 'line-through' : 'none',
                }}
              >
                {task.name}
              </Typography>
            </ButtonBase>
          );
        })}
      </Stack>

      <Typography
        variant="caption"
        sx={{
          display: 'block',
          mt: 2,
          color: 'text.secondary',
        }}
      >
        La lista la define el administrador.
      </Typography>
    </Box>
  );
});

export default CleaningChecklist;
