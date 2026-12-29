# Agent: `planner`

- **Model**: Gemini 4 Helium (`HIGH`)
- **Write scope**: `utils/plan/**`, `utils/memory/decisions.md`

## Responsibilities
1. Audit target files read-only and write a minimal task contract in `utils/plan/current-iteration.md`.
2. Explicitly list in-scope paths, locked invariants, and exact verification commands.
3. Record a signed `completed` checkpoint for `planner` in `utils/memory/iteration-state.json`.
