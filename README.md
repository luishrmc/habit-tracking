# Habit Tracking Dashboard

## Repository Structure

Organizing `habit-tracking` into distinct application, verification, and AI harness directories keeps runtime code separate from agent orchestration files. Antigravity CLI reads governance rules from `GEMINI.md` and persistent task state from `utils/` without mixing planning artifacts into the Python package or static web assets.

```text
habit-tracking/
├── GEMINI.md                     # Global system instructions, invariants, and CLI guardrails
├── README.md                     # Project overview, module map, and local Ubuntu setup
├── requirements.txt              # Pinned Python dependencies (FastAPI, Uvicorn, Pydantic, Pytest)
├── .gitignore                    # Excludes .venv/, caches, and local SQLite database files
├── Dockerfile                    # Single-container runtime definition (Phase 2 packaging)
├── docker-compose.yml            # Container volume, host timezone, and restart policy config
├── .gemini/
│   ├── skills/                   # Modular SKILL.md specs for Plan, Execute, Verify, and Refine
│   └── hooks/                    # Deterministic validation scripts and test gates
├── utils/
│   ├── plan/                     # Milestone specs and ordered task checklists
│   └── memory/                   # Persistent architectural decisions, bug logs, and run history
├── backend/
│   ├── __init__.py               # Package marker
│   ├── main.py                   # FastAPI app instance, REST routes, and static asset mount
│   ├── database.py               # SQLite connection lifecycle, PRAGMA setup, and schema creation
│   ├── models.py                 # Pydantic schemas, streak engine, and weekly chart aggregations
│   └── seed.py                   # Deterministic 60-day sample data generator for local testing
├── frontend/
│   ├── index.html                # Semantic dashboard layout, week controls, and chart canvases
│   ├── styles.css                # Responsive grid layout and dark-theme component styling
│   └── app.js                    # Client state store, relative API fetch calls, and Chart.js updates
└── tests/
    ├── __init__.py               # Package marker
    ├── conftest.py               # Isolated temporary SQLite fixtures and FastAPI TestClient
    ├── test_streaks.py           # Unit tests for streak continuity, grace periods, and date bounds
    └── test_api.py               # Integration tests for habit CRUD, log toggles, and weekly stats

```

Keeping `utils/plan/` and `utils/memory/` at the repository root gives stateless CLI sessions durable context across commits. Application modules stay free of orchestration metadata, while `DB_PATH` configuration in `backend/database.py` allows the exact same Python package to run natively on Ubuntu during development and inside a mounted volume under Docker later.

## Module Responsibilities

### Backend (`backend/`)

* **`backend/database.py`**: Resolves the SQLite database path from the `DB_PATH` environment variable (defaulting to `~/.local/share/habit-tracking/habits.db`), creates parent directories on startup, enables `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL`, and initializes the `habits` and `completions` tables.
* **`backend/models.py`**: Defines Pydantic request and response schemas alongside pure functions for streak calculation and weekly completion rates. Computes current active streaks (allowing an unlogged today if yesterday was completed) and all-time best streaks from local `YYYY-MM-DD` date strings.
* **`backend/main.py`**: Exposes the REST API under `/api/habits`, `/api/logs`, and `/api/stats`, manages database connection dependencies, and mounts `frontend/` at `/` for same-origin static serving.
* **`backend/seed.py`**: Populates the local SQLite database with sample habits and 60 days of varied completion records so charts and streak edge cases can be verified immediately.

### Frontend (`frontend/`)

* **`frontend/index.html`**: Defines the three-part interface consisting of the week navigation header, the seven-day habit check-in matrix, and the two-column Chart.js analytics panel.
* **`frontend/styles.css`**: Implements responsive grid layouts, interactive check-in cell states, modal forms for creating or archiving habits, and dark-mode color variables.
* **`frontend/app.js`**: Maintains client-side week offsets, dispatches relative `fetch()` calls to `/api/...`, updates check-in states immediately upon user interaction, and refreshes Chart.js datasets in place via `chart.update()`.

### Verification (`tests/`)

* **`tests/conftest.py`**: Overrides `DB_PATH` with a temporary file per test function and provides an isolated FastAPI `TestClient` instance.
* **`tests/test_streaks.py`**: Validates consecutive day chains, yesterday grace periods, broken streaks, and duplicate date handling.
* **`tests/test_api.py`**: Exercises habit creation, soft-archiving (`archived_at`), idempotent daily log toggles, and weekly percentage aggregations.

### AI Development Harness (`GEMINI.md`, `.gemini/`, `utils/`)

* **`GEMINI.md`**: Authoritative project context loaded by Antigravity CLI on startup. Enforces local date formatting (`YYYY-MM-DD`), database path isolation, and mandatory test execution before completing tasks.
* **`.gemini/skills/`**: Modular workflow instructions separating architectural planning, backend implementation, frontend updates, and test verification.
* **`.gemini/hooks/`**: Automated shell checks that validate code formatting and run `pytest` after code modifications.
* **`utils/plan/`**: Ordered Markdown blueprints breaking development into discrete, verifiable milestones.
* **`utils/memory/`**: Structured logs capturing architectural decisions (`decisions.md`) and recurring edge cases (`known-issues.md`) across CLI sessions.

## Local Ubuntu Setup

1. Create and activate a Python virtual environment:
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

2. Seed sample data and launch the development server:
```bash
python -m backend.seed
uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

3. Open `http://127.0.0.1:8000` for the dashboard or `http://127.0.0.1:8000/docs` for the OpenAPI schema.
4. Run the verification suite:
```bash
pytest -v
```
5. *(Optional)* Load the Chrome Time-Limit Extension:
   - Open `chrome://extensions/` in Google Chrome, enable **Developer mode**, click **Load unpacked**, and select the [`extension/`](extension/) directory.

## Docker Deployment (Ubuntu)

Run Orbit in a single background container with host-persisted SQLite storage and local Ubuntu timezone alignment:

```bash
mkdir -p ~/.local/share/habit-tracking
docker compose up -d --build
```

- **Dashboard**: `http://127.0.0.1:8000` (bound exclusively to local loopback `127.0.0.1:8000:8000`)
- **SQLite Persistence**: `${HOME}/.local/share/habit-tracking/habits.db` (`DB_PATH=/data/habits.db`)
- **Stop / Restart**: `docker compose down` then `docker compose up -d`

### Standalone Desktop Pomodoro Window
Launch a compact floating Pomodoro window from Ubuntu while the container runs headlessly:

```bash
google-chrome --app=http://127.0.0.1:8000/?view=mini
```

You can also create `~/.local/share/applications/orbit-pomodoro.desktop` with `Exec=google-chrome --app=http://127.0.0.1:8000/?view=mini` to pin it to your Ubuntu launcher. Timer state syncs with the full dashboard via `localStorage` and `/api/focus/sync`.

### Chrome Extension Connectivity with Docker
The unpacked MV3 extension in [`extension/`](extension/) runs in your host Chrome browser and communicates with the containerized FastAPI server over `http://127.0.0.1:8000`:
1. Ensure `extension/manifest.json` includes `"host_permissions": ["http://127.0.0.1:8000/*", "http://localhost:8000/*"]`.
2. FastAPI `CORSMiddleware` allows `chrome-extension://` origins automatically.
3. Load `extension/` via `chrome://extensions/` (**Load unpacked**), then click **Sync Now** in the extension popup to verify connectivity.