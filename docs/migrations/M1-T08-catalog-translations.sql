-- M1-T08. EN to RU tracking for the catalog. Apply EU-11 first.
-- Check backup and rehearse against a copy first. Existing values remain unverified.
BEGIN;
SET LOCAL search_path = pg_catalog, public;

ALTER TABLE public._games_v
  ADD COLUMN IF NOT EXISTS version_translation_review jsonb,
  ADD COLUMN IF NOT EXISTS version_translation_status character varying;

ALTER TABLE public._games_v_locales
  ADD COLUMN IF NOT EXISTS version_provenance_ai_assisted boolean,
  ADD COLUMN IF NOT EXISTS version_provenance_ai_checked boolean,
  ADD COLUMN IF NOT EXISTS version_provenance_ai_translated boolean,
  ADD COLUMN IF NOT EXISTS version_provenance_human_reviewed boolean,
  ADD COLUMN IF NOT EXISTS version_provenance_reviewed_at timestamp(3) with time zone,
  ADD COLUMN IF NOT EXISTS version_provenance_reviewed_by_id integer;

ALTER TABLE public._quizzes_v
  ADD COLUMN IF NOT EXISTS version_translation_review jsonb,
  ADD COLUMN IF NOT EXISTS version_translation_status character varying;

ALTER TABLE public._rescue_centers_v
  ADD COLUMN IF NOT EXISTS version_translation_review jsonb,
  ADD COLUMN IF NOT EXISTS version_translation_status character varying;

ALTER TABLE public._species_v
  ADD COLUMN IF NOT EXISTS version_translation_review jsonb,
  ADD COLUMN IF NOT EXISTS version_translation_status character varying;

ALTER TABLE public.games
  ADD COLUMN IF NOT EXISTS translation_review jsonb,
  ADD COLUMN IF NOT EXISTS translation_status character varying;

ALTER TABLE public.games_locales
  ADD COLUMN IF NOT EXISTS provenance_ai_assisted boolean,
  ADD COLUMN IF NOT EXISTS provenance_ai_checked boolean,
  ADD COLUMN IF NOT EXISTS provenance_ai_translated boolean,
  ADD COLUMN IF NOT EXISTS provenance_human_reviewed boolean,
  ADD COLUMN IF NOT EXISTS provenance_reviewed_at timestamp(3) with time zone,
  ADD COLUMN IF NOT EXISTS provenance_reviewed_by_id integer;

ALTER TABLE public.quizzes
  ADD COLUMN IF NOT EXISTS translation_review jsonb,
  ADD COLUMN IF NOT EXISTS translation_status character varying;

ALTER TABLE public.rescue_centers
  ADD COLUMN IF NOT EXISTS translation_review jsonb,
  ADD COLUMN IF NOT EXISTS translation_status character varying;

ALTER TABLE public.species
  ADD COLUMN IF NOT EXISTS translation_review jsonb,
  ADD COLUMN IF NOT EXISTS translation_status character varying;

DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public._games_v_locales'::regclass
                 AND conname = '_games_v_locales_version_provenance_reviewed_by_id_users_id_fk') THEN
    ALTER TABLE public._games_v_locales ADD CONSTRAINT _games_v_locales_version_provenance_reviewed_by_id_users_id_fk
      FOREIGN KEY (version_provenance_reviewed_by_id) REFERENCES public.users(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.games_locales'::regclass
                 AND conname = 'games_locales_provenance_reviewed_by_id_users_id_fk') THEN
    ALTER TABLE public.games_locales ADD CONSTRAINT games_locales_provenance_reviewed_by_id_users_id_fk
      FOREIGN KEY (provenance_reviewed_by_id) REFERENCES public.users(id) ON DELETE SET NULL;
  END IF;
END;
$migration$;

CREATE INDEX IF NOT EXISTS _games_v_version_version_translation_status_idx ON public._games_v USING btree (version_translation_status);
CREATE INDEX IF NOT EXISTS _games_v_version_provenance_version_provenance_reviewed__idx ON public._games_v_locales USING btree (version_provenance_reviewed_by_id, _locale);
CREATE INDEX IF NOT EXISTS _quizzes_v_version_version_translation_status_idx ON public._quizzes_v USING btree (version_translation_status);
CREATE INDEX IF NOT EXISTS _rescue_centers_v_version_version_translation_status_idx ON public._rescue_centers_v USING btree (version_translation_status);
CREATE INDEX IF NOT EXISTS _species_v_version_version_translation_status_idx ON public._species_v USING btree (version_translation_status);
CREATE INDEX IF NOT EXISTS games_translation_status_idx ON public.games USING btree (translation_status);
CREATE INDEX IF NOT EXISTS games_provenance_provenance_reviewed_by_idx ON public.games_locales USING btree (provenance_reviewed_by_id, _locale);
CREATE INDEX IF NOT EXISTS quizzes_translation_status_idx ON public.quizzes USING btree (translation_status);
CREATE INDEX IF NOT EXISTS rescue_centers_translation_status_idx ON public.rescue_centers USING btree (translation_status);
CREATE INDEX IF NOT EXISTS species_translation_status_idx ON public.species USING btree (translation_status);

COMMIT;
