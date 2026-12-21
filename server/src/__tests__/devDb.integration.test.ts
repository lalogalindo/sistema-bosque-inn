import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import { closeDbPool, getDbPool, verifyDevDatabasePreflight } from '../db/pool.js';
import {
  extendRoomTime,
  issueTicket,
  recordGeneralSale,
  updateRoomCost,
  updateRoomStatus,
} from '../services/hotelOps.js';
import { createUserWithSchedules, deleteUser } from '../services/usersOps.js';

function hasLiveDevDatabaseConfig(): boolean {
  try {
    const env = loadEnv();
    return (
      env.isDevelopment &&
      env.allowDevTests &&
      Boolean(env.devProjectRef) &&
      !/reemplazar|placeholder/i.test(env.devProjectRef ?? '') &&
      /^postgres(ql)?:\/\//i.test(env.databaseUrl) &&
      !/reemplazar|placeholder/i.test(env.databaseUrl)
    );
  } catch {
    return false;
  }
}

const LIVE_DEV = hasLiveDevDatabaseConfig();

function extractCookies(setCookieHeaders: string[]): string {
  return setCookieHeaders.map((c) => c.split(';')[0]).join('; ');
}

describe.skipIf(!LIVE_DEV)('Supabase DEV Integration Tests (Isolated Synthetic Records)', () => {
  const suffix = Date.now();
  const testRoomId = `test-room-${suffix}`;
  const testRoomNumber = 9901;
  const testAdminUsername = `test_admin_${suffix}`;
  const testStaffUsername = `test_staff_${suffix}`;
  const testPass = 'TestPass#2026';

  let testAdminId = '';
  let testStaffId = '';
  const createdFolios: string[] = [];
  const createdIdemKeys: string[] = [];

  let server: http.Server;
  let baseUrl = '';

  async function apiRequest(
    method: string,
    path: string,
    opts: { cookie?: string; csrf?: string; body?: unknown; idemKey?: string } = {}
  ) {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.cookie) headers['Cookie'] = opts.cookie;
    if (opts.csrf) headers['X-CSRF-Token'] = opts.csrf;
    if (opts.idemKey) headers['Idempotency-Key'] = opts.idemKey;

    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    let data: any = null;
    try {
      data = await res.json();
    } catch {
      // empty
    }
    return { status: res.status, data, cookie: extractCookies(setCookies) };
  }

  beforeAll(async () => {
    const pool = getDbPool();
    await verifyDevDatabasePreflight(pool, 'tests');

    const fullWeek = Array.from({ length: 7 }, (_, i) => ({
      day_of_week: i,
      is_working: true,
      start_time: '00:00',
      end_time: '00:00',
    }));

    const admin = await createUserWithSchedules({
      username: testAdminUsername,
      password: testPass,
      role: 'ADMIN',
      allow_any_time: true,
      schedules: fullWeek,
    });
    testAdminId = admin.id;

    const staff = await createUserWithSchedules({
      username: testStaffUsername,
      password: testPass,
      role: 'STAFF',
      allow_any_time: true,
      schedules: fullWeek,
    });
    testStaffId = staff.id;

    await pool.query(
      `INSERT INTO public.rooms (id, number, status, cost)
       VALUES ($1, $2, 'DISPONIBLE', 350.00)`,
      [testRoomId, testRoomNumber]
    );

    const app = createApp();
    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    const pool = getDbPool();
    // Clean up ONLY synthetic test records created by this run
    await pool.query(`DELETE FROM public.active_sessions WHERE room_id = $1`, [testRoomId]);
    if (createdFolios.length > 0) {
      await pool.query(`DELETE FROM public.extra_items WHERE folio = ANY($1::text[])`, [
        createdFolios,
      ]);
      await pool.query(`DELETE FROM public.tickets WHERE folio = ANY($1::text[])`, [createdFolios]);
    }
    if (createdIdemKeys.length > 0) {
      await pool.query(`DELETE FROM public.idempotency_keys WHERE key = ANY($1::text[])`, [
        createdIdemKeys,
      ]);
    }
    await pool.query(`DELETE FROM public.room_logs WHERE room_id = $1`, [testRoomId]);
    await pool.query(`DELETE FROM public.rooms WHERE id = $1`, [testRoomId]);
    if (testStaffId) {
      await deleteUser({ userId: testStaffId, actorUserId: testAdminId }).catch(() => {});
    }
    if (testAdminId) {
      await pool.query(`DELETE FROM public.user_sessions WHERE user_id = $1`, [testAdminId]);
      await pool.query(`DELETE FROM public.users WHERE id = $1`, [testAdminId]);
    }
    await closeDbPool();
  });

  it('serves minimal /health and enforces auth, CSRF, roles, logout revocation & profile edit without password', async () => {
    const health = await apiRequest('GET', '/health');
    expect(health.status).toBe(200);
    expect(health.data).toEqual({ status: 'ok', database: 'connected' });

    // Unauthenticated API blocked
    const unauth = await apiRequest('GET', '/api/rooms');
    expect(unauth.status).toBe(401);

    // Login as STAFF
    const staffLogin = await apiRequest('POST', '/api/auth/login', {
      body: { username: testStaffUsername, password: testPass },
    });
    expect(staffLogin.status).toBe(200);
    expect(staffLogin.data.role).toBe('STAFF');
    expect(staffLogin.data.password).toBeUndefined();

    // STAFF blocked from ADMIN endpoints
    const staffUsers = await apiRequest('GET', '/api/admin/users', { cookie: staffLogin.cookie });
    expect(staffUsers.status).toBe(403);
    const staffCost = await apiRequest('PATCH', `/api/rooms/${testRoomId}/cost`, {
      cookie: staffLogin.cookie,
      csrf: staffLogin.data.csrfToken,
      body: { cost: 400 },
    });
    expect(staffCost.status).toBe(403);

    // Missing CSRF rejected on mutation
    const noCsrf = await apiRequest('POST', `/api/rooms/${testRoomId}/reprint`, {
      cookie: staffLogin.cookie,
      body: {},
    });
    expect(noCsrf.status).toBe(403);

    // Logout revokes session
    const logout = await apiRequest('POST', '/api/auth/logout', { cookie: staffLogin.cookie });
    expect(logout.status).toBe(200);
    const afterLogout = await apiRequest('GET', '/api/auth/me', { cookie: staffLogin.cookie });
    expect(afterLogout.status).toBe(401);

    // Login as ADMIN
    const adminLogin = await apiRequest('POST', '/api/auth/login', {
      body: { username: testAdminUsername, password: testPass },
    });
    expect(adminLogin.status).toBe(200);

    // GET /api/admin/users never returns password hashes
    const usersRes = await apiRequest('GET', '/api/admin/users', { cookie: adminLogin.cookie });
    expect(usersRes.status).toBe(200);
    for (const u of usersRes.data) {
      expect(u.password).toBeUndefined();
    }

    // PATCH user rejecting password field & editing without changing password
    const badPatch = await apiRequest('PATCH', `/api/admin/users/${testStaffId}`, {
      cookie: adminLogin.cookie,
      csrf: adminLogin.data.csrfToken,
      body: { password: 'ShouldFail123' },
    });
    expect(badPatch.status).toBe(400);

    const goodPatch = await apiRequest('PATCH', `/api/admin/users/${testStaffId}`, {
      cookie: adminLogin.cookie,
      csrf: adminLogin.data.csrfToken,
      body: { allow_any_time: true },
    });
    expect(goodPatch.status).toBe(200);

    // Staff can still log in with original password after profile edit
    const staffRelogin = await apiRequest('POST', '/api/auth/login', {
      body: { username: testStaffUsername, password: testPass },
    });
    expect(staffRelogin.status).toBe(200);

    // Deactivating staff immediately invalidates their active session
    await apiRequest('PATCH', `/api/admin/users/${testStaffId}`, {
      cookie: adminLogin.cookie,
      csrf: adminLogin.data.csrfToken,
      body: { is_active: false },
    });
    const disabledSessionCheck = await apiRequest('GET', '/api/auth/me', {
      cookie: staffRelogin.cookie,
    });
    expect(disabledSessionCheck.status).toBe(401);

    // Reconcile reports pagination across original DEV dataset (25 tickets, 10557.50 MXN)
    const reportRes = await apiRequest(
      'GET',
      '/api/admin/reports/details?fromDate=2020-01-01&toDate=2030-12-31&page=1&pageSize=10',
      { cookie: adminLogin.cookie }
    );
    expect(reportRes.status).toBe(200);
    expect(reportRes.data.tickets.length).toBeLessThanOrEqual(10);
    expect(reportRes.data.summary.count).toBe(25);
    expect(reportRes.data.summary.total).toBe(10557.5);
  });

  it('prevents concurrent double occupancy and supports idempotent retry', async () => {
    const idemKey = `test-idem-${suffix}`;
    const idemKey2 = `${idemKey}-different`;
    createdIdemKeys.push(idemKey, idemKey2);

    const [r1, r2] = await Promise.allSettled([
      issueTicket({
        roomId: testRoomId,
        minutes: 240,
        entryType: 'CAR',
        actorUserId: testAdminId,
        idempotencyKey: idemKey,
      }),
      issueTicket({
        roomId: testRoomId,
        minutes: 240,
        entryType: 'CAR',
        actorUserId: testAdminId,
        idempotencyKey: idemKey2,
      }),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const issuedFolio = (fulfilled[0] as PromiseFulfilledResult<any>).value.body.folio;
    createdFolios.push(issuedFolio);

    // Same idempotency key replays exact folio without creating duplicate
    const winningKey = r1.status === 'fulfilled' ? idemKey : idemKey2;
    const replay = await issueTicket({
      roomId: testRoomId,
      minutes: 240,
      entryType: 'CAR',
      actorUserId: testAdminId,
      idempotencyKey: winningKey,
    });
    expect(replay.body.folio).toBe(issuedFolio);
  });

  it('serializes concurrent time extension and sale without lost updates & isolates price changes', async () => {
    const folio = createdFolios[0];
    const extKey = `test-ext-${suffix}`;
    const saleKey = `test-sale-${suffix}`;
    const nextKey = `test-next-${suffix}`;
    createdIdemKeys.push(extKey, saleKey, nextKey);

    // Price change during active occupancy must not alter existing active session
    await updateRoomCost({ roomId: testRoomId, cost: 400, actorUserId: testAdminId });

    const [extRes, saleRes] = await Promise.all([
      extendRoomTime({
        roomId: testRoomId,
        minutesToAdd: 60,
        expectedFolio: folio,
        actorUserId: testAdminId,
        idempotencyKey: extKey,
      }),
      recordGeneralSale({
        roomId: testRoomId,
        description: 'Refresco test',
        amount: 40,
        expectedFolio: folio,
        actorUserId: testAdminId,
        idempotencyKey: saleKey,
      }),
    ]);

    expect(extRes.statusCode).toBe(200);
    expect(saleRes.statusCode).toBe(200);

    // Reconcile DB: 350 base + 87.50 ext + 40 sale = 477.50
    const pool = getDbPool();
    const tRes = await pool.query<{ total_cost: string }>(
      `SELECT total_cost::text FROM public.tickets WHERE folio = $1`,
      [folio]
    );
    expect(Number(tRes.rows[0].total_cost)).toBe(477.5);

    // Release room and verify subsequent occupancy uses new 400.00 price
    await updateRoomStatus({
      roomId: testRoomId,
      status: 'DISPONIBLE',
      expectedFolio: folio,
      actorUserId: testAdminId,
    });

    const nextTicket = await issueTicket({
      roomId: testRoomId,
      minutes: 120,
      entryType: 'WALKIN',
      actorUserId: testAdminId,
      idempotencyKey: nextKey,
    });
    createdFolios.push(nextTicket.body.folio);
    expect(nextTicket.body.baseCost).toBe(400);

    // Stale occupancy folio rejected on subsequent occupancy
    await expect(
      recordGeneralSale({
        roomId: testRoomId,
        description: 'Cargo obsoleto',
        amount: 20,
        expectedFolio: folio, // old folio!
        actorUserId: testAdminId,
        idempotencyKey: null,
      })
    ).rejects.toThrow();
  });
});
