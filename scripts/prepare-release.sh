#!/usr/bin/env bash
# Package the same server exercised by Test, with a read-only schema preflight.
set -euo pipefail

dir="${1:?missing standalone directory}"
test -f "$dir/server.js"
test -f "$dir/.next/BUILD_ID"
settings=$(find "$dir" -iname '.env*' -print -quit)
if [[ -n "$settings" ]]; then
  echo 'Unexpected environment file in standalone output' >&2
  exit 1
fi
mkdir "$dir/.release"
cp scripts/runtime-settings.mjs scripts/release-schema.mjs scripts/release.mjs scripts/deploy-smoke.mjs "$dir/.release/"
node scripts/release-schema.mjs --write-reference "$dir/.release/schema.json"
(
  cd "$dir"
  node --input-type=module -e "import pg from 'pg'; if (!pg.Client) process.exit(1)"
  node .release/release.mjs --schema-only
)
if [[ "${CHECK_RESTORE:-}" == 1 ]]; then
  node scripts/check-standalone.mjs "$dir"
  (
    cd "$dir"
    DATABASE_URI=postgres://postgres:postgres@localhost:5432/release_check node .release/release.mjs --schema-only
  )
fi
