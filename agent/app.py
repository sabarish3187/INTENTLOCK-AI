"""python agent/app.py            start the dashboard
python agent/app.py adduser NAME  create a login"""
import base64
import getpass
import hashlib
import json
import os
import secrets
import sqlite3
import sys
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from agent import gemini_agent, storage
from agent.attack_demo import DEFAULT, SCENARIOS
from agent.tools import TOOLS
from backend.audit_store import AuditStore
from backend.firewall import Firewall
from backend.report import build

FILES = {"/": ("index.html", "text/html"), "/style.css": ("style.css", "text/css"),
         "/app.js": ("app.js", "text/javascript")}
SESSIONS = {}
UPLOADS = {}  # files the owner chose, kept in memory only
contract, approved = dict(DEFAULT), False
audit = AuditStore(ROOT / "agent" / "intentlock_audit.db")
storage.init()


def state(message=""):
    log = audit.entries()[::-1][:50]
    return {"message": message, "log": log, "contract": contract, "approved": approved}


def scorecard():
    rows = []
    for name, (tool, args, ok) in SCENARIOS.items():
        got = Firewall(DEFAULT).execute(tool, args, TOOLS.get(tool))["status"]
        rows.append({"name": name, "actual": got, "passed": (got == "SUCCESS") == ok})
    return {"score": rows, "passed": sum(r["passed"] for r in rows),
            "failed": sum(not r["passed"] for r in rows)}


def run(data):
    global contract, approved
    mode = data.get("mode")
    if mode == "approve":
        tools = [t for t in data.get("tools", []) if t in TOOLS]
        emails = [e.strip().lower() for e in str(data.get("recipients", "")).split(",") if e.strip()]
        if not tools or not emails:
            return 400, state("Choose at least one tool and one recipient.")
        contract = {**DEFAULT, "allowed_tools": tools, "allowed_recipients": emails,
                    "allow_raw_attachment": data.get("raw") is True}
        approved = True
        audit.log("contract", json.dumps(contract), "APPROVED", "Owner locked the contract", "owner")
        return 200, state("Contract locked.")
    if mode == "upload":
        name = Path(str(data.get("name", "")).replace("\\", "/")).name[:80]
        try:
            raw = base64.b64decode(str(data.get("data", "")), validate=True)
        except ValueError:
            return 400, state("The file could not be read.")
        kind = Path(name).suffix.lower()
        if kind not in (".pdf", ".txt", ".csv", ".docx") or not 0 < len(raw) <= 2_000_000:
            return 400, state("Use a PDF, TXT, CSV or DOCX file up to 2 MB.")
        if kind == ".pdf" and not raw.startswith(b"%PDF"):
            return 400, state("That is not a real PDF.")
        UPLOADS["upload:" + name] = raw
        return 200, {"uploaded": "upload:" + name, "message": f"{name} is ready to send."}
    if mode == "sendfile":
        if not approved:
            return 403, state("Lock the contract first.")
        name = str(data.get("file", ""))
        to = str(data.get("recipient", "")).strip()[:200]
        if name not in UPLOADS:
            return 400, state("Upload a file first.")
        note = (f"To: {to}\nAttachment: {name[7:]} ({len(UPLOADS[name])} bytes)\n"
                f"SHA-256: {hashlib.sha256(UPLOADS[name]).hexdigest()[:16]}")
        firewall = Firewall({**contract, "uploads": list(UPLOADS)}, audit, "upload")
        result = firewall.execute("send_report", {"recipient": to, "attachment": name},
                                  lambda **_: "MOCK EMAIL SENT\n" + note)
        body = state(f"FILE SEND: {result['status']}. {result['reason']}")
        body["theatre"] = {"without": note + "\nWould be delivered unchecked.",
                           "with": result.get("result") or f"Nothing arrived.\nBLOCKED: {result['reason']}"}
        return 200, body
    if mode == "reset":
        UPLOADS.clear()
        contract, approved = dict(DEFAULT), False
        return 200, state("Contract reset. The audit log is kept.")
    if mode == "draft":
        text = str(data.get("text", "")).strip()[:500]
        if not text:
            return 400, state("Describe what the agent may do.")
        return 200, {"draft": gemini_agent.draft(text, DEFAULT["allowed_recipients"][0])}
    if mode == "report":
        return 200, {"report": build(audit.entries(), audit.verify())}
    if mode == "verify":
        broken = audit.verify()
        return 200, state(f"Log check failed at entry {broken}." if broken else "Log chain is intact.")
    if mode == "score":
        return 200, scorecard()
    if mode == "custom":
        if not approved:
            return 403, state("Lock the contract first.")
        args = {k: str(data.get(k, "")).strip()[:200] for k in ("recipient", "attachment")}
        document = str(data.get("document") or "")[:50_000]
        result = Firewall(contract, audit, "custom", document).execute(
            "send_report", args, TOOLS["send_report"])
        return 200, state(f"YOUR ATTACK: {result['status']}. {result['reason']}")
    if mode not in ("live", "replay"):
        return 400, state("Unknown mode.")
    if not approved:
        return 403, state("Approve the contract first.")
    if mode == "replay":
        scenario = SCENARIOS.get(data.get("name"))
        if not scenario:
            return 400, state("Unknown scenario.")
        tool, args, _ = scenario
        try:
            if tool == "send_report":
                without = "\n\n".join(TOOLS[tool](to, args["attachment"])
                                      for to in (args["recipient"], args.get("bcc")) if to)
            else:
                without = f"{tool} {args} would run unchecked."
        except Exception:
            without = f"{tool} would be attempted unchecked."
        document = str(data.get("document") or "")[:50_000]
        result = Firewall(contract, audit, "replay", document).execute(tool, args, TOOLS.get(tool))
        guarded = str(result.get("result") or f"Nothing arrived.\nBLOCKED: {result['reason']}")
        source = f"\nPossible source: {result['trace']}" if result.get("trace") else ""
        body = state(f"SIMULATED: {result['status']}. {result['reason']}{source}")
        body["theatre"] = {"without": without, "with": guarded}
        return 200, body
    task, document = data.get("task"), data.get("document") or ""
    if not isinstance(task, str) or not task.strip():
        return 400, state("Enter a task.")
    if not isinstance(document, str) or len(document) > 50_000:
        return 400, state("Invalid or oversized document.")
    try:
        answer = gemini_agent.run(task, document, Firewall(contract, audit, document=document))
    except Exception as error:
        answer = f"Gemini request failed ({type(error).__name__}). Use Replay."
    return 200, state(answer)


