"""M0-T06. Local ephemeral fixtures only. Pre-pull both pinned images before running."""

from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import unittest
from types import SimpleNamespace
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "deploy"))
import postgres_backup as job

RESTIC = "restic/restic:0.20.0@sha256:93999df80d4ac6cb148e82d2ef1fe6a81996f17ff535e772723538211b31555a"
ENGINE = "npipe:////./pipe/docker_engine" if os.name == "nt" else "unix:///var/run/docker.sock"
DOCKER = ["docker", "--host", ENGINE]


@contextmanager
def sidecar(image, user, script, *mounts):
    container = subprocess.check_output([
        *DOCKER, "run", "--pull=never", "--rm", "--detach", "--network=none",
        "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges",
        "--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=512m,mode=1777", *mounts,
        "--user", user, "--entrypoint=/bin/sh", image, "-ec", script,
    ], text=True).strip()
    if not re.fullmatch("[0-9a-f]{64}", container):
        raise RuntimeError("could not identify test container")
    try:
        yield [*DOCKER, "exec", "-i", container]
    finally:
        subprocess.run([*DOCKER, "stop", "--timeout", "2", container], check=True,
                       stdout=subprocess.DEVNULL)


def wait_for(command):
    for _ in range(60):
        if not subprocess.run(command, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                              stderr=subprocess.DEVNULL, timeout=10).returncode:
            return
        time.sleep(0.5)
    raise RuntimeError("test fixture did not become ready")


