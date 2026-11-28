---
module: frontend
status: verified
sources:
  - frontend/index.html sha256=a0bfef352fe29597ad7c48b0c8d428b9ecb89ea9d7684593bb9f41bc64b73e28
  - frontend/styles.css sha256=935c9426860317fcba930c13efa280b91c8ad70719742bc0019cf9baf461b636
  - frontend/js/main.js sha256=960c6e59d489d576ea630954bcb4c934cd63aaeaf229a3673b1b1ceca5e86482
  - frontend/js/api.js sha256=e110644460d7809bb7f1251ae5e37297ddc45cb04f1b8d2b99dd552426074262
  - frontend/js/state.js sha256=c09266f890ae44b1c4e5bf9c2f2fc4b0ed1ef20961615644ddc315f2215685fd
  - frontend/js/charts.js sha256=30e88ee2fcfdf2babab5cd8eb4b71cb0a8485bd117bddd97db4322ea1c9fed18
gates_passed: [pytest]
---

# Frontend Module Digest

## ES Module Architecture (`frontend/js/`)
- `config.js`: `EMOJI_OPTIONS`, `CATEGORIES`, `COLOR_PALETTES`.
- `dates.js`: `getTodayNoon()`, `toDateKey()`, `addDays()`, `getWeekDays()`.
- `api.js`: Relative `/api/...` client (`fetchHabits`, `fetchStats`, `createHabit`, `archiveHabit`, `toggleLog`, `completeAllToday`, `resetDemoSeed`).
- `state.js`: `state`, `initTheme()`, `toggleTheme()` (`orbit_theme_v1` in `localStorage`).
- `charts.js`: `renderWeeklyBarChart()`, `renderStreakComparisonChart()` (in-place `.update()`).
- `ui/`: `kpis.js`, `matrix.js`, `modal.js`, `toast.js` using `data-action` event delegation.
- `main.js`: Bootstrap, `refreshDashboard()`, and delegated event handlers.
