#!/usr/bin/env bash
# GitHub-hosted CI only. No source data and no operator credentials.
set -euo pipefail
[[ "$GITHUB_ACTIONS" == true && "$PG_CONTAINER" =~ ^[0-9a-f]{12,64}$ ]]
[[ "$DATABASE_URI" == 'postgres://postgres:postgres@localhost:5432/sealife_test' ]]
set -o noclobber
docker exec "$PG_CONTAINER" pg_dump -U postgres -d sealife_test --schema-only --no-owner --no-acl > baseline.sql
docker exec "$PG_CONTAINER" createdb -U postgres -T template0 release_check
docker exec -i "$PG_CONTAINER" psql -U postgres -d release_check -X -v ON_ERROR_STOP=1 -q < baseline.sql
