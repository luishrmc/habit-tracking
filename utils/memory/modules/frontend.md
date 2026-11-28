---
module: frontend
status: verified
sources:
  - frontend/index.html sha256=f7f03d17c4f6243e4eb75489de6843c193e49faad7a9c6436ff156f6de745a25
  - frontend/styles.css sha256=935c9426860317fcba930c13efa280b91c8ad70719742bc0019cf9baf461b636
  - frontend/js/main.js sha256=ff820847830578914606a07f0dff8b974fd92c72e299179cd254c06310c987a4
  - frontend/js/api.js sha256=498765166990dc1e182dc0d60308a5939b5e7219c31af261575d670493de78d1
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
