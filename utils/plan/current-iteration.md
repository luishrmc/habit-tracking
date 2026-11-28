# Iteration Contract: `iter-2026-11-28-03`

**Goal**: Custom habit title autocomplete (`autocomplete="off"` + `--orbit-*` suggestion dropdown), unified Focus Timer & Time Limit row without `X` markers, keyed in-place DOM/Chart.js updates without zero-reset on polling, and Form & Input Styling Invariant enforcement.

---

## Phase 1 Audit Findings

### 1. `<input>`, `<select>`, and `<datalist>` Catalog
- **`frontend/index.html` — `#habitModal` ("Create New Daily Habit" / "Edit Daily Habit")**:
  - `<input id="habitNameInput" type="text" required maxlength="60">` (L317): Missing `autocomplete="off"`; triggers browser native autofill dropdown. Needs `autocomplete="off"` + custom `.orbit-autocomplete` suggestion dropdown styled with `--orbit-*` tokens.
  - `<select id="habitTypeInput" class="orbit-select">` (L323): Already uses `.orbit-select`.
  - `<input id="habitMaxMinutesInput" type="number">` (L334): Missing `autocomplete="off"`.
  - `<select id="habitLimitUnitInput" class="orbit-select">` (L339): Already uses `.orbit-select`.
  - `<input id="habitDomainsInput" type="text">` (L347): Missing `autocomplete="off"`.
  - `<input id="habitFocusMinInput" type="number">` (L353): Missing `autocomplete="off"`.
  - `<input id="habitBreakMinInput" type="number">` (L358): Missing `autocomplete="off"`.
  - `<select id="habitCategoryInput" class="orbit-select">` (L370): Already uses `.orbit-select`.
  - `<input id="inlineCategoryInput" type="text" maxlength="30">` (L372): Missing `autocomplete="off"`.
  - `<select id="habitTargetInput" class="orbit-select">` (L379): Already uses `.orbit-select`.
- **`frontend/index.html` — `#categoryModal` ("New Category")**:
  - `<input id="newCategoryNameInput" type="text" required maxlength="30">` (L522): Missing `autocomplete="off"`.
- **`frontend/index.html` — Dashboard & Mini-Player**:
  - `<select id="timeEvolutionHabitSelect" class="orbit-select">` (L290): Already uses `.orbit-select`.
  - `<select id="pomodoroHabitSelect" class="orbit-select">` (L472): Already uses `.orbit-select`.
- **`extension/popup.html` & `extension/mini.html`**:
  - `<select id="pomoHabitSelect" class="orbit-select">` (`popup.html` L24, `mini.html` L30): Styled via `.orbit-select` in `extension/popup.css`. No `<input>` or `<datalist>` elements.
- **`<datalist>`**: None present anywhere (must remain forbidden).

### 2. `frontend/js/ui/matrix.js` (`renderDurationDayCell`, `renderTimeGoalCell`)
- In `renderDurationDayCell` (L33–70):
  - `if (isFuture)` (L41): dashed muted disabled button (`cursor-not-allowed`).
  - `else if (isDone)` (L43): `${palette.bg} text-white shadow-sm animate-pop cursor-pointer hover:scale-105` with `<i data-lucide="check">`.
  - **`else if (isLimit)` (L47–50)**: Divergent branch rendering `bg-rose-500/15 text-rose-500 border-rose-500/30` with **`<i data-lucide="x">`** (`X` marker) and `(exceeded)` tooltip for every non-completed `limit` day (even `0m` days).
  - `else if (isToday)` (L51–53) and `else` (L54–57): neutral bordered/slate empty cell used by `focus_timer`.
- `renderTimeGoalCell` (L16–31) is already shared by `limit` and `focus_timer`.
- **Required Fix**: Remove the `else if (isLimit)` branch and `<i data-lucide="x">` from `renderDurationDayCell` so `limit` and `focus_timer` render identical day cells (check icon when `isDone`, active border on `isToday`, neutral cell otherwise; no `X` icons).

