---
module: frontend
status: verified
sources:
  - frontend/index.html
  - frontend/styles.css
  - frontend/manifest.webmanifest
  - frontend/js/
gates_passed: [test_frontend_interactions, design_audit_gate]
---

# Frontend Module Digest

- Native ES-module mobile-first PWA (`13` JS files, `23` local imports, current uniform token `?v=i34`).
- `frontend/js/api.js`: Relative `/api/...` client, `setNetworkStatusHandler` for `#offlineBanner`, `setRestDayAll`, `exportBackup`, `importBackup`.
- `frontend/js/main.js`: Startup deep links (`?habit=<id>`, `?open=badges` + `replaceState`), morning `#yesterdayGraceStrip` (hour `< 12`), `#backupModal` (Download + Restore with `#restoreConfirmPanel` guard), `#habitActionModal` (single + global Rest Day toggles).
- `frontend/js/ui/`: `matrix.js` (decluttered `I28.1` board), `badges_modal.js` (3 Trophy Room tabs), `archived_modal.js`, `modal.js`, `kpis.js`, `select.js`, `toast.js`.
- Dark launch aligned (`theme-color` / `background_color` `#0f172a`, `--orbit-*` tokens).
