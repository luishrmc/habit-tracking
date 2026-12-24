export function renderKPIs(stats, viewMode = 'week') {
    const isMonth = viewMode === 'month';
    document.getElementById('kpiPeriodTitle').textContent = isMonth ? 'Month Rate' : 'Week Rate';
    document.getElementById('kpiPeriodSubtitle').textContent = isMonth
        ? 'Month completion'
        : 'Week completion';

    document.getElementById('statTodayCount').textContent = `${stats.today_completed}/${stats.today_total}`;
    document.getElementById('statTodayStatus').textContent = `${stats.today_pct}%`;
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
