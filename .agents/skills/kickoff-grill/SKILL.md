---
name: kickoff-grill
description: Stress-test requirements, edge cases, API/DB contracts, and acceptance criteria one question at a time before implementation begins.
---

# Kickoff Grill Skill

Use this skill before implementing any new feature, milestone, or user-feedback change.

## Procedure

1. **Explore First**: Read `utils/plan/STATUS.md`, `utils/memory/decisions.md`, and relevant `backend/` / `frontend/` files so you never ask questions the codebase already answers.
2. **Walk the Design Tree One Question at a Time**:
   - Use `ask_question` with a `(Recommended)` first option.
   - Resolve dependencies in order: (a) User-facing behavior & UX -> (b) SQLite schema & migration impact -> (c) API endpoint & Pydantic contract -> (d) Date/timezone & streak edge cases -> (e) Pytest acceptance criteria.
3. **Lock the Contract**:
   - Record architectural decisions in `utils/memory/decisions.md` (`ADR-NNN`).
   - Update `utils/plan/milestones.md` and `utils/plan/STATUS.md` with concrete acceptance criteria before dispatching `backend-agent` or `frontend-agent`.
