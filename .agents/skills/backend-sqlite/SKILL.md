---
name: backend-sqlite
description: Conventions and invariants for FastAPI routes, SQLite WAL/FK setup, local YYYY-MM-DD streak math, and idempotent seeding in backend/.
---

# Backend & SQLite Skill

## Invariants

1. **DB Isolation (`backend/database.py`)**:
   - Resolve path from `os.environ.get("DB_PATH")`, defaulting to `~/.local/share/habit-tracking/habits.db`.
   - Always enable `PRAGMA foreign_keys = ON;` and `PRAGMA journal_mode = WAL;`.
2. **Local Dates & Streaks (`backend/models.py`)**:
   - All dates are strict `YYYY-MM-DD` strings.
   - Weeks run **Monday (`weekday() == 0`) through Sunday**.
   - Current streak allows an unlogged `today` if `yesterday` is logged; ignore dates `> reference_date`.
3. **API Contracts (`backend/main.py`)**:
   - Reject future-date logs (`completed_date > today`) with HTTP `400`.
   - Soft-archive habits via `archived_at` on `DELETE /api/habits/{id}`.
   - Mount `frontend/` at `/` after all `/api/*` routes.
4. **Seeder (`backend/seed.py`)**:
   - Deterministic (`random.Random(42)`), idempotent by default (skip if `habits` non-empty unless `--force`).
