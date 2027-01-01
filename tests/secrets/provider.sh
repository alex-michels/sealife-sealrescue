#!/usr/bin/env bash
# Run only in the isolated CI fixture. No host configuration, network, or shared credentials.
set -euo pipefail
[[ -f /.dockerenv && "${CREDENTIAL_TEST:-}" == synthetic && "$(id -u)" == 0 ]]
[[ ! -e /etc/sealife-qa && ! -e /run/sealife-credentials-sealife-qa && ! -e /usr/local/bin/sops ]]
umask 077
cd /tmp
echo 'e5bec3346a873ae91d871550f3e698c1aad962aff462a080e40f25fde17fef6b  /tools/sops' | sha256sum --check
echo '63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd  /tools/age.tar.gz' | sha256sum --check
tar -xzf /tools/age.tar.gz age/age-keygen
install -m 755 /tools/sops /usr/local/bin/sops
useradd --no-create-home --user-group deploy-qa
base=/etc/sealife-qa/private
state=/run/sealife-credentials-sealife-qa
mkdir -p -m 700 "$base"
mkdir -m 750 "$state"
age/age-keygen -o "$base/age.key" 2>/dev/null
recipient=$(age/age-keygen -y "$base/age.key")
sops encrypt --age "$recipient" --input-type json --output-type json /dev/stdin > "$base/runtime.sops.json" <<'JSON'
{
  "PAYLOAD_SECRET":"isolated-release-config-test-only-00000",
  "DATABASE_URI":"postgres://guest:local@127.0.0.1/qa_test",
  "DEPLOY_TARGET":"qa",
  "SERVER_URL":"http://127.0.0.1:3001",
  "MEDIA_DIR":"/opt/sealife-qa/shared/media",
  "STAFF_MFA_KEYS":"{\"fixture\":\"example\"}"
}
JSON
if grep -q 'isolated-release' "$base/runtime.sops.json"; then exit 1; fi
prepare() { node /suite/scripts/prepare-credentials.mjs sealife-qa; }
prepare
[[ "$(stat -c '%U:%G:%a' "$state/runtime.env")" == 'root:deploy-qa:640' ]]
runuser -u deploy-qa -- node --env-file="$state/runtime.env" -e '
  const fs = require("node:fs")
  if (process.env.DEPLOY_TARGET!=="qa" || JSON.parse(process.env.STAFF_MFA_KEYS).fixture!=="example") process.exit(1)
  try { fs.accessSync("/etc/sealife-qa/private/age.key",fs.constants.R_OK); process.exit(1) }
  catch(e) { if(e.code!=="EACCES") throw e }
'
if runuser -u nobody -- test -r "$state/runtime.env"; then exit 1; fi
cp "$state/runtime.env" /tmp/before
expect_failure() {
  if prepare > /tmp/log 2>&1; then exit 1; fi
  cmp /tmp/before "$state/runtime.env"
  grep -Fxq 'Cannot prepare runtime credentials. Verify the service identity, protected files and settings.' /tmp/log
  [[ "$(wc -l </tmp/log)" == 1 ]]
}
chmod 0640 "$base/age.key"
expect_failure
chmod 0600 "$base/age.key"
age/age-keygen -o /tmp/unrelated.key 2>/dev/null
install -m 600 /tmp/unrelated.key "$base/age.key"
expect_failure
echo 'SOPS credential delivery passed in the offline fixture'
