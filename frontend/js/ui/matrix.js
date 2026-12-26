import { COLOR_PALETTES, TIME_SLOT_META, TIME_SLOT_ORDER } from '../config.js?v=i32';
import { toDateKey } from '../dates.js?v=i32';
import { escapeHtml } from './toast.js?v=i32';

function normalizeTimeSlot(slot) {
    return TIME_SLOT_ORDER.includes(slot) ? slot : 'anytime';
}

function groupHabitsByTimeSlot(habits) {
    const buckets = new Map();
    for (const slot of TIME_SLOT_ORDER) {
        buckets.set(slot, []);
    }
    for (const habit of habits || []) {
        const slot = normalizeTimeSlot(habit.time_slot);
        buckets.get(slot).push(habit);
    }
    const groups = [];
    for (const slot of TIME_SLOT_ORDER) {
        const list = buckets.get(slot);
        if (list && list.length > 0) {
            groups.push({
                slot,
                meta: TIME_SLOT_META[slot] || { label: 'Anytime', icon: 'clock' },
                habits: list
            });
        }
    }
    return groups;
}

function renderReorderButtons(habitId, slot, index, total, safeName) {
    const disableUp = index <= 0;
    const disableDown = index >= total - 1;
    return `
        <button
            type="button"
            data-action="move-habit-up"
            data-habit-id="${habitId}"
            data-slot="${slot}"
            ${disableUp ? 'disabled' : ''}
            class="orbit-reorder-btn"
            title="Move ${safeName} up"
            aria-label="Move ${safeName} up">
            <span aria-hidden="true" class="text-xs font-bold leading-none">↑</span>
        </button>
        <button
            type="button"
            data-action="move-habit-down"
            data-habit-id="${habitId}"
            data-slot="${slot}"
            ${disableDown ? 'disabled' : ''}
            class="orbit-reorder-btn"
            title="Move ${safeName} down"
            aria-label="Move ${safeName} down">
            <span aria-hidden="true" class="text-xs font-bold leading-none">↓</span>
        </button>
    `;
}

const SHORT_DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MOBILE_WEEKDAY_INITIALS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function getDayCellState({ key, todayKey, isDone, isPartial = false, isSlip = false, isClean = false, isRest = false, safeName, palette, animateDone = true }) {
    const isToday = key === todayKey;
    const isFuture = key > todayKey;

    if (isRest && !isFuture) {
        return {
            isFuture,
            isDone: false,
            isPartial: false,
            isSlip: false,
            isClean: false,
            isRest: true,
            btnClasses: 'orbit-rest-cell hover:scale-105',
            title: `${safeName} — ${key} (Rest)`
        };
    }
    if (isSlip) {
        return {
            isFuture,
            isDone: false,
            isPartial: false,
            isSlip: true,
            isClean: false,
            isRest: false,
            btnClasses: 'bg-rose-500/15 border border-rose-500/50 text-rose-500 hover:bg-rose-500/25 hover:scale-105',
            title: `${safeName} — ${key} (Slip)`
        };
    }
    if (isClean) {
        return {
            isFuture,
            isDone: true,
            isPartial: false,
            isSlip: false,
            isClean: true,
            isRest: false,
            btnClasses: `bg-emerald-500 text-white shadow-sm${animateDone ? ' animate-pop' : ''}`,
            title: `${safeName} — ${key} (Clean)`
        };
    }
    if (isDone) {
        return {
            isFuture,
            isDone: true,
            isPartial: false,
            isSlip: false,
            isClean: false,
            isRest: false,
            btnClasses: `${palette.bg} text-white shadow-sm${animateDone ? ' animate-pop' : ''}`,
            title: `${safeName} — ${key}`
        };
    }
    if (isFuture) {
        return {
            isFuture,
            isDone: false,
            isPartial: false,
            isSlip: false,
            isClean: false,
            isRest: false,
            btnClasses: 'bg-slate-100/50 dark:bg-slate-800/30 border border-dashed border-slate-200 dark:border-slate-800 opacity-40 cursor-not-allowed',
            title: `${safeName} — ${key}`
        };
    }
    if (isPartial) {
        return {
            isFuture,
            isDone: false,
            isPartial: true,
            isSlip: false,
            isClean: false,
            isRest: false,
            btnClasses: 'bg-sky-500/15 border border-sky-500/60 text-sky-600 dark:text-sky-300 hover:bg-sky-500/25 hover:scale-105',
            title: `${safeName} — ${key}`
        };
    }
    if (isToday) {
        return {
            isFuture,
            isDone: false,
            isPartial: false,
            isSlip: false,
            isClean: false,
            isRest: false,
            btnClasses: `bg-slate-50 dark:bg-slate-800/80 border-2 ${palette.border} hover:scale-105`,
            title: `${safeName} — ${key}`
        };
    }
    return {
        isFuture,
        isDone: false,
        isPartial: false,
        isSlip: false,
        isClean: false,
        isRest: false,
        btnClasses: 'bg-slate-100/90 dark:bg-slate-800/75 border border-slate-200/80 dark:border-slate-700/70 hover:border-slate-400 dark:hover:border-slate-500 hover:scale-105',
        title: `${safeName} — ${key}`
    };
}

function getCleanBadgeClasses(isSlipToday) {
    return isSlipToday
        ? 'bg-rose-500/15 text-rose-500'
        : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400';
}

function getRatingBadgeClasses(hasRating) {
    return hasRating
        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400';
}

function formatCounterNum(value) {
    const num = Number(value) || 0;
    const rounded = Math.round(num * 100) / 100;
    if (rounded === 0) return '0';
    if (Number.isInteger(rounded)) return String(rounded);
    return String(rounded).replace(/\.?0+$/, '');
}

function getProgressBadgeClasses(isDone, isPartial) {
    if (isDone) return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400';
    if (isPartial) return 'bg-sky-500/10 text-sky-600 dark:text-sky-400';
    return 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400';
}

function getBookBadgeClasses(isFinished) {
    return isFinished
        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
        : 'bg-brand-500/10 text-brand-600 dark:text-brand-400';
}

function getScheduledBadgeClasses(quotaMet) {
    return quotaMet
        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
        : 'bg-sky-500/10 text-sky-600 dark:text-sky-400';
}

function formatBookProgressText(habit) {
    const pagesRead = habit.pages_read ?? 0;
    const totalPages = habit.total_pages ?? 0;
    const progressPct = habit.book_progress_pct ?? 0;
    return `${pagesRead} / ${totalPages} p. (${progressPct}%)`;
}

function formatMilestoneProgressText(habit) {
    const unitsRead = habit.units_read ?? 0;
    const totalUnits = habit.total_units ?? 0;
    const progressPct = habit.milestone_progress_pct ?? 0;
    return `${unitsRead} / ${totalUnits} (${progressPct}%)`;
}

