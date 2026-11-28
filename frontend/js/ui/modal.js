import { CATEGORIES, COLOR_PALETTES, EMOJI_OPTIONS } from '../config.js';
import { state } from '../state.js';
import { escapeHtml } from './toast.js';

export function renderCategorySelect() {
    const select = document.getElementById('habitCategoryInput');
    if (!select) return;
    const list = state.categories.length > 0
        ? state.categories.map(c => ({ id: c.name, label: c.label }))
        : CATEGORIES;
    select.innerHTML = list.map(
        c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.label)}</option>`
    ).join('');

    const toggleBtn = document.getElementById('modalAddCategoryToggle');
    if (toggleBtn) {
        const atLimit = list.length >= 5;
        toggleBtn.disabled = atLimit;
        toggleBtn.textContent = atLimit ? 'Max 5' : '+ New';
    }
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

export function syncHabitTypeFields() {
    const typeSelect = document.getElementById('habitTypeInput');
    const durationGroup = document.getElementById('durationFieldsGroup');
    const domainsGroup = document.getElementById('trackedDomainsGroup');
    const pomodoroGroup = document.getElementById('pomodoroConfigGroup');
    const durationLabel = document.getElementById('durationValueLabel');
    if (!typeSelect || !durationGroup) return;

    const mode = typeSelect.value;
    const isDuration = mode === 'limit' || mode === 'focus_timer';
    durationGroup.classList.toggle('hidden', !isDuration);
    if (domainsGroup) domainsGroup.classList.toggle('hidden', mode !== 'limit');
    if (pomodoroGroup) pomodoroGroup.classList.toggle('hidden', mode !== 'focus_timer');
    if (durationLabel) {
        durationLabel.textContent = mode === 'focus_timer' ? 'Daily Target' : 'Daily Limit';
    }
}

export function openModal(habit = null) {
    const modal = document.getElementById('habitModal');
    const titleEl = document.getElementById('habitModalTitle');
    const submitBtn = document.getElementById('habitSubmitBtn');
    const nameInput = document.getElementById('habitNameInput');
    const categoryInput = document.getElementById('habitCategoryInput');
    const targetInput = document.getElementById('habitTargetInput');
    const typeInput = document.getElementById('habitTypeInput');
    const maxMinutesInput = document.getElementById('habitMaxMinutesInput');
    const unitInput = document.getElementById('habitLimitUnitInput');
    const domainsInput = document.getElementById('habitDomainsInput');
    const focusMinInput = document.getElementById('habitFocusMinInput');
    const breakMinInput = document.getElementById('habitBreakMinInput');
    const inlineGroup = document.getElementById('inlineCategoryGroup');

    if (inlineGroup) inlineGroup.classList.add('hidden');
    renderCategorySelect();

    if (habit) {
        state.editingHabitId = habit.id;
        state.selectedEmoji = habit.emoji || '💧';
        state.selectedColor = habit.color || 'indigo';
        titleEl.textContent = 'Edit Daily Habit';
        submitBtn.textContent = 'Update Habit';
        nameInput.value = habit.name;
        categoryInput.value = habit.category;
        targetInput.value = String(habit.target_per_week || 7);
        const unit = habit.limit_unit || 'minutes';
        const rawMinutes = habit.habit_type === 'focus_timer'
            ? (habit.target_minutes_per_day || 30)
            : (habit.max_minutes_per_day || 30);
        if (typeInput) typeInput.value = habit.habit_type || 'positive';
        if (unitInput) unitInput.value = unit;
        if (maxMinutesInput) {
            maxMinutesInput.value = unit === 'hours'
                ? String(Number((rawMinutes / 60).toFixed(2)))
                : String(rawMinutes);
        }
        if (domainsInput) domainsInput.value = (habit.tracked_domains || []).join(', ');
        if (focusMinInput) focusMinInput.value = String(habit.pomodoro_focus_minutes || 25);
        if (breakMinInput) breakMinInput.value = String(habit.pomodoro_break_minutes || 5);
    } else {
        state.editingHabitId = null;
        state.selectedEmoji = '💧';
        state.selectedColor = 'indigo';
        titleEl.textContent = 'Create New Daily Habit';
        submitBtn.textContent = 'Save Habit';
        document.getElementById('addHabitForm').reset();
        if (typeInput) typeInput.value = 'positive';
        if (unitInput) unitInput.value = 'minutes';
        if (maxMinutesInput) maxMinutesInput.value = '30';
        if (domainsInput) domainsInput.value = '';
        if (focusMinInput) focusMinInput.value = '25';
        if (breakMinInput) breakMinInput.value = '5';
    }

    syncHabitTypeFields();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    renderModalPickers();
    setTimeout(() => nameInput.focus(), 50);
}

export function closeModal() {
    const modal = document.getElementById('habitModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    state.editingHabitId = null;
    document.getElementById('addHabitForm').reset();
}
