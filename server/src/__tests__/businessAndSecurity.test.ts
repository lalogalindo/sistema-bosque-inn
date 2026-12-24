import { describe, expect, it } from 'vitest';
import {
  ALLOWED_EXTEND_MINUTES,
  ALLOWED_RENTAL_MINUTES,
  isAllowedManualStatusTransition,
  isValidEntryType,
  isValidExtendMinutes,
  isValidRentalMinutes,
} from '../config/businessRules.js';
import { verifyDatabaseUrlMatchesProjectRef } from '../config/env.js';
import {
  addMoney,
  calculateExtensionCost,
  parseRequiredMoney,
  roundMoney,
} from '../utils/money.js';
import {
  normalizeActiveSession,
  normalizeExtraItem,
  normalizeTicket,
} from '../utils/normalizers.js';
import { hashPassword, isArgon2Hash, verifyPassword } from '../utils/password.js';
import {
  getDateRangeUtc,
  isWithinSchedule,
  type UserScheduleRow,
} from '../utils/timezone.js';
import {
  maskPlate,
  normalizePlate,
  validateVehiclePhotoDataUrl,
} from '../utils/vehicle.js';

describe('Required Financial Calculations', () => {
  it('350 MXN base, 240 initial min, 60 added min, 40 MXN sales = 477.50 MXN', () => {
    const base = 350;
    const ext = calculateExtensionCost(base, 60, 240);
    expect(ext).toBe(87.5);
    const total = addMoney(base, ext, 40);
    expect(total).toBe(477.5);
  });

  it('250 MXN base, 240 initial min, 60 added min, 40 MXN sales = 352.50 MXN', () => {
    const base = 250;
    const ext = calculateExtensionCost(base, 60, 240);
    expect(ext).toBe(62.5);
    const total = addMoney(base, ext, 40);
    expect(total).toBe(352.5);
  });

  it('23:30 + 120 min = 01:30 next day; + 60 min = 02:30 next day (America/Mexico_City)', () => {
    // 2026-05-10 23:30 in America/Mexico_City (UTC-6) = 2026-05-11T05:30:00Z
    const start = new Date('2026-05-11T05:30:00.000Z');
    const afterInitial = new Date(start.getTime() + 120 * 60_000);
    const afterExtend = new Date(afterInitial.getTime() + 60 * 60_000);

    const fmt = (d: Date) =>
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'America/Mexico_City',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(d);

    expect(fmt(start)).toBe('10/05/2026, 23:30');
    expect(fmt(afterInitial)).toBe('11/05/2026, 01:30');
    expect(fmt(afterExtend)).toBe('11/05/2026, 02:30');
  });

  it('never silently converts missing financial data to zero', () => {
    expect(() => parseRequiredMoney(null, 'total_cost')).toThrow();
    expect(() => parseRequiredMoney(undefined, 'total_cost')).toThrow();
    expect(() => parseRequiredMoney('', 'total_cost')).toThrow();
    expect(() => parseRequiredMoney('not-a-number', 'total_cost')).toThrow();
    expect(parseRequiredMoney('350.00', 'base_cost')).toBe(350);
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
  });
});

describe('Business Rules & Catalog Validation', () => {
  it('enforces exact rental and extension catalogs without expanding them', () => {
    expect([...ALLOWED_RENTAL_MINUTES]).toEqual([120, 240, 360, 720]);
    expect([...ALLOWED_EXTEND_MINUTES]).toEqual([30, 60, 120, 180]);

    expect(isValidRentalMinutes(240)).toBe(true);
    expect(isValidRentalMinutes(90)).toBe(false);
    expect(isValidRentalMinutes(150)).toBe(false);
    expect(isValidRentalMinutes(0)).toBe(false);
    expect(isValidRentalMinutes(-120)).toBe(false);

    expect(isValidExtendMinutes(30)).toBe(true);
    expect(isValidExtendMinutes(120)).toBe(true);
    expect(isValidExtendMinutes(45)).toBe(false);
    expect(isValidExtendMinutes(240)).toBe(false);
  });

  it('validates entry types and manual room status transitions', () => {
    expect(isValidEntryType('CAR')).toBe(true);
    expect(isValidEntryType('WALKIN')).toBe(true);
    expect(isValidEntryType('MOTO')).toBe(false);

    expect(isAllowedManualStatusTransition('DISPONIBLE', 'OCUPADA')).toBe(false);
    expect(isAllowedManualStatusTransition('OCUPADA', 'POR ASEAR')).toBe(true);
    expect(isAllowedManualStatusTransition('OCUPADA', 'DISPONIBLE')).toBe(true);
    expect(isAllowedManualStatusTransition('POR ASEAR', 'DISPONIBLE')).toBe(false);
    expect(isAllowedManualStatusTransition('POR ASEAR', 'CERRADA')).toBe(true);
    expect(isAllowedManualStatusTransition('DISPONIBLE', 'DISPONIBLE')).toBe(false);
  });
});