function computeHabitViewModel(habit, periodDays, isMonth) {
    const palette = COLOR_PALETTES[habit.color] || COLOR_PALETTES.indigo;
    const completedSet = new Set(habit.completed_dates || []);
    const daysCount = periodDays.length;
    const periodCompletedCount = periodDays.reduce(
        (acc, d) => acc + (completedSet.has(toDateKey(d)) ? 1 : 0),
        0
    );
    const weeklyTarget = habit.target_per_week || 7;
    const target = isMonth
        ? Math.min(daysCount, Math.round((weeklyTarget * daysCount) / 7))
        : weeklyTarget;
    const goalPct = target > 0 ? Math.min(100, Math.round((periodCompletedCount / target) * 100)) : 0;

    const streakSuffix = habit.streak_unit === 'weeks' ? 'w' : 'd';

    const isBook = habit.habit_type === 'book';
    const isFinished = isBook && Boolean(habit.is_finished);
    const bookRangeLabel = isBook ? (habit.book_range_label || '') : '';
    const bookProgressText = isBook && habit.total_pages ? formatBookProgressText(habit) : '';

    const isScheduled = habit.habit_type === 'scheduled';
    const weekCompleted = habit.week_completed ?? 0;
    const weekTarget = habit.week_target ?? weeklyTarget;
    const scheduledQuotaMet = isScheduled && weekCompleted >= weekTarget;
    const scheduledBadgeText = isScheduled ? `${weekCompleted}/${weekTarget} wk` : '';

    const isMilestone = habit.habit_type === 'milestone';
    const milestoneFinished = isMilestone && Boolean(habit.is_finished);
    const milestoneRangeLabel = isMilestone ? (habit.milestone_range_label || '') : '';
    const milestoneProgressText = isMilestone && habit.total_units ? formatMilestoneProgressText(habit) : '';

    const isCounter = habit.habit_type === 'counter';
    const dailyTarget = Number(habit.daily_target) || 1;
    const todayValue = Number(habit.today_value) || 0;
    const dailyValues = (isCounter && habit.daily_values) ? habit.daily_values : {};
    const counterDone = isCounter && todayValue >= dailyTarget;
    const counterPartial = isCounter && todayValue > 0 && todayValue < dailyTarget;
    const counterBadgeText = isCounter
        ? (habit.display_badge || `${formatCounterNum(todayValue)}/${formatCounterNum(dailyTarget)}`)
        : '';

    const isChecklist = habit.habit_type === 'checklist';
    const checklistItems = Array.isArray(habit.checklist_items) ? habit.checklist_items : [];
    const checklistTotal = checklistItems.length;
    const todayChecked = Array.isArray(habit.today_checked_indices) ? habit.today_checked_indices : [];
    const dailyCheckedIndices = (isChecklist && habit.daily_checked_indices) ? habit.daily_checked_indices : {};
    const checklistDone = isChecklist && checklistTotal > 0 && todayChecked.length >= checklistTotal;
    const checklistPartial = isChecklist && todayChecked.length > 0 && todayChecked.length < checklistTotal;
    const checklistBadgeText = isChecklist
        ? (habit.display_badge || `${todayChecked.length}/${checklistTotal}`)
        : '';

    const isCleanStreak = habit.habit_type === 'clean_streak';
    const startDate = isCleanStreak ? (habit.start_date || '') : '';
    const todayIsSlip = isCleanStreak && Boolean(habit.today_is_slip);
    const slipSet = new Set(isCleanStreak && Array.isArray(habit.slip_dates) ? habit.slip_dates : []);
    const cleanBadgeText = isCleanStreak ? `Clean ${habit.current_streak}d` : '';

    const isRating = habit.habit_type === 'rating';
    const dailyRatings = (isRating && habit.daily_ratings) ? habit.daily_ratings : {};
    const todayRating = isRating && habit.today_rating !== null && habit.today_rating !== undefined
        ? Number(habit.today_rating)
        : null;
    const ratingHasToday = isRating && todayRating !== null && todayRating >= 1 && todayRating <= 5;
    const ratingBadgeText = isRating
        ? (habit.display_badge || (ratingHasToday ? `${todayRating}/5` : '–/5'))
        : '';

    const restSet = new Set(Array.isArray(habit.rest_dates) ? habit.rest_dates : []);
    const todayIsRest = Boolean(habit.today_is_rest);

    const usesActionSheet = isCounter || isChecklist || isCleanStreak || isRating;

    const goalTextClass = periodCompletedCount >= target
        ? 'text-emerald-500'
        : 'text-slate-600 dark:text-slate-300';
    const goalFillClass = periodCompletedCount >= target ? 'bg-emerald-500' : palette.bg;

    const showGCalChip = Boolean(habit.sync_to_calendar && habit.reminder_time);
    const gcalReminderTime = showGCalChip ? String(habit.reminder_time) : '';

    return {
        palette,
        completedSet,
        periodCompletedCount,
        target,
        goalPct,
        goalLabelText: `${periodCompletedCount}/${target}`,
        goalTextClass,
        goalFillClass,
        streakSuffix,
        isBook,
        isFinished,
        bookRangeLabel,
        bookProgressText,
        isScheduled,
        scheduledQuotaMet,
        scheduledBadgeText,
        isMilestone,
        milestoneFinished,
        milestoneRangeLabel,
        milestoneProgressText,
        isCounter,
        dailyTarget,
        dailyValues,
        counterDone,
        counterPartial,
        counterBadgeText,
        isChecklist,
        checklistTotal,
        dailyCheckedIndices,
        checklistDone,
        checklistPartial,
        checklistBadgeText,
        isCleanStreak,
        startDate,
        todayIsSlip,
        slipSet,
        cleanBadgeText,
        isRating,
        dailyRatings,
        todayRating,
        ratingHasToday,
        ratingBadgeText,
        usesActionSheet,
        restSet,
        todayIsRest,
        showGCalChip,
        gcalReminderTime
    };
}

function getCleanDayFlags(vm, key, todayKey) {
    if (!vm.isCleanStreak || key > todayKey) {
        return { isSlip: false, isClean: false };
    }
    if (vm.slipSet.has(key)) {
        return { isSlip: true, isClean: false };
    }
    if (vm.startDate && key >= vm.startDate) {
        return { isSlip: false, isClean: true };
    }
    return { isSlip: false, isClean: false };
}

function getRatingDayValue(vm, key) {
    if (!vm.isRating) return null;
    const raw = vm.dailyRatings[key];
    const num = raw !== null && raw !== undefined ? Number(raw) : NaN;
    return Number.isInteger(num) && num >= 1 && num <= 5 ? num : null;
}

function getDayPartialMeta(vm, key) {
    if (vm.isCounter) {
        const val = Number(vm.dailyValues[key]) || 0;
        if (val > 0 && val < vm.dailyTarget) {
            return { isPartial: true, label: formatCounterNum(val) };
        }
        return { isPartial: false, label: '' };
    }
    if (vm.isChecklist && vm.checklistTotal > 0) {
        const arr = vm.dailyCheckedIndices[key];
        const count = Array.isArray(arr) ? arr.length : 0;
        if (count > 0 && count < vm.checklistTotal) {
            return { isPartial: true, label: `${count}/${vm.checklistTotal}` };
        }
        return { isPartial: false, label: '' };
    }
    return { isPartial: false, label: '' };
}

