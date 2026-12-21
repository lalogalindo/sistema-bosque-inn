import { useEffect, useState, useMemo, useCallback } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Grid from '@mui/material/Grid';
import Paper from '@mui/material/Paper';
import Button from '@mui/material/Button';
import ButtonGroup from '@mui/material/ButtonGroup';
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
import { BarChart } from '@mui/x-charts/BarChart';

import { http } from '../../api/httpClient';
import { formatDateYmdInTimezone, formatMoneyMxn } from '../rooms/utils/formatters';

const DEFAULT_TIMEZONE = 'America/Mexico_City';

type ReportTicket = {
  folio: string;
  roomId: string;
  roomNumber: number;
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
  status: 'DISPONIBLE' | 'OCUPADA' | 'POR ASEAR' | 'CERRADA';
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

const STATUS_COLORS: Record<string, string> = {
  DISPONIBLE: '#4caf50',
  OCUPADA: '#f44336',
  'POR ASEAR': '#ff9800',
  CERRADA: '#9e9e9e',
};

const STATUS_LABELS: Record<string, string> = {
  DISPONIBLE: 'Disponible',
  OCUPADA: 'Ocupada',
  'POR ASEAR': 'Por Asear',
  CERRADA: 'Cerrada',
};

function SummaryCard({
  title,
  value,
  subtitle,
}: {
  title: string;
  value: string;
  subtitle?: string;
}) {
  return (
    <Paper
      elevation={0}
      sx={{
        p: 2.5,
        borderRadius: 2,
        border: '1px solid',
        borderColor: 'divider',
        textAlign: 'center',
      }}
    >
      <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
        {title}
      </Typography>
      <Typography variant="h5" sx={{ fontWeight: 700 }}>
        {value}
      </Typography>
      {subtitle && (
        <Typography variant="caption" color="text.secondary">
          {subtitle}
        </Typography>
      )}
    </Paper>
  );
}

function RoomsStatusGrid({ rooms }: { rooms: RoomSnapshot[] }) {
  const sorted = useMemo(() => [...rooms].sort((a, b) => a.number - b.number), [rooms]);
  const counts = {
    DISPONIBLE: sorted.filter((r) => r.status === 'DISPONIBLE').length,
    OCUPADA: sorted.filter((r) => r.status === 'OCUPADA').length,
    'POR ASEAR': sorted.filter((r) => r.status === 'POR ASEAR').length,
    CERRADA: sorted.filter((r) => r.status === 'CERRADA').length,
  };

  return (
    <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
      <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1 }}>
        Estado Actual de Habitaciones
      </Typography>

      <Typography variant="h4" sx={{ fontWeight: 700, mb: 2, color: STATUS_COLORS.OCUPADA }}>
        {counts.OCUPADA}{' '}
        <Typography component="span" variant="body2" color="text.secondary">
          ocupadas
        </Typography>
      </Typography>

      <Stack direction="row" spacing={2} sx={{ mb: 2, flexWrap: 'wrap' }}>
        {Object.entries(counts).map(([status, count]) => (
          <Stack key={status} direction="row" alignItems="center" spacing={0.5}>
            <Box
              sx={{
                width: 12,
                height: 12,
                borderRadius: '50%',
                bgcolor: STATUS_COLORS[status],
              }}
            />
            <Typography variant="body2">
              {STATUS_LABELS[status]}: {count}
            </Typography>
          </Stack>
        ))}
      </Stack>

      <Grid container spacing={1}>
        {sorted.map((room) => (
          <Grid key={room.id} size={{ xs: 6 }}>
            <Stack
              direction="row"
              alignItems="center"
              spacing={1}
              sx={{
                p: 1,
                borderRadius: 1,
                bgcolor: 'action.hover',
              }}
            >
              <Box
                sx={{
                  width: 18,
                  height: 18,
                  borderRadius: '50%',
                  bgcolor: STATUS_COLORS[room.status],
                  flexShrink: 0,
                  boxShadow: `0 0 6px ${STATUS_COLORS[room.status]}80`,
                }}
              />
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                Hab {room.number}
              </Typography>
            </Stack>
          </Grid>
        ))}
      </Grid>
    </Paper>
  );
}

