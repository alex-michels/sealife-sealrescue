-- M1-T12. For existing databases without Payload schema push. Apply BEFORE serving votes.
-- psql "$DATABASE_URI" -1 -v ON_ERROR_STOP=1 -f docs/migrations/M1-T12-reactions.sql
-- Inspect invalid rows or duplicates manually. Never discard or silently merge counters.
LOCK TABLE reactions IN SHARE ROW EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM reactions
    WHERE "count" IS NULL OR "count" NOT BETWEEN 0 AND 9007199254740991
       OR "count" <> trunc("count")
  ) THEN
    RAISE EXCEPTION 'Invalid reaction counts. Review legacy rows before migration.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM reactions GROUP BY "key", emoji HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate reaction counters. Review legacy rows before migration.';
  END IF;
END $$;

ALTER TABLE reactions ALTER COLUMN "count" SET NOT NULL;
-- Match the name produced by Payload's compound index for key + emoji.
CREATE UNIQUE INDEX IF NOT EXISTS key_emoji_idx ON reactions ("key", emoji);

-- IF NOT EXISTS alone could mask an incompatible index with the same name.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_index i
    JOIN pg_attribute k ON k.attrelid = i.indrelid AND k.attname = 'key'
    JOIN pg_attribute e ON e.attrelid = i.indrelid AND e.attname = 'emoji'
    WHERE i.indrelid = 'reactions'::regclass AND i.indexrelid = 'key_emoji_idx'::regclass
      AND i.indisunique AND i.indisvalid AND i.indimmediate AND i.indpred IS NULL
      AND i.indnkeyatts = 2 AND i.indkey[0] = k.attnum AND i.indkey[1] = e.attnum
  ) THEN
    RAISE EXCEPTION 'Unexpected key_emoji_idx definition. Check the index before deployment.';
  END IF;
END $$;
