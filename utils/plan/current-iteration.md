# Current Iteration Contract — I33.1: Critical Fix — Blank Black `Large (4×4)` Widget on iPhone 12

- **Iteration ID**: `iter-2026-12-26-34`
- **Milestone**: `I33.1` (Critical WidgetKit Memory & Error-Boundary Hotfix)
- **Role Sequence**: `planner-architect` → `ui-design-architect` → `independent-critic-verifier`
- **Root Cause**: On iPhone 12 (3× Retina scale), `drawBackgroundImage` currently creates a `680×720` `DrawContext` with `respectScreenScale = true` (**2040×2160 px ≈ 17.6 MB** raw RGBA bitmap for one background), and `drawMedalImage` creates uncached `DrawContext` bitmaps with `respectScreenScale = true` for up to 16 icons on `large`. Combined with `ListWidget` layout/serialization overhead, this exceeds iOS WidgetKit's ~30 MB memory cap and renders a blank black `Large (4×4)` widget. In addition, `config.widgetFamily === "extraLarge"` (and unknown families) currently fall through to `medium` instead of `large`, and render errors lack a minimal self-contained `#0f172a` fallback message.

---

## 1. Zero-Edit Boundaries & Compatibility

### Allowed Writes
- `mobile/scriptable/habit-widget.js`
- `tests/test_scriptable_widget.mjs`
- `utils/plan/current-iteration.md` *(this contract)*
- `utils/memory/iteration-state.json` *(pipeline checkpoints)*

### Zero-Edit Boundaries
- **DO NOT** edit `backend/` (`WidgetHabitItem` stays locked at 13 keys).
- **DO NOT** edit `frontend/`.
- **DO NOT** edit `tests/test_frontend_interactions.mjs`.
- **DO NOT** edit the 9 unstaged `Gemini 4 Hydrogen → Helium` harness files (`GEMINI.md`, `.agents/*`).
- Keep `mobile/scriptable/habit-widget.js` strictly **Scriptable 1.8+ / JavaScriptCore** compatible (zero `fetch(`, `toISOString(`, `window.`, `document.`, `LinearGradient`, `?.`, `??`; single top-level `const BASE_URL = ...;`; keep `const OPEN_URL_ON_TAP = false;`).

---

## 2. Exact Current State Audited (`mobile/scriptable/habit-widget.js`)

