import re
from dataclasses import dataclass, field
from typing import List


@dataclass
class ScanResult:
    safe: bool
    reason: str
    detected_emails: List[str] = field(default_factory=list)
    threats: List[str] = field(default_factory=list)


class ContentScanner:

    EMAIL_PATTERN = re.compile(
        r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}"
    )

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
            email.lower()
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
                if email.lower() not in self.approved_emails:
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
