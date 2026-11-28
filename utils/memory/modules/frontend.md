---
module: frontend
status: verified
sources:
  - frontend/index.html sha256=c93cc6876cd73a05bd21213f50d6741066633148553e10808748dee07f105db9
  - frontend/styles.css sha256=bbc0ce5801c502f83bc0616985c03da02aa3be42fcf8f1bb377b4edda13970fa
  - frontend/js/main.js sha256=cd6c719f2ac729c8cf7720c4ef2b6e158bf70ef36bfcc55d8911b4eee32c0bfd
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
