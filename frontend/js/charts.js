let weeklyChartInstance = null;
let streakChartInstance = null;
let timeEvoChartInstance = null;

function getChartThemeColors() {
    const isDark = document.documentElement.classList.contains('dark');
    return {
        tick: isDark ? '#94a3b8' : '#64748b',
        grid: isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(100, 116, 139, 0.12)',
        bestBar: isDark ? '#475569' : '#cbd5e1'
    };
}

export function renderWeeklyBarChart(stats, viewMode = 'week', { animate = true } = {}) {
    const isMonth = viewMode === 'month';
    const chartTitle = document.getElementById('chartTitle');
    const chartSubtitle = document.getElementById('chartSubtitle');
    if (chartTitle) {
        chartTitle.textContent = isMonth ? 'Monthly Rate' : 'Weekly Rate';
    }
    if (chartSubtitle) {
        chartSubtitle.textContent = isMonth
            ? 'Daily completion · Selected month'
            : 'Daily completion · Mon–Sun';
    }

    document.getElementById('perfectDaysBadge').textContent = `${stats.perfect_days} perfect`;
    document.getElementById('weeklyAvgLabel').textContent = `Avg: ${stats.daily_avg_pct}%`;

    const periodWord = isMonth ? 'month' : 'week';
    const insightEl = document.getElementById('weeklyInsightText');
    if (stats.daily_avg_pct >= 85) {
        insightEl.textContent = `Outstanding consistency this ${periodWord}! Keep riding the momentum.`;
    } else if (stats.daily_avg_pct >= 50) {
        insightEl.textContent = 'Solid progress! One more check-in per day pushes you above 80%.';
    } else {
        insightEl.textContent = 'Focus on small wins today to spark a new streak chain.';
    }

    if (typeof window.Chart === 'undefined') return;
    const canvas = document.getElementById('weeklyBarChart');
    const theme = getChartThemeColors();
    const labels = stats.daily_rates.map(d => d.day_label);
    const values = stats.daily_rates.map(d => (d.is_future ? 0 : d.rate));
    const colors = stats.daily_rates.map(d => {
        if (d.is_future) return 'rgba(148, 163, 184, 0.2)';
        if (d.rate === 100 && d.total_habits > 0) return '#10b981';
        if (d.rate > 0) return '#6366f1';
        return 'rgba(148, 163, 184, 0.25)';
    });
    const maxBarThickness = isMonth ? 14 : 38;

    if (!weeklyChartInstance) {
        weeklyChartInstance = new window.Chart(canvas, {
            type: 'bar',
            data: {
                labels,
                datasets: [{
                    label: 'Completion %',
                    data: values,
                    backgroundColor: colors,
                    borderRadius: isMonth ? 4 : 8,
                    borderSkipped: false,
                    maxBarThickness
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: ctx => {
                                const day = stats.daily_rates[ctx.dataIndex];
                                if (!day) return '';
                                if (day.is_future) return ` ${day.date}: Future day`;
                                return ` ${day.date}: ${day.rate}% (${day.completed_count}/${day.total_habits})`;
                            }
                        }
                    }
                },
                scales: {
                    y: {
                        min: 0,
                        max: 100,
                        ticks: { stepSize: 50, color: theme.tick, callback: v => `${v}%` },
                        grid: { color: theme.grid }
                    },
                    x: {
                        ticks: { color: theme.tick },
                        grid: { display: false }
                    }
                }
            }
        });
    } else {
        weeklyChartInstance.data.labels = labels;
        weeklyChartInstance.data.datasets[0].data = values;
        weeklyChartInstance.data.datasets[0].backgroundColor = colors;
        weeklyChartInstance.data.datasets[0].borderRadius = isMonth ? 4 : 8;
        weeklyChartInstance.data.datasets[0].maxBarThickness = maxBarThickness;
        weeklyChartInstance.options.plugins.tooltip.callbacks.label = ctx => {
            const day = stats.daily_rates[ctx.dataIndex];
            if (!day) return '';
            if (day.is_future) return ` ${day.date}: Future day`;
            return ` ${day.date}: ${day.rate}% (${day.completed_count}/${day.total_habits})`;
        };
        weeklyChartInstance.options.scales.y.ticks.color = theme.tick;
        weeklyChartInstance.options.scales.y.grid.color = theme.grid;
        weeklyChartInstance.options.scales.x.ticks.color = theme.tick;
        weeklyChartInstance.update(animate ? undefined : 'none');
    }
}

