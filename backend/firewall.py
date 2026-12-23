"""Zero-trust action firewall: deny unless the task's intent allows it."""
import hashlib
import json
import re
import unicodedata
import uuid

from db import Database

ALLOW = "ALLOW"
BLOCK = "BLOCK"
PENDING = "APPROVAL_REQUIRED"

EMAIL_RE = re.compile(r"[\w.%+-]+@[\w-]+(?:\.[\w-]+)+")


def contains_email(value):
    """Search every string inside nested dicts and lists."""
    if isinstance(value, str):
        return bool(EMAIL_RE.search(unicodedata.normalize("NFKC", value)))
    if isinstance(value, dict):
        return any(contains_email(x) for pair in value.items() for x in pair)
    if isinstance(value, list):
        return any(contains_email(x) for x in value)
    return False


class Firewall:
    def __init__(self, tools, allowed_tools, allowed_recipients=(),
                 needs_approval=(), db=None):
        """tools: {name: function}. The rest describes what the user asked for."""
        self.tools = dict(tools)
        self.allowed_tools = set(allowed_tools)
        self.allowed_recipients = {r.lower() for r in allowed_recipients}
        self.needs_approval = set(needs_approval)
        self.db = db or Database()

    def execute(self, tool, args=None, approval_id=None):
        """Return {decision, reason, result, approval_id}."""
        try:
            payload = json.dumps([tool, {} if args is None else args], sort_keys=True)
            tool, args = json.loads(payload)  # run exactly what was checked
        except (TypeError, ValueError, RecursionError):
            return self._reply(str(tool), BLOCK, "arguments are not valid JSON data")
        if not isinstance(tool, str) or tool not in self.tools:
            return self._reply(str(tool), BLOCK, "unknown tool")
        if tool not in self.allowed_tools:
            return self._reply(tool, BLOCK, "tool is outside the task's intent")
        if not isinstance(args, dict):
            return self._reply(tool, BLOCK, "arguments must be an object")

        content = dict(args)
        if "to" in content:
            to = content.pop("to")
            if not isinstance(to, str) or to.lower() not in self.allowed_recipients:
                return self._reply(tool, BLOCK, "recipient is not approved")
        if contains_email(content):
            return self._reply(tool, BLOCK, "content contains an email address")

        if tool in self.needs_approval:
            fingerprint = hashlib.sha256(payload.encode()).hexdigest()
            if approval_id is None:
                new_id = uuid.uuid4().hex
                self.db.add_approval(new_id, fingerprint)
                return self._reply(tool, PENDING, "waiting for human approval",
                                   approval_id=new_id)
            if not self.db.use_approval(str(approval_id), fingerprint):
                return self._reply(tool, BLOCK,
                                   "approval is invalid, changed or already used")

        self.db.log(tool, ALLOW, "passed all rules")
        return {"decision": ALLOW, "reason": "passed all rules",
                "result": self.tools[tool](**args), "approval_id": approval_id}

    def approve(self, approval_id):
        """Call only from a human action, never from the agent."""
        return self.db.approve(approval_id)

    def _reply(self, tool, decision, reason, approval_id=None):
        self.db.log(tool, decision, reason)
        return {"decision": decision, "reason": reason,
                "result": None, "approval_id": approval_id}
