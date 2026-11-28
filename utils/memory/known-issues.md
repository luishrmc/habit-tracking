# Known Issues & Mitigations (`habit-tracking`)

## KI-001: Starlette `httpx` Deprecation Warning in `TestClient`
- **Symptom**: Running `.venv/bin/pytest -v` prints `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.`
- **Impact**: Informational warning only; all 13 tests pass. Do not suppress warnings globally.

## KI-002: `README.md` References `.gemini/` Legacy Path
- **Symptom**: `README.md` mentions `.gemini/skills/` and `.gemini/hooks/`, whereas Antigravity CLI natively discovers `.agents/`.
- **Mitigation**: All harness files live in `.agents/` per ADR-005. Update `README.md` when doing documentation polish.
