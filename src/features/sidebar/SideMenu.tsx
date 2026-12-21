import { useSyncExternalStore } from 'react';
import { styled, alpha } from '@mui/material/styles';
import Avatar from '@mui/material/Avatar';
import MuiDrawer, { drawerClasses } from '@mui/material/Drawer';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import MenuContent from './MenuContent';

import { getSession, subscribeSession } from '../auth/auth.store';

export const SIDEBAR_WIDTH = 248;

const Drawer = styled(MuiDrawer)({
  width: SIDEBAR_WIDTH,
  flexShrink: 0,
  boxSizing: 'border-box',
  [`& .${drawerClasses.paper}`]: {
    width: SIDEBAR_WIDTH,
    boxSizing: 'border-box',
    borderRight: 'none',
  },
});

// eslint-disable-next-line react-refresh/only-export-components
export function formatRoleLabel(role?: string | null): string {
  const upper = (role ?? '').toUpperCase();
  if (upper === 'ADMIN') return 'Administrador';
  if (upper === 'STAFF') return 'Personal';
  return role || 'Usuario';
}

export default function SideMenu() {
  const session = useSyncExternalStore(subscribeSession, getSession, getSession);
  const displayName = session?.name ?? session?.username ?? 'Usuario';
  const initial = displayName.trim().charAt(0).toUpperCase() || 'U';

  return (
    <Drawer
      variant="permanent"
      sx={(theme) => ({
        display: { xs: 'none', md: 'block' },
        [`& .${drawerClasses.paper}`]: {
          backgroundColor: theme.palette.bosque.sidebar,
          color: theme.palette.bosque.sidebarText,
        },
      })}
    >
      <Stack
        direction="row"
        sx={(theme) => ({
          px: 2.5,
          py: 2.75,
          gap: 1.5,
          alignItems: 'center',
          borderBottom: `1px solid ${alpha(theme.palette.bosque.sidebarText, 0.14)}`,
        })}
      >
        <Avatar
          alt={displayName}
          sx={(theme) => ({
            width: 40,
            height: 40,
            bgcolor: theme.palette.bosque.avatarBg,
            color: theme.palette.bosque.avatarText,
            fontWeight: 700,
            fontSize: '0.95rem',
          })}
        >
          {initial}
        </Avatar>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            variant="body2"
            noWrap
            sx={{
              fontWeight: 700,
              color: '#ffffff',
              lineHeight: 1.25,
            }}
          >
            {displayName}
          </Typography>
          <Typography
            variant="caption"
            noWrap
            sx={(theme) => ({
              display: 'block',
              color: alpha(theme.palette.bosque.sidebarText, 0.78),
              lineHeight: 1.3,
              mt: 0.25,
            })}
          >
            {formatRoleLabel(session?.role)}
          </Typography>
        </Box>
      </Stack>

      <Box
        sx={{
          overflowY: 'auto',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <MenuContent />
      </Box>
    </Drawer>
  );
}
