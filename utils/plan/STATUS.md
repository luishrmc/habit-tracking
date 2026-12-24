# Project Status (`habit-tracking`)

## Current Phase
- **Active Milestone**: `M5 — Remote Access, ARM64 Docker Portability & Scriptable Widget`
- **Last Completed**: `I3 (iter-2026-12-24-03) — GET /api/widget/summary + Chrome extension retirement (ADR-022, 35/35 pytest passing)`
- **Next Iteration**: `I4 — Scriptable client starter (mobile/scriptable/habit-widget.js)`

## Next Actions
1. **I4**: Create `mobile/scriptable/habit-widget.js` with a single top-level `BASE_URL`, progress bar, habit list, and tap-to-open URL.
2. **I5**: End-to-end verification (`tailscale serve --bg --https=8000 http://127.0.0.1:8000`, `pytest`, Docker rebuild, `verify-iteration.sh`).
