import { useEffect, useState, useSyncExternalStore } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import {
  getSession,
  isSessionChecked,
  subscribeSession,
  type Role,
} from './auth.store';
import { fetchCurrentSession } from './auth.service';

export default function RequireAuth({
  children,
  requireRole,
}: {
  children: React.ReactNode;
  requireRole?: Role;
}) {
  const session = useSyncExternalStore(subscribeSession, getSession, getSession);
  const checked = useSyncExternalStore(
    subscribeSession,
    isSessionChecked,
    isSessionChecked
  );
  const [verifying, setVerifying] = useState(!checked);
  const location = useLocation();

  useEffect(() => {
    if (!checked) {
      let active = true;
      fetchCurrentSession().finally(() => {
        if (active) setVerifying(false);
      });
      return () => {
        active = false;
      };
    }
  }, [checked]);

  if ((verifying && !checked) || !checked) {
    return (
      <Box sx={{ py: 10, display: 'flex', justifyContent: 'center', width: '100%' }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (requireRole && session.role !== requireRole) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
