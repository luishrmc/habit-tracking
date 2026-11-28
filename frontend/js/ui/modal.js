import { CATEGORIES, COLOR_PALETTES, EMOJI_OPTIONS } from '../config.js';
import { state } from '../state.js';
import { escapeHtml } from './toast.js';

export function renderCategorySelect() {
    const select = document.getElementById('habitCategoryInput');
    if (!select) return;
    select.innerHTML = CATEGORIES.map(
        c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.label)}</option>`
    ).join('');
}

export function renderModalPickers() {
    const emojiContainer = document.getElementById('emojiPicker');
    emojiContainer.innerHTML = EMOJI_OPTIONS.map(emoji => `
        <button type="button" data-action="select-emoji" data-emoji="${emoji}"
            class="h-9 rounded-xl flex items-center justify-center text-base transition border ${state.selectedEmoji === emoji ? 'border-brand-500 bg-brand-500/15 scale-105' : 'border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}">
            ${emoji}
        </button>
    `).join('');

    const colorContainer = document.getElementById('colorPicker');
    colorContainer.innerHTML = Object.entries(COLOR_PALETTES).map(([key, pal]) => `
        <button type="button" data-action="select-color" data-color="${key}"
            class="w-7 h-7 rounded-full ${pal.bg} flex items-center justify-center transition transform ${state.selectedColor === key ? 'ring-2 ring-offset-2 ring-brand-500 dark:ring-offset-slate-900 scale-110' : 'opacity-75 hover:opacity-100'}">
            ${state.selectedColor === key ? '<i data-lucide="check" class="w-3.5 h-3.5 text-white stroke-[3]"></i>' : ''}
        </button>
    `).join('');

    if (typeof window.lucide !== 'undefined') {
        window.lucide.createIcons();
    }
}

export function openModal() {
    const modal = document.getElementById('habitModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    renderCategorySelect();
    renderModalPickers();
    setTimeout(() => document.getElementById('habitNameInput').focus(), 50);
}

export function closeModal() {
    const modal = document.getElementById('habitModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    document.getElementById('addHabitForm').reset();
}
