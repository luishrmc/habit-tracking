# Changelog (`habit-tracking`)

## 2026-11-28
- Implemented **M4.2** (`ADR-012`): Added `.dockerignore`, `Dockerfile`, and `docker-compose.yml` (`127.0.0.1:8000`, host SQLite volume, `/etc/localtime` & `/etc/timezone` mounts, `UID:GID` user mapping), `/?view=mini` standalone Pomodoro window mode with cross-tab `storage` sync, and `README.md` Docker/extension/desktop-shortcut guide.
- Implemented **M4.1** (`ADR-011`): Added `focus_timer` habit type, `focus_logs` table, `POST /api/focus/sync` with strict 100% completion gate, `Minutes | Hours` unit support, and a drift-free floating Pomodoro mini-player (`frontend/js/pomodoro.js`) with `localStorage` persistence, Web Audio chimes, and collapse-to-pill toggle (`28 passed` in `pytest`).
- Implemented **M3.5** (`ADR-010`): Removed numeric input spinners + wheel scroll, added `Minutes | Hours` unit selector, 10s visibility-gated live dashboard sync, real-time Time-Limit goal & streak parity, Weekly/Monthly Time-Evolution Chart (`GET /api/usage/history`), and custom categories with 5-category cap (`GET/POST /api/categories`, `26 passed` in `pytest`).
- Implemented **M3.1–M3.4** (`ADR-009`): Added SQLite `domain_usage` table & `habits` migration (`habit_type`, `max_minutes_per_day`, `tracked_domains`), day-close limit streak engine, `CORSMiddleware` + `/api/usage/tracked-domains` + `/api/usage/sync`, unpacked Chrome MV3 extension (`extension/`), Orbit modal & time-budget matrix UI, and Pytest coverage (`24 passed` in `pytest`).
- Implemented **M2.2** (`ADR-008`): Added `Week | Month` view switcher, `‹ Month Year ›` navigation, clickable 1–31 Monthly Habit Matrix with prorated monthly goals, Monthly Daily Completion Bar Chart, preserved category filtering across views, and Pytest coverage for monthly stats and Monday week-turn rollover (`20 passed` in `pytest`).
- Implemented **M2.1** (`ADR-006`): `PATCH /api/habits/{id}`, `POST /api/habits/{id}/restore`, `DELETE /api/habits/{id}?permanent=true`, `GET /api/habits?archived_only=true`, `GET /api/export`, Add/Edit modal reuse, Archived Habits modal, and `Export JSON` toolbar button.
- Refactored `frontend/` from monolithic `app.js` into native ES modules (`frontend/js/**`) with `data-action` event delegation and persisted theme preference (`ADR-007`).

## 2026-11-27
- Implemented core Orbit Habit Tracking Dashboard (`backend/`, `frontend/`, `tests/`), `.venv`, and 60-day sample seed (`13 passed` in `pytest`).
- Scaffolded `.agents/` multi-agent harness (`GEMINI.md`, `manifest.json`, 6 Gemini 4 Hydrogen agents, `hooks.json` + deterministic hooks, 6 skills, `utils/memory/`, and `utils/plan/`).
