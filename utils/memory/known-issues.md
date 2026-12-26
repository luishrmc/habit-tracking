# Known Issues & Mitigations (`habit-tracking`)

## KI-001: Starlette `httpx` Deprecation Warning in `TestClient`
- **Symptom**: Running `.venv/bin/pytest -v` prints `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.`
- **Impact**: Informational warning only; all 88 pytest tests pass (plus 12/12 frontend checks and 14/14 Scriptable widget tests at `d453c25`, `?v=i31`). Do not suppress warnings globally.

## KI-002: `README.md` References `.gemini/` Legacy Path (Resolved in `I25`, refreshed at `d453c25`)
- **Status**: Resolved in `I25` (and kept current through `M9`–`M11` closeout at `d453c25`, `?v=i31`) — `README.md` covers the phone-first architecture, 8 live habit types, retired/dropped features, verified **26** API routes, and current Tailscale/Docker/GCal/Scriptable docs.

## KI-003: Document Picture-in-Picture Cross-Window Event & DOM Scope (Retired in `ADR-023`)
- **Status**: Resolved / obsolete as of `ADR-023` (I15). Pomodoro, `focus_timer`, `limit`, and Document PiP were removed completely.

## KI-004: Duplicate `design-system-audit` Skill (`.agents/` vs `.gemini/`)
- **Symptom**: `design-system-audit` exists in both `.agents/skills/design-system-audit/` and `.gemini/skills/design-system-audit/`.
- **Impact**: Low-priority maintenance debt (potential instruction drift). Kept intact for now so `.gemini/hooks/verify-iteration.sh` remains unbroken; consolidate into a single canonical copy during a future harness cleanup.
