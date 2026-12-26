# Current Iteration Contract — M11.2 (I32): Dynamic `DrawContext` Scriptable Widget Themes, Cracks & Themed Medals

- **Iteration ID**: `iter-2026-12-26-32`
- **Milestone**: `M11.2 (I32)`
- **Role Sequence**: `planner-architect` → `ui-design-architect` (or widget implementer) → `independent-critic-verifier`
- **Primary Goal**: Upgrade `mobile/scriptable/habit-widget.js` to render dynamic `DrawContext` visual-state backgrounds, themed vector medals (`drawMedalImage`), a Large widget headline pill + Medal Shelf footer, and a Small single-habit top-right medal—consuming the live `GET /api/widget/summary` fields from M11.1 (`I31`) with full offline/legacy payload safety.

---

## 1. Scope & Non-Negotiable Exclusions

### Allowed Writes
- `mobile/scriptable/habit-widget.js`
- `mobile/scriptable/README.md`
- `tests/test_scriptable_widget.mjs` *(new lightweight Node mock test)*
- `utils/plan/STATUS.md`, `utils/plan/milestones.md`, `utils/memory/INDEX.md` *(docs sync at end of iteration)*
- `utils/memory/iteration-state.json` *(pipeline checkpoints)*

### Zero-Edit Boundaries
- **DO NOT** edit `backend/` (already ships `visual_state` and `featured_badges` in `GET /api/widget/summary`).
- **DO NOT** edit `frontend/` (no `?v=` bump needed; Web Trophy Case shipped in I31).
- **DO NOT** edit `tests/test_frontend_interactions.mjs`.
- **DO NOT** edit the 9 unstaged `Gemini 4 Hydrogen → Helium` harness files (`GEMINI.md`, `.agents/*`).
- Keep `mobile/scriptable/habit-widget.js` strictly **Scriptable 1.8+ / JavaScriptCore** compatible: no `fetch()`, no DOM (`window`/`document`), no `toISOString()`, no external dependencies, single top-level `const BASE_URL = ...;`.
- Preserve `OPEN_URL_ON_TAP = false`, `orbit-widget-cache.json` offline snapshot behavior, and `refreshAfterDate` 5-minute throttling.

---

## 2. Exact API Contract Consumed (`backend/models.py`)

Consume **exact** field names from `WidgetSummaryResponse` (`GET /api/widget/summary`):

### `visual_state` (`VisualState | null`)
- `status`: `"thriving" | "at_risk" | "cracking" | "broken" | "shielded"`
- `missed_days`: `number` (int)
- `completion_ratio_today`: `number` (float)
- `headline`: `string`

### `featured_badges` (`BadgeItem[]`, defaults to `[]`)
Exact `BadgeItem` fields used by the widget:
- `habit_id`: `number`
- `name`: `string`
- `theme`: `"read" | "run" | "sleep" | "hygiene" | "orbit"`
- `tier_id`: `string | null`
- `material`: `"Iron" | "Bronze" | "Copper" | "Silver" | "Gold" | "Platinum" | "Obsidian" | "Diamond" | null`
- `tier_label`: `string | null`
- `state`: `"active" | "cracked" | "lost"`
- `current_value`: `number`
- `next_threshold`: `number | null`
- `unit`: `"days" | "completions"`
- `comeback_progress`: `number` (`0..3`)
- `is_rest_today`: `boolean`

*(Additional fields on `BadgeItem` like `emoji`, `color`, `habit_type`, `best_tier_id`, `best_material`, `best_tier_label`, `next_tier_id`, `next_tier_label`, `best_value`, `progress_pct`, `missed_days` may be present on live payloads and must be tolerated without error.)*

---

## 3. `DrawContext` Background Spec (`drawWidgetBackground(status, width, height)`)

Use **only** core `DrawContext` primitives (`size`, `opaque`, `respectScreenScale`, `setFillColor`, `fillRect`, `fillEllipse`, `addPath`, `strokePath`, `fillPath`, `setStrokeColor`, `setLineWidth`, `getImage`) with `Path`, `Color`, `Point`, `Size`, `Rect`. **Do NOT use `LinearGradient`** or DOM canvas APIs so rendering is 100% deterministic in both Scriptable 1.8+ and lightweight Node mocks.

Recommended logical sizes:
- Small: `320 x 320`
- Medium: `680 x 320`
- Large: `680 x 720`
*(Or pass `w.backgroundImage = drawWidgetBackground(status, width, height)` in addition to setting `w.backgroundColor = THEME.bg` as fallback.)*

