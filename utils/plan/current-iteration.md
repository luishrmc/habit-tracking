# Current Iteration: I26 (M9.3 Polish) — Live `Remaining (N)`, `Reminder Time` Dark UI & `Notify Before` Select

- **Iteration ID:** `iter-2026-12-25-26`
- **Milestone:** `M9 — One-Way Google Calendar Sync (UI Polish)`
- **Base HEAD:** `d7e55a9` *(Note: I25 was already committed as the docs sync `d7e55a9`; this polish iteration is numbered `I26` with `?v=i26` cache-busting.)*

## Scope (Frontend Only — Zero `backend/` or `mobile/` Edits)
1. **Live `Remaining (N)` count (`frontend/js/main.js`, `frontend/js/ui/matrix.js`):**
   - Call `renderStatusFilterToggle()` on every state mutation affecting completion (optimistic toggle, error rollback, action-sheet updates, create/edit/archive/restore/delete, and `renderDashboard`).
   - Match the exact `isHabitCompletedToday(h, todayKey)` predicate.
   - Ensure checking off a habit while `Remaining` is active hides that row/card immediately (and shows `#allDoneEmptyState` when count hits `0`).
2. **`Reminder Time` dark-mode layout (`frontend/index.html`, `frontend/styles.css`):**
   - Restructure `#habitGCalFields` into `grid-cols-1 sm:grid-cols-2 gap-3`: give **Reminder Time** full width (`sm:col-span-2`) above **Duration (min)** and **Notify before**.
   - Add `.orbit-time-input` in `frontend/styles.css` with `color-scheme: dark;`, `min-height: 44px;`, `width: 100%; min-width: 0;`, ensuring dark picker icon contrast and zero clipping/overflow in iOS Safari and desktop Chrome.
   - Keep `text-base sm:text-sm` (`>= 16px` mobile anti-zoom) and `autocomplete="off"`.
3. **`Notify before` `<select>` upgrade (`frontend/index.html`, `frontend/js/ui/modal.js`):**
   - Replace `#habitNotifyBeforeInput` (`type="number"`) with native `<select class="orbit-select ...">` using presets: `0` (*At start time*), `5`, `10`, `15`, `30`, `45`, `60`, `120` minutes before.
   - Dynamically insert/preserve any custom existing integer value (`0..120`) on Edit so nothing is silently overwritten.
   - Clean `min-h-[44px]`, `text-base sm:text-sm`, dark `--orbit-*` styling, zero backend/schema changes.
4. **Cache-bust:** Bump `?v=i24` → `?v=i26` in `frontend/index.html` (`styles.css?v=i26`, `js/main.js?v=i26`) and `frontend/js/main.js` imports (`./ui/matrix.js?v=i26`, `./ui/modal.js?v=i26`).
5. **Behavioral DOM tests (`tests/test_frontend_interactions.mjs`):**
   - Checking off 1 of 4 habits updates `#statusRemainingBtn` from `Remaining (4)` → `Remaining (3)` immediately (and unchecking reverts to `Remaining (4)`).
   - Checking off habits while `Remaining` filter is active hides them and triggers `#allDoneEmptyState` when reaching `0`.
   - Editing a habit with preset (`15`) and non-preset (`20`) `reminder_minutes_before` populates the `<select>` accurately and saves the integer value.

## Out of Scope
- Unstaged `Gemini 4 Hydrogen → Helium` rename in `GEMINI.md`, `.agents/manifest.json`, and `.agents/agents/*.md`.
- `backend/` and `mobile/`.