export function renderStreakComparisonChart(stats, { animate = true } = {}) {
    if (typeof window.Chart === 'undefined') return;
    const canvas = document.getElementById('streakComparisonChart');
    const wrapper = document.getElementById('streakChartCanvasWrapper');
    const theme = getChartThemeColors();
    const items = stats.habit_streaks;
    const targetHeightPx = `${Math.max(240, items.length * 44)}px`;
    const heightChanged = wrapper ? wrapper.style.height !== targetHeightPx : false;
    if (wrapper && heightChanged) {
        wrapper.style.height = targetHeightPx;
    }
    const labels = items.map(h => `${h.emoji} ${h.name.length > 18 ? `${h.name.slice(0, 17)}…` : h.name}`);
    const currentData = items.map(h => h.current_streak);
    const bestData = items.map(h => h.best_streak);

    if (!streakChartInstance) {
        streakChartInstance = new window.Chart(canvas, {
            type: 'bar',
            data: {
                labels,
                datasets: [
                    {
                        label: 'Current',
                        data: currentData,
                        backgroundColor: '#f59e0b',
                        borderRadius: 6
                    },
                    {
                        label: 'Best Record',
                        data: bestData,
                        backgroundColor: theme.bestBar,
                        borderRadius: 6
                    }
                ]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: ctx => ` ${ctx.dataset.label}: ${ctx.parsed.x} days`
                        }
                    }
                },
                scales: {
                    x: {
                        beginAtZero: true,
                        ticks: { precision: 0, color: theme.tick },
                        grid: { color: theme.grid }
                    },
                    y: {
                        ticks: { color: theme.tick },
                        grid: { display: false }
                    }
                }
            }
        });
    } else {
        streakChartInstance.data.labels = labels;
        streakChartInstance.data.datasets[0].data = currentData;
        streakChartInstance.data.datasets[1].data = bestData;
        streakChartInstance.data.datasets[1].backgroundColor = theme.bestBar;
        streakChartInstance.options.scales.x.ticks.color = theme.tick;
        streakChartInstance.options.scales.x.grid.color = theme.grid;
        streakChartInstance.options.scales.y.ticks.color = theme.tick;
        if (heightChanged) {
            streakChartInstance.resize();
        }
        streakChartInstance.update(animate ? undefined : 'none');
    }
}

export function renderTimeEvolutionChart(evolution, { animate = true } = {}) {
    if (!evolution || typeof window.Chart === 'undefined') return;
    const canvas = document.getElementById('timeEvolutionChart');
    if (!canvas) return;
    const theme = getChartThemeColors();
    const isFocus = evolution.habit_type === 'focus_timer';
    const isHours = evolution.limit_unit === 'hours';
    const unitSuffix = isHours ? 'h' : 'm';
    const divisor = isHours ? 60 : 1;

    const labels = evolution.points.map(p => p.day_label);
    const values = evolution.points.map(p => (p.is_future ? 0 : Number((p.minutes_spent / divisor).toFixed(2))));
    const thresholdMinutes = evolution.target_minutes_per_day ?? evolution.max_minutes_per_day ?? 0;
    const thresholdSeries = evolution.points.map(p => {
        const pointThreshold = typeof p.target_minutes === 'number' ? p.target_minutes : thresholdMinutes;
        return Number((pointThreshold / divisor).toFixed(2));
    });
    const thresholdLabel = isFocus ? 'Daily Target' : 'Daily Limit';
    const colors = evolution.points.map(p => {
        if (p.is_future) return 'rgba(148, 163, 184, 0.2)';
        if (isFocus) return p.met_target ? '#10b981' : '#6366f1';
        return p.exceeded ? '#f43f5e' : '#10b981';
    });

    if (!timeEvoChartInstance) {
        timeEvoChartInstance = new window.Chart(canvas, {
            data: {
                labels,
                datasets: [
                    {
                        type: 'bar',
                        label: 'Time Spent',
                        data: values,
                        backgroundColor: colors,
                        borderRadius: evolution.period === 'month' ? 4 : 8,
                        maxBarThickness: evolution.period === 'month' ? 14 : 38
                    },
                    {
                        type: 'line',
                        label: thresholdLabel,
                        data: thresholdSeries,
                        stepped: 'before',
                        borderColor: '#f59e0b',
                        borderDash: [6, 4],
                        borderWidth: 2,
                        pointRadius: 0,
                        fill: false
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: true, labels: { color: theme.tick, boxWidth: 12 } },
                    tooltip: {
                        callbacks: {
                            label: ctx => ` ${ctx.dataset.label}: ${ctx.parsed.y}${unitSuffix}`
                        }
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        ticks: { color: theme.tick, callback: v => `${v}${unitSuffix}` },
                        grid: { color: theme.grid }
                    },
                    x: {
                        ticks: { color: theme.tick },
                        grid: { display: false }
                    }
                }
            }
        });
    } else {
        timeEvoChartInstance.data.labels = labels;
        timeEvoChartInstance.data.datasets[0].data = values;
        timeEvoChartInstance.data.datasets[0].backgroundColor = colors;
        timeEvoChartInstance.data.datasets[0].borderRadius = evolution.period === 'month' ? 4 : 8;
        timeEvoChartInstance.data.datasets[0].maxBarThickness = evolution.period === 'month' ? 14 : 38;
        timeEvoChartInstance.data.datasets[1].label = thresholdLabel;
        timeEvoChartInstance.data.datasets[1].data = thresholdSeries;
        timeEvoChartInstance.data.datasets[1].stepped = 'before';
        timeEvoChartInstance.options.plugins.legend.labels.color = theme.tick;
        timeEvoChartInstance.options.plugins.tooltip.callbacks.label = ctx =>
            ` ${ctx.dataset.label}: ${ctx.parsed.y}${unitSuffix}`;
        timeEvoChartInstance.options.scales.y.ticks.color = theme.tick;
        timeEvoChartInstance.options.scales.y.ticks.callback = v => `${v}${unitSuffix}`;
        timeEvoChartInstance.options.scales.y.grid.color = theme.grid;
        timeEvoChartInstance.options.scales.x.ticks.color = theme.tick;
        timeEvoChartInstance.update(animate ? undefined : 'none');
    }
}

export function resizeChartPane(pane) {
    if (typeof window.Chart === 'undefined') return;
    const runResize = () => {
        const chart = pane === 'rate'
            ? weeklyChartInstance
            : pane === 'streaks'
                ? streakChartInstance
                : pane === 'time'
                    ? timeEvoChartInstance
                    : null;
        if (!chart) return;
        chart.resize();
        chart.update('none');
    };
    if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => requestAnimationFrame(runResize));
    } else {
        runResize();
    }
}
