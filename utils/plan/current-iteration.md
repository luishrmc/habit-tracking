# Current Iteration Contract — I33.2: Crisp 2× Retina Rendering, LoL-Style Ranked Medal Crests & Scalable Habit Grid

- **Iteration ID**: `iter-2026-12-26-35`
- **Milestone**: `I33.2` (2× Retina Clarity, Ranked Crest Badges & Overflow-Safe Scaling)
- **Role Sequence**: `planner-architect` → `ui-design-architect` → `independent-critic-verifier`
- **Context**: `I33.1` eliminated WidgetKit memory blowouts by switching to `1×` bounded `DrawContext` bitmaps (`respectScreenScale = false`) and memoizing medals. However, `1×` bitmaps appear soft on iPhone 12's `3×` screen, vector-only medal emblems lose the habit's recognizable emoji, and Large (`4×4`) hard-slices `12` fixed `36pt` cards which can clip when combined with the header, progress bar, and Medal Shelf. `I33.2` upgrades to crisp `2×` Retina bitmaps (still ~1.9 MB max — far under 30 MB), replaces circular emblems with LoL-style beveled ranked crests framing the habit's real emoji, and adds adaptive density + prioritization + `+N more` overflow chips for 1–12+ habits.

---

## 1. Zero-Edit Boundaries & Compatibility

### Allowed Writes
- `mobile/scriptable/habit-widget.js`
- `tests/test_scriptable_widget.mjs`
- `utils/plan/current-iteration.md` *(this contract)*
- `utils/memory/iteration-state.json` *(pipeline checkpoints)*

### Zero-Edit Boundaries
- **DO NOT** edit `backend/` (`WidgetHabitItem` contract remains unchanged).
- **DO NOT** edit `frontend/`.
- **DO NOT** edit `tests/test_frontend_interactions.mjs`.
- **DO NOT** edit the 9 unstaged `Gemini 4 Hydrogen → Helium` harness files (`GEMINI.md`, `.agents/*`).
- Keep `mobile/scriptable/habit-widget.js` strictly **Scriptable 1.8+ / JavaScriptCore** compatible:
  - Zero banned tokens: `fetch(`, `toISOString(`, `window.`, `document.`, `LinearGradient`, `?.`, `??`.
  - Single top-level `const BASE_URL = ...;`.
  - Keep `const OPEN_URL_ON_TAP = false;`.

---

## 2. Exact Current State Audited (`mobile/scriptable/habit-widget.js`)

| Function | Current Behavior (Post-I33.1) |
|---|---|
| `drawBackgroundImage(status, width, height)` | `ctx.opaque = true`, `ctx.respectScreenScale = false`, clamped to `338×354`; callers pass `158×158` (small), `338×158` (medium), `338×354` (large/extraLarge). `scale = Math.max(0.45, Math.min(1, Math.min(w, h) / 320))`. |
| `drawMedalImage(badge, size)` | Clamped to `[12, 44]`, `ctx.opaque = false`, `ctx.respectScreenScale = false`. Draws circular rim + vector theme emblem (`drawMedalEmblem`). Memoized in `MEDAL_IMAGE_CACHE` keyed by `(theme, tier_id/material, state, is_rest_today, safeSize)`. |
| `addHabitGridCard(parent, habit, cardWidth, cardHeight, badge)` | Large 2-col card (`146×36`), `drawMedalImage(medalBadge, 18)` at `18×18pt`, name + cue pill + progress subline. |
| `addMediumHabitCard(parent, habit, badge, cardWidth, cardHeight)` | Medium 2-col card (`148×40`), `drawMedalImage(medalBadge, 22)` at `22×22pt`, name + cue pill + progress subline. |
| `buildSingleHabitSmallWidget(...)` | `158×158` bg, `drawMedalImage(medalBadge, 28)` at `28×28pt` top-right, separate hero `habit.emoji` next to name, status pill, progress subline, streak line, footer timestamp. |
| `buildMediumWidget(...)` | `338×158` bg, slices `habits.slice(0, 4)` without prioritization or `+N more` overflow counter. |
| `buildWidget(...)` (Large path) | `338×354` bg, hard-slices `habits.slice(0, 12)` at fixed `cardHeight = 36`, `spacing = 6`, no prioritization and no `+N more in Orbit` overflow chip. |
| `resolveWidgetFamily` & bottom `try/catch` | `small`/`medium`/`large`/`extraLarge` → `large` (unknown → `large`); top-level `try/catch` returns `buildRenderErrorFallbackWidget(err)` on `#0f172a`. |

