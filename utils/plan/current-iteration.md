# Current Iteration Contract (`iter-2026-11-28-06`)

## Goal
1. **Remove External Pop-Out / Companion Windows** (retain in-app `MiniWindowRegistry` floating widget, `/?view=mini` standalone mode, and Chrome extension popup).
2. **Ergonomic Month-View Horizontal Scrolling** with opaque sticky `Habit & Category` column, subtle right-edge separator, styled horizontal scrollbar, and smart scroll-to-today on Month view entry.
3. **Unified Time Tracking Evolution Pane** supporting both `limit` (`domain_usage`) and `focus_timer` (`focus_logs`) habits across `week` and `month` periods.

---

## 1. External Pop-Out & Companion Window Inventory

### Files to Delete
- `extension/widget.html` — external `360x520` companion window HTML
- `extension/widget.js` — external companion window controller
- `extension/widget_core.js` — duplicate `MiniWindowRegistry` for external extension widget
- `extension/mini.html` — obsolete ADR-015 external mini popup HTML (unreferenced)
- `extension/mini.js` — obsolete ADR-015 external mini popup JS (unreferenced)
- `extension/content_bridge.js` — `window.postMessage` bridge for `ORBIT_OPEN_COMPANION` / `ORBIT_OPEN_MINI_POPUP`
- `frontend/widget.html` — web fallback popup HTML for `window.open('/widget.html', ...)`
- `frontend/js/widget.js` — web fallback popup controller
- `frontend/js/widget_core.js` — duplicate `MiniWindowRegistry` for `/widget.html`

### Files to Modify (Pop-Out Removal)
- `extension/manifest.json`: Remove `content_scripts` entry (`content_bridge.js`).
- `extension/background.js`: Remove `openOrFocusCompanionWindow()` (`chrome.windows.create`) and `OPEN_COMPANION_WINDOW` / `OPEN_MINI_POPUP` / `ORBIT_OPEN_MINI_POPUP` message handlers. Keep `SYNC_NOW`, `OPEN_ORBIT_DASHBOARD`, tab/idle/alarm tracking, and `chrome.notifications`.
- `extension/popup.html` & `extension/popup.js`: Remove `#openCompanionBtn` and its click listener.
- `frontend/index.html`: Remove `#openCompanionHeaderBtn` (`data-action="open-companion-window"`).
- `frontend/js/pomodoro.js`: Remove `openCompanionWindow()`. Keep `isMiniViewMode()` (`/?view=mini` standalone mode) and in-app `MiniWindowRegistry` (`./mini_window.js`).
- `frontend/js/main.js`: Remove `openCompanionWindow` import and `data-action="open-companion-window"` handler.
- `tests/test_api.py`: Update `test_companion_widget_and_combined_payloads` to remove `/widget.html` and `/js/widget_core.js` assertions while preserving the combined `focus_timer` + `limit` `/api/habits` and `/api/pomodoro/state` checks.

---

## 2. Month View Scroll Container (`ui-design-architect`)

- **`frontend/index.html`**: Add `id="matrixScrollContainer"` and class `orbit-matrix-scroll` to the `<div class="overflow-x-auto">` wrapping the habit matrix `<table>`.
- **`frontend/styles.css`**:
  - Style `.orbit-matrix-scroll` with an ergonomic horizontal scrollbar (`height: 8px`) using `--orbit-scrollbar` / `--orbit-scrollbar-hover`.
  - Add `.orbit-sticky-header` and `.orbit-sticky-col` with opaque surface backgrounds (`--orbit-surface-alt` / `--orbit-surface`) and a subtle right-edge border + shadow separator (`border-right: 1px solid var(--orbit-border)`).
- **`frontend/js/ui/matrix.js`**:
  - Apply `orbit-sticky-header` / `orbit-sticky-col` when `isMonth` is true.
  - On non-background Month view renders (when switching to Month view or changing month), scroll `#matrixScrollContainer` so Today's column is comfortably visible without resetting `scrollLeft` during 10s `patchInPlace` background refreshes.

---

## 3. Unified Time Tracking Evolution (`ui-design-architect` + `fullstack-engineer`)

### Backend (`fullstack-engineer`)
- **`backend/models.py`**:
  - Extend `TimeEvolutionPoint` with `met_target: bool = False`.
  - Extend `TimeEvolutionResponse` with `habit_type: Literal["limit", "focus_timer"] = "limit"` and `target_minutes_per_day: int | None = None` (keep `max_minutes_per_day: int` populated for backward compatibility).
- **`backend/main.py`** (`GET /api/usage/history`):
  - Query `habit_type, max_minutes_per_day, target_minutes_per_day, limit_unit` for `habit_id`.
  - Support `habit_type == "limit"` (via `_fetch_usage_by_habit`, `exceeded = secs > threshold_secs`) and `habit_type == "focus_timer"` (via `_fetch_focus_by_habit`, `met_target = secs >= threshold_secs`).
  - Return HTTP 404 only if habit is missing, archived, not in `("limit", "focus_timer")`, or lacks a positive daily threshold.
- **`tests/test_api.py`**:
  - Add coverage for `GET /api/usage/history` with a `focus_timer` habit across `week` and `month` periods (`habit_type == "focus_timer"`, `met_target`, `minutes_spent`), while keeping existing `limit` tests passing.

### Frontend (`ui-design-architect`)
- **`frontend/index.html`**:
  - Rename `#timeEvolutionPane` heading from `Time-Limit Evolution` to `Time Tracking Evolution` and subtitle to `Daily tracked time vs. configured daily budget or focus target`.
- **`frontend/js/main.js`**:
  - Filter `timeHabits = habits.filter(h => h.habit_type === 'limit' || h.habit_type === 'focus_timer')` in `refreshDashboard()` and `renderTimeEvolutionSection()`.
  - Label `<option>` items with type indicator (`Limit` / `Focus`).
- **`frontend/js/charts.js`** (`renderTimeEvolutionChart`):
  - Branch cleanly on `evolution.habit_type === 'focus_timer'` vs `'limit'`:
    - Threshold value uses `target_minutes_per_day ?? max_minutes_per_day`.
    - `limit` bars: rose `#f43f5e` when `exceeded`, emerald `#10b981` otherwise; line label `'Daily Limit'` (`#f59e0b`).
    - `focus_timer` bars: emerald `#10b981` when `met_target`, indigo `#6366f1` otherwise; line label `'Daily Target'` (`#f59e0b`).
  - Update dataset labels/colors in place and preserve `chart.update(animate ? undefined : 'none')`.

---

## Execution Order & Acceptance Gates
1. `ui-design-architect`: Apply frontend & extension UI/JS/HTML/CSS cleanup and updates (delete obsolete files listed above, update Month scroll container + sticky column, update Time Tracking Evolution UI & Chart.js).
2. `fullstack-engineer`: Generalize `GET /api/usage/history` & `TimeEvolutionResponse` in `backend/models.py` and `backend/main.py`, clean up `extension/manifest.json` & `extension/background.js`, and update/extend `tests/test_api.py`.
3. `independent-critic-verifier`: Run `.venv/bin/pytest -v`, inspect `git diff` and design-system compliance, and verify all 3 iteration goals.
