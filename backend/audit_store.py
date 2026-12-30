import sqlite3
import json
from datetime import datetime, timezone
from pathlib import Path


class AuditStore:

    def __init__(self, db_path="intentlock_audit.db"):

        self.db_path = str(db_path)

        self._initialize()

    def _connect(self):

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

    def log(
        self,
        tool_name,
        arguments,
        decision,
        reason
    ):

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
                INSERT INTO audit_logs
                (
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
