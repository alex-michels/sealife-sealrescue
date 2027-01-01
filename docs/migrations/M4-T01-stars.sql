-- M4-T01. Separate bot database in the EU. Review and apply transactionally as its owner.
-- This schema is not part of Payload. The runtime has no access to the application DB.
CREATE SCHEMA IF NOT EXISTS sealife_bot;
REVOKE ALL ON SCHEMA sealife_bot FROM PUBLIC;
CREATE TABLE IF NOT EXISTS sealife_bot.orders (
  ref text PRIMARY KEY CHECK (ref ~ '^[0-9a-f]{32}$'),
  buyer text NOT NULL CHECK (buyer ~ '^[0-9a-f]{64}$'),
  product text NOT NULL CHECK (product ~ '^[a-z0-9-]{1,24}$'),
  lang text NOT NULL CHECK (lang IN ('en','ru')),
  stars integer NOT NULL CHECK (stars BETWEEN 1 AND 10000),
  legal text NOT NULL CHECK (legal ~ '^[0-9a-f]{64}$'),
  edition text NOT NULL CHECK (edition ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  terms_at timestamptz,
  consent_at timestamptz,
  agreement bytea,
  voided_at timestamptz,
  checkout text,
  checkout_at timestamptz,
  paid_at timestamptz,
  payment text UNIQUE,
  receipt bytea,
  delivered_at timestamptz,
  refunded_at timestamptz,
  CHECK ((checkout IS NULL) = (checkout_at IS NULL)),
  CHECK (consent_at IS NULL OR terms_at IS NOT NULL),
  CHECK ((consent_at IS NULL) = (agreement IS NULL)),
  CHECK (voided_at IS NULL OR paid_at IS NULL),
  CHECK (checkout IS NULL OR consent_at IS NOT NULL),
  CHECK (paid_at IS NULL OR checkout IS NOT NULL),
  CHECK ((paid_at IS NULL) = (payment IS NULL)),
  CHECK ((paid_at IS NULL) = (receipt IS NULL)),
  CHECK (delivered_at IS NULL OR paid_at IS NOT NULL),
  CHECK (refunded_at IS NULL OR paid_at IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS sealife_bot_paid_once ON sealife_bot.orders(buyer,product)
 WHERE checkout IS NOT NULL AND refunded_at IS NULL AND voided_at IS NULL;
CREATE INDEX IF NOT EXISTS sealife_bot_pending ON sealife_bot.orders(created_at)
 WHERE checkout IS NULL;
CREATE TABLE IF NOT EXISTS sealife_bot.polling (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  binding text NOT NULL CHECK (binding ~ '^[a-f0-9]{64}$'),
  next_id bigint NOT NULL CHECK (next_id >= 0),
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON ALL TABLES IN SCHEMA sealife_bot FROM PUBLIC;

-- One dedicated worker per bot and database. Expire only abandoned offers via a constrained function.
CREATE OR REPLACE FUNCTION sealife_bot.expire_offers() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  DELETE FROM sealife_bot.orders WHERE checkout IS NULL
    AND created_at < clock_timestamp() - interval '24 hours';
$$;
REVOKE ALL ON FUNCTION sealife_bot.expire_offers() FROM PUBLIC;
-- After account review:
-- GRANT USAGE ON SCHEMA sealife_bot TO bot_worker;
-- GRANT SELECT, INSERT, UPDATE ON sealife_bot.orders, sealife_bot.polling TO bot_worker;
-- GRANT EXECUTE ON FUNCTION sealife_bot.expire_offers() TO bot_worker;
