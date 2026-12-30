"""WorkFlow — lokal utvecklingsversion för en användare."""
import hmac
import io
import json
import os
import re
import secrets
import sqlite3
import threading
from contextlib import closing
from datetime import date
from ipaddress import ip_address
from pathlib import Path
from urllib.parse import urlsplit

from flask import (
    Flask,
    abort,
    jsonify,
    redirect,
    render_template,
    request,
    send_file,
    session,
)
from pypdf import PdfReader
from waitress import serve
from werkzeug.security import check_password_hash, generate_password_hash

from backups import LIMIT, BackupError, Backups, validate_state
from medvind import DAY, read_calendar
from report import create_report

app = Flask(__name__)
lan = os.environ.get("WF_LAN") == "1"
app.config.update(
    MAX_CONTENT_LENGTH=10 * 1024 * 1024,
    TRUSTED_HOSTS=None if lan else ["localhost", "127.0.0.1"],
    SECRET_KEY=secrets.token_bytes(32),
    SESSION_COOKIE_NAME="workflow_session",
    SESSION_COOKIE_SAMESITE="Strict",
)
root = Path(os.environ.get("WF_DATA", "data"))
root.mkdir(parents=True, exist_ok=True)
path = root / "workflow.sqlite"
with closing(sqlite3.connect(path)) as con:
    con.executescript("""
        CREATE TABLE IF NOT EXISTS state (
            singleton INTEGER PRIMARY KEY CHECK(singleton=1),
            rev INTEGER NOT NULL,
            body TEXT NOT NULL CHECK(json_valid(body))
        );
        INSERT OR IGNORE INTO state VALUES(1,0,'null');
        CREATE TABLE IF NOT EXISTS account (
            singleton INTEGER PRIMARY KEY CHECK(singleton=1),
            password_hash TEXT NOT NULL
        );
    """)


copies = Backups(path)


def login_tag(password_hash):
    # Koppla sessionen till aktuellt lösenord utan att lägga lösenordshashen i kakan.
    return hmac.digest(app.secret_key, password_hash.encode(), "sha256").hex()


def signed_in():
    tag = session.get("authenticated")
    if not isinstance(tag, str):
        return False
    with closing(sqlite3.connect(path)) as db:
        row = db.execute("SELECT password_hash FROM account WHERE singleton=1").fetchone()
    return bool(row and hmac.compare_digest(tag, login_tag(row[0])))


def password_error(password, repeat):
    if not 10 <= len(password) <= 256:
        return "Använd mellan 10 och 256 tecken."
    if password != repeat:
        return "Lösenorden stämmer inte överens."
    return ""


@app.before_request
def local():
    if request.endpoint == "restore_backup":
        request.max_content_length = LIMIT + 1024 * 64
    if lan and request.host.split(":")[0] != "localhost":
        try:
            ip_address(urlsplit(request.host_url).hostname)
        except ValueError:
            abort(400)
    if request.method in {"POST", "PUT"} and request.headers.get("Origin") != request.host_url.rstrip("/"):
        abort(403)
    if lan and request.endpoint not in {"login", "logo_svg", "logo_png"} and not signed_in():
        if request.path.startswith("/api/"):
            abort(401)
        return redirect("/login")


@app.route("/login", methods=["GET", "POST"])
def login():
    if not lan:
        return redirect("/")
    error = ""
    with closing(sqlite3.connect(path)) as db, db:
        row = db.execute("SELECT password_hash FROM account").fetchone()
        if request.method == "POST":
            password = request.form.get("password", "")
            creating = request.form.get("create") == "1"
            if creating != (row is None):
                return redirect("/login")
            if creating:
                error = password_error(password, request.form.get("repeat"))
                if not error:
                    password_hash = generate_password_hash(password)
                    if not db.execute("INSERT OR IGNORE INTO account VALUES (1, ?)",
                                      (password_hash,)).rowcount:
                        return redirect("/login")
            else:
                password_hash = row[0]
                if len(password) > 256 or not check_password_hash(password_hash, password):
                    error = "Fel lösenord."
            if not error:
                session.clear()
                session["authenticated"] = login_tag(password_hash)
                return redirect("/")
    return render_template("login.html", setup=row is None, error=error)


@app.post("/api/password")
def change_password():
    if not lan:
        abort(404)
    password = request.form.get("password", "")
    current = request.form.get("current", "")
    error = password_error(password, request.form.get("repeat"))
    if error:
        return jsonify(error=error), 400
    with closing(sqlite3.connect(path)) as db, db:
        old = db.execute("SELECT password_hash FROM account WHERE singleton=1").fetchone()[0]
        if len(current) > 256 or not check_password_hash(old, current):
            return jsonify(error="Nuvarande lösenord stämmer inte."), 400
        if current == password:
            return jsonify(error="Välj ett annat lösenord än det nuvarande."), 400
        new_hash = generate_password_hash(password)
        if not db.execute("UPDATE account SET password_hash=? WHERE singleton=1 AND password_hash=?",
                          (new_hash, old)).rowcount:
            abort(409)
    session.clear()
    session["authenticated"] = login_tag(new_hash)
    return jsonify(ok=True)


