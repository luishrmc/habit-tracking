# Iteration Contract: `iter-2026-11-28-05`

**Goal**: Fix white `"This week"` / `"This month"` / `"Today"` / `"Week"` / `"Month"` / `"Weekly"` / `"Monthly"` button styling in dark mode + harden the design-audit gate, and refactor the mini-window into a persistent out-of-page companion window (`extension/widget.html` + `frontend/widget.html`) powered by a shared `widget_core.js` (`MiniWindowRegistry` with `focus_timer` & `time_limit` adapters) and live backend sync.

---

## Phase 1 Audit Findings

### 1. White Button Backgrounds in Dark Mode & Design Audit Gate
- **Root Cause**:
  - `frontend/index.html` (L85) styles `#resetWeekBtn` ("Today" / "This Month") with `bg-brand-50 dark:bg-brand-950/60 ... border-brand-200 dark:border-brand-800`. However, `tailwind.config` (L24–33) only defines `brand` shades `50, 100, 400, 500, 600, 700` — `brand-950` and `brand-800` are undefined, so dark mode falls back to `bg-brand-50` (`#eef2ff`, near-white).
  - `frontend/index.html` (L65, L68, L74, L80, L298, L299) and `frontend/js/main.js` (`renderViewModeToggle` L80–83, `renderTimeEvolutionSection` L155–158) hardcode `bg-white dark:bg-slate-700` / `hover:bg-white dark:hover:bg-slate-700` on the `Week`/`Month`, `Weekly`/`Monthly`, and period chevron buttons instead of using `--orbit-*` CSS custom properties.
  - `.agents/hooks/design_audit_gate.py` does not currently flag `bg-white` on `<button>` elements or verify segmented-control CSS classes.
- **Target**:
  - Add `.orbit-segmented`, `.orbit-segmented-btn` (`.is-active`), `.orbit-nav-icon-btn`, and `.orbit-today-btn` in `frontend/styles.css` using `--orbit-surface`, `--orbit-surface-alt`, `--orbit-border`, `--orbit-text`, `--orbit-muted`, `--orbit-accent`, and `--orbit-accent-soft`.
  - Apply these classes in `frontend/index.html` and `frontend/js/main.js` (removing `bg-white` and undefined `bg-brand-950/60` from all period/range/today buttons).
  - Update `.agents/hooks/design_audit_gate.py` to fail if `<button` elements in `frontend/index.html` or button class strings in `frontend/js/main.js` use `bg-white` or `bg-brand-950`, and verify `.orbit-segmented` / `.orbit-today-btn` exist in `frontend/styles.css`.

### 2. Multi-Client Duplication & Companion Window Architecture
- **Current Duplication**:
  - `frontend/js/pomodoro.js`, `extension/popup.js`, and `extension/mini.js` each re-implement `toLocalDateKey`, `formatClock`, `formatDurationShort`, `getRemainingSec`, live focus progress math, phase-badge/button-label derivation, and `/api/pomodoro/*` fetch wrappers.
  - `frontend/js/mini_window.js` (`MiniWindowRegistry`) only supports an in-page draggable `#pomodoroPlayer` (`focus_timer` only), which closes when the dashboard tab is closed.
  - `extension/background.js` (`openOrFocusMiniPopup`, L250–270) launches `mini.html`, which lacks `time_limit` tracking, an `Open Dashboard` tab-focusing action, and shared adapter architecture.
- **Backend Readiness (`backend/main.py`, `backend/models.py`)**:
  - `CORSMiddleware` (L77–83) already permits `chrome-extension://.*`, `http://habit-orbit.localhost:8000`, `http://127.0.0.1:8000`, and `http://localhost:8000`.
  - `GET /api/habits`, `GET /api/pomodoro/state`, and `POST /api/pomodoro/{start,pause,reset}` already provide all data needed by both `focus_timer` and `time_limit` adapters.
  - `StaticFiles` mount at `/` (L1438) automatically serves `frontend/widget.html` at `/widget.html`.

---

## Proposed Module Refactoring

- **`frontend/js/widget_core.js`** (ES module):
  - Exports `MiniWindowRegistry` (`registerAdapter`, `getAdapter`, `setActiveType`, `getActiveType`, `renderActive`, plus in-page drag/floating methods preserved for `frontend/index.html`).
  - Exports shared formatters (`toLocalDateKey`, `formatClock`, `formatDurationShort`, `formatUsageSeconds`, `escapeHtml`), Pomodoro countdown helpers (`getRemainingSec`, `getLiveFocusSeconds`), and `createOrbitWidgetClient(apiBase)` (`fetchHabits`, `fetchPomodoroState`, `postPomodoroAction`).
  - Exports `registerDefaultWidgetAdapters(registry)` registering:
    - `focus_timer`: `{ renderHeaderMeta, renderBody, renderActions }`
    - `time_limit`: `{ renderHeaderMeta, renderBody, renderActions }`
