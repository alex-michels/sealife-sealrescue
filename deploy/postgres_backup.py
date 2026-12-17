"""M0-T06. Run only as the dedicated systemd account on the PostgreSQL host."""

import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

POSTGIS = "postgis/postgis:18-3.7-alpine@sha256:c4a1cca6bb0bc00169f4956a5b67e89d209babb43fab1771c3a8dffdfc7155f8"
HOST = "sealife-prod"
TAG = "m0-t06-postgres"
ARCHIVE = "sealife.dump"
RUNTIME = "/run/sealife-backup"

# Input is a database archive, potentially executable. No network, host mounts,
# secrets or host database configuration in the disposable restore environment.
RESTORE = """
umask 077
cat > /tmp/backup.dump
export PGDATA=/tmp/cluster PGHOST=/tmp PGUSER=postgres
initdb --no-sync --locale=C --encoding=UTF8 --auth-local=trust --auth-host=reject >/dev/null
pg_ctl -w -t 45 -o "-h '' -k /tmp -c shared_buffers=32MB" -l /tmp/check.log start >/dev/null
createdb -T template0 restore_check
pg_restore --exit-on-error --single-transaction --no-owner --no-acl --no-tablespaces \
    --no-subscriptions --no-publications --dbname=restore_check /tmp/backup.dump
result=$(psql -XAtq --set=ON_ERROR_STOP=1 --dbname=restore_check <<'SQL'
SELECT public.postgis_lib_version() IS NOT NULL
   AND pg_typeof((SELECT location FROM public.rescue_centers LIMIT 1)) = 'public.geometry'::regtype
   AND EXISTS (SELECT FROM public.users WHERE role = 'admin')
   AND to_regclass('public.agent_proposals') IS NOT NULL
   AND to_regclass('public.user_submissions') IS NOT NULL
   AND NOT EXISTS (SELECT FROM pg_catalog.pg_index WHERE NOT indisvalid);
SQL
)
test "$result" = t
pg_ctl -w -m fast stop >/dev/null
"""


class Failure(Exception):
    """Only print stage names, never a command, a row or subprocess diagnostics."""


def execute(stage, args, *, env=None, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE):
    try:
        return subprocess.run(
            args, env=env, stdin=stdin, stdout=stdout, stderr=subprocess.DEVNULL,
            check=True, timeout=1800,
        ).stdout
    except (OSError, subprocess.SubprocessError):
        raise Failure(stage) from None


def identifier(value, stage):
    if not isinstance(value, str) or not re.fullmatch("[0-9a-f]{64}", value):
        raise Failure(stage)
    return value


def restore(run, archive):
    archive.seek(0)
    run("restore", [
        "docker", "run", "--pull=never", "--rm", "-i", "--network=none",
        "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges",
        "--user=postgres", "--pids-limit=96", "--memory=3g", "--memory-swap=3g",
        "--log-driver=none", "--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=2g,mode=1777",
        "--tmpfs=/var/lib/postgresql:rw,noexec,nosuid,nodev,size=4m",
        "--entrypoint=/bin/busybox", POSTGIS, "timeout", "-k", "10", "1500",
        "/bin/sh", "-ec", RESTORE,
    ], stdin=archive, stdout=subprocess.DEVNULL)


def checksum(archive):
    archive.seek(0)
    if archive.read(5) != b"PGDMP":
        raise Failure("archive")
    archive.seek(0)
    return hashlib.file_digest(archive, "sha256").digest()


