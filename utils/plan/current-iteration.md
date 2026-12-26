# Current Iteration Contract: M10.3 — Rest-Day Streak Protection & Pi Migration Docs (`I30`)

- **Iteration ID**: `iter-2026-12-26-30`
- **Base Commit**: `2f237a4` (`I28.1`, cache-buster `?v=i28b`)
- **Target Cache-Buster**: `?v=i30`
- **Reference Commit**: `ea0d56b` (`backup/broken-m10-ea0d56b`) — **M10.3 rest-day & ops docs only**
- **Schema Policy**: Zero changes to `backend/database.py`, zero new tables/columns, zero `DROP TABLE`. Reuse existing `habit_log_meta.meta_json` (`{"rest_day": true}`).

## Explicit Exclusions (M10.2 Rolled Back & Dropped)
Do **NOT** add or reference any of the following anywhere in `backend/`, `frontend/`, or `tests/`:
- `GET /api/review` endpoint
- `CompletedReviewItem`, `DailyRatingPoint`, `ReviewResponse` Pydantic models
- `fetchReview` in `frontend/js/api.js`
- `#reviewCard`, `renderReviewCard`, or `Avg Rating` / `yRating` Chart.js axis
- Any `/api/review` unit or API tests

---

## 1. Backend Contract (`backend/models.py`, `backend/main.py`)

### 1.1 Pydantic Models & Streak Engines (`backend/models.py`)
1. **Extend `HabitResponse`**:
   - `rest_dates: list[str] = Field(default_factory=list)` (sorted `YYYY-MM-DD` rest dates within the requested period)
   - `today_is_rest: bool = False`
2. **Add Rest-Day Request/Response Models**:
   ```python
   class RestDayUpdateRequest(BaseModel):
       date: str
       active: bool = True
       today: str | None = None

   class RestDayUpdateResponse(BaseModel):
       habit_id: int
       date: str
       active: bool
       rest_dates: list[str]
       current_streak: int
       best_streak: int
       streak_unit: Literal["days", "weeks"] = "days"
       display_badge: str | None = None
   ```
3. **Neutral Rest-Day Streak Handling** (rest days strictly ignore dates `> reference_date`):
   - `calculate_streaks(completed_dates, reference_date=None, rest_dates=None)`:
     - Rest days bridge consecutive completed days without breaking streaks and do **not** increment `current` or `best`.
     - `today` or `yesterday` in `rest_set` keeps the current streak cursor alive (same grace semantics as completed days).
   - `calculate_scheduled_streaks(completed_dates, reference_date=None, weekly_target=1, rest_dates=None)`:
     - Rest days in a Monday–Sunday week reduce that week's effective target: `eff_target = max(0, threshold - rest_in_week)`.
     - If `eff_target == 0 and count == 0`, mark the week as **neutral** (bridges adjacent met weeks without incrementing streak).
     - Otherwise if `count >= max(1, eff_target)` or `(eff_target == 0 and count > 0)`, mark the week as **met**.
     - Walk `active_weeks = met_weeks | neutral_weeks` with current-week grace period, incrementing streak counts only for `wk in met_weeks`.
   - `calculate_clean_streaks(start_date_str, slip_dates, reference_date, rest_dates=None)`:
     - Walk local dates from `start` to `reference_date`. If `day_iso in rest_set`, neither reset nor increment `running`.

### 1.2 FastAPI Routes & Helpers (`backend/main.py`)
1. **Helpers**:
   - `_fetch_rest_dates_by_habit(conn, habit_ids) -> dict[int, set[str]]`: load `habit_log_meta.meta_json` where `meta.get("rest_day") is True`.
   - `_is_rest_on_date(hid, day_key, rest_map) -> bool`.
   - Pass `rest_dates` into `_build_habit_response`, `_fetch_single_habit_response`, `list_habits`, and `_compute_row_streaks`.
2. **Merge-Safe `habit_log_meta.meta_json` Updates**:
   - Preserve existing `meta_json` keys (notably `rest_day`) when updating:
     - `POST /api/habits/{habit_id}/checklist` (`update_checklist_log`)
     - `POST /api/habits/{habit_id}/slip` (`update_slip_log`)
     - `POST /api/habits/{habit_id}/rating` (`update_rating_log`)
   - In `POST /api/habits/{habit_id}/rest-day`:
     - Merge `meta_json` safely (`merged_meta["rest_day"] = True` when `active=True`, `merged_meta.pop("rest_day", None)` when `active=False`), preserving `value`, `checked`, `slip`, `note`, etc.
     - If `active=False` and `value is None` and `merged_meta` is empty, delete the orphaned `habit_log_meta` row.
