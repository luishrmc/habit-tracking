---
name: design-system-audit
description: Verify Orbit's --orbit-* CSS tokens, dark-theme controls, form-styling invariants, mobile touch targets, and Weekly Check-in Board cleanliness.
---

# Design System Audit Skill

1. **Token Extraction**: Verify `:root` and `.dark` CSS custom properties in `frontend/styles.css` (`--orbit-surface`, `--orbit-surface-alt`, `--orbit-border`, `--orbit-text`, `--orbit-muted`, `--orbit-accent`).
2. **Form & Input Styling**:
   - Ban `<datalist>` and `autocomplete="on"` across `frontend/`.
   - Require `autocomplete="off"` on every `<input>` in `frontend/index.html` and `.orbit-select` on every `<select>` (backed by `frontend/js/ui/select.js`).
   - Require `16px+` mobile inputs to avoid iOS Safari auto-zoom.
3. **Dark-Theme Controls & Touch Targets**:
   - Reject `#fff`, `#ffffff`, `white`, or `rgb(255, 255, 255)` button backgrounds and undefined `bg-brand-950` classes.
   - Keep mobile touch targets `min-h-[44px]` and modals scrollable inside `100dvh`.
4. **Board Cleanliness**: Keep Weekly Check-in Board rows/cards free of extra utility clutter (`I28.1` polish). Place secondary tools in modals (`#habitActionModal`, `#badgesModal`, `#backupModal`).
5. **PWA Dark Launch**: Keep `theme-color` and `background_color` aligned to `#0f172a` in `frontend/index.html` and `frontend/manifest.webmanifest`.
