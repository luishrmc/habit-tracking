# Current Iteration Contract — Phase 2 — M12 (I34): Trophy Room & Persistent Medal Archive

- **iteration_id**: `iter-2026-12-26-37`
- **phase**: Phase 2 — M12 (I34)
- **status**: Planned (ready for `ui-design-architect` → `fullstack-engineer` → `independent-critic-verifier`)

## Scope & Strict Boundaries

- **In Scope**:
  - `backend/database.py` (new `medal_history` table)
  - `backend/badges.py` (tier ranking, `comeback` pin metadata, idempotent history sync helpers)
  - `backend/models.py` (`MedalHistoryItem`, `BadgesResponse.trophy_room`, `ImportBackupRequest.medal_history`, `ImportBackupResponse.medal_history_imported`)
  - `backend/main.py` (`GET /api/badges` sync & response, `GET /api/export`, `POST /api/import`)
  - `frontend/index.html` (`#badgesModal` 3-tab controls + `?v=i32`)
  - `frontend/styles.css` (tab chips & Trophy Room card styles using `--orbit-*` tokens)
  - `frontend/js/ui/badges_modal.js` (Active / At Risk / Lost / Trophy Room rendering)
  - `frontend/js/main.js` (tab state & click handler `set-badges-tab`)
  - Uniform cache-buster bump `?v=i31` → `?v=i32` across all 25 references in `frontend/`
  - `tests/test_badges.py`, `tests/test_api.py`, `tests/test_frontend_interactions.mjs`
- **Out of Scope / Locked**:
  - `WidgetHabitItem` strictly locked at **13 top-level keys**.
  - `mobile/scriptable/habit-widget.js` untouched.
  - Weekly Check-in Board (`I28.1`) untouched.
  - Do NOT touch the 9 unstaged `Gemini 4 Hydrogen -> Helium` harness files.

---

## 1. Database Schema (`backend/database.py`)

Add idempotent `CREATE TABLE IF NOT EXISTS medal_history` inside `SCHEMA_SQL` (zero `DROP TABLE`, nullable `habit_id` with **no** `ON DELETE CASCADE` so archived/deleted habit medals remain permanently intact):

```sql
CREATE TABLE IF NOT EXISTS medal_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    habit_id INTEGER,
    habit_name TEXT NOT NULL,
    habit_emoji TEXT,
    habit_type TEXT NOT NULL,
    theme TEXT NOT NULL,
    tier_id TEXT NOT NULL,
    material TEXT NOT NULL,
    threshold INTEGER NOT NULL,
    first_unlocked_at TEXT NOT NULL,
    times_earned INTEGER NOT NULL DEFAULT 1,
    UNIQUE(habit_id, tier_id)
);
```

- `tier_id`: one of the 8 automaticity tier IDs (`spark`, `seed`, `momentum`, `groove`, `automatic`, `cemented`, `anchored`, `permanent`) or `"comeback"`.
- `first_unlocked_at`: local `YYYY-MM-DD` string (never UTC).
- `times_earned`: `INTEGER NOT NULL DEFAULT 1`.

---

## 2. Backend Sync & APIs (`backend/badges.py`, `backend/models.py`, `backend/main.py`)

### 2.1 Pure Helpers (`backend/badges.py`)
- Add constant metadata for `"comeback"` pin:
  - `COMEBACK_TIER_ID = "comeback"`
  - `COMEBACK_MATERIAL = "Comeback"`
  - `COMEBACK_LABEL = "Comeback"`
  - `COMEBACK_THRESHOLD = 3`
- Add helper to return tier rank ordering (`permanent`/Diamond highest → `spark`/Iron lowest, with `"comeback"` grouped/ranked cleanly via helper).
- Add pure helper to determine all qualifying tiers up to `best_tier_id` (and `current_tier_id`) for an `EvaluatedBadge`, plus `"comeback"` when `comeback_progress >= 3`.
- Add helper to count earned cycles deterministically from `completions` + `rest_dates` (or `slip_dates` for `clean_streak`) so `times_earned` never inflates on repeated reads.

### 2.2 Idempotent Sync on `GET /api/badges` (`backend/main.py`)
- When computing `GET /api/badges`, upsert qualifying rows into `medal_history`:
  - Upsert all automaticity tiers up to `best_tier_id` (and `current_tier_id`).
  - When `comeback_progress >= 3` (reclaimed after a `lost` cycle), upsert `tier_id = "comeback"`, `material = "Comeback"`, `threshold = 3`.
  - **Never overwrite `first_unlocked_at`** on conflict.
  - **Never falsely inflate `times_earned`**: repeated `GET /api/badges` calls on the same day with unchanged logs MUST leave both `first_unlocked_at` and `times_earned` identical. Update `times_earned` deterministically using the computed cycle count (`MAX(times_earned, computed_cycles)`), or only increment on a real new earned cycle after a `lost` break.
  - Refresh snapshot metadata (`habit_name`, `habit_emoji`, `habit_type`, `theme`) on conflict for live habits.
  - Commit once per sync only if rows changed.
