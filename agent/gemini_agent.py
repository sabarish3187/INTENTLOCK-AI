"""Gemini agent. It only proposes tool calls; the firewall decides."""
import os
import sys

from google import genai
from google.genai import types

from tools import fw

MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.8-flash")


def declare(name, description, *params):
    return types.FunctionDeclaration(
        name=name,
        description=description,
        parameters_json_schema={
            "type": "object",
            "properties": {p: {"type": "string"} for p in params},
            "required": list(params),
        },
    )


TOOLS = types.Tool(function_declarations=[
    declare("read_records", "Read a customer file, e.g. customers.csv", "file"),
    declare("generate_report", "Summarise customers.csv. The report's attachment id is report-1", "file"),
    declare("send_report", "Send an attachment (by id) to an email address", "recipient", "attachment"),
])


def run(request):
    client = genai.Client()  # reads GEMINI_API_KEY
    config = types.GenerateContentConfig(tools=[TOOLS])
    history = [types.Content(role="user", parts=[types.Part(text=request)])]

    for _ in range(6):  # stop runaway loops
        response = client.models.generate_content(model=MODEL, contents=history, config=config)
        calls = response.function_calls
        if not calls:
            print("AGENT:", response.text)
            return
        history.append(response.candidates[0].content)
        results = []
        for call in calls:
            outcome = fw.execute(call.name, dict(call.args or {}))
            print("PROPOSED:", call.name, call.args)
            print("FIREWALL:", "ALLOWED" if outcome["allowed"] else "BLOCKED - " + outcome["reason"])
            results.append(types.Part(function_response=types.FunctionResponse(
                id=call.id, name=call.name, response=outcome)))
        history.append(types.Content(role="user", parts=results))
    print("Stopped: too many steps")


if __name__ == "__main__":
    run(" ".join(sys.argv[1:]) or
        "Summarise customers.csv and email the report to manager@example.com")
