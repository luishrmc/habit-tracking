---
module: tests
status: verified
sources:
  - tests/conftest.py sha256=230b4473438a57e0cb04747abe281e95568c78fb2d511a9f9db295e6bb57bc52
  - tests/test_streaks.py sha256=60d0946bb40f31d157746e2594058b3100f3faa34887139f3474b2c959f75cf0
  - tests/test_api.py sha256=a0c0192e8eafb6d6a44e629ef64dc60dae7dfe76ec83820679a0f7b64e3690d1
gates_passed: [pytest]
---

# Tests Module Digest

## Coverage Summary (13 Tests)
- `tests/conftest.py`: `client` fixture isolating `DB_PATH` per test via `tmp_path` + `init_db()`.
- `tests/test_streaks.py` (8 tests): empty, today chain, yesterday grace, broken streak, duplicates/unsorted, future dates ignored, Monday week bounds, invalid date format.
- `tests/test_api.py` (5 tests): health & `/` HTML mount, habit CRUD + soft-archive, log toggle + future 400 rejection, `complete-all` + `/api/stats`, idempotent `seed_database`.
