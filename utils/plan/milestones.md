# Milestone Roadmap (`habit-tracking`)

## M1: Core Full-Stack Application & Verification (Done)
- [x] SQLite schema, WAL/FK pragmas, `DB_PATH` isolation (`backend/database.py`)
- [x] Streak engine & Monday-based weekly stats (`backend/models.py`)
- [x] FastAPI REST API + static `/` mount (`backend/main.py`)
- [x] Idempotent 60-day seeder (`backend/seed.py`)
- [x] Orbit UI + Chart.js integration (`frontend/`)
- [x] Pytest unit & integration suite (`tests/`, 13 passing)
- [x] Multi-agent `.agents/` harness, hooks, skills, and `GEMINI.md`

## M2: Iterative Application Polish (Active — User-Feedback Driven)
- [x] **M2.1 — Habit Edit, Archive Manager & JSON Export** (`ADR-006`):
  - `PATCH /api/habits/{id}` + Add/Edit modal reuse with per-row Edit button
  - `POST /api/habits/{id}/restore`, `DELETE /api/habits/{id}?permanent=true`, `GET /api/habits?archived_only=true` + Archived Habits modal
  - Replace UI `Reset Demo` button with `Export JSON` (`GET /api/export`)
  - Pytest coverage for edit, restore, permanent delete, and export
- [x] **M2.2 — Monthly View, Prorated Score & Week-Turn Verification** (`ADR-008`):
  - `get_month_dates(reference_date, month_offset)` in `backend/models.py`
  - `GET /api/habits` and `GET /api/stats` support `period=week|month` & `month_offset<=0` with category filtering and elapsed-day averaging
  - Frontend `Week | Month` toggle, `‹ Month Year ›` navigation, clickable 1..N Monthly Habit Matrix with prorated Monthly Goal %, and Monthly Daily Completion Bar Chart
  - Pytest coverage for `get_month_dates`, monthly `/api/habits` & `/api/stats`, category filtering in month mode, and week-turn rollover (empty new week)

## M3: Chrome MV3 Time-Limit Habits (`ADR-009`, Complete)
- [x] **M3.1 — Backend Schema & Limit Streak Engine** (`backend/database.py`, `backend/models.py`, `tests/test_streaks.py`)
- [x] **M3.2 — Sync API & CORS** (`backend/main.py`, `tests/test_api.py`)
- [x] **M3.3 — Chrome MV3 Extension** (`extension/{manifest.json,background.js,popup.html,popup.js}`)
- [x] **M3.4 — Dashboard UI & Setup Docs** (`frontend/`, `README.md`)

## M4: Docker Packaging (Complete)
- [x] Author `.dockerignore`, `Dockerfile`, and `docker-compose.yml` with volume-mounted `DB_PATH`, local timezone mounts, `UID:GID` mapping, and healthcheck (`ADR-012`)
- [x] Support `/?view=mini` standalone Pomodoro desktop window mode and document Chrome extension + Docker setup in `README.md`


## M5: Remote Access, ARM64 Docker Portability & Scriptable Widget (`ADR-021`, Active)
- [x] **I1 — Host/Docker Readiness**: Multi-arch `Dockerfile`, `.env.example`, `.dockerignore` hygiene, parameterized loopback `docker-compose.yml`, SQLite volume safety (live container rebuild & `/data/habits.db` writable check verified).
- [x] **I2 — URL & CORS Portability**: Verified relative API paths (`frontend/js/config.js`, `frontend/js/api.js`, `manifest.webmanifest`), added strictly anchored `CORS_ORIGIN_REGEX` support in `backend/main.py`, preserved `extension/` compatibility, and added CORS tests in `tests/test_api.py`.
- [x] **I3 — Read-Only Widget Endpoint & Extension Retirement**: Added flat `GET /api/widget/summary` (`WidgetSummaryResponse`) in `backend/main.py` + `backend/models.py`, retired `extension/` and `chrome-extension://` CORS (`ADR-022`), and added contract tests in `tests/test_api.py` (35/35 passing).
- [x] **I4 — Scriptable Client Starter**: Created `mobile/scriptable/habit-widget.js` (JavaScriptCore-only, single top-level `BASE_URL`, `DrawContext` bar, small+medium layouts, offline fallback) + `mobile/scriptable/README.md`, cleaned leftover extension docstrings, verified live container endpoint.
- [x] **I5 — End-to-End Verification**: Tailscale Serve HTTPS live at `https://g15.tail41ba90.ts.net:8000` (tailnet only, `:443` untouched), `/api/health`, `/api/widget/summary`, and `/` all returning `200`, container healthy on `127.0.0.1:8000`, `verify-iteration.sh` passing (`35/35`); ready for manual iPhone 12 5G test.
- [x] **I6 — Post-Test Bugfix (Stale Widget + Interactive Toggles + UI Polish)**: Added `Cache-Control: no-store` headers on `GET /api/widget/summary`, optional `completed_date` on `POST /api/logs`, `refreshAfterDate` / cache-busting / `Updated HH:MM` / interactive `toggle:<id>` Scriptable 1.8+ buttons, Large widget card spacing, and responsive mobile header wrap in `frontend/index.html`.
- [x] **I7 — Read-Only Cached Widget, Speed Optimizations & Standalone PWA**: Simplified `mobile/scriptable/habit-widget.js` to read-only with `FileManager.local()` snapshot cache (`Cached · HH:MM`), added `GZipMiddleware` + static cache headers in `backend/main.py`, added optimistic toggle UI with rollback in `frontend/js/main.js`, and added PWA `scope` + iOS standalone meta tags.

