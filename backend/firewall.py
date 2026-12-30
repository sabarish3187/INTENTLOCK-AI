from backend.content_scan import ContentScanner


class Firewall:

    def __init__(self, approved_emails=None, audit_store=None):

        self.scanner = ContentScanner(
            approved_emails=approved_emails or []
        )

        self.audit_store = audit_store

    def execute(self, tool_name, arguments, tool_function):

        try:

            if not isinstance(arguments, dict):
                return {
                    "status": "BLOCKED",
                    "reason": "Invalid tool arguments"
                }

            content = str(arguments)

            scan_result = self.scanner.scan(content)

            if not scan_result.safe:

                self._audit(
                    tool_name,
                    arguments,
                    "BLOCKED",
                    scan_result.reason
                )

                return {
                    "status": "BLOCKED",
                    "reason": scan_result.reason,
                    "threats": scan_result.threats
                }

            result = tool_function(**arguments)

            self._audit(
                tool_name,
                arguments,
                "ALLOWED",
                "Security scan passed"
            )

            return {
                "status": "SUCCESS",
                "result": result
            }

        except Exception as error:

            self._audit(
                tool_name,
                arguments,
                "ERROR",
                str(error)
            )

            return {
                "status": "BLOCKED",
                "reason": "Execution or security validation failed"
            }

    def _audit(self, tool_name, arguments, decision, reason):

        if self.audit_store is None:
            return

        try:
            self.audit_store.log(
                tool_name=tool_name,
                arguments=str(arguments),
                decision=decision,
                reason=reason
            )
        except Exception:
            # Fail closed if mandatory auditing fails.
            raise RuntimeError("Audit logging failed")
