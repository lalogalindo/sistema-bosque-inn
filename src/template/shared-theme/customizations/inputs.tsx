import { alpha, Theme, Components } from '@mui/material/styles';
import { outlinedInputClasses } from '@mui/material/OutlinedInput';
import { svgIconClasses } from '@mui/material/SvgIcon';
import CheckBoxOutlineBlankRoundedIcon from '@mui/icons-material/CheckBoxOutlineBlankRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';
import { bosquePalette } from '../themePrimitives';

export const inputsCustomizations: Components<Theme> = {
  MuiButtonBase: {
    defaultProps: {
      disableTouchRipple: true,
    },
    styleOverrides: {
      root: {
        boxSizing: 'border-box',
        transition: 'background-color 120ms ease, border-color 120ms ease, color 120ms ease',
        '&:focus-visible': {
          outline: `2px solid ${bosquePalette.primary}`,
          outlineOffset: '2px',
        },
      },
    },
  },
  MuiButton: {
    styleOverrides: {
      root: {
        boxShadow: 'none',
        borderRadius: 10,
        textTransform: 'none',
        fontWeight: 600,
        '&:hover': {
          boxShadow: 'none',
        },
        variants: [
          {
            props: { size: 'small' },
            style: {
              height: '2.25rem',
              padding: '6px 14px',
              fontSize: '0.84rem',
            },
          },
          {
            props: { size: 'medium' },
            style: {
              height: '2.5rem',
              padding: '8px 18px',
            },
          },
          {
            props: { color: 'primary', variant: 'contained' },
            style: {
              color: '#ffffff',
              backgroundColor: bosquePalette.primary,
              backgroundImage: 'none',
              border: `1px solid ${bosquePalette.primary}`,
              '&:hover': {
                backgroundColor: bosquePalette.primaryHover,
                borderColor: bosquePalette.primaryHover,
              },
              '&:disabled': {
                backgroundColor: alpha(bosquePalette.primary, 0.35),
                borderColor: 'transparent',
                color: '#ffffff',
              },
            },
          },
          {
            props: { variant: 'outlined' },
            style: {
              color: bosquePalette.textPrimary,
              border: `1px solid ${bosquePalette.border}`,
              backgroundColor: bosquePalette.surface,
              '&:hover': {
                backgroundColor: bosquePalette.surfaceSecondary,
                borderColor: bosquePalette.textSecondary,
              },
            },
          },
          {
            props: { variant: 'text' },
            style: {
              color: bosquePalette.textSecondary,
              '&:hover': {
                backgroundColor: bosquePalette.surfaceSecondary,
                color: bosquePalette.textPrimary,
              },
            },
          },
        ],
      },
    },
  },
  MuiIconButton: {
    styleOverrides: {
      root: {
        boxShadow: 'none',
        borderRadius: 10,
        color: bosquePalette.textPrimary,
        border: `1px solid ${bosquePalette.border}`,
        backgroundColor: bosquePalette.surface,
        '&:hover': {
          backgroundColor: bosquePalette.surfaceSecondary,
          borderColor: bosquePalette.textSecondary,
        },
        variants: [
          {
            props: { size: 'small' },
            style: {
              width: '2.125rem',
              height: '2.125rem',
              padding: '0.25rem',
              [`& .${svgIconClasses.root}`]: { fontSize: '1.05rem' },
            },
          },
          {
            props: { size: 'medium' },
            style: {
              width: '2.5rem',
              height: '2.5rem',
            },
          },
        ],
      },
    },
  },
  MuiCheckbox: {
    defaultProps: {
      disableRipple: true,
      icon: <CheckBoxOutlineBlankRoundedIcon sx={{ color: 'transparent' }} />,
      checkedIcon: <CheckRoundedIcon sx={{ height: 14, width: 14 }} />,
      indeterminateIcon: <RemoveRoundedIcon sx={{ height: 14, width: 14 }} />,
    },
    styleOverrides: {
      root: {
        margin: 6,
        height: 18,
        width: 18,
        borderRadius: 5,
        border: `1.5px solid ${bosquePalette.border}`,
        backgroundColor: bosquePalette.surface,
        transition: 'border-color 120ms ease, background-color 120ms ease',
        '&:hover': {
          borderColor: bosquePalette.status.DISPONIBLE.fg,
        },
        '&.Mui-focusVisible': {
          outline: `2px solid ${bosquePalette.primary}`,
          outlineOffset: '2px',
        },
        '&.Mui-checked': {
          color: '#ffffff',
          backgroundColor: bosquePalette.status.DISPONIBLE.fg,
          borderColor: bosquePalette.status.DISPONIBLE.fg,
          '&:hover': {
            backgroundColor: '#256549',
          },
        },
      },
    },
  },
  MuiInputBase: {
    styleOverrides: {
      root: {
        border: 'none',
      },
      input: {
        '&::placeholder': {
          opacity: 0.7,
          color: bosquePalette.textSecondary,
        },
      },
    },
  },
  MuiOutlinedInput: {
    styleOverrides: {
      root: {
        borderRadius: 10,
        color: bosquePalette.textPrimary,
        backgroundColor: bosquePalette.surface,
        '& .MuiOutlinedInput-notchedOutline': {
          borderColor: bosquePalette.border,
          borderWidth: 1,
        },
        '&:hover .MuiOutlinedInput-notchedOutline': {
          borderColor: bosquePalette.textSecondary,
        },
        [`&.${outlinedInputClasses.focused} .MuiOutlinedInput-notchedOutline`]: {
          borderColor: bosquePalette.primary,
          borderWidth: 1.5,
        },
      },
    },
  },
  MuiInputAdornment: {
    styleOverrides: {
      root: {
        color: bosquePalette.textSecondary,
      },
    },
  },
  MuiFormLabel: {
    styleOverrides: {
      root: {
        color: bosquePalette.textSecondary,
        '&.Mui-focused': {
          color: bosquePalette.primary,
        },
      },
    },
  },
};
