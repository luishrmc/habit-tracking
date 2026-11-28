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
