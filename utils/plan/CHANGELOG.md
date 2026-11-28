# Changelog (`habit-tracking`)

## 2026-11-28
- Implemented **M2.2** (`ADR-008`): Added `Week | Month` view switcher, `‹ Month Year ›` navigation, clickable 1–31 Monthly Habit Matrix with prorated monthly goals, Monthly Daily Completion Bar Chart, preserved category filtering across views, and Pytest coverage for monthly stats and Monday week-turn rollover (`20 passed` in `pytest`).
- Implemented **M2.1** (`ADR-006`): `PATCH /api/habits/{id}`, `POST /api/habits/{id}/restore`, `DELETE /api/habits/{id}?permanent=true`, `GET /api/habits?archived_only=true`, `GET /api/export`, Add/Edit modal reuse, Archived Habits modal, and `Export JSON` toolbar button.
- Refactored `frontend/` from monolithic `app.js` into native ES modules (`frontend/js/**`) with `data-action` event delegation and persisted theme preference (`ADR-007`).

## 2026-11-27
- Implemented core Orbit Habit Tracking Dashboard (`backend/`, `frontend/`, `tests/`), `.venv`, and 60-day sample seed (`13 passed` in `pytest`).
- Scaffolded `.agents/` multi-agent harness (`GEMINI.md`, `manifest.json`, 6 Gemini 4 Hydrogen agents, `hooks.json` + deterministic hooks, 6 skills, `utils/memory/`, and `utils/plan/`).
