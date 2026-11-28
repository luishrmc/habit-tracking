---
module: frontend
status: verified
sources:
  - frontend/index.html sha256=5b9243f56130123cada61ebc95df42db70928c39fb9195600b299804d68daced
  - frontend/styles.css sha256=f652eccd61c9810bd172a43ac5790dac521ce3eb28e233fc6737ee1898f8dd96
  - frontend/js/main.js sha256=ef0baf64b674ff610c31958e38cc3800960a87c9f93a0c071e23eb19000c2f74
  - frontend/js/api.js sha256=f18722e44348e9a596b591e426b5731ba61058486b16ee6b195428a670afd264
  - frontend/js/state.js sha256=e025f60eb4a77570b24884231bc884e7808d27822eb28c3a60208f23a0716bbf
  - frontend/js/charts.js sha256=f9ed6ebdb9908588001f0b32a82d6d9594ca60a8aa09451a595b525df16adb0d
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
