# Architectural Decisions (`habit-tracking`)

## ADR-001: SQLite Storage & Path Isolation
- **Context**: Application runs natively on Ubuntu during development and will later be packaged in Docker.
- **Decision**: Resolve SQLite path from `DB_PATH` env var (default `~/.local/share/habit-tracking/habits.db`), enable `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL`, and override `DB_PATH` with `tmp_path` in `tests/conftest.py`.

## ADR-002: Soft-Archive Habit Lifecycle
- **Context**: Deleting a habit should not corrupt historical weekly completion rates or all-time records.
- **Decision**: `DELETE /api/habits/{id}` sets `archived_at` instead of hard-deleting rows; active queries filter `archived_at IS NULL`.

## ADR-003: Client-Anchored Local Dates & Monday Weeks
- **Context**: Habit streaks and Monday–Sunday week views depend on the user's local calendar day.
- **Decision**: Store `completed_date` as `YYYY-MM-DD`, accept optional `today` (`YYYY-MM-DD`) from the browser (defaulting to server local date), reject `completed_date > today` with HTTP 400, and compute weeks starting on Monday.

## ADR-004: Same-Origin Static Frontend + Chart.js In-Place Updates
- **Context**: Ported Orbit UI from `utils/habit_tracking_dashboard.html`.
- **Decision**: FastAPI mounts `frontend/` at `/` after `/api/*` routes; `frontend/app.js` uses relative `/api/...` URLs and updates `weeklyBarChart` and `streakComparisonChart` in place via `chart.update()`.

## ADR-005: Antigravity Harness Under `.agents/` & Deferred Docker Phase
- **Context**: Antigravity CLI discovers customizations in `.agents/`, and application features will iterate on user feedback before containerization.
- **Decision**: Use `.agents/` (`manifest.json`, 6 agents, 6 skills, `hooks.json` with `Stop` blocking only on failing `pytest`, `max_iterations=8`, `stagnation_cycles=3`) and defer `Dockerfile`/`docker-compose.yml` until app iterations conclude.

## ADR-006: Habit Editing, Archive Lifecycle & JSON Export (Items 1–3)
- **Context**: Moving Orbit from a demo to a personal app requires non-destructive editing, archive recovery, and safe backups without a destructive UI reset button.
- **Decision**:
  - `PATCH /api/habits/{id}` updates `name`, `category`, `emoji`, `color`, `target_per_week` on active habits without altering `completions`.
  - `POST /api/habits/{id}/restore` clears `archived_at`; `DELETE /api/habits/{id}?permanent=true` hard-deletes with cascade; `GET /api/habits?archived_only=true` lists archived habits.
  - `GET /api/export` downloads a full JSON backup (`habits` + `completions`); `Reset Demo` is removed from the UI toolbar (while `POST /api/seed` stays for CLI/dev).

## ADR-007: Native ES Module Frontend Architecture
- **Context**: Single-file `frontend/app.js` with inline `onclick` globals hindered adding new views and features cleanly.
- **Decision**: Split `frontend/` into native ES modules (`frontend/js/{config,dates,api,state,charts,main}.js` and `frontend/js/ui/{kpis,matrix,modal,toast}.js`) using `data-action` event delegation and zero bundler overhead.

## ADR-008: Monthly View, Prorated Monthly Goal & Period Query Params (M2.2)
- **Context**: Orbit focused solely on the Monday–Sunday weekly score; the user wants a Monthly view with category filtering preserved, plus verified clean rollover when a new week starts.
- **Decision**:
  - Extend `GET /api/habits` and `GET /api/stats` with `period: Literal["week", "month"] = "week"` and `month_offset: int = Query(default=0, le=0)` (no SQLite schema migration required).
  - Prorate each habit's monthly target as `min(days_in_month, round(target_per_week * days_in_month / 7))`.
  - Compute `daily_avg_pct` and `perfect_days` over elapsed days (`<= today`) in the selected month; future days in the current month are excluded from averages and disabled in the UI.
  - Add a `Week | Month` toggle in the header with `‹ Month Year ›` navigation, preserving `categoryFilter` across both views.