@app.post("/logout")
def logout():
    session.clear()
    return redirect("/login")


@app.after_request
def no_cache(response):
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Frame-Options"] = "DENY"
    return response


@app.get("/")
def index():
    return send_file("dist/index.html")


@app.get("/icon.svg")
def logo_svg():
    return app.send_static_file("icon.svg")


@app.get("/workflow.png")
@app.get("/favicon.ico")
def logo_png():
    return app.send_static_file("workflow.png")


@app.get("/api/state")
def read():
    with closing(sqlite3.connect(path)) as db:
        rev, body = db.execute("SELECT rev,body FROM state").fetchone()
    return jsonify(rev=rev, db=json.loads(body), lan=lan, backupWarning=copies.cfg["error"])


@app.put("/api/state")
def write():
    data = request.get_json()
    body = data.get("db")
    try:
        validate_state(body)
    except BackupError as err:
        return jsonify(error=str(err)), 400
    with closing(sqlite3.connect(path)) as db, db:
        changed = db.execute(
            "UPDATE state SET body=?,rev=rev+1 WHERE rev=?",
            (json.dumps(body, allow_nan=False), data.get("rev")),
        )
        if changed.rowcount != 1:
            abort(409)
    return jsonify(rev=data["rev"] + 1)


@app.post("/api/report")
def report():
    data = request.get_json()
    try:
        stream = create_report(data)
    except (AttributeError, KeyError, TypeError, ValueError, OverflowError):
        abort(400)
    return send_file(stream, mimetype="application/pdf", as_attachment=True,
                     download_name=f"WorkFlow-{int(data['year'])}.pdf")


@app.route("/api/backups", methods=["GET", "POST"])
def manage_backups():
    try:
        if request.method == "POST":
            data = request.get_json()
            if not isinstance(data, dict):
                abort(400)
            action = data.get("action")
            if action == "configure":
                copies.configure(data)
            elif action == "check":
                copies.check(data.get("target"))
                return jsonify(ok=True)
            elif action == "clearMonth":
                return jsonify(copies.clear_month(data.get("month"), data.get("jobId"), data.get("rev")))
            elif action == "create":
                copies.create()
            else:
                abort(400)
        return jsonify(copies.status())
    except BackupError as err:
        return jsonify(error=str(err)), 400
    except (OSError, sqlite3.Error):
        return jsonify(error="Mappen kunde inte användas. Kontrollera sökväg, skrivbehörighet och ledigt utrymme."), 400


@app.post("/api/backups/restore")
def restore_backup():
    try:
        if "file" in request.files:
            blob = request.files["file"].stream.read(LIMIT+1)
        else:
            blob = copies.file(request.form.get("target"), request.form.get("name", ""))
        return jsonify(copies.restore(blob, request.form.get("rev"), request.form.get("digest")))
    except BackupError as err:
        return jsonify(error=str(err)), 400
    except (OSError, sqlite3.Error):
        return jsonify(error="Kunde inte läsa kopian eller skapa skyddskopian. Inga uppgifter ändrades."), 400


@app.get("/api/backup")
def backup():
    with closing(sqlite3.connect(path)) as db:
        body = db.serialize()
    return send_file(io.BytesIO(body), mimetype="application/octet-stream", as_attachment=True,
                     download_name=f"workflow-{date.today()}.sqlite")


# Strikt första format. Rader med annan utformning måste granskas separat.
line_re = re.compile(
    r"(\d{4}-\d{2}-\d{2})\s+(\d{1,10})\s+([0-2]\d[:.]\d{2})"
    r"\s*(?:[-–—]|\s)\s*([0-2]\d[:.]\d{2})(?:\s+(?:rast\s+)?(\d{1,3})(?:\s*min)?)?", re.I
)


@app.post("/api/pdf")
def parse():
    rows, skipped = [], []
    try:
        reader = PdfReader(io.BytesIO(request.get_data()))
        raw = [page.extract_text() or "" for page in reader.pages]
        if any(DAY.search(text) or "medvind" in text.lower() for text in raw):
            layout = [page.extract_text(extraction_mode="layout", layout_mode_space_vertically=False)
                      for page in reader.pages]
            return jsonify(read_calendar(layout))
        for text in raw:
            for line in text.splitlines():
                line = line.strip()
                if not line:
                    continue
                match = line_re.fullmatch(line)
                if not match:
                    skipped.append(line[:140])
                    continue
                day, number, start, end, rest = match.groups()
                rows.append(dict(d=day, num=number, start=start.replace(".", ":"),
                                 end=end.replace(".", ":"), rest=int(rest) if rest else None))
    except Exception:
        return jsonify(error="PDF-filen kunde inte läsas."), 422
    return jsonify(rows=rows, skipped=skipped[:60], ignored=len(skipped))


if __name__ == "__main__":
    threading.Thread(target=copies.run, name="workflow-backup", daemon=True).start()
    serve(app, host=os.environ.get("WF_BIND", "127.0.0.1"), port=8717)
