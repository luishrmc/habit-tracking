# Iteration Plan: `iter-2026-12-25-17` (M7.2 / I17 — `counter` + `checklist`)

## Goal
Implement **`counter`** (daily quantity target with `+step`/`-step`/`reset`/exact edit) and **`checklist`** (2–10 ordered sub-tasks with partial progress) while keeping `completions` as the single source of truth for streaks/rates and keeping `GET /api/widget/summary` strictly on the existing generic `display_badge` field (zero new per-type top-level fields on `WidgetHabitItem`).

## Scoped Changes
1. **`fullstack-engineer` (`backend/database.py`, `backend/models.py`, `backend/main.py`, `tests/test_api.py`, `tests/test_streaks.py`):**
   - Create `habit_log_meta` table (`habit_id`, `log_date`, `value REAL`, `meta_json TEXT`, `updated_at TEXT`, `UNIQUE(habit_id, log_date)`) idempotently.
   - Extend `HabitType = Literal["positive", "book", "scheduled", "milestone", "counter", "checklist"]`.
   - Validate `counter` (`daily_target > 0`, `step_size > 0`, `unit_label` 1..20 chars) and `checklist` (`items`: 2..10 non-empty trimmed strings, each 1..40 chars) in Pydantic (`422` on invalid values).
   - Add `POST /api/habits/{habit_id}/counter` (relative `delta` or absolute `value`, clamps `>= 0`, syncs `completions` when `value >= daily_target`).
   - Add `POST /api/habits/{habit_id}/checklist` (`toggle_index` or `checked_indices`, validates `0 <= idx < len(items)`, syncs `completions` when all items checked).
   - Keep `POST /api/logs` rejecting `counter`/`checklist` (`400`) so completion state never diverges from `habit_log_meta`.
   - Populate `display_badge` (`"5/8"`, `"2/3"`) on `HabitResponse` and `WidgetHabitItem` — **zero new top-level fields on `WidgetHabitItem`**.
   - Add unit tests in `tests/test_streaks.py` and API tests in `tests/test_api.py`.
2. **`ui-design-architect` (`frontend/index.html`, `frontend/js/api.js`, `frontend/js/ui/modal.js`, `frontend/js/ui/matrix.js`, `frontend/js/main.js`):**
   - Modal: add `Counter (Target / Day)` and `Checklist (Sub-tasks)` to `#habitTypeInput`, with `#counterFieldsGroup` (`Daily Target`, `Unit`, `Step Size`) and `#checklistFieldsGroup` (`textarea`, one item per line, 2..10 items).
   - Add compact mobile-safe **`#habitActionModal`** sheet (`100dvh`, `16px` inputs, `autocomplete="off"`, `touch-manipulation`, body scroll lock) for:
     - `counter`: quick `-step`, `+step`, exact numeric edit input, `Reset to 0`.
     - `checklist`: thumb-friendly checkbox list with live `2/3` count.
   - Matrix & phone cards:
     - `counter`: compact `5/8` badge + tapping day cell opens sheet (plus quick `+` button on card header for one-tap increment!).
     - `checklist`: compact `2/3` badge + tapping day cell opens sheet with checkboxes.
     - Both desktop and mobile views patch in place smoothly.
3. **`independent-critic-verifier`:**
   - Syntax checks on all modified JS + `mobile/scriptable/habit-widget.js`, Node VM smoke test with `counter` (`5/8`) and `checklist` (`2/3`) badges, Docker rebuild, live HTTPS probes, `verify-iteration.sh`, and adversarial diff review confirming zero new top-level fields on `WidgetHabitItem`.
