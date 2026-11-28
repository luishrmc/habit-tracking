export function renderKPIs(stats, viewMode = 'week') {
    const isMonth = viewMode === 'month';
    document.getElementById('kpiPeriodTitle').textContent = isMonth ? 'Monthly Rate' : 'Weekly Rate';
    document.getElementById('kpiPeriodSubtitle').textContent = isMonth
        ? 'Selected month efficiency'
        : 'Selected week efficiency';

    document.getElementById('statTodayCount').textContent = `${stats.today_completed}/${stats.today_total}`;
    document.getElementById('statTodayStatus').textContent = `${stats.today_pct}% done`;
    document.getElementById('todayRingProgress').setAttribute('stroke-dasharray', `${stats.today_pct}, 100`);

    document.getElementById('statWeeklyPct').textContent = `${stats.weekly_pct}%`;
    document.getElementById('statWeeklyChecks').textContent = `${stats.weekly_checks} logged`;

    document.getElementById('statActiveStreak').textContent =
        `${stats.top_active_streak} ${stats.top_active_streak === 1 ? 'day' : 'days'}`;
    document.getElementById('statActiveStreakHabit').textContent = stats.top_active_habit;

    document.getElementById('statBestStreak').textContent =
        `${stats.top_best_streak} ${stats.top_best_streak === 1 ? 'day' : 'days'}`;
    document.getElementById('statBestStreakHabit').textContent = stats.top_best_habit;
}
