import { Theme, Components } from '@mui/material/styles';
import { bosquePalette } from '../themePrimitives';

export const feedbackCustomizations: Components<Theme> = {
  MuiAlert: {
    styleOverrides: {
      root: {
        borderRadius: 12,
        fontSize: '0.875rem',
      },
      standardWarning: {
        backgroundColor: bosquePalette.status.OCUPADA.bg,
        color: bosquePalette.textPrimary,
        border: `1px solid ${bosquePalette.border}`,
        '& .MuiAlert-icon': {
          color: bosquePalette.status.OCUPADA.fg,
        },
      },
      standardInfo: {
        backgroundColor: bosquePalette.surfaceSecondary,
        color: bosquePalette.textPrimary,
        border: `1px solid ${bosquePalette.border}`,
        '& .MuiAlert-icon': {
          color: bosquePalette.primary,
        },
      },
      standardError: {
        backgroundColor: bosquePalette.status.CERRADA.bg,
        color: bosquePalette.status.CERRADA.fg,
        border: `1px solid ${bosquePalette.border}`,
        '& .MuiAlert-icon': {
          color: bosquePalette.status.CERRADA.fg,
        },
      },
      standardSuccess: {
        backgroundColor: bosquePalette.status.DISPONIBLE.bg,
        color: bosquePalette.status.DISPONIBLE.fg,
        border: `1px solid ${bosquePalette.border}`,
        '& .MuiAlert-icon': {
          color: bosquePalette.status.DISPONIBLE.fg,
        },
      },
    },
  },
  MuiDialog: {
    styleOverrides: {
      paper: {
        borderRadius: 20,
        border: `1px solid ${bosquePalette.border}`,
        boxShadow: '0px 12px 36px rgba(42, 21, 25, 0.16)',
        backgroundColor: bosquePalette.surface,
      },
    },
  },
  MuiLinearProgress: {
    styleOverrides: {
      root: {
        height: 8,
        borderRadius: 8,
        backgroundColor: bosquePalette.border,
      },
    },
  },
};
