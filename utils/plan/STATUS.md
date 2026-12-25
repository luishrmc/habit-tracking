# Project Status (`habit-tracking`)

## Current Phase
- **Active Milestone**: `M9 — One-Way Google Calendar Sync (Complete & Live on Tailscale HTTPS)`
- **Last Completed**: `I23 (iter-2026-12-25-23) — Mobile-first Google Calendar sync UI (reveal-on-toggle modal fields, compact status bar + Sync Now button, 📅 HH:MM habit chips), Docker rebuild, and live HTTPS probes`

## Next Actions
1. Run `.venv/bin/python scripts/setup-gcal-auth.py` to authorize the `"Habit Orbit"` secondary calendar and create `~/.local/share/habit-tracking/gcal_token.json` (`0600`).
2. Run the iPhone 12 + Google Calendar end-to-end checklist (toggle sync on a habit, click `Sync Now`, verify event & notification in Google Calendar / iOS Calendar).
3. Decide whether to commit the pending `Gemini 4 Hydrogen → Helium` harness rename (`GEMINI.md`, `.agents/`).
