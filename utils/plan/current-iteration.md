# Iteration Plan: `iter-2026-11-28-07`

## Goal
1. Strict scroll isolation in the Monthly Check-In Board (`#matrixScrollContainer`).
2. Scrollable, wheel-isolated Streak Momentum chart (`#streakComparisonChart`) with fixed row height when `habits.length > 5`.
3. Historical daily limit / daily target persistence (`habit_target_history`) with startup backfill, create/update upsert, per-date resolution in `GET /api/usage/history`, and `stepped: 'before'` Chart.js reference line.

---

## Audit Findings

1. **Monthly Check-In Board Wheel Handler (`frontend/js/main.js`, `frontend/styles.css`)**
   - `frontend/styles.css` (`.orbit-matrix-scroll`, L476–498) lacks `overscroll-behavior: contain;`.
   - `frontend/js/main.js` (L560–579) only calls `event.preventDefault()` when `matrixScrollContainer.scrollLeft !== prevScrollLeft`. At `scrollLeft === 0` or `maxScrollLeft`, `event.preventDefault()` is skipped, causing vertical page scroll chaining.
2. **Streak Momentum Chart (`frontend/index.html`, `frontend/js/charts.js`)**
   - `frontend/index.html` (L273–275) places `<canvas id="streakComparisonChart">` inside a fixed `chart-container h-60` (`240px`) without scroll support.
   - `frontend/js/charts.js` (`renderStreakComparisonChart`, L117–181) uses `indexAxis: 'y'` (horizontal bars), `maintainAspectRatio: false`, and slices `stats.habit_streaks.slice(0, 6)`, hiding habits beyond 6.
3. **Daily Limit & Target Persistence (`backend/database.py`, `backend/models.py`, `backend/main.py`, `frontend/js/charts.js`)**
   - `habits.max_minutes_per_day` and `habits.target_minutes_per_day` are overwritten in place on `PATCH /api/habits/{habit_id}`, retroactively changing past thresholds in `GET /api/usage/history`.
   - `TimeEvolutionPoint` (`backend/models.py`, L458–467) has no `target_minutes` field.
   - `renderTimeEvolutionChart` (`frontend/js/charts.js`, L197–227) renders a flat constant line without `stepped: 'before'`.

---

## Scoped Implementation Contract

### Phase 2: `ui-design-architect` (`frontend/`)
- **`frontend/styles.css`**:
  - Add `overscroll-behavior: contain;` to `.orbit-matrix-scroll`.
  - Add `.orbit-streak-scroll` with `overscroll-behavior: contain;` and `--orbit-*` scrollbar tokens matching `.orbit-matrix-scroll`.
- **`frontend/index.html`**:
  - Replace `<div class="chart-container h-60"><canvas id="streakComparisonChart"></canvas></div>` with:
    - `#streakChartScrollContainer` (`h-60 overflow-y-auto orbit-streak-scroll pr-1`)
    - Inner `#streakChartCanvasWrapper` (`relative w-full min-h-[240px]`) containing `<canvas id="streakComparisonChart"></canvas>`.
- **`frontend/js/main.js`**:
  - Update `#matrixScrollContainer` `wheel` listener (`{ passive: false }`): when `scrollWidth > clientWidth` and `Math.abs(event.deltaY) > Math.abs(event.deltaX)` and `event.deltaY !== 0`, unconditionally call `event.preventDefault()` and update `scrollLeft += event.deltaY` (no boundary bypass).
  - Add `#streakChartScrollContainer` `wheel` listener (`{ passive: false }`): when `scrollHeight > clientHeight` and `event.deltaY !== 0`, unconditionally call `event.preventDefault()` and update `scrollTop += event.deltaY`.
- **`frontend/js/charts.js`**:
  - In `renderStreakComparisonChart`: render all `stats.habit_streaks` (remove `.slice(0, 6)`). Dynamically set `#streakChartCanvasWrapper` height to `items.length > 5 ? Math.max(240, items.length * 44) : 240` px and call `streakChartInstance.resize()` when height changes.
  - In `renderTimeEvolutionChart`: map `thresholdSeries` from `p.target_minutes ?? thresholdMinutes` per point and configure `stepped: 'before'` on the threshold line dataset.

### Phase 3: `fullstack-engineer` (`backend/` + `tests/`)
- **`backend/database.py`**:
  - Add `habit_target_history` table (`id`, `habit_id` FK `ON DELETE CASCADE`, `target_minutes`, `effective_date`, `created_at`, `UNIQUE(habit_id, effective_date)`) + index `idx_habit_target_history_habit_date`.
  - In `init_db`: backfill `habit_target_history` for any existing `limit` / `focus_timer` habit with a positive threshold and no history rows yet, using `substr(created_at, 1, 10)` as `effective_date`.
- **`backend/models.py`**:
  - Add `target_minutes: int | None = None` to `TimeEvolutionPoint`.
- **`backend/main.py`**:
  - Add `_upsert_habit_target_history(conn, habit_id, target_minutes, effective_date, now_iso)` helper.
  - Call it in `create_habit` (accepting optional `today: str | None = Query(default=None)` or server local date) and `update_habit` (using `_parse_today_param(today)[0]`) whenever a `limit` or `focus_timer` habit has a positive threshold set/updated.
  - Update `get_usage_history`: load `habit_target_history` for `habit_id` ordered by `effective_date ASC`; for each `day_key` in `period_days`, resolve `target_minutes` as `MAX(effective_date) <= day_key` falling back to earliest recorded `target_minutes` (or current habit threshold if empty). Compute `exceeded`, `met_target`, and `TimeEvolutionPoint.target_minutes` per day.
- **`tests/`**:
  - Add Pytest coverage for `habit_target_history` startup backfill, `create_habit` / `update_habit` upsert, and `GET /api/usage/history` historical per-date threshold resolution.

### Phase 4: `independent-critic-verifier`
- Run `.venv/bin/pytest -v` and `.venv/bin/python .agents/hooks/design_audit_gate.py`.
- Inspect `git diff` against all requirements above.
