# Iteration Plan: `iter-2026-12-24-10` (M6 / I10 — Weekly Check-In Board UX + Graph Panes)

## Goal
Make the **Weekly Check-In Board** effortless to use with a thumb on iPhone 12 (~390px) and replace the long stacked charts section on mobile with compact **segmented graph panes** (`Rate` | `Streaks` | `Time`) with clean Chart.js resizing on tab switch — preserving desktop (`lg:`) side-by-side layout and all `--orbit-*` invariants.

## Scoped Changes
1. **`frontend/js/ui/matrix.js`** (`ui-design-architect`):
   - Make the **Habit column sticky in both Week and Month views** (`orbit-sticky-col` / `orbit-sticky-header`), with compact responsive width on mobile (`min-w-[8.75rem] max-w-[9.5rem] sm:min-w-[14rem] sm:w-64 pl-3 pr-2 sm:pl-5 sm:pr-3`) so habit names stay readable without crushing Mon–Sun columns.
   - Keep emoji badge compact on mobile (`w-8 h-8 sm:w-10 sm:h-10 text-base sm:text-lg rounded-lg sm:rounded-xl`).
   - Give Week-mode day buttons generous thumb tap targets (`w-9 h-9` / `sm:w-9 sm:h-9` with `touch-manipulation`, `px-1.5 sm:px-2` cell padding) and crisp active/done contrast (`ring-1 ring-white/10` or solid `palette.bg` + subtle dark border on undone cells).
   - Keep Edit & Archive row action buttons **visible on touch** (`opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100`) so iPhone users can tap them without hover.
   - Preserve exact `renderDurationDayCell` parity rules (no `isLimit && beforeCreated`, no non-future `cursor-not-allowed`, no `data-lucide="x"`).
   - Keep `patchMatrixInPlace` classes strictly synced with full render classes (including `btnSize`, `touch-manipulation`, and `cell` states).
2. **`frontend/index.html`** (`ui-design-architect`):
   - Matrix table: responsive `min-w-[540px] sm:min-w-[720px]` so Week mode needs minimal horizontal scrolling on 390px while keeping Month/desktop spacious.
   - Add a **mobile-only segmented graph pane switcher** (`lg:hidden`) directly above the charts grid using existing `.orbit-segmented` / `.orbit-segmented-btn` dark tokens:
     - `data-action="set-chart-pane" data-pane="rate"` (`Rate`) — default active
     - `data-action="set-chart-pane" data-pane="streaks"` (`Streaks`)
     - `data-action="set-chart-pane" data-pane="time"` (`Time`, hidden when no duration habits exist)
   - Wrap each chart card with stable IDs (`#rateChartPane`, `#streaksChartPane`, `#timeEvolutionPane`) and responsive visibility:
     - Desktop (`lg:`) keeps all visible side-by-side (`lg:col-span-7`, `lg:col-span-5`, `lg:col-span-12` when duration habits exist).
     - Mobile (`<lg`) shows only the active chart pane (`hidden lg:flex` for inactive panes, `flex` for active pane; `#timeEvolutionPane` uses `hidden` when zero duration habits exist so it never shows empty on desktop or mobile).
3. **`frontend/styles.css`** (`ui-design-architect`):
   - Ensure sticky column shadow/border and `touch-action: manipulation` helper look crisp on dark and light modes (reusing `--orbit-*` tokens only).
   - Keep scrollbars clean and ensure no light/white button backgrounds.
4. **`frontend/js/charts.js`** (`ui-design-architect` / `frontend-agent`):
   - Export `resizeChartPane(pane)` (or `resizeCharts()`) that runs inside `requestAnimationFrame` and calls `.resize()` + `.update('none')` on the visible Chart.js instance (`weeklyChartInstance`, `streakChartInstance`, or `timeEvoChartInstance`) so switching tabs never renders a collapsed `0px` canvas or distorted aspect ratio.
5. **`frontend/js/main.js`** (`ui-design-architect` / `frontend-agent`):
   - Track `activeChartPane` (`'rate' | 'streaks' | 'time'`, default `'rate'`; falls back to `'rate'` if `'time'` becomes unavailable when duration habits are removed/filtered).
   - Add `applyChartPaneVisibility()` called on `set-chart-pane` click and inside `renderTimeEvolutionSection()`.
   - Trigger `resizeChartPane(activeChartPane)` after switching panes so Chart.js resizes immediately after unhiding.

## Out of Scope (Deferred to I11–I12)
- Do NOT touch `backend/`, `tests/`, or `mobile/`.
- Do NOT expand color/icon palette (`I11`) or change Pomodoro timer logic (`I12`).

## Verification Gates
- `node --check` on every modified JS file (`matrix.js`, `charts.js`, `main.js`).
- `bash .gemini/hooks/verify-iteration.sh` (exit `0`, checkpoints + static parity + pytest + design audit).
- Independent `critic-agent` adversarial review of `git diff` (sticky column math, `patchMatrixInPlace` parity, Chart.js resize flow, desktop `lg:` preservation).
