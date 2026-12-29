# Known Issues & Mitigations (`habit-tracking`)

## KI-001: Starlette `httpx` Deprecation Warning in `TestClient`
- **Symptom**: Running `.venv/bin/pytest -v` prints `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.`
- **Impact**: Informational warning only (`100` pytest passing). Do not suppress warnings globally.

## KI-002: `README.md` Legacy `.gemini/` Path (Resolved)
- **Status**: Resolved in `I25` and updated again in Harness v2 (`.gemini/` removed; all refs point to `.agents/hooks/verify_gate.sh`).

## KI-003: Document PiP Cross-Window Scope (Retired)
- **Status**: Obsolete since `ADR-023` (Pomodoro, `focus_timer`, `limit`, and Document PiP removed).

## KI-004: Duplicate `design-system-audit` Skill (Resolved)
- **Status**: Resolved in Harness v2 — `.gemini/skills/design-system-audit/` deleted; canonical copy lives at `.agents/skills/design-system-audit/SKILL.md`.
