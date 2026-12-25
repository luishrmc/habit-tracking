# Known Issues & Mitigations (`habit-tracking`)

## KI-001: Starlette `httpx` Deprecation Warning in `TestClient`
- **Symptom**: Running `.venv/bin/pytest -v` prints `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.`
- **Impact**: Informational warning only; all 13 tests pass. Do not suppress warnings globally.

## KI-002: `README.md` References `.gemini/` Legacy Path
- **Symptom**: `README.md` mentions `.gemini/skills/` and `.gemini/hooks/`, whereas Antigravity CLI natively discovers `.agents/`.
- **Mitigation**: All harness files live in `.agents/` per ADR-005. Update `README.md` when doing documentation polish.

## KI-003: Document Picture-in-Picture Cross-Window Event & DOM Scope (Retired in ADR-023)
- **Status**: Resolved / obsolete as of `ADR-023` (I15). Pomodoro, `focus_timer`, `limit`, and Document PiP were removed completely in favor of `positive` + `book` habits.


## KI-004: Duplicate `design-system-audit` Skill (`.agents/` vs `.gemini/`)
- **Symptom**: `design-system-audit` exists in both `.agents/skills/design-system-audit/` and `.gemini/skills/design-system-audit/`.
- **Impact**: Low-priority maintenance debt (potential instruction drift). Kept intact for now so `.gemini/hooks/verify-iteration.sh` remains unbroken; consolidate into a single canonical copy during a future harness cleanup.