function renderMobileDayButton({ habitId, key, dayNum, weekdayLabel, todayKey, isDone, vm, safeName, isMonth }) {
    const isRest = key <= todayKey && vm.restSet.has(key);
    const cleanFlags = isRest ? { isSlip: false, isClean: false } : getCleanDayFlags(vm, key, todayKey);
    const ratingVal = isRest ? null : getRatingDayValue(vm, key);
    const effectiveDone = isRest
        ? false
        : vm.isCleanStreak
            ? cleanFlags.isClean
            : vm.isRating
                ? ratingVal !== null
                : isDone;
    const partial = (isRest || effectiveDone || cleanFlags.isSlip || vm.isCleanStreak || vm.isRating)
        ? { isPartial: false, label: '' }
        : getDayPartialMeta(vm, key);
    const cell = getDayCellState({
        key,
        todayKey,
        isDone: effectiveDone,
        isPartial: partial.isPartial,
        isSlip: cleanFlags.isSlip,
        isClean: cleanFlags.isClean,
        isRest,
        safeName,
        palette: vm.palette
    });
    const actionAttr = vm.usesActionSheet ? 'data-action="open-action-sheet"' : 'data-action="toggle-date"';
    const ratingAttr = ratingVal !== null ? String(ratingVal) : '';
    const ariaAttr = cell.isRest ? `aria-label="${cell.title}"` : '';

    if (isMonth) {
        const content = cell.isRest
            ? `<i data-lucide="shield" class="w-3.5 h-3.5"></i>`
            : cleanFlags.isSlip
                ? '✕'
                : (ratingVal !== null ? String(ratingVal) : String(dayNum));
        return `
            <button
                type="button"
                ${actionAttr}
                data-habit-id="${habitId}"
                data-date="${key}"
                data-day-key="${key}"
                data-done="${cell.isDone ? '1' : '0'}"
                data-rest="${cell.isRest ? '1' : '0'}"
                data-slip="${cleanFlags.isSlip ? '1' : '0'}"
                data-rating="${ratingAttr}"
                data-partial="${partial.isPartial ? partial.label : ''}"
                ${cell.isFuture ? 'disabled' : ''}
                title="${cell.title}"
                ${ariaAttr}
                class="h-9 rounded-lg touch-manipulation flex items-center justify-center text-[11px] font-semibold tabular-nums transition-all duration-150 focus:outline-none ${cell.btnClasses}">
                ${content}
            </button>
        `;
    }

    const bottomContent = cell.isRest
        ? `<i data-lucide="shield" class="w-3.5 h-3.5"></i>`
        : cleanFlags.isSlip
            ? `<span class="text-[11px] font-extrabold leading-none">✕</span>`
            : ratingVal !== null
                ? `<span class="text-xs font-extrabold tabular-nums leading-none">${ratingVal}</span>`
                : cell.isDone
                    ? `<i data-lucide="check" class="w-3.5 h-3.5 stroke-[3]"></i>`
                    : partial.isPartial
                        ? `<span class="text-[10px] font-bold tabular-nums leading-none">${escapeHtml(partial.label)}</span>`
                        : `<span class="text-[11px] font-bold tabular-nums leading-none">${dayNum}</span>`;

    return `
        <button
            type="button"
            ${actionAttr}
            data-habit-id="${habitId}"
            data-date="${key}"
            data-day-key="${key}"
            data-done="${cell.isDone ? '1' : '0'}"
            data-rest="${cell.isRest ? '1' : '0'}"
            data-slip="${cleanFlags.isSlip ? '1' : '0'}"
            data-rating="${ratingAttr}"
            data-partial="${partial.isPartial ? partial.label : ''}"
            ${cell.isFuture ? 'disabled' : ''}
            title="${cell.title}"
            ${ariaAttr}
            class="h-11 rounded-xl touch-manipulation flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-all duration-150 focus:outline-none ${cell.btnClasses}">
            <span class="${cell.isDone ? 'text-white/80' : (cell.isRest ? 'text-sky-400' : (cleanFlags.isSlip ? 'text-rose-400' : 'text-slate-400'))} leading-none">${weekdayLabel}</span>
            ${bottomContent}
        </button>
    `;
}

function renderHabitCueHtml(habit, vm, todayKey, isMobile) {
    const prefix = isMobile ? 'mobile-' : '';
    const sizeCls = isMobile
        ? 'text-[10px] font-semibold px-1.5 py-0.5 rounded-md'
        : 'text-[10px] sm:text-[11px] font-semibold px-1.5 sm:px-2 py-0.5 rounded-md';
    const restBadgeHtml = vm.todayIsRest
        ? `<span data-${prefix}rest-badge="${habit.id}" class="orbit-rest-badge shrink-0"><i data-lucide="shield" class="w-3 h-3"></i>Rest</span>`
        : '';

    let typeCue = '';
    if (vm.isBook && vm.bookRangeLabel) {
        typeCue = `<span data-${prefix}book-range="${habit.id}" class="${sizeCls} truncate ${getBookBadgeClasses(vm.isFinished)}">${escapeHtml(vm.bookRangeLabel)}</span>`;
    } else if (vm.isMilestone && vm.milestoneRangeLabel) {
        typeCue = `<span data-${prefix}milestone-range="${habit.id}" class="${sizeCls} truncate ${getBookBadgeClasses(vm.milestoneFinished)}">${escapeHtml(vm.milestoneRangeLabel)}</span>`;
    } else if (vm.isScheduled && vm.scheduledBadgeText) {
        typeCue = `<span data-${prefix}scheduled-badge="${habit.id}" class="${sizeCls} truncate ${getScheduledBadgeClasses(vm.scheduledQuotaMet)}">${escapeHtml(vm.scheduledBadgeText)}</span>`;
    } else if (vm.isCounter) {
        typeCue = `<span data-${prefix}counter-badge="${habit.id}" class="${sizeCls} tabular-nums ${getProgressBadgeClasses(vm.counterDone, vm.counterPartial)}">${escapeHtml(vm.counterBadgeText)}</span><button type="button" data-action="quick-counter-inc" data-habit-id="${habit.id}" data-date="${todayKey}" title="Add +${formatCounterNum(habit.step_size || 1)}" class="px-2 py-0.5 rounded-lg bg-brand-500/15 hover:bg-brand-500/25 text-brand-500 text-xs font-bold touch-manipulation shrink-0">+</button>`;
    } else if (vm.isChecklist) {
        typeCue = `<span data-${prefix}checklist-badge="${habit.id}" class="${sizeCls} tabular-nums ${getProgressBadgeClasses(vm.checklistDone, vm.checklistPartial)}">${escapeHtml(vm.checklistBadgeText)}</span>`;
    } else if (vm.isRating) {
        typeCue = `<span data-${prefix}rating-badge="${habit.id}" class="${sizeCls} tabular-nums ${getRatingBadgeClasses(vm.ratingHasToday)}">${escapeHtml(vm.ratingBadgeText)}</span>`;
    } else if (vm.isCleanStreak) {
        typeCue = `<span data-${prefix}clean-badge="${habit.id}" class="${sizeCls} tabular-nums ${getCleanBadgeClasses(vm.todayIsSlip)}">${escapeHtml(vm.cleanBadgeText)}</span>`;
    }
    return `${restBadgeHtml}${typeCue}`;
}

