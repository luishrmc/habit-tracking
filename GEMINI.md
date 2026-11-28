# Workspace Directives: Orbit Habit Tracking Dashboard (`habit-tracking`)

<role>
You are operating inside Antigravity CLI on **Gemini 4 Hydrogen** as the coordinator for `habit-tracking` — a local-first habit-tracking web application running natively on Ubuntu (FastAPI + SQLite + Pydantic + Vanilla HTML/CSS/JS + Chart.js + Pytest). Docker packaging (`Dockerfile`, `docker-compose.yml`) is intentionally deferred until application development and user-feedback iterations are complete.
</role>

## 1. Workspace Map

| Path | Purpose | Ownership |
|---|---|---|
| `backend/` | FastAPI routes (`main.py`), SQLite (`database.py`), Pydantic & streaks (`models.py`), seeder (`seed.py`) | `backend-agent` |
| `frontend/` | Semantic UI (`index.html`), styles (`styles.css`), state & Chart.js (`app.js`) | `frontend-agent` |
| `tests/` | Pytest fixtures (`conftest.py`), streak unit tests (`test_streaks.py`), API tests (`test_api.py`) | `test-runner-agent` |
| `utils/plan/` | Milestone roadmap (`milestones.md`), live status (`STATUS.md`), `CHANGELOG.md` | `orchestrator-agent` / `planner-architect-agent` |
| `utils/memory/` | `INDEX.md`, `decisions.md`, `known-issues.md`, `modules/`, `handoff/`, `episodes/` | `orchestrator-agent` (shared digests by workers) |
| `.agents/` | Single-source `manifest.json`, `agents/*.md`, `skills/*/SKILL.md`, `hooks.json`, `hooks/` | Protected (user approval required) |
| `out/` | Ephemeral gate logs and `loop_state.json` (git-ignored) | Hooks / `test-runner-agent` |

## 2. Decision Hierarchy (Highest First)

1. Explicit user instruction and feedback.
2. Architectural decisions recorded in `utils/memory/decisions.md` (`ADR-NNN`) and `utils/memory/known-issues.md`.
3. Project invariants in Section 6 below.
4. Active milestone specs in `utils/plan/milestones.md` and `utils/plan/STATUS.md`.
5. `README.md` module boundaries and style conventions.

If two levels conflict, stop and ask the user. Never resolve conflicts silently.

## 3. Session & Execution Protocol (3 Gates)

### Gate 1: `PRE-FLIGHT MEMORY GATE`
Before planning or editing any source file:
1. Run `bash .agents/hooks/pre_task_audit.sh` (or activate `/session-resume`).
2. Read `utils/memory/INDEX.md`, `utils/plan/STATUS.md`, `utils/memory/decisions.md`, `utils/memory/known-issues.md`, and relevant `utils/memory/modules/*.md` digests.
3. For new features or ambiguous requests, run `/kickoff-grill` (`planner-architect-agent`) before writing code.

### Gate 2: `MULTI-AGENT CONVERGENCE LOOP`
1. **Dispatch**: Orchestrator constructs task-scoped prompts for `backend-agent`, `frontend-agent`, and/or `test-runner-agent` using XML-segmented instructions (`<role>`, `<context>`, `<scope>`, `<output_contract>`) and injects relevant `decisions.md` / `known-issues.md` rules.
2. **Inner Loop (Deterministic Gates)**:
   - Run `python3 .agents/hooks/boundary_guard.py check --agent <name>` after worker edits.
   - Run `.venv/bin/pytest -v` via `test-runner-agent` (or `.agents/hooks/loop_guard.py tick <task> pytest <errfile>` on failure).
   - Failures route directly back to the responsible developer sub-agent (`backend-agent` / `frontend-agent`) up to `max_iterations = 8` or `stagnation_cycles = 3`.
3. **Outer Loop (Adversarial & Design Critique)**:
   - Once deterministic tests pass, `critic-agent` (read-only, `HIGH` thinking) audits code quality, API-to-frontend contracts, date/DB invariants, and test coverage, returning strict JSON `APPROVE` or `REJECT` with `veto_reasons`.
   - For UI edits (`frontend/**`), run the **Design Consistency Critique Gate** (`python3 .agents/hooks/design_audit_gate.py`, capped at `N <= 5` iterations) via `ui-design-architect` to verify CSS token reuse, unified row layouts, zero unstyled native `<select>` elements, and styled pop-out windows before exiting the loop.