## M6: Mobile-First Polish (iPhone 12 Safari PWA) & Large 2-Col Widget (Complete)
- [x] **I8 — Widget 2-Col Upgrade (Req 1) + `INDEX.md` sync**: Bump `GET /api/widget/summary` `limit` (`default=12`, `le=20`), update `tests/test_api.py`, rebuild Docker & probe live Tailscale HTTPS, upgrade `mobile/scriptable/habit-widget.js` Large layout to a compact 2-column grid (up to 12 habits, balanced rows, zero dead space), and sync `utils/memory/INDEX.md`.
- [x] **I9 — Compact KPI Grid + Mobile Copy Cleanup (Reqs 2 & 4)**: Convert top stats on iPhone 12 (~390px) into a dense 2-column (2×2) grid and tighten cramped/desktop-only copy across `frontend/index.html` and `frontend/js/`.
- [x] **I10 — Weekly Check-In Board UX + Graph Panes (Reqs 3 & 6)**: Optimize the weekly Check-In Board for thumb check-ins at ~390px and replace stacked charts with compact segmented/tabbed graph panes with proper Chart.js resize on switch.
- [x] **I11 — Expanded Icons & Colors Palette (Req 5)**: Expand `--orbit-*`-compatible accent colors and emoji/icon options across frontend picker, backend validation (if constrained), and Scriptable widget `ACCENT_MAP`.
- [x] **I12 — Pomodoro / Focus Timer Audit & Fix (Req 7)**: End-to-end audit of `frontend/js/pomodoro.js`, `backend/` Pomodoro endpoints, and `frontend/js/main.js` wiring for elapsed-timestamp drift resistance under iOS Safari backgrounding, logging, recovery, and mobile ergonomics.
- [x] **I13 — Post-Test Bugfix: Graph Tabs & Phone-Native Week/Month Check-In**: Fixed `Rate | Streaks | Time` tabs via deterministic `[data-chart-pane]` CSS + double-`requestAnimationFrame` resize, fixed iOS Safari sticky table cells (`border-separate` + `-webkit-sticky` + removed `overflow-hidden` ancestor), and added phone-native `md:hidden` habit cards (Week 7-pill row & Month Monday-aligned 7-col calendar grid) with in-place patching.
- [x] **I14 — Post-Test Mobile Fixes, Category Delete & Modal Audit**: Removed bare `.flex` from `#rateChartPane` + hardened `[data-chart-pane]` specificity (fixes `Rate` stacking on mobile), upgraded all 3 modals to `100dvh` scrollable `flex flex-col` shells with sticky footers & body scroll lock, added `@media (max-width: 639px)` `font-size: 16px !important` anti-zoom rule, and implemented `DELETE /api/categories/{id}` (safe habit reassignment, blocks last category) with full management UI & tests.
- [x] **I15 — Remove Time/Pomodoro & Add `book` Reading Habit Type (`ADR-023`)**: Removed all `focus_timer`, `limit`, Time-Evolution, and Pomodoro code/routes/tests (`frontend/js/pomodoro.js`, `frontend/js/mini_window.js`), simplified graph tabs to `Rate | Streaks`, and added deterministic `book` reading tracker (`total_pages`, `pages_per_day`, `starting_page`, `p. X–Y` / `Finished`) across backend, web UI, and Scriptable 2-col Large widget.

