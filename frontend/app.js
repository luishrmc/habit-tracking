const EMOJI_OPTIONS = ['💧', '🏃', '📖', '🧘', '💻', '🥗', '💤', '🎸', '✍️', '🧠', '🏋️', '🍵', '☀️', '🧹', '💊', '🎯'];

const COLOR_PALETTES = {
    indigo:  { name: 'Indigo',  bg: 'bg-indigo-500',  soft: 'bg-indigo-500/15',  border: 'border-indigo-500',  hex: '#6366f1' },
    emerald: { name: 'Emerald', bg: 'bg-emerald-500', soft: 'bg-emerald-500/15', border: 'border-emerald-500', hex: '#10b981' },
    amber:   { name: 'Amber',   bg: 'bg-amber-500',   soft: 'bg-amber-500/15',   border: 'border-amber-500',   hex: '#f59e0b' },
    rose:    { name: 'Rose',    bg: 'bg-rose-500',    soft: 'bg-rose-500/15',    border: 'border-rose-500',    hex: '#f43f5e' },
    sky:     { name: 'Sky',     bg: 'bg-sky-500',     soft: 'bg-sky-500/15',     border: 'border-sky-500',     hex: '#0ea5e9' },
    purple:  { name: 'Purple',  bg: 'bg-purple-500',  soft: 'bg-purple-500/15',  border: 'border-purple-500',  hex: '#a855f7' }
};

const state = {
    habits: [],
    stats: null,
    weekOffset: 0,
    categoryFilter: 'All',
    selectedEmoji: '💧',
    selectedColor: 'indigo'
};

let weeklyChartInstance = null;
let streakChartInstance = null;

function getTodayNoon() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
}

