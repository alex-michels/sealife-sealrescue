#!/usr/bin/env bash
# Keep the server tested by Playwright identical to the release sent to the VPS.
set -euo pipefail

dest="${1:?expected a new artifact directory}"
mkdir "$dest"
cp -a .next/standalone/. "$dest/"
mkdir -p "$dest/.next/static" "$dest/public"
cp -a .next/static/. "$dest/.next/static/"
cp -a public/. "$dest/public/"
test -f "$dest/server.js"
test -f "$dest/.next/BUILD_ID"
if [[ "${VERIFY_RELEASE:-}" == 1 ]]; then
  CHECK_RESTORE=1 bash scripts/prepare-release.sh "$dest"
fi
