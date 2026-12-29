---
name: frontend-chartjs
description: Conventions for Orbit's native ES-module frontend, relative /api/... client, uniform ?v= cache-busting, and in-place Chart.js updates.
---

# Frontend & Chart.js Skill

1. **Same-Origin Relative API (`frontend/js/api.js`)**: Always use relative `/api/...` URLs and pass browser local `today` (`YYYY-MM-DD`, never `toISOString()`).
2. **Uniform Cache-Busting**: Keep `?v=<token>` identical across `frontend/index.html` and every local ES module import inside `frontend/js/**/*.js` (enforced by Check #9 in `tests/test_frontend_interactions.mjs`).
3. **Chart.js In-Place Updates**: Reuse chart instances and call `chart.update('none')` on background refreshes.
4. **XSS & Event Delegation**: Escape user-entered text via `escapeHtml()` and wire interactions using literal `data-action` attributes.
