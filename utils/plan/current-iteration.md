# Current Iteration Contract: I28.1 — Declutter Check-in Board & Fix `Read` (`book`) Layout

- **Iteration ID**: `iter-2026-12-25-28b`
- **Cache-Buster**: `?v=i28b` (uniform bump from `?v=i28`)
- **Scope**: `frontend/` (`matrix.js`, `styles.css`, `index.html`, ES module `?v=i28b` imports) + cache-buster assertions in `tests/test_frontend_interactions.mjs`.
- **Out of Scope (Zero Changes)**: `backend/`, `mobile/`, SQLite schema/DB.

---

## 1. Exact Root Cause Analysis

### A. Mobile (`~390px`) — `renderMobileHabitCard` (`frontend/js/ui/matrix.js:483-536`)
1. The card header (`L485`) is a single horizontal flex row (`flex items-start justify-between gap-2.5`).
2. The right action cluster (`L510-535`) is `shrink-0` and packs 5 controls side-by-side:
   - Streak pill (`L511-514`, `~46px`)
   - `↑` and `↓` buttons (`L515`, `.orbit-reorder-btn` forced to `min-width: 44px; min-height: 44px` on `<768px` in `frontend/styles.css:514-521`, totaling `88px`)
   - Edit pencil button (`L516-523`, `~28px`)
   - Archive button (`L524-532`, `~28px`)
   - Internal gaps (`gap-1.5` × 4 = `24px`)
   - **Total right cluster width ≈ `214px`**.
3. Inside `<main class="px-4">` (`358px` card width at `390px` viewport), minus card padding (`p-3.5` = `28px`), emoji box (`36px` + `10px` gap), and outer gap (`10px`), the left text column (`L491-508`) is squeezed down to **`~60px`** wide!
4. Inside that `~60px` column, `Read` (`book` habit) stacks:
   - Habit name (`L492`)
   - Wrapping metadata row (`L493-504`): Category pill (`L494`), `bookRangeLabel` (`p. X–Y`, `L495`), optional GCal chip (`📅 HH:MM`, `L502`), `Best: Xd` (`L503`)
   - Extra 3rd line: verbose `bookProgressText` (`pages / total p. (pct%)`, `L505`)
   - Result: `Read` and badges wrap/truncate awkwardly and bloat the card height.

### B. Desktop (`>=768px`) — `renderMatrix` (`frontend/js/ui/matrix.js:943-973`, `L1090-1166`) & `frontend/index.html:231`
1. `frontend/index.html:231` renders `<table class="w-full text-left border-separate border-spacing-0 orbit-matrix-table min-w-[540px] sm:min-w-[720px]">` **without `table-fixed`** (browser uses `table-auto`).
2. The sticky habit column (`L943` header, `L1090` body cell) sets `sm:max-w-none`, allowing its content to push the sticky column wider than `sm:w-64` and shift day columns sideways.
3. The inner flex container (`L1091`) and text wrapper (`L1095`) lack `flex-1 min-w-0` / `overflow-hidden`, so `Read` (`book` habit) stacking Category (`L1098`) + `bookRangeLabel` (`L1099`) + GCal chip (`L1106`) + `Best: Xd` (`L1107`) + 3rd line `bookProgressText` (`L1109`) widens column 1 in `table-auto` mode.
4. The desktop Actions column header (`L969`) is `w-20` (`80px`), which is narrower than its 4 inline buttons (`↑`, `↓`, Edit, Archive ≈ `120–128px`).

---

## 2. Exact Declutter & 2-Line Hierarchy Contract

### Strip (Redundant on Compact Check-in Board)
Remove from **both** `renderMobileHabitCard` (`matrix.js`) and desktop row rendering (`renderMatrix`, `matrix.js`):
- Category pill (`safeCategory`, `L494` / `L1098`) — already in Category Filter Bar.
- `Best: Xd` text (`data-mobile-best-streak` / `data-best-streak`, `L503` / `L1107`) — already in KPI All-Time Best & Streak Momentum chart.
- Verbose 3rd-line progress text: `bookProgressText` (`L505` / `L1109`) and `milestoneProgressText` (`L506` / `L1110`).
- GCal reminder chip (`📅 HH:MM`, `L502` / `L1106`) — already visible in Edit modal and Calendar status bar.

*(Also remove or guard dead patch lookups for those removed nodes in `patchMobileCardsInPlace` and `patchMatrixInPlace`.)*

### Keep (Zero Functional Regression)
- All interactive buttons & `data-action` hooks:
  - `↑` (`data-action="move-habit-up"`)
  - `↓` (`data-action="move-habit-down"`)
  - Edit (`data-action="edit-habit"`)
  - Archive (`data-action="archive-habit"`)
  - Counter quick-increment `+` (`data-action="quick-counter-inc"`) alongside the `5/8` cue
  - Day check-in pills/buttons (`data-action="toggle-date"` / `data-action="open-action-sheet"`)
  - Collapsible `Morning / Afternoon / Evening / Anytime` headers (`data-action="toggle-slot-collapse"`)
- Preserve all structural attributes used by patching & tests: `data-habit-id`, `data-mobile-habit-id`, `data-slot-header`, `data-slot-section`, `data-day-key`, `data-done`, `data-slip`, `data-rating`, `data-partial`, `data-goal-*`, `data-streak-pill`, `data-mobile-streak-pill`.
- Preserve desktop `Weekly/Monthly Goal` and `Streak` table columns.

