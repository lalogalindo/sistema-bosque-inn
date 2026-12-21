-- Migration 004: Collision-free folio sequence
-- Guarantees unique ticket folios even under concurrent multi-terminal issuance.

BEGIN;

CREATE SEQUENCE IF NOT EXISTS public.ticket_folio_seq START WITH 1000 INCREMENT BY 1;

COMMIT;