## M7: New Habit Types (`ADR-024`–`ADR-026`, Complete)
- [x] **I16 (M7.1) — `scheduled` (`X×/week`) + `milestone` (Course/Study Progress) + Widget `display_badge`**: Add `config_json` migration, weekly-quota `scheduled` habit with week-based streak (`Xw`), `milestone` reusing the `book` range engine, generic `display_badge` on `GET /api/widget/summary`, frontend modal/matrix/mobile-card UI, and Scriptable 2-col badge display.
- [x] **I17 (M7.2) — `counter` (Target-per-Day) + `checklist` (Sub-tasks)**: Daily numeric counter with `+step` / `-` / edit and expandable routine checklist (`2/3`).
- [x] **I18 (M7.3) — `clean_streak` + `rating` (1–5 Scale)**: Abstinence slip-tracking (`Clean 12d`) and 1–5 thumb pills plotted cleanly inside existing `Rate` / `Streaks` charts.

## M8: Data Integrity, Triage, Reminders & Widget Polish (`ADR-027`, Complete)
- [x] **I19 (M8.1) — Correctness & Backup Safety**: Fixed `GET /api/stats` streak/`clean_streak` parity with `get_widget_summary`, fixed `archived_modal.js` `streak_unit` (`w`/`d`), included `schema_version`/`categories`/`habit_log_meta` in `GET /api/export`, added atomic transactional `POST /api/import`, and added WAL-safe `scripts/backup-db.sh`.
- [x] **I20 (M8.2) — Mobile One-Tap Triage & Reminders**: Added frontend-only `All | Remaining` `.orbit-segmented` filter toggle (Week/Month views, `#allDoneEmptyState`), read-only `GET /api/reminders` (`Cache-Control: no-store`), and *Time of Day* iOS Shortcuts recipe in `mobile/scriptable/README.md`.
- [x] **I21 (M8.3) — Scriptable Widget Polish**: Added `top_streak_unit` (`"d"`/`"w"`) with day-equivalent ranking on `WidgetSummaryResponse` (keeping `WidgetHabitItem` locked at 13 keys), honored `top_streak_unit` in `mobile/scriptable/habit-widget.js`, and added optional `args.widgetParameter` single-habit Small widget with fallback.

## M9: One-Way Google Calendar Sync (`ADR-028`, Complete)
- [x] **I22 (M9.1) — Backend Integration, OAuth Script & Mocked Tests**: Add `google-api-python-client`/`google-auth`/`google-auth-oauthlib`, `.gitignore` secret protection, `scripts/setup-gcal-auth.py`, `docs/google-calendar-setup.md`, fail-soft `backend/gcal_sync.py` (secondary `"Habit Orbit"` calendar only), `GET /api/gcal/status` + `POST /api/gcal/sync`, and mocked `tests/test_gcal.py`.
- [x] **I23 (M9.2) — Mobile-First Calendar Sync UI**: Added reveal-on-toggle `Sync to Google Calendar`, `Reminder Time`, `Duration`, and `Notify before` fields inside `#habitModal` (`16px` inputs, `autocomplete="off"`), compact `#gcalStatusBar` + `Sync Now` control, and subtle `📅 HH:MM` chips on synced habits.
- [x] **I24 (M9 Bugfix) — `All | Remaining` + `Sync Now` Diagnosis & Fix (`21e45c0`)**: Added `?v=i24` cache-busters, live `Remaining (N)` count, `#gcalSyncIcon` spin + clear zero-op toast + `console.error`, exported `isHabitCompletedToday`, and added `tests/test_frontend_interactions.mjs` (`5/5` passing).
- [x] **I25 (Docs Sync) — Full Documentation & Memory Alignment**: Rewrote `README.md` (resolved `KI-002`), updated `docs/google-calendar-setup.md` with verified Google Cloud Console steps & troubleshooting, updated `mobile/scriptable/README.md`, created `docs/operations.md`, and refreshed `utils/memory/` & `utils/plan/`.
- [x] **I26 / I27 (M9.3–M9.4) — iOS Safari GCal UI Polish & Toggle Cleanup (`b3fd32a`, `3d1631b`)**: Fixed iOS Safari `Reminder Time` overflow, styled `Notify` select, and removed `All | Remaining` toggle per user request.

