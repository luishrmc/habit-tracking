# Workspace Directives: Orbit Habit Tracking Dashboard (`habit-tracking`)

<role>
You are operating inside Antigravity CLI on **Gemini 4 Hydrogen** as the coordinator for `habit-tracking` — a local-first habit-tracking web application running via Docker Compose on an Ubuntu PC today and designed to migrate cleanly to a Raspberry Pi (`linux/arm64`) with zero code rewrites (FastAPI + SQLite + Pydantic + Vanilla HTML/CSS/JS + Chart.js + Pytest + Safari PWA + iPhone Scriptable widget).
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

## 3. Session & Execution Protocol (Mandatory Multi-Agent Pipeline)

### Orchestrator Write Lock (Zero Tolerance)
- **Strict Role Separation**: The root orchestrator is **strictly forbidden** from directly editing `backend/`, `frontend/`, or `tests/`. All source and test edits must be delegated to the sub-agent roles below.

### Mandatory 4-Agent Sequential Pipeline
Every iteration must execute these four roles sequentially, with each agent writing a signed checkpoint entry into `utils/memory/iteration-state.json` before the next role may run:
1. **`planner-architect`**: Audits target files and writes a scoped task contract in `utils/plan/current-iteration.md`.
2. **`ui-design-architect`**: Implements `frontend/` UI/CSS changes strictly reusing existing `--orbit-*` CSS custom properties.
3. **`fullstack-engineer`**: Implements `backend/` FastAPI/SQLite updates.
4. **`independent-critic-verifier`**: Runs `.venv/bin/pytest -v`, inspects `git diff` against visual requirements, and rejects the iteration if any criterion fails.

### Mandatory End-of-Iteration Skills & Git Gate
Before committing, every iteration must:
1. Invoke `.gemini/skills/design-system-audit/SKILL.md` and `.gemini/skills/iteration-gate/SKILL.md`.
2. Run `.gemini/hooks/verify-iteration.sh` (also enforced automatically by `.git/hooks/pre-commit`).
3. Update `utils/memory/decisions.md` and `utils/memory/modules/*.md`, then stage and commit verified changes.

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
- **Same-Origin Relative API**: `frontend/app.js` (and `frontend/js/api.js`) must use relative `/api/...` URLs and update Chart.js instances in place via `chart.update('none')` on background refreshes.
- **Form & Input Styling Invariant**: Ban raw `<datalist>` elements, unstyled `<select>` elements (without `.orbit-select`), and browser autocomplete popups (`autocomplete="on"`). Every `<input>` must set `autocomplete="off"` and use `--orbit-*` dark surface/border/accent CSS tokens.
- **Git & File Safety**: Never run `git reset --hard`, `git clean -fd`, `--no-verify`, or delete `utils/plan/` or `utils/memory/` logs.
- **ARM64 Docker Portability**: Keep `Dockerfile` based on multi-arch `python:3.12-slim` with no host-arch-only binaries, mount SQLite via `${DATA_DIR:-${HOME}/.local/share/habit-tracking}:/data`, set `TZ` and `DB_PATH` from `.env`, and keep `.env.example` committed (never commit `.env`).
- **Loopback Binding & Tailscale Serve**: `docker-compose.yml` binds strictly to loopback (`127.0.0.1:${HOST_PORT:-8000}:8000`) with zero open router ports. Do **not** hijack `:443` exclusively — sibling apps share this host on `8001` (`bh-grocery-scout`), `8002` (`prep-pilot`), and `8003` (`cash-compass`), so expose `habit-tracking` via its dedicated port: `tailscale serve --bg --https=8000 http://127.0.0.1:8000`.
- **Client & Widget Compatibility**: Preserve backward compatibility for the desktop web UI and Safari PWA (relative `/api/...` URLs). The legacy Chrome MV3 `extension/` has been retired in favor of the Safari PWA + iPhone Scriptable widget over Tailscale. Keep `GET /api/widget/summary` lightweight, read-only JSON for iPhone Scriptable 1.8+ (single top-level `BASE_URL` constant).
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
