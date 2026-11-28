# Iteration Contract: `iter-2026-11-28-04`

**Goal**: Chromeless draggable `MiniWindowRegistry` for the in-app Focus Timer, unified Habit Orbit orbital-ring+check SVG/PNG brand icon, expanded 8-color accent palette & 12 curated habit icons, and manual phase-start in the Focus Timer state machine with multi-channel completion alerts.

---

## Phase 1 Audit Findings

### 1. Mini-Window & Pop-Out Architecture
- **`frontend/js/pomodoro.js` (`openPomodoroPopout`, L398–431)**: Currently posts `ORBIT_OPEN_MINI_POPUP` to `extension/content_bridge.js` -> `extension/background.js` (`chrome.windows.create` for `mini.html`, `340x410`) with a `window.open('/?view=mini', ...)` fallback.
- **`frontend/index.html` (`#pomodoroPlayer`, L447–513)**: Fixed bottom-right `<aside class="fixed bottom-5 right-5 z-40 hidden">` with `#pomodoroBrandStrip` (currently hidden unless `?view=mini`), `#pomodoroPopoutBtn` (`data-action="open-mini-window"`), and `#pomodoroMinimizeBtn`.
- **Target**: Replace external popup spawning in `openPomodoroPopout` with an in-app chromeless, draggable floating widget managed by a reusable `MiniWindowRegistry` (persisting position `{ x, y }` and floating state in `localStorage`, clamping to viewport bounds on drag/resize, using `#pomodoroBrandStrip` as the drag handle, and toggling cleanly between docked and floating modes).

### 2. Brand Icon & Manifests
- **`frontend/index.html`**: Header logo uses `<i data-lucide="flame">` (L46); `#pomodoroBrandStrip` uses an inline flame SVG (L452–454); no `<link rel="icon">`.
- **`frontend/manifest.webmanifest`**: Missing `icons` array.
- **`extension/manifest.json`**: Missing `icons` and `action.default_icon`.
- **`extension/popup.html` & `extension/mini.html`**: `popup.html` uses `.brand-dot` (L11); `mini.html` uses an inline flame SVG (L14–16).
- **Target**: Unify all surfaces with the Habit Orbit **orbital-ring + check** SVG brand icon (plus PNG assets for manifests/extension).

### 3. Accent Palette & Habit Icons
- **`frontend/js/config.js`**:
  - `COLOR_PALETTES` (L12–19) currently defines 6 colors: `indigo`, `emerald`, `amber`, `rose`, `sky`, `purple`.
  - `EMOJI_OPTIONS` (L1–4) currently defines 16 emojis.
- **`frontend/index.html` & `frontend/js/ui/modal.js`**:
  - `#emojiPicker` uses `grid-cols-8` (L396); `#colorPicker` uses `flex items-center gap-2.5` (L401) without `flex-wrap`.
  - `backend/models.py` validates `emoji` (`max_length=16`) and `color` (`max_length=20`) without a hardcoded enum, so no DB migration is required.
- **Target**:
  - Expand `COLOR_PALETTES` to 8 accent colors: `indigo` (Indigo/Purple), `emerald` (Emerald), `amber` (Amber), `sky` (Sky Blue), `rose` (Rose), `teal` (Teal), `coral` (Coral), `violet` (Violet) — keeping `purple` as a legacy alias/fallback in `COLOR_PALETTES` lookup or mapping so existing DB rows never break, while rendering the 8 curated swatches in `#colorPicker`.
  - Curate `EMOJI_OPTIONS` to 12 habit icons: Reading (`📖`), Deep Work (`💻`), Hydration (`💧`), Strength (`🏋️`), Running (`🏃`), Mindfulness (`🧘`), Sleep (`💤`), Screen-Time (`📵`), Writing (`✍️`), Study (`🧠`), Nutrition (`🥗`), Finance (`💰`).

### 4. Focus Timer State Machine & Completion Alerts
- **`backend/main.py` (`_reconcile_pomodoro`, L1159–1215)**:
  - Currently, when `phase == "focus"` completes (`remaining <= 0`), `_reconcile_pomodoro` credits `focus_logs` and **auto-starts** `phase = 'break', status = 'running', target_end_ts = break_end_ts` (L1172–1186).
- **`backend/main.py` (`start_pomodoro`, L1320–1328)**:
  - Currently checks `if row["status"] == "idle" or switched or int(row["remaining_seconds"]) <= 0:` and forces `phase = "focus"`. If `_reconcile_pomodoro` leaves `phase = 'break', status = 'idle'`, `start_pomodoro` would erroneously overwrite `phase` back to `'focus'` instead of starting the Break!
