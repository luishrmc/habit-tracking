import {
    archiveHabit,
    completeAllToday,
    createHabit,
    fetchArchivedHabits,
    fetchHabits,
    fetchStats,
    permanentlyDeleteHabit,
    restoreHabit,
    toggleLog,
    updateHabit
} from './api.js';
import { renderStreakComparisonChart, renderWeeklyBarChart } from './charts.js';
import { CATEGORIES } from './config.js';
import { getMonthDays, getMonthLabel, getTodayNoon, getWeekDays, toDateKey } from './dates.js';
import { initTheme, state, toggleTheme } from './state.js';
import { closeArchivedModal, openArchivedModal, renderArchivedList } from './ui/archived_modal.js';
import { renderKPIs } from './ui/kpis.js';
import { renderMatrix } from './ui/matrix.js';
import { closeModal, openModal, renderModalPickers } from './ui/modal.js';
import { escapeHtml, showToast, triggerCelebration } from './ui/toast.js';

function renderCategoryFilterBar() {
    const bar = document.getElementById('categoryFilterBar');
    if (!bar) return;
    const pills = [{ id: 'All', label: 'All Habits' }, ...CATEGORIES];
    bar.innerHTML = pills.map(cat => {
        const isActive = cat.id === state.categoryFilter;
        const classes = isActive
            ? 'bg-brand-600 text-white shadow-sm'
            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-brand-400';
        return `
            <button type="button" data-action="filter-category" data-cat="${escapeHtml(cat.id)}"
                class="cat-pill px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${classes}">
                ${escapeHtml(cat.label)}
            </button>
        `;
    }).join('');
}

function renderViewModeToggle() {
    const weekBtn = document.getElementById('viewWeekBtn');
    const monthBtn = document.getElementById('viewMonthBtn');
    if (!weekBtn || !monthBtn) return;

    const activeClasses = 'px-2.5 py-1 rounded-lg text-xs font-semibold transition bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm';
    const inactiveClasses = 'px-2.5 py-1 rounded-lg text-xs font-semibold transition text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200';
    weekBtn.className = state.viewMode === 'week' ? activeClasses : inactiveClasses;
    monthBtn.className = state.viewMode === 'month' ? activeClasses : inactiveClasses;
}

