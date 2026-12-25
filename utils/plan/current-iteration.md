# Current Iteration: I23 (M9.2) — Mobile-First Calendar Sync UI

- **Iteration ID:** `iter-2026-12-25-23`
- **Milestone:** `M9 — One-Way Google Calendar Sync (Habit Orbit → Google Calendar)`
- **Base HEAD:** `414d91f`

## Scope (Frontend Only — Zero `backend/` or `mobile/` Edits)
1. **API Client (`frontend/js/api.js`):**
   - Add `fetchGCalStatus()` (`GET /api/gcal/status`) and `syncGCalNow()` (`POST /api/gcal/sync`) using relative `/api/...` URLs.
2. **Habit Create/Edit Modal (`frontend/index.html`, `frontend/js/ui/modal.js`):**
   - Add a clean, compact **Google Calendar** section inside the scrollable `100dvh` modal:
     - Toggle: `Sync to Google Calendar` (`#habitSyncCalendarToggle`, `sync_to_calendar`)
     - Reveal-on-toggle fields container (`#habitGCalFields`):
       - `Reminder Time` (`#habitReminderTimeInput`, `type="time"`, `autocomplete="off"`, `text-base sm:text-sm`)
       - `Duration (min)` (`#habitDurationInput`, `type="number"`, `min="5" max="240"`, default `30`, `autocomplete="off"`, `text-base sm:text-sm`)
       - `Notify before (min)` (`#habitNotifyBeforeInput`, `type="number"`, `min="0" max="120"`, default `0`, `autocomplete="off"`, `text-base sm:text-sm`)
   - Populate cleanly on Edit, reset cleanly on Create, validate `reminder_time` when toggle is ON, and include the 4 fields in the `POST /api/habits` / `PATCH /api/habits/{id}` payload.
3. **Calendar Status & Manual `Sync Now` Control (`frontend/index.html`, `frontend/js/main.js`, `frontend/js/state.js`):**
   - Add a compact, low-clutter Google Calendar status strip/pill (`#gcalStatusBar` with `#gcalStatusDot`, `#gcalStatusLabel`, `#gcalSyncBtn`) reusing `--orbit-*` dark surface/border/accent tokens.
   - Show crisp states from `GET /api/gcal/status`:
     - `connected: true` → `Calendar Connected` (emerald dot, `Sync Now` enabled)
     - `configured: true, connected: false` → `Calendar Needs Setup` (amber dot, `Sync Now` disabled, subtle title/hint `Run scripts/setup-gcal-auth.py`)
     - `configured: false` → `Calendar Off` / `Not Configured` (muted dot, `Sync Now` disabled)
     - `last_error` → subtle warning badge/tooltip
   - Clicking `Sync Now` calls `POST /api/gcal/sync`, shows loading state, refreshes status + habits, and pops a concise toast (`Created / Updated / Deleted / Errors`).
4. **Visual Hint on Habit Cards/Rows (`frontend/js/ui/matrix.js`):**
   - Show a subtle compact time chip (e.g., `📅 07:30`) on habits with `sync_to_calendar: true` and `reminder_time` set in both desktop rows and mobile cards without crowding ~390px screens.
5. **Invariants:**
   - `--orbit-*` dark tokens, no white button backgrounds, no `<datalist>`, `autocomplete="off"` on all `<input>`, `>= 16px` mobile inputs (`text-base sm:text-sm`), relative `/api/...` URLs, local `YYYY-MM-DD` dates only (never `toISOString()`), literal `data-action="toggle-date"`, zero changes to `backend/` or `mobile/`.

## Out of Scope (Do NOT Touch)
- Unstaged `Gemini 4 Hydrogen → Helium` rename in `GEMINI.md`, `.agents/manifest.json`, and `.agents/agents/*.md`.
- `backend/`, `tests/`, `mobile/`.
