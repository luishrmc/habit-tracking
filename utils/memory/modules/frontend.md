---
module: frontend
status: verified
sources:
  - frontend/index.html sha256=99451f831c139c6744a3f313bced96b7f54ba59fd2b545620762b766f5d61e68
  - frontend/styles.css sha256=f4f18f3169fd8079650b84a4c717c97c1ab1eee9cb6f5ee68266d35d56ecc9b7
  - frontend/js/main.js sha256=cd6c719f2ac729c8cf7720c4ef2b6e158bf70ef36bfcc55d8911b4eee32c0bfd
  - frontend/js/api.js sha256=c22842a0b139b17c4171f729e3fcf4a766626c49ff89253ad9099af985f46d25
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
