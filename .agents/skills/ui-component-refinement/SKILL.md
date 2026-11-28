---
name: ui-component-refinement
description: Implementation standards for unified habit row templates, custom accessible dropdowns, and styled floating/PiP mini-players.
---

# UI Component Refinement Skill

1. **Unified Time-Based Habit Rows**: Use a shared row/goal-cell template for `limit` and `focus_timer` habits, differing only in semantic status pills (`Limit ≤Xm/d` vs `Focus Xm/d`) and progress-bar color thresholds.
2. **Custom Accessible Selectors**: Use progressive `appearance: base-select` + `::picker(select)` in CSS paired with a keyboard-accessible custom listbox wrapper (`frontend/js/ui/select.js`) bound to `--orbit-*` CSS variables.
3. **Styled Document PiP**: Request `documentPictureInPicture.requestWindow({ width, height, disallowReturnToOpener: true })`, clone stylesheets and `<html>` theme classes, and return the DOM node on `pagehide`.
