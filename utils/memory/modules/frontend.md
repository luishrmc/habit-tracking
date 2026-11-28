---
module: frontend
status: verified
sources:
  - frontend/index.html sha256=9d1a8c459c3a98db9ed58901c5c7a825b5391c4d585472ba8f66a9ec12c2df7c
  - frontend/styles.css sha256=75fa88ec691ba5727e78c30e039139d7f584f41c2f5212b986e9f2f421477e63
  - frontend/js/main.js sha256=544fdebd78bb3fdc41d310c41be0350bf2f0ecf06db1c2234eb473da7a185a15
  - frontend/js/api.js sha256=c22842a0b139b17c4171f729e3fcf4a766626c49ff89253ad9099af985f46d25
  - frontend/js/state.js sha256=c09266f890ae44b1c4e5bf9c2f2fc4b0ed1ef20961615644ddc315f2215685fd
  - frontend/js/charts.js sha256=389a8504a58782a7ac160a5120c565a8093a8804c9f648358fc443067d3fb446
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
