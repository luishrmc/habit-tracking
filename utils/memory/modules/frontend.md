---
module: frontend
status: verified
sources:
  - frontend/index.html sha256=b3390351491319727c6f06db59aa400630d77b2d7efaba4ff5aecb5e2f65f6ec
  - frontend/styles.css sha256=ba280993baad1b8849dd45c8b3ff8638418a52392f432f732feae8bb9fae12ec
  - frontend/js/main.js sha256=c83880beebe519b67d7be599750881dbb7d308c06ba6f948e6566ea5fcb0aa70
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
