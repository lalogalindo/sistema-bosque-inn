import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import {
  calculateExtensionPreview,
  formatExactDuration,
  isTicketFinanciallyConsistent,
  parseStrictMoney,
  pickDefaultMinutesByValue,
} from '../features/rooms/utils/formatters';
import RoomModal from '../features/rooms/RoomModal';
import RoomCard from '../features/rooms/RoomCard';
import TicketPrintPage from '../features/ticket/TicketPrintPage';
import { normalizeRoom } from '../features/rooms/api/rooms.client';
import type { RoomWithSession } from '../features/rooms/api/rooms.client';
import type { HotelConfig, TicketWithExtras } from '../features/rooms/rooms.api.types';

// Spy on config and ticket services for isolated UI behavior verification
const mockGetConfig = vi.fn<() => Promise<HotelConfig>>();
const mockCreateTicket = vi.fn();
const mockSaveVehicle = vi.fn();
const mockGetTicketForPrint = vi.fn<() => Promise<TicketWithExtras>>();

vi.mock('../features/rooms/services/config.service', () => ({
  getConfig: (...args: any[]) => mockGetConfig(...(args as [])),
  getRentalTimeOptions: vi.fn(),
  getExtendTimeOptions: vi.fn(),
}));

vi.mock('../features/rooms/services/tickets.service', () => ({
  createTicket: (...args: any[]) => mockCreateTicket(...args),
  getTicketByFolio: vi.fn(),
  getTicketForPrint: (...args: any[]) => mockGetTicketForPrint(...(args as [])),
  getActiveTicketForRoom: vi.fn(),
  getExtrasForFolio: vi.fn(),
  logReprint: vi.fn(),
  extendTimeForRoom: vi.fn(),
  sellGeneralExtraForRoom: vi.fn(),
  saveVehicleForRoom: (...args: any[]) => mockSaveVehicle(...args),
}));

vi.mock('../features/rooms/services/rooms.service', () => ({
  getRooms: vi.fn(),
  getRoomVehicle: vi.fn().mockResolvedValue(null),
  updateRoomStatus: vi.fn(),
  updateRoomCost: vi.fn(),
}));

const sampleRoom: RoomWithSession = {
  id: 'room-11',
  number: 11,
  status: 'DISPONIBLE',
  cost: 350,
  activeSession: null,
};

const reorderedConfig: HotelConfig = {
  currency: 'MXN',
  timezone: 'America/Mexico_City',
  roomsCount: 10,
  // Intentionally reordered to prove preselection is by VALUE (240 & 120), not array index
  rentalTimeOptions: [
    { id: '12h', label: '12 horas', minutes: 720 },
    { id: '2h', label: '2 horas', minutes: 120 },
    { id: '6h', label: '6 horas', minutes: 360 },
    { id: '4h', label: '4 horas', minutes: 240 },
  ],
  extendTimeOptions: [
    { id: '180m', label: '3 horas', minutes: 180 },
    { id: '30m', label: '30 minutos', minutes: 30 },
    { id: '60m', label: '1 hora', minutes: 60 },
    { id: '120m', label: '2 horas', minutes: 120 },
  ],
};

describe('Duration Formatting, Money Preview & Strict Normalization', () => {
  it('formats 90, 120, and 150 minutes without rounding to whole hours', () => {
    expect(formatExactDuration(90)).toBe('1 hora 30 minutos');
    expect(formatExactDuration(120)).toBe('2 horas');
    expect(formatExactDuration(150)).toBe('2 horas 30 minutos');
    expect(formatExactDuration(30)).toBe('30 minutos');
    expect(formatExactDuration(60)).toBe('1 hora');
  });

  it('calculates extension previews accurately', () => {
    expect(calculateExtensionPreview(350, 60, 240)).toBe(87.5);
    expect(calculateExtensionPreview(250, 60, 240)).toBe(62.5);
  });

  it('preselects 240 and 120 by value even when options are reordered', () => {
    expect(pickDefaultMinutesByValue(reorderedConfig.rentalTimeOptions, 240)).toBe(240);
    expect(pickDefaultMinutesByValue(reorderedConfig.extendTimeOptions, 120)).toBe(120);
    expect(pickDefaultMinutesByValue([], 240)).toBeNull();
  });

  it('rejects missing financial fields and duplicate active_sessions in normalizeRoom', () => {
    expect(() => parseStrictMoney(null, 'totalCost')).toThrow();
    expect(() =>
      normalizeRoom({
        id: 'room-11',
        number: 11,
        status: 'OCUPADA',
        cost: '350.00',
        active_sessions: [{ sessionid: 'a' }, { sessionid: 'b' }],
      })
    ).toThrow();
  });
});

