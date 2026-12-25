import { COLOR_PALETTES } from '../config.js?v=i28b';
import { state } from '../state.js?v=i28b';
import { escapeHtml } from './toast.js?v=i28b';

export function renderArchivedList() {
    const listEl = document.getElementById('archivedHabitsList');
    const emptyEl = document.getElementById('archivedEmptyState');
    if (!listEl || !emptyEl) return;

    if (state.archivedHabits.length === 0) {
        listEl.innerHTML = '';
        emptyEl.classList.remove('hidden');
        return;
    }

    emptyEl.classList.add('hidden');
    listEl.innerHTML = state.archivedHabits.map(habit => {
        const palette = COLOR_PALETTES[habit.color] || COLOR_PALETTES.indigo;
        const safeName = escapeHtml(habit.name);
        const safeCategory = escapeHtml(habit.category);
        const safeEmoji = escapeHtml(habit.emoji);
        const archivedDate = habit.archived_at ? habit.archived_at.slice(0, 10) : '';
        const streakSuffix = habit.streak_unit === 'weeks' ? 'w' : 'd';

        return `
            <div class="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                <div class="flex items-center gap-3 min-w-0">
                    <div class="w-9 h-9 rounded-xl ${palette.soft} flex items-center justify-center text-base shrink-0">
                        ${safeEmoji}
                    </div>
                    <div class="min-w-0">
                        <div class="font-semibold text-sm text-slate-800 dark:text-slate-100 truncate">${safeName}</div>
                        <div class="text-[11px] text-slate-400">
                            ${safeCategory} · Best: ${habit.best_streak}${streakSuffix}${archivedDate ? ` · Archived ${archivedDate}` : ''}
                        </div>
                    </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <button type="button" data-action="restore-habit" data-habit-id="${habit.id}" data-habit-name="${safeName}"
                        class="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 transition">
                        Restore
                    </button>
                    <button type="button" data-action="permanent-delete-habit" data-habit-id="${habit.id}" data-habit-name="${safeName}"
                        class="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition"
                        title="Delete Permanently">
                        <i data-lucide="trash-2" class="w-4 h-4"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');

    if (typeof window.lucide !== 'undefined') {
        window.lucide.createIcons();
    }
}

export function openArchivedModal() {
    const modal = document.getElementById('archivedModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    document.body.classList.add('overflow-hidden');
    renderArchivedList();
}

export function closeArchivedModal() {
    const modal = document.getElementById('archivedModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    const anyOtherOpen = ['habitModal', 'categoryModal', 'habitActionModal'].some(id => {
        const el = document.getElementById(id);
        return el && !el.classList.contains('hidden');
    });
    if (!anyOtherOpen) {
        document.body.classList.remove('overflow-hidden');
    }
}
