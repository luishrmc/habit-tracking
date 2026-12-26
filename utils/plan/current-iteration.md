# Current Iteration Contract — M11.3 (I33): Add iOS Medium Widget Support + Per-Habit Status Cards & Medal Progress

- **Iteration ID**: `iter-2026-12-26-33`
- **Milestone**: `M11.3 (I33)`
- **Role Sequence**: `planner-architect` → `ui-design-architect` → `independent-critic-verifier`
- **Primary Goal**: Make the iOS **Medium** widget (`config.widgetFamily === "medium"`) a first-class 2-column visual card layout tailored for Home Screens with app rows below; introduce a shared `getHabitCardTheme(habit, badge)` helper that styles individual habit cards by status across **Medium** and **Large**; upgrade **Large** cards with mini themed medal/progress cues; and sharpen the **Small** single-habit widget with urgent status cues and next-medal progress—while keeping `backend/`, `frontend/`, and `tests/test_frontend_interactions.mjs` untouched.

---

## 1. Zero-Edit Boundaries & Compatibility

### Allowed Writes
- `mobile/scriptable/habit-widget.js`
- `mobile/scriptable/README.md`
- `tests/test_scriptable_widget.mjs`
- `utils/plan/STATUS.md`, `utils/plan/milestones.md`, `utils/memory/INDEX.md` *(docs sync at end of iteration)*
- `utils/memory/iteration-state.json` *(pipeline checkpoints)*

### Zero-Edit Boundaries
- **DO NOT** edit `backend/` (`WidgetHabitItem` remains locked at **13 top-level keys**; `GET /api/widget/summary` already supplies `visual_state` and `featured_badges`).
- **DO NOT** edit `frontend/`.
- **DO NOT** edit `tests/test_frontend_interactions.mjs`.
- **DO NOT** edit the 9 unstaged `Gemini 4 Hydrogen → Helium` harness files (`GEMINI.md`, `.agents/*`).
- Keep `mobile/scriptable/habit-widget.js` strictly **Scriptable 1.8+ / JavaScriptCore** compatible:
  - Zero `fetch(`, `toISOString(`, `window.`, `document.`, `LinearGradient`, optional chaining (`?.`), or nullish coalescing (`??`).
  - Single top-level `const BASE_URL = ...;`.
  - Keep `const OPEN_URL_ON_TAP = false;`, `orbit-widget-cache.json` offline snapshot fallback, and `refreshAfterDate` 5-minute throttling.

---

## 2. Shared Helper Contract (`getHabitCardTheme` + Progress Formatting)

### `getHabitCardTheme(habit, badge)`
Create a single pure helper used by **both Medium and Large** habit cards (and status cue derivation on Small) to classify each individual habit into one of 5 card themes:

| Key | Condition (priority order) | Card Surface / Border Tint | Status Cue | Text / Accent Color |
|---|---|---|---|---|
| `rest` | `Boolean(badge && badge.is_rest_today)` OR `String((habit && (habit.display_badge || habit.book_range_label)) || "").trim().toLowerCase() === "rest"` | Cool-blue surface tint + cool-blue border (`#38bdf8`) | `REST` | `#38bdf8` (`THEME.sky`) |
| `done` | `Boolean(habit && habit.completed_today)` | Emerald tint + emerald border (`#10b981`) | `DONE` | `#34d399` / `#10b981` (`THEME.emerald`) |
| `lost` | `String((badge && badge.state) || "").toLowerCase() === "lost"` | Faded charcoal surface + muted slate/rose border (`#475569`) | `LOST` | `#94a3b8` (`THEME.muted`) |
| `cracked` | `String((badge && badge.state) || "").toLowerCase() === "cracked"` | Dark warm-slate tint + rose-amber border (`#fb7185` / `#f59e0b`) | `CRACK` | `#fb7185` (`THEME.danger`) |
| `urgent` | Fallback: incomplete today (neither rest, done, lost, nor cracked) | Dark surface + amber border (`#f59e0b`) | `TODAY` | `#fbbf24` (`THEME.amber`) |

Return object shape (minimum):
`{ key, bgColor, borderColor, borderWidth, cueText, cueColor, nameColor, medalAlpha }`