class BackupTest(unittest.TestCase):
    def test_service_isolation(self):
        # Exercise the systemd entry point on all platforms without running a single CLI.
        with tempfile.TemporaryDirectory() as runtime:
            for file in ("password", "access-id", "secret-key"):
                Path(runtime, file).write_text("fixture-" + file, encoding="utf-8")
            env = {
                "RESTIC_REPOSITORY": "s3:https://storage.invalid/test",
                "CREDENTIALS_DIRECTORY": runtime,
                "SEALIFE_REPOSITORY_ID": "a" * 64,
                "PGPASSWORD": "forbidden",
                "DATABASE_URI": "forbidden",
                "PAYLOAD_SECRET": "forbidden",
                "DOCKER_HOST": "forbidden",
            }
            stages = []

            def execute(stage, args, *, env, **io):
                stages.append(stage)
                self.assertNotIn("forbidden", env.values())
                self.assertFalse(any("fixture-" in arg for arg in args))
                if args[0] == "restic":
                    self.assertEqual(env["RESTIC_PASSWORD_FILE"], str(Path(runtime, "password")))
                    self.assertEqual(env["AWS_ACCESS_KEY_ID"], "fixture-access-id")
                    self.assertEqual(env["AWS_SECRET_ACCESS_KEY"], "fixture-secret-key")
                else:
                    self.assertFalse(any(k.startswith(("RESTIC_", "AWS_")) for k in env))
                if stage == "repository":
                    return json.dumps({"id": "a" * 64, "version": 2}).encode()
                if stage == "dump":
                    self.assertEqual(args[0], "/usr/lib/postgresql/18/bin/pg_dump")
                    self.assertIn("--host=/var/run/postgresql", args)
                    self.assertIn("--no-password", args)
                    self.assertEqual(env["PGOPTIONS"], "-c default_transaction_read_only=on")
                if stage in ("download", "dump"):
                    io["stdout"].write(b"PGDMPtest")
                if stage == "restore":
                    self.assertEqual(args[:3], ["docker", "--host", "unix:///run/user/1011/docker.sock"])
                    self.assertIn("--network=none", args)
                    self.assertIn("--read-only", args)
                if stage == "upload":
                    return json.dumps({"message_type": "summary", "snapshot_id": "b" * 64}).encode()
                return b""

            account = SimpleNamespace(pw_name="sealife_backup")
            pwd = SimpleNamespace(getpwuid=lambda _: account)
            with (
                patch.dict(os.environ, env, clear=True),
                patch.dict(sys.modules, {"pwd": pwd}),
                patch.object(os, "geteuid", return_value=1011, create=True),
                patch.object(job, "execute", side_effect=execute),
                patch.object(job, "RUNTIME", runtime),
                patch.object(sys, "argv", ["postgres_backup.py", "run"]),
                patch("builtins.print"),
            ):
                job.production()
                self.assertEqual(stages, ["repository", "dump", "restore", "upload", "download"])
                stages.clear()
                sys.argv[1] = "rehearse-" + "b" * 64
                job.production()
                self.assertEqual(stages, ["repository", "download", "restore"])
                stages.clear()
                os.environ["RESTIC_REPOSITORY"] = "s3:http://storage.invalid/test"
                with self.assertRaisesRegex(job.Failure, "^HTTPS repository$"):
                    job.production()
                self.assertEqual(stages, [])

    def check_digest_race(self, pg, sql, database, *, commit):
        """Two real workers, no Telegram. The admin connection only observes locks."""
        psql = [*pg, "psql", "-XAtq", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", database]
        as_worker = "SET statement_timeout = '20s'; SET ROLE digest_worker; "
        day = "(SELECT (summary->>'day')::date FROM owner_digest.previous_day)"
        claim = f"SELECT owner_digest.claim({day});"

        def worker(query):
            return sql(as_worker + query, database)

        self.assertEqual(worker(f"SELECT owner_digest.confirm({day});"), b"f")
        self.assertEqual(worker(f"SELECT owner_digest.claim({day} + 1);"), b"f")
        # psql reads the final COMMIT or ROLLBACK from stdin only after claiming.
        first = ("BEGIN; SET LOCAL idle_in_transaction_session_timeout = '30s'; " + as_worker
                 + f"SELECT pg_backend_pid(), owner_digest.claim({day});")
        with subprocess.Popen([*psql, "-c", first, "-f", "-"], stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE) as leader:
            pid, claimed = leader.stdout.readline().strip().split(b"|")
            self.assertEqual(claimed, b"t")
            contender = as_worker + "SET application_name = 'digest_contender'; " + claim
            with subprocess.Popen([*psql, "-c", contender], stdin=subprocess.DEVNULL,
                                  stdout=subprocess.PIPE) as follower:
                deadline = time.monotonic() + 12
                while sql(f"""
                    SELECT EXISTS (SELECT FROM pg_stat_activity WHERE datname=current_database()
                        AND application_name='digest_contender'
                        AND {int(pid)} = ANY(pg_blocking_pids(pid)));
                """, database) != b"t":
                    if follower.poll() is not None or time.monotonic() >= deadline:
                        self.fail("the second worker did not wait for the first claim")
                    time.sleep(0.05)
                leader.communicate(b"COMMIT;\n" if commit else b"ROLLBACK;\n", timeout=10)
                self.assertEqual(leader.returncode, 0)
                won, _ = follower.communicate(timeout=10)
                self.assertEqual(follower.returncode, 0)
                self.assertEqual(won.strip(), b"f" if commit else b"t")

        state = "SELECT summary->>'state' FROM owner_digest.previous_day;"
        self.assertEqual(worker(state), b"pending")
        self.assertEqual(worker(claim), b"f")
        self.assertEqual(worker(f"SELECT owner_digest.confirm({day});"), b"t")
        self.assertEqual(worker(f"SELECT owner_digest.confirm({day});"), b"f")
        self.assertEqual(worker(state), b"sent")
        self.assertEqual(worker(claim), b"f")

    def test_round_trip(self):
        with sidecar(
            job.POSTGIS, "postgres",
            """initdb -D /tmp/source --no-sync --locale=C --encoding=UTF8 --auth-local=trust --auth-host=reject
            exec postgres -D /tmp/source -h '' -k /var/run/postgresql""",
            "--tmpfs=/var/run/postgresql:rw,noexec,nosuid,nodev,size=4m,mode=1777",
            "--tmpfs=/var/lib/postgresql:rw,noexec,nosuid,nodev,size=4m",
        ) as pg, sidecar(
            RESTIC, "65534:65534",
            """umask 077
            head -c 32 /dev/urandom | base64 > /tmp/password
            exec sleep 900""",
        ) as store:
            wait_for([*pg, "pg_isready", "-h", "/var/run/postgresql", "-U", "postgres"])
            subprocess.run([*pg, "createdb", "-U", "postgres", "sealife"], check=True)
            restic = [*store, "restic", "-r", "/tmp/repo", "--password-file=/tmp/password"]
            subprocess.run([*restic, "--no-cache", "init"], stdout=subprocess.DEVNULL, check=True)
            repo = json.loads(subprocess.check_output([*restic, "--no-cache", "cat", "config"]))["id"]

            def sql(query, database="sealife"):
                return subprocess.check_output([
                    *pg, "psql", "-XAtq", "-v", "ON_ERROR_STOP=1", "-U", "postgres",
                    "-d", database, "-c", query,
                ]).strip()

            sql("""
                CREATE EXTENSION postgis;
                CREATE ROLE sealife_backup LOGIN;
                CREATE TABLE users (id serial PRIMARY KEY, role text);
                CREATE TABLE agent_proposals (id int PRIMARY KEY, created_at timestamptz,
                                              status text, proposal_type text);
                CREATE TABLE user_submissions (id int PRIMARY KEY, status text, submission_type text);
                CREATE TABLE agent_runs (created_at timestamptz, status text, cost numeric);
                CREATE TABLE moderation_events (created_at timestamptz, action text);
                CREATE TABLE rescue_centers (location geometry(Point,4326), editor int REFERENCES users);
            """)
            damaged = False
            stages = []

            def run(stage, args, **io):
                stages.append(stage)
                prefix = {"pg_dump": [*pg, "pg_dump"], "docker": DOCKER, "restic": restic}
                result = job.execute(stage, [*prefix[args[0]], *args[1:]], **io)
                if damaged and stage == "download":
                    io["stdout"].write(b"tampered")
                return result

            def attempt(repository=repo, **options):
                stages.clear()
                with tempfile.TemporaryFile() as archive:
                    return job.backup(run, archive, repository, **options)

            def snapshots():
                listing = subprocess.check_output([*restic, "--no-cache", "--json", "snapshots"])
                return {item["id"] for item in json.loads(listing)}

            with self.assertRaisesRegex(job.Failure, "^repository$"):
                attempt("0" * 64)
            self.assertEqual(stages, ["repository"])
            with self.assertRaisesRegex(job.Failure, "^dump$"):
                attempt()
            self.assertNotIn("upload", stages)
            sql("""GRANT SELECT ON ALL TABLES IN SCHEMA public TO sealife_backup;
                   GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO sealife_backup""")
            with self.assertRaisesRegex(job.Failure, "^restore$"):
                attempt()  # No admin in this database.
            self.assertEqual(snapshots(), set())
            sql("""INSERT INTO users (role) VALUES ('admin');
                   INSERT INTO rescue_centers VALUES (ST_SetSRID(ST_Point(1,2),4326),1)""")

            # Exercise the actual restricted schema. Public table grants alone must fail.
            migration = Path(__file__).resolve().parents[2] / "docs/migrations/M3-T05-owner-digest.sql"
            sql("""
                CREATE ROLE digest_owner NOLOGIN;
                CREATE ROLE digest_worker NOLOGIN;
                GRANT CREATE ON DATABASE sealife TO digest_owner;
                GRANT SELECT ON agent_runs, moderation_events, agent_proposals, user_submissions
                    TO digest_owner;
                SET ROLE digest_owner;
            """ + migration.read_text("utf-8") + """
                GRANT USAGE ON SCHEMA owner_digest TO digest_worker;
                GRANT SELECT ON owner_digest.previous_day TO digest_worker;
                GRANT EXECUTE ON FUNCTION owner_digest.claim(date), owner_digest.confirm(date)
                    TO digest_worker;
                INSERT INTO owner_digest.deliveries(report_day) VALUES ('2020-03-01');
            """)
            with self.assertRaisesRegex(job.Failure, "^dump$"):
                attempt()
            self.assertNotIn("upload", stages)
            sql("""GRANT USAGE ON SCHEMA owner_digest TO sealife_backup;
                   GRANT SELECT ON owner_digest.deliveries TO sealife_backup""")

            # Two old synthetic copies plus another tag demonstrate actual scoped rotation.
            def seed(day, tag):
                log = subprocess.check_output([
                    *restic, "--no-cache", "--json", "backup", "--stdin", "--stdin-filename",
                    job.ARCHIVE, "--host", job.HOST, "--tag", tag, "--time", day + " 12:00:00",
                ], input=b"fixture")
                return json.loads(log.splitlines()[-1])["snapshot_id"]

            oldest = seed("2020-01-01", job.TAG)
            newer = seed("2020-01-02", job.TAG)
            other = seed("2020-01-01", "other")
            healthy = attempt(days=2)
            self.assertIn("repository check", stages)
            self.assertEqual(snapshots(), {newer, other, healthy})
            self.assertNotIn(oldest, snapshots())
            self.assertEqual(attempt(rehearse=healthy), healthy)
            self.assertEqual(stages, ["repository", "download", "restore"])
            # Separate operator drill with original owners and grants. The isolated test
            # cluster already has all the roles. Never take a connection string from CI.
            archive = subprocess.check_output([
                *restic, "--no-cache", "dump", healthy, "/" + job.ARCHIVE,
            ])
            subprocess.run([*pg, "createdb", "-U", "postgres", "-T", "template0", "acl_check"],
                           check=True)
            subprocess.run([*pg, "pg_restore", "-U", "postgres", "-d", "acl_check",
                            "--exit-on-error", "--single-transaction"], input=archive, check=True)
            self.assertEqual(sql("""
                SELECT (SELECT count(*) FROM owner_digest.deliveries
                        WHERE report_day = '2020-03-01') = 1
                   AND (SELECT ST_X(location) FROM rescue_centers) = 1
                   AND (SELECT count(*) FROM pg_proc WHERE pronamespace = 'owner_digest'::regnamespace
                        AND prosecdef AND pg_get_userbyid(proowner) = 'digest_owner') = 2
                   AND has_table_privilege('sealife_backup', 'owner_digest.deliveries', 'SELECT')
                   AND NOT has_table_privilege('sealife_backup', 'owner_digest.deliveries', 'INSERT')
                   AND NOT has_function_privilege('sealife_backup', 'owner_digest.claim(date)', 'EXECUTE')
                   AND has_function_privilege('digest_worker', 'owner_digest.claim(date)', 'EXECUTE')
                   AND has_function_privilege('digest_worker', 'owner_digest.confirm(date)', 'EXECUTE')
                   AND NOT has_schema_privilege('digest_worker', 'owner_digest', 'CREATE')
                   AND NOT EXISTS (
                     SELECT FROM unnest(ARRAY['public.agent_runs','public.agent_proposals',
                         'public.user_submissions','public.moderation_events',
                         'owner_digest.deliveries']) AS objects(rel)
                     WHERE has_any_column_privilege('digest_worker', rel, 'SELECT,INSERT,UPDATE,REFERENCES')
                        OR has_table_privilege('digest_worker', rel, 'DELETE,TRUNCATE,TRIGGER,MAINTAIN')
                   );
            """, "acl_check"), b"t")
            self.assertEqual(sql("""
                SET ROLE digest_worker;
                SELECT summary->>'reports' FROM owner_digest.previous_day;
            """, "acl_check"), b"0")

            # The original and the restored database have independent delivery journals.
            self.check_digest_race(pg, sql, "sealife", commit=False)
            self.check_digest_race(pg, sql, "acl_check", commit=True)

            damaged = True
            with self.assertRaisesRegex(job.Failure, "^round trip$"):
                attempt(days=2)
            self.assertNotIn("rotation", stages)
            self.assertIn(healthy, snapshots())
            self.assertEqual(sql("SELECT count(*) FROM users"), b"1")


if __name__ == "__main__":
    unittest.main()
