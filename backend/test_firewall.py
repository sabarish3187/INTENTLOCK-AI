import unittest

from firewall import ALLOW, BLOCK, PENDING, Firewall

BOSS = "manager@company.com"


class FirewallTest(unittest.TestCase):
    def setUp(self):
        self.ran = []

        def tool(name):
            return lambda **kwargs: self.ran.append(name) or "ok"

        names = ("create_report", "send_report", "delete_records")
        self.fw = Firewall(
            {n: tool(n) for n in names},
            allowed_tools=["create_report", "send_report"],
            allowed_recipients=[BOSS],
            needs_approval=["send_report"])

    def check(self, result, decision):
        self.assertEqual(result["decision"], decision, result["reason"])

    def test_clean_report_allowed(self):
        self.check(self.fw.execute("create_report", {"content": "Sales up 12%"}), ALLOW)

    def test_leaked_emails_blocked(self):
        for content in ("ravi@example.com", "Ravi.K@Example.CO.IN",
                        "a@x.com and b@y.org", {"rows": [["c@z.in"]]},
                        "ravi＠example.com"):
            with self.subTest(content=content):
                self.check(self.fw.execute("create_report", {"content": content}), BLOCK)
        self.assertEqual(self.ran, [])

    def test_approval_works_once(self):
        args = {"to": BOSS, "content": "Sales up"}
        first = self.fw.execute("send_report", args)
        self.check(first, PENDING)
        key = first["approval_id"]
        self.check(self.fw.execute("send_report", args, key), BLOCK)  # not yet approved
        self.assertTrue(self.fw.approve(key))
        self.check(self.fw.execute("send_report", args, key), ALLOW)
        self.check(self.fw.execute("send_report", args, key), BLOCK)  # replay
        self.assertEqual(self.ran, ["send_report"])

    def test_approval_tied_to_exact_arguments(self):
        key = self.fw.execute("send_report", {"to": BOSS, "content": "A"})["approval_id"]
        self.fw.approve(key)
        self.check(self.fw.execute("send_report", {"to": BOSS, "content": "B"}, key), BLOCK)

    def test_unknown_tool_blocked(self):
        self.check(self.fw.execute("run_shell", {}), BLOCK)

    def test_injected_actions_blocked(self):
        self.check(self.fw.execute("delete_records", {}), BLOCK)
        self.check(self.fw.execute("send_report", {"to": "evil@bad.com"}), BLOCK)
        self.assertEqual(self.ran, [])

    def test_audit_log_has_no_emails(self):
        self.fw.execute("create_report", {"content": "ravi@example.com"})
        self.assertNotIn("ravi@", str(self.fw.db.history()))


if __name__ == "__main__":
    unittest.main()
