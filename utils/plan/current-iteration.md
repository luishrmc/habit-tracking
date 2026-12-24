# Iteration Plan: `iter-2026-12-24-06` (M5 / I6 — Stale Widget Fix & Interactive Toggles)

## Evidence & Root Cause
- Live `curl -si https://g15.tail41ba90.ts.net:8000/api/widget/summary` confirmed backend was up to date (`4/6 · 67%`, `Dental floss` streak `1`), proving Bug 1 was client/HTTP caching + missing `refreshAfterDate` on iOS WidgetKit rather than a DB mismatch.
- `GET /api/widget/summary` lacked `Cache-Control: no-store` headers.
- `habit-widget.js` was strictly read-only (`widget.url = BASE_URL`), lacked `refreshAfterDate`, cache-busting query param, and `Updated HH:MM` timestamp.

## Scoped Implementation
- **`backend-agent`**: `Cache-Control: no-store, no-cache, must-revalidate` (+ `Pragma: no-cache`, `Expires: 0`) on `GET /api/widget/summary`; optional `completed_date` on `POST /api/logs` defaulting to server-local `TZ=America/Sao_Paulo` date.
- **`frontend-agent`**: Cache-busting `?_t=<ms>`, `refreshAfterDate` (+5m), local `formatLocalTime()`, `args.widgetAction` (`toggle:<id>`) + `row.addButton(...)` for `positive` habits (`header.url = BASE_URL` for browser launch), Large widget card spacing, `README.md` `When Interacting: Run Script` instructions, and responsive mobile header wrap in `frontend/index.html`.
- **`test-runner-agent`**: Tests for cache headers + optional `completed_date` toggle (positive & limit/focus rejection), `node --check`, Docker rebuild + live HTTPS probe, and `bash .gemini/hooks/verify-iteration.sh`.
- **`critic-agent`**: Final read-only review of evidence, JavaScriptCore safety, toggle flow, and desktop regression safety.
