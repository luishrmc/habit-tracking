# Current Iteration: I20 (M8.2) — Mobile One-Tap Triage & Reminders

- **Iteration ID:** `iter-2026-12-25-20`
- **Milestone:** `M8 — Data Integrity, Triage, Reminders & Widget Polish`
- **Base HEAD:** `f29133a`

## Scope
1. **`All | Remaining` filter toggle (frontend-only):**
   - Add a compact `--orbit-*` `.orbit-segmented` toggle (`All | Remaining`) beside `#categoryFilterBar` in `frontend/index.html`.
   - Track `statusFilter: "all" | "remaining"` in `frontend/js/state.js` and filter rendered habits in `frontend/js/main.js` / `frontend/js/ui/matrix.js` so already-completed-today habits are hidden when `Remaining` is active (works across Week & Month views, respects `categoryFilter`, shows a clean empty message when all habits are done).
   - Zero backend schema changes.
2. **`GET /api/reminders` (read-only, `no-store`):**
   - Add Pydantic models (`ReminderHabitItem`, `RemindersResponse`) in `backend/models.py`.
   - Add `GET /api/reminders` in `backend/main.py` accepting optional `?today=YYYY-MM-DD` (defaulting to server local date `TZ=America/Sao_Paulo`), setting `Cache-Control: no-store, no-cache, must-revalidate` (plus `Pragma: no-cache`, `Expires: 0`).
   - Return `date`, `remaining_count`, `due_habits` (incomplete actionable habits for `today`, excluding completed habits and `clean_streak`), and a concise `message` string suited for an iOS Shortcuts notification.
3. **Docs (`mobile/scriptable/README.md`):**
   - Add a concise *Time of Day* iOS Shortcuts recipe calling `GET https://<tailnet-host>:8000/api/reminders` and showing a native iOS notification when `remaining_count > 0`.
4. **Tests (`tests/test_api.py`):**
   - Cover empty DB, mixed habit types (completed excluded, `clean_streak` excluded, incomplete actionable habits included), `?today=` validation, and `Cache-Control: no-store` headers.

## Out of Scope (Do NOT Touch)
- Unstaged `Gemini 4 Hydrogen → Helium` rename in `GEMINI.md`, `.agents/manifest.json`, and `.agents/agents/*.md`.
- `mobile/scriptable/habit-widget.js` and `WidgetSummaryResponse` (deferred to I21).
