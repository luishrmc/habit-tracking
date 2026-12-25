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

## ADR-009: Chrome MV3 Time-Limit Habits & Domain Usage Sync (M3.1–M3.4)
- **Context**: Support time-limit habits (e.g., `< 30 min/day` on `youtube.com`) by capturing active foreground Chrome tab time without losing state when MV3 service workers suspend.
- **Decision**:
  - Extend `habits` with `habit_type` (`'positive' | 'limit'`), `max_minutes_per_day`, and `tracked_domains` (JSON array), plus a `domain_usage` table (`habit_id, usage_date, domain, seconds_spent`) in `backend/database.py`.
  - Match domains by normalized hostname + subdomain suffix (`host == pat or host.endswith("." + pat)`).
  - Evaluate `limit` streaks from `created_at` local date through `yesterday` (provisional "On Track" during `today`, finalized at day close; immediate breach if `today_usage > max_seconds`).
  - Expose `GET /api/usage/tracked-domains` and `POST /api/usage/sync` with `CORSMiddleware` (`chrome-extension://.*`, `localhost`, `127.0.0.1`).
  - Build a zero-build unpacked MV3 extension in `extension/` using `chrome.tabs`, `chrome.windows.onFocusChanged`, `chrome.idle`, `chrome.alarms` (30s), and `chrome.storage.local`.

## ADR-010: Time-Limit Parity, Units, Live Sync, Time-Evolution Chart & Custom Categories
- **Context**: Refine Time Limit habits for real-time usability, unit flexibility, time-evolution analytics, and custom category organization.
- **Decision**:
  - **Goal & Streak Parity**: Time-limit habits count `today` as completed (and part of `current_streak`) while `today_usage_seconds <= max_minutes_per_day * 60`, revoking immediately if exceeded.
  - **Units**: Store canonical `max_minutes_per_day` (integer) + `limit_unit` (`'minutes' | 'hours'`) in `habits` so the UI converts inputs/labels cleanly (e.g., `1.5h / 2h` or `45m / 60m`).
  - **Live Sync**: `frontend/js/main.js` polls `/api/habits`, `/api/stats`, and `/api/usage/history` every 10s while `document.visibilityState === 'visible'` and updates DOM/Chart.js in place.
  - **Time-Evolution Analytics**: `GET /api/usage/history` returns daily time spent vs. limit threshold for a selected `limit` habit across `week` or `month` periods.
  - **Custom Categories (Max 5)**: Persist categories in a `categories` SQLite table (seeded with 3 defaults) and enforce a strict 5-category cap in `POST /api/categories` (HTTP 400) and the UI.

## ADR-011: Timed Focus Habits & Floating Pomodoro Mini-Player (M4.1)
- **Context**: Add positive daily duration goals (`focus_timer`, e.g., 30m reading) with a drift-free Pomodoro mini-player without covering dashboard content.
- **Decision**:
  - Extend `habits` with `habit_type = 'focus_timer'`, `target_minutes_per_day`, `pomodoro_focus_minutes` (default 25), `pomodoro_break_minutes` (default 5), and add `focus_logs` (`habit_id, focus_date, seconds_spent`).
  - Strict Completion Gate: `focus_timer` marks a day complete and credits `calculate_streaks` only when `seconds_spent >= target_minutes_per_day * 60` (reusing `calculate_streaks` on qualifying dates).
  - Cap each Focus block to `min(pomodoro_focus_minutes * 60, remaining_daily_target)` so shorter targets finish in one block and longer targets split across Pomodoro cycles; exclude Break time from progress.
  - Persist timer timestamps (`startedAtMs`, `accumulatedMs`, `phase`) in `localStorage` for drift-free countdowns across tab throttling and reloads; move `#toastContainer` to `top-20 right-5` to avoid overlapping the bottom-right mini-player.

