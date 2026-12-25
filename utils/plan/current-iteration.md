# Iteration Plan: `iter-2026-12-25-15` (M6 / I15 — Remove Time/Pomodoro & Add `book` Reading Habit Type)

## Goal
Completely remove all `focus_timer`, `limit`, Time-Evolution, and Pomodoro features across `backend/`, `frontend/`, `mobile/`, and `tests/`, and introduce a clean, deterministic **`book` (Reading Tracker)** habit type with automatic daily page-range calculation (`p. 41–60`, final-page cap, `Finished`, custom starting page, uncheck rollback) across the web app, API, and Scriptable 2-column Large widget.

## Product & Schema Design (`ADR-023`)
- **Allowed `habit_type` values:** `Literal["positive", "book"]`. Removed `focus_timer` and `limit` are rejected with HTTP `422`.
- **SQLite migration (`backend/database.py`, zero data loss):**
  - Idempotent `ALTER TABLE habits ADD COLUMN ...` for:
    - `total_pages INTEGER`
    - `pages_per_day INTEGER`
    - `starting_page INTEGER NOT NULL DEFAULT 1`
  - Fresh schemas create only `habits`, `categories`, and `completions`. Existing legacy tables/columns on deployed DBs are ignored safely (no destructive `DROP TABLE` or wipe of `positive` habits/logs).
- **Deterministic page-range math (`compute_book_progress` in `backend/models.py`):**
  - `base_read = starting_page - 1`
  - `completed_before_today = count(d in completed_dates where d < today_key)`
  - `completed_total = count(completed_dates)`
  - `pages_read = min(total_pages, base_read + completed_total * pages_per_day)`
  - `is_finished = pages_read >= total_pages`
  - `book_progress_pct = min(100, round((pages_read / total_pages) * 100))`
  - `raw_start = base_read + completed_before_today * pages_per_day + 1`
  - If `raw_start > total_pages`: `book_start_page = None`, `book_end_page = None`, `book_range_label = "Finished"`
  - Else: `book_start_page = raw_start`, `book_end_page = min(total_pages, raw_start + pages_per_day - 1)`; `book_range_label = "Finished"` if `is_finished` else (`f"p. {start}"` if `start == end` else `f"p. {start}–{end}"`).

## Scoped Execution
1. **`fullstack-engineer`:** `backend/database.py`, `backend/models.py`, `backend/main.py`, `tests/test_api.py`, `tests/test_streaks.py`.
2. **`ui-design-architect`:** Delete `frontend/js/pomodoro.js` & `frontend/js/mini_window.js`; clean/update `frontend/index.html`, `frontend/styles.css`, `frontend/js/{api,state,charts,main}.js`, `frontend/js/ui/{modal,matrix}.js`, `mobile/scriptable/habit-widget.js`.
3. **`orchestrator-agent`:** Update `GEMINI.md`, `README.md`, `utils/memory/decisions.md` (`ADR-023`), `utils/memory/known-issues.md`, `utils/plan/`.
4. **`independent-critic-verifier`:** Syntax checks, grep zero-leftover check, `verify-iteration.sh`, `docker compose up -d --build`, live HTTPS probes (`/api/health`, `/api/widget/summary`, `/`), and adversarial diff review.
