# Iteration Plan: `iter-2026-12-24-09` (M6 / I9 — Compact 2×2 KPI Grid + Mobile Copy Cleanup)

## Goal
Rework the top main statistics block into a compact **2-column (2×2) grid** on iPhone 12 (~390px) to cut vertical scroll height while keeping numbers, rings/icons, and captions crisp, and tighten cramped/desktop-only copy across `frontend/index.html`, `frontend/js/ui/kpis.js`, `frontend/js/ui/modal.js`, `frontend/js/charts.js`, and `frontend/js/pomodoro.js`. Desktop layout stays intact via responsive breakpoints (`sm:`, `lg:`).

## Scoped Changes (`ui-design-architect` / `frontend-agent`)
1. **`frontend/index.html`**:
   - KPI `<section>`: change `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4` to `grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4`.
   - Compact card padding/spacing on mobile (`p-3 sm:p-5`, `min-w-0` on text containers, `gap-2` between text and visual).
   - Responsive KPI typography: label `text-[10px] sm:text-xs`, metric `text-xl sm:text-3xl whitespace-nowrap`, badge `text-[11px] sm:text-xs`, caption `text-[11px] sm:text-xs truncate`.
   - Responsive ring/icon badges: ring container `w-10 h-10 sm:w-14 sm:h-14 shrink-0` (inner check icon `w-4 h-4 sm:w-5 sm:h-5`); icon containers `w-9 h-9 sm:w-12 sm:h-12 shrink-0` (icons `w-4 h-4 sm:w-6 sm:h-6`).
   - Quick Actions Bar buttons: keep compact padding (`px-2.5 sm:px-3`) and tighten labels (`Check All`, `Archived`, `Export`) with `title` attributes preserving full meaning so all 3 fit cleanly on one row at ~390px.
   - Tighten mobile-unfriendly / desktop-only copy:
     - KPI labels & captions: `Today's Goals` → `Today`, `Daily check-in progress` → `Check-ins`, `Weekly Rate` → `Week Rate`, `Selected week efficiency` → `Week completion`, `Hottest Streak` → `Active Streak`, `Start logging today` → `Log to start`, `All-Time Record` → `All-Time Best`, `Personal best streak` → `Best streak`.
     - Matrix subtitle: `Click any day cell to log or unlog your daily goal completion.` → `Tap a day to log or undo.`
     - Chart headers/subtitles: `Weekly Completion Rate Chart` → `Weekly Rate`, `0 Perfect Days` → `0 perfect`, `Daily percentage of completed habits across Monday – Sunday` → `Daily completion · Mon–Sun`, `Streak Momentum Chart` → `Streak Momentum`, `Current active consecutive days vs. all-time personal best` → `Active streak vs. all-time best`, `Daily tracked time vs. configured daily budget or focus target` → `Daily time vs. target`.
     - Modal copy: `Create New Daily Habit` → `New Habit`, `Daily Goal (Check-in)` → `Daily Goal`, `Focus Timer (Pomodoro)` → `Focus Timer`, `Time Limit (Chrome Tracker)` → `Time Limit`.
   - Preserve all IDs, `data-action` attributes, `autocomplete="off"`, `.orbit-select`, `--orbit-*` tokens, and desktop `sm:`/`lg:` layout balance.
2. **`frontend/js/ui/kpis.js`**:
   - Match tightened copy: `Month Rate` / `Week Rate` and `Month completion` / `Week completion`.
   - Compact `statTodayStatus`: `${stats.today_pct}%` on narrow displays (or `${stats.today_pct}% done` — check width so it never wraps awkwardly inside a 2-col card; `${stats.today_pct}%` is crisp everywhere!).
   - Keep `statActiveStreak` / `statBestStreak` using short `d` suffix or `days`? Keep `${n}d` on narrow or `${n} ${n === 1 ? 'day' : 'days'}` with `whitespace-nowrap` (at `text-xl` inside ~170px card width, `12 days` fits comfortably with zero wrap!).
3. **`frontend/js/ui/modal.js`**:
   - Tighten `Edit Daily Habit` → `Edit Habit`, `Create New Daily Habit` → `New Habit`.
4. **`frontend/js/charts.js`**:
   - Match tightened titles/subtitles (`Monthly Rate` / `Weekly Rate`, `Daily completion · Selected month` / `Daily completion · Mon–Sun`, `${n} perfect`, `Avg: ${n}%`).
5. **`frontend/js/pomodoro.js`**:
   - Replace `Click Start Break` / `Click Start Focus` notification text with `Tap Start Break` / `Tap Start Focus`.

## Out of Scope (Deferred to I10–I12)
- Do NOT touch `backend/`, `tests/`, or `mobile/`.
- Do NOT refactor matrix layout/scroll (`I10`) or convert charts into tabbed panes (`I10`).
- Do NOT expand color/icon palette (`I11`) or change Pomodoro timer logic (`I12`).

## Verification Gates
- `node --check` on every modified JS file (`kpis.js`, `modal.js`, `charts.js`, `pomodoro.js`).
- `bash .gemini/hooks/verify-iteration.sh` (exit `0`, checkpoints + static parity + pytest + design audit).
- Independent `critic-agent` adversarial review of `git diff` at ~390px mobile mental-model / CSS class audit.
