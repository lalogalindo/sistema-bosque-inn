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
