-- M2-T01 / M2-T15 / BIO-15. Apply after M2-T16 with psql -1 -v ON_ERROR_STOP=1.
-- Additive only. Existing contacts, histories and editorial decisions remain unchanged.
-- No field gets a verification stamp and no CMS text is written by this migration.

DO $migration$
BEGIN
    IF to_regtype('public.enum__rescue_centers_v_version_field_checks_field') IS NULL THEN
        CREATE TYPE public.enum__rescue_centers_v_version_field_checks_field AS ENUM ('phone', 'emergencyPhone', 'website', 'address', 'location', 'operatingHours', 'serviceArea', 'dispatchOnly', 'operatorType', 'email', 'socialLinks');
    END IF;
    IF to_regtype('public.enum__rescue_centers_v_version_field_checks_scope') IS NULL THEN
        CREATE TYPE public.enum__rescue_centers_v_version_field_checks_scope AS ENUM ('shared', 'en', 'ru');
    END IF;
    IF to_regtype('public.enum__rescue_centers_v_version_operator_type') IS NULL THEN
        CREATE TYPE public.enum__rescue_centers_v_version_operator_type AS ENUM ('unknown', 'government', 'ngo', 'other');
    END IF;
    IF to_regtype('public.enum__rescue_centers_v_version_website_status') IS NULL THEN
        CREATE TYPE public.enum__rescue_centers_v_version_website_status AS ENUM ('unknown', 'working', 'broken');
    END IF;
    IF to_regtype('public.enum_rescue_centers_field_checks_field') IS NULL THEN
        CREATE TYPE public.enum_rescue_centers_field_checks_field AS ENUM ('phone', 'emergencyPhone', 'website', 'address', 'location', 'operatingHours', 'serviceArea', 'dispatchOnly', 'operatorType', 'email', 'socialLinks');
    END IF;
    IF to_regtype('public.enum_rescue_centers_field_checks_scope') IS NULL THEN
        CREATE TYPE public.enum_rescue_centers_field_checks_scope AS ENUM ('shared', 'en', 'ru');
    END IF;
    IF to_regtype('public.enum_rescue_centers_operator_type') IS NULL THEN
        CREATE TYPE public.enum_rescue_centers_operator_type AS ENUM ('unknown', 'government', 'ngo', 'other');
    END IF;
    IF to_regtype('public.enum_rescue_centers_website_status') IS NULL THEN
        CREATE TYPE public.enum_rescue_centers_website_status AS ENUM ('unknown', 'working', 'broken');
    END IF;
END
$migration$;

ALTER TABLE public._rescue_centers_v
    ADD COLUMN IF NOT EXISTS version_website_status public.enum__rescue_centers_v_version_website_status DEFAULT 'unknown'::public.enum__rescue_centers_v_version_website_status,
    ADD COLUMN IF NOT EXISTS version_emergency_phone character varying,
    ADD COLUMN IF NOT EXISTS version_dispatch_only boolean,
    ADD COLUMN IF NOT EXISTS version_operator_type public.enum__rescue_centers_v_version_operator_type DEFAULT 'unknown'::public.enum__rescue_centers_v_version_operator_type;

ALTER TABLE public._rescue_centers_v_locales
    ADD COLUMN IF NOT EXISTS version_operating_hours character varying,
    ADD COLUMN IF NOT EXISTS version_service_area character varying;

CREATE TABLE IF NOT EXISTS public._rescue_centers_v_version_field_checks (
    _order integer NOT NULL,
    _parent_id integer NOT NULL,
    id serial NOT NULL,
    field public.enum__rescue_centers_v_version_field_checks_field,
    scope public.enum__rescue_centers_v_version_field_checks_scope DEFAULT 'shared'::public.enum__rescue_centers_v_version_field_checks_scope,
    source_id integer,
    checked_at timestamp(3) with time zone,
    confidence numeric,
    fingerprint character varying,
    _uuid character varying,
    CONSTRAINT _rescue_centers_v_version_field_checks_pkey PRIMARY KEY (id),
    CONSTRAINT _rescue_centers_v_version_field_checks_parent_id_fk FOREIGN KEY (_parent_id) REFERENCES public._rescue_centers_v(id) ON DELETE CASCADE,
    CONSTRAINT _rescue_centers_v_version_field_checks_source_id_sources_id_fk FOREIGN KEY (source_id) REFERENCES public.sources(id) ON DELETE SET NULL
);

ALTER TABLE public.rescue_centers
    ADD COLUMN IF NOT EXISTS website_status public.enum_rescue_centers_website_status DEFAULT 'unknown'::public.enum_rescue_centers_website_status,
    ADD COLUMN IF NOT EXISTS emergency_phone character varying,
    ADD COLUMN IF NOT EXISTS dispatch_only boolean,
    ADD COLUMN IF NOT EXISTS operator_type public.enum_rescue_centers_operator_type DEFAULT 'unknown'::public.enum_rescue_centers_operator_type;