describe('Overnight Schedules & Midnight Reporting Boundaries', () => {
  const TZ = 'America/Mexico_City';

  it('handles Sunday 22:00 through Monday 06:00 overnight shift accurately', () => {
    const schedules: UserScheduleRow[] = [
      { day_of_week: 0, is_working: true, start_time: '22:00', end_time: '06:00' }, // Sun 22:00 -> Mon 06:00
      { day_of_week: 1, is_working: false, start_time: '08:00', end_time: '16:00' },
    ];

    // Sunday 2026-05-10 21:59 MX (UTC-6) = 2026-05-11T03:59:00Z -> denied
    expect(isWithinSchedule(new Date('2026-05-11T03:59:00.000Z'), schedules, TZ)).toBe(false);
    // Sunday 2026-05-10 22:00 MX = 2026-05-11T04:00:00Z -> allowed
    expect(isWithinSchedule(new Date('2026-05-11T04:00:00.000Z'), schedules, TZ)).toBe(true);
    // Monday 2026-05-11 02:30 MX = 2026-05-11T08:30:00Z -> allowed (spillover from Sunday)
    expect(isWithinSchedule(new Date('2026-05-11T08:30:00.000Z'), schedules, TZ)).toBe(true);
    // Monday 2026-05-11 06:00 MX = 2026-05-11T12:00:00Z -> allowed
    expect(isWithinSchedule(new Date('2026-05-11T12:00:00.000Z'), schedules, TZ)).toBe(true);
    // Monday 2026-05-11 06:01 MX = 2026-05-11T12:01:00Z -> denied
    expect(isWithinSchedule(new Date('2026-05-11T12:01:00.000Z'), schedules, TZ)).toBe(false);
  });

  it('computes inclusive start and exclusive next-day boundaries in America/Mexico_City', () => {
    const range = getDateRangeUtc('2026-05-10', '2026-05-10', TZ);
    // 2026-05-10 00:00:00 MX (UTC-6) = 2026-05-10T06:00:00.000Z
    expect(range.fromUtcIso).toBe('2026-05-10T06:00:00.000Z');
    // Exclusive next day: 2026-05-11 00:00:00 MX = 2026-05-11T06:00:00.000Z
    expect(range.toExclusiveUtcIso).toBe('2026-05-11T06:00:00.000Z');

    // A ticket at 23:30 MX on 2026-05-10 (2026-05-11T05:30:00Z) falls inside May 10
    const lateTicket = new Date('2026-05-11T05:30:00.000Z').getTime();
    expect(lateTicket >= new Date(range.fromUtcIso).getTime()).toBe(true);
    expect(lateTicket < new Date(range.toExclusiveUtcIso).getTime()).toBe(true);

    // A ticket at 00:00 MX on 2026-05-11 (2026-05-11T06:00:00Z) is excluded from May 10
    const nextDayTicket = new Date('2026-05-11T06:00:00.000Z').getTime();
    expect(nextDayTicket < new Date(range.toExclusiveUtcIso).getTime()).toBe(false);
  });
});

describe('Security: Argon2id, Environment Guard, Vehicle Validation & Normalizers', () => {
  it('hashes and verifies passwords with Argon2id and rejects plaintext', async () => {
    const hash = await hashPassword('ClaveSegura123');
    expect(isArgon2Hash(hash)).toBe(true);
    expect(await verifyPassword(hash, 'ClaveSegura123')).toBe(true);
    expect(await verifyPassword(hash, 'WrongPassword')).toBe(false);
    expect(await verifyPassword('ClaveSegura123', 'ClaveSegura123')).toBe(false);
  });

  it('validates DEV_DATABASE_URL against DEV_SUPABASE_PROJECT_REF', () => {
    expect(() =>
      verifyDatabaseUrlMatchesProjectRef(
        'postgresql://postgres.abcdef123456:pass@aws-0-us-west-1.pooler.supabase.com:5432/postgres',
        'abcdef123456'
      )
    ).not.toThrow();

    expect(() =>
      verifyDatabaseUrlMatchesProjectRef(
        'postgresql://postgres.prodref999999:pass@aws-0-us-west-1.pooler.supabase.com:5432/postgres',
        'abcdef123456'
      )
    ).toThrow();
  });

  it('validates vehicle images by magic bytes and masks plates for logs', () => {
    expect(normalizePlate(' abc-1234 ')).toBe('ABC-1234');
    expect(maskPlate('ABC1234')).not.toContain('ABC1234');
    expect(maskPlate('ABC1234').endsWith('34')).toBe(true);

    // Valid minimal PNG header
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const validPng = `data:image/png;base64,${pngBytes.toString('base64')}`;
    expect(validateVehiclePhotoDataUrl(validPng)).toBe(validPng);

    // Spoofed PNG with text content must fail
    const fakePng = `data:image/png;base64,${Buffer.from('not a real png image!').toString('base64')}`;
    expect(() => validateVehiclePhotoDataUrl(fakePng)).toThrow();
  });

  it('normalizes PostgreSQL snake_case & numeric string rows cleanly', () => {
    const sess = normalizeActiveSession({
      sessionid: '11111111-1111-1111-1111-111111111111',
      room_id: 'room-11',
      folio: 'HL-12345',
      started_at: '2026-05-10T10:00:00.000Z',
      ends_at: '2026-05-10T14:00:00.000Z',
      minutes_initial: 240,
      minutes_added: 60,
      entry_type: 'CAR',
      base_cost: '350.00',
      time_extra_cost: '87.50',
      extras_cost: '40.00',
      total_cost: '477.50',
    });

    expect(sess.sessionId).toBe('11111111-1111-1111-1111-111111111111');
    expect(sess.totalCost).toBe(477.5);

    const ticket = normalizeTicket({
      folio: 'HL-12345',
      room_id: 'room-11',
      room_number: 11,
      created_at: '2026-05-10T10:00:00.000Z',
      minutes: 240,
      entry_type: 'CAR',
      base_cost: '350.00',
      time_extra_cost: '87.50',
      extras_cost: '40.00',
      total_cost: '477.50',
      status_at_issue: 'OCUPADA',
    });
    expect(ticket.baseCost).toBe(350);
    expect(ticket.totalCost).toBe(477.5);

    const extra = normalizeExtraItem({
      id: 'ex-1',
      folio: 'HL-12345',
      at: '2026-05-10T11:00:00.000Z',
      name: 'Refresco',
      qty: 1,
      unit_price: '40.00',
      total: '40.00',
    });
    expect(extra.unitPrice).toBe(40);
  });
});
