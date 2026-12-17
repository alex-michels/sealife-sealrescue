-- M3-T05. Review, then run once in the application DB as a dedicated owner:
-- psql --single-transaction --set ON_ERROR_STOP=1 --file M3-T05-owner-digest.sql
-- The owner needs SELECT on the referenced aggregate input columns. A separate
-- worker login gets only the privileges documented at the end of this file.
CREATE SCHEMA owner_digest;
REVOKE ALL ON SCHEMA owner_digest FROM PUBLIC;

CREATE TABLE owner_digest.deliveries (
    report_day date PRIMARY KEY,
    claimed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    confirmed_at timestamptz
);
REVOKE ALL ON owner_digest.deliveries FROM PUBLIC;

-- One MVCC snapshot. Only counts, a rounded amount and a date cross the boundary.
-- Derive both midnights in UTC, independently of the session timezone and DST.
CREATE VIEW owner_digest.previous_day WITH (security_barrier = true) AS
WITH window_end AS (
    SELECT (statement_timestamp() AT TIME ZONE 'UTC')::date AS today
), bounds AS (
    SELECT today - 1 AS report_day,
           (today - 1)::timestamp AT TIME ZONE 'UTC' AS lo,
           today::timestamp AT TIME ZONE 'UTC' AS hi
    FROM window_end
), runs AS (
    SELECT count(*) AS created,
           count(*) FILTER (WHERE status = 'failed') AS failed,
           count(*) FILTER (WHERE status = 'running') AS running,
           count(*) FILTER (WHERE cost IS NULL OR cost < 0 OR cost >= 'Infinity'::numeric) AS unpriced,
           round(coalesce(sum(cost::numeric) FILTER
             (WHERE cost >= 0 AND cost < 'Infinity'::numeric), 0) * 1000000) AS micros
    FROM public.agent_runs, bounds
    WHERE created_at >= lo AND created_at < hi
), proposals AS (
    SELECT count(*) FILTER (WHERE created_at >= lo AND created_at < hi) AS created,
           count(*) FILTER (WHERE status = 'pending') AS waiting,
           count(*) FILTER (WHERE status = 'pending' AND
             proposal_type IN ('center_update', 'new_center')) AS centers,
           count(*) FILTER (WHERE status = 'pending' AND
             proposal_type = 'stale_translation') AS translations
    FROM public.agent_proposals, bounds
    WHERE status = 'pending' OR (created_at >= lo AND created_at < hi)
), moderation AS (
    SELECT count(*) FILTER (WHERE action = 'submitted') AS submitted,
           count(*) FILTER (WHERE action IN ('approved', 'rejected')) AS decisions
    FROM public.moderation_events, bounds
    WHERE created_at >= lo AND created_at < hi
), queue AS (
    SELECT count(*) AS waiting, count(*) FILTER (WHERE submission_type = 'report') AS reports
    FROM public.user_submissions WHERE status = 'pending'
)
SELECT jsonb_build_object(
    'day', to_char(b.report_day, 'YYYY-MM-DD'),
    'runs', r.created, 'failed', r.failed, 'running', r.running,
    'unknownCosts', r.unpriced, 'micros', r.micros,
    'newProposals', p.created, 'proposals', p.waiting, 'centers', p.centers,
    'translations', p.translations, 'submitted', m.submitted, 'decisions', m.decisions,
    'moderation', q.waiting, 'reports', q.reports,
    'state', CASE WHEN d.report_day IS NULL THEN 'new'
                  WHEN d.confirmed_at IS NULL THEN 'pending' ELSE 'sent' END
) AS summary
FROM bounds b
CROSS JOIN runs r CROSS JOIN proposals p CROSS JOIN moderation m CROSS JOIN queue q
LEFT JOIN owner_digest.deliveries d ON d.report_day = b.report_day;
REVOKE ALL ON owner_digest.previous_day FROM PUBLIC;

-- The insert must commit before contacting sendMessage. Never reclaim a timed-out
-- row automatically. The bot may have already sent the message.
CREATE FUNCTION owner_digest.claim(p_day date) RETURNS boolean
LANGUAGE sql VOLATILE STRICT SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
    WITH claimed AS (
        INSERT INTO owner_digest.deliveries (report_day)
        SELECT p_day WHERE p_day = (clock_timestamp() AT TIME ZONE 'UTC')::date - 1
        ON CONFLICT DO NOTHING
        RETURNING report_day
    )
    SELECT EXISTS (SELECT 1 FROM claimed);
$$;

CREATE FUNCTION owner_digest.confirm(p_day date) RETURNS boolean
LANGUAGE sql VOLATILE STRICT SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
    WITH updated AS (
        UPDATE owner_digest.deliveries SET confirmed_at = clock_timestamp()
        WHERE report_day = p_day AND confirmed_at IS NULL
        RETURNING report_day
    )
    SELECT EXISTS (SELECT 1 FROM updated);
$$;
REVOKE ALL ON FUNCTION owner_digest.claim(date), owner_digest.confirm(date) FROM PUBLIC;

-- Example grants after operator review:
-- GRANT USAGE ON SCHEMA owner_digest TO digest_worker;
-- GRANT SELECT ON owner_digest.previous_day TO digest_worker;
-- GRANT EXECUTE ON FUNCTION owner_digest.claim(date), owner_digest.confirm(date) TO digest_worker;