3. **New Endpoint**:
   - `POST /api/habits/{habit_id}/rest-day` (`response_model=RestDayUpdateResponse`):
     - Validate `date` (and optional `today`) as `YYYY-MM-DD` local dates; return HTTP **`400`** for invalid format or future date (`date > today`).
     - Return HTTP **`404`** if habit does not exist or is archived (`archived_at IS NOT NULL`).
     - Return `display_badge="Rest"` when `payload.active and target_date_str == ref_date.isoformat()`, else `None`.
4. **Neutral Parity Across Existing Endpoints**:
   - `GET /api/stats`: exclude rested `(habit_id, day_key)` pairs from `day_total` / completion counts so rest days neither help nor hurt `rate`, `daily_avg_pct`, or `perfect_days`; pass `rest_dates` to `_compute_row_streaks`.
   - `GET /api/reminders`: skip habits where `today_key in rest_set`; pass `rest_dates` to streak math.
   - `POST /api/logs/complete-all`: skip habits where `today_key in rest_set`.
   - `GET /api/widget/summary`:
     - When `today_key in rest_set`, set `display_badge = "Rest"` and exclude the habit from `today_total` and `today_completed`.
     - Pass `rest_dates` to streak calculation.
     - Keep `WidgetHabitItem` strictly locked at **13** top-level keys (zero new fields).
   - **No `/api/review` endpoint.**

---

## 2. Frontend Contract (`frontend/`)

### 2.1 API Client (`frontend/js/api.js`)
- Export `updateRestDay(habitId, { date, active, today })` calling `POST /api/habits/${habitId}/rest-day` (relative `/api/...` URL).
- Do **NOT** add `fetchReview`.

### 2.2 Styling Tokens (`frontend/styles.css`)
- Reuse existing `--orbit-*` tokens (`--orbit-surface`, `--orbit-surface-alt`, `--orbit-border`, `--orbit-muted`, `--orbit-accent-sky`, `--orbit-accent-indigo`, etc.) to define:
  - `.orbit-rest-cell` — subtle shield-tinted marker for rested matrix day cells.
  - `.orbit-rest-badge` — compact neutral `Rest` shield badge / icon marker.
  - `.orbit-rest-toggle` — styled Rest Day shield toggle button inside `#habitActionModal` (and active state styling).

### 2.3 Action Sheet & Row/Card Controls (`frontend/js/ui/matrix.js`, `frontend/js/main.js`)
- **Reuse `#habitActionModal`** (`frontend/index.html`) for all 8 habit types (`positive`, `book`, `scheduled`, `milestone`, `counter`, `checklist`, `clean_streak`, `rating`):
  - Add a one-tap **Rest Day** shield toggle button with `data-action="toggle-rest-day"`, `data-habit-id`, `data-date`, and `data-rest-active`.
  - Wire `toggle-rest-day` handler in `frontend/js/main.js` calling `updateRestDay(...)`, refreshing the dashboard in place (`{ backgroundRefresh: true }` / `chart.update('none')`), re-rendering `#actionModalBody` if open, and showing a toast confirmation.
- **Compact Row/Card Access (`open-action-sheet`)**:
  - Expose a compact shield button (`data-action="open-action-sheet"`, `data-habit-id`, `data-date="${todayKey}"`) on every habit row (desktop) and card (mobile) so all 8 habit types can toggle Rest Day for today in two taps.
  - Render subtle shield markers (`.orbit-rest-cell` / `.orbit-rest-badge`) on rested matrix day cells and today-rested mobile cards.
  - Update in-place DOM patching so toggling rest day updates cell/streak/badge state cleanly without replaying animations.
- **Strict `I28.1` Board Declutter Preservation**:
  - Preserve `table-fixed` on the Check-In Board `<table>` (`frontend/index.html`).
  - Preserve `w-32 min-w-[8rem]` Actions column on desktop (`frontend/js/ui/matrix.js`).
  - Preserve capped sticky habit column (`w-56` / `lg:w-64`, **no** `sm:max-w-none`).
  - Preserve 2-line mobile cards with full habit names (`flex-1 min-w-0`), compact Line 2 cues (`renderHabitCueHtml`), and action buttons (`↑`/`↓`, Shield, Edit, Archive) placed below Line 1 in the mobile footer strip (never squeezing the habit title).
  - Keep `Best:`, verbose `bookProgressText` / `milestoneProgressText`, category pills, and GCal chip removed.
