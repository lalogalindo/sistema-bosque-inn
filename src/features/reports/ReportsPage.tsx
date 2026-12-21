import { useEffect, useState, useMemo, useCallback } from 'react';
import { useTheme } from '@mui/material/styles';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Paper from '@mui/material/Paper';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import MenuItem from '@mui/material/MenuItem';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TableFooter from '@mui/material/TableFooter';
import TablePagination from '@mui/material/TablePagination';
import Stack from '@mui/material/Stack';
import CircularProgress from '@mui/material/CircularProgress';
import Alert from '@mui/material/Alert';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import { BarChart } from '@mui/x-charts/BarChart';

import { http } from '../../api/httpClient';
import type { RoomStatus } from '../rooms/rooms.types';
import type { EntryType } from '../rooms/rooms.api.types';
import { formatDateYmdInTimezone, formatMoneyMxn } from '../rooms/utils/formatters';

const DEFAULT_TIMEZONE = 'America/Mexico_City';

type ReportTicket = {
  folio: string;
  roomId: string;
  roomNumber: number;
  roomName?: string;
  entryType?: EntryType;
  createdAt: string;
  baseCost: number;
  timeExtraCost: number;
  extrasCost: number;
  totalCost: number;
};

type DailyBreakdown = {
  day: string;
  base: number;
  extra: number;
  sales: number;
  total: number;
  count: number;
};

type ReportSummary = {
  total: number;
  base: number;
  extra: number;
  sales: number;
  count: number;
  avg: number;
};

type RoomSnapshot = {
  id: string;
  number: number;
  name?: string;
  status: RoomStatus;
  entryType?: EntryType | null;
};

type ReportResponse = {
  timezone: string;
  accountingCriterion: string;
  summary: ReportSummary;
  dailyBreakdown: DailyBreakdown[];
  tickets: ReportTicket[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
  rooms: RoomSnapshot[];
};

function todayYmd(tz = DEFAULT_TIMEZONE): string {
  return formatDateYmdInTimezone(new Date(), tz);
}

function offsetDaysYmd(daysAgo: number, tz = DEFAULT_TIMEZONE): string {
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return formatDateYmdInTimezone(d, tz);
}

function fmtDateLabel(ymdOrIso: string, tz = DEFAULT_TIMEZONE) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(ymdOrIso)) {
    const [y, m, d] = ymdOrIso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).toLocaleDateString('es-MX', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  return new Date(ymdOrIso).toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: tz,
  });
}

const STATUS_DISPLAY_ORDER: Array<{ key: RoomStatus; label: string }> = [
  { key: 'CERRADA', label: 'Cerrada' },
  { key: 'OCUPADA', label: 'Ocupada' },
  { key: 'POR ASEAR', label: 'Por asear' },
  { key: 'DISPONIBLE', label: 'Disponible' },
];

function SummaryCard({
  title,
  value,
  featured = false,
}: {
  title: string;
  value: string;
  featured?: boolean;
}) {
  return (
    <Paper
      elevation={0}
      sx={(theme) => ({
        p: 2.25,
        borderRadius: '16px',
        border: '1px solid',
        borderColor: featured ? theme.palette.bosque.primary : theme.palette.bosque.border,
        bgcolor: featured ? theme.palette.bosque.primary : theme.palette.bosque.surface,
        color: featured ? '#ffffff' : theme.palette.text.primary,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        minHeight: 112,
      })}
    >
      <Typography
        variant="overline"
        sx={(theme) => ({
          display: 'block',
          color: featured ? theme.palette.bosque.sidebarText : theme.palette.text.secondary,
          lineHeight: 1.35,
        })}
      >
        {title}
      </Typography>
      <Typography
        component="p"
        sx={{
          fontSize: { xs: '1.35rem', sm: '1.5rem' },
          fontWeight: 800,
          mt: 1,
          lineHeight: 1.15,
          letterSpacing: '-0.02em',
          fontVariantNumeric: 'tabular-nums',
          color: 'inherit',
        }}
      >
        {value}
      </Typography>
    </Paper>
  );
}

