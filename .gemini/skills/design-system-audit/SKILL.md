---
name: design-system-audit
description: Verify CSS custom property reuse, custom selects, Time Limit vs Focus Timer row/cursor parity, and branded Focus Timer mini-window.
---

# Design System Audit Skill

1. **Token Extraction**: Verify `:root` and `.dark` CSS variables in `frontend/styles.css` (`--orbit-surface`, `--orbit-surface-alt`, `--orbit-border`, `--orbit-text`, `--orbit-muted`, `--orbit-accent`).
2. **Form & Input Styling Invariant**:
   - Scan `frontend/` and `extension/` for `<datalist` or `autocomplete="on"` (both banned).
   - Verify every `<input>` in `frontend/index.html` sets `autocomplete="off"` and uses `--orbit-*` dark tokens.
   - Verify every `<select>` in `frontend/index.html` and `extension/` carries `.orbit-select`.
   - Verify `#habitNameInput` uses a custom `.orbit-autocomplete` dark dropdown instead of native OS autocomplete.
3. **Time Limit vs Focus Timer Row Parity**:
   - Inspect `frontend/js/ui/matrix.js` (`renderDurationDayCell`, `renderTimeGoalCell`) and `frontend/styles.css`.
   - Confirm `limit` rows do NOT apply `isLimit && beforeCreated` dimming, `cursor: not-allowed` / `cursor-not-allowed`, or `X` markers (`data-lucide="x"`) on Weekly Check-In Board day cells.
   - Confirm `limit` and `focus_timer` rows share identical cell backgrounds, border contrast, hover states, and progress bar geometry via keyed in-place DOM patching (`data-habit-id`).
4. **Dark-Theme Button & Segmented-Control Parity**:
   - Verify "Week" / "Month" / "Weekly" / "Monthly" / "Today" / "This Month" buttons use `.orbit-segmented`, `.orbit-segmented-btn`, `.orbit-nav-icon-btn`, and `.orbit-today-btn` backed by `--orbit-*` tokens (never undefined `brand-950` or unstyled light/white backgrounds).
   - Flag any `#fff`, `#ffffff`, `white`, or `rgb(255, 255, 255)` background color on `<button>` / `.btn` rules in `frontend/` and `extension/`.
5. **Branded Persistent Companion Window (`MiniWindowRegistry`)**:
   - Confirm `frontend/manifest.webmanifest` exists with `"name": "Habit Orbit"`.
   - Confirm `extension/widget.html` and `frontend/widget.html` render the Habit Orbit SVG logo, **Open Dashboard** button, and pluggable `MiniWindowRegistry` (`focus_timer` & `time_limit` adapters).
