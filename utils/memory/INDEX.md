# Memory Index (`habit-tracking`)

Last Updated: 2026-12-26

## Core Logs
- [decisions.md](decisions.md) — Append-only Architectural Decision Records (`ADR-001`..`ADR-028`)
- [known-issues.md](known-issues.md) — Verified quirks, test warnings, and mitigations (`KI-002` & `KI-003` resolved; `KI-001` & `KI-004` open)
- [../plan/STATUS.md](../plan/STATUS.md) — Current milestone (`M11` complete, `?v=i31`), completed work, and next actions
- [../plan/milestones.md](../plan/milestones.md) — Full roadmap (`M1`–`M11` complete; `M10.2` intentionally dropped)

## Module Digests (`utils/memory/modules/`)
- [backend.md](modules/backend.md) — FastAPI routes (23), SQLite WAL/FK, streak engines, GCal sync (`verified`)
- [frontend.md](modules/frontend.md) — Orbit mobile-first PWA, `/api/...` client, Chart.js, GCal UI (`verified`)
- [tests.md](modules/tests.md) — Isolated `tmp_path` fixtures, unit, API, mocked GCal & Node DOM-mock suites (`verified`)

## Key Guides
- [../../README.md](../../README.md) — Phone-first overview, 8 habit types, retired features, 23 API routes
- [../../docs/google-calendar-setup.md](../../docs/google-calendar-setup.md) — Verified Google Cloud Console OAuth guide & troubleshooting
- [../../docs/operations.md](../../docs/operations.md) — WAL-safe backups, export/import, Pi migration, I24 verification lesson
- [../../mobile/scriptable/README.md](../../mobile/scriptable/README.md) — Large 2-col & Small single-habit Scriptable 1.8+ widget & Shortcuts

## Active Handoffs
- None (`M9` + `I24` bugfix + `I25` docs sync complete; ready for next milestone)