| Area | Current Behavior (Pre-Fix) | Line(s) |
|---|---|---|
| `drawBackgroundImage(status, width, height)` | `ctx.opaque = true`, `ctx.respectScreenScale = true`. Callers pass `320×320` (small default & single-habit small), `658×308` (medium), `680×720` (large). | ~369–540, ~1143, ~1255, ~1390 |
| `drawMedalImage(badge, size)` | `s = Math.max(18, Number(size) \|\| 28)` (no upper cap), `ctx.opaque = false`, `ctx.respectScreenScale = true`, no memoization cache. | ~648–718 |
| `config.widgetFamily` branching | `const family = config.widgetFamily \|\| "medium"; const isSmallWidget = family === "small"; const isLargeWidget = family === "large";` — `"extraLarge"` and unknown families fall into `!isSmall && !isLarge` (`buildMediumWidget`). | ~1581–1583 |
| Main execution error handling | `try/catch` around `buildWidget(...)` calls `buildErrorWidget(isSmallWidget, "RENDER ERROR", "Widget UI error", truncateText(rawMsg, 80))` (not a minimal self-contained `Habit Orbit — Render Error: <short message>` fallback, and doesn't guard errors thrown outside `buildWidget`). | ~1618–1642 |

---

## 3. Required Changes (`mobile/scriptable/habit-widget.js`)

### 3.1 `drawBackgroundImage` Memory Reduction
- Set `ctx.opaque = true` and `ctx.respectScreenScale = false` inside `drawBackgroundImage(status, width, height)`.
- Use compact `1x` dimensions across all widget family callers (and `createBaseWidget` fallback):
  - `small` (default list + single-habit): **`158 × 158`** (≈ 100 KB RGBA)
  - `medium`: **`338 × 158`** (≈ 214 KB RGBA)
  - `large` / `extraLarge` (and fallback): **`338 × 354`** (≈ 479 KB RGBA — ~37× smaller than `680×720 @ 3×`)
- Clamp/bound `drawBackgroundImage` dimensions cleanly so even unexpected calls cannot allocate oversized bitmaps (keep minimum valid size while matching the `1x` family constants).

### 3.2 `drawMedalImage(badge, size)` Memory Reduction + Caching
- Cap `size` to `<= 44`: `const s = Math.min(44, Math.max(18, Number(size) || 28));`
- Set `ctx.respectScreenScale = false` (keep `ctx.opaque = false` for circular transparency).
- Add a per-run memoization map (`const MEDAL_IMAGE_CACHE = {};` or `new Map()`) keyed by:
  - `(theme, tier_id, state, is_rest_today, size)`
  - Include normalized values safely (e.g., `theme || "orbit"`, `badge && badge.tier_id != null ? badge.tier_id : (badge && badge.material || "")`, `state`, `Boolean(badge && badge.is_rest_today)`, `s`) — ensure distinct materials with empty `tier_id` never collide if `tier_id` is absent, or key explicitly including `tier_id` as required.
- Return the cached `Image` on cache hits without allocating a new `DrawContext`.

### 3.3 Explicit `config.widgetFamily` Handling
- Explicitly normalize and handle `"small"`, `"medium"`, `"large"`, and `"extraLarge"`:
  - `"small"` → small layout (`158×158` background; single-habit when `widgetParameter` matches, otherwise 3-habit list)
  - `"medium"` → medium layout (`338×158` background; 2×2 cards)
  - `"large"` → large layout (`338×354` background; 2-column grid + Medal Shelf)
  - `"extraLarge"` / unknown families → fall back cleanly to the **`large`** layout (`338×354` background)

### 3.4 Top-Level `try / catch` Fallback Widget
- Wrap the bottom widget creation/execution path in a top-level `try / catch` so that if anything throws during widget creation (or rendering), it builds and sets a minimal fallback `ListWidget`:
  - Dark `#0f172a` background (`THEME.bg` / `new Color("#0f172a")`)
  - Visible minimal error text: **`Habit Orbit — Render Error: <short message>`** (using `truncateText` for `<short message>`)
  - Calls `Script.setWidget(widget)` when `config.runsInWidget` and `Script.complete()`.
- Keep existing offline fetch error / `orbit-widget-cache.json` fallback behavior intact when the network request fails.

---

## 4. Test Contract (`tests/test_scriptable_widget.mjs`)

Keep all existing tests passing (updating the old `658×308` medium assertion to `338×158`) and add assertions covering:
1. **Bounded `DrawContext` background dimensions** for all 4 families:
   - `small`: `158×158`
   - `medium`: `338×158`
   - `large`: `338×354`
   - `extraLarge`: `338×354`
2. **Background context flags**: `opaque === true` and `respectScreenScale === false` on every background `DrawContext`.
3. **Medal `DrawContext` flags, cap & memoization**:
   - `respectScreenScale === false` and `size.width <= 44` / `size.height <= 44`.
   - When multiple habits share identical `(theme, tier_id, state, is_rest_today, size)`, `DrawContext` is allocated **once** and reused from cache (verify count of medal `DrawContext` allocations < total medal image nodes rendered).
4. **Explicit `extraLarge` / unknown `widgetFamily` fallback**: both `"extraLarge"` and an unknown string (e.g., `"unknownSize"`) render the `large` layout (`338×354` background, Medal Shelf / grid cards).
5. **Top-level `try / catch` render error widget**: inject an error during widget rendering (e.g., throwing getter on `summary.habits` or `DrawContext.getImage`), assert the widget sets dark `#0f172a` background and contains text matching `Habit Orbit — Render Error:`.
6. **Static JSC safety checks** remain green.

---

## 5. Acceptance Criteria (Verifier Gate)
1. `node --input-type=module --check < mobile/scriptable/habit-widget.js` exits `0`.
2. `node tests/test_scriptable_widget.mjs` exits `0` with all tests passing.
3. `.venv/bin/pytest -v` passes with zero regressions.
4. `git status` / `git diff` confirm zero edits to `backend/`, `frontend/`, `tests/test_frontend_interactions.mjs`, and the 9 unstaged `Gemini 4 Hydrogen → Helium` harness files.
