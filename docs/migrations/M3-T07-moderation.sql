-- M3-T07. One-time additive migration for existing databases without moderation_events.
-- Review in staging first. No backfill or changes to existing submissions.
BEGIN;

CREATE TYPE enum_moderation_events_action AS ENUM
  ('submitted', 'approved', 'rejected', 'reopened', 'edited', 'deleted');
CREATE TYPE enum_moderation_events_previous_status AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE enum_moderation_events_next_status AS ENUM ('pending', 'approved', 'rejected');

CREATE TABLE moderation_events (
  id serial PRIMARY KEY,
  submission_id numeric NOT NULL,
  actor_id numeric,
  action enum_moderation_events_action NOT NULL,
  previous_status enum_moderation_events_previous_status,
  next_status enum_moderation_events_next_status,
  updated_at timestamptz(3) DEFAULT now() NOT NULL,
  created_at timestamptz(3) DEFAULT now() NOT NULL
);
CREATE INDEX moderation_events_submission_id_idx ON moderation_events (submission_id);
CREATE INDEX moderation_events_created_at_idx ON moderation_events (created_at);
CREATE INDEX moderation_events_updated_at_idx ON moderation_events (updated_at);

COMMIT;
