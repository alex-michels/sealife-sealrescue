#!/usr/bin/env bash
# Called only by the manual deploy job on a hosted runner. No DB secret on this path.
set -euo pipefail

[[ "$GITHUB_REF" == refs/heads/main && "$APPROVED_ENV" == "$TARGET" ]] || exit 2
[[ "$GITHUB_SHA" =~ ^[0-9a-f]{40}$ && "$APPROVED_SHA" == "$GITHUB_SHA" ]] || exit 2
[[ "$GITHUB_RUN_ID" =~ ^[1-9][0-9]*$ && "$GITHUB_RUN_ATTEMPT" =~ ^[1-9][0-9]*$ ]] || exit 2
[[ "$HOST" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]{0,252}$ ]] || exit 2
[[ -n "$KNOWN_HOSTS" && -n "$DEPLOY_KEY" ]] || exit 2
mode=strict
case "$TARGET:$BOOTSTRAP" in
  qa:true|qa:false)
    root=/opt/sealife-qa
    user=deploy-qa
    if [[ "$BOOTSTRAP" == true ]]; then mode=bootstrap; fi
    ;;
  production:false)
    root=/opt/sealife
    user=deploy-sealife
    ;;
  *) exit 2 ;;
esac
id="$GITHUB_SHA-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
dest="$root/releases/$id"
umask 077
private=$(mktemp -d "$RUNNER_TEMP/sea-ssh-XXXXXXXX")
trap 'rm -f -- "$private/key" "$private/hosts"; rmdir -- "$private"' EXIT
printf '%s\n' "$DEPLOY_KEY" > "$private/key"
printf '%s\n' "$KNOWN_HOSTS" > "$private/hosts"
unset DEPLOY_KEY KNOWN_HOSTS
ssh-keygen -F "$HOST" -f "$private/hosts" >/dev/null
options=(-F /dev/null -i "$private/key" -o BatchMode=yes -o IdentitiesOnly=yes
  -o StrictHostKeyChecking=yes -o "UserKnownHostsFile=$private/hosts" -o GlobalKnownHostsFile=/dev/null
  -o ConnectTimeout=15 -o ServerAliveInterval=30)
# Create a fresh directory, never rsync over a previous attempt or over shared uploads.
ssh "${options[@]}" "$user@$HOST" \
   "set -eu; test \"\$(realpath -e '$root/releases')\" = '$root/releases'; mkdir -m 750 -- '$dest'"
ssh "${options[@]}" "$user@$HOST" \
   "set -eu; cd '$dest'; tar --no-same-owner -xzf -; flock -n '$root/.release.lock' /usr/bin/node .release/release.mjs '$TARGET' '$id' '$mode'" \
   < "$RUNNER_TEMP/incoming/release.tgz"
