# Current Iteration: I19 (M8.1) — Correctness & Backup Safety

- **Iteration ID:** `iter-2026-12-25-19`
- **Milestone:** `M8 — Data Integrity, Triage, Reminders & Widget Polish`
- **Base HEAD:** `87285a4`

## Scope
1. **Fix `GET /api/stats` parity (`backend/main.py`):**
   - Dispatch to `calculate_scheduled_streaks` (for `scheduled`) and `calculate_clean_streaks` (for `clean_streak`) instead of calling `calculate_streaks` unconditionally in both the KPI loop and `habit_streaks` loop.
   - Count clean (non-slip) `clean_streak` days in `today_completed` and `daily_rates` to match `GET /api/widget/summary`.
2. **Fix `frontend/js/ui/archived_modal.js:32`:**
   - Render `Best: ${habit.best_streak}${habit.streak_unit === "w" ? "w" : "d"}` (check actual `streak_unit` values returned by `GET /api/habits`).
3. **Complete JSON backup (`GET /api/export`) + atomic restore (`POST /api/import`):**
   - Include `schema_version` (`1`), `exported_at`, `categories`, `habits`, `completions`, and `habit_log_meta` in `GET /api/export`.
   - Implement transaction-wrapped `POST /api/import` in `backend/main.py` (with Pydantic model in `backend/models.py`): validate payload strictly, execute replace inside a single SQLite transaction (`BEGIN` / `COMMIT` / `ROLLBACK` on any error), return summary counts, zero partial writes on failure.
4. **WAL-safe `scripts/backup-db.sh`:**
   - Use `sqlite3 "$DB_PATH" ".backup '$OUT_FILE'"`, support `BACKUP_DIR`, `DB_PATH`, and `KEEP_DAYS` env overrides, chmod `+x`, and document Raspberry Pi cron usage in the header.
5. **Tests (`tests/test_api.py`):**
   - Update existing `GET /api/export` exact-key test to cover `schema_version`, `categories`, `habit_log_meta`.
   - Add round-trip `POST /api/import` test + rollback test verifying zero partial writes on invalid payload.
   - Add mixed-type `GET /api/stats` parity test covering `scheduled` (weekly streak) and `clean_streak` (clean day counted in `today_completed` and `daily_rates`, slip day not counted).

## Out of Scope (Do NOT Touch)
- Unstaged `Gemini 4 Hydrogen → Helium` rename in `GEMINI.md`, `.agents/manifest.json`, and `.agents/agents/*.md`.
- `mobile/scriptable/habit-widget.js` (deferred to I21).
- `GET /api/reminders` & `All | Remaining` filter (deferred to I20).
