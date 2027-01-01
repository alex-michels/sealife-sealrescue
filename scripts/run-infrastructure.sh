#!/usr/bin/env bash
# The two privileged manual workflows share one SSH policy. Application credentials never reach this job.
set -euo pipefail
[[ "$GITHUB_REF" == refs/heads/main && "${OPS_ENV:-}" == infrastructure ]]
[[ "$OPS_HOST" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]{0,252}$ && "$OPS_USER" =~ ^[a-z_][a-z0-9_-]{0,29}$ ]]
[[ "$OPS_USER" != deploy && "$OPS_USER" != deploy-sealife && "$OPS_USER" != deploy-qa && "$OPS_USER" != root ]]
[[ -n "$OPS_KEY" && -n "$OPS_KNOWN_HOSTS" ]]
extra=()
case "${1:-}:${OPS_PROFILE:-}" in
  configure:app) play=site.yml; extra=(--tags app) ;;
  configure:full) play=site.yml ;;
  shutdown:) play=shutdown.yml ;;
  *) exit 2 ;;
esac
umask 077
private=$(mktemp -d "$RUNNER_TEMP/sea-ops-XXXXXXXX")
trap 'rm -f -- "$private/key" "$private/hosts" "$private/inventory.ini"; rmdir -- "$private"' EXIT
printf '%s\n' "$OPS_KEY" > "$private/key"
printf '%s\n' "$OPS_KNOWN_HOSTS" > "$private/hosts"
if [[ "${1:-}" == configure ]]; then
  public=$(ssh-keygen -y -P '' -f "$private/key" | cut -d ' ' -f 2)
  [[ -n "$public" ]]
  for candidate in "${RELEASE_PUBLIC_KEY:-}" "${QA_RELEASE_PUBLIC_KEY:-}"; do
    if [[ -n "$candidate" ]]; then
      [[ "$candidate" != *"$public"* && "$candidate" != *$'\n'* && "$candidate" != *$'\r'* ]]
      printf '%s\n' "$candidate" | ssh-keygen -l -f /dev/stdin >/dev/null
    fi
  done
fi
unset OPS_KEY OPS_KNOWN_HOSTS
ssh-keygen -F "$OPS_HOST" -f "$private/hosts" >/dev/null
printf '[sealife]\nnode ansible_host=%s ansible_user=%s\n' "$OPS_HOST" "$OPS_USER" > "$private/inventory.ini"
export ANSIBLE_HOST_KEY_CHECKING=True
export ANSIBLE_SSH_ARGS="-F /dev/null -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$private/hosts -o GlobalKnownHostsFile=/dev/null -o IdentitiesOnly=yes -o BatchMode=yes"
cd infra/ansible
ansible-playbook "$play" -i "$private/inventory.ini" --private-key "$private/key" "${extra[@]}"
