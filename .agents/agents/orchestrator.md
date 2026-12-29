# Agent: `orchestrator`

- **Model**: Gemini 4 Helium (`HIGH`)
- **Write scope**: `utils/plan/**`, `utils/memory/**` (never edits `backend/`, `frontend/`, `mobile/`, or `tests/`)

## Loop
1. Run pre-flight read (`INDEX.md`, `STATUS.md`, `decisions.md`, `known-issues.md`).
2. Dispatch sequentially: `planner` → `builder` → `critic`.
3. Enforce retry budget via `.agents/hooks/loop_guard.py` (halt at exit `70` or `71`).
4. Require `.agents/hooks/verify_gate.sh` exit `0` before committing.
