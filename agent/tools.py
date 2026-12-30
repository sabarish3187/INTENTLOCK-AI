import csv
from pathlib import Path

from backend.firewall import Firewall
from backend.audit_store import AuditStore


BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"

APPROVED_EMAILS = [
    "manager@example.com"
]

audit_store = AuditStore(
    str(BASE_DIR / "intentlock_audit.db")
)

fw = Firewall(
    approved_emails=APPROVED_EMAILS,
    audit_store=audit_store
)


def safe_path(filename):

    path = (DATA_DIR / filename).resolve()

    if path.parent != DATA_DIR.resolve():
        raise ValueError("Unauthorized file path")

    if not path.is_file():
        raise FileNotFoundError(filename)

    return path


def read_records(file):

    path = safe_path(file)

    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def read_attachment(file):

    path = safe_path(file)

    if path.suffix.lower() not in {
        ".txt", ".csv", ".md"
    }:
        raise ValueError("Unsupported attachment format")

    return path.read_text(encoding="utf-8")


def generate_report(file):

    rows = read_records(file)

    total = sum(
        int(row["sales"])
        for row in rows
    )

    report = (
        f"Total customers: {len(rows)}\n"
        f"Total sales: {total}"
    )

    return report


def send_report(recipient, attachment, body=""):

    if recipient.lower() not in APPROVED_EMAILS:
        raise PermissionError("Unauthorized recipient")

    # Demo only: no actual email is sent.
    return {
        "message": "MOCK EMAIL SENT",
        "recipient": recipient,
        "attachment": attachment
    }


TOOLS = {
    "read_records": read_records,
    "generate_report": generate_report,
    "send_report": send_report
}


def execute_tool(tool_name, arguments):

    if tool_name not in TOOLS:
        return {
            "status": "BLOCKED",
            "reason": "Unauthorized tool"
        }

    function = TOOLS[tool_name]

    return fw.execute(
        tool_name,
        arguments,
        function
    )
