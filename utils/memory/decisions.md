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

## ADR-021: Remote Access, ARM64 Docker Portability & Scriptable Widget Architecture
- **Context**: `habit-tracking` runs via Docker Compose on an Ubuntu PC today and will later migrate to a Raspberry Pi (`linux/arm64`) with private HTTPS remote access over 5G/Wi-Fi via Tailscale Serve and an iPhone 12 Scriptable 1.8+ widget.
- **Decision**:
  - Parameterize `docker-compose.yml` via `.env` (`.env.example` template) for `HOST_PORT`, `DATA_DIR`, `DB_PATH`, `TZ`, `PUID`/`PGID` while keeping loopback-only binding (`127.0.0.1:${HOST_PORT:-8000}:8000`) and multi-arch `python:3.12-slim` in `Dockerfile`.
  - Expose remotely via `tailscale serve --bg --https=<port> http://127.0.0.1:<port>` with zero open router ports (host `tailscale` install deferred to user confirmation).
  - Keep desktop web UI on relative `/api/...` paths and preserve Chrome MV3 `extension/` compatibility; support optional Tailscale `.ts.net` origins in CORS (I2).
  - Provide a lightweight read-only `GET /api/widget/summary` endpoint (I3) consumed by `mobile/scriptable/habit-widget.js` with a single `BASE_URL` constant (I4).

## ADR-022: Retire Chrome MV3 Extension & Define Flat Widget Summary Contract
- **Context**: With iPhone 12 access moving to the Safari PWA + Scriptable 1.8+ widget over Tailscale Serve, maintaining `extension/` and permitting `chrome-extension://` CORS origins adds dead weight and attack surface.
- **Decision**:
  - Delete `extension/` and remove `chrome-extension://` from `DEFAULT_CORS_ORIGIN_REGEX` in `backend/main.py`, `.env.example`, and `.gemini/hooks/verify-iteration.sh`.
  - Expose read-only `GET /api/widget/summary` (`today`, `limit` 1..10 default 6) returning flat `WidgetSummaryResponse` JSON (`date`, `today_completed`, `today_total`, `today_pct`, `remaining_count`, `top_streak`, `top_streak_habit`, `habits` sorted incomplete-first, `-current_streak`, `id ASC`).
  - Keep the harness lean (reuse `remote-mobile-deploy` skill and enforce payload shape in `tests/test_api.py` rather than adding a new hook or skill).

## ADR-023: Remove Time/Pomodoro Features & Add `book` Reading Habit Type
- **Context**: Time-tracking (`limit`, `focus_timer`, `domain_usage`, `focus_logs`, Time Evolution chart) and the Pomodoro floating timer do not fit Orbit's mobile-first iPhone 12 workflow.
- **Decision**:
  - Restrict `habit_type` to `Literal["positive", "book"]` (HTTP `422` for removed types).
  - Remove all Pomodoro routes/UI (`frontend/js/pomodoro.js`, `frontend/js/mini_window.js`, `#pomodoroPlayer`), `Time` graph pane (`Rate | Streaks` only), and `limit`/`focus_timer` code paths across backend, frontend, widget, and tests.
  - Leave legacy SQLite tables/columns safely ignored on existing databases (zero destructive wipe); add `total_pages`, `pages_per_day`, and `starting_page` via idempotent `ALTER TABLE` migrations.
  - Compute `book` daily target range deterministically from `starting_page`, `pages_per_day`, `total_pages`, and `completions` (`p. X–Y`, final-page cap, `Finished`, clean uncheck rollback) and surface `book_range_label` in `GET /api/widget/summary` and `mobile/scriptable/habit-widget.js`.

## ADR-024: M7 Extensible Habit Types (`config_json`), `scheduled` + `milestone`, & Generic Widget `display_badge`
- **Context**: Adding new habit types (`scheduled`, `milestone`, and future `counter`, `checklist`, `clean_streak`, `rating`) without repeated SQLite column bloat or per-type widget branching.
- **Decision**:
  - Add a single nullable `config_json TEXT` column to `habits` via idempotent `ALTER TABLE` (zero destructive wipe) to store type-specific config (`milestone` uses `{unit_label, total_units, daily_goal_units, start_unit}`). `scheduled` reuses `target_per_week` (`1..7`).
  - Generalize `compute_book_progress` via shared `compute_progress_range(...)` so `book` and `milestone` share identical deterministic range/cap/rollback math.
  - Evaluate `scheduled` streaks on Monday-anchored ISO weeks (`calculate_scheduled_streaks`) so rest days do not break weekly streaks, displaying `Xw` streaks and `X/Y this week` quotas.
  - Add generic `display_badge: str | None = None` to `WidgetHabitItem` (`GET /api/widget/summary`) so `mobile/scriptable/habit-widget.js` renders any habit type's short badge (`p. 41–60`, `3/4 wk`, `L7–8`, `Done`) generically with zero per-type branching.

