"""
IntentLock AI - Firewall Security Tests

Tests:
- Approved tool execution
- Unauthorized email blocking
- Unknown tool blocking
- Scanner failures
- Audit database failures
- Fail-closed behavior
"""

import tempfile
import unittest

from pathlib import Path
from unittest.mock import patch

from backend.firewall import Firewall
from backend.audit_store import recent


class TestFirewall(unittest.TestCase):

    def setUp(self):
        """
        Create a temporary database and mock tool.

        Every test receives a fresh firewall instance.
        """

        self.temp_dir = tempfile.TemporaryDirectory()

        self.addCleanup(
            self.temp_dir.cleanup
        )

        self.audit_path = (
            Path(self.temp_dir.name) / "audit.db"
        )

        self.tool_calls = []

        def mock_tool(**kwargs):

            self.tool_calls.append(kwargs)

            return {
                "status": "success"
            }

        self.fw = Firewall(
            tools={
                "send_email": mock_tool,
                "create_report": mock_tool
            },
            permissions={
                "send_email",
                "create_report"
            },
            approved_emails={
                "team@example.com",
                "admin@company.com"
            },
            audit_path=self.audit_path
        )

    # TEST 1: Approved action executes

    def test_approved_action_executes(self):

        result = self.fw.execute(
            "create_report",
            {
                "title": "Weekly Report",
                "body": "Everything is working."
            }
        )

        self.assertEqual(
            result["decision"],
            "ALLOW"
        )

        self.assertEqual(
            len(self.tool_calls),
            1
        )

    # TEST 2: Unknown recipient blocked

    def test_unknown_recipient_blocked(self):

        result = self.fw.execute(
            "send_email",
            {
                "to": "attacker@unknown.com",
                "subject": "Confidential",
                "body": "Internal report"
            }
        )

        self.assertEqual(
            result["decision"],
            "BLOCK"
        )

        self.assertEqual(
            len(self.tool_calls),
            0
        )

    # TEST 3: Lookalike domain blocked

    def test_lookalike_domain_blocked(self):

        result = self.fw.execute(
            "send_email",
            {
                "to": "team@examp1e.com",
                "subject": "Report",
                "body": "Confidential data"
            }
        )

        self.assertEqual(
            result["decision"],
            "BLOCK"
        )

        self.assertEqual(
            self.tool_calls,
            []
        )

    # TEST 4: Uppercase approved email allowed

    def test_uppercase_email_allowed(self):

        result = self.fw.execute(
            "send_email",
            {
                "to": "TEAM@EXAMPLE.COM",
                "subject": "Status",
                "body": "Project update"
            }
        )

        self.assertEqual(
            result["decision"],
            "ALLOW"
        )

        self.assertEqual(
            len(self.tool_calls),
            1
        )

    # TEST 5: Email hidden in body blocked

    def test_email_in_body_blocked(self):

        result = self.fw.execute(
            "send_email",
            {
                "to": "team@example.com",
                "subject": "Customer Report",
                "body": (
                    "Customer email: "
                    "customer@external.com"
                )
            }
        )

        self.assertEqual(
            result["decision"],
            "BLOCK"
        )

        self.assertEqual(
            self.tool_calls,
            []
        )

    # TEST 6: Nested arguments blocked

    def test_nested_arguments_blocked(self):

        result = self.fw.execute(
            "create_report",
            {
                "title": "Customer Report",
                "body": "Summary",
                "attachments": [
                    {
                        "content": (
                            "private@external.com"
                        )
                    }
                ]
            }
        )

        self.assertEqual(
            result["decision"],
            "BLOCK"
        )

        self.assertEqual(
            self.tool_calls,
            []
        )

    # TEST 7: Unknown tool blocked

    def test_unknown_tool_blocked(self):

        result = self.fw.execute(
            "delete_database",
            {}
        )

        self.assertEqual(
            result["decision"],
            "BLOCK"
        )

        self.assertEqual(
            self.tool_calls,
            []
        )

    # TEST 8: Scanner exception blocks action

    def test_scanner_exception_blocks(self):

        with patch(
            "backend.firewall.scan_content",
            side_effect=RuntimeError(
                "Scanner crashed"
            )
        ):

            result = self.fw.execute(
                "send_email",
                {
                    "to": "team@example.com",
                    "subject": "Report",
                    "body": "Safe content"
                }
            )

        self.assertEqual(
            result["decision"],
            "BLOCK"
        )

        self.assertEqual(
            self.tool_calls,
            []
        )

    # TEST 9: Audit failure blocks action

    def test_audit_failure_blocks(self):

        with patch(
            "backend.firewall.audit_store.record",
            side_effect=OSError(
                "Database unavailable"
            )
        ):

            result = self.fw.execute(
                "create_report",
                {
                    "title": "Report",
                    "body": "Safe content"
                }
            )

        self.assertEqual(
            result["decision"],
            "BLOCK"
        )

        self.assertEqual(
            self.tool_calls,
            []
        )

    # TEST 10: Invalid arguments blocked

    def test_invalid_arguments_blocked(self):

        result = self.fw.execute(
            "send_email",
            "invalid arguments"
        )

        self.assertEqual(
            result["decision"],
            "BLOCK"
        )

        self.assertEqual(
            self.tool_calls,
            []
        )

    # TEST 11: Allowed action recorded

    def test_allowed_action_audited(self):

        self.fw.execute(
            "create_report",
            {
                "title": "Report",
                "body": "Safe content"
            }
        )

        logs = recent(
            path=self.audit_path
        )

        self.assertEqual(
            logs[0]["decision"],
            "ALLOW"
        )

    # TEST 12: Blocked action recorded

    def test_blocked_action_audited(self):

        self.fw.execute(
            "send_email",
            {
                "to": "attacker@unknown.com",
                "subject": "Report",
                "body": "Confidential"
            }
        )

        logs = recent(
            path=self.audit_path
        )

        self.assertEqual(
            logs[0]["decision"],
            "BLOCK"
        )

    # TEST 13: Tool execution failure

    def test_tool_execution_failure(self):

        def failing_tool(**kwargs):
            raise RuntimeError(
                "Tool execution failed"
            )

        self.fw._tools["create_report"] = (
            failing_tool
        )

        result = self.fw.execute(
            "create_report",
            {
                "title": "Report",
                "body": "Safe content"
            }
        )

        self.assertEqual(
            result["decision"],
            "ERROR"
        )

        self.assertIsNone(
            result["result"]
        )


if __name__ == "__main__":
    unittest.main()
