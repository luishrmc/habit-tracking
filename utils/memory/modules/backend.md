---
module: backend
status: verified
sources:
  - backend/database.py sha256=77ae051a28dd780407378e7c6d1ded6d4f5e46002382a8653fcf44674b778619
  - backend/models.py sha256=919d28388c47ec0968f32180c2923c672322850ed9a3d801dfcd3e9bc7637826
  - backend/main.py sha256=9588d5dd1cd8cff4cd3f04c6a0beebfd775bd007f57fc4a0456e33b94170454b
  - backend/seed.py sha256=9fdd9a715e75a560152aadec80294db2dcdd2fd665efec79211aebe9d4d7d350
gates_passed: [pytest]
---

# Backend Module Digest

## Key Interfaces
- `backend/database.py`: `get_db_path()`, `get_connection()`, `init_db()`, `get_db()` (`habits`, `completions` tables).
- `backend/models.py`: `calculate_streaks()`, `get_week_dates()`, `parse_local_date()`, Pydantic v2 request/response models.
- `backend/main.py`: `/api/health`, `/api/habits` (GET/POST/DELETE), `/api/logs` (POST), `/api/logs/complete-all` (POST), `/api/stats` (GET), `/api/seed` (POST), static `/` mount.
- `backend/seed.py`: `seed_database(conn, force=False, reference_date=None)` deterministic 60-day seeder (`Random(42)`).