function renderDashboard() {
    const today = getTodayNoon();
    const todayKey = toDateKey(today);
    const isMonth = state.viewMode === 'month';
    const periodDays = isMonth ? getMonthDays(state.monthOffset) : getWeekDays(state.weekOffset);
    const activeOffset = isMonth ? state.monthOffset : state.weekOffset;

    document.getElementById('currentDateDisplay').textContent = today.toLocaleDateString('en-US', {
        weekday: 'long', month: 'short', day: 'numeric', year: 'numeric'
    });

    if (isMonth) {
        document.getElementById('weekRangeLabel').textContent = getMonthLabel(state.monthOffset);
    } else {
        const startFmt = periodDays[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const endFmt = periodDays[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        document.getElementById('weekRangeLabel').textContent =
            state.weekOffset === 0 ? `This Week (${startFmt} – ${endFmt})` : `${startFmt} – ${endFmt}`;
    }

    document.getElementById('nextWeekBtn').disabled = activeOffset >= 0;
    const resetBtn = document.getElementById('resetWeekBtn');
    resetBtn.classList.toggle('hidden', activeOffset >= 0);
    resetBtn.textContent = isMonth ? 'This Month' : 'Today';

    renderViewModeToggle();

    if (state.stats) {
        renderKPIs(state.stats, state.viewMode);
        renderWeeklyBarChart(state.stats, state.viewMode);
        renderStreakComparisonChart(state.stats);
    }
    renderMatrix(state.habits, periodDays, todayKey, state.viewMode);
    if (typeof window.lucide !== 'undefined') {
        window.lucide.createIcons();
    }
}

async function refreshDashboard() {
    const todayKey = toDateKey(getTodayNoon());
    try {
        const [habits, stats] = await Promise.all([
            fetchHabits(todayKey, state.weekOffset, state.categoryFilter, state.viewMode, state.monthOffset),
            fetchStats(todayKey, state.weekOffset, state.categoryFilter, state.viewMode, state.monthOffset)
        ]);
        state.habits = habits;
        state.stats = stats;
        renderDashboard();
    } catch (error) {
        showToast(error.message || 'Failed to load dashboard data', 'amber');
    }
}

async function handleToggleDate(habitId, dateKey) {
    const todayKey = toDateKey(getTodayNoon());
    if (dateKey > todayKey) {
        showToast('Cannot log future dates!', 'amber');
        return;
    }
    try {
        const result = await toggleLog(habitId, dateKey, todayKey);
        await refreshDashboard();
        if (
            result.completed &&
            dateKey === todayKey &&
            state.stats &&
            state.stats.today_total > 0 &&
            state.stats.today_completed === state.stats.today_total
        ) {
            triggerCelebration();
            showToast('All habits completed for today! Amazing!', 'emerald');
        }
    } catch (error) {
        showToast(error.message, 'amber');
    }
}

async function handleCompleteAll() {
    const todayKey = toDateKey(getTodayNoon());
    try {
        const result = await completeAllToday(todayKey, state.categoryFilter);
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

async function handleArchiveHabit(habitId, habitName) {
    try {
        await archiveHabit(habitId);
        await refreshDashboard();
        showToast(`Archived "${habitName}"`, 'slate');
    } catch (error) {
        showToast(error.message, 'amber');
    }
}

async function handleOpenArchived() {
    const todayKey = toDateKey(getTodayNoon());
    try {
        state.archivedHabits = await fetchArchivedHabits(todayKey);
        openArchivedModal();
    } catch (error) {
        showToast(error.message, 'amber');
    }
}

async function handleRestoreHabit(habitId, habitName) {
    const todayKey = toDateKey(getTodayNoon());
    try {
        await restoreHabit(habitId, todayKey, state.weekOffset);
        state.archivedHabits = await fetchArchivedHabits(todayKey);
        renderArchivedList();
        await refreshDashboard();
        showToast(`Restored "${habitName}"`, 'emerald');
    } catch (error) {
        showToast(error.message, 'amber');
    }
}

async function handlePermanentDelete(habitId, habitName) {
    if (!window.confirm(`Permanently delete "${habitName}" and all its completion history?`)) {
        return;
    }
    const todayKey = toDateKey(getTodayNoon());
    try {
        await permanentlyDeleteHabit(habitId);
        state.archivedHabits = await fetchArchivedHabits(todayKey);
        renderArchivedList();
        showToast(`Permanently deleted "${habitName}"`, 'slate');
    } catch (error) {
        showToast(error.message, 'amber');
    }
}

async function handleSaveHabit(event) {
    event.preventDefault();
    const nameInput = document.getElementById('habitNameInput');
    const categoryInput = document.getElementById('habitCategoryInput');
    const targetInput = document.getElementById('habitTargetInput');
    const name = nameInput.value.trim();
    if (!name) return;

    const payload = {
        name,
        category: categoryInput.value,
        emoji: state.selectedEmoji,
        color: state.selectedColor,
        target_per_week: parseInt(targetInput.value, 10) || 7
    };

    try {
        if (state.editingHabitId !== null) {
            const todayKey = toDateKey(getTodayNoon());
            await updateHabit(state.editingHabitId, payload, todayKey, state.weekOffset);
            closeModal();
            await refreshDashboard();
            showToast(`Updated "${name}"`, 'emerald');
        } else {
            await createHabit(payload);
            closeModal();
            await refreshDashboard();
            showToast(`Added "${name}" to your daily habits!`, 'emerald');
        }
    } catch (error) {
        showToast(error.message, 'amber');
    }
}

function handleExportJson() {
    window.location.href = '/api/export';
    showToast('Downloading JSON backup...', 'indigo');
}

function bindEvents() {
    document.addEventListener('click', event => {
        const target = event.target.closest('[data-action]');
        if (!target) return;

        const action = target.dataset.action;
        if (action === 'toggle-date') {
            handleToggleDate(Number(target.dataset.habitId), target.dataset.date);
        } else if (action === 'edit-habit') {
            const habit = state.habits.find(h => h.id === Number(target.dataset.habitId));
            if (habit) openModal(habit);
        } else if (action === 'archive-habit') {
            handleArchiveHabit(Number(target.dataset.habitId), target.dataset.habitName || 'Habit');
        } else if (action === 'open-archived') {
            handleOpenArchived();
        } else if (action === 'close-archived') {
            closeArchivedModal();
        } else if (action === 'restore-habit') {
            handleRestoreHabit(Number(target.dataset.habitId), target.dataset.habitName || 'Habit');
        } else if (action === 'permanent-delete-habit') {
            handlePermanentDelete(Number(target.dataset.habitId), target.dataset.habitName || 'Habit');
        } else if (action === 'export-json') {
            handleExportJson();
        } else if (action === 'set-view-mode') {
            const nextMode = target.dataset.mode === 'month' ? 'month' : 'week';
            if (state.viewMode !== nextMode) {
                state.viewMode = nextMode;
                refreshDashboard();
            }
        } else if (action === 'change-period') {
            const delta = Number(target.dataset.delta || 0);
            if (state.viewMode === 'month') {
                const nextOffset = state.monthOffset + delta;
                if (nextOffset <= 0) {
                    state.monthOffset = nextOffset;
                    refreshDashboard();
                }
            } else {
                const nextOffset = state.weekOffset + delta;
                if (nextOffset <= 0) {
                    state.weekOffset = nextOffset;
                    refreshDashboard();
                }
            }
        } else if (action === 'jump-today') {
            if (state.viewMode === 'month') {
                state.monthOffset = 0;
            } else {
                state.weekOffset = 0;
            }
            refreshDashboard();
        } else if (action === 'toggle-theme') {
            toggleTheme();
            if (state.stats) {
                renderWeeklyBarChart(state.stats, state.viewMode);
                renderStreakComparisonChart(state.stats);
            }
        } else if (action === 'filter-category') {
            state.categoryFilter = target.dataset.cat || 'All';
            renderCategoryFilterBar();
            refreshDashboard();
        } else if (action === 'complete-all') {
            handleCompleteAll();
        } else if (action === 'open-modal') {
            openModal();
        } else if (action === 'close-modal') {
            closeModal();
        } else if (action === 'select-emoji') {
            state.selectedEmoji = target.dataset.emoji || '💧';
            renderModalPickers();
        } else if (action === 'select-color') {
            state.selectedColor = target.dataset.color || 'indigo';
            renderModalPickers();
        }
    });

    const form = document.getElementById('addHabitForm');
    if (form) {
        form.addEventListener('submit', handleSaveHabit);
    }

    window.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            closeModal();
            closeArchivedModal();
        }
    });
}

window.addEventListener('DOMContentLoaded', () => {
    initTheme();
    renderCategoryFilterBar();
    bindEvents();
    refreshDashboard();
});
