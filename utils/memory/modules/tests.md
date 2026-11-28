---
module: tests
status: verified
sources:
  - tests/conftest.py sha256=230b4473438a57e0cb04747abe281e95568c78fb2d511a9f9db295e6bb57bc52
  - tests/test_streaks.py sha256=7b61cb38773fc5970fcff9b50da9c9e2cecc379da4ab4fcb2a632cb9787edc9d
  - tests/test_api.py sha256=c8a7521967a7de618820a76acbb9e522000dc6930963269d8cb7abb456ba416b
gates_passed: [pytest]
---

# Tests Module Digest

## Coverage Summary (13 Tests)
- `tests/conftest.py`: `client` fixture isolating `DB_PATH` per test via `tmp_path` + `init_db()`.
- `tests/test_streaks.py` (8 tests): empty, today chain, yesterday grace, broken streak, duplicates/unsorted, future dates ignored, Monday week bounds, invalid date format.
- `tests/test_api.py` (5 tests): health & `/` HTML mount, habit CRUD + soft-archive, log toggle + future 400 rejection, `complete-all` + `/api/stats`, idempotent `seed_database`.
