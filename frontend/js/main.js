import {
    archiveHabit,
    completeAllToday,
    createCategory,
    createHabit,
    deleteCategory,
    fetchArchivedHabits,
    fetchCategories,
    fetchHabits,
    fetchStats,
    permanentlyDeleteHabit,
    restoreHabit,
    toggleLog,
    updateHabit
} from './api.js';
import { renderStreakComparisonChart, renderWeeklyBarChart, resizeChartPane } from './charts.js';
import { CATEGORIES } from './config.js';
import { getMonthDays, getMonthLabel, getTodayNoon, getWeekDays, toDateKey } from './dates.js';
import { initTheme, state, toggleTheme } from './state.js';
import { closeArchivedModal, openArchivedModal, renderArchivedList } from './ui/archived_modal.js';
import { renderKPIs } from './ui/kpis.js';
import { renderMatrix } from './ui/matrix.js';
import { closeModal, openModal, renderCategorySelect, renderModalPickers, syncHabitTypeFields } from './ui/modal.js';
import { initCustomSelects } from './ui/select.js';
import { escapeHtml, showToast, triggerCelebration } from './ui/toast.js';

function renderCategoryFilterBar() {
    const bar = document.getElementById('categoryFilterBar');
    if (!bar) return;
    const catList = state.categories.length > 0
        ? state.categories.map(c => ({ id: c.name, label: c.label }))
        : CATEGORIES;
    const pills = [{ id: 'All', label: 'All Habits' }, ...catList];

    const pillsHtml = pills.map(cat => {
        const isActive = cat.id === state.categoryFilter;
        const classes = isActive
            ? 'bg-brand-600 text-white shadow-sm'
            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-brand-400';
        return `
            <button type="button" data-action="filter-category" data-cat="${escapeHtml(cat.id)}"
                class="cat-pill px-3.5 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap ${classes}">
                ${escapeHtml(cat.label)}
            </button>
        `;
    }).join('');

    const addCatBtn = `
        <button type="button" data-action="open-category-modal"
            title="Manage categories (${catList.length}/5)"
            class="px-3 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap border border-dashed border-brand-400/60 text-brand-600 dark:text-brand-400 hover:bg-brand-500/10">
            Categories (${catList.length}/5)
        </button>
    `;
    const html = pillsHtml + addCatBtn;
    if (bar.dataset.renderedHtml !== html) {
        bar.dataset.renderedHtml = html;
        bar.innerHTML = html;
    }
}

function renderViewModeToggle() {
    const weekBtn = document.getElementById('viewWeekBtn');
    const monthBtn = document.getElementById('viewMonthBtn');
    if (!weekBtn || !monthBtn) return;

    const isWeek = state.viewMode === 'week';
    const isMonth = state.viewMode === 'month';
    weekBtn.dataset.active = isWeek ? 'true' : 'false';
    monthBtn.dataset.active = isMonth ? 'true' : 'false';
    weekBtn.classList.toggle('is-active', isWeek);
    monthBtn.classList.toggle('is-active', isMonth);
}

function renderDashboard({ backgroundRefresh = false } = {}) {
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

    const chartOpts = { animate: !backgroundRefresh };
    if (state.stats) {
        renderKPIs(state.stats, state.viewMode);
        renderWeeklyBarChart(state.stats, state.viewMode, chartOpts);
        renderStreakComparisonChart(state.stats, chartOpts);
    }
    applyChartPaneVisibility();
    const matrixResult = renderMatrix(state.habits, periodDays, todayKey, state.viewMode, {
        patchInPlace: backgroundRefresh
    });
    if (typeof window.lucide !== 'undefined' && (!backgroundRefresh || matrixResult?.needsLucide)) {
        window.lucide.createIcons();
    }
}

let activeChartPane = 'rate';

function applyChartPaneVisibility() {
    const ratePane = document.getElementById('rateChartPane');
    const streaksPane = document.getElementById('streaksChartPane');
    const tabRate = document.getElementById('chartTabRate');
    const tabStreaks = document.getElementById('chartTabStreaks');

    [
        { el: tabRate, pane: 'rate' },
        { el: tabStreaks, pane: 'streaks' }
    ].forEach(({ el, pane }) => {
        if (!el) return;
        const isActive = activeChartPane === pane;
        el.dataset.active = isActive ? 'true' : 'false';
        el.setAttribute('aria-selected', isActive ? 'true' : 'false');
        el.classList.toggle('is-active', isActive);
    });

    if (ratePane) {
        ratePane.dataset.visible = activeChartPane === 'rate' ? 'true' : 'false';
    }
    if (streaksPane) {
        streaksPane.dataset.visible = activeChartPane === 'streaks' ? 'true' : 'false';
    }

    resizeChartPane(activeChartPane);
}

