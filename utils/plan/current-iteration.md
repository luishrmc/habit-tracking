# Iteration Plan: `iter-2026-12-24-12` (M6 / I12 — Pomodoro / Focus Timer Audit & Fix)

## Audit Findings
### Confirmed Healthy
- **Timestamp-based timing:** `getRemainingSec()` already derives remaining seconds from `timerState.targetEndTs - (Date.now() + serverOffsetMs)`, never trusting throttled `setInterval` ticks.
- **Authoritative backend persistence:** `backend/main.py` `_reconcile_pomodoro` stores `target_end_ts` in SQLite `pomodoro_state`, credits `block_duration_seconds` on completion using local `YYYY-MM-DD`, transitions `focus -> break (idle)` / `break -> focus (idle)` cleanly, and falls back gracefully if a linked habit is archived.
- **Local dates only:** `frontend/js/pomodoro.js` uses `toDateKey(getTodayNoon())` everywhere (zero `toISOString()`).

### Bugs / Gaps Found & Scoped Fixes (`ui-design-architect`)
1. **No instant foreground recovery on iOS Safari unlock/resume (`frontend/js/pomodoro.js`):**
   - Add `visibilitychange` (when `visible`), `pageshow`, and `focus` listeners inside `initPomodoro()` (guarded by a `lifecycleBound` flag so they register once) to immediately call `syncPomodoroFromServer()` and re-render when the user unlocks their iPhone or switches back to the Safari PWA.
2. **No double-tap / in-flight request guard (`frontend/js/pomodoro.js`):**
   - Add `actionInFlight` boolean guarding `togglePomodoroRun()`, `resetPomodoro()`, and `selectPomodoroHabit()`, so rapid thumb taps over 5G cannot fire racing `POST /api/pomodoro/*` calls. Reflect busy state cleanly on `#pomodoroStartPauseBtn` (`disabled = actionInFlight`).
3. **iOS Safari `AudioContext` leak & autoplay safety (`frontend/js/pomodoro.js`):**
   - Reuse a single lazy `sharedAudioCtx` instead of creating a new `AudioContext` on every completion (iOS Safari limits active contexts).
   - Add `unlockAudioContext()` called inside user gesture `togglePomodoroRun()` (when starting) that creates/resumes the context safely with `.catch(() => {})` so chimes play reliably without uncaught rejections.
4. **Notification permission API safety (`frontend/js/pomodoro.js`):**
   - Guard `const perm = window.Notification.requestPermission(); if (perm && typeof perm.catch === 'function') perm.catch(() => {});` for older WebKit/Safari where `requestPermission()` returns `undefined`.
5. **Cold-load completion banner & mobile safe-area ergonomics (`frontend/js/pomodoro.js`, `frontend/index.html`):**
   - In `frontend/index.html`, give `#pomodoroPlayer` safe-area bottom offset (`bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-4 sm:right-5`) and `#pomodoroExpanded` `w-[min(18rem,calc(100vw-2rem))] sm:w-80`, plus `py-2.5 sm:py-2 touch-manipulation` on Start/Pause and Reset buttons so thumb taps are effortless and nothing clips behind the iPhone 12 home indicator.
   - In `frontend/js/pomodoro.js`, mirror the safe-area positioning class inside `renderPomodoroUI()` when not in mini/floating mode so `renderPomodoroUI()` never overwrites it back to `bottom-5 right-5`!
   - Update `getRemainingSec()` export or clean helper? Leave existing module exports untouched and add a small pure helper or test `getRemainingSec` logic via Node smoke test.

## Verification Gates
- `node --check frontend/js/pomodoro.js`
- Lightweight Node smoke test verifying:
  - timestamp-based drift resistance (mocking `Date.now()` jumping forward 15 minutes during iOS backgrounding)
  - zero `toISOString()` / `fetch(` / uncaught `requestPermission` issues in `pomodoro.js`
- `bash .gemini/hooks/verify-iteration.sh` (exit `0`).
- Independent `critic-agent` adversarial review before committing.
- **M6 Live Release:** Run `docker compose up -d --build` and probe `https://g15.tail41ba90.ts.net:8000/api/widget/summary` + `/` so **I9–I12** are live on iPhone 12 right away!