### Clean 2-Line Hierarchy (Both Mobile & Desktop)
- **Line 1 (Primary)**: Emoji icon (`shrink-0`) + full habit name (`flex-1 min-w-0`, no squeezed mid-word truncation).
- **Line 2 (Minimal / Conditional only)**: Strictly **underneath** the title — never as an extra horizontal column — render at most **one** ultra-compact cue if genuinely needed for today's action:
  - `book`: `bookRangeLabel` (e.g., `p. 41–60` or `Finished`)
  - `milestone`: `milestoneRangeLabel` (e.g., `L7–8` or `Finished`)
  - `scheduled`: compact `weekCompleted/weekTarget wk` (e.g., `3/4 wk`)
  - `counter`: `counterBadgeText` (e.g., `5/8`) + compact `+` button (`quick-counter-inc`)
  - `checklist`: `checklistBadgeText` (e.g., `2/3`)
  - `rating`: `ratingBadgeText` (e.g., `4/5` or `–/5`)
  - `clean_streak`: `cleanBadgeText` (e.g., `12d` / `Clean 12d`)
  - `positive`: **no Line 2** (clean single-line title!).

### Mobile Card Layout (`~390px`)
- Do **not** let the 5 right-side controls (`streak`, `↑`, `↓`, Edit, Archive) squeeze Line 1 into `~60px`.
- Give Line 1 full horizontal space (Emoji + full habit name `flex-1 min-w-0` + compact streak pill `shrink-0`).
- Place the compact secondary row (`Line 2` cue on the left, `↑`, `↓`, Edit, Archive buttons on the right) neatly **below** Line 1 — keeping all tap targets accessible (`min-width`/`min-height` via `.orbit-reorder-btn` adjusted cleanly if needed for 390px row fit while keeping comfortable touch targets, e.g. `min-width: 36px; min-height: 36px` or `40px` if all 4 fit with `gap-1.5` inside `330px`).
- Keep the mobile progress bar thin and compact above the 7-day pill grid.

---

## 3. Desktop Week / Month Table Alignment
- **`frontend/index.html:231`**: Apply `table-fixed` to `.orbit-matrix-table` (or conditionally add `table-fixed` class on week mode + explicit pixel column widths on month mode so 28–31 day columns never crush below `w-9` and continue scrolling horizontally inside `#matrixScrollContainer`).
- **`frontend/js/ui/matrix.js`**:
  - Sticky habit column header (`L943`) & body cell (`L1090`): replace `sm:max-w-none` with a hard cap matching the fixed width (`w-64 min-w-[16rem] max-w-[16rem]` or `w-56` on narrow md breakpoints) + `overflow-hidden`.
  - Inner row container (`L1091`): `flex items-center gap-2.5 min-w-0`.
  - Inner text wrapper (`L1095`): `flex-1 min-w-0`.
  - Actions column header (`L969`): widen from `w-20` to `w-32` (`min-w-[8rem]`) so `↑`, `↓`, Edit, Archive never overflow or shift columns.
  - Keep `Goal` (`w-28`) and `Streak` (`w-24`) balanced.
- **`frontend/styles.css`**:
  - Add clean rules only if needed, strictly reusing existing `--orbit-*` CSS custom properties.
  - Zero raw `<datalist>`, zero `autocomplete="on"`, zero unstyled `<select>`.

---

## 4. Uniform Cache-Buster Bump (`?v=i28` → `?v=i28b`)
Update **every** local reference uniformly:
1. `frontend/index.html` (2 refs): `styles.css?v=i28b`, `js/main.js?v=i28b`
2. `frontend/js/main.js` (11 imports, lines 22–32)
3. `frontend/js/ui/modal.js` (4 imports, lines 1–4)
4. `frontend/js/ui/archived_modal.js` (3 imports, lines 1–3)
5. `frontend/js/ui/matrix.js` (3 imports, lines 1–3)
6. `tests/test_frontend_interactions.mjs` (lines 332–333, 381, 447, 491–495) — updated to `?v=i28b` so Checks #6 and #9 stay green.

---

## 5. Verification Criteria (for `independent-critic-verifier`)
1. `node --check` passes on all modified `frontend/js/**/*.js` and `tests/test_frontend_interactions.mjs`.
2. `node tests/test_frontend_interactions.mjs` passes **9/9** (including Check #9 verifying `styles.css?v=i28b`, `js/main.js?v=i28b`, and all 21 ES module imports at `?v=i28b`).
3. `.venv/bin/pytest -v` passes with zero regressions (backend/DB untouched).
4. `design_audit_gate` passes (no banned raw defaults, `bg-white` buttons, `<datalist>`, or `autocomplete="on"`).
5. Code inspection confirms:
   - Mobile `renderMobileHabitCard`: Line 1 has full width (`flex-1 min-w-0`) without `↑/↓/Edit/Archive` crowding it; redundant Category, `Best: Xd`, GCal chip, and verbose `bookProgressText`/`milestoneProgressText` are removed; all 4 action buttons + streak pill + day pills + collapsible slot headers remain wired.
   - Desktop `renderMatrix`: `table-fixed` + capped sticky column (`max-w` set, no `sm:max-w-none`) + `w-32` Actions column so `Read` (`book`) never shifts day cells sideways; conditional Line 2 cue sits strictly underneath the title.
   - Zero edits to `backend/`, `mobile/`, or SQLite DB.
