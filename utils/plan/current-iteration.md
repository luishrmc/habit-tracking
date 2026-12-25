# Current Iteration: I25 — Full Documentation & Memory Sync (Docs-Only)

- **Iteration ID:** `iter-2026-12-25-25`
- **Milestone:** `M9 — Post-I24 Documentation Sync`
- **Base HEAD:** `21e45c0`

## Scope (Documentation Only — Zero App Code Changes)
- Rewrite `README.md` for the phone-first architecture, 8 habit types, retired features, verified 23 API routes, `.agents/` harness, and resolve `KI-002`.
- Update `docs/google-calendar-setup.md` with verified Google Cloud Console (`Google Auth platform → Branding / Audience / Clients`) steps, security note, troubleshooting (`403 access_denied`, greyed-out Publish button, `Sync Now`), iPhone 12 calendar visibility, and Pi migration.
- Update `mobile/scriptable/README.md` (Large 2-col, `top_streak_unit`, Small `args.widgetParameter`, Shortcuts recipes, removed stale `"timer controls"` wording).
- Create `docs/operations.md` (WAL-safe `scripts/backup-db.sh`, JSON export/import, Ubuntu → Pi `linux/arm64` checklist, I24 behavioral verification lesson).
- Refresh `utils/memory/INDEX.md`, `utils/memory/known-issues.md`, `utils/plan/STATUS.md`, and `utils/plan/milestones.md`.
- Read-only check of `GEMINI.md` for stale references without touching the unstaged `Gemini 4 Hydrogen → Helium` rename.