- **No M10.2 UI**: zero `#reviewCard`, `fetchReview`, `renderReviewCard`, or `yRating` axis.

### 2.4 Uniform Cache-Buster (`?v=i30`)
Bump all **23** local asset references from `?v=i28b` to `?v=i30` (zero stale `?v=i28b` or `?v=i28` anywhere):
- `frontend/index.html` (**2** refs): `styles.css?v=i30`, `js/main.js?v=i30`
- `frontend/js/main.js` (**11** imports): `api.js`, `charts.js`, `config.js`, `dates.js`, `state.js`, `ui/archived_modal.js`, `ui/kpis.js`, `ui/matrix.js`, `ui/modal.js`, `ui/select.js`, `ui/toast.js`
- `frontend/js/ui/modal.js` (**4** imports): `../config.js`, `../state.js`, `./select.js`, `./toast.js`
- `frontend/js/ui/archived_modal.js` (**3** imports): `../config.js`, `../state.js`, `./toast.js`
- `frontend/js/ui/matrix.js` (**3** imports): `../config.js`, `../dates.js`, `./toast.js`

---

## 3. Operations Docs (`docs/operations.md`)
- Add **Off-Site Backup (Recommended)** subsection under Section 1 (`rsync` over Tailscale/LAN and `rclone copy` using WAL-safe `backups/habits-*.db` snapshots, never the live `.db` file).
- Update Ubuntu → Raspberry Pi (`linux/arm64`) migration `scp` command to select the **latest** snapshot (`LATEST_DB=$(ls -t ~/.local/share/habit-tracking/backups/habits-*.db | head -n 1)`).

---

## 4. Verification & Test Contract

1. **`tests/test_streaks.py`**:
   - Neutral rest-day tests for `calculate_streaks` (bridge without incrementing, rest today/yesterday grace, future rest dates ignored).
   - Neutral rest-day tests for `calculate_scheduled_streaks` (reduced weekly target, fully-rested neutral week bridging met weeks without incrementing).
   - Neutral rest-day tests for `calculate_clean_streaks` (rest day neither resets nor increments clean streak).
2. **`tests/test_api.py`** (**zero `/api/review` tests**):
   - `POST /api/habits/{id}/rest-day` round-trip (`active=True` -> `active=False`), HTTP `400` on future/invalid dates, HTTP `404` on missing/archived habits.
   - Merge-safe `meta_json` preservation across `checklist`, `slip`, `rating`, and `rest-day`.
   - Neutral parity assertions on `/api/stats`, `/api/reminders` (skips rested today), `/api/logs/complete-all` (skips rested today), and `/api/widget/summary` (`display_badge == "Rest"`, excluded from `today_total`/`today_completed`, `WidgetHabitItem` strictly **13** top-level keys).
3. **`tests/test_frontend_interactions.mjs`**:
   - **Check #9**: Uniform `?v=i30` cache-buster across all 2 HTML refs and all 21 ES module imports (zero stale `?v=i28b` / `?v=i28`).
   - **Check #10**: `I28.1` board polish preserved (`table-fixed`, `w-32`, capped sticky col without `sm:max-w-none`, 2-line mobile card with full name, compact Line 2 cue, footer action strip below Line 1).
   - **Check #11**: Rest Day shield modal (`#habitActionModal` renders `toggle-rest-day` for all habit types), compact shield button (`open-action-sheet`) rendered on rows/cards, and rested cell/card shield markers (`.orbit-rest-cell`, `.orbit-rest-badge`, `.orbit-rest-toggle`).
4. **Canonical Gates**:
   - `.venv/bin/pytest -v` — all tests pass.
   - `node --check` on modified JS modules + `node tests/test_frontend_interactions.mjs` — all **11** checks pass.
   - `python3 .agents/hooks/design_audit_gate.py` — OK.
   - `git diff` confirms zero `backend/database.py` edits, zero `DROP TABLE`, zero M10.2 artifacts (`/api/review`, `#reviewCard`, `fetchReview`, `yRating`), and 9 unstaged Hydrogen→Helium files left untouched.
