# Current Iteration: I21 (M8.3) — Scriptable Widget Polish

- **Iteration ID:** `iter-2026-12-25-21`
- **Milestone:** `M8 — Data Integrity, Triage, Reminders & Widget Polish`
- **Base HEAD:** `bb33ff1`

## Scope
1. **Add `top_streak_unit` (`"d"` / `"w"`) to `WidgetSummaryResponse` (`backend/models.py`, `backend/main.py`):**
   - Keep `WidgetHabitItem` strictly locked at **13 top-level keys**.
   - Avoid comparing raw weeks vs. days ambiguously: rank candidates by effective day-equivalent (`streak * 7` for `"w"`, `streak` for `"d"`), tie-break deterministically (larger raw streak, then lower `id`), and emit the winning habit's real `top_streak` + `top_streak_unit` + `top_streak_habit`.
   - Update `tests/test_api.py` (exact-key tests if needed + dedicated `top_streak_unit` test comparing e.g. `2w` vs `10d`).
2. **Update `mobile/scriptable/habit-widget.js`:**
   - Honor `data.top_streak_unit || "d"` in the footer instead of hardcoding `"d"`.
   - Support optional `args.widgetParameter` (numeric habit ID or case-insensitive trimmed habit name match) to render a focused single-habit **Small** widget card (emoji, name, status dot/check, `display_badge` if present, streak with proper `d`/`w` unit, updated/cached footer). Unknown parameter falls back cleanly to the default Small list.
   - Keep default **Large** 2-column 12-habit view unchanged.
   - Preserve strict JavaScriptCore safety (no `fetch()`, no DOM/window/document, no `toISOString()`), `FileManager.local()` cache, `OPEN_URL_ON_TAP = false`, and single top-level `BASE_URL`.
3. **Verification:**
   - `node --input-type=module --check < mobile/scriptable/habit-widget.js`
   - Node VM smoke test covering: `top_streak_unit: "w"`, default Large 2-column layout, and `args.widgetParameter` single-habit Small widget (valid ID match, valid name match, unknown fallback).
   - `docker compose up -d --build` + live Tailscale HTTPS probes (`/api/health`, `/api/widget/summary`, `/api/reminders`).
   - Close out M8 in `utils/plan/` and `utils/memory/`.

## Out of Scope (Do NOT Touch)
- Unstaged `Gemini 4 Hydrogen → Helium` rename in `GEMINI.md`, `.agents/manifest.json`, and `.agents/agents/*.md`.
- iOS Lock Screen accessory widgets (Scriptable limitation).
