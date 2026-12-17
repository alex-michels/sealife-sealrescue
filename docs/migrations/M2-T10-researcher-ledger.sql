-- M2-T10. Run as the ledger owner with psql -1 -v ON_ERROR_STOP=1.
-- Use a separate worker login. After installation, grant it only:
-- GRANT USAGE ON SCHEMA researcher_budget TO researcher_worker;
-- GRANT EXECUTE ON FUNCTION researcher_budget.reserve(text, bigint, bigint),
--   researcher_budget.settle(date, text, bigint) TO researcher_worker;
-- No CMS data, API keys, prompts, URLs or raw job names belong in this schema.

CREATE SCHEMA IF NOT EXISTS researcher_budget;
REVOKE ALL ON SCHEMA researcher_budget FROM PUBLIC;

CREATE TABLE IF NOT EXISTS researcher_budget.days (
    day date PRIMARY KEY,
    limit_micros bigint NOT NULL CHECK (limit_micros BETWEEN 1 AND 9007199254740991)
);

CREATE TABLE IF NOT EXISTS researcher_budget.jobs (
    day date NOT NULL REFERENCES researcher_budget.days (day),
    job_key text COLLATE "C" NOT NULL CHECK (job_key ~ '^[0-9a-f]{64}$'),
    reserved_micros bigint NOT NULL CHECK (reserved_micros BETWEEN 1 AND 9007199254740991),
    actual_micros bigint CHECK (actual_micros BETWEEN 0 AND 9007199254740991),
    PRIMARY KEY (day, job_key)
);

REVOKE ALL ON researcher_budget.days, researcher_budget.jobs FROM PUBLIC;

-- Both functions take the same day lock before reading or writing jobs. Each call
-- is a single transaction. No lock is held during external API requests.
CREATE OR REPLACE FUNCTION researcher_budget.reserve(
    p_key text, p_limit bigint, p_reserve bigint
) RETURNS text
LANGUAGE plpgsql VOLATILE STRICT SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $reserve$
DECLARE
    v_day date := (clock_timestamp() AT TIME ZONE 'UTC')::date;
    v_limit bigint;
    v_used numeric;
    v_blocked boolean;
BEGIN
    IF p_key COLLATE "C" !~ '^[0-9a-f]{64}$'
        OR p_limit NOT BETWEEN 1 AND 9007199254740991
        OR p_reserve NOT BETWEEN 1 AND 9007199254740991 THEN
        RAISE EXCEPTION 'Invalid reservation' USING ERRCODE = '22023';
    END IF;

    -- A config change can lower today's cap. Only an operator may raise it.
    INSERT INTO researcher_budget.days AS d (day, limit_micros)
        VALUES (v_day, p_limit)
        ON CONFLICT (day) DO UPDATE
        SET limit_micros = LEAST(d.limit_micros, EXCLUDED.limit_micros)
        RETURNING limit_micros INTO v_limit;

    IF EXISTS (SELECT 1 FROM researcher_budget.jobs WHERE day = v_day AND job_key = p_key) THEN
        RETURN 'duplicate';
    END IF;

    -- SUM(bigint) is exact even across large settlements. Unknown costs hold
    -- their full reservation indefinitely. An overrun blocks the entire day.
    SELECT COALESCE(SUM(COALESCE(actual_micros, reserved_micros)), 0),
           COALESCE(BOOL_OR(actual_micros > reserved_micros), false)
      INTO v_used, v_blocked
      FROM researcher_budget.jobs WHERE day = v_day;
    IF v_blocked OR v_used + p_reserve > v_limit THEN
        RETURN 'exhausted';
    END IF;

    INSERT INTO researcher_budget.jobs (day, job_key, reserved_micros)
        VALUES (v_day, p_key, p_reserve);
    RETURN to_char(v_day, 'YYYY-MM-DD');
END;
$reserve$;

CREATE OR REPLACE FUNCTION researcher_budget.settle(
    p_day date, p_key text, p_actual bigint
) RETURNS text
LANGUAGE plpgsql VOLATILE STRICT SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $settle$
DECLARE
    v_reserved bigint;
    v_actual bigint;
BEGIN
    IF p_actual NOT BETWEEN 0 AND 9007199254740991 THEN
        RAISE EXCEPTION 'Invalid settlement' USING ERRCODE = '22023';
    END IF;

    -- A job may finish after midnight. Charge its original UTC day.
    -- Write a new row version as well as locking it. A concurrent reserve at
    -- REPEATABLE READ must not use a snapshot from before this settlement.
    UPDATE researcher_budget.days SET limit_micros = limit_micros WHERE day = p_day;
    IF NOT FOUND THEN
        RETURN 'missing';
    END IF;
    SELECT reserved_micros, actual_micros INTO v_reserved, v_actual
        FROM researcher_budget.jobs WHERE day = p_day AND job_key = p_key;
    IF NOT FOUND THEN
        RETURN 'missing';
    END IF;
    IF v_actual IS NULL THEN
        UPDATE researcher_budget.jobs SET actual_micros = p_actual
            WHERE day = p_day AND job_key = p_key;
    ELSIF v_actual <> p_actual THEN
        RETURN 'conflict';
    END IF;
    -- Raising here would roll back the debit. The caller reports the error
    -- only after this statement has committed.
    IF p_actual > v_reserved THEN
        RETURN 'overrun';
    END IF;
    RETURN 'settled';
END;
$settle$;

REVOKE ALL ON FUNCTION researcher_budget.reserve(text, bigint, bigint),
    researcher_budget.settle(date, text, bigint) FROM PUBLIC;