def backup(run, archive, repo_id, *, rehearse=None, days=None):
    """An explicit snapshot for a rehearsal skips the source and all repository writes."""
    if days is not None and (not 2 <= days <= 365 or rehearse is not None):
        raise Failure("retention policy")

    def restic(stage, *args, **io):
        return run(stage, ["restic", "--no-cache", *args], **io)

    config = json.loads(restic("repository", "cat", "config"))
    if config["id"] != identifier(repo_id, "repository") or config["version"] != 2:
        raise Failure("repository")

    def download(snapshot):
        archive.seek(0)
        archive.truncate()
        restic("download", "dump", snapshot, "/" + ARCHIVE, stdout=archive)
        return checksum(archive)

    if rehearse is not None:
        download(identifier(rehearse, "snapshot"))
        restore(run, archive)
        return rehearse

    # Archive retains ACLs/owners. Suppress them only on the scratch restore.
    run("dump", [
        "pg_dump", "--no-password", "--host=/var/run/postgresql", "--port=5432",
        "--username=sealife_backup", "--dbname=sealife", "--lock-wait-timeout=15s",
        "--format=custom",
    ], stdout=archive)
    original = checksum(archive)
    restore(run, archive)
    archive.seek(0)
    # A failed pg_dump or restore cannot produce a restic snapshot.
    log = restic(
        "upload", "--json", "backup", "--host", HOST, "--tag", TAG, "--stdin",
        "--stdin-filename", ARCHIVE, stdin=archive,
    )
    lines = (json.loads(line) for line in log.splitlines())
    summaries = [line for line in lines if line.get("message_type") == "summary"]
    if len(summaries) != 1:
        raise Failure("upload summary")
    snapshot = identifier(summaries[0].get("snapshot_id"), "snapshot")
    if download(snapshot) != original:
        raise Failure("round trip")

    # Dedicated repository only. Restrict retention further by host, tag and path.
    if days is not None:
        restic(
            "rotation", "forget", "--host", HOST, "--tag", TAG, "--path", "/" + ARCHIVE,
            "--keep-daily", str(days), "--keep-last", "2", "--prune",
        )
        restic("repository check", "check")
    return snapshot


def production():
    import pwd

    uid = os.geteuid()
    if not uid or pwd.getpwuid(uid).pw_name != "sealife_backup":
        raise Failure("service account")
    repository = os.environ["RESTIC_REPOSITORY"]
    if not re.fullmatch(r"s3:https://[A-Za-z0-9.-]+(:[0-9]+)?/[a-zA-Z0-9._/-]+", repository):
        raise Failure("HTTPS repository")
    secrets = Path(os.environ["CREDENTIALS_DIRECTORY"])
    environment = {"PATH": "/usr/bin:/bin", "HOME": RUNTIME, "TZ": "UTC"}

    def run(stage, args, **io):
        env = environment.copy()
        if args[0] == "restic":
            env.update(
                RESTIC_REPOSITORY=repository,
                RESTIC_PASSWORD_FILE=str(secrets / "password"),
                AWS_ACCESS_KEY_ID=(secrets / "access-id").read_text().strip(),
                AWS_SECRET_ACCESS_KEY=(secrets / "secret-key").read_text().strip(),
                AWS_EC2_METADATA_DISABLED="true",
            )
            if "AWS_DEFAULT_REGION" in os.environ:
                env["AWS_DEFAULT_REGION"] = os.environ["AWS_DEFAULT_REGION"]
        elif args[0] == "docker":
            args = ["docker", "--host", f"unix:///run/user/{uid}/docker.sock", *args[1:]]
        elif args[0] == "pg_dump":
            args = ["/usr/lib/postgresql/18/bin/pg_dump", *args[1:]]
            env.update(PGCONNECT_TIMEOUT="10", PGOPTIONS="-c default_transaction_read_only=on")
        else:
            raise Failure("command")
        return execute(stage, args, env=env, **io)

    with tempfile.TemporaryFile(dir=RUNTIME) as archive:
        options = {}
        if sys.argv[1:] == ["run"]:
            if "SEALIFE_RETENTION_DAYS" in os.environ:
                options["days"] = int(os.environ["SEALIFE_RETENTION_DAYS"])
        elif len(sys.argv) == 2 and sys.argv[1].startswith("rehearse-"):
            options["rehearse"] = sys.argv[1].removeprefix("rehearse-")
        else:
            raise Failure("usage: run | rehearse-SNAPSHOT_ID")
        snapshot = backup(run, archive, os.environ["SEALIFE_REPOSITORY_ID"], **options)
        print(f"M0-T06 {sys.argv[1]} verified {snapshot}")


if __name__ == "__main__":
    try:
        production()
    except Failure as error:
        sys.exit(f"M0-T06 failed ({error})")
    except Exception:
        sys.exit("M0-T06 failed (configuration, runtime or unexpected response)")
