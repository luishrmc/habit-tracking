# Project Status (`habit-tracking`)

## Current Phase
- **Active Milestone**: `M9 — One-Way Google Calendar Sync (Habit Orbit → Google Calendar)`
- **Last Completed**: `I22 (iter-2026-12-25-22) — One-way Google Calendar sync backend (calendar.app.created, secondary "Habit Orbit" calendar, fail-soft config_json integration), Desktop OAuth script, setup guide, mocked tests (59/59), Docker rebuild, and live HTTPS probes (configured: true, connected: false)`

## Next Actions
1. Run `scripts/setup-gcal-auth.py` locally to authorize the `"Habit Orbit"` secondary calendar and create `~/.local/share/habit-tracking/gcal_token.json` (`0600`).
2. Approve starting **I23 (M9.2)** — Mobile-First Calendar Sync UI (modal fields + status & `Sync Now` control).