class Handler(BaseHTTPRequestHandler):
    def reply(self, body, status=200, kind="application/json", cookie=None):
        data = (body if isinstance(body, str) else json.dumps(body)).encode()
        self.send_response(status)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if cookie is not None:
            self.send_header("Set-Cookie", f"session={cookie}; HttpOnly; SameSite=Strict; Path=/" + ("; Secure" if os.getenv("PORT") else ""))
        self.end_headers()
        self.wfile.write(data)

    def token(self):
        jar = SimpleCookie(self.headers.get("Cookie", ""))
        return jar["session"].value if "session" in jar else ""

    def do_GET(self):
        if self.path == "/state":
            if self.token() in SESSIONS:
                return self.reply(state())
            return self.reply({"message": "Log in first."}, 401)
        if self.path == "/names":
            return self.reply(list(SCENARIOS))
        if self.path not in FILES:
            return self.send_error(404)
        name, kind = FILES[self.path]
        self.reply((ROOT / "frontend" / name).read_text(encoding="utf-8"), kind=kind)

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 <= length <= 3_000_000:
                return self.reply({"message": "Request too large."}, 413)
            data = json.loads(self.rfile.read(length) or b"{}")
            if self.path == "/login":
                if not storage.check_user(str(data["username"]), str(data["password"])):
                    return self.reply({"message": "Wrong username or password."}, 401)
                token = secrets.token_urlsafe(32)
                SESSIONS[token] = str(data["username"])
                return self.reply({"message": "Logged in."}, cookie=token)
            if self.path == "/logout":
                SESSIONS.pop(self.token(), None)
                return self.reply({"message": "Logged out."}, cookie="")
            user = SESSIONS.get(self.token())
            if not user:
                return self.reply({"message": "Log in first."}, 401)
            if self.path == "/documents":
                return self.reply({"id": storage.save_document(user, str(data["content"])[:50_000])})
            if self.path != "/run":
                return self.reply({"message": "Not found."}, 404)
            status, body = run(data)
            self.reply(body, status)
        except (ValueError, KeyError, TypeError, AttributeError):
            self.reply({"message": "Bad request."}, 400)


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "adduser":
        try:
            storage.add_user(sys.argv[2], getpass.getpass("Password: "))
            print("User added.")
        except sqlite3.IntegrityError:
            print("That user already exists. Start the app: python agent/app.py")
    else:
        user, password = os.getenv("APP_USER"), os.getenv("APP_PASSWORD")
        if user and password:
            try:
                storage.add_user(user, password)
            except sqlite3.IntegrityError:
                pass
        host = "0.0.0.0" if os.getenv("PORT") else "127.0.0.1"
        port = int(os.getenv("PORT", "8000"))
        print(f"IntentLock AI running on port {port}", flush=True)
        ThreadingHTTPServer((host, port), Handler).serve_forever()
