# Current Iteration: I27 (M9.4) — Fix iOS `Reminder Time` Overflow & Remove `All | Remaining` Toggle

- **Iteration ID:** `iter-2026-12-25-27`
- **Milestone:** `M9 — One-Way Google Calendar Sync (Cleanup & iOS Fix)`
- **Base HEAD:** `b3fd32a`

## Scope (Frontend Only — Zero `backend/` or `mobile/` Edits)
1. **Fix `Reminder Time` overflow on iOS Safari (`frontend/styles.css`, `frontend/index.html`):**
   - Update `.orbit-time-input` with `-webkit-appearance: none; appearance: none; display: block; box-sizing: border-box; width: 100%; max-width: 100%; min-width: 0; min-height: 44px; text-align: left;` plus `::-webkit-date-and-time-value { text-align: left; min-height: 1.5em; }`.
   - Add `min-w-0 max-w-full overflow-hidden` on the outer Google Calendar card container and `#habitGCalFields` in `frontend/index.html`.
   - Keep `color-scheme: dark` under `.dark`, `text-base sm:text-sm` (`16px` mobile anti-zoom), `autocomplete="off"`, and full-width `sm:col-span-2`.
2. **Remove `All | Remaining` toggle completely (user requested):**
   - `frontend/index.html`: remove `#statusAllBtn`, `#statusRemainingBtn` wrapper and `#allDoneEmptyState`.
   - `frontend/js/state.js`: remove `statusFilter`.
   - `frontend/js/main.js`: remove `renderStatusFilterToggle()`, `set-status-filter` handler, and `statusFilter` arg passed to `renderMatrix`.
   - `frontend/js/ui/matrix.js`: remove `isHabitCompletedToday`, `statusFilter`, `isRemainingOnly`, and `allDoneState` logic; always display all habits matching the active category.
3. **Cache-bust:** Bump `?v=i26` → `?v=i27` on `styles.css?v=i27`, `js/main.js?v=i27`, `./ui/matrix.js?v=i27`, and `./ui/modal.js?v=i27`.
4. **Tests (`tests/test_frontend_interactions.mjs`):**
   - Remove the `All | Remaining` test cases.
   - Keep `#gcalSyncBtn` click lifecycle tests (in-flight disable/spin, zero-op toasts, non-zero summary, error recovery + `console.error`) and `setNotifyBeforeValue` / `getGCalFormPayload()` tests (preset `15`, custom `20`, cleanup `0`).
   - Add static assertion confirming `.orbit-time-input` includes `appearance: none`, `max-width: 100%`, `min-width: 0`, and `box-sizing: border-box`, and `#habitGCalFields` parent includes `overflow-hidden`.

## Out of Scope
- Unstaged `Gemini 4 Hydrogen → Helium` rename in `GEMINI.md`, `.agents/manifest.json`, and `.agents/agents/*.md`.
- `backend/` and `mobile/`.
