# AGENTS.md — Orbit Habit Tracking (`habit-tracking`)

Local-first habit-tracking web app running via Docker Compose on Ubuntu today (`linux/arm64` Raspberry Pi-ready).
Stack: FastAPI · SQLite (WAL/FK) · Pydantic v2 · Vanilla ES-module HTML/CSS/JS · Chart.js · Pytest · Safari PWA · iPhone Scriptable 1.8+ widget.

## 1. Repository Map

| Path | Purpose |
|---|---|
| `backend/` | FastAPI routes (`main.py`), SQLite (`database.py`), streaks & Pydantic (`models.py`), badges (`badges.py`), GCal (`gcal_sync.py`), seeder (`seed.py`) |
| `frontend/` | Mobile-first PWA (`index.html`, `styles.css`, `manifest.webmanifest`, `js/` ES modules) |
| `mobile/scriptable/` | Small/Medium/Large `2×` LoL-crest Scriptable 1.8+ widget (`habit-widget.js`) |
| `tests/` | Isolated Pytest suites (`test_*.py`), Node frontend checks (`test_frontend_interactions.mjs`), Scriptable tests (`test_scriptable_widget.mjs`) |
| `utils/plan/` | `STATUS.md`, `milestones.md`, `current-iteration.md`, `CHANGELOG.md` |
| `utils/memory/` | `INDEX.md`, active `decisions.md`, `known-issues.md`, `modules/`, `archive/` |
| `.agents/` | Single-source Harness v2 (`manifest.json`, 4 roles, skills, hooks, `verify_gate.sh`) |

## 2. Session Pre-Flight

Read before editing: `utils/memory/INDEX.md`, `utils/plan/STATUS.md`, `utils/memory/decisions.md`, and `utils/memory/known-issues.md`.

## 3. Roles (`.agents/manifest.json`)

- **`orchestrator`**: Plans DAG, runs gates, updates `utils/plan/` & `utils/memory/` (never edits `backend/`, `frontend/`, `mobile/`, `tests/`).
- **`planner`**: Audits targets read-only and writes scoped contract to `utils/plan/current-iteration.md`.
- **`builder`**: Implements minimal diffs in `backend/`, `frontend/`, `mobile/`, `tests/` and runs all test suites.
- **`critic`**: Read-only reviewer running `verify_gate.sh` and signing `APPROVE` / `REJECT` in `utils/memory/iteration-state.json`.

## 4. Core Invariants (Non-Negotiable)

- **Local Dates Only**: Use `YYYY-MM-DD` local dates (`TZ=America/Sao_Paulo`). Reject future dates (`> today`) with HTTP `400`. Never use `toISOString()`.
- **Database Safety**: Resolve `DB_PATH` from env (`PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`). Tests always isolate via `tmp_path`. Zero `DROP TABLE` or destructive migrations.
- **Relative API & Uniform Cache-Busting**: Frontend uses relative `/api/...` URLs and updates Chart.js in place (`chart.update('none')`). Bump `?v=<token>` uniformly across `frontend/index.html` and every local ES module import inside `frontend/js/**/*.js` (Check #9 enforces this).
- **UI & Form Styling**: Use `--orbit-*` dark tokens, `min-h-[44px]` mobile touch targets, `100dvh` scrollable modals, `.orbit-select`, `autocomplete="off"`, no `<datalist>`, no white button backgrounds, and zero clutter on Weekly Check-in Board rows/cards.
- **Widget Contract**: `WidgetHabitItem` is strictly locked at **13 top-level keys**. `mobile/scriptable/habit-widget.js` must stay JavaScriptCore-safe (no `?.`, `??`, `toISOString()`, `LinearGradient`, DOM, `fetch`; single `BASE_URL`).
- **Deployment & Networking**: Loopback only (`127.0.0.1:${HOST_PORT:-8000}:8000`). Do **not** hijack Tailscale `:443` (sibling apps share `8001–8003`); serve on `--https=8000`. Never commit `.env` or OAuth secrets.
- **Git Safety**: Never run `git reset --hard`, `git clean -fd`, or `--no-verify`.

## 5. Canonical Commands

```bash
bash .agents/hooks/verify_gate.sh               # Full Harness v2 gate (pre-commit)
.venv/bin/pytest -v                             # Backend & streak unit/API suite
node tests/test_frontend_interactions.mjs       # Import-graph Check #9 + UI checks
node tests/test_scriptable_widget.mjs           # Mocked Scriptable widget suite
python3 .agents/hooks/memory_check.py           # Hot-path line budgets
python3 .agents/hooks/boundary_guard.py check --agent builder
python3 .agents/hooks/loop_guard.py start|tick <task> [gate]
docker compose up -d --build                    # Rebuild & restart local container
```

## 6. Retired Features (Do Not Reintroduce)

`M10.2` (`/api/review`, `#reviewCard`), `All | Remaining` filter toggle, Chrome MV3 `extension/`, `focus_timer`, `limit`, `Time` evolution chart/tab, Pomodoro mini-player, and Document PiP.
