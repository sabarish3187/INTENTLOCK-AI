"""Sensitive-data check, to be called inside the firewall before a tool runs."""
import re

EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+")


def find_emails(value):
    """Return every email address in a string, dict or list, lowercased."""
    if isinstance(value, str):
        return {m.lower() for m in EMAIL.findall(value)}
    if isinstance(value, dict):
        value = list(value.keys()) + list(value.values())
    if isinstance(value, (list, tuple, set)):
        return set().union(*(find_emails(v) for v in value))
    return set()


def check_sensitive_data(arguments, approved_emails=()):
    """Return (rule, reason) to block, or None if this check passes.

    approved_emails must come from server configuration, never from the model.
    """
    extra = find_emails(arguments) - {e.lower() for e in approved_emails}
    if extra:
        return ("SENSITIVE_DATA",
                f"{len(extra)} unapproved email address(es) in the arguments")
    return None


def redact(value):
    """Hide email addresses before anything is written to the audit log."""
    if isinstance(value, str):
        return EMAIL.sub("[email]", value)
    if isinstance(value, dict):
        return {redact(k): redact(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [redact(v) for v in value]
    return value