| `visual_state.status` | Base Fill | Ambient Glow / Motifs (`fillEllipse` / bands) | Line / Crack Geometry (`Path` + `strokePath`) |
|---|---|---|---|
| `thriving` | `#0b1220` | Deep indigo/emerald dual-corner soft orbital glows (`#10b981` low alpha + `#6366f1` low alpha) | Crisp faint orbital arc/ring in `#34d399` / `#6366f1` |
| `at_risk` | `#12131f` | Subtle warm amber horizon wash / glow (`#f59e0b` low alpha) | Thin dashed/subtle warning rim line near bottom or corner arc in `#f59e0b` |
| `cracking` | `#16121b` | Muted amber-rose stress glow (`#f43f5e` / `#f59e0b` very low alpha) | 2–3 branching fracture `Path` segments from upper/right edge toward center (`#fb7185` / `#f59e0b`, `setLineWidth(1.5..2)`) |
| `broken` | `#111319` | Desaturated cold slate/rose vignette (`#334155` + muted `#9f1239`) | Deeper multi-segment shattered crack network across corners (`#64748b` / `#f43f5e`, `setLineWidth(2)`) |
| `shielded` | `#0c1722` | Calm cyan/sky protective aura (`#38bdf8` low alpha + `#6366f1` low alpha) | Concentric shield/protective ring arc in `#38bdf8` |

**Legacy / missing fallback:** If `visual_state` is missing, `null`, or has an unknown `status`, fall back safely to `"thriving"` (or a neutral clean `#0f172a` background with no cracks) without throwing.

---

## 4. `drawMedalImage(badge, size)` Spec

Create a pure `DrawContext`-based medal renderer returning `ctx.getImage()` (`opaque = false`, `respectScreenScale = true`, square `Size(size, size)`):

### 8 Tier Materials (+ Unearned / Lost Greyed Slate Fallback)
Match `badge.material` case-insensitively (with fallback to greyed slate `#475569` / `#334155` when `material` is `null`/empty/unknown or when `badge.state === "lost"`):

| Material | Outer Rim | Inner Face | Highlight / Accent |
|---|---|---|---|
| `Iron` | `#64748b` | `#334155` | `#94a3b8` |
| `Bronze` | `#b45309` | `#78350f` | `#d97706` |
| `Copper` | `#c2410c` | `#7c2d12` | `#fb923c` |
| `Silver` | `#cbd5e1` | `#64748b` | `#f8fafc` |
| `Gold` | `#eab308` | `#a16207` | `#fef08a` |
| `Platinum` | `#e2e8f0` | `#94a3b8` | `#f1f5f9` |
| `Obsidian` | `#6366f1` | `#1e1b4b` | `#a5b4fc` |
| `Diamond` | `#38bdf8` | `#0369a1` | `#bae6fd` |
| *Unearned / Lost fallback* | `#475569` | `#1e293b` | `#64748b` |

### 5 Theme Vector Emblems (Drawn inside medal via `Path` / `Rect` / `fillEllipse` / `strokePath`)
Match `String(badge.theme || "orbit").toLowerCase()`:
- `read`: Open-book silhouette (two angled pages + center spine).
- `run`: Forward lightning/motion chevron or running stride slash.
- `sleep`: Crescent moon + tiny star dot.
- `hygiene`: Water droplet / sparkle emblem.
- `orbit`: Planet core circle + tilted orbital ring arc (default fallback for unknown themes).

### Decay State Overlays (`badge.state`)
- `"active"`: Full tier colors and crisp inner emblem.
- `"cracked"`: Tier colors retained, plus a jagged **diagonal crack** `Path` drawn across the medal face (high-contrast dark `#0f172a` backing line + bright fracture highlight `#fb7185` or `#f8fafc`).
- `"lost"`: Greyed/dimmed slate palette (`#475569` / `#1e293b`), muted emblem stroke, and fractured diagonal cross-crack overlay.

---

## 5. Layout Specs

### Large 2-Column Widget (`isLarge`)
1. **Header**: Keep `Orbit`, date, and `completed/total · pct%`. Add a compact **`visual_state.headline` pill/line** right below or beside the header (only shown when `visual_state && visual_state.headline` is non-empty, truncated cleanly so cards fit comfortably).
2. **Progress bar + 2-column habit card grid**: Keep existing `addHabitGridCard` layout (up to 12 habits).
3. **Slim Medal Shelf footer**: Above (or integrated cleanly with) the timestamp footer, render up to **4** `featured_badges` (`featuredBadges.slice(0, 4)`):
   - Each shelf item shows `drawMedalImage(badge, 24)` (`imageSize = new Size(24, 24)`).
   - Alongside/under the medal, show a tiny label with `tier_label || material || "—"` and subtle state hint (e.g., `cracked` in amber/rose, `lost` in muted slate, `comeback_progress > 0` as `comeback/3` if space allows, or `REST` if `badge.is_rest_today`).
   - Omit the Medal Shelf gracefully when `featured_badges` is empty/missing.

