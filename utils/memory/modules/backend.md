---
module: backend
status: verified
sources:
  - backend/database.py sha256=bfc0d0b157c8ac6ddd82ca2dab2d472184824416f6c0604ee4dc0e458f68fabb
  - backend/models.py sha256=01abfe070a61527185f7959b7e2776dcc28265f4a1551d3008bbad8da9b15481
  - backend/main.py sha256=74e3ebe449b81bc3606af7fb678035452c1e37a36fe67114e18efcb39d8e8bd8
  - backend/seed.py sha256=9fdd9a715e75a560152aadec80294db2dcdd2fd665efec79211aebe9d4d7d350
gates_passed: [pytest]
---

# Backend Module Digest

## Key Interfaces
- `backend/database.py`: `get_db_path()`, `get_connection()`, `init_db()`, `get_db()` (`habits`, `completions` tables).
- `backend/models.py`: `calculate_streaks()`, `get_week_dates()`, `parse_local_date()`, Pydantic v2 request/response models.
- `backend/main.py`: `/api/health`, `/api/habits` (GET/POST/DELETE), `/api/logs` (POST), `/api/logs/complete-all` (POST), `/api/stats` (GET), `/api/seed` (POST), static `/` mount.
- `backend/seed.py`: `seed_database(conn, force=False, reference_date=None)` deterministic 60-day seeder (`Random(42)`).
