import { useSyncExternalStore } from 'react';
import { alpha } from '@mui/material/styles';
import Avatar from '@mui/material/Avatar';
import Drawer, { drawerClasses } from '@mui/material/Drawer';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';

import MenuContent from './MenuContent';
import { formatRoleLabel } from './SideMenu';
import { getSession, subscribeSession } from '../auth/auth.store';

interface SideMenuMobileProps {
  open: boolean | undefined;
  toggleDrawer: (newOpen: boolean) => () => void;
}

export default function SideMenuMobile({ open, toggleDrawer }: SideMenuMobileProps) {
  const session = useSyncExternalStore(subscribeSession, getSession, getSession);
  const displayName = session?.name ?? session?.username ?? 'Usuario';
  const initial = displayName.trim().charAt(0).toUpperCase() || 'U';

  return (
    <Drawer
      anchor="left"
      open={open}
      onClose={toggleDrawer(false)}
      sx={(theme) => ({
        zIndex: theme.zIndex.drawer + 1,
        [`& .${drawerClasses.paper}`]: {
          backgroundImage: 'none',
          backgroundColor: theme.palette.bosque.sidebar,
          color: theme.palette.bosque.sidebarText,
          width: 260,
          maxWidth: '82vw',
        },
      })}
    >
      <Stack sx={{ height: '100%' }}>
        <Stack
          direction="row"
          sx={(theme) => ({
            px: 2.5,
            py: 2.5,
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
              sx={{ fontWeight: 700, color: '#ffffff', lineHeight: 1.25 }}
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
          <MenuContent onNavigate={toggleDrawer(false)} />
        </Box>
      </Stack>
    </Drawer>
  );
}