function renderMobileHabitCard(habit, vm, periodDays, todayKey, isMonth, slotMeta = null) {
    const safeName = escapeHtml(habit.name);
    const safeEmoji = escapeHtml(habit.emoji);
    const cueHtml = renderHabitCueHtml(habit, vm, todayKey, true);

    const streakClasses = habit.current_streak > 0
        ? 'bg-amber-500/15 text-amber-500'
        : 'bg-slate-100 dark:bg-slate-800 text-slate-400';

    let dayPickerHtml = '';
    if (isMonth && periodDays.length > 0) {
        const headerRowHtml = MOBILE_WEEKDAY_INITIALS
            .map(ch => `<div class="py-0.5">${ch}</div>`)
            .join('');
        const firstWeekday = (periodDays[0].getDay() + 6) % 7;
        const spacersHtml = firstWeekday > 0 ? '<div></div>'.repeat(firstWeekday) : '';
        const daysHtml = periodDays.map(d => {
            const key = toDateKey(d);
            const isDone = vm.completedSet.has(key);
            return renderMobileDayButton({
                habitId: habit.id,
                key,
                dayNum: d.getDate(),
                weekdayLabel: '',
                todayKey,
                isDone,
                vm,
                safeName,
                isMonth: true
            });
        }).join('');
        dayPickerHtml = `
            <div class="space-y-1">
                <div class="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-slate-400">${headerRowHtml}</div>
                <div class="grid grid-cols-7 gap-1">${spacersHtml}${daysHtml}</div>
            </div>
        `;
    } else {
        const daysHtml = periodDays.map((d, idx) => {
            const key = toDateKey(d);
            const isDone = vm.completedSet.has(key);
            return renderMobileDayButton({
                habitId: habit.id,
                key,
                dayNum: d.getDate(),
                weekdayLabel: MOBILE_WEEKDAY_INITIALS[idx] || '',
                todayKey,
                isDone,
                vm,
                safeName,
                isMonth: false
            });
        }).join('');
        dayPickerHtml = `<div class="grid grid-cols-7 gap-1.5">${daysHtml}</div>`;
    }

    return `
        <div data-mobile-habit-id="${habit.id}" class="p-3.5 space-y-2.5">
            <div class="flex items-center justify-between gap-2.5 min-w-0">
                <div class="flex items-center gap-2.5 flex-1 min-w-0">
                    <div class="w-9 h-9 rounded-xl ${vm.palette.soft} flex items-center justify-center text-lg shrink-0">
                        ${safeEmoji}
                    </div>
                    <div class="font-semibold text-sm text-slate-800 dark:text-slate-100 leading-snug flex-1 min-w-0 break-words">${safeName}</div>
                </div>
                <div data-mobile-streak-pill="${habit.id}" class="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-bold ${streakClasses}">
                    <i data-lucide="flame" class="w-3.5 h-3.5 ${habit.current_streak > 0 ? 'fill-amber-500' : ''}"></i>
                    <span>${habit.current_streak}${vm.streakSuffix}</span>
                </div>
            </div>
            <div class="flex items-center justify-between gap-2 min-w-0">
                <div class="flex items-center gap-1.5 min-w-0 flex-wrap">
                    ${cueHtml}
                </div>
                <div class="shrink-0 flex items-center gap-1">
                    ${slotMeta ? renderReorderButtons(habit.id, slotMeta.slot, slotMeta.index, slotMeta.total, safeName) : ''}
                    <button
                        type="button"
                        data-action="open-action-sheet"
                        data-habit-id="${habit.id}"
                        data-date="${todayKey}"
                        class="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg touch-manipulation ${vm.todayIsRest ? 'text-sky-400 bg-sky-500/15' : 'text-slate-400 hover:text-sky-400 hover:bg-sky-500/10'} transition"
                        title="${vm.todayIsRest ? 'Rest Day active — Manage' : 'Rest Day / Log Options'}"
                        aria-label="${vm.todayIsRest ? `Manage Rest Day for ${safeName}` : `Rest Day for ${safeName}`}">
                        <i data-lucide="shield" class="w-4 h-4"></i>
                    </button>
                    <button
                        type="button"
                        data-action="edit-habit"
                        data-habit-id="${habit.id}"
                        class="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg touch-manipulation text-slate-400 hover:text-brand-500 hover:bg-brand-500/10 transition"
                        title="Edit Habit"
                        aria-label="Edit ${safeName}">
                        <i data-lucide="pencil" class="w-4 h-4"></i>
                    </button>
                    <button
                        type="button"
                        data-action="archive-habit"
                        data-habit-id="${habit.id}"
                        data-habit-name="${safeName}"
                        class="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg touch-manipulation text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition"
                        title="Archive Habit"
                        aria-label="Archive ${safeName}">
                        <i data-lucide="archive" class="w-4 h-4"></i>
                    </button>
                </div>
            </div>
            <div class="flex flex-col">
                <div class="flex items-center justify-between w-full text-xs mb-1">
                    <span data-mobile-goal-label="${habit.id}" class="font-semibold ${vm.goalTextClass}">${vm.goalLabelText}</span>
                    <span data-mobile-goal-pct="${habit.id}" class="text-[11px] text-slate-400">${vm.goalPct}%</span>
                </div>
                <div class="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div data-mobile-goal-bar="${habit.id}" class="h-full ${vm.goalFillClass} bar-transition rounded-full" style="width: ${vm.goalPct}%"></div>
                </div>
            </div>
            ${dayPickerHtml}
        </div>
    `;
}

