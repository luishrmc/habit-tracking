import {
    archiveHabit,
    completeAllToday,
    createCategory,
    createHabit,
    deleteCategory,
    exportBackup,
    fetchArchivedHabits,
    fetchBadges,
    fetchCategories,
    fetchGCalStatus,
    fetchHabits,
    fetchStats,
    importBackup,
    permanentlyDeleteHabit,
    reorderHabits,
    restoreHabit,
    setNetworkStatusHandler,
    setRestDay,
    setRestDayAll,
    syncGCalNow,
    toggleLog,
    updateChecklistLog,
    updateCounterLog,
    updateHabit,
    updateRatingLog,
    updateSlipLog
} from './api.js?v=i35';
import { renderStreakComparisonChart, renderWeeklyBarChart, resizeChartPane } from './charts.js?v=i35';
import { CATEGORIES, TIME_SLOT_ORDER } from './config.js?v=i35';
import { addDays, getMonthDays, getMonthLabel, getTodayNoon, getWeekDays, toDateKey } from './dates.js?v=i35';
import { initTheme, state, toggleCollapsedSlot, toggleTheme } from './state.js?v=i35';
import { closeArchivedModal, openArchivedModal, renderArchivedList } from './ui/archived_modal.js?v=i35';
import { closeBadgesModal, openBadgesModal, renderBadgesModal, setBadgesTab } from './ui/badges_modal.js?v=i35';
import { renderKPIs } from './ui/kpis.js?v=i35';
import { renderMatrix } from './ui/matrix.js?v=i35';
import { closeModal, getGCalFormPayload, openModal, renderCategorySelect, renderModalPickers, syncHabitGCalFields, syncHabitTypeFields } from './ui/modal.js?v=i35';
import { initCustomSelects } from './ui/select.js?v=i35';
import { escapeHtml, showToast, triggerCelebration } from './ui/toast.js?v=i35';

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

const GRACE_DISMISSED_KEY = 'orbit_grace_dismissed_v1';

function setOfflineBannerVisible(visible) {
    const banner = document.getElementById('offlineBanner');
    if (!banner) return;
    banner.classList.toggle('hidden', !visible);
}

function getGraceDismissedDate() {
    try {
        if (typeof localStorage === 'undefined' || !localStorage) return null;
        return localStorage.getItem(GRACE_DISMISSED_KEY);
    } catch (_error) {
        return null;
    }
}

function setGraceDismissedDate(todayKey) {
    try {
        if (typeof localStorage === 'undefined' || !localStorage) return;
        localStorage.setItem(GRACE_DISMISSED_KEY, todayKey);
    } catch (_error) {
        // Ignore storage errors (private browsing / mock env)
    }
}

function getYesterdayGraceHabits(yesterdayKey) {
    return (state.habits || []).filter(habit => {
        if (!habit || habit.habit_type === 'clean_streak' || habit.habit_type === 'scheduled') return false;
        const completed = Array.isArray(habit.completed_dates) ? habit.completed_dates : [];
        const restDates = Array.isArray(habit.rest_dates) ? habit.rest_dates : [];
        return !completed.includes(yesterdayKey) && !restDates.includes(yesterdayKey);
    });
}

function renderYesterdayGraceStrip() {
    const strip = document.getElementById('yesterdayGraceStrip');
    const label = document.getElementById('yesterdayGraceLabel');
    const pillsContainer = document.getElementById('yesterdayGracePills');
    if (!strip || !pillsContainer) return;

    const now = new Date();
    const todayKey = toDateKey(getTodayNoon());
    const yesterdayKey = toDateKey(addDays(getTodayNoon(), -1));

    if (now.getHours() >= 12 || getGraceDismissedDate() === todayKey) {
        strip.classList.add('hidden');
        return;
    }

    const pending = getYesterdayGraceHabits(yesterdayKey);
    if (pending.length === 0) {
        strip.classList.add('hidden');
        return;
    }

    if (label) {
        label.textContent = `Yesterday: ${pending.length} habit${pending.length === 1 ? '' : 's'} left`;
    }

    const actionSheetTypes = new Set(['counter', 'checklist', 'rating']);
    const pillsHtml = pending.map(habit => {
        const isSheet = actionSheetTypes.has(habit.habit_type);
        const actionAttr = isSheet ? 'open-action-sheet' : 'grace-log-yesterday';
        const emoji = habit.emoji ? `<span aria-hidden="true">${escapeHtml(habit.emoji)}</span>` : '';
        return `
            <button type="button"
                data-action="${actionAttr}"
                data-habit-id="${habit.id}"
                data-date="${yesterdayKey}"
                class="orbit-grace-pill">
                ${emoji}
                <span class="truncate max-w-[160px]">${escapeHtml(habit.name)}</span>
            </button>
        `;
    }).join('');

    if (pillsContainer.dataset.renderedHtml !== pillsHtml) {
        pillsContainer.dataset.renderedHtml = pillsHtml;
        pillsContainer.innerHTML = pillsHtml;
    }
    strip.classList.remove('hidden');
}

function stripQueryParams(keys) {
    if (
        typeof window === 'undefined' ||
        !window.location ||
        !window.history ||
        typeof window.history.replaceState !== 'function'
    ) {
        return;
    }
    const params = new URLSearchParams(window.location.search || '');
    let changed = false;
    keys.forEach(k => {
        if (params.has(k)) {
            params.delete(k);
            changed = true;
        }
    });
    if (!changed) return;
    const qs = params.toString();
    const nextUrl = `${window.location.pathname || '/'}${qs ? `?${qs}` : ''}${window.location.hash || ''}`;
    window.history.replaceState({}, '', nextUrl);
}

let deepLinkHandled = false;

