# Project Status (`habit-tracking`)

## Current Phase
- **Active Milestone**: `M5 — Remote Access, ARM64 Docker Portability & Scriptable Widget`
- **Last Completed**: `I5 (iter-2026-12-24-05) — Scriptable polish, live container healthy, verify-iteration passing (pending user sudo tailscale serve + iPhone 12 5G test)`

## Next Actions
1. Run on host: `sudo tailscale set --operator=$USER` (once) or `sudo tailscale serve --bg --https=8000 http://127.0.0.1:8000`.
2. Probe `https://g15.tail41ba90.ts.net:8000/api/health`, `/api/widget/summary`, and `/` from iPhone 12 over 5G.
3. Import `mobile/scriptable/habit-widget.js` into Scriptable 1.8+ and verify Home Screen widget + Safari PWA.
