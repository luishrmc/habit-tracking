---
module: frontend
status: verified
sources:
  - frontend/index.html sha256=4a00fb99608673cdf35bdac9a0b173788be0dae118c57a691d26e3545933b356
  - frontend/styles.css sha256=0cb7ae515fd38cbc0cb6702262cb0d4969cc31d66f5b5151f45f49db0710ee17
  - frontend/js/main.js sha256=92ca54234d8d448193b4a4dac015715db2f0ba2a3ffe7ce3cce1735555e13672
  - frontend/js/api.js sha256=c22842a0b139b17c4171f729e3fcf4a766626c49ff89253ad9099af985f46d25
  - frontend/js/state.js sha256=c09266f890ae44b1c4e5bf9c2f2fc4b0ed1ef20961615644ddc315f2215685fd
  - frontend/js/charts.js sha256=e0d0ef3df3135bc60935a3e90b609a70909e1889d43c9531dcd49343b21ea591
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
