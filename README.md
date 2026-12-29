# Habit Orbit — Mobile-First Habit Tracking Dashboard

Self-hosted, local-first habit tracker designed for **iPhone 12 (Safari standalone PWA + Scriptable 1.8+ widget)** and desktop browsers over **Tailscale Serve HTTPS** — running in Docker Compose on Ubuntu today and ready to migrate cleanly to a **Raspberry Pi (`linux/arm64`)** with zero code rewrites.

- **Guides:** [Scriptable Widget & Shortcuts](mobile/scriptable/README.md) · [Google Calendar Sync Setup](docs/google-calendar-setup.md) · [Operations, Backups & Pi Migration](docs/operations.md)

---

## Stack & Architecture

- **Backend:** FastAPI + Pydantic + SQLite (`PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`), single container (`python:3.12-slim`, `TZ=America/Sao_Paulo`, loopback `127.0.0.1:${HOST_PORT:-8000}:8000`).
- **Frontend:** Zero-build vanilla HTML, CSS (`--orbit-*` dark tokens), native ES modules (`frontend/js/`), and Chart.js (`Rate | Streaks` tabs) served same-origin at `/` with relative `/api/...` calls.
- **Remote Access:** Private tailnet-only HTTPS via **Tailscale Serve** (`https://g15.tail41ba90.ts.net:8000` → `http://127.0.0.1:8000`). Never hijack `:443` (sibling host apps use `8001`–`8003`).
- **Integrations:** Read-only Scriptable 1.8+ Home Screen widget (`GET /api/widget/summary`), iOS Shortcuts reminders (`GET /api/reminders`), Automaticity Badges (`GET /api/badges`), Rest Day streak protection, and optional one-way **Google Calendar sync** into a dedicated `"Habit Orbit"` secondary calendar (`calendar.app.created`).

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
- Phone-native **Week** (7 thumb pills) and **Month** (Monday-aligned calendar) cards alongside the desktop sticky check-in table (`table-fixed`, capped sticky habit column).
- **`time_slot` Grouping & Reordering (`I28` / `I28.1`):** Collapsible time-of-day groups with optimistic `↑`/`↓` reorder persisted via `POST /api/habits/reorder`.
- **Rest Day Streak Protection (`M10.3`):** Toggle a shield in the habit action sheet (`POST /api/habits/{id}/rest-day`) to protect streaks neutrally across stats, reminders, and the Scriptable widget (`display_badge: "Rest"`).
- **Automaticity Badges (`M11.1`):** Header trophy button (`#openBadgesBtn`) opens `#badgesModal` — an 8-tier ladder (`3–254d`), 5 themes, 3-stage decay, and comeback progress powered by `GET /api/badges`.
- Compact **Google Calendar status bar (`#gcalStatusBar`, `M9`)** showing `Calendar Connected` / `Calendar Needs Setup` / `Calendar Off`, a **`Sync Now`** button, and subtle `📅 HH:MM` chips on synced habits.
- Custom categories (max 5, safe reassignment on delete), `100dvh` scrollable modals with `16px` anti-zoom inputs, and `Rate | Streaks` chart tabs.