## ADR-025: `counter` + `checklist` Habit Types, `habit_log_meta`, & Strict `display_badge` Widget Discipline
- **Context**: Support daily numeric targets (`counter`, e.g., `5/8 glasses`) and routine sub-tasks (`checklist`, e.g., `2/3`) without altering `completions` streak semantics or bloating `GET /api/widget/summary`.
- **Decision**:
  - Store `counter` (`{daily_target, unit_label, step_size}`) and `checklist` (`{items}`) definitions inside existing `habits.config_json`.
  - Add normalized `habit_log_meta` table (`habit_id, log_date, value, meta_json, updated_at`, `UNIQUE(habit_id, log_date)`) via `CREATE TABLE IF NOT EXISTS` (zero destructive migration).
  - Keep `completions` as the single source of truth for streaks and KPIs: sync a completion row automatically when `value >= daily_target` (`counter`) or `len(checked) == len(items)` (`checklist`), and delete it immediately when dropping below threshold.
  - Keep `WidgetHabitItem` strictly on the existing `display_badge` field (`"5/8"`, `"2/3"`) — zero new per-type top-level fields.

## ADR-026: `clean_streak` + `rating` (1–5 Scale) Reusing `config_json` & `habit_log_meta`
- **Context**: Close out M7 with abstinence tracking (`clean_streak`, counting clean days by default and recording slips) and quick 1–5 daily scoring (`rating`) without adding any new tables, columns, or `WidgetHabitItem` fields.
- **Decision**:
  - Reuse `habits.config_json` (`{start_date}` for `clean_streak`; `{low_label, high_label}` for `rating`) and `habit_log_meta` (slip markers + optional note for `clean_streak`; `1..5` values for `rating`).
  - Keep `POST /api/logs` rejecting both (`400`) and `POST /api/logs/complete-all` skipping both so slips never masquerade as check-ins.
  - `calculate_clean_streaks` walks local dates from `start_date` to `today`; slips reset the counter to `0` and removing a slip restores it immediately.
  - `rating` syncs `completions` when a value `1..5` is set and clears it when unset.
  - Expose strictly `display_badge` (`"12d"`, `"4/5"`, `"–/5"`) on `WidgetHabitItem` — zero new top-level fields.

## ADR-027: M8 Data Integrity, Local-First Reminders & Parameterized Scriptable Widget
- **Context**: Post-M7 read-only audit confirmed `GET /api/export` omitted `categories` and `habit_log_meta`, `GET /api/stats` dispatched `calculate_streaks` unconditionally (and undercounted `clean_streak`), `archived_modal.js` and `habit-widget.js` hardcoded `"d"` streak suffixes, and iPhone 12 users needed zero-infra evening reminders and fast remaining-only triage.
- **Decision**:
  - **I19**: Dispatch `_compute_row_streaks` and `_is_completed_on_date` in `GET /api/stats`; include `schema_version`, `categories`, and `habit_log_meta` in `GET /api/export` paired with atomic transaction-wrapped `POST /api/import` (`PRAGMA foreign_keys = ON`, child-to-parent delete, parent-to-child insert); add WAL-safe `scripts/backup-db.sh` (`sqlite3 .backup`).
  - **I20**: Keep reminders tailnet-native via read-only `GET /api/reminders` (`Cache-Control: no-store`, excludes `clean_streak` and completed items) polled by a *Time of Day* iOS Shortcut (no VAPID/Web Push/OAuth). Add client-only `All | Remaining` `.orbit-segmented` filter toggle.
  - **I21**: Add `top_streak_unit: Literal["d", "w"] = "d"` to `WidgetSummaryResponse` ranking by day-equivalent (`* 7` for weeks) while keeping `WidgetHabitItem` locked at 13 top-level keys; support optional `args.widgetParameter` (ID or case-insensitive name) for a single-habit Small Scriptable widget with fallback.

## ADR-028: One-Way Google Calendar Sync (`calendar.app.created` Secondary Calendar)
- **Context**: Native iOS Calendar widgets and push notifications are more reliable than Web Push over tailnet-only HTTPS, but public OAuth callbacks and primary-calendar read/write access violate Orbit's privacy and loopback-only principles.
- **Decision**:
  - Use a `Desktop app` OAuth 2.0 client (`scripts/setup-gcal-auth.py`, `InstalledAppFlow.run_local_server(port=0)`) with minimal scope `https://www.googleapis.com/auth/calendar.app.created` to create and manage **only** a dedicated `"Habit Orbit"` secondary calendar.
  - Store `gcal_credentials.json` and `gcal_token.json` (`0600`) inside `${DATA_DIR}` outside Git (`.gitignore` excludes `*credentials*.json` and `*token*.json`).
  - Persist optional calendar fields (`sync_to_calendar`, `reminder_time`, `duration_minutes`, `reminder_minutes_before`, `gcal_event_id`) inside existing `habits.config_json` with zero SQLite schema migrations.
  - Lazy-import Google API packages inside `backend/gcal_sync.py` and keep all sync operations strictly fail-soft so unconfigured, revoked, or offline states never block local habit CRUD or return HTTP `500`.
