import * as React from 'react';
import Snackbar from '@mui/material/Snackbar';
import Box from '@mui/material/Box';

type ToastContextValue = {
  showToast: (message: string) => void;
};

const ToastContext = React.createContext<ToastContextValue>({
  showToast: () => {},
});

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  return React.useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [message, setMessage] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);

  const showToast = React.useCallback((msg: string) => {
    setMessage(msg);
    setOpen(true);
  }, []);

  const handleClose = (_event?: React.SyntheticEvent | Event, reason?: string) => {
    if (reason === 'clickaway') return;
    setOpen(false);
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <Snackbar
        open={open}
        autoHideDuration={2000}
        onClose={handleClose}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Box
          role="status"
          aria-live="polite"
          sx={{
            bgcolor: 'bosque.snackbarBg',
            color: 'bosque.snackbarText',
            px: 2.5,
            py: 1.25,
            borderRadius: '10px',
            fontSize: '0.875rem',
            fontWeight: 500,
            boxShadow: '0px 8px 24px rgba(42, 21, 25, 0.25)',
            maxWidth: '90vw',
            textAlign: 'center',
          }}
        >
          {message}
        </Box>
      </Snackbar>
    </ToastContext.Provider>
  );
}
