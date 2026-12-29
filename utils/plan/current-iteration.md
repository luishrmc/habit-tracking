# Current Iteration Contract — `iter-2026-12-29-39`

## Milestone / Scope
**M13 (I36): Global "Rest All Today" (Vacation / Sick Day) & In-App Backup/Restore**
Uniform cache-buster: `?v=i32` → `?v=i33`.

## Locked / Out of Scope
- `backend/database.py` — **untouched** (zero schema migrations; reuses `habit_log_meta.meta_json`).
- `mobile/scriptable/habit-widget.js` — **untouched**.
- `WidgetHabitItem` (`backend/models.py:1049-1064`) — **locked at 13 top-level keys**.
- 9 unstaged `Gemini 4 Hydrogen -> Helium` harness files — **untouched**.
- Weekly Check-in Board (`frontend/js/ui/matrix.js`) — **untouched** (preserve I28.1 polish; zero extra clutter).
- Do NOT add new files under `frontend/js/` (keeps Check #9 at 13 JS files / 23 local ES module imports).

---

## A. Backend Contract (`fullstack-engineer`)

### 1. `backend/models.py` (after `RestDayUpdateResponse`, ~line 922)
Add two Pydantic models:
- `RestDayAllRequest(BaseModel)`:
  - `date: str | None = None` (local `YYYY-MM-DD`; defaults to resolved `today`)
  - `active: bool = True`
  - `today: str | None = None` (optional client local today anchor)
- `RestDayAllResponse(BaseModel)`:
  - `date: str`
  - `active: bool`
  - `updated_count: int`

### 2. `backend/main.py`
1. **Extract helper** `_set_habit_rest_day(conn: sqlite3.Connection, habit_id: int, target_date_str: str, active: bool, now_iso: str) -> bool` from `update_rest_day` (`lines 1953-1990`):
   - Preserves existing `value` and other `meta_json` keys (`slip`, `note`, etc.).
   - When `active=True`, sets `merged_meta["rest_day"] = True` and upserts into `habit_log_meta`.
   - When `active=False`, removes `"rest_day"` from `merged_meta`; deletes row only if `existing_value is None and not merged_meta`, otherwise updates `meta_json` (`None` if empty).
   - Returns `True` if effective rest state actually changed (`was_rest != active`), else `False`.
   - Reuse `_set_habit_rest_day` inside `POST /api/habits/{habit_id}/rest-day` (no commit change, identical response shape).
2. **Add endpoint** `@app.post("/api/logs/rest-day-all", response_model=RestDayAllResponse)` right after `update_rest_day` (before `complete_all_today` at line 2013):
   - Parse `ref_date = resolve_reference_date(payload.today)` and `target_date_str = payload.date or ref_date.isoformat()`.
   - Validate with `parse_local_date(target_date_str)`; return HTTP `400` on invalid format or if `target_date_obj > ref_date`.
   - Query all active habits: `SELECT id FROM habits WHERE archived_at IS NULL`.
   - Call `_set_habit_rest_day(conn, int(row["id"]), target_date_str, payload.active, now_iso)` for each active habit in a single transaction, counting `updated_count` where the state changed.
   - Commit once and return `RestDayAllResponse(date=target_date_str, active=payload.active, updated_count=updated_count)`.
3. **Reuse existing** `GET /api/export` (`lines 1192-1241`) and atomic `POST /api/import` (`lines 1244-1467`) with zero changes.
4. **Automatic parity**: `stats`, `badges`, `reminders`, and `widget/summary` (`visual_state: "shielded"`) already read `habit_log_meta.meta_json` via `_fetch_rest_dates_by_habit`; verify in tests with zero edits to those endpoints.

---

## B. Frontend Contract (`ui-design-architect`)

### 1. `frontend/index.html`
- **Header button** (next to `#openBadgesBtn`, lines ~95-100):
  - Add `#openBackupBtn` (`type="button"`, `data-action="open-backup"`, `min-h-[44px]` or matching header button height, icon-only on `<sm` + `Backup` label on `sm:` so mobile 390px fits cleanly without crowding).
  - Use Lucide `database` or `hard-drive` icon.
- **New `#backupModal`** (alongside `#badgesModal`, before `<script type="module" src="js/main.js?v=i33">`):
  - Full-viewport backdrop matching existing modals (`max-h-[calc(100dvh-1.5rem)] sm:max-h-[85vh]`, `overflow-y-auto`, `--orbit-*` dark surface/border/accent tokens, `min-h-[44px]` touch targets).
  - Close controls wired to `data-action="close-backup"`.
  - **Download Backup (JSON)** section:
    - Button `#downloadBackupBtn` (`data-action="download-backup"`, `min-h-[44px]`).
    - Calls `GET /api/export` and downloads `habit-orbit-backup-YYYY-MM-DD.json` (using local `toDateKey(getTodayNoon())`, never `toISOString()`).
  - **Restore Backup (JSON)** section:
    - `<input id="restoreBackupFileInput" type="file" accept=".json,application/json" autocomplete="off">`.
    - Hidden inline confirmation panel `#restoreConfirmPanel` (shown only after valid JSON file is selected) displaying parsed counts (`categories`, `habits`, `completions`, `medal_history`), overwrite warning, **Confirm Restore** button (`#confirmRestoreBtn`, `data-action="confirm-restore-backup"`, `min-h-[44px]`), and **Cancel** button (`data-action="cancel-restore-backup"`, `min-h-[44px]`).
- **Cache-buster**: bump `styles.css?v=i32` → `?v=i33` and `js/main.js?v=i32` → `?v=i33`.

### 2. `frontend/js/api.js`
Add two helpers (relative `/api/...` paths):
- `setRestDayAll(date = null, active = true, today = null)` → `POST /api/logs/rest-day-all`
- `importBackup(payload)` → `POST /api/import`

### 3. `frontend/js/main.js`
- Import `importBackup`, `setRestDayAll` from `./api.js?v=i33`.
- **Rest All Today toggle inside `#habitActionModal`** (`renderActionModalBody`, right below the single-habit `.orbit-rest-toggle` block):
  - Add a compact `.orbit-rest-toggle` button with `data-action="toggle-rest-day-all"`, `data-date="${activeActionDate}"`, `data-rest-active="${allRested ? 'true' : 'false'}"`, `aria-pressed="${allRested ? 'true' : 'false'}"`, `min-h-[44px]`.
  - Label: `Rest All Today` / `All Resting (Undo)` (or date-aware if `activeActionDate !== todayKey`).
  - Handler `handleToggleRestDayAll(dateKey, nextActive)`: calls `setRestDayAll(dateKey, nextActive, todayKey)`, shows toast with `updated_count`, refreshes dashboard (`refreshDashboard({ backgroundRefresh: true })`), and re-renders `#habitActionModal`.
- **Backup & Restore handlers**:
  - `openBackupModal()` / `closeBackupModal()` (registered in `syncBodyScrollLock()`, `Escape` key handler, and backdrop-click listener alongside existing 5 modals).
  - `handleDownloadBackup()`: fetches `/api/export`, creates Blob URL, triggers download as `habit-orbit-backup-${toDateKey(getTodayNoon())}.json`, revokes URL, shows toast. (Update existing `handleExportJson` or delegate to `handleDownloadBackup` so Quick Actions `Export` stays consistent.)
  - `handleBackupFileSelected(event)`: reads file text, parses JSON, verifies required arrays (`categories`, `habits`, `completions`), stores pending payload, populates & reveals `#restoreConfirmPanel` with counts. Shows amber toast on invalid JSON/shape.
  - `handleConfirmRestore()`: calls `importBackup(pendingBackupPayload)`, clears pending state & file input, hides `#restoreConfirmPanel`, closes `#backupModal`, shows emerald toast with imported counts (`habits_imported`, `completions_imported`, `categories_imported`, `medal_history_imported`), and refreshes dashboard + GCal status.
  - `handleCancelRestore()`: clears pending state & file input, hides `#restoreConfirmPanel`.
- **Event delegation** in `bindEvents()`: handle `open-backup`, `close-backup`, `download-backup`, `confirm-restore-backup`, `cancel-restore-backup`, `toggle-rest-day-all`, plus `change` listener on `#restoreBackupFileInput`.

### 4. Uniform Cache-Buster (`?v=i32` → `?v=i33`)
Update all 2 HTML refs + 23 local ES module imports:
- `frontend/index.html` (2 refs)
- `frontend/js/main.js` (12 imports)
- `frontend/js/ui/modal.js` (4 imports)
- `frontend/js/ui/archived_modal.js` (3 imports)
- `frontend/js/ui/matrix.js` (3 imports)
- `frontend/js/ui/badges_modal.js` (1 import)

---

## C. Tests & Verification (`independent-critic-verifier`)
1. `tests/test_api.py`:
   - `POST /api/logs/rest-day-all`: activates all active habits (skips archived), idempotent re-call returns `updated_count == 0`, deactivates all cleanly, preserves existing `habit_log_meta` values (e.g., counter value / checklist / slip note), rejects future and invalid dates with HTTP `400`.
   - Parity check: when all active habits are rested today, `GET /api/widget/summary` returns `visual_state.status == "shielded"` and `WidgetHabitItem` stays locked at exactly 13 keys.
2. `tests/test_frontend_interactions.mjs`:
   - Update Check #12 dynamic import path to `badges_modal.js?v=i33`.
   - Add Check #14 verifying:
     - `#openBackupBtn` exists in `<header>` with `data-action="open-backup"`.
     - `#backupModal` uses `100dvh`, `overflow-y-auto`, `data-action="close-backup"`, `#downloadBackupBtn`, `#restoreBackupFileInput`, and `#restoreConfirmPanel`.
     - `toggle-rest-day-all` renders inside `#habitActionModal` and sends `POST /api/logs/rest-day-all`.
     - Zero `toISOString()` used for backup filename in `main.js`.
3. Run verification gates:
   - `.venv/bin/pytest -v`
   - `node tests/test_frontend_interactions.mjs`
   - `bash .gemini/hooks/verify-iteration.sh`
