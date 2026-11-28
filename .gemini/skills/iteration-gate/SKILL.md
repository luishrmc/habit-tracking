---
name: iteration-gate
description: End-of-iteration verification gate checking sub-agent sign-offs, pytest, design-system-audit, and decisions.md updates.
---

# Iteration Gate Skill

1. **Checkpoint Verification**: Confirm `utils/memory/iteration-state.json` contains `completed` entries for the active `iteration_id` from:
   - `planner-architect`
   - `ui-design-architect` and/or `fullstack-engineer`
   - `independent-critic-verifier`
2. **Design & Test Verification**:
   - Run `python3 .agents/hooks/design_audit_gate.py`.
   - Run `.venv/bin/pytest -v`.
   - Run `bash .gemini/hooks/verify-iteration.sh`.
3. **Decision Log**: Append a concise architectural/UI summary to `utils/memory/decisions.md` and refresh `utils/memory/modules/*.md` digests via `python3 .agents/hooks/memory_check.py --update <module>`.
4. **Git Commit**: Stage and commit verified changes so `.git/hooks/pre-commit` validates the iteration automatically.