- **`frontend/widget.html` + `frontend/js/widget.js`**:
  - Standalone out-of-page fallback served at `http://habit-orbit.localhost:8000/widget.html` (reusing `frontend/styles.css` + `frontend/js/widget_core.js`).
  - Includes mode tabs (`Focus Timer` | `Time Limits`), live 1s countdown + 3s/10s backend sync, and **Open Dashboard** button (focuses `window.opener` or opens `/`).
- **`extension/widget_core.js`**:
  - Shared ES module for `extension/widget.html` and `extension/popup.js` with the same `MiniWindowRegistry` (`focus_timer` & `time_limit` adapters), formatters, and `API_BASE = 'http://127.0.0.1:8000'` client.
- **`extension/widget.html` + `extension/widget.js`**:
  - Persistent Chrome popup companion window (`chrome.windows.create({ url: chrome.runtime.getURL("widget.html"), type: "popup", width: 360, height: 480 })`) with single-instance focus in `extension/background.js`.
  - Stays open when the main dashboard tab is closed; includes **Open Dashboard** button that focuses an existing `habit-orbit.localhost:8000` / `127.0.0.1:8000` / `localhost:8000` tab or opens `http://habit-orbit.localhost:8000/`.
- **`frontend/js/mini_window.js` & `frontend/js/pomodoro.js`**:
  - `frontend/js/mini_window.js` re-exports/wraps `MiniWindowRegistry` from `widget_core.js` so existing imports remain compatible.
  - `openPomodoroPopout()` in `frontend/js/pomodoro.js` dispatches `ORBIT_OPEN_MINI_POPUP` to `extension/content_bridge.js` (with `ACK` check) to open/focus `extension/widget.html`, falling back to `window.open('/widget.html', ...)` when the extension is not installed.

---

## Scoped Task Contract

### Role 2: `ui-design-architect`
1. **`frontend/styles.css`**:
   - Add `.orbit-segmented`, `.orbit-segmented-btn` (with `.is-active`), `.orbit-nav-icon-btn`, and `.orbit-today-btn` using `--orbit-surface`, `--orbit-surface-alt`, `--orbit-border`, `--orbit-text`, `--orbit-muted`, `--orbit-accent`, and `--orbit-accent-soft`.
   - Add companion widget layout utility styles if needed for `frontend/widget.html` using `--orbit-*` tokens.
2. **`frontend/index.html` & `frontend/js/main.js`**:
   - Replace `bg-white dark:bg-slate-700`, `hover:bg-white dark:hover:bg-slate-700`, and `bg-brand-50 dark:bg-brand-950/60` on `#viewWeekBtn`, `#viewMonthBtn`, `#timeEvoWeekBtn`, `#timeEvoMonthBtn`, `change-period` buttons, and `#resetWeekBtn` with the new `--orbit-*` classes.
3. **`frontend/widget.html` & `extension/widget.html` + `extension/popup.css`**:
   - Build clean, responsive dark-first companion widget shells (360×480) with Habit Orbit brand header, `Focus Timer | Time Limits` segmented switcher, adapter mount regions (header meta, body, actions), and **Open Dashboard** footer action.
4. **`.agents/hooks/design_audit_gate.py`**:
   - Add automated check rejecting `bg-white` on `<button` / segmented-control classes in `frontend/index.html` and `frontend/js/main.js`, and requiring `.orbit-segmented` and `.orbit-today-btn` in `frontend/styles.css`.

### Role 3: `fullstack-engineer`
1. **`frontend/js/widget_core.js`, `frontend/js/widget.js`, `frontend/js/mini_window.js`, `frontend/js/pomodoro.js`**:
   - Implement `widget_core.js` with `MiniWindowRegistry`, `focus_timer` & `time_limit` adapters, and live backend sync (`GET /api/habits`, `GET /api/pomodoro/state`, `POST /api/pomodoro/*`).
   - Wire `frontend/js/widget.js` (`Open Dashboard` focuses `opener` or opens `/`) and update `openPomodoroPopout()` in `frontend/js/pomodoro.js` to launch `extension/widget.html` via `ORBIT_OPEN_MINI_POPUP` with `/widget.html` popup fallback.
2. **`extension/widget_core.js`, `extension/widget.js`, `extension/popup.js`, `extension/background.js`**:
   - Implement `extension/widget_core.js` and wire `extension/widget.js` + `extension/popup.js` (eliminating duplicated Pomodoro/time-limit rendering logic).
   - Update `openOrFocusMiniPopup()` in `extension/background.js` to open/focus `widget.html` (`type: 'popup', width: 360, height: 480`) with single-instance tab/window focus.
   - Implement **Open Dashboard** in `extension/widget.js` using `chrome.tabs.query` + `chrome.windows.update` / `chrome.tabs.update` / `chrome.tabs.create({ url: 'http://habit-orbit.localhost:8000/' })`.
3. **`tests/test_api.py`**:
   - Add a regression test verifying `GET /widget.html` returns HTTP 200 with `Orbit` widget content when `FRONTEND_DIR` is mounted.

### Role 4: `independent-critic-verifier`
- Run `.venv/bin/pytest -v`, `python3 .agents/hooks/design_audit_gate.py`, and `.gemini/hooks/verify-iteration.sh`.
- Inspect `git diff` against all Phase 1 contract criteria and approve or reject.