function handleStartupDeepLink() {
    if (deepLinkHandled) return;
    deepLinkHandled = true;
    if (typeof window === 'undefined' || !window.location || !window.location.search) {
        return;
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get('open') === 'badges') {
        stripQueryParams(['open']);
        handleOpenBadges();
        return;
    }

    const habitParam = params.get('habit');
    if (!habitParam) return;
    stripQueryParams(['habit']);

    const habit = (state.habits || []).find(h => String(h.id) === String(habitParam));
    if (!habit) return;

    const slot = TIME_SLOT_ORDER.includes(habit.time_slot) ? habit.time_slot : 'anytime';
    if (state.collapsedSlots && state.collapsedSlots[slot]) {
        toggleCollapsedSlot(slot);
        renderDashboard({ backgroundRefresh: true });
    }

    const desktopRow = document.querySelector(`tr[data-habit-id="${habit.id}"]`);
    const mobileCard = document.querySelector(`[data-mobile-habit-id="${habit.id}"]`);
    const targetEl = (desktopRow && desktopRow.offsetParent !== null)
        ? desktopRow
        : (mobileCard || desktopRow);

    if (targetEl) {
        if (typeof targetEl.scrollIntoView === 'function') {
            targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        if (targetEl.classList) {
            targetEl.classList.add('orbit-deep-link-highlight');
            setTimeout(() => {
                targetEl.classList.remove('orbit-deep-link-highlight');
            }, 2400);
        }
    }

    if (['counter', 'checklist', 'clean_streak', 'rating'].includes(habit.habit_type)) {
        openActionModal(habit.id, toDateKey(getTodayNoon()));
    }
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
    renderYesterdayGraceStrip();

    const chartOpts = { animate: !backgroundRefresh };
    if (state.stats) {
        renderKPIs(state.stats, state.viewMode);
        renderWeeklyBarChart(state.stats, state.viewMode, chartOpts);
        renderStreakComparisonChart(state.stats, chartOpts);
    }
    applyChartPaneVisibility();
    const matrixResult = renderMatrix(state.habits, periodDays, todayKey, state.viewMode, {
        patchInPlace: backgroundRefresh,
        collapsedSlots: state.collapsedSlots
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

async function handleOpenBadges() {
    const todayKey = toDateKey(getTodayNoon());
    openBadgesModal();
    try {
        const data = await fetchBadges(todayKey);
        renderBadgesModal(data);
    } catch (error) {
        showToast(error.message || 'Failed to load badges', 'amber');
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

async function handleMoveHabit(habitId, direction, slotHint = null) {
    const habits = state.habits || [];
    const targetHabit = habits.find(h => h.id === habitId);
    if (!targetHabit) return;

    const normalizeSlot = s => (TIME_SLOT_ORDER.includes(s) ? s : 'anytime');
    const slot = normalizeSlot(slotHint || targetHabit.time_slot);

    const buckets = new Map();
    for (const key of TIME_SLOT_ORDER) buckets.set(key, []);
    for (const h of habits) {
        buckets.get(normalizeSlot(h.time_slot)).push(h);
    }

    const list = buckets.get(slot);
    const idx = list.findIndex(h => h.id === habitId);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= list.length) return;

    const prevHabits = habits.slice();
    const tmp = list[idx];
    list[idx] = list[swapIdx];
    list[swapIdx] = tmp;

    const nextHabits = [];
    for (const key of TIME_SLOT_ORDER) {
        nextHabits.push(...buckets.get(key));
    }
    const orderedIds = nextHabits.map(h => h.id);

    state.habits = nextHabits;
    renderDashboard({ backgroundRefresh: true });

    try {
        await reorderHabits({ habit_ids: orderedIds });
    } catch (error) {
        state.habits = prevHabits;
        renderDashboard({ backgroundRefresh: true });
        showToast(error.message || 'Could not reorder habits', 'amber');
    }
}

async function handleSaveHabit(event) {
    event.preventDefault();
    const nameInput = document.getElementById('habitNameInput');
    const categoryInput = document.getElementById('habitCategoryInput');
    const targetInput = document.getElementById('habitTargetInput');
    const timeSlotInput = document.getElementById('habitTimeSlotInput');
    const typeInput = document.getElementById('habitTypeInput');
    const totalPagesInput = document.getElementById('habitTotalPagesInput');
    const pagesPerDayInput = document.getElementById('habitPagesPerDayInput');
    const startingPageInput = document.getElementById('habitStartingPageInput');
    const unitLabelInput = document.getElementById('habitUnitLabelInput');
    const totalUnitsInput = document.getElementById('habitTotalUnitsInput');
    const dailyGoalUnitsInput = document.getElementById('habitDailyGoalUnitsInput');
    const startUnitInput = document.getElementById('habitStartUnitInput');
    const dailyTargetInput = document.getElementById('habitDailyTargetInput');
    const counterUnitInput = document.getElementById('habitCounterUnitInput');
    const stepSizeInput = document.getElementById('habitStepSizeInput');
    const checklistItemsInput = document.getElementById('habitChecklistItemsInput');
    const startDateInput = document.getElementById('habitStartDateInput');
    const lowLabelInput = document.getElementById('habitLowLabelInput');
    const highLabelInput = document.getElementById('habitHighLabelInput');
    const name = nameInput.value.trim();
    if (!name) return;

    const habitType = typeInput ? typeInput.value : 'positive';
    const rawSlot = timeSlotInput ? timeSlotInput.value : 'anytime';
    const timeSlot = TIME_SLOT_ORDER.includes(rawSlot) ? rawSlot : 'anytime';
    const payload = {
        name,
        category: categoryInput.value,
        emoji: state.selectedEmoji,
        color: state.selectedColor,
        target_per_week: parseInt(targetInput.value, 10) || 7,
        habit_type: habitType,
        time_slot: timeSlot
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
    } else if (habitType === 'counter') {
        const dailyTarget = parseFloat(dailyTargetInput ? dailyTargetInput.value : '');
        const stepSize = parseFloat(stepSizeInput ? stepSizeInput.value : '1');
        const unitLabel = (counterUnitInput ? counterUnitInput.value : '').trim() || 'times';
        if (!Number.isFinite(dailyTarget) || dailyTarget <= 0) {
            showToast('Daily target must be greater than 0.', 'amber');
            return;
        }
        if (!Number.isFinite(stepSize) || stepSize <= 0) {
            showToast('Step size must be greater than 0.', 'amber');
            return;
        }
        payload.daily_target = dailyTarget;
        payload.step_size = stepSize;
        payload.unit_label = unitLabel;
    } else if (habitType === 'checklist') {
        const rawText = checklistItemsInput ? checklistItemsInput.value : '';
        const items = rawText
            .split('\n')
            .map(line => line.trim())
            .filter(Boolean);
        if (items.length < 2 || items.length > 10) {
            showToast('Checklist needs between 2 and 10 items (one per line).', 'amber');
            return;
        }
        if (items.some(item => item.length > 40)) {
            showToast('Each checklist item must be 40 characters or fewer.', 'amber');
            return;
        }
        payload.checklist_items = items;
    } else if (habitType === 'clean_streak') {
        const startDate = (startDateInput ? startDateInput.value : '').trim();
        if (startDate) {
            payload.start_date = startDate;
        }
    } else if (habitType === 'rating') {
        payload.low_label = (lowLabelInput ? lowLabelInput.value : '').trim() || 'Low';
        payload.high_label = (highLabelInput ? highLabelInput.value : '').trim() || 'High';
    }

    const gcalPayload = getGCalFormPayload();
    if (gcalPayload.error) {
        showToast(gcalPayload.error, 'amber');
        return;
    }
    Object.assign(payload, gcalPayload);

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

function renderGCalStatus() {
    const bar = document.getElementById('gcalStatusBar');
    const dot = document.getElementById('gcalStatusDot');
    const label = document.getElementById('gcalStatusLabel');
    const hint = document.getElementById('gcalStatusHint');
    const btn = document.getElementById('gcalSyncBtn');
    const btnLabel = document.getElementById('gcalSyncBtnLabel');
    if (!dot || !label || !btn) return;

    const status = state.gcalStatus;
    const isConfigured = Boolean(status && status.configured);
    const isConnected = Boolean(status && status.connected);
    const syncedCount = status && typeof status.synced_count === 'number' ? status.synced_count : 0;
    const lastError = status && status.last_error ? String(status.last_error).trim() : '';

    if (isConnected) {
        dot.className = 'w-2 h-2 rounded-full bg-emerald-500 shrink-0';
        label.textContent = syncedCount > 0 ? `Calendar Connected (${syncedCount})` : 'Calendar Connected';
    } else if (isConfigured) {
        dot.className = 'w-2 h-2 rounded-full bg-amber-500 shrink-0';
        label.textContent = 'Calendar Needs Setup';
    } else {
        dot.className = 'w-2 h-2 rounded-full bg-slate-400 shrink-0';
        label.textContent = 'Calendar Off';
    }

    if (hint) {
        if (lastError) {
            hint.textContent = lastError;
            hint.classList.remove('hidden');
        } else if (isConfigured && !isConnected) {
            hint.textContent = 'Run scripts/setup-gcal-auth.py';
            hint.classList.remove('hidden');
        } else {
            hint.textContent = '';
            hint.classList.add('hidden');
        }
    }

    if (bar) {
        bar.title = lastError || (isConfigured && !isConnected ? 'Run scripts/setup-gcal-auth.py' : '');
    }

    btn.disabled = !isConnected || state.gcalSyncing;
    if (btnLabel) {
        btnLabel.textContent = state.gcalSyncing ? 'Syncing...' : 'Sync Now';
    }
    const syncIcon = document.getElementById('gcalSyncIcon') || btn.querySelector('svg, i');
    if (syncIcon) {
        syncIcon.classList.toggle('animate-spin', state.gcalSyncing);
    }
}

async function refreshGCalStatus() {
    try {
        state.gcalStatus = await fetchGCalStatus();
    } catch (_error) {
        // Fail-soft: never block dashboard load if calendar status is unavailable
    }
    renderGCalStatus();
}

async function handleSyncGCalNow() {
    if (!state.gcalStatus?.connected || state.gcalSyncing) return;
    state.gcalSyncing = true;
    renderGCalStatus();
    try {
        const res = await syncGCalNow();
        await Promise.all([refreshGCalStatus(), refreshDashboard({ backgroundRefresh: true })]);
        const created = res.created || 0;
        const updated = res.updated || 0;
        const deleted = res.deleted || 0;
        const errors = res.errors || 0;
        if (created === 0 && updated === 0 && deleted === 0 && errors === 0) {
            const enabledCount = (state.habits || []).filter(h => h.sync_to_calendar === true).length;
            if (enabledCount === 0) {
                showToast('All synced — 0 habits enabled for Calendar', 'indigo');
            } else {
                showToast('Calendar already up to date', 'emerald');
            }
        } else {
            const summary = `Synced: ${created} created, ${updated} updated, ${deleted} deleted`;
            if (errors > 0) {
                showToast(`${summary} (${errors} error${errors === 1 ? '' : 's'})`, 'amber');
            } else {
                showToast(summary, 'emerald');
            }
        }
    } catch (error) {
        console.error('[Orbit GCal Sync]', error);
        showToast(error.message || 'Google Calendar sync failed', 'amber');
    } finally {
        state.gcalSyncing = false;
        renderGCalStatus();
    }
}

let pendingBackupPayload = null;

function resetRestorePanel() {
    pendingBackupPayload = null;
    const panel = document.getElementById('restoreConfirmPanel');
    const fileInput = document.getElementById('restoreBackupFileInput');
    const confirmBtn = document.getElementById('confirmRestoreBtn');
    if (panel) panel.classList.add('hidden');
    if (fileInput) fileInput.value = '';
    if (confirmBtn) confirmBtn.disabled = false;
}

function openBackupModal() {
    const modal = document.getElementById('backupModal');
    if (!modal) return;
    resetRestorePanel();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    syncBodyScrollLock();
    if (typeof window.lucide !== 'undefined') {
        window.lucide.createIcons();
    }
}

function closeBackupModal() {
    const modal = document.getElementById('backupModal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    resetRestorePanel();
    syncBodyScrollLock();
}

async function handleDownloadBackup() {
    try {
        const data = await exportBackup();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const filename = `habit-orbit-backup-${toDateKey(getTodayNoon())}.json`;
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        showToast(`Saved ${filename}`, 'emerald');
    } catch (error) {
        showToast(error.message || 'Failed to download backup', 'amber');
    }
}

async function handleBackupFileSelected(event) {
    const input = event.target;
    const file = input && input.files ? input.files[0] : null;
    if (!file) {
        resetRestorePanel();
        return;
    }
    try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (
            !parsed ||
            typeof parsed !== 'object' ||
            !Array.isArray(parsed.categories) ||
            !Array.isArray(parsed.habits) ||
            !Array.isArray(parsed.completions)
        ) {
            throw new Error('Invalid backup format: expected categories, habits, and completions arrays.');
        }
        pendingBackupPayload = parsed;
        const setEl = (id, count) => {
            const el = document.getElementById(id);
            if (el) el.textContent = String(count);
        };
        setEl('restorePreviewCategories', parsed.categories.length);
        setEl('restorePreviewHabits', parsed.habits.length);
        setEl('restorePreviewCompletions', parsed.completions.length);
        setEl('restorePreviewMedals', Array.isArray(parsed.medal_history) ? parsed.medal_history.length : 0);

        const panel = document.getElementById('restoreConfirmPanel');
        if (panel) panel.classList.remove('hidden');
        if (typeof window.lucide !== 'undefined') {
            window.lucide.createIcons();
        }
    } catch (error) {
        resetRestorePanel();
        showToast(error.message || 'Could not read backup JSON file.', 'amber');
    }
}

async function handleConfirmRestore() {
    if (!pendingBackupPayload) return;
    const confirmBtn = document.getElementById('confirmRestoreBtn');
    if (confirmBtn) confirmBtn.disabled = true;
    try {
        const res = await importBackup(pendingBackupPayload);
        resetRestorePanel();
        closeBackupModal();
        showToast(
            `Restored ${res.habits_imported} habits, ${res.completions_imported} logs, ${res.categories_imported} categories, ${res.medal_history_imported} medals`,
            'emerald'
        );
        await Promise.all([refreshDashboard(), refreshGCalStatus()]);
    } catch (error) {
        if (confirmBtn) confirmBtn.disabled = false;
        showToast(error.message || 'Restore failed.', 'amber');
    }
}

function handleCancelRestore() {
    resetRestorePanel();
}

function handleExportJson() {
    handleDownloadBackup();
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

function formatActionNum(value) {
    const num = Number(value) || 0;
    const rounded = Math.round(num * 100) / 100;
    if (rounded === 0) return '0';
    if (Number.isInteger(rounded)) return String(rounded);
    return String(rounded).replace(/\.?0+$/, '');
}

let activeActionHabitId = null;
let activeActionDate = null;

function syncBodyScrollLock() {
    const anyOpen = ['habitModal', 'archivedModal', 'categoryModal', 'habitActionModal', 'badgesModal', 'backupModal'].some(id => {
        const el = document.getElementById(id);
        return el && !el.classList.contains('hidden');
    });
    document.body.classList.toggle('overflow-hidden', anyOpen);
}

function renderActionModalBody() {
    const titleEl = document.getElementById('actionModalTitle');
    const subtitleEl = document.getElementById('actionModalSubtitle');
    const bodyEl = document.getElementById('actionModalBody');
    if (!bodyEl || activeActionHabitId === null || !activeActionDate) return;

    const habit = (state.habits || []).find(h => h.id === activeActionHabitId);
    if (!habit) {
        closeActionModal();
        return;
    }

    if (titleEl) {
        titleEl.textContent = `${habit.emoji || ''} ${habit.name}`.trim();
    }
    if (subtitleEl) {
        subtitleEl.textContent = activeActionDate;
    }

    const restDates = Array.isArray(habit.rest_dates) ? habit.rest_dates : [];
    const isRest = restDates.includes(activeActionDate);
    const activeHabits = state.habits || [];
    const allRested = activeHabits.length > 0 && activeHabits.every(
        h => Array.isArray(h.rest_dates) && h.rest_dates.includes(activeActionDate)
    );
    const isTodayAction = activeActionDate === toDateKey(getTodayNoon());
    const restAllLabel = allRested
        ? (isTodayAction ? 'All Resting Today (Undo)' : 'All Resting (Undo)')
        : (isTodayAction ? 'Rest All Today' : 'Rest All (This Day)');
    const restToggleHtml = `
        <div class="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
            <button type="button"
                data-action="toggle-rest-day"
                data-habit-id="${habit.id}"
                data-date="${activeActionDate}"
                data-rest-active="${isRest ? 'true' : 'false'}"
                aria-pressed="${isRest ? 'true' : 'false'}"
                class="orbit-rest-toggle w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition touch-manipulation">
                <span class="inline-flex items-center gap-2.5 min-w-0">
                    <i data-lucide="shield" class="w-4 h-4 shrink-0"></i>
                    <span class="text-sm font-semibold truncate">${isRest ? 'Rest Day Active' : 'Mark as Rest Day'}</span>
                </span>
                <span class="text-[11px] font-semibold uppercase tracking-wider shrink-0">${isRest ? 'On' : 'Off'}</span>
            </button>
            <button type="button"
                data-action="toggle-rest-day-all"
                data-date="${activeActionDate}"
                data-rest-active="${allRested ? 'true' : 'false'}"
                aria-pressed="${allRested ? 'true' : 'false'}"
                class="orbit-rest-toggle w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition touch-manipulation">
                <span class="inline-flex items-center gap-2.5 min-w-0">
                    <i data-lucide="shield-check" class="w-4 h-4 shrink-0"></i>
                    <span class="text-sm font-semibold truncate">${restAllLabel}</span>
                </span>
                <span class="text-[11px] font-semibold uppercase tracking-wider shrink-0">${allRested ? 'On' : 'All'}</span>
            </button>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">Protects streaks for this day without affecting completion rate.</p>
        </div>
    `;

    let typeBodyHtml = '';
    if (habit.habit_type === 'counter') {
        const target = Number(habit.daily_target) || 1;
        const step = Number(habit.step_size) || 1;
        const unit = habit.unit_label || 'times';
        const val = Number((habit.daily_values || {})[activeActionDate] ?? (activeActionDate === toDateKey(getTodayNoon()) ? habit.today_value : 0)) || 0;
        const pct = Math.min(100, Math.round((val / target) * 100));
        const isDone = val >= target;

        typeBodyHtml = `
            <div class="space-y-2 text-center">
                <div class="text-3xl font-extrabold tabular-nums ${isDone ? 'text-emerald-500' : 'text-slate-900 dark:text-white'}">
                    ${formatActionNum(val)} <span class="text-lg font-semibold text-slate-400">/ ${formatActionNum(target)}</span>
                </div>
                <div class="text-xs font-medium text-slate-500 dark:text-slate-400">${escapeHtml(unit)} · ${pct}% of daily goal</div>
                <div class="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mt-2">
                    <div class="h-full ${isDone ? 'bg-emerald-500' : 'bg-brand-500'} bar-transition rounded-full" style="width: ${pct}%"></div>
                </div>
            </div>
            <div class="grid grid-cols-2 gap-2.5">
                <button type="button" data-action="action-counter-delta" data-delta="-${step}"
                    class="min-h-[48px] rounded-xl text-sm font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition touch-manipulation">
                    −${formatActionNum(step)}
                </button>
                <button type="button" data-action="action-counter-delta" data-delta="${step}"
                    class="min-h-[48px] rounded-xl text-sm font-bold bg-brand-600 hover:bg-brand-500 text-white shadow-md shadow-brand-600/20 transition touch-manipulation">
                    +${formatActionNum(step)}
                </button>
            </div>
            <div class="flex items-center gap-2">
                <input id="actionCounterExactInput" type="number" step="any" min="0" value="${formatActionNum(val)}" autocomplete="off"
                    class="no-spinner flex-1 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-base sm:text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-500">
                <button type="button" data-action="action-counter-set"
                    class="px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 hover:opacity-90 transition touch-manipulation">
                    Set
                </button>
            </div>
            <button type="button" data-action="action-counter-reset"
                class="w-full py-2 rounded-xl text-xs font-semibold text-rose-500 hover:bg-rose-500/10 transition touch-manipulation">
                Reset to 0
            </button>
        `;
    } else if (habit.habit_type === 'checklist') {
        const items = Array.isArray(habit.checklist_items) ? habit.checklist_items : [];
        const checkedRaw = (habit.daily_checked_indices || {})[activeActionDate]
            ?? (activeActionDate === toDateKey(getTodayNoon()) ? habit.today_checked_indices : []);
        const checkedSet = new Set(Array.isArray(checkedRaw) ? checkedRaw : []);
        const doneCount = checkedSet.size;
        const total = items.length;
        const pct = total > 0 ? Math.min(100, Math.round((doneCount / total) * 100)) : 0;
        const isDone = total > 0 && doneCount >= total;

        const itemsHtml = items.map((label, idx) => {
            const checked = checkedSet.has(idx);
            return `
                <button type="button" data-action="action-checklist-toggle" data-index="${idx}"
                    class="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border flex items-center gap-3 text-left transition touch-manipulation ${checked ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 hover:border-brand-400'}">
                    <span class="w-5 h-5 rounded-md shrink-0 flex items-center justify-center border ${checked ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300 dark:border-slate-600'}">
                        ${checked ? '<i data-lucide="check" class="w-3.5 h-3.5 stroke-[3]"></i>' : ''}
                    </span>
                    <span class="text-sm font-medium ${checked ? 'line-through opacity-80' : ''}">${escapeHtml(label)}</span>
                </button>
            `;
        }).join('');

        typeBodyHtml = `
            <div class="space-y-1.5">
                <div class="flex items-center justify-between text-xs font-semibold">
                    <span class="${isDone ? 'text-emerald-500' : 'text-slate-600 dark:text-slate-300'}">${doneCount} / ${total} done</span>
                    <span class="text-slate-400">${pct}%</span>
                </div>
                <div class="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div class="h-full ${isDone ? 'bg-emerald-500' : 'bg-brand-500'} bar-transition rounded-full" style="width: ${pct}%"></div>
                </div>
            </div>
            <div class="space-y-2">${itemsHtml}</div>
        `;
    } else if (habit.habit_type === 'clean_streak') {
        const slipDates = Array.isArray(habit.slip_dates) ? habit.slip_dates : [];
        const isSlip = slipDates.includes(activeActionDate);
        const note = (habit.slip_notes && habit.slip_notes[activeActionDate]) || '';
        const cleanDays = Number(habit.current_streak) || 0;
        const statusPillClass = isSlip
            ? 'bg-rose-500/15 text-rose-500'
            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400';
        const statusLabel = isSlip ? 'Slip logged' : 'Clean';

        typeBodyHtml = `
            <div class="space-y-2 text-center">
                <div class="text-3xl font-extrabold tabular-nums ${isSlip ? 'text-rose-500' : 'text-emerald-500'}">
                    Clean ${cleanDays}d
                </div>
                <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${statusPillClass}">
                    <span>${statusLabel}</span>
                </div>
            </div>
            ${isSlip
                ? `
                    ${note ? `<div class="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-300">${escapeHtml(note)}</div>` : ''}
                    <button type="button" data-action="action-slip-clear"
                        class="w-full min-h-[44px] rounded-xl text-sm font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 transition touch-manipulation">
                        Remove Slip
                    </button>
                `
                : `
                    <div class="space-y-2.5">
                        <input id="actionSlipNoteInput" type="text" maxlength="120" autocomplete="off" spellcheck="false"
                            placeholder="Optional note..."
                            class="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-rose-500">
                        <button type="button" data-action="action-slip-log"
                            class="w-full min-h-[44px] rounded-xl text-sm font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 border border-rose-500/30 transition touch-manipulation">
                            Log Slip
                        </button>
                    </div>
                `
            }
        `;
    } else if (habit.habit_type === 'rating') {
        const ratings = habit.daily_ratings || {};
        const rawVal = ratings[activeActionDate] ?? (activeActionDate === toDateKey(getTodayNoon()) ? habit.today_rating : null);
        const currentVal = rawVal !== null && rawVal !== undefined ? Number(rawVal) : null;
        const lowLabel = habit.low_label || 'Low';
        const highLabel = habit.high_label || 'High';
        const hasVal = currentVal !== null && currentVal >= 1 && currentVal <= 5;

        const pillsHtml = [1, 2, 3, 4, 5].map(v => {
            const active = currentVal === v;
            return `
                <button type="button" data-action="action-rating-set" data-value="${v}"
                    class="min-h-[48px] rounded-xl text-base font-bold tabular-nums transition touch-manipulation border ${active ? 'bg-brand-600 border-brand-500 text-white shadow-md shadow-brand-600/20' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-brand-400'}">
                    ${v}
                </button>
            `;
        }).join('');

        typeBodyHtml = `
            <div class="text-center space-y-1">
                <div class="text-3xl font-extrabold tabular-nums ${hasVal ? 'text-emerald-500' : 'text-slate-400'}">
                    ${hasVal ? `${currentVal} / 5` : 'Not rated'}
                </div>
            </div>
            <div class="space-y-1.5">
                <div class="grid grid-cols-5 gap-2">${pillsHtml}</div>
                <div class="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400 px-0.5">
                    <span>${escapeHtml(lowLabel)}</span>
                    <span>${escapeHtml(highLabel)}</span>
                </div>
            </div>
            ${hasVal ? `
                <button type="button" data-action="action-rating-clear"
                    class="w-full py-2.5 rounded-xl text-xs font-semibold text-rose-500 hover:bg-rose-500/10 transition touch-manipulation">
                    Clear Rating
                </button>
            ` : ''}
        `;
    } else {
        const completedDates = Array.isArray(habit.completed_dates) ? habit.completed_dates : [];
        const isDone = completedDates.includes(activeActionDate);
        const streakSuffix = habit.streak_unit === 'weeks' ? 'w' : 'd';
        const statusText = isRest ? 'Rest Day' : (isDone ? 'Completed' : 'Not logged');
        const statusClasses = isRest
            ? 'bg-sky-500/15 text-sky-500'
            : (isDone ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400');

        typeBodyHtml = `
            <div class="space-y-2 text-center">
                <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${statusClasses}">
                    <span>${statusText}</span>
                </div>
                <div class="text-xs text-slate-500 dark:text-slate-400">
                    Current streak: <span class="font-semibold text-slate-700 dark:text-slate-200">${Number(habit.current_streak) || 0}${streakSuffix}</span>
                </div>
            </div>
        `;
    }

    bodyEl.innerHTML = `${typeBodyHtml}${restToggleHtml}`;

    if (typeof window.lucide !== 'undefined') {
        window.lucide.createIcons();
    }
}

function openActionModal(habitId, dateKey) {
    const todayKey = toDateKey(getTodayNoon());
    if (dateKey > todayKey) {
        showToast('Cannot log future dates!', 'amber');
        return;
    }
    const modal = document.getElementById('habitActionModal');
    if (!modal) return;
    activeActionHabitId = habitId;
    activeActionDate = dateKey;
    renderActionModalBody();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    document.body.classList.add('overflow-hidden');
}

function closeActionModal() {
    const modal = document.getElementById('habitActionModal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    activeActionHabitId = null;
    activeActionDate = null;
    syncBodyScrollLock();
}

async function handleCounterUpdate(habitId, dateKey, { delta = null, value = null } = {}) {
    const todayKey = toDateKey(getTodayNoon());
    if (dateKey > todayKey) {
        showToast('Cannot log future dates!', 'amber');
        return;
    }
    const habit = (state.habits || []).find(h => h.id === habitId);
    const wasDone = habit ? (habit.completed_dates || []).includes(dateKey) : false;
    try {
        const res = await updateCounterLog(habitId, { date: dateKey, today: todayKey, delta, value });
        await refreshDashboard({ backgroundRefresh: true });
        if (activeActionHabitId === habitId && activeActionDate === dateKey) {
            renderActionModalBody();
        }
        if (res.completed && !wasDone) {
            if (dateKey === todayKey) {
                triggerCelebration();
                showToast(`Target hit! (${res.display_badge})`, 'emerald');
            }
        }
    } catch (error) {
        showToast(error.message || 'Could not update counter', 'amber');
    }
}

async function handleChecklistToggle(habitId, dateKey, index) {
    const todayKey = toDateKey(getTodayNoon());
    if (dateKey > todayKey) {
        showToast('Cannot log future dates!', 'amber');
        return;
    }
    const habit = (state.habits || []).find(h => h.id === habitId);
    const wasDone = habit ? (habit.completed_dates || []).includes(dateKey) : false;
    try {
        const res = await updateChecklistLog(habitId, { date: dateKey, today: todayKey, toggleIndex: index });
        await refreshDashboard({ backgroundRefresh: true });
        if (activeActionHabitId === habitId && activeActionDate === dateKey) {
            renderActionModalBody();
        }
        if (res.completed && !wasDone && dateKey === todayKey) {
            triggerCelebration();
            showToast(`Checklist complete! (${res.display_badge})`, 'emerald');
        }
    } catch (error) {
        showToast(error.message || 'Could not update checklist', 'amber');
    }
}

async function handleSlipUpdate(habitId, dateKey, { isSlip, note = null } = {}) {
    const todayKey = toDateKey(getTodayNoon());
    if (dateKey > todayKey) {
        showToast('Cannot log future dates!', 'amber');
        return;
    }
    try {
        await updateSlipLog(habitId, { date: dateKey, today: todayKey, isSlip, note });
        await refreshDashboard({ backgroundRefresh: true });
        if (activeActionHabitId === habitId && activeActionDate === dateKey) {
            renderActionModalBody();
        }
        showToast(isSlip ? 'Slip logged.' : 'Slip removed.', isSlip ? 'slate' : 'emerald');
    } catch (error) {
        showToast(error.message || 'Could not update slip', 'amber');
    }
}

async function handleRatingUpdate(habitId, dateKey, value = null) {
    const todayKey = toDateKey(getTodayNoon());
    if (dateKey > todayKey) {
        showToast('Cannot log future dates!', 'amber');
        return;
    }
    const habit = (state.habits || []).find(h => h.id === habitId);
    const wasRated = habit && (habit.completed_dates || []).includes(dateKey);
    try {
        const res = await updateRatingLog(habitId, { date: dateKey, today: todayKey, value });
        await refreshDashboard({ backgroundRefresh: true });
        if (activeActionHabitId === habitId && activeActionDate === dateKey) {
            renderActionModalBody();
        }
        if (value !== null && value !== undefined && !wasRated && dateKey === todayKey) {
            showToast(`Rated ${res.display_badge}`, 'emerald');
        } else if (value === null) {
            showToast('Rating cleared.', 'slate');
        }
    } catch (error) {
        showToast(error.message || 'Could not update rating', 'amber');
    }
}

async function handleToggleRestDay(habitId, dateKey, nextActive) {
    const todayKey = toDateKey(getTodayNoon());
    if (dateKey > todayKey) {
        showToast('Cannot log future dates!', 'amber');
        return;
    }
    try {
        const res = await setRestDay(habitId, dateKey, nextActive, todayKey);
        await refreshDashboard({ backgroundRefresh: true });
        if (activeActionHabitId === habitId && activeActionDate === dateKey) {
            renderActionModalBody();
        }
        showToast(
            res && res.active ? 'Rest day marked — streak protected.' : 'Rest day removed.',
            res && res.active ? 'indigo' : 'slate'
        );
    } catch (error) {
        showToast(error.message || 'Could not update rest day', 'amber');
    }
}

async function handleToggleRestDayAll(dateKey, nextActive) {
    const todayKey = toDateKey(getTodayNoon());
    if (dateKey > todayKey) {
        showToast('Cannot log future dates!', 'amber');
        return;
    }
    try {
        const res = await setRestDayAll(dateKey, nextActive, todayKey);
        await refreshDashboard({ backgroundRefresh: true });
        if (activeActionHabitId !== null && activeActionDate === dateKey) {
            renderActionModalBody();
        }
        const count = res && typeof res.updated_count === 'number' ? res.updated_count : 0;
        const dayLabel = dateKey === todayKey ? 'today' : dateKey;
        showToast(
            res && res.active
                ? `All ${count} habit${count === 1 ? '' : 's'} shielded for ${dayLabel}`
                : `Rest day cleared for ${count} habit${count === 1 ? '' : 's'}`,
            res && res.active ? 'indigo' : 'slate'
        );
    } catch (error) {
        showToast(error.message || 'Could not update rest day for all habits', 'amber');
    }
}

function closeCategoryModal() {
    const modal = document.getElementById('categoryModal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    syncBodyScrollLock();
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
        if (action === 'retry-offline') {
            refreshDashboard();
            refreshGCalStatus();
        } else if (action === 'dismiss-yesterday-grace') {
            const todayKey = toDateKey(getTodayNoon());
            setGraceDismissedDate(todayKey);
            renderYesterdayGraceStrip();
        } else if (action === 'grace-log-yesterday') {
            const yesterdayKey = target.dataset.date || toDateKey(addDays(getTodayNoon(), -1));
            handleToggleDate(Number(target.dataset.habitId), yesterdayKey);
        } else if (action === 'toggle-date') {
            handleToggleDate(Number(target.dataset.habitId), target.dataset.date);
        } else if (action === 'open-action-sheet') {
            openActionModal(Number(target.dataset.habitId), target.dataset.date);
        } else if (action === 'close-action-modal') {
            closeActionModal();
        } else if (action === 'quick-counter-inc') {
            const habit = (state.habits || []).find(h => h.id === Number(target.dataset.habitId));
            const step = habit ? (Number(habit.step_size) || 1) : 1;
            handleCounterUpdate(Number(target.dataset.habitId), target.dataset.date || toDateKey(getTodayNoon()), { delta: step });
        } else if (action === 'action-counter-delta') {
            if (activeActionHabitId !== null && activeActionDate) {
                handleCounterUpdate(activeActionHabitId, activeActionDate, { delta: Number(target.dataset.delta || 0) });
            }
        } else if (action === 'action-counter-set') {
            const input = document.getElementById('actionCounterExactInput');
            if (input && activeActionHabitId !== null && activeActionDate) {
                const parsed = parseFloat(input.value);
                if (!Number.isFinite(parsed) || parsed < 0) {
                    showToast('Enter a number 0 or greater.', 'amber');
                } else {
                    handleCounterUpdate(activeActionHabitId, activeActionDate, { value: parsed });
                }
            }
        } else if (action === 'action-counter-reset') {
            if (activeActionHabitId !== null && activeActionDate) {
                handleCounterUpdate(activeActionHabitId, activeActionDate, { value: 0 });
            }
        } else if (action === 'action-checklist-toggle') {
            if (activeActionHabitId !== null && activeActionDate) {
                handleChecklistToggle(activeActionHabitId, activeActionDate, Number(target.dataset.index));
            }
        } else if (action === 'action-slip-log') {
            if (activeActionHabitId !== null && activeActionDate) {
                const noteInput = document.getElementById('actionSlipNoteInput');
                const note = noteInput ? noteInput.value.trim() : '';
                handleSlipUpdate(activeActionHabitId, activeActionDate, { isSlip: true, note: note || null });
            }
        } else if (action === 'action-slip-clear') {
            if (activeActionHabitId !== null && activeActionDate) {
                handleSlipUpdate(activeActionHabitId, activeActionDate, { isSlip: false, note: null });
            }
        } else if (action === 'action-rating-set') {
            if (activeActionHabitId !== null && activeActionDate) {
                const val = Number(target.dataset.value);
                if (Number.isInteger(val) && val >= 1 && val <= 5) {
                    handleRatingUpdate(activeActionHabitId, activeActionDate, val);
                }
            }
        } else if (action === 'action-rating-clear') {
            if (activeActionHabitId !== null && activeActionDate) {
                handleRatingUpdate(activeActionHabitId, activeActionDate, null);
            }
        } else if (action === 'toggle-rest-day') {
            const habitId = Number(target.dataset.habitId || activeActionHabitId);
            const dateKey = target.dataset.date || activeActionDate || toDateKey(getTodayNoon());
            const isCurrentlyRest = target.dataset.restActive === 'true';
            if (habitId && dateKey) {
                handleToggleRestDay(habitId, dateKey, !isCurrentlyRest);
            }
        } else if (action === 'toggle-rest-day-all') {
            const dateKey = target.dataset.date || activeActionDate || toDateKey(getTodayNoon());
            const isCurrentlyAllRest = target.dataset.restActive === 'true';
            if (dateKey) {
                handleToggleRestDayAll(dateKey, !isCurrentlyAllRest);
            }
        } else if (action === 'toggle-slot-collapse') {
            toggleCollapsedSlot(target.dataset.slot);
            renderDashboard({ backgroundRefresh: true });
        } else if (action === 'move-habit-up') {
            handleMoveHabit(Number(target.dataset.habitId), 'up', target.dataset.slot || null);
        } else if (action === 'move-habit-down') {
            handleMoveHabit(Number(target.dataset.habitId), 'down', target.dataset.slot || null);
        } else if (action === 'edit-habit') {
            const habit = state.habits.find(h => h.id === Number(target.dataset.habitId));
            if (habit) openModal(habit);
        } else if (action === 'archive-habit') {
            handleArchiveHabit(Number(target.dataset.habitId), target.dataset.habitName || 'Habit');
        } else if (action === 'open-archived') {
            handleOpenArchived();
        } else if (action === 'close-archived') {
            closeArchivedModal();
        } else if (action === 'open-badges') {
            handleOpenBadges();
        } else if (action === 'close-badges') {
            closeBadgesModal();
        } else if (action === 'open-backup') {
            openBackupModal();
        } else if (action === 'close-backup') {
            closeBackupModal();
        } else if (action === 'download-backup') {
            handleDownloadBackup();
        } else if (action === 'confirm-restore-backup') {
            handleConfirmRestore();
        } else if (action === 'cancel-restore-backup') {
            handleCancelRestore();
        } else if (action === 'set-badges-tab') {
            setBadgesTab(target.dataset.tab || 'active');
        } else if (action === 'restore-habit') {
            handleRestoreHabit(Number(target.dataset.habitId), target.dataset.habitName || 'Habit');
        } else if (action === 'permanent-delete-habit') {
            handlePermanentDelete(Number(target.dataset.habitId), target.dataset.habitName || 'Habit');
        } else if (action === 'export-json') {
            handleExportJson();
        } else if (action === 'sync-gcal') {
            handleSyncGCalNow();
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

    const syncCalendarToggle = document.getElementById('habitSyncCalendarToggle');
    if (syncCalendarToggle) {
        syncCalendarToggle.addEventListener('change', syncHabitGCalFields);
    }

    const restoreFileInput = document.getElementById('restoreBackupFileInput');
    if (restoreFileInput) {
        restoreFileInput.addEventListener('change', handleBackupFileSelected);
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
            closeActionModal();
            closeBadgesModal();
            closeBackupModal();
        }
    });

    ['habitModal', 'archivedModal', 'categoryModal', 'habitActionModal', 'badgesModal', 'backupModal'].forEach(id => {
        const modalEl = document.getElementById(id);
        if (!modalEl) return;
        modalEl.addEventListener('click', event => {
            if (event.target === modalEl) {
                if (id === 'habitModal') closeModal();
                else if (id === 'archivedModal') closeArchivedModal();
                else if (id === 'categoryModal') closeCategoryModal();
                else if (id === 'habitActionModal') closeActionModal();
                else if (id === 'badgesModal') closeBadgesModal();
                else if (id === 'backupModal') closeBackupModal();
            }
        });
    });
}

const LIVE_SYNC_INTERVAL_MS = 10000;

window.addEventListener('DOMContentLoaded', async () => {
    setNetworkStatusHandler(isOnline => setOfflineBannerVisible(!isOnline));
    initTheme();
    initCustomSelects();
    renderCategoryFilterBar();
    bindEvents();
    await refreshDashboard();
    handleStartupDeepLink();
    refreshGCalStatus();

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