CREATE TABLE IF NOT EXISTS public.rescue_centers_field_checks (
    _order integer NOT NULL,
    _parent_id integer NOT NULL,
    id character varying NOT NULL,
    field public.enum_rescue_centers_field_checks_field,
    scope public.enum_rescue_centers_field_checks_scope DEFAULT 'shared'::public.enum_rescue_centers_field_checks_scope,
    source_id integer,
    checked_at timestamp(3) with time zone,
    confidence numeric,
    fingerprint character varying,
    CONSTRAINT rescue_centers_field_checks_pkey PRIMARY KEY (id),
    CONSTRAINT rescue_centers_field_checks_parent_id_fk FOREIGN KEY (_parent_id) REFERENCES public.rescue_centers(id) ON DELETE CASCADE,
    CONSTRAINT rescue_centers_field_checks_source_id_sources_id_fk FOREIGN KEY (source_id) REFERENCES public.sources(id) ON DELETE SET NULL
);

ALTER TABLE public.rescue_centers_locales
    ADD COLUMN IF NOT EXISTS operating_hours character varying,
    ADD COLUMN IF NOT EXISTS service_area character varying;

CREATE TABLE IF NOT EXISTS public.rescue_guidance (
    id serial NOT NULL,
    updated_at timestamp(3) with time zone,
    created_at timestamp(3) with time zone,
    CONSTRAINT rescue_guidance_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.rescue_guidance_locales (
    rescue_headline character varying,
    rescue_normal character varying,
    rescue_do_title character varying,
    rescue_step1 character varying,
    rescue_step2 character varying,
    rescue_step3 character varying,
    rescue_step4 character varying,
    rescue_distance character varying,
    rescue_never_title character varying,
    rescue_never1 character varying,
    rescue_never2 character varying,
    rescue_never3 character varying,
    rescue_never4 character varying,
    rescue_bite character varying,
    rescue_signs_title character varying,
    rescue_sign1 character varying,
    rescue_sign2 character varying,
    rescue_sign3 character varying,
    rescue_sign4 character varying,
    rescue_sign5 character varying,
    rescue_sign6 character varying,
    rescue_sign7 character varying,
    rescue_cta character varying,
    quest_cta character varying,
    beach_question character varying,
    beach_wrong_answer character varying,
    beach_wrong_feedback character varying,
    beach_right_answer character varying,
    beach_right_feedback character varying,
    pup_question character varying,
    pup_wrong_answer character varying,
    pup_wrong_feedback character varying,
    pup_right_answer character varying,
    pup_right_feedback character varying,
    rest_question character varying,
    rest_wrong_answer character varying,
    rest_wrong_feedback character varying,
    rest_right_answer character varying,
    rest_right_feedback character varying,
    injury_question character varying,
    injury_wrong_answer character varying,
    injury_wrong_feedback character varying,
    injury_right_answer character varying,
    injury_right_feedback character varying,
    waiting_question character varying,
    waiting_wrong_answer character varying,
    waiting_wrong_feedback character varying,
    waiting_right_answer character varying,
    waiting_right_feedback character varying,
    quest_next character varying,
    quest_show_result character varying,
    quest_result character varying,
    quest_summary character varying,
    quest_restart character varying,
    id serial NOT NULL,
    _locale public._locales NOT NULL,
    _parent_id integer NOT NULL,
    CONSTRAINT rescue_guidance_locales_pkey PRIMARY KEY (id),
    CONSTRAINT rescue_guidance_locales_parent_id_fk FOREIGN KEY (_parent_id) REFERENCES public.rescue_guidance(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS _rescue_centers_v_version_field_checks_order_idx ON public._rescue_centers_v_version_field_checks USING btree (_order);
CREATE INDEX IF NOT EXISTS _rescue_centers_v_version_field_checks_parent_id_idx ON public._rescue_centers_v_version_field_checks USING btree (_parent_id);
CREATE INDEX IF NOT EXISTS _rescue_centers_v_version_field_checks_source_idx ON public._rescue_centers_v_version_field_checks USING btree (source_id);
CREATE INDEX IF NOT EXISTS rescue_centers_field_checks_order_idx ON public.rescue_centers_field_checks USING btree (_order);
CREATE INDEX IF NOT EXISTS rescue_centers_field_checks_parent_id_idx ON public.rescue_centers_field_checks USING btree (_parent_id);
CREATE INDEX IF NOT EXISTS rescue_centers_field_checks_source_idx ON public.rescue_centers_field_checks USING btree (source_id);
CREATE UNIQUE INDEX IF NOT EXISTS rescue_guidance_locales_locale_parent_id_unique ON public.rescue_guidance_locales USING btree (_locale, _parent_id);
CREATE INDEX IF NOT EXISTS rescue_guidance_locales_parent_id_idx ON public.rescue_guidance_locales USING btree (_parent_id);
