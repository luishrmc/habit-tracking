---
module: frontend
status: verified
sources:
  - frontend/index.html sha256=8d8a2dbec7191698c30d1dbfa1b524165abe80bac0cb0cea6cceb420d0abdc4b
  - frontend/styles.css sha256=f652eccd61c9810bd172a43ac5790dac521ce3eb28e233fc6737ee1898f8dd96
  - frontend/js/main.js sha256=e92ae259e54e826e734900e5ef3e1a5f1ba06360213cee0c32932e3e198195f4
  - frontend/js/api.js sha256=f4154051e667d4a396d08a6531e16ed9d9bff507ede1ad258addeb0c158e50e9
  - frontend/js/state.js sha256=e8534a5545b32b417ed2954aaf375b2997b5cf3eeb52a990ce1bd0455c4bc1fb
  - frontend/js/charts.js sha256=d0a9e8a1e2299da68fee9e959706f6e8e94ed860875c654d1c3421b09b689b8f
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