describe('RoomModal & TimeDurationSelector', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls getConfig once per modal opening, preselects 240 min by value, and blocks double submit', async () => {
    mockGetConfig.mockResolvedValue(reorderedConfig);
    let resolveTicket!: (v: any) => void;
    mockCreateTicket.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveTicket = resolve;
        })
    );

    const onAfterChange = vi.fn();
    const onClose = vi.fn();

    render(
      <RoomModal
        open={true}
        room={sampleRoom}
        onClose={onClose}
        onAfterChange={onAfterChange}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole('radio', { name: '4 horas' })).toHaveAttribute(
        'aria-checked',
        'true'
      );
    });

    // Exactly ONE getConfig() call for both catalogs
    expect(mockGetConfig).toHaveBeenCalledTimes(1);

    const user = userEvent.setup();
    const submitBtn = screen.getByRole('button', { name: /Generar ticket/i });

    // Double-click rapidly
    await user.dblClick(submitBtn);
    expect(mockCreateTicket).toHaveBeenCalledTimes(1);

    resolveTicket({
      folio: 'HL-TEST-1',
      roomId: 'room-11',
      roomNumber: 11,
      createdAt: new Date().toISOString(),
      minutes: 240,
      entryType: 'CAR',
      baseCost: 350,
      timeExtraCost: 0,
      extrasCost: 0,
      totalCost: 350,
      statusAtIssue: 'OCUPADA',
    });

    await waitFor(() => {
      expect(onAfterChange).toHaveBeenCalledWith({ goToPrintFolio: 'HL-TEST-1' });
    });
  });

  it('disables submission on empty or failed configuration and allows retry', async () => {
    mockGetConfig.mockRejectedValueOnce(new Error('Fallo de red'));
    mockGetConfig.mockResolvedValueOnce({
      ...reorderedConfig,
      rentalTimeOptions: [],
    });

    render(
      <RoomModal
        open={true}
        room={sampleRoom}
        onClose={vi.fn()}
        onAfterChange={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/Fallo de red/i)).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: /Generar ticket/i })).toBeDisabled();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Reintentar/i }));

    await waitFor(() => {
      expect(screen.getByText(/No hay opciones de tiempo configuradas/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Generar ticket/i })).toBeDisabled();
  });

  it('handles rapid room switching without overwriting with stale config', async () => {
    let resolveRoom11!: (v: HotelConfig) => void;
    mockGetConfig
      .mockImplementationOnce(
        () =>
          new Promise((res) => {
            resolveRoom11 = res;
          })
      )
      .mockResolvedValueOnce(reorderedConfig);

    const room12: RoomWithSession = { ...sampleRoom, id: 'room-12', number: 12, cost: 400 };
    const { rerender } = render(
      <RoomModal open={true} room={sampleRoom} onClose={vi.fn()} onAfterChange={vi.fn()} />
    );

    // Rapidly switch to room 12 before room 11 config resolves
    rerender(
      <RoomModal open={true} room={room12} onClose={vi.fn()} onAfterChange={vi.fn()} />
    );

    await waitFor(() => {
      expect(screen.getByText(/Habitación 12 — DISPONIBLE/i)).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: '4 horas' })).toHaveAttribute('aria-checked', 'true');
    });

    // Resolve stale room 11 promise with different options
    resolveRoom11({ ...reorderedConfig, rentalTimeOptions: [] });
    // Room 12 options must remain intact
    expect(screen.getByRole('radio', { name: '4 horas' })).toHaveAttribute('aria-checked', 'true');
  });
});

describe('TicketPrintPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders exact 150-minute duration and preserves original folio', async () => {
    mockGetTicketForPrint.mockResolvedValue({
      folio: 'HL-PRINT-150',
      roomId: 'room-11',
      roomNumber: 11,
      createdAt: '2026-05-10T18:00:00.000Z',
      minutes: 150,
      entryType: 'WALKIN',
      baseCost: 350,
      timeExtraCost: 87.5,
      extrasCost: 40,
      totalCost: 477.5,
      statusAtIssue: 'OCUPADA',
      extras: [],
    });

    render(
      <MemoryRouter initialEntries={['/print/HL-PRINT-150']}>
        <Routes>
          <Route path="/print/:folio" element={<TicketPrintPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/HL-PRINT-150/)).toBeInTheDocument();
      expect(screen.getByText(/2 horas 30 minutos/)).toBeInTheDocument();
      expect(screen.getByText(/\$477\.50/)).toBeInTheDocument();
    });
  });

  it('blocks printing when ticket financial totals are inconsistent', async () => {
    const inconsistent: TicketWithExtras = {
      folio: 'HL-BAD-1',
      roomId: 'room-11',
      roomNumber: 11,
      createdAt: '2026-05-10T18:00:00.000Z',
      minutes: 120,
      entryType: 'CAR',
      baseCost: 350,
      timeExtraCost: 87.5,
      extrasCost: 40,
      totalCost: 350, // inconsistent!
      statusAtIssue: 'OCUPADA',
      extras: [],
    };
    expect(isTicketFinanciallyConsistent(inconsistent)).toBe(false);
    mockGetTicketForPrint.mockResolvedValue(inconsistent);

    render(
      <MemoryRouter initialEntries={['/print/HL-BAD-1']}>
        <Routes>
          <Route path="/print/:folio" element={<TicketPrintPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/incompleta o inconsistente/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Imprimir/i })).not.toBeInTheDocument();
  });
});

describe('RoomCard non-blocking expiry notification', () => {
  it('triggers non-blocking callback once and never calls window.alert', () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const onWarning = vi.fn();

    const soonEndingRoom: RoomWithSession = {
      id: 'room-15',
      number: 15,
      status: 'OCUPADA',
      cost: 350,
      activeSession: {
        sessionId: 'sess-15',
        roomId: 'room-15',
        folio: 'HL-EXP-15',
        startedAt: new Date(Date.now() - 230 * 60_000).toISOString(),
        endsAt: new Date(Date.now() + 10 * 60_000).toISOString(),
        minutesInitial: 240,
        minutesAdded: 0,
        entryType: 'CAR',
        baseCost: 350,
        timeExtraCost: 0,
        extrasCost: 0,
        totalCost: 350,
      },
    };

    render(
      <RoomCard
        room={soonEndingRoom}
        onClick={vi.fn()}
        onExpiryWarning={onWarning}
      />
    );

    expect(alertSpy).not.toHaveBeenCalled();
    expect(onWarning).toHaveBeenCalledTimes(1);
    expect(onWarning).toHaveBeenCalledWith(15, 'HL-EXP-15');
    alertSpy.mockRestore();
  });
});
