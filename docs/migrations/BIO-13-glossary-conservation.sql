-- BIO-13: additive upgrade of a pre-existing Payload glossary when schema push is disabled.
-- No seed, changes to notes or publication. Re-applying after schema push is safe.
-- psql "$DATABASE_URI" --set ON_ERROR_STOP=1 --single-transaction --file docs/migrations/BIO-13-glossary-conservation.sql
SET LOCAL lock_timeout = '5s';
DO $migration$
BEGIN
  IF to_regtype('enum_glossary_conservation_status') IS NULL THEN
    CREATE TYPE enum_glossary_conservation_status AS ENUM ('LC', 'NT', 'VU', 'EN', 'CR', 'DD');
  END IF;
  IF to_regtype('enum_glossary_conservation_assessment_scope') IS NULL THEN
    CREATE TYPE enum_glossary_conservation_assessment_scope
      AS ENUM ('species', 'subspecies', 'subpopulation', 'regional');
  END IF;
  IF to_regtype('enum_glossary_conservation_assessment_listing_system') IS NULL THEN
    CREATE TYPE enum_glossary_conservation_assessment_listing_system
      AS ENUM ('iucn', 'helcom', 'national', 'esa');
  END IF;
END
$migration$;

ALTER TABLE glossary
  ADD COLUMN IF NOT EXISTS conservation_status enum_glossary_conservation_status,
  ADD COLUMN IF NOT EXISTS conservation_assessment_scope enum_glossary_conservation_assessment_scope,
  ADD COLUMN IF NOT EXISTS conservation_assessment_assessed_entity varchar,
  ADD COLUMN IF NOT EXISTS conservation_assessment_assessment_year numeric,
  ADD COLUMN IF NOT EXISTS conservation_assessment_source_url varchar,
  ADD COLUMN IF NOT EXISTS conservation_assessment_listing_system enum_glossary_conservation_assessment_listing_system;
