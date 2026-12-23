# IntentLock AI
A firewall that checks every action an AI agent proposes before it runs.

## Problem
Hidden instructions in documents can trick an AI agent into actions the user never approved.

## Solution
Each task gets a fixed permission contract. Anything not listed is blocked.

## Status
In development for KAIROS 2027.
## Run
pip install google-genai
export GEMINI_API_KEY=<your key>
export GEMINI_MODEL=gemini-3.5-flash-lite
python agent/app.py

## Limitations
- Email sending is a mock and all data is fictional.
- The firewall controls actions; it does not check what a report says.
- The "Simulated attack" button does not use a live model.
- The audit log is kept in memory and clears on restart.


## Run
    pip install google-genai
    export GEMINI_API_KEY=<your key>
    export GEMINI_MODEL=gemini-3.5-flash-lite
    python agent/app.py

## Tests
    python backend/test_firewall.py

9 firewall tests covering allowed actions and blocked attacks.

## Limitations
- Email sending is a mock and all data is fictional.
- The firewall controls actions, not what a report says.
- "Simulated attack" does not use a live model.
- The audit log clears on restart.
