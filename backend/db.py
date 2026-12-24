"""SQLite storage: users, test documents and the audit log."""
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
from contextlib import closing

try:
    from .checks import redact
except ImportError:
    from checks import redact

DB_PATH = os.environ.get("INTENTLOCK_DB", "intentlock.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS users(
  username TEXT PRIMARY KEY, salt BLOB NOT NULL, hash BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS documents(
  id INTEGER PRIMARY KEY, username TEXT, content TEXT NOT NULL,
  created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS audit_log(
  id INTEGER PRIMARY KEY, time TEXT DEFAULT CURRENT_TIMESTAMP,
  task TEXT, tool TEXT, arguments TEXT,
  decision TEXT, rule TEXT, reason TEXT);
"""


def _run(sql, params=()):
    with closing(sqlite3.connect(DB_PATH)) as con:
        con.row_factory = sqlite3.Row
        with con:
            cur = con.execute(sql, params)
            return cur.lastrowid, [dict(r) for r in cur.fetchall()]


def init():
    with closing(sqlite3.connect(DB_PATH)) as con:
        con.executescript(SCHEMA)


def _hash(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)


def add_user(username, password):
    salt = secrets.token_bytes(16)
    _run("INSERT INTO users VALUES(?,?,?)",
         (username, salt, _hash(password, salt)))


def check_user(username, password):
    _, rows = _run("SELECT salt, hash FROM users WHERE username=?", (username,))
    return bool(rows) and hmac.compare_digest(
        rows[0]["hash"], _hash(password, rows[0]["salt"]))


def save_document(username, content):
    return _run("INSERT INTO documents(username, content) VALUES(?,?)",
                (username, content))[0]


def log_event(task, tool, arguments, decision, rule, reason):
    _run("INSERT INTO audit_log(task,tool,arguments,decision,rule,reason) "
         "VALUES(?,?,?,?,?,?)",
         (redact(task), tool, json.dumps(redact(arguments), default=str),
          decision, rule, redact(reason)))


def recent_events(limit=50):
    return _run("SELECT * FROM audit_log ORDER BY id DESC LIMIT ?", (limit,))[1]


def decision_counts():
    _, rows = _run("SELECT decision, COUNT(*) AS n FROM audit_log "
                   "GROUP BY decision")
    return {r["decision"]: r["n"] for r in rows}
