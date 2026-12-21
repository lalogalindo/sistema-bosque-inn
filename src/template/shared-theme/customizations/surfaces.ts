import { Theme, Components } from '@mui/material/styles';
import { bosquePalette } from '../themePrimitives';

export const surfacesCustomizations: Components<Theme> = {
  MuiPaper: {
    defaultProps: {
      elevation: 0,
    },
    styleOverrides: {
      root: {
        backgroundImage: 'none',
        backgroundColor: bosquePalette.surface,
      },
    },
  },
  MuiCard: {
    styleOverrides: {
      root: {
        padding: 0,
        transition: 'box-shadow 150ms ease, border-color 150ms ease',
        backgroundColor: bosquePalette.surface,
        borderRadius: 16,
        border: `1px solid ${bosquePalette.border}`,
        boxShadow: '0px 1px 3px rgba(42, 21, 25, 0.04)',
      },
    },
  },
  MuiCardContent: {
    styleOverrides: {
      root: {
        padding: 20,
        '&:last-child': { paddingBottom: 20 },
      },
    },
  },
  MuiCardHeader: {
    styleOverrides: {
      root: {
        padding: 0,
      },
    },
  },
  MuiCardActions: {
    styleOverrides: {
      root: {
        padding: 0,
      },
    },
  },
};