function toDateKey(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function addDays(dateObj, days) {
    const copy = new Date(dateObj.getTime());
    copy.setDate(copy.getDate() + days);
    return copy;
}

function getWeekDays(weekOffset = 0) {
    const today = getTodayNoon();
    const dayOfWeek = today.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = addDays(today, diffToMonday + weekOffset * 7);
    const days = [];
    for (let i = 0; i < 7; i++) {
        days.push(addDays(monday, i));
    }
    return days;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

async function apiFetch(url, options = {}) {
    const response = await fetch(url, {
        headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
        ...options
    });
    if (!response.ok) {
        let detail = `Request failed (${response.status})`;
        try {
            const err = await response.json();
            if (err && err.detail) detail = err.detail;
        } catch (_e) {
            // Keep default detail
        }
        throw new Error(detail);
    }
    return response.json();
}

async function refreshDashboard() {
    const todayKey = toDateKey(getTodayNoon());
    const params = new URLSearchParams({
        today: todayKey,
        week_offset: String(state.weekOffset)
    });
    if (state.categoryFilter !== 'All') {
        params.set('category', state.categoryFilter);
    }

    try {
        const [habits, stats] = await Promise.all([
            apiFetch(`/api/habits?${params.toString()}`),
            apiFetch(`/api/stats?${params.toString()}`)
        ]);
        state.habits = habits;
        state.stats = stats;
        renderDashboard();
    } catch (error) {
        showToast(error.message || 'Failed to load dashboard data', 'amber');
    }
}

async function toggleHabitDate(habitId, dateKey) {
    const todayKey = toDateKey(getTodayNoon());
    if (dateKey > todayKey) {
        showToast('Cannot log future dates!', 'amber');
        return;
    }

    try {
        const result = await apiFetch('/api/logs', {
            method: 'POST',
            body: JSON.stringify({
                habit_id: habitId,
                completed_date: dateKey,
                today: todayKey
            })
        });
        await refreshDashboard();

        if (result.completed && dateKey === todayKey && state.stats && state.stats.today_total > 0 && state.stats.today_completed === state.stats.today_total) {
            triggerCelebration();
            showToast('All habits completed for today! Amazing!', 'emerald');
        }
    } catch (error) {
        showToast(error.message, 'amber');
    }
}

async function completeAllToday() {
    const todayKey = toDateKey(getTodayNoon());
    try {
        const result = await apiFetch('/api/logs/complete-all', {
            method: 'POST',
            body: JSON.stringify({
                today: todayKey,
                category: state.categoryFilter
            })
        });
        await refreshDashboard();
        if (result.added_count > 0) {
            triggerCelebration();
            showToast("Today's habits marked complete!", 'emerald');
        } else {
            showToast('All habits are already completed today.', 'indigo');
        }
    } catch (error) {
        showToast(error.message, 'amber');
    }
}

async function deleteHabit(habitId, habitName) {
    try {
        await apiFetch(`/api/habits/${habitId}`, { method: 'DELETE' });
        await refreshDashboard();
        showToast(`Archived "${habitName}"`, 'slate');
    } catch (error) {
        showToast(error.message, 'amber');
    }
}

async function resetDemoData() {
    const todayKey = toDateKey(getTodayNoon());
    try {
        await apiFetch(`/api/seed?today=${encodeURIComponent(todayKey)}`, { method: 'POST' });
        state.weekOffset = 0;
        state.categoryFilter = 'All';
        updateCategoryFilterUI();
        await refreshDashboard();
        showToast('Demo habits and streaks restored!', 'indigo');
    } catch (error) {
        showToast(error.message, 'amber');
    }
}

function changeWeek(delta) {
    const nextOffset = state.weekOffset + delta;
    if (nextOffset > 0) return;
    state.weekOffset = nextOffset;
    refreshDashboard();
}

function jumpToCurrentWeek() {
    state.weekOffset = 0;
    refreshDashboard();
}

function setCategoryFilter(category) {
    state.categoryFilter = category;
    updateCategoryFilterUI();
    refreshDashboard();
}

function updateCategoryFilterUI() {
    document.querySelectorAll('.cat-pill').forEach(btn => {
        const cat = btn.getAttribute('data-cat');
        if (cat === state.categoryFilter) {
            btn.className = 'cat-pill px-3.5 py-1.5 rounded-xl text-xs font-semibold transition bg-brand-600 text-white shadow-sm';
        } else {
            btn.className = 'cat-pill px-3.5 py-1.5 rounded-xl text-xs font-semibold transition bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-brand-400';
        }
    });
}

function triggerCelebration() {
    if (typeof confetti === 'function') {
        confetti({ particleCount: 55, spread: 65, origin: { y: 0.7 } });
    }
}

function showToast(message, tone = 'indigo') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    const borderColors = {
        emerald: 'border-emerald-500/40 bg-emerald-950/90 text-emerald-200',
        amber: 'border-amber-500/40 bg-amber-950/90 text-amber-200',
        indigo: 'border-indigo-500/40 bg-slate-900/95 text-slate-100',
        slate: 'border-slate-700 bg-slate-900/95 text-slate-200'
    };
    toast.className = `pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-xl border text-xs font-medium shadow-lg backdrop-blur-md transition-all duration-300 ${borderColors[tone] || borderColors.indigo}`;
    toast.innerHTML = `<span class="w-2 h-2 rounded-full bg-current"></span><span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(8px)';
        setTimeout(() => toast.remove(), 300);
    }, 2600);
}

function renderDashboard() {
    const today = getTodayNoon();
    const todayKey = toDateKey(today);
    const weekDays = getWeekDays(state.weekOffset);

    document.getElementById('currentDateDisplay').textContent = today.toLocaleDateString('en-US', {
        weekday: 'long', month: 'short', day: 'numeric', year: 'numeric'
    });

    const startFmt = weekDays[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const endFmt = weekDays[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    document.getElementById('weekRangeLabel').textContent =
        state.weekOffset === 0 ? `This Week (${startFmt} – ${endFmt})` : `${startFmt} – ${endFmt}`;

    document.getElementById('nextWeekBtn').disabled = state.weekOffset >= 0;
    const resetWeekBtn = document.getElementById('resetWeekBtn');
    resetWeekBtn.classList.toggle('hidden', state.weekOffset >= 0);

    if (state.stats) {
        renderKPIs(state.stats);
        renderWeeklyBarChart(state.stats);
        renderStreakComparisonChart(state.stats);
    }
    renderMatrix(state.habits, weekDays, todayKey);
    lucide.createIcons();
}

function renderKPIs(stats) {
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

function renderMatrix(habits, weekDays, todayKey) {
    const headerRow = document.getElementById('matrixHeaderRow');
    const body = document.getElementById('habitMatrixBody');
    const emptyState = document.getElementById('emptyHabitsState');
    document.getElementById('habitCountBadge').textContent = String(habits.length);

    const shortDayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    let headerHTML = `<th class="py-3.5 pl-5 pr-3 w-64">Habit &amp; Category</th>`;
    weekDays.forEach((d, idx) => {
        const key = toDateKey(d);
        const isToday = key === todayKey;
        headerHTML += `
            <th class="py-3 px-2 text-center w-14">
                <div class="inline-flex flex-col items-center px-2.5 py-1 rounded-xl ${isToday ? 'bg-brand-600 text-white shadow-sm' : ''}">
                    <span class="text-[10px] uppercase tracking-wider ${isToday ? 'text-brand-100' : 'text-slate-400'}">${shortDayNames[idx]}</span>
                    <span class="text-xs font-bold mt-0.5">${d.getDate()}</span>
                </div>
            </th>
        `;
    });
    headerHTML += `
        <th class="py-3.5 px-3 text-center w-28">Weekly Goal</th>
        <th class="py-3.5 px-3 text-center w-28">Streak</th>
        <th class="py-3.5 pr-4 pl-2 text-right w-12"></th>
    `;
    headerRow.innerHTML = headerHTML;

    if (habits.length === 0) {
        body.innerHTML = '';
        emptyState.classList.remove('hidden');
        return;
    }
    emptyState.classList.add('hidden');

    body.innerHTML = habits.map(habit => {
        const palette = COLOR_PALETTES[habit.color] || COLOR_PALETTES.indigo;
        const completedSet = new Set(habit.completed_dates || []);
        const weekCompletedCount = weekDays.reduce(
            (acc, d) => acc + (completedSet.has(toDateKey(d)) ? 1 : 0),
            0
        );
        const target = habit.target_per_week || 7;
        const goalPct = Math.min(100, Math.round((weekCompletedCount / target) * 100));
        const safeName = escapeHtml(habit.name);
        const safeCategory = escapeHtml(habit.category);
        const safeEmoji = escapeHtml(habit.emoji);

        const dayCellsHTML = weekDays.map(d => {
            const key = toDateKey(d);
            const isDone = completedSet.has(key);
            const isToday = key === todayKey;
            const isFuture = key > todayKey;

            let btnClasses = '';
            if (isDone) {
                btnClasses = `${palette.bg} text-white shadow-sm animate-pop`;
            } else if (isFuture) {
                btnClasses = 'bg-slate-100/50 dark:bg-slate-800/30 border border-dashed border-slate-200 dark:border-slate-800 opacity-40 cursor-not-allowed';
            } else if (isToday) {
                btnClasses = `bg-slate-50 dark:bg-slate-800/80 border-2 ${palette.border} hover:scale-105`;
            } else {
                btnClasses = 'bg-slate-100/90 dark:bg-slate-800/75 border border-slate-200/80 dark:border-slate-700/70 hover:border-slate-400 dark:hover:border-slate-500 hover:scale-105';
            }

            return `
                <td class="py-3 px-2 text-center">
                    <button
                        onclick="toggleHabitDate(${habit.id}, '${key}')"
                        ${isFuture ? 'disabled' : ''}
                        title="${safeName} — ${key}"
                        class="w-9 h-9 rounded-xl mx-auto flex items-center justify-center transition-all duration-150 focus:outline-none ${btnClasses}">
                        ${isDone ? '<i data-lucide="check" class="w-4 h-4 stroke-[3]"></i>' : ''}
                    </button>
                </td>
            `;
        }).join('');

        return `
            <tr class="group hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                <td class="py-3.5 pl-5 pr-3">
                    <div class="flex items-center gap-3">
                        <div class="w-10 h-10 rounded-xl ${palette.soft} flex items-center justify-center text-lg shrink-0">
                            ${safeEmoji}
                        </div>
                        <div class="min-w-0">
                            <div class="font-semibold text-slate-800 dark:text-slate-100 truncate">${safeName}</div>
                            <div class="flex items-center gap-2 mt-0.5">
                                <span class="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">${safeCategory}</span>
                                <span class="text-[11px] text-slate-400">Best: ${habit.best_streak}d</span>
                            </div>
                        </div>
                    </div>
                </td>
                ${dayCellsHTML}
                <td class="py-3.5 px-3">
                    <div class="flex flex-col items-center">
                        <div class="flex items-center justify-between w-full text-xs mb-1">
                            <span class="font-semibold ${weekCompletedCount >= target ? 'text-emerald-500' : 'text-slate-600 dark:text-slate-300'}">${weekCompletedCount}/${target}</span>
                            <span class="text-[11px] text-slate-400">${goalPct}%</span>
                        </div>
                        <div class="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div class="h-full ${weekCompletedCount >= target ? 'bg-emerald-500' : palette.bg} bar-transition rounded-full" style="width: ${goalPct}%"></div>
                        </div>
                    </div>
                </td>
                <td class="py-3.5 px-3 text-center">
                    <div class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold ${habit.current_streak > 0 ? 'bg-amber-500/15 text-amber-500' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'}">
                        <i data-lucide="flame" class="w-3.5 h-3.5 ${habit.current_streak > 0 ? 'fill-amber-500' : ''}"></i>
                        <span>${habit.current_streak}d</span>
                    </div>
                </td>
                <td class="py-3.5 pr-4 pl-2 text-right">
                    <button onclick="deleteHabit(${habit.id}, ${JSON.stringify(habit.name).replace(/"/g, '&quot;')})" class="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition" title="Archive Habit">
                        <i data-lucide="trash-2" class="w-4 h-4"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

