-- M4-T07. Review first. Use a dedicated schema owner without login.
-- Minimum input privileges: SELECT on the status and timestamp columns below.
-- Apply in one transaction. The monitor itself can only read the aggregate view.
CREATE SCHEMA IF NOT EXISTS sealife_monitor;
REVOKE ALL ON SCHEMA sealife_monitor FROM PUBLIC;

CREATE OR REPLACE VIEW sealife_monitor.health WITH (security_barrier=true) AS
SELECT jsonb_build_object(
  'waiting', (SELECT count(*) FROM public.agent_proposals WHERE status='pending'),
  'overdue', (SELECT count(*) FROM public.agent_proposals
              WHERE status='pending' AND created_at < statement_timestamp() - interval '48 hours'),
  'reports', (SELECT count(*) FROM public.user_submissions
              WHERE submission_type='report' AND status='pending'
                AND created_at < statement_timestamp() - interval '24 hours'),
  'running', (SELECT count(*) FROM public.agent_runs WHERE status='running'),
  'stuck', (SELECT count(*) FROM public.agent_runs
            WHERE status='running' AND coalesce(started_at,created_at) < statement_timestamp() - interval '1 hour'),
  'failed', (SELECT count(*) FROM public.agent_runs
             WHERE status='failed' AND coalesce(finished_at,updated_at,created_at) >= statement_timestamp() - interval '1 hour')
) AS snapshot;
REVOKE ALL ON sealife_monitor.health FROM PUBLIC;

-- After review and creation of a dedicated login:
-- GRANT USAGE ON SCHEMA sealife_monitor TO monitor_reader;
-- GRANT SELECT ON sealife_monitor.health TO monitor_reader;
