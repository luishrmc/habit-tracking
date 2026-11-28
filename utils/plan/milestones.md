# Milestone Roadmap (`habit-tracking`)

## M1: Core Full-Stack Application & Verification (Done)
- [x] SQLite schema, WAL/FK pragmas, `DB_PATH` isolation (`backend/database.py`)
- [x] Streak engine & Monday-based weekly stats (`backend/models.py`)
- [x] FastAPI REST API + static `/` mount (`backend/main.py`)
- [x] Idempotent 60-day seeder (`backend/seed.py`)
- [x] Orbit UI + Chart.js integration (`frontend/`)
- [x] Pytest unit & integration suite (`tests/`, 13 passing)
- [x] Multi-agent `.agents/` harness, hooks, skills, and `GEMINI.md`

## M2: Iterative Application Polish (Active — User-Feedback Driven)
- [ ] Run local Ubuntu dev server and collect user feedback on UI/UX, habit editing, archiving view, or analytics
- [ ] Plan & implement requested enhancements via `/kickoff-grill` -> 3-Gate Convergence Loop

## M3: Docker Packaging (Deferred)
- [ ] Author `Dockerfile` and `docker-compose.yml` with volume-mounted `DB_PATH` and healthcheck