function patchMobileCardsInPlace(mobileContainer, habits, periodDays, todayKey, isMonth) {
    if (!mobileContainer) return { ok: true, needsLucide: false };
    const existingCards = Array.from(mobileContainer.querySelectorAll('[data-mobile-habit-id]'));
    if (existingCards.length !== habits.length) return { ok: false, needsLucide: false };
    for (let i = 0; i < habits.length; i += 1) {
        if (existingCards[i].dataset.mobileHabitId !== String(habits[i].id)) {
            return { ok: false, needsLucide: false };
        }
    }

    let needsLucide = false;

    habits.forEach((habit, idx) => {
        const card = existingCards[idx];
        const vm = computeHabitViewModel(habit, periodDays, isMonth);
        const safeName = escapeHtml(habit.name);

        const goalLabelEl = card.querySelector(`[data-mobile-goal-label="${habit.id}"]`);
        if (goalLabelEl) {
            goalLabelEl.textContent = vm.goalLabelText;
            goalLabelEl.className = `font-semibold ${vm.goalTextClass}`;
        }
        const goalPctEl = card.querySelector(`[data-mobile-goal-pct="${habit.id}"]`);
        if (goalPctEl) {
            goalPctEl.textContent = `${vm.goalPct}%`;
        }
        const goalBarEl = card.querySelector(`[data-mobile-goal-bar="${habit.id}"]`);
        if (goalBarEl) {
            goalBarEl.style.width = `${vm.goalPct}%`;
            goalBarEl.className = `h-full ${vm.goalFillClass} bar-transition rounded-full`;
        }

        if (vm.isBook) {
            const bookRangeEl = card.querySelector(`[data-mobile-book-range="${habit.id}"]`);
            if (bookRangeEl) {
                bookRangeEl.textContent = vm.bookRangeLabel;
                bookRangeEl.className = `text-[10px] font-semibold px-1.5 py-0.5 rounded-md truncate ${getBookBadgeClasses(vm.isFinished)}`;
            }
        }
        if (vm.isScheduled) {
            const scheduledBadgeEl = card.querySelector(`[data-mobile-scheduled-badge="${habit.id}"]`);
            if (scheduledBadgeEl) {
                scheduledBadgeEl.textContent = vm.scheduledBadgeText;
                scheduledBadgeEl.className = `text-[10px] font-semibold px-1.5 py-0.5 rounded-md truncate ${getScheduledBadgeClasses(vm.scheduledQuotaMet)}`;
            }
        }
        if (vm.isMilestone) {
            const milestoneRangeEl = card.querySelector(`[data-mobile-milestone-range="${habit.id}"]`);
            if (milestoneRangeEl) {
                milestoneRangeEl.textContent = vm.milestoneRangeLabel;
                milestoneRangeEl.className = `text-[10px] font-semibold px-1.5 py-0.5 rounded-md truncate ${getBookBadgeClasses(vm.milestoneFinished)}`;
            }
        }
        if (vm.isCounter) {
            const counterBadgeEl = card.querySelector(`[data-mobile-counter-badge="${habit.id}"]`);
            if (counterBadgeEl) {
                counterBadgeEl.textContent = vm.counterBadgeText;
                counterBadgeEl.className = `text-[10px] font-semibold px-1.5 py-0.5 rounded-md tabular-nums ${getProgressBadgeClasses(vm.counterDone, vm.counterPartial)}`;
            }
        }
        if (vm.isChecklist) {
            const checklistBadgeEl = card.querySelector(`[data-mobile-checklist-badge="${habit.id}"]`);
            if (checklistBadgeEl) {
                checklistBadgeEl.textContent = vm.checklistBadgeText;
                checklistBadgeEl.className = `text-[10px] font-semibold px-1.5 py-0.5 rounded-md tabular-nums ${getProgressBadgeClasses(vm.checklistDone, vm.checklistPartial)}`;
            }
        }
        if (vm.isCleanStreak) {
            const cleanBadgeEl = card.querySelector(`[data-mobile-clean-badge="${habit.id}"]`);
            if (cleanBadgeEl) {
                cleanBadgeEl.textContent = vm.cleanBadgeText;
                cleanBadgeEl.className = `text-[10px] font-semibold px-1.5 py-0.5 rounded-md tabular-nums ${getCleanBadgeClasses(vm.todayIsSlip)}`;
            }
        }
        if (vm.isRating) {
            const ratingBadgeEl = card.querySelector(`[data-mobile-rating-badge="${habit.id}"]`);
            if (ratingBadgeEl) {
                ratingBadgeEl.textContent = vm.ratingBadgeText;
                ratingBadgeEl.className = `text-[10px] font-semibold px-1.5 py-0.5 rounded-md tabular-nums ${getRatingBadgeClasses(vm.ratingHasToday)}`;
            }
        }

        const streakPill = card.querySelector(`[data-mobile-streak-pill="${habit.id}"]`);
        if (streakPill) {
            streakPill.className = `shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-bold ${habit.current_streak > 0 ? 'bg-amber-500/15 text-amber-500' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'}`;
            const flameEl = streakPill.querySelector('svg, i');
            if (flameEl) {
                flameEl.classList.toggle('fill-amber-500', habit.current_streak > 0);
            }
            const streakSpan = streakPill.querySelector('span');
            if (streakSpan) {
                streakSpan.textContent = `${habit.current_streak}${vm.streakSuffix}`;
            }
        }

        periodDays.forEach((d, dayIdx) => {
            const key = toDateKey(d);
            const btn = card.querySelector(`button[data-day-key="${key}"]`);
            if (!btn) return;
            const rawDone = vm.completedSet.has(key);
            const isRest = key <= todayKey && vm.restSet.has(key);
            const cleanFlags = isRest ? { isSlip: false, isClean: false } : getCleanDayFlags(vm, key, todayKey);
            const ratingVal = isRest ? null : getRatingDayValue(vm, key);
            const isDone = isRest
                ? false
                : vm.isCleanStreak
                    ? cleanFlags.isClean
                    : vm.isRating
                        ? ratingVal !== null
                        : rawDone;
            const wasDone = btn.dataset.done === '1';
            const wasRest = btn.dataset.rest === '1';
            const wasSlip = btn.dataset.slip === '1';
            const wasRating = btn.dataset.rating || '';
            const nextRating = ratingVal !== null ? String(ratingVal) : '';
            const partial = (isRest || isDone || cleanFlags.isSlip || vm.isCleanStreak || vm.isRating)
                ? { isPartial: false, label: '' }
                : getDayPartialMeta(vm, key);
            const wasPartial = btn.dataset.partial || '';
            const nextPartial = partial.isPartial ? partial.label : '';
            const cell = getDayCellState({
                key,
                todayKey,
                isDone,
                isPartial: partial.isPartial,
                isSlip: cleanFlags.isSlip,
                isClean: cleanFlags.isClean,
                isRest,
                safeName,
                palette: vm.palette,
                animateDone: !wasDone && isDone
            });

            btn.disabled = cell.isFuture;
            btn.title = cell.title;
            if (cell.isRest) {
                btn.setAttribute('aria-label', cell.title);
            } else if (typeof btn.removeAttribute === 'function') {
                btn.removeAttribute('aria-label');
            }
            btn.className = isMonth
                ? `h-9 rounded-lg touch-manipulation flex items-center justify-center text-[11px] font-semibold tabular-nums transition-all duration-150 focus:outline-none ${cell.btnClasses}`
                : `h-11 rounded-xl touch-manipulation flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-all duration-150 focus:outline-none ${cell.btnClasses}`;
            if (wasDone !== cell.isDone || wasRest !== cell.isRest || wasPartial !== nextPartial || wasSlip !== cleanFlags.isSlip || wasRating !== nextRating) {
                btn.dataset.done = cell.isDone ? '1' : '0';
                btn.dataset.rest = cell.isRest ? '1' : '0';
                btn.dataset.slip = cleanFlags.isSlip ? '1' : '0';
                btn.dataset.rating = nextRating;
                btn.dataset.partial = nextPartial;
                if (isMonth) {
                    if (cell.isRest) {
                        btn.innerHTML = `<i data-lucide="shield" class="w-3.5 h-3.5"></i>`;
                        needsLucide = true;
                    } else {
                        btn.textContent = cleanFlags.isSlip ? '✕' : (ratingVal !== null ? String(ratingVal) : String(d.getDate()));
                    }
                } else {
                    const weekdayLabel = MOBILE_WEEKDAY_INITIALS[dayIdx] || '';
                    const bottomContent = cell.isRest
                        ? `<i data-lucide="shield" class="w-3.5 h-3.5"></i>`
                        : cleanFlags.isSlip
                            ? `<span class="text-[11px] font-extrabold leading-none">✕</span>`
                            : ratingVal !== null
                                ? `<span class="text-xs font-extrabold tabular-nums leading-none">${ratingVal}</span>`
                                : cell.isDone
                                    ? `<i data-lucide="check" class="w-3.5 h-3.5 stroke-[3]"></i>`
                                    : partial.isPartial
                                        ? `<span class="text-[10px] font-bold tabular-nums leading-none">${escapeHtml(partial.label)}</span>`
                                        : `<span class="text-[11px] font-bold tabular-nums leading-none">${d.getDate()}</span>`;
                    btn.innerHTML = `<span class="${cell.isDone ? 'text-white/80' : (cell.isRest ? 'text-sky-400' : (cleanFlags.isSlip ? 'text-rose-400' : 'text-slate-400'))} leading-none">${weekdayLabel}</span>${bottomContent}`;
                    if (cell.isRest || (cell.isDone && !ratingVal)) needsLucide = true;
                }
            }
        });
    });

    return { ok: true, needsLucide };
}