export default function ReportsPage() {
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
  const [page, setPage] = useState(0); // 0-indexed for MUI TablePagination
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

  return (
    <Box sx={{ width: '100%', maxWidth: { sm: '100%', md: '1700px' } }}>
      <Typography component="h2" variant="h6" sx={{ mb: 1 }}>
        Corte de Caja
      </Typography>

      <Alert severity="info" sx={{ mb: 2 }}>
        {criterion} Zona horaria: <strong>{timezone}</strong>.
      </Alert>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {/* ── FILTERS ── */}
      <Paper elevation={0} sx={{ p: 2, mb: 3, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="center">
          <ButtonGroup size="small" variant="outlined">
            <Button onClick={() => setPreset('today')}>Hoy</Button>
            <Button onClick={() => setPreset('yesterday')}>Ayer</Button>
            <Button onClick={() => setPreset('week')}>Esta Semana</Button>
          </ButtonGroup>

          <TextField
            type="date"
            label="Desde"
            size="small"
            value={dateFrom}
            onChange={(e) => {
              setPage(0);
              setDateFrom(e.target.value);
            }}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            type="date"
            label="Hasta"
            size="small"
            value={dateTo}
            onChange={(e) => {
              setPage(0);
              setDateTo(e.target.value);
            }}
            slotProps={{ inputLabel: { shrink: true } }}
          />

          <TextField
            select
            label="Habitación"
            size="small"
            value={roomFilter}
            onChange={(e) => {
              setPage(0);
              setRoomFilter(e.target.value);
            }}
            sx={{ minWidth: 150 }}
          >
            <MenuItem value="">Todas</MenuItem>
            {rooms.map((r) => (
              <MenuItem key={r.id} value={r.id}>
                Hab {r.number}
              </MenuItem>
            ))}
          </TextField>

          <Button
            size="small"
            onClick={() => {
              setPage(0);
              setDateFrom(todayYmd(timezone));
              setDateTo(todayYmd(timezone));
              setRoomFilter('');
            }}
          >
            Limpiar
          </Button>
        </Stack>
      </Paper>

      {loading ? (
        <Box sx={{ py: 6, display: 'flex', justifyContent: 'center' }}>
          <CircularProgress />
        </Box>
      ) : (
        <>
          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid size={{ xs: 6, md: 2 }}>
              <SummaryCard title="Ingreso Total" value={formatMoneyMxn(summary.total)} />
            </Grid>
            <Grid size={{ xs: 6, md: 2 }}>
              <SummaryCard title="Habitaciones" value={formatMoneyMxn(summary.base)} />
            </Grid>
            <Grid size={{ xs: 6, md: 2 }}>
              <SummaryCard title="Horas Extra" value={formatMoneyMxn(summary.extra)} />
            </Grid>
            <Grid size={{ xs: 6, md: 2 }}>
              <SummaryCard title="Ventas Generales" value={formatMoneyMxn(summary.sales)} />
            </Grid>
            <Grid size={{ xs: 6, md: 2 }}>
              <SummaryCard title="Entradas" value={String(summary.count)} />
            </Grid>
            <Grid size={{ xs: 6, md: 2 }}>
              <SummaryCard title="Ticket Promedio" value={formatMoneyMxn(summary.avg)} />
            </Grid>
          </Grid>

          <Grid container spacing={3} sx={{ mb: 3 }}>
            <Grid size={{ xs: 12, md: 8 }}>
              <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1 }}>
                  Ingresos por Día
                </Typography>
                {chartData.labels.length > 0 ? (
                  <BarChart
                    height={300}
                    xAxis={[{ data: chartData.labels, scaleType: 'band' }]}
                    series={[
                      { data: chartData.base, label: 'Habitaciones', stack: 'total', color: '#42a5f5' },
                      { data: chartData.extra, label: 'Horas Extra', stack: 'total', color: '#ffca28' },
                      { data: chartData.sales, label: 'Ventas', stack: 'total', color: '#66bb6a' },
                    ]}
                  />
                ) : (
                  <Box sx={{ py: 6, textAlign: 'center' }}>
                    <Typography color="text.secondary">Sin datos para este periodo</Typography>
                  </Box>
                )}
              </Paper>
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <RoomsStatusGrid rooms={rooms} />
            </Grid>
          </Grid>

          <Paper elevation={0} sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Fecha emisión</TableCell>
                    <TableCell>Habitación</TableCell>
                    <TableCell>Folio</TableCell>
                    <TableCell align="right">Base</TableCell>
                    <TableCell align="right">Hrs Extra</TableCell>
                    <TableCell align="right">Ventas</TableCell>
                    <TableCell align="right">Total</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {tickets.map((t) => (
                    <TableRow key={t.folio}>
                      <TableCell>{fmtDateLabel(t.createdAt, timezone)}</TableCell>
                      <TableCell>Hab {t.roomNumber}</TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>
                        {t.folio}
                      </TableCell>
                      <TableCell align="right">{formatMoneyMxn(t.baseCost)}</TableCell>
                      <TableCell align="right">{formatMoneyMxn(t.timeExtraCost)}</TableCell>
                      <TableCell align="right">{formatMoneyMxn(t.extrasCost)}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600 }}>
                        {formatMoneyMxn(t.totalCost)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {tickets.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                        No hay tickets en este periodo
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
                {summary.count > 0 && (
                  <TableFooter>
                    <TableRow>
                      <TableCell colSpan={3} sx={{ fontWeight: 700 }}>
                        TOTALES DEL PERIODO ({summary.count} tickets)
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>
                        {formatMoneyMxn(summary.base)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>
                        {formatMoneyMxn(summary.extra)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>
                        {formatMoneyMxn(summary.sales)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>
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
        </>
      )}
    </Box>
  );
}
