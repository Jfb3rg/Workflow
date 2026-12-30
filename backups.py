"""Planerade SQLite-kopior och återställning av WorkFlows användardata."""

import errno
import hashlib
import json
import logging
import os
import re
import secrets
import sqlite3
import tempfile
import threading
import time
from contextlib import closing
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

log = logging.getLogger(__name__)
STOCKHOLM = ZoneInfo("Europe/Stockholm")
FILENAME = re.compile(
    r"workflow-([0-9a-f]{12})-(auto|manual|before|clear)-(\d{8}-\d{6}-\d{6})\.sqlite"
)
CLOCK = re.compile(r"(?:[01]\d|2[0-3]):[0-5]\d")
LIMIT = 32 * 1024 * 1024


class BackupError(Exception):
    """Ett meddelande som kan visas i webbgränssnittet."""


def connected():
    # En bind-mount kan ligga på samma filsystem som föräldern.
    try:
        return any(
            row.split()[4] == "/backup"
            for row in Path("/proc/self/mountinfo").read_text().splitlines()
        )
    except OSError:
        return os.path.ismount("/backup")


def validate_state(state):
    try:
        if not isinstance(state, dict) or not all(
            isinstance(state.get(k), list)
            for k in ("passes", "codes", "tours", "locked")
        ):
            raise ValueError
        for key in ("passes", "codes", "tours"):
            if not all(
                isinstance(item, dict) and type(item.get("id")) is int
                for item in state[key]
            ):
                raise ValueError
        # Äldre filer har en profil på toppnivån och saknar jobb-id.
        jobs = state.get("jobs", [])
        if not isinstance(jobs, list):
            raise ValueError
        ids = {1}
        for job in jobs:
            if (
                not isinstance(job, dict)
                or type(job.get("id")) is not int
                or job["id"] <= 1
                or job["id"] in ids
                or not isinstance(job.get("profile"), str)
                or not job["profile"].strip()
            ):
                raise ValueError
            ids.add(job["id"])
        for entry in state["passes"] + state["tours"]:
            if (
                type(entry.get("jobId", 1)) is not int
                or entry.get("jobId", 1) not in ids
            ):
                raise ValueError
        for p in state["passes"]:
            if (
                not re.fullmatch(r"20\d\d-\d\d-\d\d", p["d"])
                or not CLOCK.fullmatch(p["start"])
                or not CLOCK.fullmatch(p["end"])
            ):
                raise ValueError
        json.dumps(state, allow_nan=False)
    except (ValueError, TypeError, KeyError, RecursionError, OverflowError) as err:
        raise BackupError(
            "Ogiltiga WorkFlow-uppgifter. Kontrollera fil och pass."
        ) from err


def read_state(blob):
    if not blob.startswith(b"SQLite format 3\x00") or len(blob) > LIMIT:
        raise BackupError("Välj en SQLite-kopia från WorkFlow på högst 32 MB.")
    try:
        with closing(sqlite3.connect(":memory:")) as src:
            src.deserialize(blob)
            src.execute("PRAGMA trusted_schema=OFF")
            src.execute("PRAGMA query_only=ON")
            if src.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
                raise ValueError
            if src.execute(
                "SELECT type FROM sqlite_schema WHERE name='state'"
            ).fetchall() != [("table",)]:
                raise ValueError
            rows = src.execute(
                "SELECT body FROM state WHERE singleton=1 LIMIT 2"
            ).fetchall()
            if len(rows) != 1:
                raise ValueError
            state = json.loads(rows[0][0])
            if state is None:
                return None
            validate_state(state)
            return state
    except (
        sqlite3.Error,
        ValueError,
        TypeError,
        KeyError,
        RecursionError,
        OverflowError,
    ) as err:
        raise BackupError(
            "Kopian är skadad eller har fel format för WorkFlow."
        ) from err


