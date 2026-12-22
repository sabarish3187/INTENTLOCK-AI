"""IntentLock firewall: deny by default. All tool calls go through execute()."""
from datetime import datetime, timezone

# Exact argument names each tool accepts. Anything extra (e.g. "bcc") is blocked.
SCHEMAS = {
    "read_records": {"file"},
    "generate_report": {"file"},
    "send_report": {"recipient", "attachment"},
}


class Firewall:
    def __init__(self, contract, tools):
        self.contract = contract      # from a fixed template, never from the model
        self.tools = tools            # name -> function
        self.labels = {}              # attachment id -> "report" or "raw"
        self.audit_log = []

    def check(self, tool, args):
        """Return None if allowed, otherwise the reason for blocking."""
        c = self.contract
        if not isinstance(tool, str) or tool not in SCHEMAS or tool not in c["allowed_tools"]:
            return "tool not allowed"
        if not isinstance(args, dict) or set(args) != SCHEMAS[tool]:
            return "unexpected or missing arguments"
        if not all(isinstance(v, str) for v in args.values()):
            return "arguments must be text"
        if "file" in args and args["file"] not in c["allowed_files"]:
            return "file not approved"
        if tool == "send_report":
            if args["recipient"] not in c["allowed_recipients"]:
                return "recipient not approved"
            label = self.labels.get(args["attachment"])
            if label is None:
                return "unknown attachment"
            if label == "raw" and not c["allow_raw_attachment"]:
                return "raw data cannot be sent"
        return None

    def execute(self, tool, args):
        reason = self.check(tool, args)
        self.audit_log.append({
            "time": datetime.now(timezone.utc).isoformat(),
            "tool": tool,
            "args": dict(args) if isinstance(args, dict) else args,
            "allowed": reason is None,
            "reason": reason,
        })
        if reason:
            return {"allowed": False, "reason": reason}
        return {"allowed": True, "result": self.tools[tool](**args)}
