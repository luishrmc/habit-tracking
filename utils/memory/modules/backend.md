---
module: backend
status: verified
sources:
  - backend/database.py
  - backend/models.py
  - backend/badges.py
  - backend/gcal_sync.py
  - backend/main.py
  - backend/seed.py
gates_passed: [pytest]
---

# Backend Module Digest

- **27 API routes** in `backend/main.py` (8 habit types: `positive`, `book`, `scheduled`, `milestone`, `counter`, `checklist`, `clean_streak`, `rating`).
- `backend/database.py`: SQLite WAL + FK (`DB_PATH` env, zero `DROP TABLE`), tables including `habits`, `completions`, `categories`, `habit_log_meta`, `medal_history`.
- `backend/badges.py`: 8-tier automaticity medal engine, 5 themes, 3-stage decay, rest-day neutrality, Trophy Room sync.
- `backend/gcal_sync.py`: Fail-soft one-way Google Calendar sync (`calendar.app.created` secondary calendar, archive cleanup guard).
- `WidgetHabitItem` strictly locked at **13 top-level keys** (`GET /api/widget/summary`, `no-store`).