### Retired / Dropped Features (Do Not Reintroduce)
The following legacy or evaluated features have been permanently removed or intentionally dropped (`ADR-022`, `ADR-023`, `M10`):
- Chrome MV3 `extension/` and `chrome-extension://` CORS origins
- `focus_timer` and `limit` habit types (`domain_usage` / `focus_logs` ignored safely on existing DBs)
- Floating Pomodoro mini-player (`frontend/js/pomodoro.js`, `mini_window.js`)
- `Time` evolution chart/tab
- Rolled-back **M10.2** Review Card (`/api/review`, `#reviewCard`, `Avg Rating` trend line)
- Removed `All | Remaining` filter toggle (`I27`)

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
│   ├── main.py                   # FastAPI routes (26 endpoints), GZip, cache headers, static mount
│   ├── badges.py                 # Pure Automaticity Badge engine (8 tiers, 5 themes, decay)
│   └── seed.py                   # Idempotent 60-day sample seeder
├── frontend/
│   ├── index.html                # Semantic PWA layout, Week/Month views, modals, #gcalStatusBar
│   ├── styles.css                # --orbit-* dark design tokens, mobile anti-zoom, sticky table
│   ├── manifest.webmanifest      # Standalone Safari PWA manifest
│   └── js/                       # Native ES modules (api, charts, config, dates, main, state, ui/*)
├── mobile/scriptable/
│   ├── habit-widget.js           # Read-only Small/Medium/Large 2x LoL-crest Scriptable 1.8+ widget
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
│   ├── test_badges.py            # Automaticity badge ladder, decay, comeback, rest-day tests
│   ├── test_frontend_interactions.mjs  # Node DOM-mock & ?v= import-graph tests (12/12)
│   └── test_scriptable_widget.mjs      # Mocked Scriptable widget render tests (14/14)
├── .agents/                      # Antigravity CLI agents, skills, hooks, manifest.json
├── .agents/                      # Harness v2 (manifest, 4 roles, skills, hooks, verify_gate.sh)
└── utils/
    ├── plan/                     # milestones.md, STATUS.md, current-iteration.md
    └── memory/                   # INDEX.md, decisions.md (ADR-001..ADR-028), known-issues.md
```

---

## API Routes Overview (`backend/main.py` — 26 Routes)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Container healthcheck (`{"status": "ok"}`) |
| `GET` | `/api/habits` | List habits (`week`/`month`, `category`, `archived_only`) |
| `POST` | `/api/habits` | Create habit (supports all 8 types + optional GCal fields) |
| `POST` | `/api/habits/reorder` | Atomically persist `time_slot` & `sort_order` ordering |
| `PATCH` | `/api/habits/{habit_id}` | Update habit without altering completion history |
| `POST` | `/api/habits/{habit_id}/restore` | Restore soft-archived habit |
| `DELETE` | `/api/habits/{habit_id}` | Soft-archive (or `?permanent=true` hard delete) |
| `GET` | `/api/export` | Full JSON backup (`schema_version`, `categories`, `habits`, `completions`, `habit_log_meta`) |
| `POST` | `/api/import` | Atomic transactional restore from JSON backup |
| `POST` | `/api/logs` | Toggle completion for `positive`, `book`, `scheduled`, `milestone` |
| `POST` | `/api/habits/{habit_id}/counter` | Increment, decrement, set, or reset `counter` value |
| `POST` | `/api/habits/{habit_id}/checklist` | Toggle `checklist` sub-task item |
| `POST` | `/api/habits/{habit_id}/slip` | Record or clear `clean_streak` slip + optional note |
| `POST` | `/api/habits/{habit_id}/rating` | Set or clear `rating` (`1..5`) |
| `POST` | `/api/habits/{habit_id}/rest-day` | Toggle Rest Day streak protection (`rest_day` in `habit_log_meta`) |
| `POST` | `/api/logs/complete-all` | Complete all eligible habits for today |
| `GET` | `/api/stats` | KPIs, daily rates, and streak comparisons (type-aware) |
| `GET` | `/api/categories` | List categories (max 5) |
| `POST` | `/api/categories` | Create custom category (HTTP 400 at cap) |
| `DELETE` | `/api/categories/{category_id}` | Delete category with safe habit reassignment |
| `GET` | `/api/widget/summary` | Read-only widget JSON (`no-store`, locked 13-key `WidgetHabitItem`, `visual_state`, `featured_badges`) |
| `GET` | `/api/badges` | Read-only Automaticity Badges payload (`no-store`, 8 tiers, decay, comeback) |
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

.venv/bin/pytest -v                    # 88 passed
node tests/test_frontend_interactions.mjs  # 12/12 passed
node tests/test_scriptable_widget.mjs      # 14/14 passed
bash .agents/hooks/verify_gate.sh
```

See [docs/operations.md](docs/operations.md) for WAL-safe backups ([scripts/backup-db.sh](scripts/backup-db.sh)), export/import, and Raspberry Pi migration.