### `formatMedalProgressSubline(badge, habit)`
Builds a compact motivational sub-line for Medium cards, Large card hints, and Small single-habit widget. Reuse/extend the existing `formatMedalLabel(badge)` conventions (do not break existing `Cracked` / `Lost` / `Rest` labels):
- If `rest`: `"Rest · protected"` (or `"Rest"`)
- If `state === "lost"`: `comeback > 0 ? "Comeback " + comeback + "/3" : "Lost · restart"`
- If `state === "cracked"` and `comeback > 0`: `"Comeback " + comeback + "/3"`
- If `next_threshold` is positive and `current_value < next_threshold`:
  - Include unit (`"d"` when `unit !== "completions"`, `""` otherwise) and optional `next_tier_label` (e.g. `"2/3d -> Spark"` or `"14/30d -> Gold"` when `next_tier_label` is present; `"2/3d"` otherwise).
- Otherwise fall back to earned/hardest tier badge (`tier_label` + value if daily, or `material`, or `habit.display_badge`).

*(Note: optional `next_tier_label` / `best_tier_label` may be absent on minimal/legacy payloads — handle safely without throwing.)*

### `selectHighlightBadge(featuredBadges)`
For the slim Medium footer (and optional summary highlight):
1. Prefer the **closest upcoming medal** (active/cracked badge with finite `next_threshold > current_value`, maximizing `current_value / next_threshold` or minimizing remaining steps).
2. Otherwise fall back to the **highest earned medal** (preferring higher material rank: `diamond > obsidian > platinum > gold > silver > copper > bronze > iron`, then `current_value`).
3. Return `null` when `featuredBadges` is empty.

---

## 3. First-Class `medium` Widget (`config.widgetFamily === "medium"`)

Extract a dedicated `buildMediumWidget(safeData, cacheMeta, visualState, featuredBadges)` called from `buildWidget(...)` when `!isSmall && !isLarge`.

1. **Canvas Ratio**: Call `drawBackgroundImage(visualStatus, 658, 308)` (replacing `680 x 320` for Medium so the horizontal card canvas matches iOS Medium proportions cleanly).
2. **Compact Single-Row Header**:
   - Left: `Orbit` bold brand label (`13pt`).
   - Next / right-aligned: compact urgent status pill derived from `visual_state.headline` (or concise status fallback such as `todayCompleted + "/" + todayTotal` when `visual_state` is null/empty) tinted with `VISUAL_STATUS_COLORS[visualStatus]`.
   - Right: crisp `completed/total` KPI (`todayCompleted + "/" + todayTotal`).
3. **2-Column Per-Habit Visual Cards (up to 4 habits)**:
   - Render `habits.slice(0, 4)` in a 2×2 grid (`pairRow` stacks with `spacing = 8`, row `spacing = 6`, card width `~146–150`, compact height so header + 2 rows + slim footer fit comfortably in iOS Medium).
   - For each card:
     - Style `backgroundColor`, `borderColor`, and `borderWidth` via `getHabitCardTheme(habit, badge)`.
     - Left: themed `DrawContext` medal icon (`drawMedalImage(medalBadge, 22)` — matched via `findBadgeForHabit(featuredBadges, habit)` or `{ habit_id: habit.id, theme: "orbit", material: null, state: "active" }`).
     - Center/right: habit name (truncated cleanly, 1 line) + compact status cue chip/label (`DONE`, `TODAY`, `CRACK`, `LOST`, `REST`).
     - Sub-line: `formatMedalProgressSubline(badge, habit)` (e.g., `2/3d -> Spark`, `Comeback 2/3`, or earned tier/display badge).
   - Use an empty spacer placeholder stack when row 2 has an odd number of habits (1 or 3 habits).
   - If `habits.length === 0`, show `"No active habits yet"`.
4. **Slim Single-Line Footer**:
   - Left: highlight from `selectHighlightBadge(featuredBadges)` (e.g., closest next medal progress or highest earned tier), or fall back to `top_streak` / `"Start a streak today"` when no badges are present.
   - Right: existing live/cached timestamp (`Updated HH:MM` or amber `Cached · HH:MM`).

---

## 4. Upgraded `large` Widget (`isLarge`)

Keep the existing Large layout structure (header, `visual_state.headline` pill, progress bar, up to 12 habits in 2-column grid, Medal Shelf footer up to 4 badges, timestamp footer) and upgrade `addHabitGridCard(parent, habit, cardWidth, cardHeight, badge)`:
- Apply `getHabitCardTheme(habit, badge)` so every card reflects its individual status (`done`, `urgent`, `cracked`, `lost`, `rest`) with matching border/surface tint and status cue (`DONE` / `TODAY` / `CRACK` / `LOST` / `REST`).
- Render a mini themed medal icon (`drawMedalImage(medalBadge, 18)`) inside each card alongside the habit name, plus a concise progress/tier/streak sub-line (`formatMedalProgressSubline(badge, habit)` or `display_badge` / streak fallback).
- Preserve the **Medal Shelf footer** capped at **4** badges (`featuredBadges.slice(0, 4)`), highlighting highest earned / closest upcoming medals cleanly (keep existing `formatMedalLabel` behavior so `2/3`, `Lost 2/3`, `Rest` remain crisp and unambiguous).