- **`tests/test_api.py` (`test_shared_pomodoro_state_lifecycle_and_cors`, L543–545)**:
  - Currently asserts `rolled["status"] == "running"` after focus rollover.
- **Target**:
  - `_reconcile_pomodoro` must hold in `status = 'idle'`, `target_end_ts = NULL`, `phase = 'break'`, `remaining_seconds = break_secs`, `block_duration_seconds = break_secs` after Focus completes, and `phase = 'focus'`, `status = 'idle'`, `target_end_ts = NULL` after Break completes.
  - `start_pomodoro` must preserve `phase = 'break'` when `row["status"] == "idle"` and `row["phase"] == "break"` and `not switched` and `remaining_seconds > 0`.
  - `frontend/js/pomodoro.js` must detect `running -> idle` phase completion (`prevStatus === 'running' && (prevPhase !== timerState.phase || timerState.status === 'idle')`) and fire multi-channel alerts (Web Audio chime, in-app toast, Browser `Notification` API, and `document.title` alert).

---

## Scoped File-Change Plan

### Role 2: `ui-design-architect`
1. **Brand Icon Assets (`frontend/assets/orbit-logo.svg`, `extension/icons/icon16.png`, `icon48.png`, `icon128.png`) & Manifests**:
   - Create unified Habit Orbit orbital-ring + check SVG and PNG icons.
   - Wire `<link rel="icon">` and header/`#pomodoroBrandStrip` logo in `frontend/index.html`.
   - Add `icons` to `frontend/manifest.webmanifest` and `extension/manifest.json`; update `extension/popup.html` and `extension/mini.html` brand headers.
2. **8-Color Accent Palette & 12 Curated Icons (`frontend/js/config.js`, `frontend/index.html`, `frontend/js/ui/modal.js`)**:
   - Update `EMOJI_OPTIONS` to the 12 curated icons and `#emojiPicker` to `grid-cols-6`.
   - Update `COLOR_PALETTES` with the 8 accent colors (plus legacy `purple` fallback handling in consumers if needed) and add `flex-wrap` to `#colorPicker`.
3. **Chromeless Draggable `MiniWindowRegistry` (`frontend/js/ui/miniWindow.js`, `frontend/styles.css`, `frontend/index.html`, `frontend/js/pomodoro.js`, `frontend/js/main.js`)**:
   - Implement `MiniWindowRegistry` supporting drag-by-handle, viewport clamping, `localStorage` position/floating persistence, and docked/floating toggle.
   - Style `#pomodoroPlayer.orbit-mini-floating` and drag handle using `--orbit-*` tokens in `frontend/styles.css`.
   - Update `openPomodoroPopout` in `frontend/js/pomodoro.js` to toggle the chromeless draggable in-app floating widget via `MiniWindowRegistry`.
4. **Multi-Channel Completion Alerts (`frontend/js/pomodoro.js`)**:
   - Trigger Web Audio chime, `showToast`, Browser `Notification` (requesting permission on user-initiated Start), and `document.title` completion indicator when a running Focus or Break phase transitions to `idle`.

### Role 3: `fullstack-engineer`
1. **`backend/main.py`**:
   - Update `_reconcile_pomodoro` so Focus completion sets `phase = 'break', status = 'idle', target_end_ts = NULL, remaining_seconds = break_secs, block_duration_seconds = break_secs`, and Break completion sets `phase = 'focus', status = 'idle', target_end_ts = NULL, remaining_seconds = next_block, block_duration_seconds = next_block`.
   - Update `start_pomodoro` so `POST /api/pomodoro/start` starts the pending `break` phase when `status == 'idle'`, `phase == 'break'`, `not switched`, and `remaining_seconds > 0`.
2. **`extension/background.js`, `extension/popup.js`, `extension/mini.js`**:
   - Ensure extension polling/rendering handles `status === 'idle'` after phase completion cleanly (showing `Start` for Break / next Focus) and uses the updated icons.
3. **`tests/test_api.py`**:
   - Update `test_shared_pomodoro_state_lifecycle_and_cors` to assert `focus -> break (idle)` (`target_end_ts is None`, `remaining_seconds == break_secs`), explicit `POST /api/pomodoro/start` transitioning to `break (running)`, and `break -> focus (idle)`.

### Role 4: `independent-critic-verifier`
- Run `.venv/bin/pytest -v`, `.gemini/hooks/verify-iteration.sh`, and `python3 .agents/hooks/design_audit_gate.py`.
- Inspect `git diff` against all Phase 1 contract criteria and approve or reject.
