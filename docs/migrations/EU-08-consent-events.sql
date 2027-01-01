-- EU-08. Payload collection without timestamps, document locks, references or visitor IDs.
BEGIN;
CREATE TABLE IF NOT EXISTS public.consent_events (
  id serial PRIMARY KEY,
  day varchar NOT NULL,
  site varchar NOT NULL,
  language varchar NOT NULL,
  purpose varchar NOT NULL,
  decision varchar NOT NULL,
  method varchar NOT NULL,
  revision numeric NOT NULL
);
CREATE INDEX IF NOT EXISTS consent_events_day_idx ON public.consent_events USING btree(day);
COMMIT;
