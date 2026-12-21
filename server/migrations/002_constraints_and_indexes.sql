-- Migration 002: Precondition checks, integrity constraints, and performance indexes
-- Validates existing data before applying constraints. Non-destructive.

BEGIN;

-- Precondition 1: Ensure no duplicate active sessions per room
DO $$
DECLARE
  dup_count INT;
BEGIN
  SELECT COUNT(*) INTO dup_count
  FROM (
    SELECT room_id FROM public.active_sessions GROUP BY room_id HAVING COUNT(*) > 1
  ) t;
  IF dup_count > 0 THEN
    RAISE EXCEPTION 'Precondition failed: % room(s) have duplicate active_sessions', dup_count;
  END IF;
END $$;

-- Precondition 2: Ensure no duplicate usernames
DO $$
DECLARE
  dup_users INT;
BEGIN
  SELECT COUNT(*) INTO dup_users
  FROM (
    SELECT lower(username) FROM public.users GROUP BY lower(username) HAVING COUNT(*) > 1
  ) t;
  IF dup_users > 0 THEN
    RAISE EXCEPTION 'Precondition failed: % duplicate username(s) found', dup_users;
  END IF;
END $$;

-- Precondition 3: Ensure no duplicate user_schedules per (user_id, day_of_week)
DO $$
DECLARE
  dup_sched INT;
BEGIN
  SELECT COUNT(*) INTO dup_sched
  FROM (
    SELECT user_id, day_of_week FROM public.user_schedules GROUP BY user_id, day_of_week HAVING COUNT(*) > 1
  ) t;
  IF dup_sched > 0 THEN
    RAISE EXCEPTION 'Precondition failed: % duplicate user_schedules found', dup_sched;
  END IF;
END $$;

-- Precondition 4: Ensure non-negative monetary values across rooms, tickets, active_sessions, extra_items
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.rooms WHERE cost < 0) THEN
    RAISE EXCEPTION 'Precondition failed: negative room cost detected';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.tickets
    WHERE base_cost < 0 OR time_extra_cost < 0 OR extras_cost < 0 OR total_cost < 0 OR minutes <= 0
  ) THEN
    RAISE EXCEPTION 'Precondition failed: invalid ticket financial/duration values detected';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.active_sessions
    WHERE base_cost < 0 OR time_extra_cost < 0 OR extras_cost < 0 OR total_cost < 0
       OR minutes_initial <= 0 OR minutes_added < 0
  ) THEN
    RAISE EXCEPTION 'Precondition failed: invalid active_sessions values detected';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.extra_items
    WHERE qty <= 0 OR unit_price < 0 OR total < 0
  ) THEN
    RAISE EXCEPTION 'Precondition failed: invalid extra_items values detected';
  END IF;
END $$;

-- Unique constraints & indexes
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_sessions_room_id
  ON public.active_sessions (room_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_username_lower
  ON public.users (lower(username));

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_schedules_user_day
  ON public.user_schedules (user_id, day_of_week);

CREATE UNIQUE INDEX IF NOT EXISTS uq_rooms_number
  ON public.rooms (number);

-- Check constraints (added idempotently)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_rooms_cost_non_negative') THEN
    ALTER TABLE public.rooms ADD CONSTRAINT chk_rooms_cost_non_negative CHECK (cost >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tickets_financial_valid') THEN
    ALTER TABLE public.tickets ADD CONSTRAINT chk_tickets_financial_valid
      CHECK (base_cost >= 0 AND time_extra_cost >= 0 AND extras_cost >= 0 AND total_cost >= 0 AND minutes > 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tickets_entry_type') THEN
    ALTER TABLE public.tickets ADD CONSTRAINT chk_tickets_entry_type
      CHECK (entry_type IN ('CAR', 'WALKIN'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_active_sessions_financial_valid') THEN
    ALTER TABLE public.active_sessions ADD CONSTRAINT chk_active_sessions_financial_valid
      CHECK (base_cost >= 0 AND time_extra_cost >= 0 AND extras_cost >= 0 AND total_cost >= 0
             AND minutes_initial > 0 AND minutes_added >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_extra_items_valid') THEN
    ALTER TABLE public.extra_items ADD CONSTRAINT chk_extra_items_valid
      CHECK (qty > 0 AND unit_price >= 0 AND total >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_schedules_day_range') THEN
    ALTER TABLE public.user_schedules ADD CONSTRAINT chk_user_schedules_day_range
      CHECK (day_of_week BETWEEN 0 AND 6);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_users_role_valid') THEN
    ALTER TABLE public.users ADD CONSTRAINT chk_users_role_valid
      CHECK (role IN ('ADMIN', 'STAFF'));
  END IF;
END $$;

-- Performance indexes for reporting, ticket lookup, and auditing
CREATE INDEX IF NOT EXISTS idx_tickets_created_at_desc
  ON public.tickets (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tickets_room_created_at
  ON public.tickets (room_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_extra_items_folio_at
  ON public.extra_items (folio, at ASC);

CREATE INDEX IF NOT EXISTS idx_room_logs_room_at
  ON public.room_logs (room_id, at DESC);

CREATE INDEX IF NOT EXISTS idx_room_logs_folio
  ON public.room_logs (folio);

COMMIT;
