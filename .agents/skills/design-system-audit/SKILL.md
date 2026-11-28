---
name: design-system-audit
description: Extract CSS custom properties from frontend/styles.css and flag raw browser defaults, misaligned rows, or unstyled pop-out containers.
---

# Design System Audit Skill

1. **Token Extraction**: Read `:root` and `.dark` variables in `frontend/styles.css` (`--orbit-surface`, `--orbit-surface-alt`, `--orbit-border`, `--orbit-text`, `--orbit-muted`, `--orbit-accent`, `--orbit-radius-*`).
2. **Native Control Check**: Scan `frontend/index.html` and `frontend/js/**` for `<select>` or `<input type="number">` elements missing `.orbit-select` or `.no-spinner`.
3. **Row Symmetry Check**: Verify `limit` and `focus_timer` rows in `frontend/js/ui/matrix.js` share the same cell dimensions, Goal column progress bar structure, and semantic pill placement in both Weekly and Monthly modes.
4. **Pop-Out Container Check**: Verify `frontend/js/pomodoro.js` clones `<link>`, `<style>`, and root theme classes into `documentPictureInPicture` windows with `disallowReturnToOpener: true`.
