# Changelog (`habit-tracking`)

## 2026-11-28
- Refactored `frontend/` from monolithic `app.js` into native ES modules (`frontend/js/**`) with `data-action` event delegation and persisted theme preference (`ADR-007`).

## 2026-11-27
- Implemented core Orbit Habit Tracking Dashboard (`backend/`, `frontend/`, `tests/`), `.venv`, and 60-day sample seed (`13 passed` in `pytest`).
- Scaffolded `.agents/` multi-agent harness (`GEMINI.md`, `manifest.json`, 6 Gemini 4 Hydrogen agents, `hooks.json` + deterministic hooks, 6 skills, `utils/memory/`, and `utils/plan/`).
