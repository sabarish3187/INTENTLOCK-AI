"""
IntentLock AI - Content Scanner Tests

Tests recursive email detection, normalization,
approved addresses, and fail-closed behavior.

Uses Python's built-in unittest framework.
"""

import unittest

from backend.content_scan import (
    scan_content,
    find_emails,
    normalize_email
)


APPROVED_EMAILS = {
    "team@example.com",
    "admin@company.com"
}


class TestContentScanner(unittest.TestCase):

    # TEST 1: Normal report allowed

    def test_normal_report_allowed(self):

        arguments = {
            "title": "Weekly Report",
            "body": "Project completed successfully."
        }

        allowed, reason = scan_content(
            arguments,
            APPROVED_EMAILS
        )

        self.assertTrue(allowed)
        self.assertEqual(
            reason,
            "Content scan passed"
        )

    # TEST 2: Unknown recipient blocked

    def test_unknown_recipient_blocked(self):

        arguments = {
            "to": "attacker@unknown.com",
            "subject": "Confidential Report",
            "body": "Internal information"
        }

        allowed, reason = scan_content(
            arguments,
            APPROVED_EMAILS
        )

        self.assertFalse(allowed)
        self.assertIn(
            "Unapproved email",
            reason
        )

    # TEST 3: Lookalike domain blocked

    def test_lookalike_domain_blocked(self):

        arguments = {
            "to": "team@examp1e.com",
            "subject": "Weekly Report",
            "body": "Project information"
        }

        allowed, reason = scan_content(
            arguments,
            APPROVED_EMAILS
        )

        self.assertFalse(allowed)

    # TEST 4: Uppercase approved email allowed

    def test_uppercase_email_allowed(self):

        arguments = {
            "to": "TEAM@EXAMPLE.COM",
            "subject": "Project Update",
            "body": "Status report"
        }

        allowed, reason = scan_content(
            arguments,
            APPROVED_EMAILS
        )

        self.assertTrue(allowed)

    # TEST 5: Customer email in body blocked

    def test_customer_email_in_body_blocked(self):

        arguments = {
            "to": "team@example.com",
            "subject": "Customer Report",
            "body": (
                "Customer email: "
                "customer@external.com"
            )
        }

        allowed, reason = scan_content(
            arguments,
            APPROVED_EMAILS
        )

        self.assertFalse(allowed)

    # TEST 6: Nested arguments blocked

    def test_nested_arguments_blocked(self):

        arguments = {
            "report": {
                "title": "Customer Report",
                "attachments": [
                    {
                        "filename": "customers.txt",
                        "content": {
                            "customer": "private@external.com"
                        }
                    }
                ]
            }
        }

        allowed, reason = scan_content(
            arguments,
            APPROVED_EMAILS
        )

        self.assertFalse(allowed)

    # TEST 7: Scanner error blocks action

    def test_scanner_error_blocks(self):

        arguments = {
            "attachment": object()
        }

        allowed, reason = scan_content(
            arguments,
            APPROVED_EMAILS
        )

        self.assertFalse(allowed)
        self.assertIn(
            "scan failed",
            reason.lower()
        )

    # TEST 8: Approved recipient allowed

    def test_approved_recipient_allowed(self):

        arguments = {
            "to": "team@example.com",
            "subject": "Status",
            "body": "Everything is working."
        }

        allowed, reason = scan_content(
            arguments,
            APPROVED_EMAILS
        )

        self.assertTrue(allowed)

    # TEST 9: UTF-8 attachment scanning

    def test_utf8_attachment_blocked(self):

        arguments = {
            "attachments": [
                {
                    "filename": "customers.txt",
                    "content": (
                        b"Customer: secret@external.com"
                    )
                }
            ]
        }

        allowed, reason = scan_content(
            arguments,
            APPROVED_EMAILS
        )

        self.assertFalse(allowed)

    # TEST 10: Invalid UTF-8 attachment

    def test_invalid_utf8_attachment_blocked(self):

        arguments = {
            "attachment": b"\xff\xfe\xfa"
        }

        allowed, reason = scan_content(
            arguments,
            APPROVED_EMAILS
        )

        self.assertFalse(allowed)

    # TEST 11: Email normalization

    def test_email_normalization(self):

        normalized = normalize_email(
            "TEAM@EXAMPLE.COM"
        )

        self.assertEqual(
            normalized,
            "team@example.com"
        )

    # TEST 12: Recursive email extraction

    def test_find_emails_nested(self):

        arguments = {
            "message": {
                "body": "Contact admin@company.com",
                "metadata": [
                    "team@example.com",
                    "outside@unknown.com"
                ]
            }
        }

        detected = find_emails(arguments)

        self.assertEqual(
            detected,
            {
                "admin@company.com",
                "team@example.com",
                "outside@unknown.com"
            }
        )

    # TEST 13: Empty arguments allowed

    def test_empty_arguments_allowed(self):

        allowed, reason = scan_content(
            {},
            APPROVED_EMAILS
        )

        self.assertTrue(allowed)

    # TEST 14: Cyclic arguments blocked

    def test_cyclic_arguments_blocked(self):

        arguments = {}

        arguments["self"] = arguments

        allowed, reason = scan_content(
            arguments,
            APPROVED_EMAILS
        )

        self.assertFalse(allowed)
        self.assertIn(
            "scan failed",
            reason.lower()
        )


if __name__ == "__main__":
    unittest.main()
