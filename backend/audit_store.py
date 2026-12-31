import sqlite3
import json
from datetime import datetime, timezone


class AuditStore:

    def __init__(self, db_path="intentlock_audit.db"):
        self.db_path = str(db_path)

        self.memory_uri = None
        self.memory_connection = None

        if self.db_path == ":memory:":
            self.memory_uri = (
                f"file:intentlock_audit_{id(self)}"
                "?mode=memory&cache=shared"
            )

            # Keep one connection alive so the shared
            # in-memory database continues to exist.
            self.memory_connection = sqlite3.connect(
                self.memory_uri,
                uri=True
            )

        self._initialize()

    def _connect(self):

        if self.memory_uri:
            return sqlite3.connect(
                self.memory_uri,
                uri=True
            )

        return sqlite3.connect(self.db_path)

    def _initialize(self):

        with self._connect() as conn:

            conn.execute("""
                CREATE TABLE IF NOT EXISTS audit_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    tool_name TEXT NOT NULL,
                    arguments TEXT,
                    decision TEXT NOT NULL,
                    reason TEXT,
                    timestamp TEXT NOT NULL
                )
            """)

    def log(self, tool_name, arguments, decision, reason):

        timestamp = datetime.now(
            timezone.utc
        ).isoformat()

        if not isinstance(arguments, str):
            arguments = json.dumps(
                arguments,
                default=str
            )

        with self._connect() as conn:

            conn.execute("""
                INSERT INTO audit_logs (
                    tool_name,
                    arguments,
                    decision,
                    reason,
                    timestamp
                )
                VALUES (?, ?, ?, ?, ?)
            """, (
                tool_name,
                arguments,
                decision,
                reason,
                timestamp
            ))

    def get_logs(self, limit=100):

        with self._connect() as conn:

            cursor = conn.execute("""
                SELECT *
                FROM audit_logs
                ORDER BY id DESC
                LIMIT ?
            """, (limit,))

            return cursor.fetchall()

    def clear_logs(self):

        with self._connect() as conn:

            conn.execute(
                "DELETE FROM audit_logs"
            )