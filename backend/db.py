"""All SQLite access. Every query is parameterised."""
import sqlite3
import threading


class Database:
    def __init__(self, path=":memory:"):
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(path, check_same_thread=False)
        with self._lock, self._conn:
            self._conn.execute(
                "CREATE TABLE IF NOT EXISTS approvals ("
                "id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, status TEXT NOT NULL)")
            self._conn.execute(
                "CREATE TABLE IF NOT EXISTS audit ("
                "id INTEGER PRIMARY KEY, tool TEXT, decision TEXT, reason TEXT, "
                "at TEXT DEFAULT CURRENT_TIMESTAMP)")

    def _write(self, sql, params):
        with self._lock, self._conn:
            return self._conn.execute(sql, params).rowcount

    def add_approval(self, approval_id, fingerprint):
        self._write("INSERT INTO approvals VALUES (?, ?, ?)",
                    (approval_id, fingerprint, "pending"))

    def approve(self, approval_id):
        return self._write(
            "UPDATE approvals SET status = ? WHERE id = ? AND status = ?",
            ("approved", approval_id, "pending")) == 1

    def use_approval(self, approval_id, fingerprint):
        """One atomic update, so an approval can only be used once."""
        return self._write(
            "UPDATE approvals SET status = ? "
            "WHERE id = ? AND fingerprint = ? AND status = ?",
            ("used", approval_id, fingerprint, "approved")) == 1

    def log(self, tool, decision, reason):
        self._write("INSERT INTO audit (tool, decision, reason) VALUES (?, ?, ?)",
                    (tool, decision, reason))

    def history(self):
        with self._lock:
            rows = self._conn.execute(
                "SELECT tool, decision, reason, at FROM audit ORDER BY id").fetchall()
        return [dict(zip(("tool", "decision", "reason", "at"), r)) for r in rows]
