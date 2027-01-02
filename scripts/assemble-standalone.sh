#!/usr/bin/env bash
# Keep the server tested by Playwright identical to the release sent to the VPS.
set -euo pipefail

dest="${1:?expected a new artifact directory}"
reject_settings() {
  echo 'Unexpected environment file in standalone inputs' >&2
  exit 1
}

# Next can copy .env and .env.production to the root of the standalone server.
# Omit local defaults without touching the build. CI must start from a clean build.
shopt -s dotglob nullglob nocasematch
entries=()
for entry in .next/standalone/*; do
  if [[ "${entry##*/}" == .env* ]]; then
    if [[ "${GITHUB_ACTIONS:-}" == true || "${VERIFY_RELEASE:-}" == 1 ]]; then
      reject_settings
    fi
    continue
  fi
  entries+=("$entry")
done

# Nested settings and public assets have no valid local exception. Finish every
# check before creating the destination, including when a source cannot be read.
nested=$(find .next/standalone -mindepth 2 -iname '.env*' -print -quit)
assets=$(find .next/static public -iname '.env*' -print -quit)
if [[ -n "$nested" || -n "$assets" ]]; then reject_settings; fi
test -f .next/standalone/server.js
test -f .next/standalone/.next/BUILD_ID
mkdir -- "$dest"
cp -a -- "${entries[@]}" "$dest/"
mkdir -p "$dest/.next/static" "$dest/public"
cp -a .next/static/. "$dest/.next/static/"
cp -a public/. "$dest/public/"
test -f "$dest/server.js"
test -f "$dest/.next/BUILD_ID"
if [[ "${VERIFY_RELEASE:-}" == 1 ]]; then
  CHECK_RESTORE=1 bash scripts/prepare-release.sh "$dest"
fi
