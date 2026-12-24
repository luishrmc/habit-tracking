# Iteration Plan: `iter-2026-12-24-08` (M6 / I8 — Large 2-Column Scriptable Widget & `INDEX.md` Sync)

## Goal
Upgrade the Scriptable Large Home Screen widget to render up to **12 habits in a compact 2-column card grid** (zero dead space, balanced rows, clean truncation, streak badges, color indicators, progress bar, `Updated HH:MM` / `Cached · HH:MM` footer), bump `GET /api/widget/summary` `limit` validation (`default=12`, `ge=1`, `le=20`), update `tests/test_api.py`, and sync `utils/memory/INDEX.md` ADR range (`ADR-001`..`ADR-022`).

## Scoped Changes
1. **`backend/main.py`** (`fullstack-engineer`):
   - Change `GET /api/widget/summary` query parameter `limit: int = Query(default=12, ge=1, le=20, description="Max habits to return")`.
   - Keep `Cache-Control: no-store, no-cache, must-revalidate`, `Pragma: no-cache`, `Expires: 0` unchanged.
2. **`tests/test_api.py`** (`fullstack-engineer`):
   - Update `test_widget_summary_validation` to assert `limit=0` -> `422`, `limit=21` -> `422`, and `limit=12` / `limit=20` -> `200` (and verify default returns up to 12 habits when >12 exist).
3. **`mobile/scriptable/habit-widget.js`** (`ui-design-architect`):
   - Keep strict JavaScriptCore compatibility (no `fetch()`, no DOM/window/document, no `toISOString()`, single top-level `BASE_URL`, `OPEN_URL_ON_TAP = false`, existing `FileManager.local()` cache and split `try/catch` error cards).
   - For Large widgets (`isLarge`):
     - Show up to `12` habits (`maxHabits = isLarge ? 12 : isSmall ? 3 : 6`).
     - Arrange habits in a **2-column card grid** (6 rows × 2 columns when 11–12 habits; balanced trailing slot with `addSpacer()` when odd count so column widths stay equal).
     - Each card: `surface` (`#1e293b`) rounded card, completion indicator (`✓` / `○`) colored by `emerald` or `accentColor(habit.color)`, emoji, cleanly truncated name (`lineLimit = 1`), and streak badge (`Nd`).
     - Keep compact header (`Orbit`, date, `done/total · pct%`), pill progress bar, and footer (`🔥 best` + `Updated HH:MM` or amber `Cached · HH:MM`).
     - Keep Small (3 rows) and Medium (6 rows) single-column layouts clean and intact.
     - Preview mode (`!config.runsInWidget`) can continue presenting Large or Medium cleanly (`await widget.presentLarge()` is helpful for visually testing the 2-column grid in Scriptable).
4. **`mobile/scriptable/README.md`** (`ui-design-architect`):
   - Document the Large 2-column grid (up to 12 habits) and Shortcuts background refresh note briefly.
5. **`utils/memory/INDEX.md`** (`orchestrator-agent` / `planner-architect`):
   - Update `decisions.md` summary line from `ADR-001`..`ADR-005` to `ADR-001`..`ADR-022`, and `Last Updated: 2026-12-24`.

## Verification Gates
- `node --input-type=module --check < mobile/scriptable/habit-widget.js`
- Node mock smoke test verifying 2-column Large layout handles 0, 1, 5, 11, and 12 habits cleanly (plus cached & offline error cards) with zero runtime errors and strict JSC checks.
- `docker compose up -d --build` + `curl -si https://g15.tail41ba90.ts.net:8000/api/widget/summary`
- `bash .gemini/hooks/verify-iteration.sh` (runs checkpoint check, static invariants, `.venv/bin/pytest -v`, and `design_audit_gate.py`)
- Independent `critic-agent` adversarial review before committing.
