---
module: tests
status: verified
sources:
  - tests/conftest.py sha256=230b4473438a57e0cb04747abe281e95568c78fb2d511a9f9db295e6bb57bc52
  - tests/test_streaks.py sha256=1b81df171c928bf2a836b3e1fb55d8a491a73218b12d2f2ec1d4a42228f7abc0
  - tests/test_api.py sha256=2be3d8c5ee512ca52a8efb6c812f78a3945aac473187f3c84e1a1c0edee33b91
gates_passed: [pytest]
---

# Tests Module Digest

## Coverage Summary (13 Tests)
- `tests/conftest.py`: `client` fixture isolating `DB_PATH` per test via `tmp_path` + `init_db()`.
- `tests/test_streaks.py` (8 tests): empty, today chain, yesterday grace, broken streak, duplicates/unsorted, future dates ignored, Monday week bounds, invalid date format.
- `tests/test_api.py` (5 tests): health & `/` HTML mount, habit CRUD + soft-archive, log toggle + future 400 rejection, `complete-all` + `/api/stats`, idempotent `seed_database`.
