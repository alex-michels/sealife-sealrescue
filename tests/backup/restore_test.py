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

            # New non-public tables are not covered by grants on public. Install the real
            # migrations in the disposable cluster and demonstrate a pre-upload failure.
            migrations = migration.parent
            sql((migrations / "M0-T15-staff-mfa.sql").read_text("utf-8"))
            sql("""
                INSERT INTO staff_auth.second_factor (user_id, key_version, last_step, sessions)
                VALUES (1, repeat('a',64), 123, ARRAY['test-session']);
            """)
            with self.assertRaisesRegex(job.Failure, "^dump$"):
                attempt()
            self.assertNotIn("upload", stages)
            self.assertEqual(snapshots(), set())
            sql("""GRANT USAGE ON SCHEMA staff_auth TO sealife_backup;
                   GRANT SELECT ON staff_auth.second_factor TO sealife_backup""")

            sql("""
                CREATE ROLE ledger_owner NOLOGIN;
                CREATE ROLE ledger_worker NOLOGIN;
                GRANT CREATE ON DATABASE sealife TO ledger_owner;
                SET ROLE ledger_owner;
            """ + (migrations / "M2-T10-researcher-ledger.sql").read_text("utf-8") + """
                GRANT USAGE ON SCHEMA researcher_budget TO sealife_backup, ledger_worker;
                GRANT SELECT ON researcher_budget.days, researcher_budget.jobs TO sealife_backup;
                GRANT EXECUTE ON FUNCTION researcher_budget.reserve(text,bigint,bigint),
                      researcher_budget.settle(date,text,bigint) TO ledger_worker;
                INSERT INTO researcher_budget.days VALUES ('2020-03-01',1000);
                INSERT INTO researcher_budget.jobs VALUES ('2020-03-01',repeat('b',64),250,NULL);
            """)
            # Monitoring has a view only. Its reader needs no privileges on CMS tables.
            sql("""
                ALTER TABLE user_submissions ADD COLUMN created_at timestamptz;
                ALTER TABLE agent_runs ADD COLUMN started_at timestamptz,
                    ADD COLUMN finished_at timestamptz, ADD COLUMN updated_at timestamptz;
                CREATE ROLE monitor_owner NOLOGIN;
                CREATE ROLE monitor_reader NOLOGIN;
                GRANT CREATE ON DATABASE sealife TO monitor_owner;
                GRANT SELECT ON agent_runs, agent_proposals, user_submissions TO monitor_owner;
                SET ROLE monitor_owner;
            """ + (migrations / "M4-T07-operations.sql").read_text("utf-8") + """
                GRANT USAGE ON SCHEMA sealife_monitor TO monitor_reader;
                GRANT SELECT ON sealife_monitor.health TO monitor_reader;
            """)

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
                SELECT (SELECT count(*) FROM staff_auth.second_factor
                         WHERE user_id=1 AND last_step=123 AND sessions=ARRAY['test-session'])=1
                   AND (SELECT count(*) FROM researcher_budget.jobs JOIN researcher_budget.days USING(day)
                         WHERE limit_micros=1000 AND reserved_micros=250 AND actual_micros IS NULL)=1
                   AND NOT EXISTS (
                     SELECT FROM unnest(ARRAY['staff_auth.second_factor', 'researcher_budget.days',
                                               'researcher_budget.jobs']) AS tables(rel)
                     WHERE NOT has_table_privilege('sealife_backup',rel,'SELECT')
                        OR has_any_column_privilege('sealife_backup',rel,'INSERT,UPDATE,REFERENCES')
                        OR has_table_privilege('sealife_backup',rel,'DELETE,TRUNCATE,TRIGGER,MAINTAIN')
                   )
                   AND NOT has_function_privilege('sealife_backup',
                        'researcher_budget.reserve(text,bigint,bigint)','EXECUTE')
                   AND NOT has_function_privilege('sealife_backup',
                        'researcher_budget.settle(date,text,bigint)','EXECUTE')
                   AND NOT has_schema_privilege('ledger_worker','staff_auth','USAGE')
                   AND NOT has_table_privilege('monitor_reader','user_submissions','SELECT');
            """, "acl_check"), b"t")
            self.assertEqual(sql("""
                SET ROLE monitor_reader;
                SELECT snapshot->>'reports' FROM sealife_monitor.health;
            """, "acl_check"), b"0")
            self.assertEqual(sql("""
                SET ROLE ledger_worker;
                SELECT researcher_budget.settle('2020-03-01',repeat('b',64),70);
            """, "acl_check"), b"settled")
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
                   AND NOT has_table_privilege('digest_worker', 'public.user_submissions', 'SELECT')
                   AND NOT has_table_privilege('digest_worker', 'owner_digest.deliveries', 'SELECT');
            """, "acl_check"), b"t")
            self.assertEqual(sql("""
                SET ROLE digest_worker;
                SELECT summary->>'reports' FROM owner_digest.previous_day;
            """, "acl_check"), b"0")

            damaged = True
            with self.assertRaisesRegex(job.Failure, "^round trip$"):
                attempt(days=2)
            self.assertNotIn("rotation", stages)
            self.assertIn(healthy, snapshots())
            self.assertEqual(sql("SELECT count(*) FROM users"), b"1")


if __name__ == "__main__":
    unittest.main()
