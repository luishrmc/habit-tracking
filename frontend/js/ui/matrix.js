import { COLOR_PALETTES } from '../config.js';
import { toDateKey } from '../dates.js';
import { escapeHtml } from './toast.js';

const SHORT_DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function formatLimitDuration(totalSeconds, unit = 'minutes') {
    if (unit === 'hours') {
        const hrs = Number((totalSeconds / 3600).toFixed(1));
        return `${hrs}h`;
    }
    const mins = Math.floor(totalSeconds / 60);
    return `${mins}m`;
}

export function renderMatrix(habits, periodDays, todayKey, viewMode = 'week') {
    const isMonth = viewMode === 'month';
    const headerRow = document.getElementById('matrixHeaderRow');
    const body = document.getElementById('habitMatrixBody');
    const emptyState = document.getElementById('emptyHabitsState');
    document.getElementById('habitCountBadge').textContent = String(habits.length);
    const matrixTitle = document.getElementById('matrixTitle');
    if (matrixTitle) {
        matrixTitle.textContent = isMonth ? 'Monthly Check-In Board' : 'Weekly Check-In Board';
    }

    const stickyColClass = isMonth
        ? 'sticky left-0 z-10 bg-white dark:bg-slate-900'
        : '';
    const stickyHeaderClass = isMonth
        ? 'sticky left-0 z-20 bg-slate-50 dark:bg-slate-950'
        : '';

    let headerHTML = `<th class="py-3.5 pl-5 pr-3 w-64 min-w-[14rem] ${stickyHeaderClass}">Habit &amp; Category</th>`;
    periodDays.forEach((d, idx) => {
        const key = toDateKey(d);
        const isToday = key === todayKey;
        if (isMonth) {
            const dow = d.toLocaleDateString('en-US', { weekday: 'narrow' });
            headerHTML += `
                <th class="py-2.5 px-1 text-center w-9 min-w-[2.25rem]">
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
        <th class="py-3.5 px-3 text-center w-28 min-w-[6.5rem]">Streak</th>
        <th class="py-3.5 pr-4 pl-2 text-right w-20"></th>
    `;
    headerRow.innerHTML = headerHTML;

    if (habits.length === 0) {
        body.innerHTML = '';
        emptyState.classList.remove('hidden');
        return;
    }
    emptyState.classList.add('hidden');

    const daysCount = periodDays.length;
    body.innerHTML = habits.map(habit => {
        const palette = COLOR_PALETTES[habit.color] || COLOR_PALETTES.indigo;
        const completedSet = new Set(habit.completed_dates || []);
        const periodCompletedCount = periodDays.reduce(
            (acc, d) => acc + (completedSet.has(toDateKey(d)) ? 1 : 0),
            0
        );
        const weeklyTarget = habit.target_per_week || 7;
        const target = isMonth
            ? Math.min(daysCount, Math.round((weeklyTarget * daysCount) / 7))
            : weeklyTarget;
        const goalPct = target > 0 ? Math.min(100, Math.round((periodCompletedCount / target) * 100)) : 0;
        const safeName = escapeHtml(habit.name);
        const safeCategory = escapeHtml(habit.category);
        const safeEmoji = escapeHtml(habit.emoji);

        const cellPad = isMonth ? 'py-2.5 px-0.5 text-center' : 'py-3 px-2 text-center';
        const btnSize = isMonth ? 'w-7 h-7 rounded-lg' : 'w-9 h-9 rounded-xl';
        const iconSize = isMonth ? 'w-3.5 h-3.5' : 'w-4 h-4';

        const isLimit = habit.habit_type === 'limit';
        const isFocus = habit.habit_type === 'focus_timer';
        const maxMinutes = habit.max_minutes_per_day || 30;
        const focusTargetMinutes = habit.target_minutes_per_day || 30;
        const limitUnit = habit.limit_unit || 'minutes';
        const maxSeconds = maxMinutes * 60;
        const focusTargetSeconds = focusTargetMinutes * 60;
        const createdKey = (habit.created_at || '').slice(0, 10);
        const dailyUsage = habit.daily_usage_seconds || {};
        const todayUsedSecs = habit.today_usage_seconds || 0;
        const todayFocusSecs = habit.today_focus_seconds || 0;
        const limitPct = Math.min(100, Math.round((todayUsedSecs / maxSeconds) * 100));
        const focusPct = Math.min(100, Math.round((todayFocusSecs / focusTargetSeconds) * 100));
        const limitExceeded = todayUsedSecs > maxSeconds;
        const usedLabel = formatLimitDuration(todayUsedSecs, limitUnit);
        const maxLabel = formatLimitDuration(maxSeconds, limitUnit);
        const focusUsedLabel = formatLimitDuration(todayFocusSecs, limitUnit);
        const focusTargetLabel = formatLimitDuration(focusTargetSeconds, limitUnit);

        const dayCellsHTML = periodDays.map(d => {
            const key = toDateKey(d);
            const isDone = completedSet.has(key);
            const isToday = key === todayKey;
            const isFuture = key > todayKey;

            if (isLimit) {
                const secs = dailyUsage[key] || 0;
                const dayUsedLabel = formatLimitDuration(secs, limitUnit);
                const beforeCreated = createdKey && key < createdKey;
                let btnClasses = '';
                let iconHtml = '';
                let title = `${safeName} — ${key}`;

                if (isFuture || beforeCreated) {
                    btnClasses = 'bg-slate-100/50 dark:bg-slate-800/30 border border-dashed border-slate-200 dark:border-slate-800 opacity-40 cursor-not-allowed';
                } else if (isDone) {
                    btnClasses = `${palette.bg} text-white shadow-sm cursor-default`;
                    iconHtml = `<i data-lucide="check" class="${iconSize} stroke-[3]"></i>`;
                    title = `${safeName} — ${dayUsedLabel} / ${maxLabel} (${isToday ? 'on track' : 'passed'})`;
                } else {
                    btnClasses = 'bg-rose-500/15 text-rose-500 border border-rose-500/30 cursor-default';
                    iconHtml = `<i data-lucide="x" class="${iconSize} stroke-[3]"></i>`;
                    title = `${safeName} — ${dayUsedLabel} / ${maxLabel} (exceeded)`;
                }

                return `
                    <td class="${cellPad}">
                        <button
                            type="button"
                            disabled
                            title="${title}"
                            class="${btnSize} mx-auto flex items-center justify-center transition-all duration-150 focus:outline-none ${btnClasses}">
                            ${iconHtml}
                        </button>
                    </td>
                `;
            }

            if (isFocus) {
                let btnClasses = '';
                if (isDone) {
                    btnClasses = `${palette.bg} text-white shadow-sm animate-pop cursor-default`;
                } else if (isFuture) {
                    btnClasses = 'bg-slate-100/50 dark:bg-slate-800/30 border border-dashed border-slate-200 dark:border-slate-800 opacity-40 cursor-not-allowed';
                } else if (isToday) {
                    btnClasses = `bg-slate-50 dark:bg-slate-800/80 border-2 ${palette.border} cursor-default`;
                } else {
                    btnClasses = 'bg-slate-100/90 dark:bg-slate-800/75 border border-slate-200/80 dark:border-slate-700/70 cursor-default';
                }

                return `
                    <td class="${cellPad}">
                        <button
                            type="button"
                            disabled
                            title="${safeName} — ${key} (Focus Timer)"
                            class="${btnSize} mx-auto flex items-center justify-center transition-all duration-150 focus:outline-none ${btnClasses}">
                            ${isDone ? `<i data-lucide="check" class="${iconSize} stroke-[3]"></i>` : ''}
                        </button>
                    </td>
                `;
            }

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
                <td class="${cellPad}">
                    <button
                        type="button"
                        data-action="toggle-date"
                        data-habit-id="${habit.id}"
                        data-date="${key}"
                        ${isFuture ? 'disabled' : ''}
                        title="${safeName} — ${key}"
                        class="${btnSize} mx-auto flex items-center justify-center transition-all duration-150 focus:outline-none ${btnClasses}">
                        ${isDone ? `<i data-lucide="check" class="${iconSize} stroke-[3]"></i>` : ''}
                    </button>
                </td>
            `;
        }).join('');

        const goalCellHTML = isLimit
            ? `
                <div class="flex flex-col items-center">
                    <div class="flex items-center justify-between w-full text-xs mb-1">
                        <span class="font-semibold ${limitExceeded ? 'text-rose-500' : limitPct >= 80 ? 'text-amber-500' : 'text-emerald-500'}">${usedLabel} / ${maxLabel}</span>
                        <span class="text-[11px] text-slate-400">${limitPct}%</span>
                    </div>
                    <div class="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div class="h-full ${limitExceeded ? 'bg-rose-500' : limitPct >= 80 ? 'bg-amber-500' : 'bg-emerald-500'} bar-transition rounded-full" style="width: ${limitPct}%"></div>
                    </div>
                </div>
            `
            : isFocus
                ? `
                    <div class="flex flex-col items-center">
                        <div class="flex items-center justify-between w-full text-xs mb-1">
                            <span class="font-semibold ${focusPct >= 100 ? 'text-emerald-500' : 'text-slate-600 dark:text-slate-300'}">${focusUsedLabel} / ${focusTargetLabel}</span>
                            <span class="text-[11px] text-slate-400">${focusPct}%</span>
                        </div>
                        <div class="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div class="h-full ${focusPct >= 100 ? 'bg-emerald-500' : palette.bg} bar-transition rounded-full" style="width: ${focusPct}%"></div>
                        </div>
                    </div>
                `
                : `
                <div class="flex flex-col items-center">
                    <div class="flex items-center justify-between w-full text-xs mb-1">
                        <span class="font-semibold ${periodCompletedCount >= target ? 'text-emerald-500' : 'text-slate-600 dark:text-slate-300'}">${periodCompletedCount}/${target}</span>
                        <span class="text-[11px] text-slate-400">${goalPct}%</span>
                    </div>
                    <div class="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div class="h-full ${periodCompletedCount >= target ? 'bg-emerald-500' : palette.bg} bar-transition rounded-full" style="width: ${goalPct}%"></div>
                    </div>
                </div>
            `;

        return `
            <tr class="group hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                <td class="py-3.5 pl-5 pr-3 ${stickyColClass}">
                    <div class="flex items-center gap-3">
                        <div class="w-10 h-10 rounded-xl ${palette.soft} flex items-center justify-center text-lg shrink-0">
                            ${safeEmoji}
                        </div>
                        <div class="min-w-0">
                            <div class="font-semibold text-slate-800 dark:text-slate-100 truncate">${safeName}</div>
                            <div class="flex items-center gap-2 mt-0.5">
                                <span class="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">${safeCategory}</span>
                                ${isLimit ? `<span class="text-[11px] font-medium px-1.5 py-0.5 rounded-md bg-brand-500/10 text-brand-500">&le;${maxLabel}/d</span>` : ''}
                                ${isFocus ? `<span class="text-[11px] font-medium px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-500">${focusTargetLabel}/d</span>` : ''}
                                <span class="text-[11px] text-slate-400">Best: ${habit.best_streak}d</span>
                            </div>
                        </div>
                    </div>
                </td>
                ${dayCellsHTML}
                <td class="py-3.5 px-3">
                    ${goalCellHTML}
                </td>
                <td class="py-3.5 px-3 text-center">
                    <div class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold ${habit.current_streak > 0 ? 'bg-amber-500/15 text-amber-500' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'}">
                        <i data-lucide="flame" class="w-3.5 h-3.5 ${habit.current_streak > 0 ? 'fill-amber-500' : ''}"></i>
                        <span>${habit.current_streak}d</span>
                    </div>
                </td>
                <td class="py-3.5 pr-4 pl-2 text-right">
                    <div class="inline-flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition">
                        <button
                            type="button"
                            data-action="edit-habit"
                            data-habit-id="${habit.id}"
                            class="p-1.5 rounded-lg text-slate-400 hover:text-brand-500 hover:bg-brand-500/10 transition"
                            title="Edit Habit">
                            <i data-lucide="pencil" class="w-4 h-4"></i>
                        </button>
                        <button
                            type="button"
                            data-action="archive-habit"
                            data-habit-id="${habit.id}"
                            data-habit-name="${safeName}"
                            class="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition"
                            title="Archive Habit">
                            <i data-lucide="archive" class="w-4 h-4"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}
