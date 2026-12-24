import * as React from 'react';
import Box from '@mui/material/Box';
import LinearProgress from '@mui/material/LinearProgress';
import Typography from '@mui/material/Typography';
import { bosquePalette } from '../../../template/shared-theme/themePrimitives';

export type CleaningProgressProps = {
  label?: string;
  completed: number;
  total: number;
  counterSuffix?: string;
};

const CleaningProgress = React.memo(function CleaningProgress({
  label = 'Limpieza',
  completed,
  total,
  counterSuffix = '',
}: CleaningProgressProps) {
  const safeTotal = Math.max(0, total);
  const safeCompleted = Math.min(Math.max(0, completed), safeTotal);
  const percent = safeTotal > 0 ? Math.round((safeCompleted / safeTotal) * 100) : 0;
  const counterText = counterSuffix
    ? `${safeCompleted} de ${safeTotal} ${counterSuffix}`
    : `${safeCompleted} de ${safeTotal}`;

  return (
    <Box sx={{ width: '100%' }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          mb: 0.75,
        }}
      >
        <Typography
          variant="body2"
          sx={{
            color: 'text.secondary',
            fontWeight: 500,
            fontSize: '0.84rem',
          }}
        >
          {label}
        </Typography>

        <Typography
          variant="body2"
          sx={{
            color: 'text.primary',
            fontWeight: 700,
            fontSize: '0.84rem',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {counterText}
        </Typography>
      </Box>

      <LinearProgress
        variant="determinate"
        value={percent}
        aria-label={`${label}: ${counterText}`}
        sx={(theme) => {
          const cleaningColors = (theme.palette.bosque ?? bosquePalette).status['POR ASEAR'];
          return {
            height: 7,
            borderRadius: 999,
            backgroundColor: cleaningColors.bg,
            '& .MuiLinearProgress-bar': {
              borderRadius: 999,
              backgroundColor: cleaningColors.fg,
              transition: 'transform 220ms ease',
            },
          };
        }}
      />
    </Box>
  );
});

export default CleaningProgress;
