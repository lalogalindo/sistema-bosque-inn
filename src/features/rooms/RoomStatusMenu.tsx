import * as React from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Divider from '@mui/material/Divider';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Typography from '@mui/material/Typography';
import CircularProgress from '@mui/material/CircularProgress';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import type { RoomStatus } from './rooms.types';
import { bosquePalette } from '../../template/shared-theme/themePrimitives';

// eslint-disable-next-line react-refresh/only-export-components
export const ROOM_STATUS_OPTIONS: Array<{ value: RoomStatus; label: string }> = [
  { value: 'DISPONIBLE', label: 'Disponible' },
  { value: 'OCUPADA', label: 'Ocupada' },
  { value: 'POR ASEAR', label: 'Por asear' },
  { value: 'CERRADA', label: 'Cerrada' },
];

export type RoomStatusMenuProps = {
  status: RoomStatus;
  roomNumber: number;
  disabled?: boolean;
  loading?: boolean;
  onSelectStatus: (nextStatus: RoomStatus) => void;
  onOpenSale?: () => void;
};

export default function RoomStatusMenu({
  status,
  roomNumber,
  disabled = false,
  loading = false,
  onSelectStatus,
  onOpenSale,
}: RoomStatusMenuProps) {
  const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null);
  const open = Boolean(anchorEl);

  const handleOpen = (event: React.MouseEvent<HTMLElement>) => {
    if (disabled || loading) return;
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const handleChooseStatus = (nextStatus: RoomStatus) => {
    handleClose();
    if (nextStatus === status) return;
    onSelectStatus(nextStatus);
  };

  const handleChooseSale = () => {
    handleClose();
    onOpenSale?.();
  };

  return (
    <>
      <ButtonBase
        onClick={handleOpen}
        disabled={disabled || loading}
        aria-label={`Estado de habitación ${roomNumber}: ${status}. Cambiar estado`}
        aria-haspopup="menu"
        aria-expanded={open ? 'true' : undefined}
        sx={(theme) => {
          const palette = theme.palette.bosque ?? bosquePalette;
          const colors = palette.status[status];
          return {
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.5,
            px: 1.5,
            py: 0.6,
            borderRadius: '10px',
            backgroundColor: colors.bg,
            color: colors.fg,
            fontSize: '0.72rem',
            fontWeight: 700,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            border: open
              ? `1.5px solid ${palette.textPrimary}`
              : '1.5px solid transparent',
            transition: 'border-color 120ms ease, filter 120ms ease',
            '&:hover': {
              filter: 'brightness(0.97)',
            },
            '&:disabled': {
              opacity: 0.65,
              cursor: 'not-allowed',
            },
          };
        }}
      >
        <span>{status}</span>
        {loading ? (
          <CircularProgress size={12} color="inherit" />
        ) : (
          <KeyboardArrowDownRoundedIcon
            sx={{
              fontSize: 16,
              transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 150ms ease',
            }}
          />
        )}
      </ButtonBase>

      <Menu
        anchorEl={anchorEl}
        open={open}
        onClose={handleClose}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: {
            sx: {
              minWidth: 215,
            },
          },
        }}
      >
        {ROOM_STATUS_OPTIONS.map((opt) => {
          const isCurrent = opt.value === status;
          const showOpensCheckinHint = opt.value === 'OCUPADA' && !isCurrent;
          const blockedByCleaning = status === 'POR ASEAR' && opt.value === 'DISPONIBLE';

          return (
            <MenuItem
              key={opt.value}
              selected={isCurrent}
              disabled={blockedByCleaning}
              onClick={() => handleChooseStatus(opt.value)}
              sx={(theme) => {
                const colors = theme.palette.bosque.status[opt.value];
                return {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1.5,
                  py: 1,
                  px: 1.5,
                  my: 0.25,
                  borderRadius: '10px',
                  backgroundColor: isCurrent ? colors.bg : 'transparent',
                  '&.Mui-selected': {
                    backgroundColor: colors.bg,
                    '&:hover': {
                      backgroundColor: colors.bg,
                    },
                  },
                };
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                <Box
                  sx={(theme) => ({
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    bgcolor: theme.palette.bosque.status[opt.value].fg,
                    flexShrink: 0,
                  })}
                />
                <Typography
                  variant="body2"
                  sx={{
                    fontWeight: isCurrent ? 600 : 400,
                    color: 'text.primary',
                  }}
                >
                  {opt.label}
                </Typography>
              </Box>

              {isCurrent && (
                <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 500 }}>
                  actual
                </Typography>
              )}

              {showOpensCheckinHint && (
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  abre registro
                </Typography>
              )}

              {blockedByCleaning && (
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  usa checklist
                </Typography>
              )}
            </MenuItem>
          );
        })}

        {status === 'OCUPADA' && onOpenSale
          ? [
              <Divider key="sale-divider" sx={{ my: 0.75 }} />,
              <MenuItem
                key="sale-action"
                onClick={handleChooseSale}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1.5,
                  py: 1,
                  px: 1.5,
                  borderRadius: '10px',
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                  <Box
                    sx={{
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      bgcolor: 'bosque.textPrimary',
                      flexShrink: 0,
                    }}
                  />
                  <Typography variant="body2" sx={{ fontWeight: 500, color: 'text.primary' }}>
                    Venta
                  </Typography>
                </Box>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  abre ticket
                </Typography>
              </MenuItem>,
            ]
          : null}
      </Menu>
    </>
  );
}
