# Memory Index (`habit-tracking`)

Last Updated: 2026-12-26

## Core Logs
- [decisions.md](decisions.md) — Append-only Architectural Decision Records (`ADR-001`..`ADR-028`)
- [known-issues.md](known-issues.md) — Verified quirks, test warnings, and mitigations (`KI-002` & `KI-003` resolved; `KI-001` & `KI-004` open)
- [../plan/STATUS.md](../plan/STATUS.md) — Baseline `d453c25` (`M9`–`M11` complete, `?v=i31`, `88` pytest, `12/12` frontend, `14/14` widget tests)
- [../plan/milestones.md](../plan/milestones.md) — Full roadmap (`M1`–`M11` complete; `M10.2` intentionally dropped)

## Module Digests (`utils/memory/modules/`)
- [backend.md](modules/backend.md) — FastAPI routes (26), SQLite WAL/FK, streak engines, badges, GCal sync (`verified`)
- [frontend.md](modules/frontend.md) — Orbit mobile-first PWA, `/api/...` client, Chart.js, Badges & GCal UI (`verified`)
- [tests.md](modules/tests.md) — Isolated `tmp_path` fixtures, unit, API, mocked GCal, badges, Node DOM-mock & Scriptable suites (`verified`)

## Key Guides
- [../../README.md](../../README.md) — Phone-first overview, 8 habit types, retired/dropped features, 26 API routes
- [../../docs/google-calendar-setup.md](../../docs/google-calendar-setup.md) — Verified Google Cloud Console OAuth guide & troubleshooting
- [../../docs/operations.md](../../docs/operations.md) — WAL-safe backups, export/import, Pi migration, I24/I28/I33 verification lessons
- [../../mobile/scriptable/README.md](../../mobile/scriptable/README.md) — Small/Medium/Large `2×` LoL-crest Scriptable 1.8+ widget & Shortcuts

## Active Handoffs
- None (Phase 1 docs/memory sync complete at `d453c25`; M9–M11 closed out)
