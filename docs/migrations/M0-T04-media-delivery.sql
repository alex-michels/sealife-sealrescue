-- M0-T04. Rehearse on an isolated copy before production, after confirming a backup.
-- No data backfill. NULL keeps legacy and local uploads on the original delivery path.
BEGIN;
ALTER TABLE public.media ADD COLUMN IF NOT EXISTS delivery_key character varying;
COMMIT;
