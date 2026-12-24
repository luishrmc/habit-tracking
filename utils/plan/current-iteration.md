# Iteration Plan: `iter-2026-12-24-07` (M5 / I7 — Read-Only Cached Widget, Speed & PWA)

## Toggle Latency Audit
- **Before:** Clicking a positive habit triggered 5 HTTP requests across 3 serial RTTs (`POST /api/logs` → parallel `GET /api/habits`, `GET /api/stats`, `GET /api/categories` → `GET /api/usage/history`), zero UI change until complete, full DOM wipe (`innerHTML`), and uncompressed static assets (`/` 41.8KB, `/styles.css` 12.8KB, `/js/main.js` 25.0KB, all `no-store`).
- **After:** Optimistic UI updates matrix cell, `today_completed`, `today_pct`, and `weekly_checks` immediately in place (`patchMatrixInPlace` + `renderKPIs`) before awaiting `POST /api/logs`, with rollback + amber toast on failure and `pendingToggles` double-click guard. `GZipMiddleware(minimum_size=500)` compresses responses and static assets use `public, max-age=300, must-revalidate` (HTML `no-cache, must-revalidate`; `/api/widget/summary` stays strictly `no-store`).

## Scoped Changes
- `backend/main.py`: `GZipMiddleware(minimum_size=500)` + `set_static_cache_headers`.
- `mobile/scriptable/habit-widget.js` + `README.md`: Read-only widget (`w.url = BASE_URL`), `FileManager.local()` cache (`orbit-widget-cache.json`, `Cached · HH:MM`), `When Interacting: Open URL`, PWA tab-sprawl note.
- `frontend/js/main.js`: Optimistic `handleToggleDate` with rollback & `pendingToggles`.
- `frontend/manifest.webmanifest` + `frontend/index.html`: `"scope": "/"` + iOS standalone PWA meta tags.
