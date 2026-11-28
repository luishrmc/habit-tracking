---
module: tests
status: verified
sources:
  - tests/conftest.py sha256=230b4473438a57e0cb04747abe281e95568c78fb2d511a9f9db295e6bb57bc52
  - tests/test_streaks.py sha256=7b61cb38773fc5970fcff9b50da9c9e2cecc379da4ab4fcb2a632cb9787edc9d
  - tests/test_api.py sha256=a462d06c31477013914f1e88e0882a40fa01ac64f7199b228bd7ed96e04aec50
gates_passed: [pytest]
---

# Tests Module Digest

## Coverage Summary (13 Tests)
- `tests/conftest.py`: `client` fixture isolating `DB_PATH` per test via `tmp_path` + `init_db()`.
- `tests/test_streaks.py` (8 tests): empty, today chain, yesterday grace, broken streak, duplicates/unsorted, future dates ignored, Monday week bounds, invalid date format.
- `tests/test_api.py` (5 tests): health & `/` HTML mount, habit CRUD + soft-archive, log toggle + future 400 rejection, `complete-all` + `/api/stats`, idempotent `seed_database`.
