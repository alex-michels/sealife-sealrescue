-- M3-T04. Review and rehearse on a copy of the pre-change schema before rollout.
-- Existing rows have a NULL slot. Reports are append-only in Payload.
BEGIN;
ALTER TYPE public.enum_agent_runs_agent_name ADD VALUE IF NOT EXISTS 'compliance';
ALTER TABLE public.agent_runs ADD COLUMN IF NOT EXISTS compliance_window varchar;
CREATE UNIQUE INDEX IF NOT EXISTS agent_runs_compliance_window_idx
  ON public.agent_runs USING btree (compliance_window);
COMMIT;
