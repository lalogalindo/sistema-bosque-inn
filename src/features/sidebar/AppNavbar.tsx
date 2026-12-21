import * as React from 'react';
import { alpha } from '@mui/material/styles';
import AppBar from '@mui/material/AppBar';
import Stack from '@mui/material/Stack';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import MenuRoundedIcon from '@mui/icons-material/MenuRounded';
import SideMenuMobile from './SideMenuMobile';
import MenuButton from './MenuButton';

export default function AppNavbar() {
  const [open, setOpen] = React.useState(false);

  const toggleDrawer = (newOpen: boolean) => () => {
    setOpen(newOpen);
  };

  return (
    <AppBar
      position="fixed"
      elevation={0}
      sx={(theme) => ({
        display: { xs: 'block', md: 'none' },
        boxShadow: 'none',
        bgcolor: theme.palette.bosque.sidebar,
        backgroundImage: 'none',
        borderBottom: `1px solid ${alpha(theme.palette.bosque.sidebarText, 0.14)}`,
        color: '#ffffff',
      })}
    >
      <Toolbar sx={{ minHeight: 58, px: 2 }}>
        <Stack
          direction="row"
          sx={{
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%',
            gap: 1,
          }}
        >
          <Typography
            variant="h4"
            component="span"
            sx={{
              color: '#ffffff',
              fontSize: '1.25rem',
              letterSpacing: '-0.01em',
            }}
          >
            Bosque Inn
          </Typography>
          <MenuButton
            aria-label="Abrir menú de navegación"
            onClick={toggleDrawer(true)}
            sx={(theme) => ({
              color: '#ffffff',
              borderColor: alpha(theme.palette.bosque.sidebarText, 0.28),
              backgroundColor: 'transparent',
              '&:hover': {
                backgroundColor: theme.palette.bosque.sidebarHover,
                borderColor: alpha(theme.palette.bosque.sidebarText, 0.5),
              },
            })}
          >
            <MenuRoundedIcon />
          </MenuButton>
          <SideMenuMobile open={open} toggleDrawer={toggleDrawer} />
        </Stack>
      </Toolbar>
    </AppBar>
  );
}