## ADR-012: Single-Container Docker Deployment & Standalone Mini-Window (M4.2)
- **Context**: Package Orbit for background Ubuntu deployment with host-persisted SQLite, local timezone alignment, and standalone Pomodoro desktop window support.
- **Decision**:
  - `Dockerfile` (`python:3.12-slim`, `uvicorn backend.main:app --host 0.0.0.0 --port 8000`) + `.dockerignore` excluding `.git/`, `.venv/`, `*.db`, `extension/`, `out/`.
  - `docker-compose.yml` binds `127.0.0.1:8000:8000`, mounts `${HOME}/.local/share/habit-tracking:/data` (`DB_PATH=/data/habits.db`), `/etc/localtime:/etc/localtime:ro`, `/etc/timezone:/etc/timezone:ro`, runs as `user: "${UID:-1000}:${GID:-1000}"`, and sets `restart: unless-stopped`.
  - `/?view=mini` renders `#pomodoroPlayer` standalone (launched via `google-chrome --app=http://127.0.0.1:8000/?view=mini`) and syncs with the full dashboard via `localStorage` `storage` events and `/api/focus/sync`.

## ADR-013: UI Design Architect, Design Consistency Gate & UI Refinements (M4.3)
- **Context**: Enforce visual consistency, custom dropdowns, unified time-based habit rows, and styled Document Picture-in-Picture mini-windows across `frontend/`.
- **Decision**:
  - Added `ui-design-architect` agent (`.agents/agents/ui-design-architect.md`), `design-system-audit` & `ui-component-refinement` skills (`.agents/skills/`), and `design_audit_gate.py` integrated into `stop_test_gate.py` (`design_max_iterations: 5`).
  - Defined `--orbit-*` CSS tokens in `frontend/styles.css` and built `frontend/js/ui/select.js` (progressive `appearance: base-select` + keyboard-accessible `.orbit-dropdown` enhancement for all `<select class="orbit-select">`).
  - Unified `limit` and `focus_timer` rows in `frontend/js/ui/matrix.js` via `renderDurationDayCell` and `renderTimeGoalCell` with subtle semantic pills (`Limit` vs `Focus`).
  - Upgraded `openPomodoroPopout()` in `frontend/js/pomodoro.js` to use `documentPictureInPicture.requestWindow({ disallowReturnToOpener: true })` with full stylesheet/theme cloning and `pagehide` dock-back.

## ADR-014: Authoritative Backend Pomodoro State, Chrome Extension Controls & `.localhost` Identity
- **Context**: `localStorage` prevented the Chrome MV3 extension from sharing live Pomodoro timer state with the web dashboard and Document Picture-in-Picture mini-window, and `127.0.0.1:8000` displayed a raw IP in Chrome's PiP origin bar.
- **Decision**:
  - Added `pomodoro_state` singleton table in `backend/database.py` and `GET /api/pomodoro/state`, `POST /api/pomodoro/start`, `POST /api/pomodoro/pause`, `POST /api/pomodoro/reset` in `backend/main.py` with server-side phase rollover and `focus_logs` crediting.
  - Added `frontend/manifest.webmanifest` (`Habit Orbit`), `#pomodoroBrandStrip` in PiP/mini mode, and `CORSMiddleware` support for `http://habit-orbit.localhost:8000`.
  - Updated `extension/{manifest.json,background.js,popup.html,popup.css,popup.js}` to host the Orbit Focus Timer mini-player synced against `/api/pomodoro/state`.

## ADR-015: Enforced 4-Agent Harness, Duration Row Parity & Extension Popup Mini-Window
- **Context**: Needed deterministic multi-agent governance (`GEMINI.md`, `.gemini/skills/`, `.gemini/hooks/verify-iteration.sh`, `.git/hooks/pre-commit`), exact visual/cursor parity between `limit` and `focus_timer` rows, and an app-branded Focus Timer mini-window without Document PiP's raw origin bar.
- **Decision**:
  - Added Orchestrator Write Lock and sequential 4-agent checkpointing (`utils/memory/iteration-state.json`) enforced by `.gemini/hooks/verify-iteration.sh` and `.git/hooks/pre-commit` (`scripts/install-git-hooks.sh`).
  - Removed `isLimit && beforeCreated` dimming and non-future `disabled` / `cursor-default` in `frontend/js/ui/matrix.js` (`renderDurationDayCell`) so `limit` and `focus_timer` rows share identical brightness, borders, hover, and `cursor-pointer`.
  - Replaced `documentPictureInPicture` in `frontend/js/pomodoro.js` with `ORBIT_OPEN_MINI_POPUP` -> `extension/content_bridge.js` -> `chrome.windows.create({ url: chrome.runtime.getURL("mini.html"), type: "popup", width: 340, height: 410 })` + `/?view=mini` fallback, and added the Habit Orbit gradient flame SVG logo to `#pomodoroBrandStrip` and `extension/mini.html`.

