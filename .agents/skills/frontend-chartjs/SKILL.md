---
name: frontend-chartjs
description: Conventions for Orbit's vanilla HTML/CSS/JS dashboard, relative /api/... client, and in-place Chart.js updates.
---

# Frontend & Chart.js Skill

## Invariants

1. **Same-Origin Relative API (`frontend/app.js`)**:
   - Always call `/api/habits`, `/api/logs`, `/api/logs/complete-all`, `/api/stats`, `/api/seed` using relative URLs.
   - Pass browser local `today` (`YYYY-MM-DD` from `toDateKey(getTodayNoon())`) and `week_offset` (`<= 0`).
2. **Chart.js In-Place Updates**:
   - Reuse `weeklyChartInstance` and `streakChartInstance` and call `.update()` instead of recreating `new Chart(...)` on every click.
   - Sync chart tick/grid colors when `toggleTheme()` switches dark/light mode.
3. **XSS & UX Safety**:
   - Escape all user-entered habit names/categories via `escapeHtml()` before inserting into HTML templates.
   - Never persist habit/log state in `localStorage`.
