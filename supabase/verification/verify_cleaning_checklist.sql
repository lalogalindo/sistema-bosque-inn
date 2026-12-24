-- Verification script (READ-ONLY) for 20261223220000_cleaning_checklist.sql
-- Safe to run in Supabase SQL Editor on DEV and PROD after applying the migration.

-- 1. Confirm tables exist and RLS is enabled
SELECT
  schemaname,
  tablename,
  rowsecurity AS rls_enabled
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('cleaning_tasks', 'room_cleaning', 'schema_migrations')
ORDER BY tablename;

-- 2. Confirm constraints on cleaning_tasks and room_cleaning
SELECT
  conrelid::regclass AS table_name,
  conname AS constraint_name,
  contype AS constraint_type,
  pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid IN ('public.cleaning_tasks'::regclass, 'public.room_cleaning'::regclass)
ORDER BY table_name, conname;

-- 3. Confirm indexes (including partial unique index uq_room_cleaning_active_per_room)
SELECT
  tablename,
  indexname,
  indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('cleaning_tasks', 'room_cleaning')
ORDER BY tablename, indexname;

-- 4. Confirm direct privileges for anon/authenticated are revoked
SELECT
  table_name,
  grantee,
  privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name IN ('cleaning_tasks', 'room_cleaning', 'schema_migrations')
  AND grantee IN ('anon', 'authenticated');

-- 5. Confirm migration sentinel was recorded
SELECT version, name, checksum, applied_at
FROM public.schema_migrations
WHERE version = '20261223220000_cleaning_checklist';

-- 6. Inspect current cleaning template tasks
SELECT id, position, name, created_at, updated_at
FROM public.cleaning_tasks
ORDER BY position ASC;

-- 7. Confirm every room currently in 'POR ASEAR' has exactly one active cycle
SELECT
  r.id AS room_id,
  r.number AS room_number,
  r.status,
  COUNT(rc.id) AS active_cycles,
  COALESCE(jsonb_array_length(MAX(rc.checklist::text)::jsonb), 0) AS checklist_items
FROM public.rooms r
LEFT JOIN public.room_cleaning rc
  ON rc.room_id = r.id
  AND rc.completed_at IS NULL
  AND rc.cancelled_at IS NULL
WHERE r.status = 'POR ASEAR'
GROUP BY r.id, r.number, r.status
ORDER BY r.number ASC;

-- 8. Anomaly check: empty checklists (expected: 0 rows)
SELECT
  rc.id AS cycle_id,
  rc.room_id,
  rc.started_at,
  rc.completed_at,
  rc.cancelled_at,
  jsonb_array_length(rc.checklist) AS checklist_items
FROM public.room_cleaning rc
WHERE jsonb_array_length(rc.checklist) = 0
ORDER BY rc.started_at DESC;

-- 9. Anomaly check: 'POR ASEAR' rooms without an active cleaning cycle (expected: 0 rows)
SELECT
  r.id AS room_id,
  r.number AS room_number,
  r.status
FROM public.rooms r
WHERE r.status = 'POR ASEAR'
  AND NOT EXISTS (
    SELECT 1
    FROM public.room_cleaning rc
    WHERE rc.room_id = r.id
      AND rc.completed_at IS NULL
      AND rc.cancelled_at IS NULL
  )
ORDER BY r.number ASC;

-- 10. Anomaly check: duplicate active cleaning cycles per room (expected: 0 rows)
SELECT
  rc.room_id,
  COUNT(*) AS active_cycles
FROM public.room_cleaning rc
WHERE rc.completed_at IS NULL
  AND rc.cancelled_at IS NULL
GROUP BY rc.room_id
HAVING COUNT(*) > 1
ORDER BY rc.room_id ASC;

-- 11. Anomaly check: active cleaning cycles on rooms NOT in 'POR ASEAR' (expected: 0 rows)
SELECT
  rc.id AS cycle_id,
  rc.room_id,
  r.number AS room_number,
  r.status AS room_status,
  rc.started_at
FROM public.room_cleaning rc
JOIN public.rooms r ON r.id = rc.room_id
WHERE rc.completed_at IS NULL
  AND rc.cancelled_at IS NULL
  AND r.status <> 'POR ASEAR'
ORDER BY r.number ASC, rc.started_at DESC;

-- 12. Effective privileges of the current role (note: run with the backend DB role if testing backend access)
SELECT
  current_user AS evaluated_role,
  session_user,
  r.rolsuper,
  r.rolbypassrls,
  t.table_name,
  has_table_privilege(current_user, t.qualified_name, 'SELECT') AS can_select,
  has_table_privilege(current_user, t.qualified_name, 'INSERT') AS can_insert,
  has_table_privilege(current_user, t.qualified_name, 'UPDATE') AS can_update,
  has_table_privilege(current_user, t.qualified_name, 'DELETE') AS can_delete
FROM pg_roles r
CROSS JOIN (
  VALUES
    ('cleaning_tasks', 'public.cleaning_tasks'),
    ('room_cleaning', 'public.room_cleaning'),
    ('schema_migrations', 'public.schema_migrations')
) AS t(table_name, qualified_name)
WHERE r.rolname = current_user
ORDER BY t.table_name;
