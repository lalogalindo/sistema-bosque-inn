import type {} from '@mui/x-date-pickers/themeAugmentation';
import type {} from '@mui/x-charts/themeAugmentation';
import type {} from '@mui/x-data-grid/themeAugmentation';
import type {} from '@mui/x-tree-view/themeAugmentation';
import CssBaseline from '@mui/material/CssBaseline';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import { Outlet } from 'react-router-dom';
import AppNavbar from '../sidebar/AppNavbar';
import Header from '../../template/dashboard/components/Header';
import SideMenu from '../sidebar/SideMenu';
import AppTheme from '../../template/shared-theme/AppTheme';
import { ToastProvider } from './ToastContext';
import {
  chartsCustomizations,
  datePickersCustomizations,
  treeViewCustomizations,
} from '../../template/dashboard/theme/customizations';

const xThemeComponents = {
  ...chartsCustomizations,
  ...datePickersCustomizations,
  ...treeViewCustomizations,
};

export default function Dashboard(props: { disableCustomTheme?: boolean }) {
  return (
    <AppTheme {...props} themeComponents={xThemeComponents}>
      <CssBaseline enableColorScheme />
      <ToastProvider>
        <Box sx={{ display: 'flex', minHeight: '100vh', width: '100%', overflowX: 'hidden' }}>
          <SideMenu />
          <AppNavbar />
          <Box
            component="main"
            sx={{
              flexGrow: 1,
              minWidth: 0,
              minHeight: '100vh',
              backgroundColor: 'background.default',
              overflowX: 'hidden',
            }}
          >
            <Stack
              spacing={1.5}
              sx={{
                width: '100%',
                maxWidth: 1200,
                mx: 'auto',
                px: { xs: 2, sm: 3, md: 4 },
                pb: 6,
                pt: { xs: 9.5, md: 3 },
              }}
            >
              <Header />
              <Outlet />
            </Stack>
          </Box>
        </Box>
      </ToastProvider>
    </AppTheme>
  );
}
