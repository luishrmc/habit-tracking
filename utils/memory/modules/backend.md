---
module: backend
status: verified
sources:
  - backend/database.py sha256=77ae051a28dd780407378e7c6d1ded6d4f5e46002382a8653fcf44674b778619
  - backend/models.py sha256=ffda662ffe8b4da85863c60d1f2efb2d56832ec7d98a619b9c8c58798a343b71
  - backend/main.py sha256=efea890f9624f8a82f8708382de3a25f9a4169b3c3a7212abf9a449dd9537910
  - backend/seed.py sha256=9fdd9a715e75a560152aadec80294db2dcdd2fd665efec79211aebe9d4d7d350
gates_passed: [pytest]
---

# Backend Module Digest

## Key Interfaces
- `backend/database.py`: `get_db_path()`, `get_connection()`, `init_db()`, `get_db()` (`habits`, `completions` tables).
- `backend/models.py`: `calculate_streaks()`, `get_week_dates()`, `parse_local_date()`, Pydantic v2 request/response models.
- `backend/main.py`: `/api/health`, `/api/habits` (GET/POST/DELETE), `/api/logs` (POST), `/api/logs/complete-all` (POST), `/api/stats` (GET), `/api/seed` (POST), static `/` mount.
- `backend/seed.py`: `seed_database(conn, force=False, reference_date=None)` deterministic 60-day seeder (`Random(42)`).
