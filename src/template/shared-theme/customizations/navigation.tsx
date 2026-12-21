import { Theme, Components } from '@mui/material/styles';
import { tabClasses } from '@mui/material/Tab';
import { bosquePalette } from '../themePrimitives';

export const navigationCustomizations: Components<Theme> = {
  MuiMenuItem: {
    styleOverrides: {
      root: {
        borderRadius: 8,
        padding: '8px 12px',
        fontSize: '0.9rem',
        color: bosquePalette.textPrimary,
        '&:hover': {
          backgroundColor: bosquePalette.surfaceSecondary,
        },
      },
    },
  },
  MuiMenu: {
    styleOverrides: {
      list: {
        padding: '6px',
      },
      paper: {
        marginTop: '6px',
        borderRadius: 14,
        border: `1px solid ${bosquePalette.border}`,
        backgroundImage: 'none',
        backgroundColor: bosquePalette.surface,
        boxShadow: '0px 8px 24px rgba(42, 21, 25, 0.12)',
      },
    },
  },
  MuiDrawer: {
    styleOverrides: {
      paper: {
        backgroundColor: bosquePalette.sidebar,
        borderRight: 'none',
      },
    },
  },
  MuiTabs: {
    styleOverrides: {
      root: {
        minHeight: 42,
        borderBottom: `1px solid ${bosquePalette.border}`,
      },
      indicator: {
        height: 2.5,
        borderRadius: '2px 2px 0 0',
        backgroundColor: bosquePalette.status.DISPONIBLE.fg,
      },
    },
  },
  MuiTab: {
    styleOverrides: {
      root: {
        padding: '10px 16px',
        textTransform: 'none',
        minWidth: 'fit-content',
        minHeight: 42,
        fontWeight: 500,
        fontSize: '0.925rem',
        color: bosquePalette.textSecondary,
        '&:hover': {
          color: bosquePalette.textPrimary,
        },
        [`&.${tabClasses.selected}`]: {
          color: bosquePalette.textPrimary,
          fontWeight: 600,
        },
      },
    },
  },
};
