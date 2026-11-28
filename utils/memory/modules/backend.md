---
module: backend
status: verified
sources:
  - backend/database.py sha256=7bc544e4f5eb36316b0b78da4c86fc41b080ef54da98113caa8da099810d2812
  - backend/models.py sha256=7939d5f2112e1cf5d7e73d5a9771b6147a7c767ec88c9017e1bcf93a733dd02f
  - backend/main.py sha256=400a0f1c357afd460a86948f2eebe8889b40fc23a06ea89419f31867a5298868
  - backend/seed.py sha256=9fdd9a715e75a560152aadec80294db2dcdd2fd665efec79211aebe9d4d7d350
gates_passed: [pytest]
---

# Backend Module Digest

## Key Interfaces
- `backend/database.py`: `get_db_path()`, `get_connection()`, `init_db()`, `get_db()` (`habits`, `completions` tables).
- `backend/models.py`: `calculate_streaks()`, `get_week_dates()`, `parse_local_date()`, Pydantic v2 request/response models.
- `backend/main.py`: `/api/health`, `/api/habits` (GET/POST/DELETE), `/api/logs` (POST), `/api/logs/complete-all` (POST), `/api/stats` (GET), `/api/seed` (POST), static `/` mount.
- `backend/seed.py`: `seed_database(conn, force=False, reference_date=None)` deterministic 60-day seeder (`Random(42)`).
