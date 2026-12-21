import * as React from 'react';
import { useSyncExternalStore } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { alpha } from '@mui/material/styles';

import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';

import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import CreditCardOutlinedIcon from '@mui/icons-material/CreditCardOutlined';
import PeopleOutlineRoundedIcon from '@mui/icons-material/PeopleOutlineRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';

import { useLogout } from '../auth/useLogout';
import { getCurrentUser, subscribeSession } from '../auth/auth.store';

type MenuItem = {
  text: string;
  to: string;
  icon: React.ReactNode;
  adminOnly: boolean;
};

const mainListItems: MenuItem[] = [
  { text: 'Habitaciones', to: '/', icon: <HomeOutlinedIcon fontSize="small" />, adminOnly: false },
  { text: 'Corte de Caja', to: '/reports', icon: <CreditCardOutlinedIcon fontSize="small" />, adminOnly: true },
  { text: 'Usuarios', to: '/users', icon: <PeopleOutlineRoundedIcon fontSize="small" />, adminOnly: true },
];

export default function MenuContent({ onNavigate }: { onNavigate?: () => void }) {
  const logout = useLogout();
  const { pathname } = useLocation();
  const user = useSyncExternalStore(subscribeSession, getCurrentUser, getCurrentUser);
  const isAdmin = user?.role?.toUpperCase() === 'ADMIN';

  const visibleItems = mainListItems.filter((item) => !item.adminOnly || isAdmin);

  return (
    <Stack sx={{ flexGrow: 1, px: 1.5, py: 2, justifyContent: 'space-between' }}>
      <List disablePadding sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
        {visibleItems.map((item) => {
          const selected =
            pathname === item.to || (item.to !== '/' && pathname.startsWith(item.to));

          return (
            <ListItem key={item.to} disablePadding sx={{ display: 'block' }}>
              <ListItemButton
                component={NavLink}
                to={item.to}
                selected={selected}
                onClick={onNavigate}
                sx={(theme) => ({
                  borderRadius: '10px',
                  px: 1.75,
                  py: 1.2,
                  gap: 1.5,
                  color: selected
                    ? theme.palette.bosque.sidebarActiveText
                    : theme.palette.bosque.sidebarText,
                  backgroundColor: selected
                    ? theme.palette.bosque.sidebarActive
                    : 'transparent',
                  '&:hover': {
                    backgroundColor: selected
                      ? theme.palette.bosque.sidebarActive
                      : theme.palette.bosque.sidebarHover,
                  },
                  '&.Mui-selected': {
                    backgroundColor: theme.palette.bosque.sidebarActive,
                    color: theme.palette.bosque.sidebarActiveText,
                    '&:hover': {
                      backgroundColor: theme.palette.bosque.sidebarActive,
                    },
                  },
                })}
              >
                <ListItemIcon
                  sx={{
                    minWidth: 0,
                    color: 'inherit',
                  }}
                >
                  {item.icon}
                </ListItemIcon>
                <ListItemText
                  primary={item.text}
                  slotProps={{
                    primary: {
                      sx: {
                        fontSize: '0.92rem',
                        fontWeight: selected ? 600 : 400,
                        color: 'inherit',
                      },
                    },
                  }}
                />
              </ListItemButton>
            </ListItem>
          );
        })}
      </List>

      <List
        disablePadding
        sx={(theme) => ({
          pt: 1.5,
          mt: 2,
          borderTop: `1px solid ${alpha(theme.palette.bosque.sidebarText, 0.14)}`,
        })}
      >
        <ListItem disablePadding sx={{ display: 'block' }}>
          <ListItemButton
            onClick={() => {
              onNavigate?.();
              logout();
            }}
            sx={(theme) => ({
              borderRadius: '10px',
              px: 1.75,
              py: 1.15,
              gap: 1.5,
              color: theme.palette.bosque.sidebarText,
              '&:hover': {
                backgroundColor: theme.palette.bosque.sidebarHover,
              },
            })}
          >
            <ListItemIcon sx={{ minWidth: 0, color: 'inherit' }}>
              <LogoutRoundedIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText
              primary="Cerrar sesión"
              slotProps={{
                primary: {
                  sx: {
                    fontSize: '0.9rem',
                    fontWeight: 500,
                    color: 'inherit',
                  },
                },
              }}
            />
          </ListItemButton>
        </ListItem>
      </List>
    </Stack>
  );
}
