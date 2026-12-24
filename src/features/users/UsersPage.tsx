import { useEffect, useState, useCallback, useMemo } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Paper from '@mui/material/Paper';
import IconButton from '@mui/material/IconButton';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import LockResetRoundedIcon from '@mui/icons-material/LockResetRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import TextField from '@mui/material/TextField';
import MenuItem from '@mui/material/MenuItem';
import Switch from '@mui/material/Switch';
import FormControlLabel from '@mui/material/FormControlLabel';
import Checkbox from '@mui/material/Checkbox';
import Grid from '@mui/material/Grid';
import Alert from '@mui/material/Alert';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import InputAdornment from '@mui/material/InputAdornment';

import { http } from '../../api/httpClient';
import { getCurrentUser } from '../auth/auth.store';
import { useToast } from '../dashboard/ToastContext';
import {
  getRooms,
  updateRoomConfig,
  type RoomWithSession,
} from '../rooms/services/rooms.service';
import { roundMoney } from '../rooms/utils/formatters';
import CleaningSettings from '../cleaning/components/CleaningSettings';

const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

type Schedule = {
  day_of_week: number;
  is_working: boolean;
  start_time: string;
  end_time: string;
};

type User = {
  id: string;
  username: string;
  role: 'ADMIN' | 'STAFF';
  is_active: boolean;
  allow_any_time: boolean;
  user_schedules: Schedule[];
};

type RoomConfigRow = {
  id: string;
  number: number;
  name: string;
  cost: string;
  baseHours: string;
  originalName: string;
  originalCost: number;
  originalBaseMinutes: number;
};

type RoomRowErrors = {
  name?: string;
  cost?: string;
  baseHours?: string;
};

function defaultSchedules(): Schedule[] {
  return Array.from({ length: 7 }, (_, i) => ({
    day_of_week: i,
    is_working: i >= 1 && i <= 5,
    start_time: '08:00',
    end_time: '16:00',
  }));
}

