-- EU-11. Localized text attribution, independent of emergency field verification.
-- Check backup and rehearse against a copy first. Existing values remain unverified.
BEGIN;
SET LOCAL search_path = pg_catalog, public;

ALTER TYPE public.enum__rescue_centers_v_version_field_checks_field ADD VALUE IF NOT EXISTS 'description' AFTER 'serviceArea';
ALTER TYPE public.enum_rescue_centers_field_checks_field ADD VALUE IF NOT EXISTS 'description' AFTER 'serviceArea';

ALTER TABLE public._rescue_centers_v_locales
  ADD COLUMN IF NOT EXISTS version_provenance_ai_assisted boolean,
  ADD COLUMN IF NOT EXISTS version_provenance_ai_checked boolean,
  ADD COLUMN IF NOT EXISTS version_provenance_ai_translated boolean,
  ADD COLUMN IF NOT EXISTS version_provenance_human_reviewed boolean,
  ADD COLUMN IF NOT EXISTS version_provenance_reviewed_at timestamp(3) with time zone,
  ADD COLUMN IF NOT EXISTS version_provenance_reviewed_by_id integer;

ALTER TABLE public.rescue_centers_locales
  ADD COLUMN IF NOT EXISTS provenance_ai_assisted boolean,
  ADD COLUMN IF NOT EXISTS provenance_ai_checked boolean,
  ADD COLUMN IF NOT EXISTS provenance_ai_translated boolean,
  ADD COLUMN IF NOT EXISTS provenance_human_reviewed boolean,
  ADD COLUMN IF NOT EXISTS provenance_reviewed_at timestamp(3) with time zone,
  ADD COLUMN IF NOT EXISTS provenance_reviewed_by_id integer;

DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public._rescue_centers_v_locales'::regclass
                 AND conname = '_rescue_centers_v_locales_version_provenance_review_c7eda11f_fk') THEN
    ALTER TABLE public._rescue_centers_v_locales ADD CONSTRAINT _rescue_centers_v_locales_version_provenance_review_c7eda11f_fk
      FOREIGN KEY (version_provenance_reviewed_by_id) REFERENCES public.users(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.rescue_centers_locales'::regclass
                 AND conname = 'rescue_centers_locales_provenance_reviewed_by_id_users_id_fk') THEN
    ALTER TABLE public.rescue_centers_locales ADD CONSTRAINT rescue_centers_locales_provenance_reviewed_by_id_users_id_fk
      FOREIGN KEY (provenance_reviewed_by_id) REFERENCES public.users(id) ON DELETE SET NULL;
  END IF;
END;
$migration$;

CREATE INDEX IF NOT EXISTS _rescue_centers_v_version_provenance_version_provenance__idx ON public._rescue_centers_v_locales USING btree (version_provenance_reviewed_by_id, _locale);
CREATE INDEX IF NOT EXISTS rescue_centers_provenance_provenance_reviewed_by_idx ON public.rescue_centers_locales USING btree (provenance_reviewed_by_id, _locale);

COMMIT;
