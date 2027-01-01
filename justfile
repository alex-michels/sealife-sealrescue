# One control surface for the project's ops. Install: `winget install Casey.Just` (or `brew install just`).
# List recipes: `just`  ·  Architecture: docs/INFRA.md

set shell := ["bash", "-cu"]

ansible_dir := "infra/ansible"

# Show available recipes
default:
    @just --list

# Dry-run the server config (no changes) — run this before `configure`
configure-check:
    cd {{ansible_dir}} && ansible-playbook -i inventory.ini.local site.yml --tags app --check

# Apply the reviewed app role only. Full provisioning needs a separate infrastructure review.
configure *ARGS:
    cd {{ansible_dir}} && ansible-playbook -i inventory.ini.local site.yml --tags app {{ARGS}}

# Connectivity check to the box(es)
ping:
    cd {{ansible_dir}} && ansible -i inventory.ini.local all -m ping

# Snapshot the VPS via Contabo before a risky change:  just snapshot <instanceId> "before postgres"
snapshot id name:
    cntb create snapshot {{id}} --name "{{name}}"

# Request a private QA release. Production requires an explicit selection in Actions.
deploy:
    gh workflow run deploy.yml --ref main -f target=qa -f health_bootstrap=false

# SSH as the dedicated administrator:  just ssh <host-or-ip>
ssh host:
    ssh -i ~/.ssh/sealife_ops sealops@{{host}}
