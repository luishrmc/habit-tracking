---
module: tests
status: verified
sources:
  - tests/conftest.py
  - tests/test_api.py
  - tests/test_streaks.py
  - tests/test_badges.py
  - tests/test_gcal.py
  - tests/test_frontend_interactions.mjs
  - tests/test_scriptable_widget.mjs
gates_passed: [pytest, test_frontend_interactions, test_scriptable_widget]
---

# Tests Module Digest

- **`100` pytest passing** (`tmp_path` DB isolation): `test_api.py`, `test_streaks.py`, `test_badges.py`, mocked `test_gcal.py` (`12`).
- **`15/15` Node frontend checks** (`test_frontend_interactions.mjs`): Check #9 (`?v=i34` import-graph gate), Checks #10–#15 (`I28.1`, Rest Day, Badges, Trophy Room, Rest All + Backup/Restore, Deep Links + Offline + Yesterday Grace).
- **`15/15` Scriptable widget tests** (`test_scriptable_widget.mjs`): Small/Medium/Large layouts, `2×` LoL crests, JSC safety, deep links.
