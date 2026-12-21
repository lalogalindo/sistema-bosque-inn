import { createTheme, alpha, PaletteMode, Shadows } from '@mui/material/styles';

export const FONT_SANS =
  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
export const FONT_SERIF =
  "'Playfair Display', Georgia, 'Times New Roman', serif";

export const bosquePalette = {
  background: '#f4eeef',
  surface: '#ffffff',
  surfaceSecondary: '#f8f2f3',
  textPrimary: '#2a1519',
  textSecondary: '#7a6468',
  border: '#e6d9db',
  primary: '#3a1220',
  primaryHover: '#521b2f',
  sidebar: '#3a1220',
  sidebarHover: '#521b2f',
  sidebarText: '#e2c7cd',
  sidebarActive: '#f3dfe2',
  sidebarActiveText: '#3a1220',
  avatarBg: '#e6ca8d',
  avatarText: '#3a1220',
  snackbarBg: '#2a1519',
  snackbarText: '#ffffff',
  status: {
    DISPONIBLE: { fg: '#2f7d5b', bg: '#e3f3ec' },
    OCUPADA: { fg: '#b0560a', bg: '#fdecd6' },
    'POR ASEAR': { fg: '#5b4bb0', bg: '#ebe8f8' },
    CERRADA: { fg: '#b3202e', bg: '#fbe6e4' },
    TAXI: { fg: '#6b4e00', bg: '#fff3c4' },
  },
} as const;

export type BosquePalette = typeof bosquePalette;

declare module '@mui/material/Paper' {
  interface PaperPropsVariantOverrides {
    highlighted: true;
  }
}

declare module '@mui/material/styles' {
  interface ColorRange {
    50: string;
    100: string;
    200: string;
    300: string;
    400: string;
    500: string;
    600: string;
    700: string;
    800: string;
    900: string;
  }

  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface PaletteColor extends ColorRange {}

  interface Palette {
    baseShadow: string;
    bosque: BosquePalette;
  }

  interface PaletteOptions {
    baseShadow?: string;
    bosque?: BosquePalette;
  }
}

const defaultTheme = createTheme();
const customShadows: Shadows = [...defaultTheme.shadows];

export const brand = {
  50: '#f8f2f3',
  100: '#f3dfe2',
  200: '#e2c7cd',
  300: '#b67d8b',
  400: '#783447',
  500: '#521b2f',
  600: '#3a1220',
  700: '#2d0d18',
  800: '#220912',
  900: '#16050b',
};

export const gray = {
  50: '#f8f2f3',
  100: '#f4eeef',
  200: '#e6d9db',
  300: '#d6c4c7',
  400: '#a89397',
  500: '#7a6468',
  600: '#5c464a',
  700: '#422c30',
  800: '#2a1519',
  900: '#1c0c0f',
};

export const green = {
  50: '#e3f3ec',
  100: '#c9e8da',
  200: '#9dd6bc',
  300: '#6bbf99',
  400: '#439c74',
  500: '#2f7d5b',
  600: '#256549',
  700: '#1c4e38',
  800: '#133727',
  900: '#0a2117',
};

export const orange = {
  50: '#fdecd6',
  100: '#fbdcb4',
  200: '#f6bf7c',
  300: '#ee9b45',
  400: '#d4741a',
  500: '#b0560a',
  600: '#8f4407',
  700: '#6e3305',
  800: '#4f2403',
  900: '#331602',
};

export const red = {
  50: '#fbe6e4',
  100: '#f7cdc9',
  200: '#eea39d',
  300: '#e2746c',
  400: '#ce423b',
  500: '#b3202e',
  600: '#921824',
  700: '#71121b',
  800: '#520c13',
  900: '#36070c',
};

const softShadow =
  '0px 1px 2px rgba(42, 21, 25, 0.04), 0px 4px 12px rgba(42, 21, 25, 0.04)';

export const getDesignTokens = (mode: PaletteMode) => {
  customShadows[1] = softShadow;

  return {
    palette: {
      mode,
      bosque: bosquePalette,
      primary: {
        light: bosquePalette.primaryHover,
        main: bosquePalette.primary,
        dark: brand[800],
        contrastText: '#ffffff',
      },
      secondary: {
        light: bosquePalette.sidebarActive,
        main: bosquePalette.primaryHover,
        dark: bosquePalette.primary,
        contrastText: '#ffffff',
      },
      info: {
        light: bosquePalette.status['POR ASEAR'].bg,
        main: bosquePalette.status['POR ASEAR'].fg,
        dark: '#44368a',
        contrastText: '#ffffff',
      },
      warning: {
        light: bosquePalette.status.OCUPADA.bg,
        main: bosquePalette.status.OCUPADA.fg,
        dark: orange[700],
        contrastText: '#ffffff',
      },
      error: {
        light: bosquePalette.status.CERRADA.bg,
        main: bosquePalette.status.CERRADA.fg,
        dark: red[700],
        contrastText: '#ffffff',
      },
      success: {
        light: bosquePalette.status.DISPONIBLE.bg,
        main: bosquePalette.status.DISPONIBLE.fg,
        dark: green[700],
        contrastText: '#ffffff',
      },
      grey: {
        ...gray,
      },
      divider: bosquePalette.border,
      background: {
        default: bosquePalette.background,
        paper: bosquePalette.surface,
      },
      text: {
        primary: bosquePalette.textPrimary,
        secondary: bosquePalette.textSecondary,
      },
      action: {
        hover: alpha(bosquePalette.primary, 0.04),
        selected: alpha(bosquePalette.primary, 0.08),
      },
      baseShadow: softShadow,
    },
    typography,
    shape,
    shadows: customShadows,
  };
};