function patchMatrixInPlace(body, mobileContainer, habits, periodDays, todayKey, isMonth) {
    const existingRows = Array.from(body.querySelectorAll('tr[data-habit-id]'));
    if (existingRows.length !== habits.length) return null;
    for (let i = 0; i < habits.length; i += 1) {
        if (existingRows[i].dataset.habitId !== String(habits[i].id)) {
            return null;
        }
    }

    const mobileCheck = patchMobileCardsInPlace(mobileContainer, habits, periodDays, todayKey, isMonth);
    if (!mobileCheck.ok) return null;

    const btnSize = isMonth ? 'w-7 h-7 rounded-lg' : 'w-9 h-9 rounded-xl';
    const iconSize = isMonth ? 'w-3.5 h-3.5' : 'w-4 h-4';
    let needsLucide = mobileCheck.needsLucide;

    habits.forEach((habit, idx) => {
        const row = existingRows[idx];
        const vm = computeHabitViewModel(habit, periodDays, isMonth);
        const safeName = escapeHtml(habit.name);

        const goalLabelEl = row.querySelector(`[data-goal-label="${habit.id}"]`);
        if (goalLabelEl) {
            goalLabelEl.textContent = vm.goalLabelText;
            goalLabelEl.className = `font-semibold ${vm.goalTextClass}`;
        }
        const goalPctEl = row.querySelector(`[data-goal-pct="${habit.id}"]`);
        if (goalPctEl) {
            goalPctEl.textContent = `${vm.goalPct}%`;
        }
        const goalBarEl = row.querySelector(`[data-goal-bar="${habit.id}"]`);
        if (goalBarEl) {
            goalBarEl.style.width = `${vm.goalPct}%`;
            goalBarEl.className = `h-full ${vm.goalFillClass} bar-transition rounded-full`;
        }

        if (vm.isBook) {
            const bookRangeEl = row.querySelector(`[data-book-range="${habit.id}"]`);
            if (bookRangeEl) {
                bookRangeEl.textContent = vm.bookRangeLabel;
                bookRangeEl.className = `text-[10px] sm:text-[11px] font-semibold px-1.5 sm:px-2 py-0.5 rounded-md truncate ${getBookBadgeClasses(vm.isFinished)}`;
            }
        }
        if (vm.isScheduled) {
            const scheduledBadgeEl = row.querySelector(`[data-scheduled-badge="${habit.id}"]`);
            if (scheduledBadgeEl) {
                scheduledBadgeEl.textContent = vm.scheduledBadgeText;
                scheduledBadgeEl.className = `text-[10px] sm:text-[11px] font-semibold px-1.5 sm:px-2 py-0.5 rounded-md truncate ${getScheduledBadgeClasses(vm.scheduledQuotaMet)}`;
            }
        }
        if (vm.isMilestone) {
            const milestoneRangeEl = row.querySelector(`[data-milestone-range="${habit.id}"]`);
            if (milestoneRangeEl) {
                milestoneRangeEl.textContent = vm.milestoneRangeLabel;
                milestoneRangeEl.className = `text-[10px] sm:text-[11px] font-semibold px-1.5 sm:px-2 py-0.5 rounded-md truncate ${getBookBadgeClasses(vm.milestoneFinished)}`;
            }
        }
        if (vm.isCounter) {
            const counterBadgeEl = row.querySelector(`[data-counter-badge="${habit.id}"]`);
            if (counterBadgeEl) {
                counterBadgeEl.textContent = vm.counterBadgeText;
                counterBadgeEl.className = `text-[10px] sm:text-[11px] font-semibold px-1.5 sm:px-2 py-0.5 rounded-md tabular-nums ${getProgressBadgeClasses(vm.counterDone, vm.counterPartial)}`;
            }
        }
        if (vm.isChecklist) {
            const checklistBadgeEl = row.querySelector(`[data-checklist-badge="${habit.id}"]`);
            if (checklistBadgeEl) {
                checklistBadgeEl.textContent = vm.checklistBadgeText;
                checklistBadgeEl.className = `text-[10px] sm:text-[11px] font-semibold px-1.5 sm:px-2 py-0.5 rounded-md tabular-nums ${getProgressBadgeClasses(vm.checklistDone, vm.checklistPartial)}`;
            }
        }
        if (vm.isCleanStreak) {
            const cleanBadgeEl = row.querySelector(`[data-clean-badge="${habit.id}"]`);
            if (cleanBadgeEl) {
                cleanBadgeEl.textContent = vm.cleanBadgeText;
                cleanBadgeEl.className = `text-[10px] sm:text-[11px] font-semibold px-1.5 sm:px-2 py-0.5 rounded-md tabular-nums ${getCleanBadgeClasses(vm.todayIsSlip)}`;
            }
        }
        if (vm.isRating) {
            const ratingBadgeEl = row.querySelector(`[data-rating-badge="${habit.id}"]`);
            if (ratingBadgeEl) {
                ratingBadgeEl.textContent = vm.ratingBadgeText;
                ratingBadgeEl.className = `text-[10px] sm:text-[11px] font-semibold px-1.5 sm:px-2 py-0.5 rounded-md tabular-nums ${getRatingBadgeClasses(vm.ratingHasToday)}`;
            }
        }

        const streakPill = row.querySelector(`[data-streak-pill="${habit.id}"]`);
        if (streakPill) {
            streakPill.className = `inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold ${habit.current_streak > 0 ? 'bg-amber-500/15 text-amber-500' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'}`;
            const flameEl = streakPill.querySelector('svg, i');
            if (flameEl) {
                flameEl.classList.toggle('fill-amber-500', habit.current_streak > 0);
            }
            const streakSpan = streakPill.querySelector('span');
            if (streakSpan) {
                streakSpan.textContent = `${habit.current_streak}${vm.streakSuffix}`;
            }
        }

        periodDays.forEach(d => {
            const key = toDateKey(d);
            const btn = row.querySelector(`button[data-day-key="${key}"]`);
            if (!btn) return;
            const rawDone = vm.completedSet.has(key);
            const isRest = key <= todayKey && vm.restSet.has(key);
            const cleanFlags = isRest ? { isSlip: false, isClean: false } : getCleanDayFlags(vm, key, todayKey);
            const ratingVal = isRest ? null : getRatingDayValue(vm, key);
            const isDone = isRest
                ? false
                : vm.isCleanStreak
                    ? cleanFlags.isClean
                    : vm.isRating
                        ? ratingVal !== null
                        : rawDone;
            const wasDone = btn.dataset.done === '1';
            const wasRest = btn.dataset.rest === '1';
            const wasSlip = btn.dataset.slip === '1';
            const wasRating = btn.dataset.rating || '';
            const nextRating = ratingVal !== null ? String(ratingVal) : '';
            const partial = (isRest || isDone || cleanFlags.isSlip || vm.isCleanStreak || vm.isRating)
                ? { isPartial: false, label: '' }
                : getDayPartialMeta(vm, key);
            const wasPartial = btn.dataset.partial || '';
            const nextPartial = partial.isPartial ? partial.label : '';
            const cell = getDayCellState({
                key,
                todayKey,
                isDone,
                isPartial: partial.isPartial,
                isSlip: cleanFlags.isSlip,
                isClean: cleanFlags.isClean,
                isRest,
                safeName,
                palette: vm.palette,
                animateDone: !wasDone && isDone
            });

            btn.disabled = cell.isFuture;
            btn.title = cell.title;
            if (cell.isRest) {
                btn.setAttribute('aria-label', cell.title);
            } else if (typeof btn.removeAttribute === 'function') {
                btn.removeAttribute('aria-label');
            }
            btn.className = `${btnSize} mx-auto flex items-center justify-center touch-manipulation transition-all duration-150 focus:outline-none ${cell.btnClasses}`;
            if (wasDone !== cell.isDone || wasRest !== cell.isRest || wasPartial !== nextPartial || wasSlip !== cleanFlags.isSlip || wasRating !== nextRating) {
                btn.dataset.done = cell.isDone ? '1' : '0';
                btn.dataset.rest = cell.isRest ? '1' : '0';
                btn.dataset.slip = cleanFlags.isSlip ? '1' : '0';
                btn.dataset.rating = nextRating;
                btn.dataset.partial = nextPartial;
                btn.innerHTML = cell.isRest
                    ? `<i data-lucide="shield" class="${iconSize}"></i>`
                    : cleanFlags.isSlip
                        ? `<span class="text-xs font-extrabold leading-none">✕</span>`
                        : ratingVal !== null
                            ? `<span class="text-xs font-extrabold tabular-nums leading-none">${ratingVal}</span>`
                            : cell.isDone
                                ? `<i data-lucide="check" class="${iconSize} stroke-[3]"></i>`
                                : partial.isPartial
                                    ? `<span class="text-[10px] font-bold tabular-nums leading-none">${escapeHtml(partial.label)}</span>`
                                    : '';
                if (cell.isRest || (cell.isDone && !ratingVal)) needsLucide = true;
            }
        });
    });

    return { patchedInPlace: true, needsLucide };
}

