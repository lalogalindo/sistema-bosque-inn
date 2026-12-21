-- Migration 005: Add TAXI entry type and room configuration fields (name, base_minutes)
-- Additive and idempotent. Does NOT weaken RLS or alter historical tickets/active sessions.
-- REVIEW BEFORE EXECUTING IN SUPABASE / POSTGRESQL.

BEGIN;

-- 1. Rooms: add optional display name and base_minutes (default 240 = 4 hours)
ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS name TEXT;

ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS base_minutes INT NOT NULL DEFAULT 240;

UPDATE public.rooms
SET name = 'Habitación ' || number::text
WHERE name IS NULL OR btrim(name) = '';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_rooms_base_minutes_range') THEN
    ALTER TABLE public.rooms
      ADD CONSTRAINT chk_rooms_base_minutes_range
      CHECK (base_minutes > 0 AND base_minutes <= 1440);
  END IF;
END $$;

-- 2. Expand entry_type CHECK constraint on public.tickets to allow 'TAXI'
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tickets_entry_type') THEN
    ALTER TABLE public.tickets DROP CONSTRAINT chk_tickets_entry_type;
  END IF;

  ALTER TABLE public.tickets
    ADD CONSTRAINT chk_tickets_entry_type
    CHECK (entry_type IN ('CAR', 'WALKIN', 'TAXI'));
END $$;

-- 3. Expand entry_type CHECK constraint on public.active_sessions to allow 'TAXI'
DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.active_sessions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%entry_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.active_sessions DROP CONSTRAINT %I', c_name);
  END LOOP;

  ALTER TABLE public.active_sessions
    ADD CONSTRAINT chk_active_sessions_entry_type
    CHECK (entry_type IN ('CAR', 'WALKIN', 'TAXI'));
END $$;

COMMIT;
