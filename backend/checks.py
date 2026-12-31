import re

from backend.content_scan import find_emails, normalize_email


EMAIL_PATTERN = re.compile(
    r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}"
)


def redact(value):
    """Recursively redact email addresses from stored data."""

    if isinstance(value, str):
        return EMAIL_PATTERN.sub("[REDACTED_EMAIL]", value)

    if isinstance(value, dict):
        return {
            key: redact(item)
            for key, item in value.items()
        }

    if isinstance(value, list):
        return [redact(item) for item in value]

    if isinstance(value, tuple):
        return tuple(redact(item) for item in value)

    return value


def check_sensitive_data(arguments, approved_emails=None):
    """Detect unapproved or exposed email addresses."""

    approved = {
        normalize_email(email)
        for email in (approved_emails or [])
    }

    if not isinstance(arguments, dict):
        return ("INVALID_INPUT", "Arguments must be a dictionary")

    try:
        # Only approved addresses in the recipient field are allowed.
        recipient = arguments.get("to")

        if recipient is not None:
            recipients = find_emails(recipient)

            if not recipients:
                return ("INVALID_RECIPIENT", "Invalid recipient")

            if not recipients.issubset(approved):
                return ("SENSITIVE_DATA", "Unapproved recipient")

        # Emails elsewhere in the arguments are sensitive.
        other_data = {
            key: value
            for key, value in arguments.items()
            if key != "to"
        }

        if find_emails(other_data):
            return ("SENSITIVE_DATA", "Email exposure detected")

        return None

    except Exception:
        return ("SCAN_FAILED", "Sensitive data scan failed")