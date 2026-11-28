# Iteration Task Contract: `iter-2026-11-28-02`

**Goal**: Achieve visual & cursor parity between `limit` and `focus_timer` habit rows in the check-in matrix, and replace `documentPictureInPicture` with an app-branded Chrome Extension popup window (plus `/?view=mini` standalone fallback) featuring the official Habit Orbit SVG logo.

---

## 1. Scope & Ownership

| Role | Target Files | Responsibility |
|---|---|---|
| `ui-design-architect` | `frontend/js/ui/matrix.js`, `frontend/index.html`, `frontend/styles.css`, `extension/mini.html`, `extension/popup.css` | Matrix row/cursor parity, `#pomodoroBrandStrip` official SVG logo, and `mini.html` Focus Timer UI styling |
| `fullstack-engineer` | `frontend/js/pomodoro.js`, `extension/manifest.json`, `extension/content_bridge.js`, `extension/background.js`, `extension/mini.html`, `extension/popup.js` (or `extension/mini.js`) | Replace `documentPictureInPicture` with `ORBIT_OPEN_MINI_POPUP` postMessage bridge, `chrome.windows.create` popup, and `/?view=mini` fallback |
| `independent-critic-verifier` | `.venv/bin/pytest -v`, `git diff` | Verify all tests pass, design-system audit passes, and all contract criteria are met |

---

## 2. Exact Specifications

### A. `limit` vs `focus_timer` Row & Cursor Parity (`frontend/js/ui/matrix.js`)
Audit findings in `renderDurationDayCell` (lines 33–71) and `renderTimeGoalCell` (lines 16–31):
- `renderTimeGoalCell` is already shared uniformly by both `limit` (`FVCK YT`) and `focus_timer` (`Read Pages`).
- In `renderDurationDayCell`:
  1. **Remove `isLimit && beforeCreated` dimming**: Change `if (isFuture || (isLimit && beforeCreated))` (line 42) to `if (isFuture)` so pre-creation days on `limit` habits are not dimmed with `opacity-40` + dashed border.
  2. **Cursor & Hover Parity**: Replace `cursor-default` (lines 45, 49, 53, 56) with `cursor-pointer` on all non-future duration cells, and add `hover:border-slate-400 dark:hover:border-slate-500` on neutral past cells (line 56) so `limit` (`FVCK YT`) and `focus_timer` (`Read Pages`) cells match in brightness, border contrast, hover feedback, and pointer cursor.
  3. **Button `disabled` Attribute**: Change `disabled` (line 64) to `${isFuture ? 'disabled' : ''}` so non-future duration cells are not browser-disabled (`cursor-not-allowed` / dimmed focus), while keeping them non-toggling (no `data-action="toggle-date"`).

### B. Chrome Extension Popup Mini-Window & Content-Script Bridge
Audit findings: `frontend/js/pomodoro.js` (`openPomodoroPopout`, lines 460–498) currently uses `window.documentPictureInPicture.requestWindow(...)`, which displays a browser-forced `127.0.0.1:8000` origin bar.

1. **`extension/manifest.json`**:
   - Add `content_scripts` entry matching:
     - `http://127.0.0.1:8000/*`
     - `http://localhost:8000/*`
     - `http://habit-orbit.localhost:8000/*`
   - Load `["content_bridge.js"]` at `run_at: "document_idle"`.

2. **`extension/content_bridge.js`** (new file):
   - Listen for `window.addEventListener('message', ...)` where `event.source === window` and `event.data?.type === 'ORBIT_OPEN_MINI_POPUP'`.
   - Forward `{ type: 'ORBIT_OPEN_MINI_POPUP' }` via `chrome.runtime.sendMessage` and post back `{ type: 'ORBIT_MINI_POPUP_ACK', ok: Boolean(resp?.ok) }` to `window`.

3. **`extension/background.js`**:
   - Add `chrome.runtime.onMessage.addListener` handling `msg?.type === 'ORBIT_OPEN_MINI_POPUP'`:
     - Track or query existing popup window opened for `chrome.runtime.getURL("mini.html")`; if open, focus it (`chrome.windows.update(id, { focused: true })`).
     - Otherwise call `chrome.windows.create({ url: chrome.runtime.getURL("mini.html"), type: "popup", width: 340, height: 410 })`.
     - Respond asynchronously with `sendResponse({ ok: true, windowId })` and `return true`.

4. **`extension/mini.html`** (new file, reusing `extension/popup.css` + `extension/popup.js` or dedicated `mini.js`):
   - Dedicated Focus Timer mini-window page (`<title>Habit Orbit</title>`), responsive to the `340x410` popup viewport.
   - Contains `#pomodoroBrandStrip` with the official Habit Orbit SVG logo icon (matching the main header's `from-brand-600 to-purple-500` gradient badge + Lucide `flame` SVG path), Focus/Break badge, habit selector, countdown clock, daily progress bar, and Start/Pause + Reset controls synced with `/api/pomodoro/*`.

5. **`frontend/js/pomodoro.js`**:
   - Remove `documentPictureInPicture` branching in `openPomodoroPopout()`.
   - Post `{ type: 'ORBIT_OPEN_MINI_POPUP' }` via `window.postMessage` and await `{ type: 'ORBIT_MINI_POPUP_ACK', ok: true }` with a short timeout (~250ms).
   - If the extension does not acknowledge, fall back to `window.open('/?view=mini', 'orbit-pomodoro', 'width=340,height=410')`.

6. **`frontend/index.html`**:
   - Update `#pomodoroBrandStrip` (lines 444–450) to replace the plain `w-2 h-2 rounded-full bg-brand-500` dot with the official Habit Orbit SVG logo icon (matching the main header's `bg-gradient-to-tr from-brand-600 to-purple-500` rounded-lg badge + `flame` SVG path).

---

## 3. Acceptance Criteria
- `limit` (`FVCK YT`) and `focus_timer` (`Read Pages`) day cells have identical brightness, border contrast, hover behavior, and `cursor-pointer` on all non-future dates; only future dates (`key > todayKey`) are dimmed with `cursor-not-allowed` and `disabled`.
- Clicking the Pomodoro pop-out button sends `ORBIT_OPEN_MINI_POPUP` to `extension/content_bridge.js`, opening `extension/mini.html` in a `340x410` Chrome popup window (`type: "popup"`) with no raw IP/origin bar; when the extension is absent, `window.open('/?view=mini', 'orbit-pomodoro', 'width=340,height=410')` opens cleanly.
- `#pomodoroBrandStrip` in both `frontend/index.html` and `extension/mini.html` renders the official Habit Orbit gradient flame SVG badge.
- `.venv/bin/pytest -v` passes with zero failures.
