---
module: frontend
status: verified
sources:
  - frontend/index.html sha256=bd57b763fa60fcd7e8279f6bc77d816d038ddf44f6d55ce6838b001118c4d1e6
  - frontend/styles.css sha256=2fe6135dceff8e7ebe7dada1f21034f429c59f56b9ba04b62ba8836a0c440b35
  - frontend/js/main.js sha256=28605ad93581452cba803946079d80df478eceda92115222848cb820426663f4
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