---

## 5. Crisp `small` Single-Habit Widget (`isSmall && targetHabit`)

Preserve ID and case-insensitive name lookup (`findTargetHabit(habits, widgetParam)`), top-right `DrawContext` medal (`28x28` with `habit_id` match and `orbit` fallback), and compact timestamp footer. Upgrade status cue and sub-line:
- Derive status via `getHabitCardTheme(habit, matchedBadge)`.
- Map the header status pill text to the crisp urgent cue set:
  - `done` → `DONE` (emerald)
  - `urgent` → `TODAY` (amber)
  - `cracked` → `CRACKING` (rose)
  - `lost` → `LOST` (muted slate)
  - `rest` → `REST` (sky blue)
- Render a compact **next-medal progress line** using `formatMedalProgressSubline(matchedBadge, habit)` when badge progress/tier exists (fallback gracefully to existing streak/display badge text on legacy payloads without `featured_badges`).
- Preserve the `small` default list view (3 habits) for when `widgetParameter` is blank or unmatched.

---

## 6. Documentation (`mobile/scriptable/README.md`)

- Update **Add to Home Screen** and **Features** sections to clearly document all 3 widget families:
  - **Small** (3 habits, or 1 focused habit via `Parameter` with `DONE` / `TODAY` / `CRACKING` / `LOST` / `REST` cue + next-medal progress)
  - **Medium** (**recommended for Home Screen with app rows below** — 2×2 visual status cards for up to 4 habits, themed medals, urgent header pill, slim highlight footer)
  - **Large** (up to 12 habits in per-habit status-themed 2-column cards with mini medals + Medal Shelf footer up to 4 badges)
- Keep `BASE_URL` single-line Raspberry Pi migration instructions, Shortcuts automation docs, and legacy cache safety notes intact.

---

## 7. Verification & Test Plan (`tests/test_scriptable_widget.mjs`)

Extend `tests/test_scriptable_widget.mjs` (keep all existing tests green) with coverage for:
1. **All 3 widget families (`small`, `medium`, `large`)** across all **5 `visual_state.status` values** (`thriving`, `at_risk`, `cracking`, `broken`, `shielded`) — zero console errors, `Script.complete()` called, `backgroundImage` assigned.
2. **Medium canvas dimensions**: assert `medium` draws `backgroundImage` at `658 x 308`.
3. **Medium 4-habit cap + 2-column cards + header pill + slim footer**: pass >4 habits and verify at most 4 render, `visual_state.headline` pill renders, and slim footer renders closest next medal / highest earned badge.
4. **Per-habit card status styling differentiation** (`done`, `urgent`, `cracked`, `lost`, `rest`) on **Medium** and **Large**: verify distinct `borderColor` / `cueText` (`DONE`, `TODAY`, `CRACK`, `LOST`, `REST`) via the mock `WidgetNode` stack capture (capture `backgroundColor`, `borderColor`, `borderWidth` on `addStack()`).
5. **Next-medal progress formatting**: verify strings like `2/3d -> Spark`, `Comeback 2/3`, earned tier fallback, and `Rest`.
6. **Small single-habit urgent status cues**: verify `DONE`, `TODAY`, `CRACKING`, `LOST`, `REST` and next-medal progress line.
7. **Legacy cache safety**: missing or `null` `visual_state` / `featured_badges` renders cleanly on `small`, `medium`, and `large` with cached timestamp.
8. **Static JSC safety checks** remain passing (no `fetch(`, `toISOString(`, `window.`, `document.`, `LinearGradient`, `?.`, `??`, single `const BASE_URL =`, `OPEN_URL_ON_TAP = false`).

---

## 8. Acceptance Criteria (Verifier Gate)
1. `node --input-type=module --check < mobile/scriptable/habit-widget.js` exits `0`.
2. `node tests/test_scriptable_widget.mjs` exits `0` with all tests passing.
3. `.venv/bin/pytest -v` passes with zero regressions.
4. `git status` / `git diff` confirm zero edits to `backend/`, `frontend/`, `tests/test_frontend_interactions.mjs`, and the 9 unstaged `Gemini 4 Hydrogen → Helium` harness files.
5. `WidgetHabitItem` remains 13 keys.
