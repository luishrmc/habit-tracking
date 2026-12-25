# Habit Orbit — Mobile-First Habit Tracking Dashboard

Self-hosted, local-first habit tracker designed for **iPhone 12 (Safari standalone PWA + Scriptable 1.8+ widget)** and desktop browsers over **Tailscale Serve HTTPS** — running in Docker Compose on Ubuntu today and ready to migrate cleanly to a **Raspberry Pi (`linux/arm64`)** with zero code rewrites.

- **Guides:** [Scriptable Widget & Shortcuts](mobile/scriptable/README.md) · [Google Calendar Sync Setup](docs/google-calendar-setup.md) · [Operations, Backups & Pi Migration](docs/operations.md)

---

## Stack & Architecture

- **Backend:** FastAPI + Pydantic + SQLite (`PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`), single container (`python:3.12-slim`, `TZ=America/Sao_Paulo`, loopback `127.0.0.1:${HOST_PORT:-8000}:8000`).
- **Frontend:** Zero-build vanilla HTML, CSS (`--orbit-*` dark tokens), native ES modules (`frontend/js/`), and Chart.js (`Rate | Streaks` tabs) served same-origin at `/` with relative `/api/...` calls.
- **Remote Access:** Private tailnet-only HTTPS via **Tailscale Serve** (`https://g15.tail41ba90.ts.net:8000` → `http://127.0.0.1:8000`). Never hijack `:443` (sibling host apps use `8001`–`8003`).
- **Integrations:** Read-only Scriptable 1.8+ Home Screen widget (`GET /api/widget/summary`), iOS Shortcuts reminders (`GET /api/reminders`), and optional one-way **Google Calendar sync** into a dedicated `"Habit Orbit"` secondary calendar (`calendar.app.created`).

---

## 8 Live Habit Types

| Type | Purpose | Check-In / Badge |
|---|---|---|
| `positive` | Daily yes/no habit | One-tap check-in (`d` streak) |
| `book` | Page-based reading tracker | Deterministic `p. X–Y` / `Finished` |
| `scheduled` | Flexible weekly quota (`X×/week`) | Mon–Sun grace period (`Xw` streak, `3/4 wk`) |
| `milestone` | Unit/lesson course tracker | Shared range math (`Lesson X–Y` / `Completed`) |
| `counter` | Daily numeric target | `+step` / exact set / reset (`5/8`) |
| `checklist` | Routine sub-tasks (2–10 items) | Action sheet toggles (`2/3`) |
| `clean_streak` | Abstinence tracking | Passive clean days + slip/note (`12d`) |
| `rating` | Daily 1–5 score | Thumb pills (`4/5`) |

### Mobile-First Daily Workflow
- Phone-native **Week** (7 thumb pills) and **Month** (Monday-aligned calendar) cards alongside the desktop sticky check-in table.
- **`All | Remaining (N)`** segmented filter beside the category pills for fast one-tap triage of incomplete habits.
- Compact **Google Calendar status bar (`#gcalStatusBar`)** showing `Calendar Connected` / `Calendar Needs Setup` / `Calendar Off`, a **`Sync Now`** button, and subtle `📅 HH:MM` chips on synced habits.
- Custom categories (max 5, safe reassignment on delete), `100dvh` scrollable modals with `16px` anti-zoom inputs, and `Rate | Streaks` chart tabs.

### Retired Features (Do Not Reintroduce)
The following legacy features have been permanently removed (`ADR-022`, `ADR-023`):
- Chrome MV3 `extension/` and `chrome-extension://` CORS origins
- `focus_timer` and `limit` habit types (`domain_usage` / `focus_logs` ignored safely on existing DBs)
- Floating Pomodoro mini-player (`frontend/js/pomodoro.js`, `mini_window.js`)
- `Time` evolution chart/tab

---

## Repository Structure

