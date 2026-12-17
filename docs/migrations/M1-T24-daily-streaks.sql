-- M1-T24. One-time additive migration for existing databases without schema push.
-- Review in staging first. No accounts, answers, content references or IP addresses.
BEGIN;
CREATE TABLE daily_streaks (
  id serial PRIMARY KEY,
  visitor varchar NOT NULL,
  last_day numeric NOT NULL,
  days numeric NOT NULL,
  updated_at timestamptz(3) DEFAULT now() NOT NULL,
  created_at timestamptz(3) DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX daily_streaks_visitor_idx ON daily_streaks (visitor);
CREATE INDEX daily_streaks_last_day_idx ON daily_streaks (last_day);
CREATE INDEX daily_streaks_created_at_idx ON daily_streaks (created_at);
CREATE INDEX daily_streaks_updated_at_idx ON daily_streaks (updated_at);
COMMIT;