function RoomsStatusPanel({ rooms }: { rooms: RoomSnapshot[] }) {
  const sorted = useMemo(() => [...rooms].sort((a, b) => a.number - b.number), [rooms]);
  const counts: Record<RoomStatus, number> = {
    DISPONIBLE: sorted.filter((r) => r.status === 'DISPONIBLE').length,
    OCUPADA: sorted.filter((r) => r.status === 'OCUPADA').length,
    'POR ASEAR': sorted.filter((r) => r.status === 'POR ASEAR').length,
    CERRADA: sorted.filter((r) => r.status === 'CERRADA').length,
  };

  return (
    <Paper
      elevation={0}
      sx={{
        p: 2.5,
        borderRadius: '16px',
        border: '1px solid',
        borderColor: 'divider',
        height: '100%',
      }}
    >
      <Typography variant="overline" sx={{ color: 'text.secondary', display: 'block', mb: 1.75 }}>
        Estado actual de habitaciones
      </Typography>

      {/* Contadores en pills */}
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
        {STATUS_DISPLAY_ORDER.map(({ key, label }) => (
          <Stack
            key={key}
            direction="row"
            alignItems="center"
            spacing={0.75}
            sx={{
              px: 1.25,
              py: 0.5,
              borderRadius: '999px',
              bgcolor: 'bosque.surfaceSecondary',
            }}
          >
            <Box
              sx={(theme) => ({
                width: 8,
                height: 8,
                borderRadius: '50%',
                bgcolor: theme.palette.bosque.status[key].fg,
                flexShrink: 0,
              })}
            />
            <Typography
              variant="caption"
              sx={{ fontWeight: 600, color: 'text.primary', fontVariantNumeric: 'tabular-nums' }}
            >
              {label}: {counts[key]}
            </Typography>
          </Stack>
        ))}
      </Stack>

      {/* Habitaciones en dos columnas */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 1,
        }}
      >
        {sorted.map((room) => {
          const isTaxi = room.status === 'OCUPADA' && room.entryType === 'TAXI';
          return (
            <Stack
              key={room.id}
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              spacing={0.75}
              sx={{
                px: 1.25,
                py: 0.9,
                borderRadius: '10px',
                border: '1px solid',
                borderColor: 'divider',
                bgcolor: 'background.paper',
                minWidth: 0,
              }}
            >
              <Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0 }}>
                <Box
                  sx={(theme) => ({
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    bgcolor: theme.palette.bosque.status[room.status].fg,
                    flexShrink: 0,
                  })}
                />
                <Typography
                  variant="body2"
                  noWrap
                  sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}
                >
                  {room.name ? room.name : room.number}
                </Typography>
              </Stack>

              {isTaxi && (
                <Box
                  component="span"
                  title="Entrada en taxi"
                  sx={(theme) => ({
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.25,
                    px: 0.6,
                    py: 0.15,
                    borderRadius: '6px',
                    bgcolor: theme.palette.bosque.status.TAXI.bg,
                    color: theme.palette.bosque.status.TAXI.fg,
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    flexShrink: 0,
                  })}
                >
                  <WarningAmberRoundedIcon sx={{ fontSize: 12 }} />
                  Taxi
                </Box>
              )}
            </Stack>
          );
        })}
      </Box>
    </Paper>
  );
}

