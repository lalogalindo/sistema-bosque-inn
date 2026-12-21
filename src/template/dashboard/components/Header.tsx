import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

export default function Header() {
  return (
    <Stack
      direction="row"
      sx={{
        width: '100%',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
      spacing={1}
    >
      <Stack direction="row" spacing={0.75} alignItems="center">
        <Typography variant="body2" sx={{ color: 'text.secondary', fontSize: '0.85rem' }}>
          Dashboard
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', fontSize: '0.85rem' }}>
          /
        </Typography>
        <Typography
          variant="body2"
          sx={{ color: 'text.primary', fontWeight: 600, fontSize: '0.85rem' }}
        >
          Home
        </Typography>
      </Stack>
    </Stack>
  );
}
