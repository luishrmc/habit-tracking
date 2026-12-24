# Iteration Plan: `iter-2026-12-24-11` (M6 / I11 — Expanded Icons & Colors Palette)

## Goal
Expand the habit accent color palette (8 → 12 `--orbit-accent-*` high-contrast colors) and icon picker (12 → 24 curated icons in a compact, scrollable, thumb-friendly 6-column grid), sync every new color key into `mobile/scriptable/habit-widget.js`'s `ACCENT_MAP`, and include the tiny I10 `#streaksChartPane` mobile `flex` polish.

## Backend Check
- Verified `backend/models.py`: `color` is `str = Field(default="indigo", min_length=1, max_length=20)` (no `Literal` or regex constraint). **Zero `backend/` or Docker changes needed.**

## Scoped Changes (`ui-design-architect`)
1. **`frontend/styles.css`**:
   - Add 4 new `--orbit-accent-*` tokens under `:root`:
     - `--orbit-accent-cyan: #06b6d4;`
     - `--orbit-accent-lime: #84cc16;`
     - `--orbit-accent-fuchsia: #d946ef;`
     - `--orbit-accent-pink: #ec4899;`
2. **`frontend/js/config.js`**:
   - Expand `COLOR_PALETTES` from 8 to 12 entries (`cyan`, `lime`, `fuchsia`, `pink` matching the new CSS tokens + Tailwind 500 classes).
   - Expand `HABIT_ICONS` from 12 to 24 curated habit icons.
3. **`frontend/js/ui/modal.js`**:
   - Give `#emojiPicker` buttons `h-10 sm:h-9 touch-manipulation` for thumb ergonomics.
   - Give `#colorPicker` buttons `w-8 h-8 sm:w-7 sm:h-7 touch-manipulation` and crisp active ring.
4. **`frontend/index.html`**:
   - Add `max-h-40 overflow-y-auto pr-1` to `#emojiPicker` so 24 icons stay compact inside the modal at ~390px without pushing the Save button off-screen.
   - Add `flex` toggle polish check with `main.js` for `#streaksChartPane`.
5. **`frontend/js/main.js`**:
   - In `applyChartPaneVisibility()`, toggle bare `flex` alongside `hidden` for `#rateChartPane` and `#streaksChartPane` (keeping `lg:flex` always intact) so mobile layout matches desktop flex intent cleanly.
6. **`mobile/scriptable/habit-widget.js`**:
   - Add `cyan: "#06b6d4"`, `lime: "#84cc16"`, `fuchsia: "#d946ef"`, `pink: "#ec4899"` to `ACCENT_MAP` (preserving `purple: "#8b5cf6"` legacy fallback, single `BASE_URL`, `OPEN_URL_ON_TAP = false`, strict JavaScriptCore safety).

## Verification Gates
- `node --check frontend/js/config.js && node --check frontend/js/ui/modal.js && node --check frontend/js/main.js`
- `node --input-type=module --check < mobile/scriptable/habit-widget.js`
- Node parity smoke test confirming EVERY key in `COLOR_PALETTES` (`frontend/js/config.js`) maps cleanly to its exact matching hex in `mobile/scriptable/habit-widget.js` (`ACCENT_MAP`) with no fallback to default indigo!
- `bash .gemini/hooks/verify-iteration.sh` (exit `0`).
- Independent `critic-agent` adversarial review before committing.
