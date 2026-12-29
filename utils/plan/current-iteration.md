# Current Iteration — `iter-2026-12-29-41`

**Milestone**: `M14 Polish (I37.1)` — 502/503/504 Offline State & Yesterday Grace Strip Edge Cases  
**Cache-Buster**: `?v=i34` → `?v=i35` (`25` refs: `2` HTML + `23` ES imports; `13` JS files total)  
**Branch / Scope**: Frontend + frontend test suite only (`backend/` and `mobile/` locked).

---

## Audit Findings

1. **`frontend/js/api.js` (`apiFetch`)**:
   - Currently calls `networkStatusHandler(true)` unconditionally after `fetch()` resolves, even for HTTP `502`, `503`, and `504` gateway/proxy-down errors (lines 20–22).
   - Result: `#offlineBanner` flashes off or never appears when Tailscale/Docker/upstream returns `502`/`503`/`504`.
2. **`frontend/js/main.js` (`renderYesterdayGraceStrip` & `getYesterdayGraceHabits`)**:
   - `orbit_grace_dismissed_v1` **already** stores and compares against today's local `YYYY-MM-DD` (`toDateKey(getTodayNoon())`, lines 89, 129, 132). No permanent boolean exists.
   - **Scheduled habits**: Orbit models `habit_type === 'scheduled'` strictly as a **Mon–Sun weekly quota** (`target_per_week` / `week_target` 1..7; `calculate_scheduled_streaks` in `backend/models.py:158`). There are **no** fixed day-of-week schedules.
   - Currently `getYesterdayGraceHabits(yesterdayKey)` (lines 114–121) only excludes `clean_streak`, completed yesterday, and rested yesterday — so `scheduled` habits falsely nag on rest days (and checking `week_completed` would be inaccurate across Sunday→Monday week boundaries).
3. **Cache-buster inventory**:
   - Exactly `25` `?v=i34` refs exist across `frontend/`:
     - `frontend/index.html` (`2` refs: `styles.css`, `js/main.js`)
     - `frontend/js/main.js` (`12` imports)
     - `frontend/js/ui/modal.js` (`4` imports)
     - `frontend/js/ui/archived_modal.js` (`3` imports)
     - `frontend/js/ui/matrix.js` (`3` imports)
     - `frontend/js/ui/badges_modal.js` (`1` import)
   - `13` total `.js` files exist under `frontend/js/`.

---

## Task Contract (Builder)

### 1. `frontend/js/api.js`
- Add `const OFFLINE_HTTP_STATUSES = new Set([502, 503, 504]);`.
- Inside `apiFetch(url, options = {})`, after `fetch()` resolves:
  - If `OFFLINE_HTTP_STATUSES.has(response.status)`:
    - Parse error `detail` from `response.json()` (fallback: `` `Request failed (${response.status})` ``).
    - Construct `const gatewayError = new Error(detail);`.
    - Call `networkStatusHandler(false, gatewayError)` if set (**do NOT** call `networkStatusHandler(true)`).
    - `throw gatewayError`.
  - Otherwise (any non-gateway HTTP response: `2xx`, `4xx`, non-gateway `5xx`):
    - Call `networkStatusHandler(true)` if set.
    - Keep existing `if (!response.ok)` error handling unchanged.

### 2. `frontend/js/main.js`
- Keep `orbit_grace_dismissed_v1` date-scoped to `toDateKey(getTodayNoon())` (already implemented; do not change key or format).
- In `getYesterdayGraceHabits(yesterdayKey)`:
  - Exclude `habit.habit_type === 'scheduled'` alongside `habit.habit_type === 'clean_streak'`:
    ```js
    if (!habit || habit.habit_type === 'clean_streak' || habit.habit_type === 'scheduled') return false;
    ```
  - Rationale: `scheduled` habits use Mon–Sun weekly quotas with no fixed day-of-week schedule, so they must never nag for a missed yesterday day.

### 3. Uniform Cache-Buster (`?v=i34` → `?v=i35`)
- Bump all `25` refs across:
  - `frontend/index.html` (`2`)
  - `frontend/js/main.js` (`12`)
  - `frontend/js/ui/modal.js` (`4`)
  - `frontend/js/ui/archived_modal.js` (`3`)
  - `frontend/js/ui/matrix.js` (`3`)
  - `frontend/js/ui/badges_modal.js` (`1`)
- Zero `?v=i34` occurrences remaining in `frontend/` or `tests/`.
- Zero clutter changes in `frontend/js/ui/matrix.js` (only the `3` import version bumps).

### 4. `tests/test_frontend_interactions.mjs`
- Bump all `?v=i34` references to `?v=i35` (including `canonicalVersion` assertion in Check #9).
- Extend **Check #15**:
  - **15b (offline banner)**: Verify HTTP `502`, `503`, and `504` responses trigger `networkStatusHandler(false, err)`, show `#offlineBanner`, keep it visible, and that a subsequent non-gateway response (e.g., `200` OK or `404`) auto-hides `#offlineBanner`.
  - **15c (Yesterday Grace strip)**:
    - Verify date-scoped `orbit_grace_dismissed_v1`: stale `yesterdayKey` in `localStorage` does **not** suppress the strip today (local hour `< 12`), while `todayKey` **does** suppress it.
    - Verify a `habit_type: 'scheduled'` habit with no completion/rest on `yesterdayKey` is excluded from `#yesterdayGraceStrip` pills and count.

---

## Locked / Do Not Touch
- `backend/**` — **zero changes** (`backend/database.py`, `backend/models.py`, `backend/main.py` untouched).
- `mobile/scriptable/habit-widget.js` — **untouched**.
- `WidgetHabitItem` — strictly locked at **13 top-level keys**.
- No `toISOString()` introduced anywhere in `frontend/`.

## Verification Gate
```bash
bash .agents/hooks/verify_gate.sh
```
Must pass: `node tests/test_frontend_interactions.mjs` (`15/15`), `node tests/test_scriptable_widget.mjs` (`15/15`), `.venv/bin/pytest -v` (`100` passed), `memory_check.py`, and Check #9 uniform `?v=i35`.