### 3. Background Polling Loop & Zero-Reset Root Cause
- `frontend/js/main.js` (L566–576) polls `refreshDashboard()` every `10000ms` when `document.visibilityState === 'visible'` and on `visibilitychange`.
- **DOM Reset**: `renderDashboard()` -> `renderMatrix()` (`frontend/js/ui/matrix.js` L120, L130) unconditionally executes `headerRow.innerHTML = headerHTML` and `body.innerHTML = habits.map(...).join('')`, destroying all `<tr>` nodes on every tick. This forces `animate-pop` to replay, resets `.bar-transition` progress bar state, and forces `lucide.createIcons()` to re-scan the table. Similarly, `renderCategoryFilterBar()` (`main.js` L67) and `renderTimeEvolutionSection()` (`main.js` L138) overwrite `.innerHTML` on every tick.
- **Chart.js Reset**: `frontend/js/charts.js` (`renderWeeklyBarChart` L99–113, `renderStreakComparisonChart` L172–179, `renderTimeEvolutionChart` L252–265) replaces `labels` and `dataset.data` with fresh array references and calls `chart.update()` unconditionally on every poll, causing Chart.js to re-animate bars from `0` even when values are unchanged.
- **Required Fix**:
  - Keyed in-place DOM reconciliation in `renderMatrix()` (`data-habit-row-id`, updating existing rows/cells/bars/streaks in place when the habit list & period keys match, and only rebuilding when rows/columns are added, removed, or reordered) + skip redundant `innerHTML` writes in `renderCategoryFilterBar()` and `renderTimeEvolutionSection()`.
  - Signature/diff check + in-place array mutation in `charts.js` so `chart.update('none')` (or skipping `update()` completely when data & theme are unchanged) prevents zero-reset animations on polling ticks.

---

## Scoped File-Change Plan

### Role 2: `ui-design-architect`
1. **`frontend/index.html`**:
   - Add `autocomplete="off"` to all `<input>` elements (`#habitNameInput`, `#habitMaxMinutesInput`, `#habitDomainsInput`, `#habitFocusMinInput`, `#habitBreakMinInput`, `#inlineCategoryInput`, `#newCategoryNameInput`).
   - Add container/wrapper markup for `#habitNameAutocomplete` around `#habitNameInput` if needed for positioning.
2. **`frontend/styles.css`**:
   - Add `.orbit-autocomplete`, `.orbit-autocomplete-menu`, `.orbit-autocomplete-item` styles reusing `--orbit-surface`, `--orbit-surface-alt`, `--orbit-border`, `--orbit-text`, `--orbit-muted`, `--orbit-accent-soft`, `--orbit-shadow`.
3. **`frontend/js/ui/autocomplete.js`** (new module) & **`frontend/js/ui/modal.js`**:
   - Build custom accessible suggestion dropdown for `#habitNameInput` (populated from existing habit names + curated Orbit suggestions, filtered as user types, keyboard ArrowUp/ArrowDown/Enter/Escape + click-outside close, `aria-expanded` / `role="listbox"`).
4. **`frontend/js/ui/matrix.js`**:
   - Remove `else if (isLimit)` branch and `<i data-lucide="x">` in `renderDurationDayCell` so `limit` and `focus_timer` share identical cell markup without `X` markers.
   - Implement keyed in-place `<tr>` reconciliation (`data-habit-id` + period signature) so polling ticks update progress bars (`style.width`), labels, streaks, and day cells in place without destroying DOM nodes or replaying `animate-pop`.
5. **`frontend/js/charts.js` & `frontend/js/main.js`**:
   - Add data/theme signature caching and in-place data mutation in `renderWeeklyBarChart`, `renderStreakComparisonChart`, and `renderTimeEvolutionChart`, calling `chart.update('none')` on background polling (or skipping `update()` when unchanged).
   - Avoid unnecessary `innerHTML` replacement in `renderCategoryFilterBar()` and `renderTimeEvolutionSection()` when options/categories are unchanged.

### Role 3: `fullstack-engineer`
1. **`GEMINI.md`**:
   - Document the **Form & Input Styling Invariant** under Section 6 (Core Invariants): all `<input>` elements must set `autocomplete="off"`, native `<datalist>` is forbidden, text suggestions must use `.orbit-autocomplete` styled with `--orbit-*` tokens, and all `<select>` elements must use `.orbit-select`.
2. **`.gemini/skills/design-system-audit/SKILL.md`**:
   - Add checks for `autocomplete="off"` on `<input>` elements, zero `<datalist>` usage, no `data-lucide="x"` in `renderDurationDayCell`, and keyed in-place matrix/chart updates.
3. **`.gemini/hooks/verify-iteration.sh`**:
   - Add static assertions verifying:
     - Every `<input` in `frontend/index.html` has `autocomplete="off"`.
     - Zero `<datalist` tags in `frontend/index.html`, `extension/popup.html`, `extension/mini.html`.
     - `renderDurationDayCell` in `frontend/js/ui/matrix.js` does not contain `data-lucide="x"` or `else if (isLimit)`.
4. **`tests/`** (if applicable):
   - Verify `.venv/bin/pytest -v` passes with any new/updated tests.

### Role 4: `independent-critic-verifier`
- Run `.venv/bin/pytest -v`, `.gemini/hooks/verify-iteration.sh`, and `python3 .agents/hooks/design_audit_gate.py`.
- Inspect `git diff` against all iteration requirements and approve or reject.
