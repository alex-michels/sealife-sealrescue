-- M0-T15. A dedicated schema keeps these rows outside Payload's schema push.
-- Apply as the database owner used by the app, or grant the app only USAGE and SELECT/INSERT/UPDATE.
BEGIN;
CREATE SCHEMA IF NOT EXISTS staff_auth;
REVOKE ALL ON SCHEMA staff_auth FROM PUBLIC;
CREATE TABLE IF NOT EXISTS staff_auth.second_factor (
  user_id integer PRIMARY KEY CHECK (user_id > 0),
  key_version text NOT NULL CHECK (length(key_version) = 64),
  last_step integer NOT NULL DEFAULT -1,
  sessions text[] NOT NULL DEFAULT '{}' CHECK (cardinality(sessions) <= 8),
  failures smallint NOT NULL DEFAULT 0 CHECK (failures BETWEEN 0 AND 5),
  failed_at timestamptz
);
REVOKE ALL ON TABLE staff_auth.second_factor FROM PUBLIC;
COMMIT;