---

## 3. Required Changes (`mobile/scriptable/habit-widget.js`)

### 3.1 `2×` Retina Canvases (`respectScreenScale = false`)
- **`drawBackgroundImage(status, width, height)`**:
  - Keep `ctx.opaque = true` and `ctx.respectScreenScale = false`.
  - Update dimension clamp to `2×` bounds: max `676×708` (min `100×100`).
  - Update all callers to `2×` dimensions:
    - `small` (default list + single-habit): **`316 × 316`** (~400 KB RGBA)
    - `medium`: **`676 × 316`** (~854 KB RGBA)
    - `large` / `extraLarge` (and `createBaseWidget` fallback): **`676 × 708`** (~1.9 MB RGBA — far below WidgetKit's ~30 MB cap)
  - Scale glow radii, corner radius, border inset, and crack/rim stroke widths proportionally to `2×` (keeping visual weight identical to `1×`, just twice as crisp).
- **`drawMedalImage(badge, size, fallbackEmoji)`**:
  - Render on a crisp `2×` pixel canvas up to **`88 × 88`** (e.g., `pixelSize = Math.max(24, Math.min(88, Math.round((Number(size) || 44) * 2)))` or direct pixel arg clamped `<= 88`), with `ctx.opaque = false` and `ctx.respectScreenScale = false`.
  - Display in widget UI at balanced sizes (e.g., `30–40pt` for featured/small crests, compact scaled `imageSize` for grid cards if tighter rows require it).
  - Memoize in `MEDAL_IMAGE_CACHE` keyed by:
    - `(emoji, tier_id, state, is_rest_today, pixelSize)`
    - Fall back to `material` when `tier_id` is empty/missing so distinct tiers never collide.

### 3.2 LoL-Style Ranked Crest + Real App Emoji
- **Center emoji**: Draw the habit's real emoji (`(badge && badge.emoji) || (fallbackEmoji) || "⭐"`) centered in the inner plate via `ctx.drawTextInRect(...)` (with `ctx.setFont(Font.systemFont(...))` and `ctx.setTextAlignedCenter()`).
- **Outer beveled crest polygon**: Replace the flat circle with a beveled hexagon / pointed shield crest built from `DrawContext` `Path` polygons, featuring a dark inner plate and metallic rim highlight facets.
- **4 tier-escalating flair brackets covering all 8 tiers** (map both `tier_id` and `material` aliases cleanly):
  1. **`spark` (Iron) / `seed` (Bronze)**: clean hex rim + top notch.
  2. **`momentum` (Copper) / `groove` (Silver)**: double-beveled crest + small side corner flanges.
  3. **`automatic` (Gold) / `cemented` (Platinum)**: ornate winged side accents + inner radiance ring.
  4. **`anchored` (Obsidian) / `permanent` (Diamond)**: full winged crest + top crown/gem spike + crisp highlight facets.
- **Status overlays**:
  - **`cracked`**: razor-sharp hairline fracture across the bezel + muted inner plate.
  - **`lost`**: desaturated grey cracked stone bezel + dimmed center emoji.
  - **`is_rest_today` / `Rest`**: cool-blue frosted bezel aura + **zero cracks**.

### 3.3 Graceful Habit-Count Scaling (1 to 12+ Habits)
- Add a deterministic prioritization helper (`prioritizeHabitsForWidget(habits, featuredBadges)`) that orders **incomplete / cracking / lost** habits ahead of **completed / rest** habits while preserving relative order inside each group.
- **Large (`4×4`)**:
  - Adaptive compact row spacing:
    - **1–6 habits**: breathe generously with full status pill + next-medal progress cue.
    - **7–10+ habits**: tighten card height/spacing smoothly, displaying up to **8–10** crisp cards (never clipping against the footer/Medal Shelf).
  - When `habits.length > visibleHabits.length`, render a compact **`+N more in Orbit`** footer chip.
- **Medium (`4×2`)**:
  - Display up to **4** prioritized habits in a `2×2` grid.
  - When `habits.length > 4`, render a tiny **`+N more`** counter in the header or footer.
- **Small (`2×2`)**:
  - Single-habit view displays a large crisp LoL-style medal crest + real emoji (pass `habit.emoji` into `drawMedalImage`), urgent status cue pill, and next-tier progress subline.

### 3.4 Safety Guards (Keep Intact)
- `resolveWidgetFamily`: explicitly handles `"small"`, `"medium"`, `"large"`, `"extraLarge"` → `"large"` (unknown → `"large"`).
- Top-level `try/catch` around widget creation renders `buildRenderErrorFallbackWidget(err)` on `#0f172a` with `Habit Orbit — Render Error: <short message>`.
- Zero banned JSC tokens; single top-level `BASE_URL`; `OPEN_URL_ON_TAP = false`.

---

## 4. Test Contract (`tests/test_scriptable_widget.mjs`)

1. **`2×` background canvas dimensions**:
   - `small`: `316×316`
   - `medium`: `676×316`
   - `large`: `676×708`
   - `extraLarge`: `676×708`
   - Every background `DrawContext` sets `opaque === true` and `respectScreenScale === false`.
2. **Medal `2×` canvas, cap & memoization**:
   - `respectScreenScale === false`, `opaque === false`, and `size.width <= 88` / `size.height <= 88`.
   - Repeated calls with identical `(emoji, tier_id, state, is_rest_today, pixelSize)` reuse the cached image from `MEDAL_IMAGE_CACHE` without allocating a new `DrawContext`.
   - Distinct emojis with the same `(tier_id, state, is_rest_today, pixelSize)` do **not** collide in the cache.
3. **Real emoji via `drawTextInRect`**:
   - Mock `DrawContext` records `drawTextInRect` calls; verify habit's real emoji is drawn, and `"⭐"` is used as fallback when emoji is missing.
4. **All 8 tier crest styles + status overlays**:
   - Exercise `spark`/`iron`, `seed`/`bronze`, `momentum`/`copper`, `groove`/`silver`, `automatic`/`gold`, `cemented`/`platinum`, `anchored`/`obsidian`, `permanent`/`diamond`.
   - Exercise `cracked`, `lost`, and `is_rest_today` / `Rest` (verifying cool-blue frosted aura and no crack strokes on Rest).
5. **Overflow scaling & prioritization (10–14 habits)**:
   - Medium (`4×2`) with 10–14 habits renders 4 prioritized cards (incomplete/cracking/lost before completed/rest) and a `+N more` counter.
   - Large (`4×4`) with 10–14 habits renders 8–10 crisp cards without overflow and a `+N more in Orbit` footer chip.
   - Small (`2×2`) single-habit renders the large crisp crest with the habit's emoji, status cue, and next-tier progress.
6. **`resolveWidgetFamily` & top-level `try/catch` fallback**:
   - `"extraLarge"` and unknown families route to `large` (`676×708` background).
   - Injected render error produces `#0f172a` fallback widget containing `Habit Orbit — Render Error:`.
7. **Static JSC safety checks**: zero banned tokens, single `BASE_URL`, `OPEN_URL_ON_TAP = false`.

---

## 5. Acceptance Criteria (Verifier Gate)
1. `node --input-type=module --check < mobile/scriptable/habit-widget.js` exits `0`.
2. `node tests/test_scriptable_widget.mjs` exits `0` with all tests passing.
3. `.venv/bin/pytest -v` passes with zero regressions.
4. `git status` / `git diff` confirm zero edits to `backend/`, `frontend/`, `tests/test_frontend_interactions.mjs`, and the 9 unstaged `Gemini 4 Hydrogen → Helium` harness files.
