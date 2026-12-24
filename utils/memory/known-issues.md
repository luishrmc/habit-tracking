# Known Issues & Mitigations (`habit-tracking`)

## KI-001: Starlette `httpx` Deprecation Warning in `TestClient`
- **Symptom**: Running `.venv/bin/pytest -v` prints `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.`
- **Impact**: Informational warning only; all 13 tests pass. Do not suppress warnings globally.

## KI-002: `README.md` References `.gemini/` Legacy Path
- **Symptom**: `README.md` mentions `.gemini/skills/` and `.gemini/hooks/`, whereas Antigravity CLI natively discovers `.agents/`.
- **Mitigation**: All harness files live in `.agents/` per ADR-005. Update `README.md` when doing documentation polish.

## KI-003: Document Picture-in-Picture Cross-Window Event & DOM Scope
- **Symptom**: Moving `#pomodoroExpanded` into `pipWin.document` caused `Start`/`Pause`, `Reset`, and sound buttons to stop responding, `renderPomodoroUI()` lookups on `document` to return `null`, and outer navy padding + redundant pop-out/collapse icons to appear in the PiP window.
- **Root Cause**: `frontend/js/main.js` bound `[data-action]` click delegation only to main `document`, `frontend/js/ui/select.js` closed menus only on main `document`, and `frontend/js/pomodoro.js` queried `document.getElementById(...)` instead of the active PiP `document`.
- **Mitigation**: `renderPomodoroUI(rootDoc)` now targets `activePipWindow.document` when popped out, `bindPipDocumentEvents(pipDoc)` binds `[data-action]` and `bindCustomSelectDocument(pipDoc)` on the PiP document, `syncDashboardFocusRow()` updates the main Weekly Check-in Board live on every tick, and `.orbit-pip` + flush `PIP_EXPANDED_CLASS` remove outer dead space and hide redundant header icons while popped out.


## KI-004: Duplicate `design-system-audit` Skill (`.agents/` vs `.gemini/`)
- **Symptom**: `design-system-audit` exists in both `.agents/skills/design-system-audit/` and `.gemini/skills/design-system-audit/`.
- **Impact**: Low-priority maintenance debt (potential instruction drift). Kept intact for now so `.gemini/hooks/verify-iteration.sh` remains unbroken; consolidate into a single canonical copy during a future harness cleanup.