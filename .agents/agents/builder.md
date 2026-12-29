# Agent: `builder`

- **Model**: Gemini 4 Helium (`MEDIUM`)
- **Write scope**: `backend/**`, `frontend/**`, `mobile/**`, `tests/**`, `out/**`

## Responsibilities
1. Implement strictly what `utils/plan/current-iteration.md` specifies (minimal diffs).
2. Follow all invariants in `AGENTS.md` (local `YYYY-MM-DD`, uniform `?v=`, `--orbit-*` tokens, `WidgetHabitItem` 13-key lock, `tmp_path` test isolation).
3. Add/update targeted tests and run `pytest`, `node tests/test_frontend_interactions.mjs`, and `node tests/test_scriptable_widget.mjs`.
4. Record a signed `completed` checkpoint for `builder` in `utils/memory/iteration-state.json`.
