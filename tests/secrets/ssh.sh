#!/usr/bin/env bash
# No network. Ansible is replaced with an argument checker. Both keys are disposable.
set -euo pipefail
umask 077
dir=$(mktemp -d "${TMPDIR:-/tmp}/sealife-ssh-XXXXXXXX")
trap 'rm -f -- "$dir"/{admin,admin.pub,app,app.pub,ansible-playbook,seen}; rmdir -- "$dir"' EXIT
export RUNNER_TEMP="$dir"
export PATH="$dir:$PATH"
ssh-keygen -q -t ed25519 -N '' -f "$dir/admin"
ssh-keygen -q -t ed25519 -N '' -f "$dir/app"
export GITHUB_REF=refs/heads/main
export OPS_ENV=infrastructure OPS_HOST=example.invalid OPS_USER=sealops OPS_PROFILE=app
OPS_KEY=$(cat "$dir/admin")
RELEASE_PUBLIC_KEY=$(cat "$dir/app.pub")
export OPS_KEY RELEASE_PUBLIC_KEY
export OPS_KNOWN_HOSTS="$OPS_HOST $RELEASE_PUBLIC_KEY"
cat > "$dir/ansible-playbook" <<'STUB'
#!/usr/bin/env bash
set -euo pipefail
[[ -z "${OPS_KEY:-}" && -z "${OPS_KNOWN_HOSTS:-}" ]]
[[ "$ANSIBLE_HOST_KEY_CHECKING" == True && "$ANSIBLE_SSH_ARGS" == *StrictHostKeyChecking=yes* ]]
[[ "$2" == '-i' && "$4" == '--private-key' && -s "$3" && -s "$5" ]]
[[ "$(stat -c '%a' "$5")" == 600 ]]
printf '%s %s %s\n' "$1" "${6:-}" "${7:-}" >> "$RUNNER_TEMP/seen"
STUB
chmod 700 "$dir/ansible-playbook"
for bad in 'OPS_USER=deploy' 'OPS_USER=deploy-sealife' 'OPS_USER=root' 'GITHUB_REF=refs/heads/feature' 'OPS_HOST=invalid host' 'OPS_PROFILE=unknown' 'OPS_KNOWN_HOSTS=' "RELEASE_PUBLIC_KEY=$(cat "$dir/admin.pub")"; do
  if env "$bad" bash scripts/run-infrastructure.sh configure; then exit 1; fi
done
[[ ! -e "$dir/seen" ]]
bash scripts/run-infrastructure.sh configure
OPS_PROFILE=full bash scripts/run-infrastructure.sh configure
OPS_PROFILE='' bash scripts/run-infrastructure.sh shutdown
[[ "$(wc -l < "$dir/seen")" == 3 ]]
grep -qFx 'site.yml --tags app' "$dir/seen"
grep -qFx 'site.yml  ' "$dir/seen"
grep -qFx 'shutdown.yml  ' "$dir/seen"
echo 'Verified SSH profiles without a remote connection'
