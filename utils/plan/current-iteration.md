# Iteration Contract: Phase 1 / M10.1 — Today Organization (`time_slot` + `sort_order`)

- **Iteration ID**: `iter-2026-12-25-28`
- **Cache-Buster**: `?v=i27` → `?v=i28`
- **User-Approved Resolutions**:
  - `All | Remaining` toggle (`#statusRemainingBtn`, `set-status-filter`, `allDoneEmptyState`) was removed in `3d1631b` (M9/I27); **KEEP it removed**.
  - Only `categoryFilterBar` remains and must continue filtering across grouped time-slot sections.

---

## 1. Database Schema & Idempotent Migration (`backend/database.py`)

Current state:
- `habits` `CREATE TABLE` at lines 13–27.
- `HABIT_MIGRATION_COLUMNS` tuple at lines 64–70.
- `init_db()` runs `PRAGMA table_info(habits)` and executes `ALTER TABLE habits ADD COLUMN ...` at lines 99–111.

Required changes:
1. Add columns to `SCHEMA_SQL` `CREATE TABLE IF NOT EXISTS habits (...)`:
   - `time_slot TEXT NOT NULL DEFAULT 'anytime'`
   - `sort_order INTEGER NOT NULL DEFAULT 0`
2. Append the same two tuples to `HABIT_MIGRATION_COLUMNS`:
   - `("time_slot", "TEXT NOT NULL DEFAULT 'anytime'")`
   - `("sort_order", "INTEGER NOT NULL DEFAULT 0")`
3. Zero `DROP TABLE`, zero destructive migrations. Existing rows safely default to `'anytime'` and `0`.

---

## 2. Pydantic Models & Validation (`backend/models.py`)

Current state:
- `HabitType` literal at lines 14–23.
- `HabitCreate` at lines 357–510.
- `HabitUpdate` at lines 513–558.
- `HabitResponse` at lines 561–616.
- `WidgetHabitItem` at lines 917–932 (**strictly locked at 13 top-level fields**; enforced by `tests/test_gcal.py:356` and `tests/test_api.py:1299,1573,1662`).

Required changes:
1. Define type alias:
   ```python
   TimeSlot = Literal["morning", "afternoon", "evening", "anytime"]
   ```
   Invalid values must fail Pydantic validation with HTTP `422`.
2. Add fields to:
   - `HabitCreate`:
     - `time_slot: TimeSlot = "anytime"`
     - `sort_order: int = 0`
   - `HabitUpdate`:
     - `time_slot: TimeSlot | None = None`
     - `sort_order: int | None = None`
   - `HabitResponse`:
     - `time_slot: TimeSlot = "anytime"`
     - `sort_order: int = 0`
3. Add reorder request/response models:
   ```python
   class HabitReorderItem(BaseModel):
       habit_id: int
       sort_order: int = Field(..., ge=0)

   class HabitReorderRequest(BaseModel):
       items: list[HabitReorderItem] | None = None
       habit_ids: list[int] | None = None

       @model_validator(mode="after")
       def validate_non_empty(self) -> HabitReorderRequest:
           if self.items is None and self.habit_ids is None:
               raise ValueError("Provide either 'items' or 'habit_ids'.")
           if self.items is not None and len(self.items) == 0:
               raise ValueError("'items' must not be empty.")
           if self.habit_ids is not None and len(self.habit_ids) == 0:
               raise ValueError("'habit_ids' must not be empty.")
           return self
   ```
4. **Do NOT modify `WidgetHabitItem`** — keep strictly at 13 top-level fields.

---

## 3. Backend Endpoints (`backend/main.py`)

Current state:
- `_fetch_habits_with_logs` (lines 274–314) currently orders by `ORDER BY id DESC` (line 297).
- `_build_habit_response` (lines 317–504) constructs `HabitResponse`.
- `list_habits` at line 552, `create_habit` at line 585, `update_habit` at line 662, `restore_habit` at line 947, `delete_or_archive_habit` at line 965.
- `export_backup` at line 1054 (`SELECT * FROM habits ... ORDER BY id ASC` automatically exports new columns; keep deterministic order or `ORDER BY sort_order ASC, id ASC`).
- `import_backup` at line 1094 explicitly lists `habits` columns in both `INSERT` statements (lines 1152–1203).
- `get_widget_summary` at line 1911 (sorts by `(completed_today, -current_streak, id)`).
- `get_reminders` at line 2135.