function getChartThemeColors() {
    const isDark = document.documentElement.classList.contains('dark');
    return {
        tick: isDark ? '#94a3b8' : '#64748b',
        grid: isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(100, 116, 139, 0.12)',
        bestBar: isDark ? '#475569' : '#cbd5e1'
    };
}

function renderWeeklyBarChart(stats) {
    document.getElementById('perfectDaysBadge').textContent =
        `${stats.perfect_days} Perfect ${stats.perfect_days === 1 ? 'Day' : 'Days'}`;
    document.getElementById('weeklyAvgLabel').textContent = `Daily Avg: ${stats.daily_avg_pct}%`;

    const insightEl = document.getElementById('weeklyInsightText');
    if (stats.daily_avg_pct >= 85) {
        insightEl.textContent = 'Outstanding consistency this week! Keep riding the momentum.';
    } else if (stats.daily_avg_pct >= 50) {
        insightEl.textContent = 'Solid progress! One more check-in per day pushes you above 80%.';
    } else {
        insightEl.textContent = 'Focus on small wins today to spark a new streak chain.';
    }

    if (typeof Chart === 'undefined') return;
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

    if (!weeklyChartInstance) {
        weeklyChartInstance = new Chart(canvas, {
            type: 'bar',
            data: {
                labels,
                datasets: [{
                    label: 'Completion %',
                    data: values,
                    backgroundColor: colors,
                    borderRadius: 8,
                    borderSkipped: false,
                    maxBarThickness: 38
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
                                if (!day || day.is_future) return 'Future day';
                                return ` ${day.rate}% (${day.completed_count}/${day.total_habits})`;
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
        weeklyChartInstance.options.scales.y.ticks.color = theme.tick;
        weeklyChartInstance.options.scales.y.grid.color = theme.grid;
        weeklyChartInstance.options.scales.x.ticks.color = theme.tick;
        weeklyChartInstance.update();
    }
}

function renderStreakComparisonChart(stats) {
    if (typeof Chart === 'undefined') return;
    const canvas = document.getElementById('streakComparisonChart');
    const theme = getChartThemeColors();
    const items = stats.habit_streaks.slice(0, 6);
    const labels = items.map(h => `${h.emoji} ${h.name.length > 18 ? `${h.name.slice(0, 17)}…` : h.name}`);
    const currentData = items.map(h => h.current_streak);
    const bestData = items.map(h => h.best_streak);

    if (!streakChartInstance) {
        streakChartInstance = new Chart(canvas, {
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
        streakChartInstance.update();
    }
}

function renderModalPickers() {
    const emojiContainer = document.getElementById('emojiPicker');
    emojiContainer.innerHTML = EMOJI_OPTIONS.map(emoji => `
        <button type="button" onclick="selectEmoji('${emoji}')"
            class="h-9 rounded-xl flex items-center justify-center text-base transition border ${state.selectedEmoji === emoji ? 'border-brand-500 bg-brand-500/15 scale-105' : 'border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}">
            ${emoji}
        </button>
    `).join('');

    const colorContainer = document.getElementById('colorPicker');
    colorContainer.innerHTML = Object.entries(COLOR_PALETTES).map(([key, pal]) => `
        <button type="button" onclick="selectColor('${key}')"
            class="w-7 h-7 rounded-full ${pal.bg} flex items-center justify-center transition transform ${state.selectedColor === key ? 'ring-2 ring-offset-2 ring-brand-500 dark:ring-offset-slate-900 scale-110' : 'opacity-75 hover:opacity-100'}">
            ${state.selectedColor === key ? '<i data-lucide="check" class="w-3.5 h-3.5 text-white stroke-[3]"></i>' : ''}
        </button>
    `).join('');
    lucide.createIcons();
}

function selectEmoji(emoji) {
    state.selectedEmoji = emoji;
    renderModalPickers();
}

function selectColor(colorKey) {
    state.selectedColor = colorKey;
    renderModalPickers();
}

function openModal() {
    const modal = document.getElementById('habitModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    renderModalPickers();
    setTimeout(() => document.getElementById('habitNameInput').focus(), 50);
}

function closeModal() {
    const modal = document.getElementById('habitModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    document.getElementById('addHabitForm').reset();
}

async function handleCreateHabit(e) {
    e.preventDefault();
    const nameInput = document.getElementById('habitNameInput');
    const categoryInput = document.getElementById('habitCategoryInput');
    const targetInput = document.getElementById('habitTargetInput');

    const name = nameInput.value.trim();
    if (!name) return;

    try {
        await apiFetch('/api/habits', {
            method: 'POST',
            body: JSON.stringify({
                name,
                category: categoryInput.value,
                emoji: state.selectedEmoji,
                color: state.selectedColor,
                target_per_week: parseInt(targetInput.value, 10) || 7
            })
        });
        closeModal();
        await refreshDashboard();
        showToast(`Added "${name}" to your daily habits!`, 'emerald');
    } catch (error) {
        showToast(error.message, 'amber');
    }
}

function toggleTheme() {
    document.documentElement.classList.toggle('dark');
    if (state.stats) {
        renderWeeklyBarChart(state.stats);
        renderStreakComparisonChart(state.stats);
    }
}

window.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModal();
});

window.addEventListener('DOMContentLoaded', () => {
    refreshDashboard();
});