export default function ReportsPage() {
  const theme = useTheme();
  const [timezone, setTimezone] = useState(DEFAULT_TIMEZONE);
  const [criterion, setCriterion] = useState(
    'Los ingresos se agrupan por fecha de emisión del ticket; las extensiones y ventas posteriores actualizan el total del folio original.'
  );
  const [tickets, setTickets] = useState<ReportTicket[]>([]);
  const [dailyBreakdown, setDailyBreakdown] = useState<DailyBreakdown[]>([]);
  const [summary, setSummary] = useState<ReportSummary>({
    total: 0,
    base: 0,
    extra: 0,
    sales: 0,
    count: 0,
    avg: 0,
  });
  const [rooms, setRooms] = useState<RoomSnapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters & Pagination
  const [dateFrom, setDateFrom] = useState(() => todayYmd(DEFAULT_TIMEZONE));
  const [dateTo, setDateTo] = useState(() => todayYmd(DEFAULT_TIMEZONE));
  const [roomFilter, setRoomFilter] = useState('');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [totalItems, setTotalItems] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        fromDate: dateFrom,
        toDate: dateTo,
        page: String(page + 1),
        pageSize: String(pageSize),
      });
      if (roomFilter) qs.set('roomId', roomFilter);

      const data = await http.get<ReportResponse>(
        `/api/admin/reports/details?${qs.toString()}`
      );
      setTimezone(data.timezone || DEFAULT_TIMEZONE);
      if (data.accountingCriterion) setCriterion(data.accountingCriterion);
      setTickets(data.tickets);
      setDailyBreakdown(data.dailyBreakdown);
      setSummary(data.summary);
      setRooms(data.rooms);
      setTotalItems(data.pagination.totalItems);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error cargando reporte');
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, roomFilter, page, pageSize]);

  useEffect(() => {
    load();
  }, [load]);

  const chartData = useMemo(
    () => ({
      labels: dailyBreakdown.map((d) => fmtDateLabel(d.day, timezone)),
      base: dailyBreakdown.map((d) => d.base),
      extra: dailyBreakdown.map((d) => d.extra),
      sales: dailyBreakdown.map((d) => d.sales),
    }),
    [dailyBreakdown, timezone]
  );

  function setPreset(preset: 'today' | 'yesterday' | 'week') {
    setPage(0);
    if (preset === 'today') {
      const t = todayYmd(timezone);
      setDateFrom(t);
      setDateTo(t);
    } else if (preset === 'yesterday') {
      const y = offsetDaysYmd(1, timezone);
      setDateFrom(y);
      setDateTo(y);
    } else {
      setDateFrom(offsetDaysYmd(7, timezone));
      setDateTo(todayYmd(timezone));
    }
  }

  const activePreset = useMemo(() => {
    const t = todayYmd(timezone);
    const y = offsetDaysYmd(1, timezone);
    const w = offsetDaysYmd(7, timezone);
    if (dateFrom === t && dateTo === t) return 'today';
    if (dateFrom === y && dateTo === y) return 'yesterday';
    if (dateFrom === w && dateTo === t) return 'week';
    return null;
  }, [dateFrom, dateTo, timezone]);

  return (
    <Box sx={{ width: '100%' }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'flex-end' }}
        spacing={1}
        sx={{ mb: 2.5 }}
      >
        <Typography component="h1" variant="h1" sx={{ color: 'text.primary' }}>
          Corte de Caja
        </Typography>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          Zona horaria: <strong>{timezone}</strong>
        </Typography>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2.5 }}>
          {error}
        </Alert>
      )}

      {/* Tarjeta única de filtros */}
      <Paper
        elevation={0}
        sx={{
          p: 2.25,
          mb: 2.5,
          borderRadius: '16px',
          border: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Stack
          direction={{ xs: 'column', lg: 'row' }}
          spacing={2}
          alignItems={{ xs: 'stretch', lg: 'flex-end' }}
          justifyContent="space-between"
        >
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {[
              { id: 'today' as const, label: 'Hoy' },
              { id: 'yesterday' as const, label: 'Ayer' },
              { id: 'week' as const, label: 'Esta semana' },
            ].map((p) => {
              const isSelected = activePreset === p.id;
              return (
                <Button
                  key={p.id}
                  size="small"
                  variant={isSelected ? 'contained' : 'outlined'}
                  onClick={() => setPreset(p.id)}
                >
                  {p.label}
                </Button>
              );
            })}
          </Stack>

          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            alignItems={{ xs: 'stretch', sm: 'flex-end' }}
            flexWrap="wrap"
            useFlexGap
          >
            <Box>
              <Typography variant="overline" sx={{ display: 'block', color: 'text.secondary', mb: 0.4 }}>
                Desde
              </Typography>
              <TextField
                type="date"
                size="small"
                fullWidth
                value={dateFrom}
                onChange={(e) => {
                  setPage(0);
                  setDateFrom(e.target.value);
                }}
              />
            </Box>

            <Box>
              <Typography variant="overline" sx={{ display: 'block', color: 'text.secondary', mb: 0.4 }}>
                Hasta
              </Typography>
              <TextField
                type="date"
                size="small"
                fullWidth
                value={dateTo}
                onChange={(e) => {
                  setPage(0);
                  setDateTo(e.target.value);
                }}
              />
            </Box>

            <Box sx={{ minWidth: { xs: '100%', sm: 150 } }}>
              <Typography variant="overline" sx={{ display: 'block', color: 'text.secondary', mb: 0.4 }}>
                Habitación
              </Typography>
              <TextField
                select
                size="small"
                fullWidth
                value={roomFilter}
                onChange={(e) => {
                  setPage(0);
                  setRoomFilter(e.target.value);
                }}
              >
                <MenuItem value="">Todas</MenuItem>
                {rooms.map((r) => (
                  <MenuItem key={r.id} value={r.id}>
                    {r.name ? r.name : `Hab ${r.number}`}
                  </MenuItem>
                ))}
              </TextField>
            </Box>

            <Button
              size="small"
              variant="text"
              onClick={() => {
                setPage(0);
                setDateFrom(todayYmd(timezone));
                setDateTo(todayYmd(timezone));
                setRoomFilter('');
              }}
              sx={{ alignSelf: { xs: 'flex-end', sm: 'flex-end' } }}
            >
              Limpiar
            </Button>
          </Stack>
        </Stack>
      </Paper>

      {loading ? (
        <Box sx={{ py: 8, display: 'flex', justifyContent: 'center' }}>
          <CircularProgress />
        </Box>
      ) : (
        <>
          {/* Seis indicadores */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: 'repeat(2, minmax(0, 1fr))',
                sm: 'repeat(3, minmax(0, 1fr))',
                lg: 'repeat(6, minmax(0, 1fr))',
              },
              gap: 2,
              mb: 2.5,
            }}
          >
            <SummaryCard title="Ingreso total" value={formatMoneyMxn(summary.total)} featured />
            <SummaryCard title="Habitaciones" value={formatMoneyMxn(summary.base)} />
            <SummaryCard title="Horas extra" value={formatMoneyMxn(summary.extra)} />
            <SummaryCard title="Ventas generales" value={formatMoneyMxn(summary.sales)} />
            <SummaryCard title="Entradas" value={String(summary.count)} />
            <SummaryCard title="Ticket promedio" value={formatMoneyMxn(summary.avg)} />
          </Box>

          {/* Gráfica + Estado actual (se apilan debajo de 980px) */}
          <Box
            sx={{
              display: 'grid',
              gap: 2.5,
              mb: 2.5,
              gridTemplateColumns: 'minmax(0, 1fr)',
              '@media (min-width: 980px)': {
                gridTemplateColumns: 'minmax(0, 1.85fr) minmax(0, 1fr)',
              },
            }}
          >
            <Paper
              elevation={0}
              sx={{
                p: 2.5,
                borderRadius: '16px',
                border: '1px solid',
                borderColor: 'divider',
                minWidth: 0,
              }}
            >
              <Typography variant="overline" sx={{ color: 'text.secondary', display: 'block', mb: 1.5 }}>
                Ingresos por día
              </Typography>
              {chartData.labels.length > 0 ? (
                <BarChart
                  height={300}
                  xAxis={[{ data: chartData.labels, scaleType: 'band' }]}
                  series={[
                    {
                      data: chartData.base,
                      label: 'Habitaciones',
                      stack: 'total',
                      color: theme.palette.bosque.status.DISPONIBLE.fg,
                    },
                    {
                      data: chartData.extra,
                      label: 'Horas extra',
                      stack: 'total',
                      color: theme.palette.bosque.status.OCUPADA.fg,
                    },
                    {
                      data: chartData.sales,
                      label: 'Ventas',
                      stack: 'total',
                      color: theme.palette.bosque.status['POR ASEAR'].fg,
                    },
                  ]}
                />
              ) : (
                <Box sx={{ py: 8, textAlign: 'center' }}>
                  <Typography variant="body2" color="text.secondary">
                    Sin movimientos en este periodo
                  </Typography>
                </Box>
              )}
            </Paper>

            <RoomsStatusPanel rooms={rooms} />
          </Box>

          {/* Tabla de movimientos */}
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
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Fecha</TableCell>
                    <TableCell>Habitación</TableCell>
                    <TableCell>Folio</TableCell>
                    <TableCell align="right">Base</TableCell>
                    <TableCell align="right">Hrs extra</TableCell>
                    <TableCell align="right">Ventas</TableCell>
                    <TableCell align="right">Total</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {tickets.map((t) => (
                    <TableRow key={t.folio} hover>
                      <TableCell>{fmtDateLabel(t.createdAt, timezone)}</TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={0.75} alignItems="center">
                          <span>{t.roomName ? t.roomName : `Hab ${t.roomNumber}`}</span>
                          {t.entryType === 'TAXI' && (
                            <Box
                              component="span"
                              sx={(th) => ({
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 0.25,
                                px: 0.65,
                                py: 0.15,
                                borderRadius: '6px',
                                bgcolor: th.palette.bosque.status.TAXI.bg,
                                color: th.palette.bosque.status.TAXI.fg,
                                fontSize: '0.68rem',
                                fontWeight: 700,
                              })}
                            >
                              <WarningAmberRoundedIcon sx={{ fontSize: 12 }} />
                              Taxi
                            </Box>
                          )}
                        </Stack>
                      </TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>
                        {t.folio}
                      </TableCell>
                      <TableCell align="right">{formatMoneyMxn(t.baseCost)}</TableCell>
                      <TableCell align="right">{formatMoneyMxn(t.timeExtraCost)}</TableCell>
                      <TableCell align="right">{formatMoneyMxn(t.extrasCost)}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>
                        {formatMoneyMxn(t.totalCost)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {tickets.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                        Sin movimientos en este periodo
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
                {summary.count > 0 && (
                  <TableFooter>
                    <TableRow sx={{ bgcolor: 'bosque.surfaceSecondary' }}>
                      <TableCell colSpan={3} sx={{ fontWeight: 700, color: 'text.primary' }}>
                        TOTALES DEL PERIODO ({summary.count} tickets)
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, color: 'text.primary' }}>
                        {formatMoneyMxn(summary.base)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, color: 'text.primary' }}>
                        {formatMoneyMxn(summary.extra)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, color: 'text.primary' }}>
                        {formatMoneyMxn(summary.sales)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800, color: 'bosque.primary' }}>
                        {formatMoneyMxn(summary.total)}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            </TableContainer>

            <TablePagination
              component="div"
              count={totalItems}
              page={page}
              onPageChange={(_, newPage) => setPage(newPage)}
              rowsPerPage={pageSize}
              onRowsPerPageChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(0);
              }}
              rowsPerPageOptions={[10, 25, 50, 100]}
              labelRowsPerPage="Tickets por página"
            />
          </Paper>

          <Typography variant="caption" sx={{ display: 'block', mt: 1.5, color: 'text.secondary' }}>
            {criterion}
          </Typography>
        </>
      )}
    </Box>
  );
}