async function refreshDashboard({ backgroundRefresh = false } = {}) {
    const todayKey = toDateKey(getTodayNoon());
    try {
        const [habits, stats, categories] = await Promise.all([
            fetchHabits(todayKey, state.weekOffset, state.categoryFilter, state.viewMode, state.monthOffset),
            fetchStats(todayKey, state.weekOffset, state.categoryFilter, state.viewMode, state.monthOffset),
            fetchCategories()
        ]);
        state.habits = habits;
        state.stats = stats;
        state.categories = categories;
        renderCategoryFilterBar();
        renderDashboard({ backgroundRefresh });
    } catch (error) {
        showToast(error.message || 'Failed to load dashboard data', 'amber');
    }
}

const pendingToggles = new Set();

async function handleToggleDate(habitId, dateKey) {
    const todayKey = toDateKey(getTodayNoon());
    if (dateKey > todayKey) {
        showToast('Cannot log future dates!', 'amber');
        return;
    }

    const key = `${habitId}:${dateKey}`;
    if (pendingToggles.has(key)) return;

    const habit = state.habits.find(h => h.id === habitId);
    const canOptimistic = habit && (habit.habit_type === 'positive' || habit.habit_type === 'book');
    let prevCompleted = null;
    let prevStats = null;

    if (canOptimistic) {
        prevCompleted = [...(habit.completed_dates || [])];
        prevStats = state.stats ? { ...state.stats } : null;

        const wasDone = prevCompleted.includes(dateKey);
        const nextDone = !wasDone;
        habit.completed_dates = nextDone
            ? [...prevCompleted, dateKey]
            : prevCompleted.filter(d => d !== dateKey);

        if (state.stats) {
            const delta = nextDone ? 1 : -1;
            if (dateKey === todayKey && typeof state.stats.today_total === 'number') {
                const nextCompleted = Math.max(
                    0,
                    Math.min(state.stats.today_total, (state.stats.today_completed || 0) + delta)
                );
                state.stats.today_completed = nextCompleted;
                state.stats.today_pct = state.stats.today_total > 0
                    ? Math.round((nextCompleted / state.stats.today_total) * 100)
                    : 0;
            }
            if (typeof state.stats.weekly_checks === 'number') {
                state.stats.weekly_checks = Math.max(0, state.stats.weekly_checks + delta);
            }
        }

        renderDashboard({ backgroundRefresh: true });
    }

    pendingToggles.add(key);
    try {
        const result = await toggleLog(habitId, dateKey, todayKey);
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
        await refreshDashboard({ backgroundRefresh: true });
    } catch (error) {
        if (canOptimistic) {
            habit.completed_dates = prevCompleted;
            state.stats = prevStats;
            renderDashboard({ backgroundRefresh: true });
        }
        showToast(error.message, 'amber');
    } finally {
        pendingToggles.delete(key);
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
    const typeInput = document.getElementById('habitTypeInput');
    const totalPagesInput = document.getElementById('habitTotalPagesInput');
    const pagesPerDayInput = document.getElementById('habitPagesPerDayInput');
    const startingPageInput = document.getElementById('habitStartingPageInput');
    const unitLabelInput = document.getElementById('habitUnitLabelInput');
    const totalUnitsInput = document.getElementById('habitTotalUnitsInput');
    const dailyGoalUnitsInput = document.getElementById('habitDailyGoalUnitsInput');
    const startUnitInput = document.getElementById('habitStartUnitInput');
    const name = nameInput.value.trim();
    if (!name) return;

    const habitType = typeInput ? typeInput.value : 'positive';
    const payload = {
        name,
        category: categoryInput.value,
        emoji: state.selectedEmoji,
        color: state.selectedColor,
        target_per_week: parseInt(targetInput.value, 10) || 7,
        habit_type: habitType
    };
    if (habitType === 'book') {
        const totalPages = parseInt(totalPagesInput ? totalPagesInput.value : '', 10);
        const pagesPerDay = parseInt(pagesPerDayInput ? pagesPerDayInput.value : '', 10);
        const startingPage = parseInt(startingPageInput ? startingPageInput.value : '1', 10) || 1;
        if (!Number.isFinite(totalPages) || totalPages < 1) {
            showToast('Total pages must be at least 1.', 'amber');
            return;
        }
        if (!Number.isFinite(pagesPerDay) || pagesPerDay < 1) {
            showToast('Pages per day must be at least 1.', 'amber');
            return;
        }
        if (startingPage < 1 || startingPage > totalPages) {
            showToast('Starting page must be between 1 and total pages.', 'amber');
            return;
        }
        payload.total_pages = totalPages;
        payload.pages_per_day = pagesPerDay;
        payload.starting_page = startingPage;
    } else if (habitType === 'milestone') {
        const unitLabel = (unitLabelInput ? unitLabelInput.value : '').trim() || 'Lesson';
        const totalUnits = parseInt(totalUnitsInput ? totalUnitsInput.value : '', 10);
        const dailyGoalUnits = parseInt(dailyGoalUnitsInput ? dailyGoalUnitsInput.value : '', 10);
        const startUnit = parseInt(startUnitInput ? startUnitInput.value : '1', 10) || 1;
        if (!Number.isFinite(totalUnits) || totalUnits < 1) {
            showToast('Total units must be at least 1.', 'amber');
            return;
        }
        if (!Number.isFinite(dailyGoalUnits) || dailyGoalUnits < 1) {
            showToast('Daily goal units must be at least 1.', 'amber');
            return;
        }
        if (startUnit < 1 || startUnit > totalUnits) {
            showToast('Start unit must be between 1 and total units.', 'amber');
            return;
        }
        payload.unit_label = unitLabel;
        payload.total_units = totalUnits;
        payload.daily_goal_units = dailyGoalUnits;
        payload.start_unit = startUnit;
    }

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

function renderCategoryManageList() {
    const listEl = document.getElementById('categoryManageList');
    const hintEl = document.getElementById('categoryLimitHint');
    const inputEl = document.getElementById('newCategoryNameInput');
    const submitBtn = document.getElementById('addCategorySubmitBtn');
    const categories = state.categories || [];
    const atLimit = categories.length >= 5;
    const isOnlyOne = categories.length <= 1;

    if (listEl) {
        listEl.innerHTML = categories.map(cat => {
            const count = (state.habits || []).filter(
                h => (h.category || '').toLowerCase() === (cat.name || '').toLowerCase()
            ).length;
            const countLabel = `${count} ${count === 1 ? 'habit' : 'habits'}`;
            const safeName = escapeHtml(cat.name);
            const safeLabel = escapeHtml(cat.label || cat.name);
            return `
                <div class="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80">
                    <div class="min-w-0">
                        <div class="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">${safeLabel}</div>
                        <div class="text-[11px] text-slate-500 dark:text-slate-400">${countLabel}</div>
                    </div>
                    <button type="button" data-action="delete-category"
                        data-category-id="${cat.id}" data-category-name="${safeName}"
                        ${isOnlyOne ? 'disabled title="Cannot delete last category"' : `title="Delete ${safeLabel}"`}
                        class="p-2 rounded-lg touch-manipulation text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-slate-400">
                        <i data-lucide="trash-2" class="w-4 h-4"></i>
                    </button>
                </div>
            `;
        }).join('');
        if (typeof window.lucide !== 'undefined') {
            window.lucide.createIcons();
        }
    }

    if (inputEl) inputEl.disabled = atLimit;
    if (submitBtn) submitBtn.disabled = atLimit;
    if (hintEl) {
        hintEl.textContent = atLimit
            ? 'Limit reached (5/5). Delete a category to add a new one.'
            : `${categories.length}/5 categories used.`;
    }
}

function openCategoryModal() {
    const modal = document.getElementById('categoryModal');
    const input = document.getElementById('newCategoryNameInput');
    if (!modal) return;
    renderCategoryManageList();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    document.body.classList.add('overflow-hidden');
    if (input) {
        input.value = '';
        if (!input.disabled) {
            setTimeout(() => input.focus(), 50);
        }
    }
}

function closeCategoryModal() {
    const modal = document.getElementById('categoryModal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    const anyOtherOpen = ['habitModal', 'archivedModal'].some(id => {
        const el = document.getElementById(id);
        return el && !el.classList.contains('hidden');
    });
    if (!anyOtherOpen) {
        document.body.classList.remove('overflow-hidden');
    }
}

async function handleDeleteCategory(categoryId, categoryName) {
    if (!window.confirm(`Delete category "${categoryName}"? Habits in it will be safely moved to another category.`)) {
        return;
    }
    try {
        const result = await deleteCategory(categoryId);
        if (state.categoryFilter.toLowerCase() === categoryName.toLowerCase()) {
            state.categoryFilter = 'All';
        }
        await refreshDashboard();
        renderCategoryManageList();
        renderCategorySelect();
        const movedCount = result.reassigned_count || 0;
        if (movedCount > 0) {
            showToast(`Deleted "${categoryName}" — moved ${movedCount} habit${movedCount === 1 ? '' : 's'} to "${result.reassigned_to}".`, 'emerald');
        } else {
            showToast(`Deleted category "${categoryName}".`, 'emerald');
        }
    } catch (error) {
        showToast(error.message || 'Could not delete category', 'amber');
    }
}

async function handleCreateCategory(name) {
    const cleaned = (name || '').trim();
    if (!cleaned) return false;
    try {
        const created = await createCategory(cleaned);
        state.categories = await fetchCategories();
        renderCategoryFilterBar();
        renderCategorySelect();
        renderCategoryManageList();
        const catSelect = document.getElementById('habitCategoryInput');
        if (catSelect) catSelect.value = created.name;
        showToast(`Added category "${created.label}"`, 'emerald');
        return true;
    } catch (error) {
        showToast(error.message || 'Could not create category', 'amber');
        return false;
    }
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
        } else if (action === 'set-chart-pane') {
            const nextPane = target.dataset.pane;
            if (['rate', 'streaks'].includes(nextPane)) {
                activeChartPane = nextPane;
                applyChartPaneVisibility();
            }
        } else if (action === 'open-category-modal') {
            openCategoryModal();
        } else if (action === 'close-category-modal') {
            closeCategoryModal();
        } else if (action === 'delete-category') {
            handleDeleteCategory(Number(target.dataset.categoryId), target.dataset.categoryName || 'Category');
        } else if (action === 'toggle-inline-category') {
            const group = document.getElementById('inlineCategoryGroup');
            if (group) group.classList.toggle('hidden');
        } else if (action === 'save-inline-category') {
            const input = document.getElementById('inlineCategoryInput');
            if (input) {
                handleCreateCategory(input.value).then(ok => {
                    if (ok) {
                        input.value = '';
                        const group = document.getElementById('inlineCategoryGroup');
                        if (group) group.classList.add('hidden');
                    }
                });
            }
        }
    });

    const form = document.getElementById('addHabitForm');
    if (form) {
        form.addEventListener('submit', handleSaveHabit);
    }

    const catForm = document.getElementById('addCategoryForm');
    if (catForm) {
        catForm.addEventListener('submit', async event => {
            event.preventDefault();
            const input = document.getElementById('newCategoryNameInput');
            if (input && (await handleCreateCategory(input.value))) {
                closeCategoryModal();
            }
        });
    }

    const typeSelect = document.getElementById('habitTypeInput');
    if (typeSelect) {
        typeSelect.addEventListener('change', syncHabitTypeFields);
    }

    const matrixScrollContainer = document.getElementById('matrixScrollContainer');
    if (matrixScrollContainer) {
        matrixScrollContainer.addEventListener(
            'wheel',
            event => {
                if (matrixScrollContainer.scrollWidth > matrixScrollContainer.clientWidth) {
                    event.preventDefault();
                    event.stopPropagation();
                    const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
                    const maxLeft = matrixScrollContainer.scrollWidth - matrixScrollContainer.clientWidth;
                    matrixScrollContainer.scrollLeft = Math.max(
                        0,
                        Math.min(maxLeft, matrixScrollContainer.scrollLeft + delta)
                    );
                }
            },
            { passive: false }
        );
    }

    const streakScrollContainer = document.getElementById('streakChartScrollContainer');
    if (streakScrollContainer) {
        streakScrollContainer.addEventListener(
            'wheel',
            event => {
                if (streakScrollContainer.scrollHeight > streakScrollContainer.clientHeight) {
                    event.preventDefault();
                    event.stopPropagation();
                    const maxTop = streakScrollContainer.scrollHeight - streakScrollContainer.clientHeight;
                    streakScrollContainer.scrollTop = Math.max(
                        0,
                        Math.min(maxTop, streakScrollContainer.scrollTop + event.deltaY)
                    );
                }
            },
            { passive: false }
        );
    }

    window.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            closeModal();
            closeArchivedModal();
            closeCategoryModal();
        }
    });

    ['habitModal', 'archivedModal', 'categoryModal'].forEach(id => {
        const modalEl = document.getElementById(id);
        if (!modalEl) return;
        modalEl.addEventListener('click', event => {
            if (event.target === modalEl) {
                if (id === 'habitModal') closeModal();
                else if (id === 'archivedModal') closeArchivedModal();
                else if (id === 'categoryModal') closeCategoryModal();
            }
        });
    });
}

const LIVE_SYNC_INTERVAL_MS = 10000;

window.addEventListener('DOMContentLoaded', () => {
    initTheme();
    initCustomSelects();
    renderCategoryFilterBar();
    bindEvents();
    refreshDashboard();

    setInterval(() => {
        if (document.visibilityState === 'visible') {
            refreshDashboard({ backgroundRefresh: true });
        }
    }, LIVE_SYNC_INTERVAL_MS);

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            refreshDashboard({ backgroundRefresh: true });
        }
    });
});