## M10: Today Organization & Rest-Day Streak Protection (Complete)
- [x] **I28 (M10.1) — `time_slot` Grouping & `sort_order` Reorder (`262e95c`)**: Idempotent `ALTER TABLE` columns, atomic `POST /api/habits/reorder`, collapsible groups, optimistic `↑`/`↓` reorder, and Check #9 uniform ES module cache-busting gate.
- [x] **I28.1 — Check-in Board Declutter (`2f237a4`)**: `table-fixed`, `w-32` Actions, capped sticky habit column, and 2-line mobile cards (Check #10).
- *(Dropped: **M10.2** `/api/review`, `#reviewCard`, `Avg Rating` trend line — intentionally dropped to keep the mobile UI lean.)*
- [x] **I30 (M10.3) — Rest-Day Streak Protection & Pi Migration Docs (`ecdf04e`, `?v=i30`)**: Merge-safe `{"rest_day": true}` in `habit_log_meta.meta_json`, neutral parity across streaks/stats/reminders/complete-all/widget (`display_badge: "Rest"`), unified shield toggle in `#habitActionModal` (Check #11), and off-site backup / `LATEST_DB` Pi migration checklist in `docs/operations.md`.

## M11: Dynamic Orbit Integrity, Automaticity Badges & Scriptable Medals (Complete)
- [x] **I31 (M11.1) — Automaticity Badge Engine & Web Trophy Case (`a126058`, `?v=i31`)**: Pure `backend/badges.py` (8-tier ladder 3–254d, 5 themes, 3-stage decay, `comeback_progress`, `rest_day` neutrality, `visual_state`), `GET /api/badges` (`no-store`), top-level `visual_state`/`featured_badges` on `GET /api/widget/summary` (`WidgetHabitItem` locked at 13 keys), header-only `#openBadgesBtn` + `100dvh` `#badgesModal` (Check #12), and `tests/test_badges.py` (88/88 pytest).
- [x] **I32 (M11.2) — Dynamic `DrawContext` Scriptable Widget Themes & Medals (`45ca065`)**: Pure `DrawContext` backgrounds (`thriving`, `at_risk`, `cracking`, `broken`, `shielded`), 8-material / 5-theme circular medals with crack/lost overlays, Large Medal Shelf footer (max 4), Small single-habit top-right medal, offline legacy cache guards, `mobile/scriptable/README.md` update, and mocked Node render suite (`tests/test_scriptable_widget.mjs`).
- [x] **I33 (M11.3) — iOS Medium Widget & Per-Habit Status/Medal Cards (`47523ee`)**: First-class `medium` widget, 2×2 per-habit status cards, highlight footer, shared `getHabitCardTheme` / `formatMedalProgressSubline` / `selectHighlightBadge` across `medium`/`large`/`small` (`DONE`/`TODAY`/`CRACK`/`LOST`/`REST`), and mocked Scriptable tests.
- [x] **I33.1 — Widget Memory Bounds & Error Fallback (`98f8f96`)**: Bounded `DrawContext` memory allocation, `extraLarge` → `large` fallback via `resolveWidgetFamily`, and top-level `try/catch` `#0f172a` error fallback for Large widget reliability.
- [x] **I33.2 — Crisp `2×` LoL Crests & Adaptive Scaling (`d453c25`)**: `2×` opaque backgrounds (`316×316` / `676×316` / `676×708`, `respectScreenScale = false`), `<= 88×88` memoized LoL-style ranked hexagonal/shield crests with real app emojis (`drawTextInRect`, `⭐` fallback), 4 tier-escalating flair brackets across all 8 tiers, zero-crack Rest overlays, `lost → cracked → urgent → done → rest` prioritization with `+N more` / `+N more in Orbit` overflow chips, and **14/14** mocked Scriptable tests (**88** pytest, **12/12** frontend checks, `?v=i31`).

## M12: Trophy Room & Persistent Medal Archive (Complete)
- [x] **I34 (M12) — Persistent `medal_history` & 3-Tab Trophy Room (`?v=i32`)**: Idempotent `CREATE TABLE IF NOT EXISTS medal_history` (non-cascading nullable `habit_id`, immutable `first_unlocked_at`, `comeback` pin support), `GET /api/badges` `trophy_room` (Diamond → Iron + Comeback, `is_archived_habit`), `GET /api/export` / `POST /api/import` parity with legacy backup fallback, `#badgesModal` 3 tabs (`Active`, `At Risk / Lost`, `Trophy Room`), Check #9 (`?v=i32`) + Check #13, **93/93** pytest, **13/13** frontend checks, **14/14** widget tests.