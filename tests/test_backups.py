"""Alla uppgifter och mappar skapas tillfälligt."""

import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

from backups import STOCKHOLM, BackupError, Backups, read_state, validate_state


class BackupTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name)
        self.path = base / "workflow.sqlite"
        self.ext = base / "egen mapp"
        self.ext.mkdir()
        self.data = {
            "profile": "Fiktivt",
            "passes": [],
            "codes": [],
            "tours": [],
            "locked": [2026],
            "rules": {"2028": {"half": 175}},
        }
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute(
                "CREATE TABLE state(singleton INTEGER PRIMARY KEY, rev INTEGER, body TEXT)"
            )
            db.execute("INSERT INTO state VALUES(1,1,?)", (json.dumps(self.data),))
            db.execute("CREATE TABLE account(password_hash TEXT)")
            db.execute("INSERT INTO account VALUES('test')")
        self.mounted = False
        self.manager = self.open()
        self.now = datetime(2028, 1, 4, 3, 0, tzinfo=STOCKHOLM)

    def open(self):
        return Backups(self.path, self.ext, lambda: self.mounted)

    def edit(self):
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute(
                "UPDATE state SET body=?,rev=rev+1",
                (json.dumps({**self.data, "profile": "Ny"}),),
            )
            db.execute("UPDATE account SET password_hash='ny'")

    def current(self):
        with closing(sqlite3.connect(self.path)) as db:
            return db.execute("SELECT rev,body FROM state").fetchone()

    def config(self, target="local", enabled=True):
        self.manager.configure(
            {"clock": "03:00", "target": target, "enabled": enabled, "keep": 2}
        )

    def test_schedule_and_rotation(self):
        m = self.manager
        self.config()
        manual = m.create()
        unrelated = m.local / "workflow-aaaaaaaaaaaa-auto-20200101-030000-111111.sqlite"
        unrelated.write_bytes(b"old")
        self.assertIsNone(m.create(True, self.now - timedelta(minutes=1)))
        first = m.create(True, self.now)
        self.assertTrue((m.local / first).exists())
        self.assertIsNone(self.open().create(True, self.now + timedelta(hours=1)))
        for i in [1, 2]:
            m.create(True, self.now + timedelta(days=i))
        self.assertFalse((m.local / first).exists())
        self.assertTrue(unrelated.exists() and (m.local / manual).exists())
        self.assertEqual(len(m.status()["files"]), 4)
        self.config(enabled=False)
        self.assertIsNone(m.create(True, self.now + timedelta(days=3)))

    def test_external_mount_disconnect_and_switch(self):
        self.mounted = True
        m = self.manager = self.open()
        self.assertEqual(m.target, "external")
        m.check("external")
        name = m.create()
        self.assertEqual(read_state((self.ext / name).read_bytes()), self.data)
        self.mounted = False
        with self.assertRaises(BackupError):
            self.open().create()
        self.assertTrue(m.status()["error"])
        self.assertFalse(m.local.exists())
        self.config()
        self.assertTrue((m.local / m.create()).exists())
        self.mounted = True
        self.assertEqual(self.open().target, "local")
        self.assertEqual(len(m.status()["files"]), 2)

    def test_external_change_requires_explicit_choice(self):
        self.mounted = True
        self.config("external")
        m = self.manager
        m.marker().unlink()
        with self.assertRaises(BackupError):
            m.create()
        self.assertTrue(m.status()["error"])
        self.config("external")
        self.assertTrue((self.ext / m.create()).exists())

    def test_restore_with_protection(self):
        m = self.manager
        blob = m.file("local", m.create())
        self.edit()
        info = m.restore(blob, None, None)
        self.assertEqual(info["locked"], 1)
        self.assertEqual(self.current()[0], 2)
        with self.assertRaises(BackupError):
            m.restore(blob, 1, info["digest"])
        self.assertEqual(self.current()[0], 2)
        with self.assertRaises(BackupError):
            m.restore(blob, 2, "changed")
        res = m.restore(blob, 2, info["digest"])
        self.assertEqual(read_state(m.file("local", res["safety"]))["profile"], "Ny")
        rev, body = self.current()
        self.assertEqual((rev, json.loads(body)), (3, self.data))
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(
                db.execute("SELECT password_hash FROM account").fetchone()[0], "ny"
            )

    def test_restore_aborts_on_copy_failure_and_concurrent_edit(self):
        m = self.manager
        blob = m.file("local", m.create())
        digest = m.restore(blob, None, None)["digest"]
        with patch.object(m, "store", side_effect=OSError), self.assertRaises(OSError):
            m.restore(blob, 1, digest)
        self.assertEqual(self.current()[0], 1)
        real = m.store

        def intervening(*args):
            name = real(*args)
            self.edit()
            return name

        with (
            patch.object(m, "store", side_effect=intervening),
            self.assertRaises(BackupError),
        ):
            m.restore(blob, 1, digest)
        self.assertEqual(json.loads(self.current()[1])["profile"], "Ny")

    def test_invalid_input_and_symlinks(self):
        m = self.manager
        with self.assertRaises(BackupError):
            m.file("local", "../workflow.sqlite")
        with self.assertRaises(BackupError):
            read_state(b"not sqlite")
        with self.assertRaises(BackupError):
            validate_state({**self.data, "passes": [{}]})
        with self.assertRaises(BackupError):
            m.configure(
                {"clock": "26:00", "keep": 0, "target": "local", "enabled": True}
            )
        m.local.symlink_to(self.ext)
        with self.assertRaises(BackupError):
            m.create()
        self.assertFalse(list(self.ext.iterdir()))

    def test_skip_empty_database(self):
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("UPDATE state SET body='null'")
        self.assertIsNone(self.manager.create(True, self.now))

    def seed_jobs(self):
        def row(i, day, **kwargs):
            return dict(id=i, d=day, start="18:00", end="07:00", code="AR", **kwargs)

        self.data.update(
            jobs=[{"id": 2, "profile": "Andra jobbet"}],
            tours=[{"id": 1}, {"id": 2, "jobId": 2}],
            passes=[
                row(1, "2027-01-31"),
                row(2, "2027-02-01"),
                row(3, "2027-01-25", jobId=2),
                row(4, "2026-01-08"),
            ],
        )
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("UPDATE state SET body=?", (json.dumps(self.data),))

    def test_clear_is_scoped_and_recoverable(self):
        self.seed_jobs()
        m = self.manager
        self.mounted = True
        self.config("external", False)
        result = m.clear_month("2027-01", 1, 1)
        self.assertEqual(result["removed"], 1)
        self.assertEqual(read_state(m.file("external", result["safety"])), self.data)
        self.assertEqual(
            json.loads(self.current()[1]),
            {**self.data, "passes": self.data["passes"][1:]},
        )
        self.assertEqual(m.status()["files"][0]["kind"], "clear")

    def test_clear_rejects_missing_job_closed_year_and_stale_input(self):
        self.seed_jobs()
        for args in [
            ("2026-01", 1, 1),
            ("2027-01", None, 1),
            ("2027-01", 0, 1),
            ("2027-01", 3, 1),
            ("2027-01", 2, 0),
            ("2027-1", 1, 1),
            ("2027-02", 2, 1),
        ]:
            with self.subTest(args=args), self.assertRaises(BackupError):
                self.manager.clear_month(*args)
        self.assertEqual(self.current()[0], 1)
        self.assertFalse(self.manager.status()["files"])

    def test_clear_never_overwrites_a_concurrent_change_or_skips_backup(self):
        self.seed_jobs()
        m = self.manager
        with patch.object(m, "store", side_effect=OSError), self.assertRaises(OSError):
            m.clear_month("2027-01", 2, 1)
        self.assertEqual(self.current()[0], 1)
        store = m.store

        def intervening(*args):
            name = store(*args)
            self.edit()
            return name

        with patch.object(m, "store", side_effect=intervening), self.assertRaises(
            BackupError
        ):
            m.clear_month("2027-01", 2, 1)
        self.assertEqual(json.loads(self.current()[1]), {**self.data, "profile": "Ny"})