export const colorSchemes = {
  light: {
    palette: {
      bosque: bosquePalette,
      primary: {
        light: bosquePalette.primaryHover,
        main: bosquePalette.primary,
        dark: brand[800],
        contrastText: '#ffffff',
      },
      secondary: {
        light: bosquePalette.sidebarActive,
        main: bosquePalette.primaryHover,
        dark: bosquePalette.primary,
        contrastText: '#ffffff',
      },
      info: {
        light: bosquePalette.status['POR ASEAR'].bg,
        main: bosquePalette.status['POR ASEAR'].fg,
        dark: '#44368a',
        contrastText: '#ffffff',
      },
      warning: {
        light: bosquePalette.status.OCUPADA.bg,
        main: bosquePalette.status.OCUPADA.fg,
        dark: orange[700],
        contrastText: '#ffffff',
      },
      error: {
        light: bosquePalette.status.CERRADA.bg,
        main: bosquePalette.status.CERRADA.fg,
        dark: red[700],
        contrastText: '#ffffff',
      },
      success: {
        light: bosquePalette.status.DISPONIBLE.bg,
        main: bosquePalette.status.DISPONIBLE.fg,
        dark: green[700],
        contrastText: '#ffffff',
      },
      grey: {
        ...gray,
      },
      divider: bosquePalette.border,
      background: {
        default: bosquePalette.background,
        paper: bosquePalette.surface,
      },
      text: {
        primary: bosquePalette.textPrimary,
        secondary: bosquePalette.textSecondary,
      },
      action: {
        hover: alpha(bosquePalette.primary, 0.04),
        selected: alpha(bosquePalette.primary, 0.08),
      },
      baseShadow: softShadow,
    },
  },
};

export const typography = {
  fontFamily: FONT_SANS,
  h1: {
    fontFamily: FONT_SERIF,
    fontSize: defaultTheme.typography.pxToRem(38),
    fontWeight: 700,
    lineHeight: 1.15,
    letterSpacing: '-0.02em',
  },
  h2: {
    fontFamily: FONT_SERIF,
    fontSize: defaultTheme.typography.pxToRem(32),
    fontWeight: 700,
    lineHeight: 1.2,
    letterSpacing: '-0.015em',
  },
  h3: {
    fontFamily: FONT_SERIF,
    fontSize: defaultTheme.typography.pxToRem(26),
    fontWeight: 700,
    lineHeight: 1.25,
  },
  h4: {
    fontFamily: FONT_SERIF,
    fontSize: defaultTheme.typography.pxToRem(22),
    fontWeight: 700,
    lineHeight: 1.3,
  },
  h5: {
    fontSize: defaultTheme.typography.pxToRem(20),
    fontWeight: 700,
    lineHeight: 1.3,
  },
  h6: {
    fontSize: defaultTheme.typography.pxToRem(16),
    fontWeight: 600,
    lineHeight: 1.4,
  },
  subtitle1: {
    fontSize: defaultTheme.typography.pxToRem(16),
    fontWeight: 600,
  },
  subtitle2: {
    fontSize: defaultTheme.typography.pxToRem(14),
    fontWeight: 600,
  },
  body1: {
    fontSize: defaultTheme.typography.pxToRem(14),
    lineHeight: 1.5,
  },
  body2: {
    fontSize: defaultTheme.typography.pxToRem(14),
    fontWeight: 400,
    lineHeight: 1.5,
  },
  caption: {
    fontSize: defaultTheme.typography.pxToRem(12),
    fontWeight: 400,
    lineHeight: 1.4,
  },
  overline: {
    fontSize: defaultTheme.typography.pxToRem(11),
    fontWeight: 700,
    letterSpacing: '0.08em',
    textTransform: 'uppercase' as const,
    lineHeight: 1.4,
  },
};

export const shape = {
  borderRadius: 10,
};

const defaultShadows = [
  'none',
  softShadow,
  '0px 2px 6px rgba(42, 21, 25, 0.05), 0px 8px 20px rgba(42, 21, 25, 0.06)',
  '0px 4px 12px rgba(42, 21, 25, 0.08), 0px 12px 28px rgba(42, 21, 25, 0.08)',
  ...defaultTheme.shadows.slice(4),
] as Shadows;
export const shadows = defaultShadows;
