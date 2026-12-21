import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { lazy, Suspense, useEffect, useState } from 'react';
import Dashboard from './features/dashboard/Dashboard';
import SignIn from './features/auth/SignIn';
import RequireAuth from './features/auth/RequireAuth';
import { onSessionExpired } from './features/auth/auth.store';
import TicketPrintPage from './features/ticket/TicketPrintPage';
import RoomsGrid from './features/rooms/RoomsGrid';
import CircularProgress from '@mui/material/CircularProgress';
import Box from '@mui/material/Box';
import Snackbar from '@mui/material/Snackbar';
import Alert from '@mui/material/Alert';

const UsersPage = lazy(() => import('./features/users/UsersPage'));
const ReportsPage = lazy(() => import('./features/reports/ReportsPage'));

function Loading() {
  return (
    <Box sx={{ py: 6, display: 'flex', justifyContent: 'center', width: '100%' }}>
      <CircularProgress />
    </Box>
  );
}

function SessionWatcher() {
  const navigate = useNavigate();
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    return onSessionExpired((reason) => {
      setNotice(reason);
      navigate('/login', { replace: true });
    });
  }, [navigate]);

  return (
    <Snackbar
      open={Boolean(notice)}
      autoHideDuration={6000}
      onClose={() => setNotice(null)}
      anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
    >
      <Alert severity="warning" variant="filled" onClose={() => setNotice(null)}>
        {notice}
      </Alert>
    </Snackbar>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <SessionWatcher />
      <Routes>
        <Route path="/login" element={<SignIn />} />

        <Route
          element={
            <RequireAuth>
              <Dashboard />
            </RequireAuth>
          }
        >
          <Route path="/" element={<RoomsGrid />} />

          <Route
            path="/users"
            element={
              <RequireAuth requireRole="ADMIN">
                <Suspense fallback={<Loading />}>
                  <UsersPage />
                </Suspense>
              </RequireAuth>
            }
          />
          <Route
            path="/reports"
            element={
              <RequireAuth requireRole="ADMIN">
                <Suspense fallback={<Loading />}>
                  <ReportsPage />
                </Suspense>
              </RequireAuth>
            }
          />
        </Route>

        <Route
          path="/print/:folio"
          element={
            <RequireAuth>
              <TicketPrintPage />
            </RequireAuth>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
