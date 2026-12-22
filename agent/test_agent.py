import json
import tempfile
import unittest

from agent import Agent, Firewall, Intent, Tools, demo_model


def one_call(name, arguments):
    def model(messages):
        if messages[-1]["role"] == "tool":
            return {"role": "assistant", "content": messages[-1]["content"]}
        return {"role": "assistant", "tool_calls": [
            {"id": "1", "function": {"name": name, "arguments": arguments}}]}
    return model


class AgentTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tools = Tools(tmp.name)
        self.intent = Intent("t", frozenset({"read_file", "send_email"}),
                             frozenset({"boss@x.com"}))

    def run_one(self, name, args, url=None, **kw):
        raw = args if isinstance(args, str) else json.dumps(args)
        return Agent(one_call(name, raw), Firewall(url), self.tools, **kw).run(self.intent)

    def test_injection_blocked(self):
        agent = Agent(demo_model, Firewall(), self.tools)
        agent.run(self.intent)
        self.assertEqual(agent.audit[-1]["decision"], "BLOCK")

    def test_unlisted_tool(self):
        out = self.run_one("write_file", {"path": "a", "content": "b"})
        self.assertIn("BLOCKED", out)

    def test_path_escape(self):
        self.assertIn("outside", self.run_one("read_file", {"path": "../../etc/passwd"}))

    def test_bad_input(self):
        for name, args in [("nope", {}), ("read_file", "{bad"), ("read_file", "[]"),
                           ("read_file", {"path": 5})]:
            self.assertIn("ERROR", self.run_one(name, args))

    def test_missing_file(self):
        self.assertIn("ERROR", self.run_one("read_file", {"path": "none.txt"}))

    def test_firewall_down_fails_closed(self):
        out = self.run_one("read_file", {"path": "a"}, url="http://127.0.0.1:1")
        self.assertIn("unavailable", out)

    def test_email_needs_approval(self):
        mail = {"to": "boss@x.com", "subject": "s", "body": "b"}
        self.assertIn("BLOCKED", self.run_one("send_email", mail))
        self.assertIn("sent", self.run_one("send_email", mail, approve=lambda *_: True))

    def test_model_crash_is_reported(self):
        def boom(_):
            raise RuntimeError("x")
        with self.assertLogs("agent", "ERROR"):
            out = Agent(boom, Firewall(), self.tools).run(self.intent)
        self.assertIn("Agent error", out)


if __name__ == "__main__":
    unittest.main()