class Backups:
    def __init__(self, path, external=Path("/backup"), mounted=connected):
        self.path = path
        self.local = path.parent / "backups"
        self.external = external
        self.mounted = mounted
        self.lock = threading.RLock()
        with closing(sqlite3.connect(path)) as db, db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS backup_config(id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)"
            )
            row = db.execute("SELECT body FROM backup_config WHERE id=1").fetchone()
            self.cfg = (
                json.loads(row[0])
                if row
                else {
                    "owner": secrets.token_hex(6),
                    "target": "auto",
                    "enabled": True,
                    "clock": "03:00",
                    "keep": 30,
                    "last": None,
                    "error": "",
                    "day": "",
                }
            )
            if self.cfg["target"] == "auto" and mounted():
                self.cfg.update(target="external", day="")
        self.save()

    def save(self, **changes):
        config = {**self.cfg, **changes}
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute(
                "INSERT OR REPLACE INTO backup_config VALUES(1,?)",
                (json.dumps(config),),
            )
        self.cfg = config

    def folder(self, target, create=False):
        if target == "external":
            if not self.mounted() or not self.external.is_dir():
                raise BackupError(
                    "Mappen /backup saknas. Kontrollera sökvägen i Unraid eller välj datamappen."
                )
            folder = self.external
        elif target in ("auto", "local"):
            folder = self.local
            if create:
                folder.mkdir(mode=0o700, exist_ok=True)
        else:
            raise BackupError("Välj en av de anslutna mapparna.")
        if folder.is_symlink() or folder.samefile(self.path.parent):
            raise BackupError("Välj en separat mapp för säkerhetskopior.")
        return folder

    @property
    def target(self):
        return "external" if self.cfg["target"] == "external" else "local"

    def marker(self):
        return self.external / (".workflow-" + self.cfg["owner"])

    def confirm_external(self):
        marker = self.marker()
        if marker.is_symlink() or not marker.is_file():
            raise BackupError(
                "Mappen vid /backup har ändrats. Kontrollera mappen och spara ditt val igen."
            )

    def check(self, target):
        folder = self.folder(target, True)
        with tempfile.NamedTemporaryFile(dir=folder, prefix=".workflow-test-") as f:
            f.write(b"WorkFlow")
            f.flush()
            os.fsync(f.fileno())
            if Path(f.name).read_bytes() != b"WorkFlow":
                raise BackupError("Mappen gick inte att läsa tillbaka.")

    def configure(self, data):
        clock, keep, enabled, target = (
            data.get(k) for k in ("clock", "keep", "enabled", "target")
        )
        if (
            not isinstance(clock, str)
            or not CLOCK.fullmatch(clock)
            or type(keep) is not int
            or not 1 <= keep <= 365
            or type(enabled) is not bool
        ):
            raise BackupError("Ange en giltig tid och 1–365 automatiska kopior.")
        with self.lock:
            if target not in ("external", "local"):
                raise BackupError("Ogiltig mapp.")
            if enabled or self.target != target:
                self.check(target)
            changed = target != self.target
            if target == "external" and (changed or enabled):
                if not self.marker().exists():
                    self.marker().touch(mode=0o600, exist_ok=False)
                    changed = True
                self.confirm_external()
            self.save(
                marked=target == "external"
                and (changed or enabled or self.cfg.get("marked", False)),
                clock=clock,
                keep=keep,
                enabled=enabled,
                target=target,
                day="" if changed else self.cfg["day"],
                error="",
            )

    def status(self):
        with self.lock:
            folders = []
            warning = self.cfg["error"]
            for target in ["local", "external"]:
                try:
                    folder = self.folder(target)
                    files = []
                    for f in folder.iterdir():
                        m = FILENAME.fullmatch(f.name)
                        if m and not f.is_symlink() and f.is_file():
                            files.append(
                                {
                                    "name": f.name,
                                    "size": f.stat().st_size,
                                    "target": target,
                                    "stamp": m[3],
                                    "kind": m[2],
                                }
                            )
                    folders.extend(files)
                    if target == self.target == "external" and self.cfg.get("marked"):
                        self.confirm_external()
                except (BackupError, OSError) as exc:
                    if target == self.target and (
                        target == "external" or self.local.exists()
                    ):
                        warning = (
                            str(exc)
                            if isinstance(exc, BackupError)
                            else "Kan inte läsa den valda mappen."
                        )
            return {
                **{k: self.cfg[k] for k in ("enabled", "clock", "keep", "last")},
                "target": self.target,
                "connected": self.mounted(),
                "error": warning,
                "files": sorted(folders, key=lambda f: f["stamp"], reverse=True),
            }

    def file(self, target, name):
        if not FILENAME.fullmatch(name):
            raise BackupError("Ogiltigt filnamn.")
        f = self.folder(target) / name
        if not f.is_file() or f.is_symlink():
            raise BackupError("Kopian saknas. Läs in listan igen.")
        with os.fdopen(os.open(f, os.O_RDONLY | os.O_NOFOLLOW), "rb") as stream:
            return stream.read(LIMIT + 1)

    def store(self, source, kind, now):
        folder = self.folder(self.target, True)
        if self.target == "external":
            if not self.cfg.get("marked"):
                if not self.marker().exists():
                    self.marker().touch(mode=0o600, exist_ok=False)
                self.confirm_external()
                self.save(marked=True)
            self.confirm_external()
        name = f"workflow-{self.cfg['owner']}-{kind}-{now:%Y%m%d-%H%M%S-%f}.sqlite"
        final = folder / name
        with tempfile.NamedTemporaryFile(
            dir=folder, prefix=".workflow-", delete=False
        ) as f:
            tmp = Path(f.name)
            try:
                f.write(source.serialize())
                f.flush()
                os.fsync(f.fileno())
                read_state(tmp.read_bytes())
                if final.exists():
                    raise BackupError("Det finns redan en kopia med samma namn.")
                os.replace(tmp, final)
                fd = os.open(folder, os.O_RDONLY | os.O_DIRECTORY)
                try:
                    os.fsync(fd)
                except OSError as err:
                    # Vissa nätverksfilsystem saknar stöd för fsync på kataloger.
                    if err.errno not in (errno.EINVAL, errno.ENOTSUP):
                        raise
                finally:
                    os.close(fd)
            finally:
                tmp.unlink(missing_ok=True)
        return name

    def create(self, automatic=False, now=None):
        with self.lock:
            now = now or datetime.now(STOCKHOLM)
            day = now.date().isoformat()
            if automatic and (
                not self.cfg["enabled"]
                or self.cfg["day"] == day
                or now.strftime("%H:%M") < self.cfg["clock"]
            ):
                return
            with closing(sqlite3.connect(self.path)) as src:
                if (
                    automatic
                    and src.execute("SELECT body FROM state").fetchone()[0] == "null"
                ):
                    return
                name = self.store(src, "auto" if automatic else "manual", now)
            self.save(last=name, error="", day=day if automatic else self.cfg["day"])
            if automatic:
                folder = self.folder(self.target)
                files = sorted(
                    f
                    for f in folder.glob(
                        "workflow-" + self.cfg["owner"] + "-auto-*.sqlite"
                    )
                    if FILENAME.fullmatch(f.name) and not f.is_symlink() and f.is_file()
                )
                older = [f for f in files if f.name != name]
                for old in older[: max(0, len(files) - self.cfg["keep"])]:
                    old.unlink()
            return name

    def clear_month(self, month, job_id, rev):
        """Rensa exakt ett jobb efter en verifierad kopia av samma revision."""
        if (
            not isinstance(month, str)
            or not re.fullmatch(r"20[0-9]{2}-(0[1-9]|1[0-2])", month)
            or type(job_id) is not int
            or job_id < 1
        ):
            raise BackupError("Välj en månad och ett jobb.")
        with self.lock, closing(sqlite3.connect(self.path)) as db, db:
            current, body = db.execute(
                "SELECT rev,body FROM state WHERE singleton=1"
            ).fetchone()
            if current != rev:
                raise BackupError("Schemat har ändrats. Ladda om sidan.")
            state = json.loads(body)
            validate_state(state)
            if int(month[:4]) in state["locked"]:
                raise BackupError("Året är låst.")
            before = len(state["passes"])
            state["passes"] = [
                p
                for p in state["passes"]
                if not (p["d"].startswith(month + "-") and p.get("jobId", 1) == job_id)
            ]
            removed = before - len(state["passes"])
            if not removed:
                raise BackupError("Inget att rensa för detta jobb och denna månad.")
            safety = self.store(db, "clear", datetime.now(STOCKHOLM))
            changed = db.execute(
                "UPDATE state SET body=?,rev=rev+1 WHERE singleton=1 AND rev=?",
                (json.dumps(state, allow_nan=False), current),
            )
            if changed.rowcount != 1:
                raise BackupError("Schemat ändrades under kopieringen. Ladda om sidan.")
        return {"rev": current + 1, "safety": safety, "removed": removed}

    def restore(self, blob, rev, digest):
        state = read_state(blob)
        if state is None:
            raise BackupError("Kopian innehåller inga sparade uppgifter.")
        fingerprint = hashlib.sha256(blob).hexdigest()
        if digest is None:
            return {
                "digest": fingerprint,
                "passes": len(state["passes"]),
                "tours": len(state["tours"]),
                "locked": len(state["locked"]),
            }
        if fingerprint != digest:
            raise BackupError("Kopian ändrades efter granskningen. Välj den igen.")
        with self.lock, closing(sqlite3.connect(self.path)) as db, db:
            current = db.execute("SELECT rev FROM state").fetchone()[0]
            if str(current) != str(rev):
                raise BackupError(
                    "Uppgifterna har ändrats. Ladda om sidan innan återställning."
                )
            safety = self.store(db, "before", datetime.now(STOCKHOLM))
            changed = db.execute(
                "UPDATE state SET body=?,rev=rev+1 WHERE singleton=1 AND rev=?",
                (json.dumps(state, allow_nan=False), current),
            )
            if changed.rowcount != 1:
                raise BackupError(
                    "Uppgifterna ändrades under kopieringen. Ladda om sidan."
                )
        return {"safety": safety}

    def run(self):
        while True:
            try:
                self.create(automatic=True)
                time.sleep(60)
            except (OSError, sqlite3.Error, BackupError, ValueError) as exc:
                message = (
                    str(exc)
                    if isinstance(exc, BackupError)
                    else "Automatisk kopiering misslyckades. Kontrollera mappens behörigheter och ledigt utrymme."
                )
                log.warning("%s", message)
                try:
                    with self.lock:
                        self.save(error=message)
                except sqlite3.Error:
                    log.warning("Kunde inte spara status för säkerhetskopian.")
                time.sleep(600)
