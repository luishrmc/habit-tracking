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
