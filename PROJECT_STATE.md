# PROJECT_STATE.md — Bosque Inn Remediation

## Current Status
COMPLETED — All local implementation, remote Supabase DEV migrations (001–004 + Argon2id), integration tests, builds, lint checks, and end-to-end browser smoke tests passed with zero remaining blockers.

## Completed Changes
- **Environment & Startup**: Strict DEV/PROD separation (`server/src/config/env.ts`), official Supabase Root 2021 CA pinned in `server/certs/prod-ca-2021.crt` with verified TLS (`rejectUnauthorized: true`, socket `authorized === true`), `.gitignore` updated, `.env.example` & `server/.env.example` generated, `npm run dev:local` launcher (`scripts/dev-local.mjs`), silent mock fallback disabled.
- **Security & Auth**: Argon2id hashing (`server/src/utils/password.ts`), all 4 DEV accounts migrated without double hashing, server-verified `user_sessions` + `HttpOnly` cookie + `X-CSRF-Token`, login rate limiting, strict CORS, ADMIN route guards, overnight schedules (`America/Mexico_City`), removed password prepopulation, separated password reset endpoint and CLI (`npm --prefix server run reset-dev-password`).
- **Database Integrity & Concurrency**: Row-level `FOR UPDATE` PostgreSQL transactions (`server/src/services/hotelOps.ts`, `usersOps.ts`), persistent `idempotency_keys`, occupancy mismatch validation, decimal-safe cent arithmetic, collision-free `ticket_folio_seq`.
- **Business Rules, Pricing, UI & Reporting**: Strict catalogs (120/240/360/720 & 30/60/120/180), `PATCH /api/rooms/:id/cost` + ADMIN `RoomPriceDialog`, reusable `TimeDurationSelector` with single `getConfig()` and preselection by value, lazy `tesseract.js` OCR, image magic-byte validation, masked plates in `VEHICLE_REGISTERED` logs, partial-completion recovery, non-blocking deduplicated 15-min expiry `Snackbar`, exact duration printing (`90` -> `1 hora 30 minutos`), timezone-accurate paginated `ReportsPage` with full-dataset SQL aggregates.

## Applied Database Migrations (Supabase DEV — Verified)
- `001_migration_tracking_and_sessions.sql` — APPLIED
- `002_constraints_and_indexes.sql` — APPLIED
- `003_rls_and_grants_hardening.sql` — APPLIED
- `004_folio_sequence.sql` — APPLIED
- Argon2id password migration — APPLIED (4/4 accounts hashed; idempotent re-run verified 0 double-hashed)
- Rollback script preserved at `server/migrations/rollback/rollback_001_to_004.sql`.

## Verification Results
- DEV schema & dataset integrity post-cleanup: 10 rooms, 4 users (4 Argon2id), 28 schedules, 25 tickets (10557.50 MXN), 3 active sessions, 15 extra items, 103 room logs — INTACT.
- Backend build (`npm --prefix server run build`): PASS
- Frontend build (`npm run build`): PASS (`tsc -b && vite build`)
- ESLint on modified frontend files: PASS (0 errors)
- Backend unit + live DEV integration tests (`npm --prefix server test`): 15/15 PASS
- Frontend tests (`npm test`): 10/10 PASS
- Browser smoke tests (`http://localhost:5173` + `http://localhost:3001`): 9/9 PASS (auth, dashboard, ticket generation, print, extension, sale, price change isolation, reprint, reports, users edit without password, room release, logout — 0 console/HTTP errors).

## Remaining Issues
- None.

---

## Feature: Room Cleaning Checklist (develop — Local Ready, SQL Pending Manual Execution)
- **Implemented**: Per-room cleaning checklist lifecycle (`OCUPADA -> POR ASEAR` auto-starts cycle & opens `CleaningModal`; atomic per-task toggle; server-validated completion `POR ASEAR -> DISPONIBLE` in single transaction; manual bypass blocked on UI & API; maintenance `POR ASEAR -> CERRADA` cancels active cycle without reuse; ADMIN-only global template CRUD in `Usuarios > Checklist de limpieza`; active cycles snapshot template at start).
- **Main Components**:
  - Frontend: `src/features/cleaning/` (`CleaningChecklist.tsx`, `CleaningModal.tsx`, `CleaningProgress.tsx`, `CleaningSettings.tsx`, `useCleaning.ts`, `cleaning.service.ts`, `cleaning.types.ts`); minimal integration in `RoomCard.tsx`, `RoomsGrid.tsx`, `RoomStatusMenu.tsx`, `RoomModal.tsx`, `rooms.client.ts`, `UsersPage.tsx`.
  - Backend: `server/src/services/cleaningOps.ts`; endpoints `GET/PUT /api/cleaning/template` (ADMIN), `GET /api/rooms/:id/cleaning`, `PATCH /api/rooms/:id/cleaning/tasks/:taskId`, `POST /api/rooms/:id/cleaning/complete`; integrated in `app.ts`, `hotelOps.ts`, `businessRules.ts`, `normalizers.ts`.
- **Generated SQL**:
  - Migration: `supabase/migrations/20261223220000_cleaning_checklist.sql` (creates `cleaning_tasks`, `room_cleaning`, partial unique index for 1 active cycle/room, RLS & grants, one-time seed of 8 tasks, initializes existing `POR ASEAR` rooms).
  - Verification (read-only): `supabase/verification/verify_cleaning_checklist.sql`.
- **Manual SQL Status**:
  - DEV migration: **PENDIENTE DE EJECUCIÓN MANUAL**.
  - PROD migration: **PENDIENTE DE EJECUCIÓN MANUAL** (ejecutar solo tras validar DEV).
- **Pending Tests (post-SQL in DEV)**:
  - Live end-to-end persistence across reload/devices, concurrent toggles in PostgreSQL, role enforcement (STAFF vs ADMIN), template changes isolating active cycles, and `devDb.integration.test.ts` update if needed.
- **Resume Notes**: Branch is `develop`; no commits/pushes made. Run migration SQL in DEV, run verification SQL, then validate E2E before applying to PROD.
