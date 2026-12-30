"""
IntentLock AI - Security Firewall

Checks every AI-agent action before execution.

Security principles:
- Deny by default
- Never trust agent-generated permissions
- Scan all tool arguments
- Fail closed on security errors
"""

from .content_scan import scan_content
from . import audit_store


class Firewall:

    def __init__(
        self,
        tools,
        permissions,
        approved_emails,
        audit_path=None
    ):
        """
        Security configuration comes from trusted code,
        never from the AI agent.
        """

        self._tools = dict(tools)
        self._permissions = frozenset(permissions)
        self._approved = frozenset(approved_emails)
        self._audit_path = audit_path

    def execute(self, tool_name, arguments):
        """
        Authorize an AI-agent tool call.

        Returns:
            {
                "decision": "ALLOW" or "BLOCK" or "ERROR",
                "reason": str,
                "result": object or None
            }
        """

        decision = "BLOCK"
        reason = "Denied by default"

        try:

            # STEP 1: Verify tool permission

            if (
                not isinstance(tool_name, str)
                or tool_name not in self._permissions
            ):
                reason = "Tool is not approved"

            # STEP 2: Verify tool implementation

            elif tool_name not in self._tools:
                reason = "Tool implementation is unavailable"

            # STEP 3: Validate argument structure

            elif not isinstance(arguments, dict):
                reason = "Tool arguments must be an object"

            else:

                # STEP 4: Scan all tool arguments

                safe, scan_reason = scan_content(
                    arguments,
                    self._approved
                )

                if not safe:
                    reason = scan_reason

                else:

                    # STEP 5: Audit before execution
                    # If auditing fails, execution is blocked.

                    audit_store.record(
                        tool_name,
                        "ALLOW",
                        "Authorized tool call",
                        self._audit_path
                    )

                    # STEP 6: Execute approved tool

                    try:

                        result = self._tools[
                            tool_name
                        ](**arguments)

                        return {
                            "decision": "ALLOW",
                            "reason": "Authorized tool call",
                            "result": result
                        }

                    except Exception:

                        return {
                            "decision": "ERROR",
                            "reason": "Tool execution failed",
                            "result": None
                        }

        except Exception:

            reason = (
                "Security check or audit failed; "
                "action denied"
            )

        # STEP 7: Audit blocked decisions

        try:

            audit_store.record(
                str(tool_name),
                "BLOCK",
                reason,
                self._audit_path
            )

        except Exception:

            reason = (
                "Security check or audit failed; "
                "action denied"
            )

        return {
            "decision": "BLOCK",
            "reason": reason,
            "result": None
        }