## ADR-016: Form & Input Styling Invariant, Unified Duration Rows & Keyed In-Place Patching
- **Context**: Native browser autofill popups on `<input>` elements, `<i data-lucide="x">` breach markers on uncompleted `limit` habit day cells, and unconditional `innerHTML` / `chart.update()` calls during 10s background polling caused visual regressions and zero-reset bar animations.
- **Decision**:
  - **Form & Input Styling Invariant**: Ban `<datalist>` and `autocomplete="on"` across `frontend/` and `extension/`; require `autocomplete="off"` on every `<input>`, custom `.orbit-autocomplete-menu` / `.orbit-autocomplete-item` suggestions styled with `--orbit-*` tokens, and `.orbit-select` on every `<select>`.
  - **Unified Duration Rows**: Remove the `else if (isLimit)` `<i data-lucide="x">` branch in `frontend/js/ui/matrix.js` (`renderDurationDayCell`) so `limit` and `focus_timer` rows share identical day-cell structure without `X` markers.
  - **Keyed In-Place DOM & Chart.js Patching**: Reconcile `#habitMatrixBody` rows by `data-habit-id` and update progress bars (`style.width`), labels, and streaks in place without rebuilding DOM nodes or replaying `animate-pop`; pass `{ animate: false }` (`chart.update('none')`) on background polling ticks in `frontend/js/charts.js` and `frontend/js/main.js`. Extension Pomodoro cards (`extension/popup.js`, `extension/mini.js`) similarly patch `style.width` and `textContent` in place without replacing `#pomoCard.innerHTML`.

## ADR-017: Chromeless MiniWindowRegistry, Unified Brand Icon, 8-Color/12-Icon Palette & Manual Pomodoro Phase-Start
- **Context**: External Chrome popup spawning for the Focus Timer created OS window chrome, brand icons varied across surfaces (`flame` vs `.brand-dot`), accent/icon choices needed expansion, and auto-starting Break after Focus caused users to miss transitions without deliberate acknowledgement.
- **Decision**:
  - **Chromeless Draggable `MiniWindowRegistry`**: Replaced external `ORBIT_OPEN_MINI_POPUP` spawning in `frontend/js/pomodoro.js` with an in-app draggable, viewport-clamped floating widget (`frontend/js/mini_window.js`) persisted in `localStorage`.
  - **Unified Brand Icon & PNG Assets**: Standardized on the `#0f172a` orbital-ring (`#6366f1`) + emerald node/checkmark (`#10b981`) icon in `frontend/favicon.svg`, `frontend/manifest.webmanifest`, `extension/icons/icon{16,32,48,128}.png`, and `extension/manifest.json`.
  - **Curated Palette & Icons**: Expanded `COLOR_PALETTES` to 8 `--orbit-accent-*` tokens (preserving legacy `purple` fallback) and curated `EMOJI_OPTIONS` (`HABIT_ICONS`) to 12 habit icons.
  - **Manual Phase-Start & Multi-Channel Alerts**: `_reconcile_pomodoro` in `backend/main.py` transitions `focus -> break (idle)` and `break -> focus (idle)` with `target_end_ts = NULL` without auto-starting; `start_pomodoro` preserves the pending `idle` phase (`break` or `focus`) unless switching habits or `remaining_seconds <= 0`. `frontend/js/pomodoro.js` and `extension/background.js` (`chrome.notifications`) announce `running -> idle` transitions.

