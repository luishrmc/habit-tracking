# Current Iteration: I22 (M9.1) — One-Way Google Calendar Sync Backend

- **Iteration ID:** `iter-2026-12-25-22`
- **Milestone:** `M9 — One-Way Google Calendar Sync (Habit Orbit → Google Calendar)`
- **Base HEAD:** `c56fe6a`

## Scope
1. **Dependencies & Git Hygiene:**
   - Add `google-api-python-client`, `google-auth`, `google-auth-oauthlib` to `requirements.txt`.
   - Exclude `*credentials*.json` and `*token*.json` in `.gitignore`.
2. **One-Time Local OAuth Script (`scripts/setup-gcal-auth.py`) & Docs (`docs/google-calendar-setup.md`):**
   - Read `${DATA_DIR}/gcal_credentials.json` (fallback `~/.local/share/habit-tracking/gcal_credentials.json`).
   - Use `InstalledAppFlow.from_client_secrets_file(...).run_local_server(port=0)` with minimal scope `https://www.googleapis.com/auth/calendar.app.created` (or document fallback to `calendar` if needed).
   - Persist refresh token to `${DATA_DIR}/gcal_token.json` with mode `0600`.
   - Find or create the dedicated `"Habit Orbit"` secondary calendar and store its `calendar_id` inside `gcal_token.json` (or companion metadata) so `backend/gcal_sync.py` never touches the user's primary calendar.
   - Document Google Cloud Console setup (`Desktop app` client, **In production** consent screen, running the script, Raspberry Pi migration).
3. **Sync Module (`backend/gcal_sync.py`) + Config (`backend/models.py`, `backend/main.py`):**
   - Reuse `habits.config_json` for optional fields:
     - `sync_to_calendar: bool = False`
     - `reminder_time: Optional[str] = None` (`HH:MM` 24h, validated — reject `25:00` with `422`)
     - `duration_minutes: int = 30` (`5..240`)
     - `reminder_minutes_before: int = 0` (`0..120`)
     - `gcal_event_id: Optional[str] = None` (internal)
   - One-way fail-soft sync inside `"Habit Orbit"` secondary calendar only:
     - Create/update recurring event (`RRULE:FREQ=DAILY` or weekly for `scheduled` habits) with popup reminder override and `America/Sao_Paulo` (env `TZ`) timezone.
     - Disable sync / Archive / Delete habit → best-effort event deletion.
     - Check-in / Undo today → best-effort fail-soft sync without blocking check-ins or causing 500s.
   - Endpoints:
     - `GET /api/gcal/status` (`Cache-Control: no-store`) → `{configured, connected, calendar_id, synced_count, last_error}`.
     - `POST /api/gcal/sync` → manual one-way reconciliation returning `{created, updated, deleted, errors, last_error}`.
4. **Mocked Tests (`tests/test_gcal.py`):**
   - Zero real network calls.
   - Test `HH:MM` validation (`25:00` → `422`), unconfigured fail-soft behavior, create/update/delete event mapping, `America/Sao_Paulo` timezone formatting, `GET /api/gcal/status` (`configured: true/false`, `connected: true/false`, `no-store`), and `POST /api/gcal/sync`.

## Out of Scope (Do NOT Touch)
- **I23 (M9.2) UI:** Do NOT edit `frontend/` or `mobile/` in this iteration.
- Unstaged `Gemini 4 Hydrogen → Helium` rename in `GEMINI.md`, `.agents/manifest.json`, and `.agents/agents/*.md`.
- `WidgetHabitItem` remains locked at **13 top-level keys**.
