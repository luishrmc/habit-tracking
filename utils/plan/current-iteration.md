# Iteration Plan: `iter-2026-12-24-13` (M6 / I13 — Graph Tabs Fix + Phone-Native Week/Month Check-In)

## Root Causes Diagnosed (Live iPhone 12 Post-I12 `f98fb3d`)
1. **Bug 1 (`Rate | Streaks | Time` graph tabs not switching properly):**
   - `applyChartPaneVisibility()` toggled Tailwind CDN utility classes (`hidden`, `flex`, `lg:flex`, `lg:block`) dynamically. Under Tailwind Play CDN (`MutationObserver` JIT), dynamic `flex`/`hidden` class order can race or override each other (`display: flex` overriding `display: none` or lagging a frame), AND `streakChartInstance` / `timeEvoChartInstance` are created while their pane is `display: none` (`0×0` px), so a single `requestAnimationFrame` resize can fire before layout settles.
   - **Fix:** Replace dynamic Tailwind `hidden`/`flex`/`lg:flex` toggling with deterministic static CSS rules in `frontend/styles.css` keyed on `[data-chart-pane]` + `data-visible="true|false"` + `data-has-data="true|false"` (zero Tailwind CDN race!). In `main.js`, update `data-visible` / `data-has-data` / `aria-selected` / `.is-active`, and in `charts.js` run a double-`requestAnimationFrame` resize (re-rendering cleanly if canvas width/height was `0`).
2. **Bug 2 (Habit & Category column scrolled off-screen on iOS Safari + Month view unusable on phone):**
   - The matrix `<section>` had `overflow-hidden` AND `<table>` used `border-collapse: collapse` without `-webkit-sticky`. On **iOS Safari (WebKit)**, `position: sticky; left: 0` on `<th>`/`<td>` inside `border-collapse: collapse` tables fails to stick during horizontal scroll.
   - **Fix (Desktop/Tablet table):** Change matrix table to `border-collapse: separate; border-spacing: 0`, remove `overflow-hidden` from the matrix `<section>` (use rounded corners cleanly on the header/table wrapper instead), add `position: -webkit-sticky; position: sticky` on `.orbit-sticky-header`/`.orbit-sticky-col`, and keep `border-bottom` row dividers cleanly.
   - **Fix (Phone-native `<md` layout, zero horizontal scrolling):** Add `#habitMobileCards` (`md:hidden`) rendered alongside the desktop table (`hidden md:block`):
     - **Week view (phone):** Compact card per habit with emoji, name, category chip, `Limit`/`Focus` pill, streak pill (`🔥 Nd`), goal progress bar, and always-visible Edit/Archive buttons on top — plus a single **non-scrolling 7-column row of thumb-friendly day pills (`M T W T F S S`)** directly underneath (with day number, solid accent + check when done, today ring, disabled future days, exact same `data-action="toggle-date"` optimistic toggle + rollback + duration cell parity).
     - **Month view (phone):** Same compact card header on top, followed by a **compact 7-column Monday-aligned calendar grid** of the month's days (zero horizontal overflow at ~390px, crisp tap targets, today ring, future days dimmed).
     - Keep `patchMatrixInPlace` updating **both** desktop table rows (`#habitMatrixBody tr[data-habit-id]`) AND mobile cards (`#habitMobileCards [data-mobile-habit-id]`) in place so optimistic toggles and 10s background refreshes stay 100% instant and synchronized!

## Scoped Changes (`ui-design-architect`)
1. **`frontend/styles.css`** — Deterministic `[data-chart-pane]` visibility rules (mobile vs `@media (min-width: 1024px)`), `-webkit-sticky` + opaque backgrounds on sticky table cells, border-separate row border handling.
2. **`frontend/index.html`** — Add `data-chart-pane="rate|streaks|time"` + `data-visible` / `data-has-data` attributes on `#rateChartPane`, `#streaksChartPane`, `#timeEvolutionPane` (remove conflicting `hidden`/`lg:flex`/`lg:block` toggle classes on panes; keep `flex flex-col justify-between` on rate/streaks cards); wrap `#matrixScrollContainer` in `hidden md:block`, add `<div id="habitMobileCards" class="md:hidden divide-y divide-slate-200/60 dark:divide-slate-800/70"></div>`, remove `overflow-hidden` on matrix `<section>`, switch table to `border-separate border-spacing-0`.
3. **`frontend/js/ui/matrix.js`** — Render `#habitMobileCards` (Week 7-pill row & Month 7-column aligned calendar grid) with full parity (`positive`, `limit`, `focus_timer`, Edit/Archive, optimistic `data-action="toggle-date"`, `touch-manipulation`, zero `isLimit && beforeCreated` / non-future `cursor-not-allowed` / `data-lucide="x"`). Patch mobile cards in place inside `patchMatrixInPlace()`. Hide `#habitMobileCards` cleanly when `habits.length === 0`.
4. **`frontend/js/charts.js`** — Double-`requestAnimationFrame` in `resizeChartPane(pane)` with non-zero canvas check so charts always render crisp on every tab switch.
5. **`frontend/js/main.js`** — Simplify `applyChartPaneVisibility()` to set `dataset.visible` and `dataset.hasData` deterministically (no dynamic Tailwind `hidden`/`flex` class swapping!), update tab `aria-selected`/`data-active`/`.is-active`, and call `resizeChartPane(activeChartPane)`. Note: also remove the `if (activeChartPane !== nextPane)` edge case? Keeping it ensures clicking active tab still stays crisp, or allow calling `applyChartPaneVisibility()` even on re-tap so resize can recover if ever needed.

## Out of Scope
- Zero `backend/`, `tests/`, or `mobile/` edits required.

## Verification Gates
- `node --check frontend/js/ui/matrix.js && node --check frontend/js/charts.js && node --check frontend/js/main.js`
- Inline Node DOM-mock smoke test verifying:
  - Clicking `Rate → Streaks → Rate → Time` updates `dataset.visible`, `aria-selected`, `.is-active`, and invokes `resizeChartPane()`.
  - `renderMatrix()` populates `#habitMobileCards` for both Week (7 day pills per card) and Month (Monday-aligned 7-column calendar grid, zero missing/extra days), handles positive/limit/focus_timer, and clears on empty list.
- `bash .gemini/hooks/verify-iteration.sh` (exit `0`).
- `docker compose up -d --build` + `curl -sI https://g15.tail41ba90.ts.net:8000/`.
- Independent `critic-agent` adversarial review before committing.