function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function fromMinutes(mins: number): string {
  const wrapped = ((mins % (24 * 60)) + 24 * 60) % (24 * 60);
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getDuration(start: string, end: string): number {
  let diff = toMinutes(end) - toMinutes(start);
  if (diff <= 0) diff += 24 * 60;
  return diff;
}

function fmtDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

// ─── Edit/Create Dialog ───
function UserDialog({
  open,
  user,
  onClose,
  onSaved,
}: {
  open: boolean;
  user: User | null;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const isNew = !user;

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'STAFF'>('STAFF');
  const [isActive, setIsActive] = useState(true);
  const [allowAnyTime, setAllowAnyTime] = useState(false);
  const [schedules, setSchedules] = useState<Schedule[]>(defaultSchedules());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) {
      setUsername(user.username);
      setPassword('');
      setRole(user.role);
      setIsActive(user.is_active);
      setAllowAnyTime(user.allow_any_time);
      const merged = defaultSchedules().map((def) => {
        const existing = user.user_schedules.find((s) => s.day_of_week === def.day_of_week);
        return existing ?? def;
      });
      setSchedules(merged);
    } else {
      setUsername('');
      setPassword('');
      setRole('STAFF');
      setIsActive(true);
      setAllowAnyTime(false);
      setSchedules(defaultSchedules());
    }
    setError('');
  }, [user, open]);

  function updateSchedule(day: number, patch: Partial<Schedule>) {
    setSchedules((prev) =>
      prev.map((s) => (s.day_of_week === day ? { ...s, ...patch } : s))
    );
  }

  function handleStartChange(day: number, newStart: string, currentEnd: string) {
    const current = schedules.find((s) => s.day_of_week === day);
    const currentDuration = getDuration(current?.start_time ?? '08:00', currentEnd);
    const newEnd = fromMinutes(toMinutes(newStart) + currentDuration);
    updateSchedule(day, { start_time: newStart, end_time: newEnd });
  }

  function handleEndChange(day: number, newEnd: string) {
    updateSchedule(day, { end_time: newEnd });
  }

  function handleDurationChange(day: number, newDurationHours: number, startTime: string) {
    const mins = Math.max(30, Math.round(newDurationHours * 60));
    const newEnd = fromMinutes(toMinutes(startTime) + mins);
    updateSchedule(day, { end_time: newEnd });
  }

  async function handleSave() {
    if (!username.trim()) {
      setError('El usuario es requerido.');
      return;
    }
    if (isNew && password.length < 6) {
      setError('La contraseña inicial debe tener al menos 6 caracteres.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      if (isNew) {
        await http.post('/api/admin/users', {
          username: username.trim(),
          password,
          role,
          allow_any_time: allowAnyTime,
          schedules,
        });
        onSaved(`Usuario ${username.trim()} creado`);
      } else {
        await http.patch(`/api/admin/users/${user!.id}`, {
          role,
          is_active: isActive,
          allow_any_time: allowAnyTime,
          schedules,
        });
        onSaved(`Usuario ${user!.username} actualizado`);
      }
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error al guardar');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontFamily: 'inherit', fontWeight: 700, pb: 1 }}>
        {isNew ? 'Nuevo usuario' : `Editar usuario: ${user!.username}`}
      </DialogTitle>
      <DialogContent sx={{ pt: 1 }}>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        <Grid container spacing={2} sx={{ mt: 0.5 }}>
          <Grid size={{ xs: 12, sm: isNew ? 4 : 6 }}>
            <TextField
              label="Usuario"
              size="small"
              fullWidth
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={!isNew}
            />
          </Grid>

          {isNew && (
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField
                label="Contraseña inicial"
                size="small"
                type="password"
                fullWidth
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                helperText="Mínimo 6 caracteres"
              />
            </Grid>
          )}

          <Grid size={{ xs: 12, sm: isNew ? 4 : 6 }}>
            <TextField
              select
              label="Rol"
              size="small"
              fullWidth
              value={role}
              onChange={(e) => setRole(e.target.value as 'ADMIN' | 'STAFF')}
            >
              <MenuItem value="ADMIN">Admin</MenuItem>
              <MenuItem value="STAFF">Staff</MenuItem>
            </TextField>
          </Grid>
        </Grid>

        <Stack direction="row" spacing={3} flexWrap="wrap" useFlexGap sx={{ mt: 2 }}>
          {!isNew && (
            <FormControlLabel
              control={<Switch checked={isActive} onChange={(_, v) => setIsActive(v)} />}
              label="Activo"
            />
          )}
          <FormControlLabel
            control={<Switch checked={allowAnyTime} onChange={(_, v) => setAllowAnyTime(v)} />}
            label="Ingreso libre (fuera de turno)"
          />
        </Stack>

        <Typography variant="overline" sx={{ display: 'block', mt: 2.5, mb: 1, color: 'text.secondary' }}>
          Horario semanal
        </Typography>

        <TableContainer
          component={Paper}
          variant="outlined"
          sx={{ borderRadius: '12px', borderColor: 'divider', overflowX: 'auto' }}
        >
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Día</TableCell>
                <TableCell align="center">Trabaja</TableCell>
                <TableCell>Entrada</TableCell>
                <TableCell>Salida</TableCell>
                <TableCell align="center">Duración (hrs)</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {schedules.map((s) => {
                const duration = getDuration(s.start_time, s.end_time);
                const durationHours = +(duration / 60).toFixed(2);
                const isOvernight = toMinutes(s.end_time) < toMinutes(s.start_time);

                return (
                  <TableRow key={s.day_of_week} sx={{ opacity: s.is_working ? 1 : 0.45 }}>
                    <TableCell sx={{ fontWeight: 600 }}>{DAY_NAMES[s.day_of_week]}</TableCell>
                    <TableCell align="center">
                      <Checkbox
                        checked={s.is_working}
                        onChange={(_, v) => updateSchedule(s.day_of_week, { is_working: v })}
                      />
                    </TableCell>
                    <TableCell>
                      <TextField
                        type="time"
                        size="small"
                        value={s.start_time}
                        disabled={!s.is_working}
                        onChange={(e) =>
                          handleStartChange(s.day_of_week, e.target.value, s.end_time)
                        }
                        slotProps={{ htmlInput: { step: 300 } }}
                      />
                    </TableCell>
                    <TableCell>
                      <TextField
                        type="time"
                        size="small"
                        value={s.end_time}
                        disabled={!s.is_working}
                        onChange={(e) => handleEndChange(s.day_of_week, e.target.value)}
                        slotProps={{ htmlInput: { step: 300 } }}
                      />
                    </TableCell>
                    <TableCell align="center">
                      {s.is_working ? (
                        <TextField
                          type="number"
                          size="small"
                          value={durationHours}
                          onChange={(e) =>
                            handleDurationChange(
                              s.day_of_week,
                              Number(e.target.value),
                              s.start_time
                            )
                          }
                          slotProps={{ htmlInput: { min: 0.5, max: 24, step: 0.5 } }}
                          sx={{ width: 88 }}
                        />
                      ) : (
                        '—'
                      )}
                    </TableCell>
                    <TableCell sx={{ color: 'text.secondary', fontSize: '0.8rem' }}>
                      {s.is_working
                        ? `${fmtDuration(duration)}${isOvernight ? ' (+1 día)' : ''}`
                        : ''}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </DialogContent>
      <DialogActions
        sx={{
          px: 3,
          py: 2,
          bgcolor: 'bosque.surfaceSecondary',
          borderTop: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Button variant="text" onClick={onClose} disabled={saving}>
          Cancelar
        </Button>
        <Button variant="contained" onClick={handleSave} disabled={saving}>
          {saving ? <CircularProgress size={18} color="inherit" /> : isNew ? 'Crear usuario' : 'Guardar'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ─── Password Reset Dialog ───
function ResetPasswordDialog({
  user,
  onClose,
  onSuccess,
}: {
  user: User | null;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setNewPassword('');
    setConfirmPassword('');
    setError('');
    setSaving(false);
  }, [user]);

  async function handleReset() {
    if (!user) return;
    if (newPassword.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await http.post(`/api/admin/users/${user.id}/reset-password`, { newPassword });
      onSuccess(`Contraseña actualizada para ${user.username}`);
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'No se pudo restablecer la contraseña.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={Boolean(user)} onClose={saving ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontFamily: 'inherit', fontWeight: 700 }}>
        Restablecer contraseña: {user?.username}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <Alert severity="info">
            Al cambiar la contraseña se cerrarán las sesiones activas de este usuario.
          </Alert>
          <TextField
            label="Nueva contraseña"
            size="small"
            type="password"
            fullWidth
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
          />
          <TextField
            label="Confirmar nueva contraseña"
            size="small"
            type="password"
            fullWidth
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
          />
        </Stack>
      </DialogContent>
      <DialogActions
        sx={{
          px: 3,
          py: 2,
          bgcolor: 'bosque.surfaceSecondary',
          borderTop: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Button variant="text" onClick={onClose} disabled={saving}>
          Cancelar
        </Button>
        <Button variant="contained" onClick={handleReset} disabled={saving}>
          {saving ? <CircularProgress size={18} color="inherit" /> : 'Restablecer'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ─── Rooms Configuration Tab ───
function validateRoomRow(row: RoomConfigRow): RoomRowErrors {
  const errs: RoomRowErrors = {};
  if (!row.name.trim()) {
    errs.name = 'Nombre obligatorio';
  }
  const parsedCost = Number(row.cost);
  if (row.cost.trim() === '' || !Number.isFinite(parsedCost) || parsedCost <= 0 || parsedCost > 100000) {
    errs.cost = 'Importe mayor a 0';
  }
  const parsedHours = Number(row.baseHours);
  if (
    row.baseHours.trim() === '' ||
    !Number.isFinite(parsedHours) ||
    parsedHours <= 0 ||
    parsedHours > 24
  ) {
    errs.baseHours = 'Entre 0.5 y 24 hrs';
  }
  return errs;
}

function RoomsConfigTab() {
  const { showToast } = useToast();
  const [rows, setRows] = useState<RoomConfigRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [showValidation, setShowValidation] = useState(false);

  const loadRooms = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data: RoomWithSession[] = await getRooms();
      const sorted = [...data].sort((a, b) => a.number - b.number);
      setRows(
        sorted.map((r) => {
          const baseMins = r.baseMinutes && r.baseMinutes > 0 ? r.baseMinutes : 240;
          const displayName = r.name?.trim() || `Habitación ${r.number}`;
          return {
            id: r.id,
            number: r.number,
            name: displayName,
            cost: String(r.cost),
            baseHours: String(+(baseMins / 60).toFixed(2)),
            originalName: displayName,
            originalCost: r.cost,
            originalBaseMinutes: baseMins,
          };
        })
      );
      setShowValidation(false);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error cargando habitaciones');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  const rowErrors = useMemo(() => {
    const map: Record<string, RoomRowErrors> = {};
    for (const row of rows) {
      map[row.id] = validateRoomRow(row);
    }
    return map;
  }, [rows]);

  const changedRows = useMemo(
    () =>
      rows.filter((row) => {
        const nextCost = roundMoney(Number(row.cost));
        const nextMins = Math.round(Number(row.baseHours) * 60);
        return (
          row.name.trim() !== row.originalName ||
          nextCost !== row.originalCost ||
          nextMins !== row.originalBaseMinutes
        );
      }),
    [rows]
  );

  const hasAnyError = useMemo(
    () =>
      rows.some((row) => {
        const e = rowErrors[row.id];
        return Boolean(e?.name || e?.cost || e?.baseHours);
      }),
    [rows, rowErrors]
  );

  function updateRow(id: string, patch: Partial<RoomConfigRow>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  async function handleSaveAll() {
    setShowValidation(true);
    if (hasAnyError) {
      setError('Corrige los campos marcados antes de guardar.');
      return;
    }
    if (changedRows.length === 0) return;

    setSaving(true);
    setError('');
    try {
      for (const row of changedRows) {
        await updateRoomConfig(row.id, {
          name: row.name.trim(),
          cost: roundMoney(Number(row.cost)),
          baseMinutes: Math.round(Number(row.baseHours) * 60),
        });
      }
      showToast('Configuración de habitaciones guardada');
      await loadRooms();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la configuración.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Box>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        spacing={1.5}
        sx={{ mb: 2 }}
      >
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {rows.length} habitaciones configuradas · Los cambios aplican únicamente a tickets nuevos.
        </Typography>
        <Button
          variant="contained"
          startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <SaveOutlinedIcon />}
          onClick={handleSaveAll}
          disabled={saving || loading || changedRows.length === 0}
        >
          Guardar cambios
        </Button>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {loading ? (
        <Box sx={{ py: 6, display: 'flex', justifyContent: 'center' }}>
          <CircularProgress />
        </Box>
      ) : (
        <Paper
          elevation={0}
          sx={{
            borderRadius: '16px',
            border: '1px solid',
            borderColor: 'divider',
            overflow: 'hidden',
          }}
        >
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ width: 110 }}>ID</TableCell>
                  <TableCell>Nombre</TableCell>
                  <TableCell sx={{ width: 200 }}>Costo base (MXN)</TableCell>
                  <TableCell sx={{ width: 190 }}>Tiempo base (hrs)</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => {
                  const errs = rowErrors[row.id] ?? {};
                  return (
                    <TableRow key={row.id}>
                      <TableCell sx={{ fontWeight: 700, color: 'text.secondary' }}>
                        Hab {row.number}
                      </TableCell>
                      <TableCell>
                        <TextField
                          size="small"
                          fullWidth
                          value={row.name}
                          onChange={(e) => updateRow(row.id, { name: e.target.value })}
                          error={Boolean(showValidation && errs.name)}
                          helperText={showValidation ? errs.name : undefined}
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          size="small"
                          type="number"
                          fullWidth
                          value={row.cost}
                          onChange={(e) => updateRow(row.id, { cost: e.target.value })}
                          error={Boolean(showValidation && errs.cost)}
                          helperText={showValidation ? errs.cost : undefined}
                          slotProps={{
                            input: {
                              startAdornment: <InputAdornment position="start">$</InputAdornment>,
                            },
                            htmlInput: { min: 1, max: 100000, step: 0.5 },
                          }}
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          size="small"
                          type="number"
                          fullWidth
                          value={row.baseHours}
                          onChange={(e) => updateRow(row.id, { baseHours: e.target.value })}
                          error={Boolean(showValidation && errs.baseHours)}
                          helperText={showValidation ? errs.baseHours : undefined}
                          slotProps={{
                            input: {
                              endAdornment: <InputAdornment position="end">hrs</InputAdornment>,
                            },
                            htmlInput: { min: 0.5, max: 24, step: 0.5 },
                          }}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}
    </Box>
  );
}

// ─── Main Page ───
export default function UsersPage() {
  const { showToast } = useToast();
  const currentUser = getCurrentUser();

  const [activeTab, setActiveTab] = useState(0);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [resetTarget, setResetTarget] = useState<User | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await http.get<User[]>('/api/admin/users');
      setUsers(data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error cargando usuarios');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const activeAdminCount = useMemo(
    () => users.filter((u) => u.role === 'ADMIN' && u.is_active).length,
    [users]
  );

  function isProtectedAdmin(u: User): boolean {
    if (u.username.toLowerCase() === 'admin') return true;
    if (currentUser && u.username.toLowerCase() === currentUser.username.toLowerCase()) return true;
    if (u.role === 'ADMIN' && u.is_active && activeAdminCount <= 1) return true;
    return false;
  }

  function openNew() {
    setEditing(null);
    setDialogOpen(true);
  }

  function openEdit(u: User) {
    setEditing(u);
    setDialogOpen(true);
  }

  async function toggleAllowAnyTime(u: User) {
    try {
      await http.patch(`/api/admin/users/${u.id}`, {
        allow_any_time: !u.allow_any_time,
      });
      setUsers((prev) =>
        prev.map((x) => (x.id === u.id ? { ...x, allow_any_time: !x.allow_any_time } : x))
      );
      showToast(`Ingreso libre actualizado para ${u.username}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error actualizando usuario');
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await http.del(`/api/admin/users/${deleteTarget.id}`);
      const deletedName = deleteTarget.username;
      setDeleteTarget(null);
      showToast(`Usuario ${deletedName} eliminado`);
      load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error eliminando usuario');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Box sx={{ width: '100%' }}>
      <Typography component="h1" variant="h1" sx={{ color: 'text.primary', mb: 2 }}>
        Usuarios
      </Typography>

      {/* Pestañas: Usuarios / Habitaciones / Checklist de limpieza */}
      <Tabs
        value={activeTab}
        onChange={(_, v) => setActiveTab(v)}
        aria-label="Secciones de administración"
        sx={{ mb: 3 }}
      >
        <Tab label="Usuarios" />
        <Tab label="Habitaciones" />
        {currentUser?.role === 'ADMIN' && <Tab label="Checklist de limpieza" />}
      </Tabs>

      {activeTab === 0 && (
        <>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1.5}
            sx={{ mb: 2 }}
          >
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              {users.length} {users.length === 1 ? 'usuario registrado' : 'usuarios registrados'}
            </Typography>
            <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={openNew}>
              Nuevo usuario
            </Button>
          </Stack>

          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}

          {loading ? (
            <Box sx={{ py: 6, display: 'flex', justifyContent: 'center' }}>
              <CircularProgress />
            </Box>
          ) : (
            <Paper
              elevation={0}
              sx={{
                borderRadius: '16px',
                border: '1px solid',
                borderColor: 'divider',
                overflow: 'hidden',
              }}
            >
              <TableContainer>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell>Usuario</TableCell>
                      <TableCell>Rol</TableCell>
                      <TableCell>Estado</TableCell>
                      <TableCell>Ingreso libre</TableCell>
                      <TableCell align="right">Acciones</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {users.map((u) => {
                      const cannotDelete = isProtectedAdmin(u);
                      return (
                        <TableRow
                          key={u.id}
                          hover
                          sx={{ opacity: u.is_active ? 1 : 0.55 }}
                        >
                          <TableCell sx={{ fontWeight: 700 }}>{u.username}</TableCell>
                          <TableCell>
                            <Box
                              component="span"
                              sx={(theme) => ({
                                display: 'inline-flex',
                                alignItems: 'center',
                                px: 1.25,
                                py: 0.35,
                                borderRadius: '8px',
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                letterSpacing: '0.05em',
                                bgcolor:
                                  u.role === 'ADMIN'
                                    ? theme.palette.bosque.primary
                                    : theme.palette.bosque.surfaceSecondary,
                                color:
                                  u.role === 'ADMIN'
                                    ? '#ffffff'
                                    : theme.palette.text.secondary,
                              })}
                            >
                              {u.role}
                            </Box>
                          </TableCell>
                          <TableCell>
                            <Typography
                              variant="body2"
                              sx={(theme) => ({
                                fontWeight: 600,
                                color: u.is_active
                                  ? theme.palette.bosque.status.DISPONIBLE.fg
                                  : theme.palette.bosque.status.CERRADA.fg,
                              })}
                            >
                              {u.is_active ? 'Activo' : 'Inactivo'}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Checkbox
                              checked={u.allow_any_time}
                              onChange={() => toggleAllowAnyTime(u)}
                              inputProps={{
                                'aria-label': `Ingreso libre para ${u.username}`,
                              }}
                            />
                          </TableCell>
                          <TableCell align="right">
                            <Stack direction="row" spacing={0.75} justifyContent="flex-end">
                              <IconButton
                                size="small"
                                onClick={() => openEdit(u)}
                                title="Editar perfil y horario"
                                aria-label={`Editar ${u.username}`}
                              >
                                <EditOutlinedIcon fontSize="small" />
                              </IconButton>
                              <IconButton
                                size="small"
                                onClick={() => setResetTarget(u)}
                                title="Restablecer contraseña"
                                aria-label={`Restablecer contraseña de ${u.username}`}
                              >
                                <LockResetRoundedIcon fontSize="small" />
                              </IconButton>
                              <IconButton
                                size="small"
                                onClick={() => setDeleteTarget(u)}
                                disabled={cannotDelete}
                                title={
                                  cannotDelete
                                    ? 'Administrador protegido'
                                    : 'Eliminar usuario'
                                }
                                aria-label={`Eliminar ${u.username}`}
                                sx={(theme) => ({
                                  '&:not(:disabled):hover': {
                                    color: theme.palette.bosque.status.CERRADA.fg,
                                    borderColor: theme.palette.bosque.status.CERRADA.fg,
                                    bgcolor: theme.palette.bosque.status.CERRADA.bg,
                                  },
                                })}
                              >
                                <DeleteOutlineRoundedIcon fontSize="small" />
                              </IconButton>
                            </Stack>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                    {users.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={5} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                          No hay usuarios registrados
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Paper>
          )}
        </>
      )}

      {activeTab === 1 && <RoomsConfigTab />}

      {activeTab === 2 && currentUser?.role === 'ADMIN' && <CleaningSettings />}

      <UserDialog
        open={dialogOpen}
        user={editing}
        onClose={() => setDialogOpen(false)}
        onSaved={(msg) => {
          showToast(msg);
          load();
        }}
      />

      <ResetPasswordDialog
        user={resetTarget}
        onClose={() => setResetTarget(null)}
        onSuccess={(msg) => showToast(msg)}
      />

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={deleting ? undefined : () => setDeleteTarget(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontFamily: 'inherit', fontWeight: 700 }}>
          ¿Eliminar usuario?
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            ¿Estás seguro de que deseas eliminar al usuario{' '}
            <strong>{deleteTarget?.username}</strong>? Esta acción no se puede deshacer.
          </Typography>
        </DialogContent>
        <DialogActions
          sx={{
            px: 3,
            py: 2,
            bgcolor: 'bosque.surfaceSecondary',
            borderTop: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Button variant="text" onClick={() => setDeleteTarget(null)} disabled={deleting}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={confirmDelete}
            disabled={deleting}
          >
            {deleting ? <CircularProgress size={18} color="inherit" /> : 'Eliminar'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