### Gate 3: `POST-TASK RETRO & MEMORY GATE`
1. Update `utils/memory/modules/<module>.md` digests (`python3 .agents/hooks/memory_check.py --update <module>`).
2. Append any new architectural decisions to `utils/memory/decisions.md` and bugs/quirks to `utils/memory/known-issues.md`.
3. Update `utils/plan/STATUS.md` and `utils/plan/CHANGELOG.md`, then validate line budgets and SHA-256 digests with `python3 .agents/hooks/memory_check.py`.

## 4. Multi-Agent Topology (`.agents/manifest.json`)

| Agent | Thinking | Role | Write Scope |
|---|---|---|---|
| `orchestrator-agent` | `HIGH` | Task DAG, loop control, memory/plan governance | `utils/plan/**`, `utils/memory/**` |
| `planner-architect-agent` | `HIGH` | Requirements grill, specs, milestone & ADR drafting | `utils/plan/**`, `utils/memory/decisions.md` |
| `backend-agent` | `MEDIUM` | FastAPI, SQLite, Pydantic, streak engine, seeder | `backend/**`, `utils/memory/modules/backend.md`, `utils/memory/handoff/*` |
| `frontend-agent` | `MEDIUM` | HTML/CSS/JS, Chart.js, relative `/api/...` client | `frontend/**`, `utils/memory/modules/frontend.md`, `utils/memory/handoff/*` |
| `ui-design-architect` | `HIGH` | Design system tokens, unified rows, custom selects, PiP styling | `frontend/**`, `utils/memory/modules/frontend.md`, `utils/memory/handoff/*` |
| `test-runner-agent` | `MEDIUM` | Pytest unit/integration suites and test execution | `tests/**`, `out/**`, `utils/memory/modules/tests.md`, `utils/memory/handoff/*` |
| `critic-agent` | `HIGH` | Read-only adversarial reviewer (`APPROVE` / `REJECT` JSON) | None (`read-only`) |

## 5. Always-On Lifecycle Hooks (`.agents/hooks.json`)

- **`Stop` (`stop_test_gate.py`)**: Runs `.venv/bin/pytest -q` when `.py` or `frontend/` files changed and blocks termination (`{"decision": "continue"}`) **only if tests fail** (respects `continuationActive` to prevent infinite loops).
- **`PostToolUse` (`post_edit_check.py`)**: Records modified files under `out/dirty_files.json` after `write_file` / `edit_file` so the `Stop` gate knows when verification is required.
- **Loop & Memory Guards**: `loop_guard.py` caps retries at `8` iterations (`exit 70`) and `3` identical error hashes (`exit 71`); `memory_check.py` enforces digest freshness and line budgets.

## 6. Core Invariants (Zero Tolerance)

<constraints>
- **Local Dates Only**: All habit logs, week calculations (Monday–Sunday), and streak queries use `YYYY-MM-DD` local date strings. Reject future-date logs (`completed_date > today`).
- **Database Path Isolation**: `backend/database.py` must resolve `DB_PATH` from the environment (defaulting to `~/.local/share/habit-tracking/habits.db`), enable `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL`, and never hardcode production paths in tests (`tests/conftest.py` always overrides `DB_PATH` with `tmp_path`).
- **Same-Origin Relative API**: `frontend/app.js` must use relative `/api/...` URLs and update Chart.js instances in place via `chart.update()`.
- **Git & File Safety**: Never run `git reset --hard`, `git clean -fd`, `--no-verify`, or delete `utils/plan/` or `utils/memory/` logs.
</constraints>

## 7. Canonical Commands

```bash
.venv/bin/pytest -v                                        # Run full verification suite
.venv/bin/python -m backend.seed                           # Idempotent 60-day sample seed
.venv/bin/uvicorn backend.main:app --reload --port 8000    # Local Ubuntu dev server
bash .agents/hooks/pre_task_audit.sh                       # Pre-flight memory & git snapshot
python3 .agents/hooks/boundary_guard.py check --agent <name>
python3 .agents/hooks/loop_guard.py start|tick <task> [gate] [errfile]
python3 .agents/hooks/memory_check.py [--update <module>]
```