Required changes:
1. **Ordering**: Update `_fetch_habits_with_logs` line 297 from `ORDER BY id DESC` to:
   ```sql
   ORDER BY sort_order ASC, id ASC
   ```
2. **`_build_habit_response`**: Read `row["time_slot"]` (fallback `"anytime"` if not in `("morning", "afternoon", "evening", "anytime")`) and `int(row["sort_order"] or 0)` and pass both into `HabitResponse(...)`.
3. **`create_habit` (`POST /api/habits`)**: Persist `time_slot` and `sort_order` in the `INSERT INTO habits (...)` statement.
4. **`update_habit` (`PATCH /api/habits/{habit_id}`)**: `model_dump(exclude_unset=True)` already includes `time_slot` and `sort_order` when provided, writing them via dynamic `UPDATE habits SET ...`.
5. **New Endpoint — `POST /api/habits/reorder`**:
   - **MUST be registered BEFORE any `/api/habits/{habit_id}` route** (before `PATCH /api/habits/{habit_id}` at line 662) so FastAPI never routes `"reorder"` as a dynamic path param.
   - Accepts `HabitReorderRequest` (`items: list[{habit_id, sort_order}]` OR `habit_ids: list[int]`, where `habit_ids` assigns `sort_order = index` in sequence).
   - Runs inside an atomic transaction (`BEGIN` / `COMMIT` / `ROLLBACK` on error).
   - Rejects unknown or archived `habit_id`s with `404` or `400` and rolls back.
   - Returns `{"updated": count, "order": [{"id": hid, "sort_order": order}, ...]}` (HTTP `200`).
6. **`export_backup` / `import_backup`**:
   - `export_backup`: already uses `SELECT * FROM habits`, so `time_slot` and `sort_order` are included automatically; keep `ORDER BY sort_order ASC, id ASC` (or preserve `sort_order` values).
   - `import_backup`: include `time_slot` (default `'anytime'`, validated against `("morning", "afternoon", "evening", "anytime")`) and `sort_order` (default `0`, coerced to `int`) in both explicit `INSERT INTO habits` branches (with and without `id`).
7. **`get_widget_summary` (`GET /api/widget/summary`)**: Keep `WidgetHabitItem` locked at 13 top-level keys. No schema change to widget response.
8. **`get_reminders` (`GET /api/reminders`)**: No breaking changes; already benefits from `_fetch_habits_with_logs` ordering.

---

## 4. Frontend UI & Interactions

### Files to update & cache-buster bump (`?v=i27` → `?v=i28`)
- `frontend/index.html`:
  - Line 43: `styles.css?v=i28`
  - Line 628: `js/main.js?v=i28`
  - Inside `#habitModal` (`#addHabitForm`, near lines 390–430 alongside Category / Weekly Target): add a **Time of Day** field:
    ```html
    <div>
        <label for="habitTimeSlotInput" class="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Time of Day</label>
        <select id="habitTimeSlotInput" class="orbit-select w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-500">
            <option value="morning">Morning</option>
            <option value="afternoon">Afternoon</option>
            <option value="evening">Evening</option>
            <option value="anytime" selected>Anytime</option>
        </select>
    </div>
    ```
  - Must use `--orbit-*` styling via `.orbit-select`, `text-base sm:text-sm`, and `min-h-[44px]`.
  - Keep `All | Remaining` toggle removed (do NOT reintroduce `statusRemainingBtn`, `set-status-filter`, or `allDoneEmptyState`).
- `frontend/js/api.js`:
  - Add `reorderHabits(payload)` calling `POST /api/habits/reorder` with JSON body (`{ habit_ids }` or `{ items }`).
- `frontend/js/state.js`:
  - Add `collapsedSlots: loadCollapsedSlots()` (persisted in `localStorage` under `orbit_collapsed_slots_v1`, e.g., JSON object/array of slot keys) and helper `toggleCollapsedSlot(slot)` (or manage cleanly in `state.js`/`matrix.js`).
- `frontend/js/ui/modal.js`:
  - Read `#habitTimeSlotInput` in `openModal(habit)`: set value to `habit.time_slot || 'anytime'` when editing, `'anytime'` when creating, and call `syncCustomSelect(timeSlotInput)`.
