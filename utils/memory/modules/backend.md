---
module: backend
status: verified
sources:
  - backend/database.py sha256=cf896f61d751f9986f319fb873df887959737c373f120748ef42a7f362eaaa8e
  - backend/models.py sha256=eef83a23fa8256c769ffc55a043da8fe0ef282a74e4ec3c30d9e7c1af1e75f2f
  - backend/main.py sha256=611cb1fb7a1a4c038e373d3554752de21ded94538cdaf3ab230c641c280bda7e
  - backend/seed.py sha256=9fdd9a715e75a560152aadec80294db2dcdd2fd665efec79211aebe9d4d7d350
gates_passed: [pytest]
---

# Backend Module Digest

## Key Interfaces
- `backend/database.py`: `get_db_path()`, `get_connection()`, `init_db()`, `get_db()` (`habits`, `completions` tables).
- `backend/models.py`: `calculate_streaks()`, `get_week_dates()`, `parse_local_date()`, Pydantic v2 request/response models.
- `backend/main.py`: `/api/health`, `/api/habits` (GET/POST/DELETE), `/api/logs` (POST), `/api/logs/complete-all` (POST), `/api/stats` (GET), `/api/seed` (POST), static `/` mount.
- `backend/seed.py`: `seed_database(conn, force=False, reference_date=None)` deterministic 60-day seeder (`Random(42)`).
