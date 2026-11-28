---
module: tests
status: verified
sources:
  - tests/conftest.py sha256=230b4473438a57e0cb04747abe281e95568c78fb2d511a9f9db295e6bb57bc52
  - tests/test_streaks.py sha256=c3106ca9c32fc5a417c21575c42893e26a9c1b858239c7ef0b2e3c92493592ad
  - tests/test_api.py sha256=967fb96530f71638c18062f5133aaedd2a36bbf26ea02a3f6615bdc35915992e
gates_passed: [pytest]
---

# Tests Module Digest

## Coverage Summary (13 Tests)
- `tests/conftest.py`: `client` fixture isolating `DB_PATH` per test via `tmp_path` + `init_db()`.
- `tests/test_streaks.py` (8 tests): empty, today chain, yesterday grace, broken streak, duplicates/unsorted, future dates ignored, Monday week bounds, invalid date format.
- `tests/test_api.py` (5 tests): health & `/` HTML mount, habit CRUD + soft-archive, log toggle + future 400 rejection, `complete-all` + `/api/stats`, idempotent `seed_database`.
