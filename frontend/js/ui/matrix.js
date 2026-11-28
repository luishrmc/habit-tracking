import { COLOR_PALETTES } from '../config.js';
import { toDateKey } from '../dates.js';
import { escapeHtml } from './toast.js';

const SHORT_DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function renderMatrix(habits, weekDays, todayKey) {
    const headerRow = document.getElementById('matrixHeaderRow');
    const body = document.getElementById('habitMatrixBody');
    const emptyState = document.getElementById('emptyHabitsState');
    document.getElementById('habitCountBadge').textContent = String(habits.length);

    let headerHTML = `<th class="py-3.5 pl-5 pr-3 w-64">Habit &amp; Category</th>`;
    weekDays.forEach((d, idx) => {
        const key = toDateKey(d);
        const isToday = key === todayKey;
        headerHTML += `
            <th class="py-3 px-2 text-center w-14">
                <div class="inline-flex flex-col items-center px-2.5 py-1 rounded-xl ${isToday ? 'bg-brand-600 text-white shadow-sm' : ''}">
                    <span class="text-[10px] uppercase tracking-wider ${isToday ? 'text-brand-100' : 'text-slate-400'}">${SHORT_DAY_NAMES[idx]}</span>
                    <span class="text-xs font-bold mt-0.5">${d.getDate()}</span>
                </div>
            </th>
        `;
    });
    headerHTML += `
        <th class="py-3.5 px-3 text-center w-28">Weekly Goal</th>
        <th class="py-3.5 px-3 text-center w-28">Streak</th>
        <th class="py-3.5 pr-4 pl-2 text-right w-20"></th>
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
                        type="button"
                        data-action="toggle-date"
                        data-habit-id="${habit.id}"
                        data-date="${key}"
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
