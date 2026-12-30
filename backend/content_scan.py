"""
IntentLock AI - Content Security Scanner

Recursively scans AI agent tool arguments for
unauthorized email addresses.

Security principle: Fail closed.
"""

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
    """Raised when content cannot be safely scanned."""


def normalize_email(email):
    """Normalize an email address for comparison."""

    if not isinstance(email, str):
        raise ContentScanError(
            "Email address must be a string"
        )

    return unicodedata.normalize(
        "NFKC", email
    ).casefold()


def find_emails(value, visited=None):
    """
    Recursively find email addresses in tool arguments.
    """

    if visited is None:
        visited = set()

    if isinstance(value, str):

        normalized = unicodedata.normalize(
            "NFKC", value
        )

        return {
            normalize_email(email)
            for email in EMAIL_PATTERN.findall(normalized)
        }

    if isinstance(value, bytes):

        try:
            decoded = value.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise ContentScanError(
                "Unable to decode attachment content"
            ) from exc

        return find_emails(decoded, visited)

    if isinstance(value, Mapping):

        if id(value) in visited:
            raise ContentScanError(
                "Cyclic arguments detected"
            )

        visited.add(id(value))

        found = set()

        try:
            for key, item in value.items():

                found.update(
                    find_emails(key, visited)
                )

                found.update(
                    find_emails(item, visited)
                )

        finally:
            visited.remove(id(value))

        return found

    if isinstance(
        value,
        (list, tuple, set, frozenset)
    ):

        if id(value) in visited:
            raise ContentScanError(
                "Cyclic arguments detected"
            )

        visited.add(id(value))

        found = set()

        try:
            for item in value:

                found.update(
                    find_emails(item, visited)
                )

        finally:
            visited.remove(id(value))

        return found

    if value is None or type(value) in (
        int, float, bool
    ):
        return set()

    raise ContentScanError(
        "Unsupported argument content"
    )


def scan_content(arguments, approved_emails):
    """
    Check tool arguments against approved email addresses.

    Returns:
        (True, "Content scan passed")
        or
        (False, reason)

    Scanner errors always result in denial.
    """

    try:

        approved = {
            normalize_email(email)
            for email in approved_emails
        }

        detected = find_emails(arguments)

        unauthorized = detected - approved

        if unauthorized:

            return (
                False,
                "Unapproved email address detected"
            )

        return (
            True,
            "Content scan passed"
        )

    except Exception:

        return (
            False,
            "Content scan failed; action denied"
        )
