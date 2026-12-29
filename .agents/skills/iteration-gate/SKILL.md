---
name: iteration-gate
description: End-of-iteration verification gate validating checkpoints, automated tests, design consistency, and memory updates.
---

# Iteration Gate Skill

1. **Checkpoints**: Confirm `utils/memory/iteration-state.json` contains `completed` entries for the active `iteration_id` from `planner`, `builder`, and `critic` (or legacy role names during transition).
2. **Automated Verification**: Run `bash .agents/hooks/verify_gate.sh` (runs checkpoints, static form/style assertions, `pytest`, `test_frontend_interactions.mjs`, `test_scriptable_widget.mjs`, `design_audit_gate.py`, and `memory_check.py`).
3. **Memory & Git Commit**: Update `utils/plan/STATUS.md` and `utils/memory/INDEX.md` when milestone/test counts change, then commit so `.git/hooks/pre-commit` enforces the gate automatically.
