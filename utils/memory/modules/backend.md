---
module: backend
status: verified
sources:
  - backend/database.py sha256=cf896f61d751f9986f319fb873df887959737c373f120748ef42a7f362eaaa8e
  - backend/models.py sha256=3322d94a3bdb43d0daaa82e1bd3c4facccbd4db6dcb64ee5276d53a6afd168df
  - backend/main.py sha256=8a8d34c9990c6298a03b1a8dcf72d6aced08260371bbcc74f6f7b549da93c386
  - backend/seed.py sha256=9fdd9a715e75a560152aadec80294db2dcdd2fd665efec79211aebe9d4d7d350
gates_passed: [pytest]
---

# Backend Module Digest

## Key Interfaces
- `backend/database.py`: `get_db_path()`, `get_connection()`, `init_db()`, `get_db()` (`habits`, `completions` tables).
- `backend/models.py`: `calculate_streaks()`, `get_week_dates()`, `parse_local_date()`, Pydantic v2 request/response models.
- `backend/main.py`: `/api/health`, `/api/habits` (GET/POST/DELETE), `/api/logs` (POST), `/api/logs/complete-all` (POST), `/api/stats` (GET), `/api/seed` (POST), static `/` mount.
- `backend/seed.py`: `seed_database(conn, force=False, reference_date=None)` deterministic 60-day seeder (`Random(42)`).
