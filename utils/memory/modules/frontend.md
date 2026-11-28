---
module: frontend
status: verified
sources:
  - frontend/index.html sha256=57c5cade03df64f645868b874c2d0178fcee1eb354ffc97b4a65674204093235
  - frontend/styles.css sha256=b00a2de1a112ed5d303661c8ebff760109d06e2211fdc75583950738d0d11a41
  - frontend/js/main.js sha256=8f7f29f9721b5eb351675e19d2cf81df9a576417066d381df813c93b925d1b1a
  - frontend/js/api.js sha256=c22842a0b139b17c4171f729e3fcf4a766626c49ff89253ad9099af985f46d25
  - frontend/js/state.js sha256=c09266f890ae44b1c4e5bf9c2f2fc4b0ed1ef20961615644ddc315f2215685fd
  - frontend/js/charts.js sha256=aaca63c7120b2f5d8ef72677651fe492fba562f4e491b5e5c0205402b1e09fef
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
