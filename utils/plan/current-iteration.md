# Iteration Plan: `iter-2026-12-25-18` (M7.3 / I18 — `clean_streak` + `rating` 1–5 Scale)

## Goal
Close out Milestone **M7** by adding **`clean_streak`** (abstinence tracking with slip logging & optional note) and **`rating`** (quick 1–5 thumb-friendly scale) — reusing `habits.config_json` and `habit_log_meta` with **zero** new tables/columns and **zero** new top-level fields on `WidgetHabitItem`.

## Scoped Changes
1. **`.agents/hooks/design_audit_gate.py`:** Restore strict literal `'data-action="toggle-date"'` check (reverting the temporary substring relaxation from I17 now that `matrix.js` uses literal attributes).
2. **`fullstack-engineer` (`backend/models.py`, `backend/main.py`, `tests/test_streaks.py`, `tests/test_api.py`):**
   - Extend `HabitType = Literal["positive", "book", "scheduled", "milestone", "counter", "checklist", "clean_streak", "rating"]`.
   - Add `calculate_clean_streaks(start_date_str, slip_dates, reference_date) -> StreakResult`.
   - Add `SlipUpdateRequest` / `SlipUpdateResponse` and `RatingUpdateRequest` (`value: int | None = Field(default=None, ge=1, le=5)`) / `RatingUpdateResponse`.
   - Extend `HabitResponse` (NOT `WidgetHabitItem`!) with `start_date`, `low_label`, `high_label`, `today_is_slip`, `slip_dates`, `slip_notes`, `today_rating`, `daily_ratings`.
   - Add `POST /api/habits/{habit_id}/slip` and `POST /api/habits/{habit_id}/rating`.
   - Ensure `POST /api/logs` rejects `clean_streak`/`rating` (`400`) and `POST /api/logs/complete-all` skips them.
   - Keep `WidgetHabitItem` exact 13-key shape using `display_badge` only (`"12d"`, `"4/5"`, `"–/5"`).
   - Add unit & API tests for `clean_streak` and `rating`.
3. **`ui-design-architect` (`frontend/index.html`, `frontend/js/api.js`, `frontend/js/ui/modal.js`, `frontend/js/ui/matrix.js`, `frontend/js/main.js`):**
   - Modal: add `Clean Streak (Abstinence)` (`#cleanStreakFieldsGroup`: `Start Date`) and `Rating (1–5 Scale)` (`#ratingFieldsGroup`: `Low Label`, `High Label`).
   - Action Sheet (`#habitActionModal`):
     - `clean_streak`: show clean-day count, `Log Slip` (optional short note, `16px`, `autocomplete="off"`), or `Remove Slip` button.
     - `rating`: single row of 5 thumb-friendly pills (`1`–`5`) with `low_label` / `high_label` + `Clear` button.
   - Board & phone cards (`matrix.js`):
     - `clean_streak`: `Clean 12d` pill (emerald when clean today, rose when slip today); slip day cells show subtle rose indicator (literal `data-action="open-action-sheet"`).
     - `rating`: `4/5` pill; rated day cells display the numeric rating `1`–`5` cleanly inside the cell!
   - Keep `Rate | Streaks` tabs ONLY (zero `Time` tab!).
4. **`independent-critic-verifier`:** Syntax checks, Node VM widget smoke test with `clean_streak` (`12d`) and `rating` (`4/5`), Docker rebuild, live HTTPS probes, `verify-iteration.sh`, and adversarial review.
