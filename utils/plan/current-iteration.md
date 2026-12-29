# Iteration Contract: `iter-2026-12-29-40` — M14 (I37)
**Title:** Habit-Specific Widget Deep Links, Offline/PWA Launch Polish & Morning "Yesterday Grace" Strip
**Cache-Buster:** `?v=i33` → `?v=i34` (uniform across 2 HTML refs + 23 ES imports across 13 JS files)

---

## Locked / Out of Scope
- **Zero changes to `backend/`** (`backend/database.py`, `backend/main.py`, `backend/models.py` untouched).
- **`WidgetHabitItem` strictly locked at 13 top-level keys.**
- **Zero new JS files under `frontend/js/`** (Check #9 locks `jsFiles.length === 13`, `esImportCount === 23`, `localHtmlRefs.length === 2`).
- **Zero clutter in `frontend/js/ui/matrix.js`** (Weekly Check-in Board rows/cards stay untouched).
- **9 unstaged harness files untouched** (`GEMINI.md`, `.agents/manifest.json`, `.agents/agents/*.md`).
- **Local `YYYY-MM-DD` dates only** — zero `toISOString()` in `frontend/` or `mobile/scriptable/habit-widget.js`.
- **Form & Input Invariant** — no `<datalist>`, no `autocomplete="on"`, reuse `--orbit-*` CSS tokens.

---

## Role Assignments

### 1. `ui-design-architect` (Frontend + Scriptable Widget)

#### A. Habit-Specific Widget Deep Links (`mobile/scriptable/habit-widget.js`)
- Flip `const OPEN_URL_ON_TAP = true;` (keep configurable at top of file).
- Keep strict JavaScriptCore compatibility: **no `?.`, no `??`, no `toISOString()`, no `LinearGradient`, no `window.`, no `document.`, no `fetch(`**. Keep exactly **one** `const BASE_URL =`.
- Add small JSC-safe helpers:
  - `function buildHabitDeepLink(habit)` → returns `BASE_URL + "/?habit=" + encodeURIComponent(String(habit.id))` when `habit && habit.id !== undefined && habit.id !== null`, else `BASE_URL + "/"`.
  - `function buildBadgesDeepLink()` → returns `BASE_URL + "/?open=badges"`.
- Default widget URL (`w.url = BASE_URL + "/";` when `OPEN_URL_ON_TAP` is true):
  - `buildWidget` (Large & Small multi-habit): `w.url = BASE_URL + "/";`
  - `buildMediumWidget`: `w.url = BASE_URL + "/";`
  - `buildSingleHabitSmallWidget`: `w.url = buildHabitDeepLink(habit);`
- Per-habit card/row URLs (only when `OPEN_URL_ON_TAP`):
  - `addHabitGridCard` (Large 2-column): `card.url = buildHabitDeepLink(habit);`
  - `addMediumHabitCard` (Medium 2×2): `card.url = buildHabitDeepLink(habit);`
  - `addHabitRow` (Small multi-habit list): `row.url = buildHabitDeepLink(habit);`
- Header / Medal Shelf badges deep link (only when `OPEN_URL_ON_TAP`):
  - `addMedalShelf` (Large): `shelf.url = buildBadgesDeepLink();`
  - `buildWidget` (Large `headlinePill`): `headlinePill.url = buildBadgesDeepLink();`
  - `buildMediumWidget` (`header` / status pill): attach `header.url = buildBadgesDeepLink();` and `pill.url = buildBadgesDeepLink();`.

#### B. PWA Dark Launch Theme Polish (`frontend/index.html`, `frontend/manifest.webmanifest`)
- `frontend/index.html`: change `<meta name="theme-color" content="#0b0f19">` → `<meta name="theme-color" content="#0f172a">`.
- Keep `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">`.
- `frontend/manifest.webmanifest`: change `"theme_color": "#0b0f19"` → `"theme_color": "#0f172a"` (keep `"background_color": "#0f172a"`).

#### C. Offline Banner (`frontend/index.html`, `frontend/styles.css`, `frontend/js/api.js`, `frontend/js/main.js`)
- `frontend/index.html`: add a slim, non-blocking `#offlineBanner` at the top of `<body>` (immediately **before** `<header>`, so `#badgesModal` and `#backupModal` regexes stay intact):
  - Starts `hidden`.
  - Uses `--orbit-*` dark surface with subtle amber/rose tint (`orbit-offline-banner`), `role="status"`, `aria-live="polite"`.
  - Message: `"Offline — cannot reach Orbit server"`.
  - Button `#offlineRetryBtn` with `data-action="retry-connection"` and `min-h-[44px]`.
- `frontend/styles.css`: add `.orbit-offline-banner`, `.orbit-offline-retry-btn`, `.orbit-grace-strip`, `.orbit-grace-pill`, and `@keyframes orbit-highlight-pulse` + `.orbit-deep-link-highlight` using strictly existing `--orbit-*` CSS custom properties (amber/rose/indigo/emerald soft tints).
- `frontend/js/api.js`:
  - Export `setNetworkStatusHandler(fn)` storing a module-level callback `(isOnline, error) => void`.
  - In `apiFetch(url, options)`:
    - Wrap `await fetch(...)` in `try/catch`: on network rejection (`TypeError` / failed fetch), call `networkStatusHandler(false, error)` then rethrow.
    - When `response.ok` is `true`, call `networkStatusHandler(true)`.
    - Do **not** trigger offline on reachable HTTP 4xx/5xx responses (`!response.ok`).
- `frontend/js/main.js`:
  - Register `setNetworkStatusHandler(isOnline => setOfflineBannerVisible(!isOnline))`.
  - Wire `data-action="retry-connection"` to trigger `refreshDashboard()` and `refreshGCalStatus()`.
  - Auto-hide `#offlineBanner` as soon as any subsequent fetch succeeds.

#### D. Deep Link Handling on Launch (`frontend/js/main.js`)
- After the initial `await refreshDashboard()` completes in `DOMContentLoaded` (run once, guarded by `deepLinkHandled`), call `handleStartupDeepLink()`:
  - Defensively check `window.location && window.location.search` (Node mock tests omit `window.location`).
  - Parse with `new URLSearchParams(window.location.search)`.
  - If `params.get('open') === 'badges'`:
    - Strip `open` via `stripQueryParams(['open'])` (defensively guarded on `window.history && typeof window.history.replaceState === 'function'`).
    - Call `handleOpenBadges()`.
  - Else if `params.get('habit')` is present:
    - Always strip `habit` via `stripQueryParams(['habit'])`.
    - Find active habit in `state.habits` where `String(h.id) === String(habitId)`.
    - If missing or archived: fail softly (no error toast).
    - If found:
      - If its `time_slot` is collapsed in `state.collapsedSlots`, expand it and re-render so the row/card is present in DOM.
      - Locate the row/card element (`[data-habit-id="..."]` / `[data-mobile-habit-id="..."]`), call `scrollIntoView({ behavior: 'smooth', block: 'center' })` if available, and apply `.orbit-deep-link-highlight` (auto-remove after `2400ms`).
      - For non-simple habit types (`counter`, `checklist`, `clean_streak`, `rating`), also call `openActionModal(habit.id, toDateKey(getTodayNoon()))`.

#### E. Morning "Yesterday Grace" Strip (`frontend/index.html`, `frontend/styles.css`, `frontend/js/main.js`)
- `frontend/index.html`: add a compact, dismissible `<section id="yesterdayGraceStrip" class="hidden orbit-grace-strip">` inside `<main>` directly **above** the Weekly Habit Check-in Matrix `<section>` (after `#gcalStatusBar`).
- Show **only** when ALL are true:
  1. `new Date().getHours() < 12` (local time, no `toISOString()`).
  2. `localStorage.getItem('orbit_grace_dismissed_v1') !== todayKey`.
  3. At least 1 active habit (excluding `clean_streak`, since abstinence defaults to clean and rejects `POST /api/logs`) is neither in `completed_dates` nor in `rest_dates` for `yesterdayKey = toDateKey(addDays(getTodayNoon(), -1))`.
- Content:
  - Header label: e.g. `"Yesterday: 1 habit left"` / `"Yesterday: N habits left"`.
  - Dismiss button (`data-action="dismiss-yesterday-grace"`, `min-h-[44px]`, writes `todayKey` to `localStorage.setItem('orbit_grace_dismissed_v1', todayKey)` and hides strip).
  - Compact one-tap habit pills (`.orbit-grace-pill`, `min-h-[44px]`, `escapeHtml(h.name)` + emoji):
    - `positive`, `scheduled`, `book`, `milestone`: `data-action="grace-log-yesterday"` → calls `handleToggleDate(habit.id, yesterdayKey)`.
    - `counter`, `checklist`, `rating`: `data-action="open-action-sheet" data-habit-id="<id>" data-date="<yesterdayKey>"` → opens `#habitActionModal` anchored to yesterday.
- Re-render `#yesterdayGraceStrip` inside `renderDashboard()` so pills disappear immediately when completed/rested and the strip hides once 0 habits remain.
- **Zero changes to `frontend/js/ui/matrix.js`.**

#### F. Uniform Cache-Buster Bump (`?v=i33` → `?v=i34`)
- Update all 25 references:
  - `frontend/index.html` (2 refs): `styles.css?v=i34`, `js/main.js?v=i34`.
  - `frontend/js/main.js` (12 imports).
  - `frontend/js/ui/modal.js` (4 imports).
  - `frontend/js/ui/archived_modal.js` (3 imports).
  - `frontend/js/ui/matrix.js` (3 imports).
  - `frontend/js/ui/badges_modal.js` (1 import).

---

### 2. `fullstack-engineer`
- **No `backend/` code edits required** (M14/I37 is strictly frontend + Scriptable widget + tests).
- Update test suites:
  - `tests/test_scriptable_widget.mjs`:
    - Update `OPEN_URL_ON_TAP` static assertion from `false` to `true`.
    - Add assertions verifying:
      - `card.url === BASE_URL + "/?habit=" + encodeURIComponent(String(habit.id))` on Large (`addHabitGridCard`), Medium (`addMediumHabitCard`), and Small (`addHabitRow`).
      - `widget.url === BASE_URL + "/?habit=..."` on Single-Habit Small widget.
      - `header.url === BASE_URL + "/?open=badges"` on Medium header/pill and `shelf.url === BASE_URL + "/?open=badges"` on Large Medal Shelf.
      - Default `widget.url === BASE_URL + "/"` on Medium & Large widgets.
  - `tests/test_frontend_interactions.mjs`:
    - Bump all `?v=i33` imports and Check #9 `canonicalVersion` assertion to `i34` (still `2` HTML refs, `13` JS files, `23` ES imports).
    - Add Check #15 verifying:
      - `theme-color` meta tag and `manifest.webmanifest` `theme_color` / `background_color` are `#0f172a`.
      - `#offlineBanner` appears on network `fetch` rejection, has `#offlineRetryBtn` (`min-h-[44px]`), and auto-hides on next successful `fetch`.
      - `#yesterdayGraceStrip` renders only when local hour `< 12` and incomplete/unrested habits exist for yesterday, one-tap pill calls `POST /api/logs` with `yesterdayKey`, dismiss persists `todayKey` to `localStorage` (`orbit_grace_dismissed_v1`), and hides when hour `>= 12`.
      - Startup deep link `?habit=<id>` and `?open=badges` (and soft fail on unknown ID) work cleanly and strip query params via `window.history.replaceState`.
      - Zero clutter in `matrix.js` (`yesterdayGraceStrip`, `offlineBanner`, `orbit-deep-link-highlight` absent).

---

### 3. `independent-critic-verifier`
- Verify `git status` / `git diff`:
  - `backend/` untouched; `WidgetHabitItem` locked at 13 keys; 9 unstaged harness files untouched.
  - `frontend/js/ui/matrix.js` has no grace/offline/deep-link clutter.
  - Uniform `?v=i34` across 2 HTML refs + 23 ES imports (0 `?v=i33` left, 0 un-busted local imports, 13 JS files).
  - Zero `toISOString()` in `frontend/` and `mobile/scriptable/habit-widget.js`.
  - Strict JSC safety in `mobile/scriptable/habit-widget.js`.
- Run verification gates:
  - `.venv/bin/pytest -v`
  - `node tests/test_frontend_interactions.mjs`
  - `node tests/test_scriptable_widget.mjs`
