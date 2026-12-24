-- Migration: Room Cleaning Checklist (cleaning_tasks & room_cleaning)
-- Compatible with Supabase Free / PostgreSQL, Supabase CLI, and SQL Editor.
-- Incremental, transactional, idempotent, non-destructive, DEV & PROD compatible.
-- IMPORTANT: Execute manually in DEV first, verify, then execute in PROD.

BEGIN;

-- Ensure schema_migrations exists (created in 001; safe no-op if already present)
CREATE TABLE IF NOT EXISTS public.schema_migrations (
  version TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  checksum TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1. Global configurable cleaning task template (managed exclusively by ADMIN)
CREATE TABLE IF NOT EXISTS public.cleaning_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  position INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_cleaning_tasks_name_not_empty CHECK (
    char_length(btrim(name)) > 0 AND char_length(name) <= 120
  ),
  CONSTRAINT chk_cleaning_tasks_position_positive CHECK (position > 0)
);

CREATE INDEX IF NOT EXISTS idx_cleaning_tasks_position
  ON public.cleaning_tasks (position ASC, created_at ASC);

-- 2. Per-room cleaning cycles with independent JSONB checklist snapshots
CREATE TABLE IF NOT EXISTS public.room_cleaning (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id TEXT NOT NULL REFERENCES public.rooms(id) ON DELETE RESTRICT,
  checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  completed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  cancelled_at TIMESTAMPTZ,
  CONSTRAINT chk_room_cleaning_checklist_array CHECK (jsonb_typeof(checklist) = 'array'),
  CONSTRAINT chk_room_cleaning_terminal_exclusive CHECK (
    NOT (completed_at IS NOT NULL AND cancelled_at IS NOT NULL)
  )
);

-- Enforce at most ONE active cleaning cycle per room
CREATE UNIQUE INDEX IF NOT EXISTS uq_room_cleaning_active_per_room
  ON public.room_cleaning (room_id)
  WHERE completed_at IS NULL AND cancelled_at IS NULL;

-- Fast lookup for room cleaning history
CREATE INDEX IF NOT EXISTS idx_room_cleaning_room_started
  ON public.room_cleaning (room_id, started_at DESC);

-- 3. RLS & direct client-role privilege hardening (matches 003_rls_and_grants_hardening.sql)
ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cleaning_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_cleaning ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.schema_migrations FROM anon;
    REVOKE ALL ON TABLE public.cleaning_tasks FROM anon;
    REVOKE ALL ON TABLE public.room_cleaning FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.schema_migrations FROM authenticated;
    REVOKE ALL ON TABLE public.cleaning_tasks FROM authenticated;
    REVOKE ALL ON TABLE public.room_cleaning FROM authenticated;
  END IF;
END $$;

-- 4. One-time initial template seed (will NOT restore tasks deleted by ADMIN on re-run)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.schema_migrations WHERE version = '20261223220000_cleaning_checklist'
  ) THEN
    IF NOT EXISTS (SELECT 1 FROM public.cleaning_tasks) THEN
      INSERT INTO public.cleaning_tasks (name, position) VALUES
        ('Retirar sábanas y toallas', 1),
        ('Tender cama con ropa limpia', 2),
        ('Limpiar baño y regadera', 3),
        ('Aspirar y trapear piso', 4),
        ('Reponer amenidades', 5),
        ('Vaciar basura', 6),
        ('Revisar TV, clima y luces', 7),
        ('Ventilar y aromatizar', 8);
    END IF;

    -- Manual-only sentinel (lives in supabase/migrations/, outside server/migrations/).
    -- Do NOT copy into server/migrations/ without aligning version ('20261223220000')
    -- and checksum (file SHA-256) with server/src/db/migrate.ts.
    INSERT INTO public.schema_migrations (version, name, checksum)
    VALUES ('20261223220000_cleaning_checklist', 'cleaning_checklist', 'manual-v1')
    ON CONFLICT (version) DO NOTHING;
  END IF;
END $$;

-- 5. Initialize active cleaning cycles for any rooms already in 'POR ASEAR' without an active cycle
INSERT INTO public.room_cleaning (room_id, checklist, started_at)
SELECT
  r.id,
  COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', ct.id::text,
          'name', ct.name,
          'position', ct.position,
          'completed', false,
          'completedAt', NULL,
          'completedBy', NULL
        )
        ORDER BY ct.position ASC, ct.created_at ASC
      )
      FROM public.cleaning_tasks ct
    ),
    '[]'::jsonb
  ),
  now()
FROM public.rooms r
WHERE r.status = 'POR ASEAR'
  AND NOT EXISTS (
    SELECT 1
    FROM public.room_cleaning rc
    WHERE rc.room_id = r.id
      AND rc.completed_at IS NULL
      AND rc.cancelled_at IS NULL
  );

COMMIT;
