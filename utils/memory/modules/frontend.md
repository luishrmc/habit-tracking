---
module: frontend
status: verified
sources:
  - frontend/index.html sha256=5a67d9abe7ca53db8605c01035258e316da5a86b6000e9d6d5eabc96dd4119ac
  - frontend/styles.css sha256=f652eccd61c9810bd172a43ac5790dac521ce3eb28e233fc6737ee1898f8dd96
  - frontend/app.js sha256=f9ce7ea9a4534e4b787f8fc7a0b64062b1cb3aa2d1b0bf10b3b9d45a0a395690
gates_passed: [pytest]
---

# Frontend Module Digest

## Key Interfaces
- `frontend/index.html`: Orbit dashboard layout, KPI cards, category filters, check-in matrix, Chart.js canvases, Add Habit modal.
- `frontend/styles.css`: Scrollbars, `.animate-pop`, `.flame-active`, `.bar-transition`, `.chart-container`.
- `frontend/app.js`: `refreshDashboard()`, `toggleHabitDate()`, `completeAllToday()`, `deleteHabit()`, `resetDemoData()`, `renderWeeklyBarChart()`, `renderStreakComparisonChart()`, `toggleTheme()`.