```text
habit-tracking/
├── GEMINI.md                     # Workspace directives, invariants, and harness rules
├── requirements.txt              # FastAPI, Uvicorn, Pydantic, Google Calendar client, Pytest
├── Dockerfile                    # Multi-arch python:3.12-slim container image
├── docker-compose.yml            # Loopback binding, /data volume, TZ, healthcheck
├── .env.example                  # Environment template (never commit .env)
├── backend/
│   ├── database.py               # SQLite WAL/FK setup, DB_PATH resolution, idempotent migrations
│   ├── models.py                 # Pydantic schemas, streak engines, range math
│   ├── gcal_sync.py              # Fail-soft one-way Google Calendar sync (secondary calendar only)
│   ├── main.py                   # FastAPI routes (23 endpoints), GZip, cache headers, static mount
│   └── seed.py                   # Idempotent 60-day sample seeder
├── frontend/
│   ├── index.html                # Semantic PWA layout, Week/Month views, modals, #gcalStatusBar
│   ├── styles.css                # --orbit-* dark design tokens, mobile anti-zoom, sticky table
│   ├── manifest.webmanifest      # Standalone Safari PWA manifest
│   └── js/                       # Native ES modules (api, charts, config, dates, main, state, ui/*)
├── mobile/scriptable/
│   ├── habit-widget.js           # Read-only Large 2-col & Small single-habit Scriptable 1.8+ widget
│   └── README.md                 # Widget setup, args.widgetParameter, iOS Shortcuts recipes
├── scripts/
│   ├── backup-db.sh              # WAL-safe sqlite3 .backup snapshot script with retention
│   ├── setup-gcal-auth.py        # One-time local Desktop OAuth setup (0600 token)
│   └── install-git-hooks.sh      # Installs .git/hooks/pre-commit gate
├── docs/
│   ├── google-calendar-setup.md  # Verified Google Cloud Console walkthrough & troubleshooting
│   └── operations.md             # Backups, export/import, Pi migration, verification rules
├── tests/
│   ├── conftest.py               # Isolated tmp_path SQLite fixtures & TestClient
│   ├── test_api.py               # API, widget contract, reminders, export/import, parity tests
│   ├── test_streaks.py           # Streak, scheduled, range, and clean_streak unit tests
│   ├── test_gcal.py              # Strictly mocked Google Calendar tests (zero network calls)
│   └── test_frontend_interactions.mjs  # Node DOM-mock click tests (All/Remaining + Sync Now)
├── .agents/                      # Antigravity CLI agents, skills, hooks, manifest.json
├── .gemini/                      # Iteration verification hook (verify-iteration.sh)
└── utils/
    ├── plan/                     # milestones.md, STATUS.md, current-iteration.md
    └── memory/                   # INDEX.md, decisions.md (ADR-001..ADR-028), known-issues.md
```

---

## API Routes Overview (`backend/main.py`)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Container healthcheck (`{"status": "ok"}`) |
| `GET` | `/api/habits` | List habits (`week`/`month`, `category`, `archived_only`) |
| `POST` | `/api/habits` | Create habit (supports all 8 types + optional GCal fields) |
| `PATCH` | `/api/habits/{habit_id}` | Update habit without altering completion history |
| `POST` | `/api/habits/{habit_id}/restore` | Restore soft-archived habit |
| `DELETE` | `/api/habits/{habit_id}` | Soft-archive (or `?permanent=true` hard delete) |
| `POST` | `/api/logs` | Toggle completion for `positive`, `book`, `scheduled`, `milestone` |
| `POST` | `/api/logs/complete-all` | Complete all eligible habits for today |
| `POST` | `/api/habits/{habit_id}/counter` | Increment, decrement, set, or reset `counter` value |
| `POST` | `/api/habits/{habit_id}/checklist` | Toggle `checklist` sub-task item |
| `POST` | `/api/habits/{habit_id}/slip` | Record or clear `clean_streak` slip + optional note |
| `POST` | `/api/habits/{habit_id}/rating` | Set or clear `rating` (`1..5`) |
| `GET` | `/api/stats` | KPIs, daily rates, and streak comparisons (type-aware) |
| `GET` | `/api/categories` | List categories (max 5) |
| `POST` | `/api/categories` | Create custom category (HTTP 400 at cap) |
| `DELETE` | `/api/categories/{category_id}` | Delete category with safe habit reassignment |
| `GET` | `/api/export` | Full JSON backup (`schema_version`, `categories`, `habits`, `completions`, `habit_log_meta`) |
| `POST` | `/api/import` | Atomic transactional restore from JSON backup |
| `GET` | `/api/widget/summary` | Read-only widget JSON (`no-store`, locked 13-key `WidgetHabitItem`, `top_streak_unit`) |
| `GET` | `/api/reminders` | Read-only incomplete habit summary (`no-store`, for iOS Shortcuts) |
| `GET` | `/api/gcal/status` | Google Calendar connection status (`no-store`) |
| `POST` | `/api/gcal/sync` | Manual one-way full reconciliation to `"Habit Orbit"` calendar |
| `POST` | `/api/seed` | CLI/dev idempotent 60-day seeder (not exposed in UI) |

---

## Quick Start (Docker Compose + Tailscale Serve)

```bash
cp .env.example .env          # Review HOST_PORT, DATA_DIR, TZ (never commit .env)
mkdir -p ~/.local/share/habit-tracking
docker compose up -d --build
tailscale serve --bg --https=8000 http://127.0.0.1:8000
```

- **Local:** `http://127.0.0.1:8000` (OpenAPI docs at `/docs`)
- **Remote (tailnet only):** `https://g15.tail41ba90.ts.net:8000`
- **SQLite DB & Secrets:** `${DATA_DIR:-${HOME}/.local/share/habit-tracking}` mounted to `/data` inside the container.

### Local Dev & Verification

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m backend.seed
.venv/bin/uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000

.venv/bin/pytest -v
node tests/test_frontend_interactions.mjs
bash .gemini/hooks/verify-iteration.sh
```

See [docs/operations.md](docs/operations.md) for WAL-safe backups ([scripts/backup-db.sh](scripts/backup-db.sh)), export/import, and Raspberry Pi migration.
