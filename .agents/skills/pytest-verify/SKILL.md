---
name: pytest-verify
description: Standards for isolated Pytest fixtures, unit/API test coverage, and inner-loop verification gates.
---

# Pytest Verification Skill

## Standards

1. **Strict DB Isolation (`tests/conftest.py`)**:
   - Override `DB_PATH` with `tmp_path / "test_habits.db"` via `monkeypatch.setenv` for every test function; call `init_db()` before yielding `TestClient(app)`.
2. **Required Coverage**:
   - `tests/test_streaks.py`: empty logs, today chain, yesterday grace period, broken streak, duplicates/unsorted dates, future dates ignored, Monday–Sunday `get_week_dates`.
   - `tests/test_api.py`: health + static `/` mount, habit create/list/soft-archive, idempotent log toggle + future-date `400`, `complete-all`, `/api/stats`, and idempotent `seed_database`.
3. **Canonical Verification Command**:
   ```bash
   .venv/bin/pytest -v
   ```
