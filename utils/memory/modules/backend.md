---
module: backend
status: verified
sources:
  - backend/database.py sha256=cf896f61d751f9986f319fb873df887959737c373f120748ef42a7f362eaaa8e
  - backend/models.py sha256=11c62db34f03afc152edc4dc4cdcff4848b8bbe7d4f3e6a8e529648d7ff8be88
  - backend/main.py sha256=8b8478712f5fe72ee3d27e230210870f948d456851fcc5fdf17dcb99e491dabb
  - backend/seed.py sha256=9fdd9a715e75a560152aadec80294db2dcdd2fd665efec79211aebe9d4d7d350
gates_passed: [pytest]
---

# Backend Module Digest

## Key Interfaces
- `backend/database.py`: `get_db_path()`, `get_connection()`, `init_db()`, `get_db()` (`habits`, `completions` tables).
- `backend/models.py`: `calculate_streaks()`, `get_week_dates()`, `parse_local_date()`, Pydantic v2 request/response models.
- `backend/main.py`: `/api/health`, `/api/habits` (GET/POST/DELETE), `/api/logs` (POST), `/api/logs/complete-all` (POST), `/api/stats` (GET), `/api/seed` (POST), static `/` mount.
- `backend/seed.py`: `seed_database(conn, force=False, reference_date=None)` deterministic 60-day seeder (`Random(42)`).
