"""
IntentLock AI - SQLite Audit Store

Records firewall decisions securely.

Features:
- SQLite persistence
- UTC timestamps
- Email address masking
- Explicit connection closing
- Parameterized SQL queries
- Python standard library only
"""

import re
import sqlite3

from pathlib import Path
from datetime import datetime, timezone
from contextlib import closing


# Database location
DB_PATH = Path(__file__).with_name("audit.sqlite3")


# Email detection pattern
EMAIL_PATTERN = re.compile(
    r"(?<![\w@])"
    r"[A-Z0-9._%+\-]+@[A-Z0-9.-]+\.[A-Z]{2,}"
    r"(?![\w@])",
    re.IGNORECASE,
)


def mask(value):
    """
    Replace email addresses with a safe placeholder.
    """

    text = str(value)

    return EMAIL_PATTERN.sub(
        "[REDACTED_EMAIL]",
        text
    )


def connect(path=None):
    """
    Open a SQLite database connection.

    Creates the audit table if it does not exist.
    """

    database_path = path if path is not None else DB_PATH

    db = sqlite3.connect(
        str(database_path),
        timeout=5
    )

    try:

        db.execute(
            """
            CREATE TABLE IF NOT EXISTS decisions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                time TEXT NOT NULL,
                tool TEXT NOT NULL,
                decision TEXT NOT NULL,
                reason TEXT NOT NULL
            )
            """
        )

        db.commit()

        return db

    except Exception:

        db.close()
        raise


def record(tool, decision, reason, path=None):
    """
    Save a firewall decision.

    Arguments:
        tool: Tool name
        decision: ALLOW / BLOCK / ERROR
        reason: Explanation of decision
        path: Optional database path for testing
    """

    timestamp = datetime.now(
        timezone.utc
    ).isoformat()

    safe_tool = mask(tool)
    safe_decision = mask(decision)
    safe_reason = mask(reason)

    # closing() explicitly releases SQLite connections.
    # This prevents Windows temporary-file locking.

    with closing(connect(path)) as db:

        with db:

            db.execute(
                """
                INSERT INTO decisions (
                    time,
                    tool,
                    decision,
                    reason
                )
                VALUES (?, ?, ?, ?)
                """,
                (
                    timestamp,
                    safe_tool,
                    safe_decision,
                    safe_reason
                )
            )


def recent(limit=30, path=None):
    """
    Retrieve the most recent audit decisions.

    Returns:
        List of dictionaries containing:
        time, tool, decision, reason
    """

    limit = max(
        1,
        min(int(limit), 100)
    )

    with closing(connect(path)) as db:

        cursor = db.execute(
            """
            SELECT
                time,
                tool,
                decision,
                reason
            FROM decisions
            ORDER BY id DESC
            LIMIT ?
            """,
            (limit,)
        )

        rows = cursor.fetchall()

    return [
        {
            "time": row[0],
            "tool": row[1],
            "decision": row[2],
            "reason": row[3]
        }
        for row in rows
    ]