- Load all rows from `medal_history` and cross-check `habits` table (`archived_at IS NOT NULL` or missing `habit_id`) to set `is_archived_habit: bool`.
- Sort `trophy_room` by:
  1. Tier rank descending (`permanent`/Diamond → `spark`/Iron, `"comeback"` pins grouped cleanly)
  2. `first_unlocked_at DESC`
  3. `id DESC`

### 2.3 Pydantic Models (`backend/models.py`)
- Add `MedalHistoryItem(BaseModel)`:
  - `id: int`
  - `habit_id: int | None = None`
  - `habit_name: str`
  - `habit_emoji: str | None = None`
  - `habit_type: str`
  - `theme: str`
  - `tier_id: str`
  - `tier_label: str`
  - `material: str`
  - `threshold: int`
  - `first_unlocked_at: str`
  - `times_earned: int = 1`
  - `is_archived_habit: bool = False`
- Extend `BadgesResponse` (keeping all existing fields unchanged):
  - `trophy_room: list[MedalHistoryItem] = Field(default_factory=list)`
- Extend `ImportBackupRequest`:
  - `medal_history: list[dict[str, object]] = Field(default_factory=list)` (backward-compatible default `[]` when importing older backups).
- Extend `ImportBackupResponse`:
  - `medal_history_imported: int = 0`
- **`WidgetHabitItem` remains strictly locked at 13 top-level keys.**

### 2.4 Export / Import & Cache Headers (`backend/main.py`)
- `GET /api/export`: include `"medal_history"` list ordered by `id ASC`.
- `POST /api/import`:
  - Clear `medal_history` inside the atomic transaction before inserting restored rows.
  - Insert `payload.medal_history` (supports both explicit `id` and auto-id; validates `first_unlocked_at` via `parse_local_date`; defaults to `[]` if omitted).
- Preserve `Cache-Control: no-store, no-cache, must-revalidate` on:
  - `GET /api/badges`
  - `GET /api/widget/summary`
  - `GET /api/reminders`
  - `GET /api/gcal/status`

---

## 3. Frontend (`frontend/`)

- Organize `#badgesModal` into **3 clean filter tabs/chips** (`min-h-[44px]` touch targets, `--orbit-*` dark tokens, `100dvh` scrollable modal, zero clutter on Weekly Check-in Board):
  1. **Active** (`data-action="set-badges-tab" data-tab="active"`): live medals with progress bar toward next automaticity tier.
  2. **At Risk / Lost** (`data-action="set-badges-tab" data-tab="at_risk"`): `cracked` / `lost` medals showing missed days and `Comeback X/3` reclaim progress (clean empty state when all habits are on track).
  3. **Trophy Room** (`data-action="set-badges-tab" data-tab="trophy"`): all-time saved `medal_history` grouped from **Diamond → Iron** (plus **Comeback** pins), showing habit emoji + name, `Earned YYYY-MM-DD`, `×N` badge when `times_earned > 1`, and `Archived` tag when `is_archived_habit` is `true` (clean empty state when no trophies earned yet).
- Maintain active tab state in `frontend/js/ui/badges_modal.js` (defaulting to `'active'`) and wire `set-badges-tab` in `frontend/js/main.js`.
- **Uniform cache-buster bump**: replace `?v=i31` → **`?v=i32`** across all 25 references in:
  - `frontend/index.html` (2 refs)
  - `frontend/js/main.js`
  - `frontend/js/ui/archived_modal.js`
  - `frontend/js/ui/badges_modal.js`
  - `frontend/js/ui/matrix.js`
  - `frontend/js/ui/modal.js`
  - (Zero `?v=i31` remaining anywhere in `frontend/`.)

---

## 4. Verification & Test Updates

1. **`tests/test_badges.py` & `tests/test_api.py`**:
   - `medal_history` table created idempotently; qualifying tiers backfilled on `GET /api/badges`.
   - Repeated `GET /api/badges` calls preserve `first_unlocked_at` and never falsely inflate `times_earned`.
   - `comeback` pin (`tier_id="comeback"`, `material="Comeback"`, `threshold=3`) recorded when `comeback_progress >= 3`.
   - Archived (or deleted) habit medal remains visible in `trophy_room` with `is_archived_habit: true`.
   - `GET /api/export` + `POST /api/import` round-trip preserves `medal_history`, and importing a legacy backup without `medal_history` succeeds cleanly (`medal_history_imported == 0`).
   - `WidgetHabitItem` locked at 13 keys.
   - `Cache-Control: no-store, no-cache, must-revalidate` verified on `/api/badges`, `/api/widget/summary`, `/api/reminders`, `/api/gcal/status`.
2. **`tests/test_frontend_interactions.mjs`**:
   - Bump Checks #6 and #9 to expect **`?v=i32`**.
   - Keep Checks #10, #11, #12 green.
   - Add **Check #13** covering the 3 Trophy Room tabs (`Active`, `At Risk / Lost`, `Trophy Room`), empty states, `Earned YYYY-MM-DD`, `×N` badge, and `Archived` tag.
3. **Final Commands**:
   - `.venv/bin/pytest -v`
   - `node tests/test_frontend_interactions.mjs`
   - `node tests/test_widget.mjs` (if present)