export function renderMatrix(habits, periodDays, todayKey, viewMode = 'week', { patchInPlace = false, collapsedSlots = {} } = {}) {
    const isMonth = viewMode === 'month';
    const headerRow = document.getElementById('matrixHeaderRow');
    const body = document.getElementById('habitMatrixBody');
    const mobileContainer = document.getElementById('habitMobileCards');
    const emptyState = document.getElementById('emptyHabitsState');
    document.getElementById('habitCountBadge').textContent = String(habits.length);
    const matrixTitle = document.getElementById('matrixTitle');
    if (matrixTitle) {
        matrixTitle.textContent = isMonth ? 'Monthly Check-In Board' : 'Weekly Check-In Board';
    }

    const groups = groupHabitsByTimeSlot(habits);
    const visibleHabits = [];
    for (const group of groups) {
        if (!collapsedSlots?.[group.slot]) {
            visibleHabits.push(...group.habits);
        }
    }

    const periodKeys = periodDays.map(d => toDateKey(d));
    const periodSignature = `${viewMode}:${todayKey}:${periodKeys.join(',')}`;
    const layoutSignature = groups
        .map(g => `${g.slot}:${collapsedSlots?.[g.slot] ? 'c' : 'o'}:${g.habits.map(h => `${h.id}${h.today_is_rest ? 'r' : ''}`).join('.')}`)
        .join('|');

    if (
        patchInPlace &&
        habits.length > 0 &&
        headerRow.dataset.periodSig === periodSignature &&
        headerRow.dataset.layoutSig === layoutSignature
    ) {
        const patchResult = patchMatrixInPlace(body, mobileContainer, visibleHabits, periodDays, todayKey, isMonth);
        if (patchResult) {
            emptyState.classList.add('hidden');
            return patchResult;
        }
    }

    const tableEl = typeof headerRow.closest === 'function' ? headerRow.closest('table') : null;
    if (tableEl && tableEl.style) {
        if (isMonth) {
            const minMonthWidth = 256 + periodDays.length * 36 + 112 + 96 + 128;
            tableEl.style.minWidth = `${minMonthWidth}px`;
        } else {
            tableEl.style.minWidth = '';
        }
    }

    let headerHTML = `<th class="py-3 pl-3 pr-2 sm:py-3.5 sm:pl-5 sm:pr-3 w-56 min-w-[14rem] max-w-[14rem] lg:w-64 lg:min-w-[16rem] lg:max-w-[16rem] orbit-sticky-header">Habit</th>`;
    periodDays.forEach((d, idx) => {
        const key = periodKeys[idx];
        const isToday = key === todayKey;
        if (isMonth) {
            const dow = d.toLocaleDateString('en-US', { weekday: 'narrow' });
            headerHTML += `
                <th data-header-day="${key}" class="py-2.5 px-1 text-center w-9 min-w-[2.25rem]">
                    <div class="inline-flex flex-col items-center px-1.5 py-0.5 rounded-lg ${isToday ? 'bg-brand-600 text-white shadow-sm' : ''}">
                        <span class="text-[9px] uppercase ${isToday ? 'text-brand-100' : 'text-slate-400'}">${dow}</span>
                        <span class="text-[11px] font-bold">${d.getDate()}</span>
                    </div>
                </th>
            `;
        } else {
            headerHTML += `
                <th class="py-3 px-2 text-center w-14">
                    <div class="inline-flex flex-col items-center px-2.5 py-1 rounded-xl ${isToday ? 'bg-brand-600 text-white shadow-sm' : ''}">
                        <span class="text-[10px] uppercase tracking-wider ${isToday ? 'text-brand-100' : 'text-slate-400'}">${SHORT_DAY_NAMES[idx]}</span>
                        <span class="text-xs font-bold mt-0.5">${d.getDate()}</span>
                    </div>
                </th>
            `;
        }
    });
    headerHTML += `
        <th class="py-3.5 px-3 text-center w-28 min-w-[7rem]">${isMonth ? 'Monthly Goal' : 'Weekly Goal'}</th>
        <th class="py-3.5 px-3 text-center w-24 min-w-[6rem]">Streak</th>
        <th class="py-3.5 pr-4 pl-2 text-right w-32 min-w-[8rem]"></th>
    `;
    headerRow.dataset.periodSig = periodSignature;
    headerRow.dataset.layoutSig = layoutSignature;
    headerRow.innerHTML = headerHTML;

    if (habits.length === 0) {
        body.innerHTML = '';
        if (mobileContainer) mobileContainer.innerHTML = '';
        emptyState.classList.remove('hidden');
        return { patchedInPlace: false, needsLucide: false };
    }
    emptyState.classList.add('hidden');

    if (mobileContainer) {
        mobileContainer.innerHTML = groups.map(group => {
            const isCollapsed = Boolean(collapsedSlots?.[group.slot]);
            const cardsHtml = isCollapsed
                ? ''
                : group.habits.map((habit, idx) => {
                    const vm = computeHabitViewModel(habit, periodDays, isMonth);
                    return renderMobileHabitCard(habit, vm, periodDays, todayKey, isMonth, {
                        slot: group.slot,
                        index: idx,
                        total: group.habits.length
                    });
                }).join('');
            return `
                <div data-slot-section="${group.slot}">
                    <button
                        type="button"
                        data-action="toggle-slot-collapse"
                        data-slot="${group.slot}"
                        aria-expanded="${isCollapsed ? 'false' : 'true'}"
                        class="orbit-slot-toggle orbit-slot-header">
                        <span class="inline-flex items-center gap-2 min-w-0">
                            <i data-lucide="${group.meta.icon}" class="w-3.5 h-3.5 shrink-0 text-slate-400"></i>
                            <span class="truncate">${escapeHtml(group.meta.label)}</span>
                            <span class="orbit-slot-count">${group.habits.length}</span>
                        </span>
                        <i data-lucide="chevron-down" data-collapsed="${isCollapsed ? 'true' : 'false'}" class="orbit-slot-chevron w-4 h-4"></i>
                    </button>
                    ${isCollapsed ? '' : `<div class="divide-y divide-slate-200/60 dark:divide-slate-800/70">${cardsHtml}</div>`}
                </div>
            `;
        }).join('');
    }

    const totalCols = periodDays.length + 4;
    body.innerHTML = groups.map(group => {
        const isCollapsed = Boolean(collapsedSlots?.[group.slot]);
        const headerTr = `
            <tr data-slot-header="${group.slot}" class="orbit-slot-header">
                <td colspan="${totalCols}" class="p-0">
                    <button
                        type="button"
                        data-action="toggle-slot-collapse"
                        data-slot="${group.slot}"
                        aria-expanded="${isCollapsed ? 'false' : 'true'}"
                        class="orbit-slot-toggle">
                        <span class="inline-flex items-center gap-2 min-w-0">
                            <i data-lucide="${group.meta.icon}" class="w-3.5 h-3.5 shrink-0 text-slate-400"></i>
                            <span class="truncate">${escapeHtml(group.meta.label)}</span>
                            <span class="orbit-slot-count">${group.habits.length}</span>
                        </span>
                        <i data-lucide="chevron-down" data-collapsed="${isCollapsed ? 'true' : 'false'}" class="orbit-slot-chevron w-4 h-4"></i>
                    </button>
                </td>
            </tr>
        `;
        if (isCollapsed) return headerTr;

        const rowsHtml = group.habits.map((habit, idx) => {
            const vm = computeHabitViewModel(habit, periodDays, isMonth);
            const safeName = escapeHtml(habit.name);
            const safeEmoji = escapeHtml(habit.emoji);
            const cueHtml = renderHabitCueHtml(habit, vm, todayKey, false);

            const cellPad = isMonth ? 'py-2.5 px-0.5 text-center' : 'py-2.5 px-1.5 sm:py-3 sm:px-2 text-center';
            const btnSize = isMonth ? 'w-7 h-7 rounded-lg' : 'w-9 h-9 rounded-xl';
            const iconSize = isMonth ? 'w-3.5 h-3.5' : 'w-4 h-4';

            const dayCellsHTML = periodDays.map(d => {
                const key = toDateKey(d);
                const rawDone = vm.completedSet.has(key);
                const isRest = key <= todayKey && vm.restSet.has(key);
                const cleanFlags = isRest ? { isSlip: false, isClean: false } : getCleanDayFlags(vm, key, todayKey);
                const ratingVal = isRest ? null : getRatingDayValue(vm, key);
                const isDone = isRest
                    ? false
                    : vm.isCleanStreak
                        ? cleanFlags.isClean
                        : vm.isRating
                            ? ratingVal !== null
                            : rawDone;
                const partial = (isRest || isDone || cleanFlags.isSlip || vm.isCleanStreak || vm.isRating)
                    ? { isPartial: false, label: '' }
                    : getDayPartialMeta(vm, key);
                const cell = getDayCellState({
                    key,
                    todayKey,
                    isDone,
                    isPartial: partial.isPartial,
                    isSlip: cleanFlags.isSlip,
                    isClean: cleanFlags.isClean,
                    isRest,
                    safeName,
                    palette: vm.palette
                });
                const actionAttr = vm.usesActionSheet ? 'data-action="open-action-sheet"' : 'data-action="toggle-date"';
                const ratingAttr = ratingVal !== null ? String(ratingVal) : '';
                const ariaAttr = cell.isRest ? `aria-label="${cell.title}"` : '';
                const cellInner = cell.isRest
                    ? `<i data-lucide="shield" class="${iconSize}"></i>`
                    : cleanFlags.isSlip
                        ? `<span class="text-xs font-extrabold leading-none">✕</span>`
                        : ratingVal !== null
                            ? `<span class="text-xs font-extrabold tabular-nums leading-none">${ratingVal}</span>`
                            : cell.isDone
                                ? `<i data-lucide="check" class="${iconSize} stroke-[3]"></i>`
                                : (partial.isPartial ? `<span class="text-[10px] font-bold tabular-nums leading-none">${escapeHtml(partial.label)}</span>` : '');

                return `
                    <td class="${cellPad}">
                        <button
                            type="button"
                            ${actionAttr}
                            data-habit-id="${habit.id}"
                            data-date="${key}"
                            data-day-key="${key}"
                            data-done="${cell.isDone ? '1' : '0'}"
                            data-rest="${cell.isRest ? '1' : '0'}"
                            data-slip="${cleanFlags.isSlip ? '1' : '0'}"
                            data-rating="${ratingAttr}"
                            data-partial="${partial.isPartial ? partial.label : ''}"
                            ${cell.isFuture ? 'disabled' : ''}
                            title="${cell.title}"
                            ${ariaAttr}
                            class="${btnSize} mx-auto flex items-center justify-center touch-manipulation transition-all duration-150 focus:outline-none ${cell.btnClasses}">
                            ${cellInner}
                        </button>
                    </td>
                `;
            }).join('');

            return `
                <tr data-habit-id="${habit.id}" data-slot="${group.slot}" class="group hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td class="py-3 pl-3 pr-2 sm:py-3.5 sm:pl-5 sm:pr-3 w-56 min-w-[14rem] max-w-[14rem] lg:w-64 lg:min-w-[16rem] lg:max-w-[16rem] overflow-hidden orbit-sticky-col">
                        <div class="flex items-center gap-2.5 sm:gap-3 min-w-0">
                            <div class="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl ${vm.palette.soft} flex items-center justify-center text-base sm:text-lg shrink-0">
                                ${safeEmoji}
                            </div>
                            <div class="flex-1 min-w-0">
                                <div class="font-semibold text-slate-800 dark:text-slate-100 truncate">${safeName}</div>
                                ${cueHtml ? `<div class="flex items-center gap-1.5 mt-0.5 min-w-0">${cueHtml}</div>` : ''}
                            </div>
                        </div>
                    </td>
                    ${dayCellsHTML}
                    <td class="py-3.5 px-3">
                        <div class="flex flex-col items-center">
                            <div class="flex items-center justify-between w-full text-xs mb-1">
                                <span data-goal-label="${habit.id}" class="font-semibold ${vm.goalTextClass}">${vm.goalLabelText}</span>
                                <span data-goal-pct="${habit.id}" class="text-[11px] text-slate-400">${vm.goalPct}%</span>
                            </div>
                            <div class="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                <div data-goal-bar="${habit.id}" class="h-full ${vm.goalFillClass} bar-transition rounded-full" style="width: ${vm.goalPct}%"></div>
                            </div>
                        </div>
                    </td>
                    <td class="py-3.5 px-3 text-center">
                        <div data-streak-pill="${habit.id}" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold ${habit.current_streak > 0 ? 'bg-amber-500/15 text-amber-500' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'}">
                            <i data-lucide="flame" class="w-3.5 h-3.5 ${habit.current_streak > 0 ? 'fill-amber-500' : ''}"></i>
                            <span>${habit.current_streak}${vm.streakSuffix}</span>
                        </div>
                    </td>
                    <td class="py-3.5 pr-2 pl-1 text-right w-32 min-w-[8rem] whitespace-nowrap">
                        <div class="inline-flex items-center justify-end gap-0.5 flex-nowrap opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition">
                            ${renderReorderButtons(habit.id, group.slot, idx, group.habits.length, safeName)}
                            <button
                                type="button"
                                data-action="open-action-sheet"
                                data-habit-id="${habit.id}"
                                data-date="${todayKey}"
                                class="p-1 rounded-lg ${vm.todayIsRest ? 'text-sky-400 bg-sky-500/15' : 'text-slate-400 hover:text-sky-400 hover:bg-sky-500/10'} transition"
                                title="${vm.todayIsRest ? 'Rest Day active — Manage' : 'Rest Day / Log Options'}"
                                aria-label="${vm.todayIsRest ? `Manage Rest Day for ${safeName}` : `Rest Day for ${safeName}`}">
                                <i data-lucide="shield" class="w-3.5 h-3.5"></i>
                            </button>
                            <button
                                type="button"
                                data-action="edit-habit"
                                data-habit-id="${habit.id}"
                                class="p-1 rounded-lg text-slate-400 hover:text-brand-500 hover:bg-brand-500/10 transition"
                                title="Edit Habit">
                                <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                            </button>
                            <button
                                type="button"
                                data-action="archive-habit"
                                data-habit-id="${habit.id}"
                                data-habit-name="${safeName}"
                                class="p-1 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition"
                                title="Archive Habit">
                                <i data-lucide="archive" class="w-3.5 h-3.5"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        return headerTr + rowsHtml;
    }).join('');

    if (isMonth && !patchInPlace) {
        const scrollContainer = document.getElementById('matrixScrollContainer');
        const todayHeader = headerRow.querySelector(`[data-header-day="${todayKey}"]`);
        if (scrollContainer && todayHeader && scrollContainer.scrollWidth > scrollContainer.clientWidth) {
            const stickyWidth = headerRow.querySelector('.orbit-sticky-header')?.offsetWidth || 224;
            const visibleWidth = Math.max(0, scrollContainer.clientWidth - stickyWidth);
            const targetLeft = todayHeader.offsetLeft - stickyWidth - visibleWidth / 2 + todayHeader.offsetWidth / 2;
            scrollContainer.scrollLeft = Math.max(0, targetLeft);
        }
    }

    return { patchedInPlace: false, needsLucide: true };
}
