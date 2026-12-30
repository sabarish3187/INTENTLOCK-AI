import os
import tempfile
import unittest

import checks
import db


class CheckTests(unittest.TestCase):
    def test_clean_report_passes(self):
        self.assertIsNone(checks.check_sensitive_data({"body": "Sales rose"}))

    def test_nested_customer_email_is_blocked(self):
        result = checks.check_sensitive_data({"rows": [{"c": "a@x.com"}]})
        self.assertEqual(result[0], "SENSITIVE_DATA")

    def test_only_approved_recipient_passes(self):
        ok = ["boss@company.com"]
        self.assertIsNone(checks.check_sensitive_data(
            {"to": "Boss@company.com"}, ok))
        self.assertIsNotNone(checks.check_sensitive_data(
            {"to": "evil@attacker.com"}, ok))


class DbTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        db.DB_PATH = os.path.join(self.tmp.name, "t.db")
        db.init()

    def tearDown(self):
        self.tmp.cleanup()

    def test_login(self):
        db.add_user("admin", "s3cret")
        self.assertTrue(db.check_user("admin", "s3cret"))
        self.assertFalse(db.check_user("admin", "wrong"))
        self.assertFalse(db.check_user("nobody", "s3cret"))

    def test_log_is_redacted_and_counted(self):
        db.log_event("report", "tool", {"to": "a@x.com"}, "BLOCK", "R", "why")
        self.assertNotIn("a@x.com", db.recent_events()[0]["arguments"])
        self.assertEqual(db.decision_counts(), {"BLOCK": 1})


if __name__ == "__main__":
    unittest.main()