- `frontend/js/ui/matrix.js`:
  - Group `habits` into canonical ordered sections:
    1. `morning` — `Morning`
    2. `afternoon` — `Afternoon`
    3. `evening` — `Evening`
    4. `anytime` — `Anytime`
  - **Hide empty sections** completely (do not render header or container for slots with 0 habits in the current filtered list).
  - Preserve `categoryFilterBar` filtering across all grouped sections (if a category filter leaves a slot empty, hide that slot).
  - Each section header is a collapsible toggle (`data-action="toggle-slot-collapse"`, `data-slot="<key>"`, `aria-expanded="true|false"`) showing section label, count badge, and chevron icon. Collapsed state persists in `localStorage`.
  - Within each section, render lightweight `↑` / `↓` reorder buttons (`data-action="move-habit-up"` / `data-action="move-habit-down"`, `data-habit-id="<id>"`, `data-slot="<key>"`), disabled at the first/last position of that section.
  - Ensure `patchMatrixInPlace` / `patchMobileCardsInPlace` handles grouped DOM cleanly (either match exact row/card order and fall back to full re-render whenever grouping, collapsed state, or order changes).
  - Keep desktop (`#habitMatrixBody`) and mobile (`#habitMobileCards`) views in parity.
  - Keep `data-action="toggle-date"` literal on check-in buttons and keep `overflow-hidden` / `.orbit-time-input` iOS Safari guards intact.
- `frontend/js/main.js`:
  - Bump imports at lines 28–29: `./ui/matrix.js?v=i28` and `./ui/modal.js?v=i28`.
  - In `handleSaveHabit`: read `#habitTimeSlotInput` (default `'anytime'`) and include `time_slot` in `payload`.
  - Handle `data-action="toggle-slot-collapse"` to toggle collapsed state, persist to `localStorage`, and re-render matrix.
  - Handle `data-action="move-habit-up"` / `data-action="move-habit-down"`:
    - Swap habit with adjacent habit in the **same `time_slot`** section.
    - Compute updated full/global `sort_order` sequence (e.g., `items: [{ habit_id, sort_order }]` or `habit_ids`).
    - Apply **optimistic UI** update (`state.habits` reordered + `renderDashboard({ backgroundRefresh: true })`).
    - Call `reorderHabits(...)` (`POST /api/habits/reorder`).
    - On error, **rollback** `state.habits` to previous order, re-render, and show toast.
- `frontend/styles.css`:
  - Add minimal styles for `.orbit-slot-header`, `.orbit-slot-chevron`, and `.orbit-reorder-btn` using existing `--orbit-*` tokens only (no raw `bg-white`, no unstyled controls).

---

## 5. Tests & Verification Gates

1. **`tests/test_api.py`**:
   - Idempotent migration test: verify a legacy DB without `time_slot`/`sort_order` migrates cleanly via `init_db()` with defaults `'anytime'` and `0` (no data loss).
   - Validation test: creating/updating a habit with invalid `time_slot` (e.g., `"midnight"`) returns HTTP `422`.
   - Round-trip test: `time_slot` and `sort_order` persist in `POST /api/habits`, `GET /api/habits`, `PATCH /api/habits/{id}`.
   - Reorder test: `POST /api/habits/reorder` works with both `items` and `habit_ids`, returns habits in `sort_order ASC, id ASC` order, and rejects empty/invalid payloads (`422` / `404` with rollback).
   - Export/import test: `GET /api/export` includes `time_slot` and `sort_order`, and `POST /api/import` restores them faithfully (and defaults legacy backups missing those fields to `'anytime'` / `0`).
   - Widget lock: existing `WidgetHabitItem` 13-key assertions remain passing without change.
2. **`tests/test_frontend_interactions.mjs`**:
   - Bump dynamic import cache-busters at lines 319, 368, 434 from `?v=i27` to `?v=i28`.
   - Add checks for:
     - Grouped sections (`Morning`, `Afternoon`, `Evening`, `Anytime`) render non-empty groups and hide empty groups.
     - Collapsing a section persists in `localStorage` and hides its rows/cards.
     - `↑` / `↓` reorder action sends `POST /api/habits/reorder`, updates optimistically, and rolls back on failure.
     - Existing checks (#gcalSyncBtn lifecycle, custom notify select, `.orbit-time-input` iOS Safari guards, `All | Remaining` removal) remain passing.
3. **Final Verification Commands**:
   - `.venv/bin/pytest -v`
   - `node tests/test_frontend_interactions.mjs`
   - Design system audit & `verify-iteration.sh`
   - Independent critic diff review before commit.
