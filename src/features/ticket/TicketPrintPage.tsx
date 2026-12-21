import * as React from 'react';
import { useParams, Link } from 'react-router-dom';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Alert from '@mui/material/Alert';
import Divider from '@mui/material/Divider';

import Logo from '../../assets/images/logo.png';
import QR from '../../assets/images/QR.jpg';

import {
  getTicketForPrint,
  type Ticket,
  type ExtraItem,
} from '../rooms';
import {
  formatExactDuration,
  formatMoneyMxn,
  isTicketFinanciallyConsistent,
} from '../rooms/utils/formatters';

export default function TicketPrintPage() {
  const { folio = '' } = useParams();

  const [ticket, setTicket] = React.useState<Ticket | null>(null);
  const [extras, setExtras] = React.useState<ExtraItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const data = await getTicketForPrint(folio, controller.signal);
        if (controller.signal.aborted) return;

        if (!isTicketFinanciallyConsistent(data)) {
          setTicket(null);
          setExtras([]);
          setError(
            'La información financiera de este ticket está incompleta o inconsistente. No se permite imprimir.'
          );
          return;
        }

        setTicket(data);
        setExtras(data.extras);
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error ? err.message : 'No se pudo cargar el ticket'
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [folio]);

  if (loading) {
    return (
      <Box sx={{ py: 6, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  if (error || !ticket) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error" sx={{ mb: 2 }}>
          {error ?? 'Ticket no encontrado'}
        </Alert>
        <Button component={Link} to="/" variant="outlined">
          Volver
        </Button>
      </Box>
    );
  }

  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleString('es-MX', { timeZone: 'America/Mexico_City' });

  return (
    <Box>
      <Box className="no-print" sx={{ display: 'flex', justifyContent: 'space-between', mb: 2 }}>
        <Button component={Link} to="/" variant="outlined">
          Volver
        </Button>
        <Button onClick={() => window.print()} variant="contained">
          Imprimir / Guardar PDF
        </Button>
      </Box>

      <div className="ticket">
        <Box
          component="img"
          src={Logo}
          sx={{
            filter: 'grayscale(100%)',
            maxWidth: '40mm',
            display: 'block',
            m: 'auto',
          }}
        />
        <h2 style={{ margin: 0, textAlign: 'center' }}>BOSQUE INN</h2>
        <div>Ticket de renta</div>
        <Divider sx={{ my: 1 }} />

        <div><strong>Folio:</strong> {ticket.folio}</div>
        <div><strong>Habitación:</strong> {ticket.roomNumber}</div>
        <div><strong>Fecha:</strong> {fmtDate(ticket.createdAt)}</div>
        <div><strong>Tiempo inicial:</strong> {formatExactDuration(ticket.minutes)}</div>
        <div>
          <strong>Entrada:</strong>{' '}
          {ticket.entryType === 'CAR'
            ? 'En coche'
            : ticket.entryType === 'TAXI'
              ? 'En taxi'
              : 'Caminando'}
        </div>

        <Divider sx={{ my: 1 }} />

        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span><strong>Renta (base)</strong></span>
          <span>{formatMoneyMxn(ticket.baseCost)}</span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span><strong>Tiempo extra</strong></span>
          <span>{formatMoneyMxn(ticket.timeExtraCost)}</span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span><strong>Ventas / extras</strong></span>
          <span>{formatMoneyMxn(ticket.extrasCost)}</span>
        </div>

        {extras.length > 0 && (
          <>
            <Divider sx={{ my: 1 }} />
            <div><strong>Detalle de ventas</strong></div>

            {extras.map((x) => (
              <div key={x.id} style={{ marginTop: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>{x.name}</span>
                  <span>{formatMoneyMxn(x.total)}</span>
                </div>
                <div style={{ fontSize: 12, opacity: 0.8 }}>
                  {fmtDate(x.at)}
                </div>
              </div>
            ))}
          </>
        )}

        <Divider sx={{ my: 1 }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 18 }}>
          <span><strong>TOTAL</strong></span>
          <span><strong>{formatMoneyMxn(ticket.totalCost)}</strong></span>
        </div>

        <Divider sx={{ my: 1 }} />
        <div><strong>“Si no recibes tu ticket, la habitación es gratis.”</strong></div>
        <div style={{ fontSize: 12, opacity: 0.85, marginTop: 8 }}>
          Reimpresión válida con el mismo folio.
        </div>

        <Divider sx={{ my: 1 }} />

        <div style={{ fontSize: 11, textAlign: 'center', lineHeight: 1.3, marginTop: 4, marginBottom: 4 }}>
          Si requiere factura, solicitarla vía WhatsApp al 246 111 2566 o escaneando el QR.
        </div>

        <Box
          component="img"
          src={QR}
          sx={{
            filter: 'grayscale(100%)',
            maxWidth: '50mm',
            display: 'block',
            m: 'auto',
          }}
        />

        <Divider sx={{ my: 1 }} />
        <div style={{ fontSize: 10, textAlign: 'center', lineHeight: 1.3, marginTop: 4, marginBottom: 4 }}>
          El precio incluye IVA e impuestos sobre hospedaje.
        </div>
      </div>
    </Box>
  );
}
