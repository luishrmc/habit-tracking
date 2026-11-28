---
module: backend
status: verified
sources:
  - backend/database.py sha256=799084fe7515c7d8115db05a9c5c16a0482a360829fabaf85d0addab16960c5c
  - backend/models.py sha256=f81278df7954dceea6ef511c2d93bf7014ca3854e7da673835f5a1c79d39d2ec
  - backend/main.py sha256=87e252175edacaf5d205627f3b0f6c9394d65559be69fd922d0acedf0876eb76
  - backend/seed.py sha256=9fdd9a715e75a560152aadec80294db2dcdd2fd665efec79211aebe9d4d7d350
gates_passed: [pytest]
---

# Backend Module Digest

## Key Interfaces
- `backend/database.py`: `get_db_path()`, `get_connection()`, `init_db()`, `get_db()` (`habits`, `completions` tables).
- `backend/models.py`: `calculate_streaks()`, `get_week_dates()`, `parse_local_date()`, Pydantic v2 request/response models.
- `backend/main.py`: `/api/health`, `/api/habits` (GET/POST/DELETE), `/api/logs` (POST), `/api/logs/complete-all` (POST), `/api/stats` (GET), `/api/seed` (POST), static `/` mount.
- `backend/seed.py`: `seed_database(conn, force=False, reference_date=None)` deterministic 60-day seeder (`Random(42)`).
