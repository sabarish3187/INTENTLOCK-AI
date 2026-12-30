# backend/content_scan.py

import re
import unicodedata
from collections.abc import Mapping

EMAIL_PATTERN = re.compile(
    r"(?<![\w@])"
    r"[A-Z0-9._%+\-]+@[A-Z0-9.-]+\.[A-Z]{2,}"
    r"(?![\w@])",
    re.IGNORECASE,
)


class ContentScanError(Exception):
    """Raised when tool arguments cannot be safely scanned."""


def normalize_email(email):
    """Normalize email addresses before comparison."""
    if not isinstance(email, str):
        raise ContentScanError("Email address must be a string")

    return unicodedata.normalize("NFKC", email).casefold()


def find_emails(value):
    """Recursively find email addresses in tool arguments."""
    if isinstance(value, str):
        normalized = unicodedata.normalize("NFKC", value)
        return set(EMAIL_PATTERN.findall(normalized))

    if isinstance(value, bytes):
        try:
            return find_emails(value.decode("utf-8"))
        except UnicodeDecodeError as exc:
            raise ContentScanError(
                "Unable to decode attachment content"
            ) from exc

    if isinstance(value, Mapping):
        found = set()

        for key, item in value.items():
            found.update(find_emails(key))
            found.update(find_emails(item))

        return found

    if isinstance(value, (list, tuple, set, frozenset)):
        found = set()

        for item in value:
            found.update(find_emails(item))

        return found

    if value is None or isinstance(value, (int, float, bool)):
        return set()

    raise ContentScanError(
        f"Unsupported argument type: {type(value).__name__}"
    )


def scan_content(arguments, approved_emails):
    """
    Scan tool arguments for unapproved email addresses.

    Returns:
        (True, "Content scan passed")
        or
        (False, "Unapproved email address detected")

    Scanner errors also result in denial.
    """
    try:
        approved = {
            normalize_email(email)
            for email in approved_emails
        }

        detected = find_emails(arguments)

        for email in detected:
            if normalize_email(email) not in approved:
                return False, "Unapproved email address detected"

        return True, "Content scan passed"

    except Exception:
        return False, "Content scan failed: unable to verify content"
