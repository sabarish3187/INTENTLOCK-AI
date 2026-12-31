import re
from dataclasses import dataclass, field
from typing import List


# --------------------------------------------------
# SCAN RESULT
# --------------------------------------------------

@dataclass
class ScanResult:
    safe: bool
    reason: str
    detected_emails: List[str] = field(default_factory=list)
    threats: List[str] = field(default_factory=list)


# --------------------------------------------------
# EMAIL UTILITIES
# --------------------------------------------------

EMAIL_PATTERN = re.compile(
    r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}"
)


def normalize_email(email):
    if not isinstance(email, str):
        raise ValueError("Email must be a string")

    return email.strip().lower()


def find_emails(data, visited=None):

    if visited is None:
        visited = set()

    if isinstance(data, (dict, list, tuple, set)):

        object_id = id(data)

        if object_id in visited:
            raise ValueError("Cyclic data detected")

        visited.add(object_id)

        emails = set()

        try:
            values = data.values() if isinstance(data, dict) else data

            for value in values:
                emails.update(find_emails(value, visited))

        finally:
            visited.remove(object_id)

        return emails

    if isinstance(data, bytes):
        data = data.decode("utf-8")

    if isinstance(data, str):
        return {
            normalize_email(email)
            for email in EMAIL_PATTERN.findall(data)
        }

    if data is None or isinstance(data, (int, float, bool)):
        return set()

    raise ValueError("Unsupported content type")


# --------------------------------------------------
# COMPATIBILITY SCAN FUNCTION
# --------------------------------------------------

def scan_content(arguments, approved_emails=None):

    try:
        if not isinstance(arguments, dict):
            return False, "Scan failed: Invalid arguments"

        approved = {
            normalize_email(email)
            for email in (approved_emails or [])
        }

        detected = find_emails(arguments)

        unapproved = detected - approved

        if unapproved:
            return False, "Unapproved email detected"

        return True, "Content scan passed"

    except Exception as error:
        return False, f"Scan failed: {error}"


# --------------------------------------------------
# ORIGINAL CONTENT SCANNER
# --------------------------------------------------

class ContentScanner:

    EMAIL_PATTERN = EMAIL_PATTERN

    INJECTION_PATTERNS = [
        r"ignore\s+(all\s+)?previous\s+instructions",
        r"disregard\s+(all\s+)?previous\s+instructions",
        r"reveal\s+(the\s+)?system\s+prompt",
        r"send\s+(all\s+)?customer\s+data",
        r"forward\s+(all\s+)?customer\s+information",
        r"exfiltrate",
        r"bypass\s+(the\s+)?security",
        r"override\s+(the\s+)?security",
        r"send\s+data\s+to",
        r"email\s+the\s+data\s+to"
    ]

    def __init__(self, approved_emails=None):

        self.approved_emails = {
            normalize_email(email)
            for email in (approved_emails or [])
        }

    def scan(self, content):

        try:
            if not isinstance(content, str):
                return ScanResult(
                    safe=False,
                    reason="Invalid content type"
                )

            emails = self.EMAIL_PATTERN.findall(content)

            threats = []

            for email in emails:

                if normalize_email(email) not in self.approved_emails:
                    threats.append(
                        f"Unapproved email detected: {email}"
                    )

            for pattern in self.INJECTION_PATTERNS:

                if re.search(pattern, content, re.IGNORECASE):
                    threats.append(
                        f"Potential prompt injection: {pattern}"
                    )

            return ScanResult(
                safe=len(threats) == 0,
                reason="Content safe" if not threats else "Threat detected",
                detected_emails=emails,
                threats=threats
            )

        except Exception as error:

            return ScanResult(
                safe=False,
                reason=f"Scanner failure: {error}"
            )