## ADR-018: Dark Segmented-Control Tokens, Persistent Companion Window & Shared MiniWindowRegistry
- **Context**: Period/range/today buttons (`This week`, `This month`, `Week`, `Month`, `Weekly`, `Monthly`) rendered with white backgrounds in dark mode due to hardcoded `bg-white` and undefined `brand-950`/`brand-800` Tailwind shades, while `frontend/js/pomodoro.js`, `extension/popup.js`, and `extension/mini.js` duplicated Pomodoro/time-limit logic and lacked a persistent out-of-page companion window.
- **Decision**:
  - **Dark Segmented-Control Tokens & Audit Gate**: Added `.orbit-segmented`, `.orbit-segmented-btn` (`.is-active`), `.orbit-nav-icon-btn`, and `.orbit-today-btn` in `frontend/styles.css` using `--orbit-*` tokens, applied them in `frontend/index.html` and `frontend/js/main.js`, and hardened `.agents/hooks/design_audit_gate.py` to reject `bg-white` / `bg-brand-950` on buttons.
  - **Shared `MiniWindowRegistry` (`widget_core.js`)**: Extracted shared formatters, countdown math, API client, and `MiniWindowRegistry` with `focus_timer` and `time_limit` adapters into `frontend/js/widget_core.js` and `extension/widget_core.js`.
  - **Persistent Out-of-Page Companion Window**: Built `extension/widget.html` + `extension/widget.js` (single-instance 360×520 popup managed by `openOrFocusCompanionWindow()` and `openOrFocusDashboardTab()` in `extension/background.js`, triggered via `ORBIT_OPEN_COMPANION` in `extension/content_bridge.js` and `#openCompanionBtn` in `extension/popup.js`), with `frontend/widget.html` + `frontend/js/widget.js` as the web fallback.

## ADR-019: In-App Mini-Player Consolidation, Month Scroll Ergonomics & Unified Time Tracking Evolution
- **Context**: External pop-out/companion windows (`widget.html`, `mini.html`, `content_bridge.js`) duplicated `MiniWindowRegistry` and added unwanted OS popup chrome, Month-view tables lacked a sticky habit column and styled horizontal scroll, and `GET /api/usage/history` only served `limit` habits.
- **Decision**:
  - **In-App & Extension Consolidation**: Removed `extension/{widget.html,widget.js,widget_core.js,mini.html,mini.js,content_bridge.js}`, `frontend/{widget.html,js/widget.js,js/widget_core.js}`, `content_scripts` in `extension/manifest.json`, and `openOrFocusCompanionWindow()` (`chrome.windows.create`) in `extension/background.js`, retaining in-app `MiniWindowRegistry`, `/?view=mini`, and the Chrome extension popup.
  - **Month-View Scroll & Sticky Column**: Added `#matrixScrollContainer.orbit-matrix-scroll` with styled 8px horizontal scrollbar, wheel-to-horizontal scrolling, opaque `.orbit-sticky-header`/`.orbit-sticky-col` sticky column, and smart scroll-to-today on Month view entry (preserving `scrollLeft` on 10s background refreshes).
  - **Unified Time Tracking Evolution**: Extended `TimeEvolutionPoint` (`met_target`) and `TimeEvolutionResponse` (`habit_type`, `target_minutes_per_day`) in `backend/models.py`, generalized `GET /api/usage/history` in `backend/main.py` to serve both `limit` (`_fetch_usage_by_habit`) and `focus_timer` (`_fetch_focus_by_habit`) habits across `week` and `month` periods, and updated `#timeEvolutionPane` + `renderTimeEvolutionChart` in `frontend/`.

## ADR-020: Historical Threshold Persistence (`habit_target_history`), Scroll Isolation & Scrollable Streak Momentum
- **Context**: Updating a `limit` or `focus_timer` habit's daily threshold overwrote `habits.max_minutes_per_day` / `target_minutes_per_day` in place, retroactively altering historical `exceeded` / `met_target` evaluations and flattening the reference line in `GET /api/usage/history`; additionally, Monthly Check-In Board wheel events chained to page scroll at horizontal boundaries and Streak Momentum capped at 6 habits.
- **Decision**:
  - **Historical Threshold Snapshots**: Added `habit_target_history` (`habit_id`, `target_minutes`, `effective_date`, `UNIQUE(habit_id, effective_date)`) with startup backfill in `backend/database.py`, `_upsert_target_history` on `create_habit` / `update_habit`, and per-day `MAX(effective_date) <= day_key` resolution in `GET /api/usage/history` (`TimeEvolutionPoint.target_minutes`, `TimeEvolutionResponse.target_minutes`) rendered via `stepped: 'before'` in `renderTimeEvolutionChart`.
  - **Scroll Isolation & Uncapped Streak Chart**: Added `overscroll-behavior: contain` and unconditional wheel `preventDefault()` on `#matrixScrollContainer` and `#streakChartScrollContainer` (`.orbit-streak-scroll`), and removed the 6-habit slice in `renderStreakComparisonChart` with dynamic height (`items.length > 5 ? max(240, items.length * 44) : 240`).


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
