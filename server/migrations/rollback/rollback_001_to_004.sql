-- Rollback script for migrations 001 through 004 (reverse order)
-- Preserves all existing application data in rooms, users, user_schedules, tickets,
-- active_sessions, extra_items, and room_logs.

BEGIN;

DROP SEQUENCE IF EXISTS public.ticket_folio_seq;

DROP INDEX IF EXISTS public.idx_room_logs_folio;
DROP INDEX IF EXISTS public.idx_room_logs_room_at;
DROP INDEX IF EXISTS public.idx_extra_items_folio_at;
DROP INDEX IF EXISTS public.idx_tickets_room_created_at;
DROP INDEX IF EXISTS public.idx_tickets_created_at_desc;

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS chk_users_role_valid;
ALTER TABLE public.user_schedules DROP CONSTRAINT IF EXISTS chk_user_schedules_day_range;
ALTER TABLE public.extra_items DROP CONSTRAINT IF EXISTS chk_extra_items_valid;
ALTER TABLE public.active_sessions DROP CONSTRAINT IF EXISTS chk_active_sessions_financial_valid;
ALTER TABLE public.tickets DROP CONSTRAINT IF EXISTS chk_tickets_entry_type;
ALTER TABLE public.tickets DROP CONSTRAINT IF EXISTS chk_tickets_financial_valid;
ALTER TABLE public.rooms DROP CONSTRAINT IF EXISTS chk_rooms_cost_non_negative;

DROP INDEX IF EXISTS public.uq_rooms_number;
DROP INDEX IF EXISTS public.uq_user_schedules_user_day;
DROP INDEX IF EXISTS public.uq_users_username_lower;
DROP INDEX IF EXISTS public.uq_active_sessions_room_id;

DROP TABLE IF EXISTS public.idempotency_keys;
DROP TABLE IF EXISTS public.user_sessions;
DROP TABLE IF EXISTS public.schema_migrations;

COMMIT;
