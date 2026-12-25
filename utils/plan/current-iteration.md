# Iteration Plan: `iter-2026-12-25-16` (M7 / I16 — `scheduled` + `milestone` + Generic Widget `display_badge`)

*(Note: Follows committed `f6e3f2e`, which was `I15` — Time/Pomodoro removal & `book`.)*

## Goal
Add **`scheduled`** (frequency-based `X×/week` with week-based streak that never punishes rest days) and **`milestone`** (course/study progress reusing the `book` deterministic range engine) plus a generic **`display_badge`** field on `GET /api/widget/summary` consumed by `mobile/scriptable/habit-widget.js`.

## Scoped Changes
1. **`fullstack-engineer` (`backend/database.py`, `backend/models.py`, `backend/main.py`, `tests/test_api.py`, `tests/test_streaks.py`):**
   - Add nullable `config_json TEXT` column to `habits` via idempotent `ALTER TABLE` (zero destructive wipe).
   - Set `HabitType = Literal["positive", "book", "scheduled", "milestone"]`.
   - Extract shared `compute_progress_range(...)` in `backend/models.py` used by both `book` and `milestone`.
   - Add `calculate_scheduled_streaks(completed_dates, ref_date, weekly_target)` in `backend/models.py` (Monday-anchored ISO weeks; current week grace period if not yet met; rest days don't break streak).
   - Extend `HabitCreate`, `HabitUpdate`, `HabitResponse`:
     - `scheduled`: uses `target_per_week` (`1..7`, HTTP `422` for `0` / `8`); returns `week_completed`, `week_target`, `display_badge` (`"3/4 wk"`), and weekly streak in `current_streak` / `best_streak` (with `streak_unit: "days" | "weeks"`).
     - `milestone`: accepts `unit_label` (1..24 chars, default `"Lesson"`), `total_units` (1..50000), `daily_goal_units` (1..10000), `start_unit` (1..total_units, default `1`); persisted cleanly in `config_json`; returns `unit_label`, `total_units`, `daily_goal_units`, `start_unit`, `units_read`, `milestone_start`, `milestone_end`, `milestone_range_label`, `milestone_progress_pct`, `is_finished`, `display_badge` (`"L7–8"` / `"Done"`).
   - Add `display_badge: str | None = None` to `WidgetHabitItem` (`GET /api/widget/summary`).
   - Add unit & API tests for `scheduled`, `milestone`, validation (`weekly_target` `0`/`8` -> `422`), rollback, and widget `display_badge`.
2. **`ui-design-architect` (`frontend/index.html`, `frontend/js/ui/modal.js`, `frontend/js/ui/matrix.js`, `frontend/js/main.js`, `mobile/scriptable/habit-widget.js`):**
   - Modal: Add `Scheduled (X×/week)` and `Milestone (Course / Units)` options to `#habitTypeInput`, plus `#milestoneFieldsGroup` (`Unit Label`, `Total Units`, `Goal / Day`, `Start Unit` — all `16px` mobile-safe, `autocomplete="off"`).
   - Matrix (desktop table & phone `#habitMobileCards` Week/Month):
     - `scheduled`: show compact **`3/4 this week`** badge and **`Xw`** streak pill (emerald when week quota met).
     - `milestone`: show compact **`Lesson 7–8`** / **`Completed`** pill and **`12 / 24 (50%)`** progress subtitle, patched in place on optimistic toggle & refresh.
   - Scriptable widget (`mobile/scriptable/habit-widget.js`): read generic `habit.display_badge || habit.book_range_label` cleanly in Large 2-col cards and Medium rows (zero per-type branching bloat, strict JSC safety).
3. **`independent-critic-verifier`:** Syntax checks, Node VM widget smoke test, Docker rebuild, live Tailscale HTTPS probes, `verify-iteration.sh`, and adversarial diff review.
