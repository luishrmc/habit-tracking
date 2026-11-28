---
module: frontend
status: verified
sources:
  - frontend/index.html sha256=1896afa6af25753811a69c64fedb0c972599283462a6ee0c5f659f27ed7f1e62
  - frontend/styles.css sha256=f652eccd61c9810bd172a43ac5790dac521ce3eb28e233fc6737ee1898f8dd96
  - frontend/js/main.js sha256=b50e719f561a02b186dd2641528382c6da76a3d47456b6eed8ff0e3961d4ed76
  - frontend/js/api.js sha256=c972a74f8568a4a2973ec6d252672b3a03205b73e0ef4545042604f852f9b95b
  - frontend/js/state.js sha256=c10ecd427570ba1310c704f7aa533813331db4106d8ee9dac8922759ea082fa6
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
