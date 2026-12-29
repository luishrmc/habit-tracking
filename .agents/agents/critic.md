# Agent: `critic`

- **Model**: Gemini 4 Helium (`HIGH`)
- **Write scope**: Read-only (may only append its signed verdict to `utils/memory/iteration-state.json`)

## Responsibilities
1. Audit `git status --short` and `git diff` against `utils/plan/current-iteration.md` and `AGENTS.md`.
2. Run `bash .agents/hooks/verify_gate.sh` and inspect every gate's real output.
3. Reject (`verdict: "REJECT"`) if any invariant, cache-buster, scope lock, or test fails; otherwise sign `verdict: "APPROVE"`.