### Small Single-Habit Widget (`isSmall && targetHabit`)
1. Apply the dynamic `DrawContext` background using `data.visual_state` status (or safe fallback).
2. In `buildSingleHabitSmallWidget`, match the badge from `data.featured_badges` by `Number(badge.habit_id) === Number(habit.id)` (optional helper `findBadgeForHabit(featuredBadges, habit)`).
3. If a matching badge exists, render `drawMedalImage(matchedBadge, 28)` in the **top-right** area of the header (alongside or replacing the compact corner next to the status pill without overflowing the Small widget).
4. If no matching badge exists in `featured_badges`, still render cleanly with the dynamic background and no broken image.

### Medium & Default Small List
- Apply the dynamic `DrawContext` background so all widget sizes share a cohesive visual-state mood.
- Keep existing compact row layout intact.

---

## 6. Offline Cache & Legacy Payload Safety

- When `summary` is loaded from `orbit-widget-cache.json` or an older server payload where `visual_state` and/or `featured_badges` are `undefined` or `null`:
  - `buildWidget` must **never throw**.
  - Default `visual_state` safely to `null` (background uses neutral/thriving fallback; no headline pill rendered).
  - Default `featured_badges` safely to `[]` (no Medal Shelf rendered; Small widget skips top-right medal cleanly).
- Keep cache save/load (`saveCache` / `loadCache`) unchanged so cached snapshots preserve `visual_state` and `featured_badges` automatically when present.

---

## 7. Documentation & Testing Plan

### `mobile/scriptable/README.md`
- Document dynamic `DrawContext` visual-state backgrounds (`thriving`, `at_risk`, `cracking`, `broken`, `shielded`).
- Document the Large widget Medal Shelf (up to 4 featured badges) and Small single-habit top-right medal.
- Mention that offline caches and legacy payloads without `visual_state`/`featured_badges` remain safe.
- Keep `BASE_URL` single-line Raspberry Pi migration instructions intact.

### `tests/test_scriptable_widget.mjs`
Create a lightweight Node mock test (using `vm` or sandboxed mock globals for Scriptable 1.8+: `Color`, `Size`, `Rect`, `Point`, `Path`, `DrawContext`, `Font`, `ListWidget`, `FileManager`, `Request`, `Script`, `config`, `args`, `console`) verifying:
1. **All 5 `visual_state.status` values** (`thriving`, `at_risk`, `cracking`, `broken`, `shielded`) render in **Large** and **Small** (single-habit via `args.widgetParameter`) without errors and invoke `DrawContext` background drawing.
2. **All 5 badge themes** (`read`, `run`, `sleep`, `hygiene`, `orbit`) and representative tiers across the 8 materials (`Iron`, `Bronze`, `Copper`, `Silver`, `Gold`, `Platinum`, `Obsidian`, `Diamond`).
3. **All 3 badge states** (`active`, `cracked`, `lost`) — verify crack/fracture stroke paths are drawn for `cracked` and `lost`.
4. **Medal Shelf cap** — passing >4 `featured_badges` renders at most 4 medals in the Large footer.
5. **Small single-habit medal matching** — matches by `habit_id` and skips cleanly when no match exists.
6. **Legacy payload safety** — omitting `visual_state` and `featured_badges` (and testing `null` values) renders both Large and Small without throwing.
7. **Static guard** — assert `habit-widget.js` does not contain `fetch(`, `toISOString(`, `document.`, or `window.`.

### Docs Sync
After implementation & verification pass:
- Update `utils/plan/STATUS.md`
- Update `utils/plan/milestones.md`
- Update `utils/memory/INDEX.md`

---

## 8. Acceptance Criteria (Verifier Gate)
1. `node --check mobile/scriptable/habit-widget.js` exits `0`.
2. `node tests/test_scriptable_widget.mjs` exits `0` with all assertions passing.
3. `.venv/bin/pytest -v` still passes cleanly (no backend regressions).
4. `git diff` confirms zero edits to `backend/`, `frontend/`, `tests/test_frontend_interactions.mjs`, and the 9 unstaged harness files.
5. `mobile/scriptable/habit-widget.js` contains zero `LinearGradient`, `fetch(`, `toISOString(`, `window.`, or `document.` references.
