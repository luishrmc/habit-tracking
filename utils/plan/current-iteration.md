# Current Iteration: I24 (M9 Bugfix) — `All | Remaining` Toggle & `Sync Now` Button

- **Iteration ID:** `iter-2026-12-25-24`
- **Milestone:** `M9 — One-Way Google Calendar Sync (Bugfix)`
- **Base HEAD:** `4f4466b`

## Diagnosed Root Causes (Evidence-Based)
1. **Stale iOS Safari PWA ES module cache:** `frontend/index.html` references `styles.css` and `js/main.js` with no `?v=` cache-buster while `backend/main.py` serves `.js`/`.css` with `Cache-Control: public, max-age=300, must-revalidate`. Docker logs showed **zero** `POST /api/gcal/sync` calls from iPhone 12.
2. **`All | Remaining` toggle (`frontend/index.html`, `frontend/js/main.js`, `frontend/js/ui/matrix.js`):**
   - In the live DB, all 4 habits are currently `completed_today: False`, so `All` and `Remaining` display the exact same 4 cards with no count difference or toast feedback.
   - Added a compact live remaining count inside `#statusRemainingBtn` (e.g. `Remaining (4)`) and ensured `renderMatrix` always forces a full rebuild (not stale `patchMatrixInPlace`) if the filtered ID list changes.
3. **`Sync Now` button (`frontend/js/main.js`, `frontend/index.html`):**
   - Live `POST /api/gcal/sync` returns `HTTP/2 200` `{"created":0,"updated":0,"deleted":0,"errors":0,"last_error":null}` (all 4 habits currently have `sync_to_calendar=False`).
   - `handleSyncGCalNow()` previously showed `"Synced: 0 created, 0 updated, 0 deleted"` in a subtle toast with no spinner on `#gcalSyncBtn`. Updated to spin the refresh icon while syncing, log errors via `console.error`, and show a clear `"All synced — 0 habits enabled for Calendar"` toast when `0/0/0/0`.

## Scope
- `frontend/index.html`: cache-bust `styles.css?v=i24` and `js/main.js?v=i24`.
- `frontend/js/main.js`: cache-bust ES imports (`?v=i24`), show live count in `#statusRemainingBtn` (`Remaining` / `Remaining (N)`), spin `#gcalSyncIcon` during sync, clear zero-op toast message, `console.error` on sync failure.
- `frontend/js/ui/matrix.js`: ensure `patchMatrixInPlace` matches the filtered `visibleHabits` ID sequence strictly (and re-exports `isHabitCompletedToday` for real behavioral testing).
- `tests/test_frontend_interactions.mjs`: Node DOM-mock behavioral test verifying:
  1. `Remaining` hides completed habits (across both desktop `#habitMatrixBody` and mobile `#habitMobileCards`) and `All` brings them back.
  2. Clicking `#gcalSyncBtn` disables the button during flight, calls `POST /api/gcal/sync`, re-enables on completion/error, and renders a visible toast (including the `0/0/0/0` case).

## Out of Scope
- Unstaged `Gemini 4 Hydrogen → Helium` rename in `GEMINI.md`, `.agents/manifest.json`, and `.agents/agents/*.md`.
- `backend/` and `mobile/` (verified healthy on live HTTPS).
