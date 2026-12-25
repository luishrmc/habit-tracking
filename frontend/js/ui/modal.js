import { CATEGORIES, COLOR_PALETTES, EMOJI_OPTIONS, HABIT_ICONS } from '../config.js?v=i28b';
import { state } from '../state.js?v=i28b';
import { syncCustomSelect } from './select.js?v=i28b';
import { escapeHtml } from './toast.js?v=i28b';

let activeSuggestionIndex = -1;

function getUniqueHabitNames() {
    const seen = new Set();
    const names = [];
    for (const habit of state.habits || []) {
        const raw = (habit.name || '').trim();
        const key = raw.toLowerCase();
        if (raw && !seen.has(key)) {
            seen.add(key);
            names.push(raw);
        }
    }
    return names;
}

function hideHabitTitleSuggestions() {
    const input = document.getElementById('habitNameInput');
    const menu = document.getElementById('habitTitleSuggestions');
    if (menu) {
        menu.classList.add('hidden');
        menu.innerHTML = '';
    }
    if (input) {
        input.setAttribute('aria-expanded', 'false');
    }
    activeSuggestionIndex = -1;
}

function renderHabitTitleSuggestions() {
    const input = document.getElementById('habitNameInput');
    const menu = document.getElementById('habitTitleSuggestions');
    if (!input || !menu) return;

    const query = input.value.trim().toLowerCase();
    const matches = getUniqueHabitNames()
        .filter(name => !query || name.toLowerCase().includes(query))
        .slice(0, 8);

    if (matches.length === 0) {
        hideHabitTitleSuggestions();
        return;
    }

    if (activeSuggestionIndex >= matches.length) {
        activeSuggestionIndex = matches.length - 1;
    }

    menu.innerHTML = matches.map((name, idx) => `
        <button
            type="button"
            role="option"
            aria-selected="${idx === activeSuggestionIndex ? 'true' : 'false'}"
            data-suggestion="${escapeHtml(name)}"
            data-active="${idx === activeSuggestionIndex ? 'true' : 'false'}"
            class="orbit-autocomplete-item">
            <span>${escapeHtml(name)}</span>
        </button>
    `).join('');

    menu.classList.remove('hidden');
    input.setAttribute('aria-expanded', 'true');
}

function selectHabitTitleSuggestion(name) {
    const input = document.getElementById('habitNameInput');
    if (!input) return;
    input.value = name;
    hideHabitTitleSuggestions();
    input.focus();
}

export function initHabitTitleAutocomplete() {
    const input = document.getElementById('habitNameInput');
    const menu = document.getElementById('habitTitleSuggestions');
    if (!input || !menu || input.dataset.autocompleteBound === 'true') return;
    input.dataset.autocompleteBound = 'true';

    input.addEventListener('focus', () => {
        activeSuggestionIndex = -1;
        renderHabitTitleSuggestions();
    });

    input.addEventListener('input', () => {
        activeSuggestionIndex = -1;
        renderHabitTitleSuggestions();
    });

    input.addEventListener('keydown', event => {
        if (menu.classList.contains('hidden')) return;
        const items = Array.from(menu.querySelectorAll('.orbit-autocomplete-item'));
        if (items.length === 0) return;

        if (event.key === 'ArrowDown') {
            event.preventDefault();
            activeSuggestionIndex = (activeSuggestionIndex + 1) % items.length;
            renderHabitTitleSuggestions();
            menu.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            activeSuggestionIndex = activeSuggestionIndex <= 0 ? items.length - 1 : activeSuggestionIndex - 1;
            renderHabitTitleSuggestions();
            menu.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
        } else if (event.key === 'Enter' && activeSuggestionIndex >= 0) {
            event.preventDefault();
            const chosen = items[activeSuggestionIndex]?.dataset.suggestion;
            if (chosen) selectHabitTitleSuggestion(chosen);
        } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            hideHabitTitleSuggestions();
        }
    });

    menu.addEventListener('mousedown', event => {
        const item = event.target.closest('.orbit-autocomplete-item');
        if (!item) return;
        event.preventDefault();
        const chosen = item.dataset.suggestion;
        if (chosen) selectHabitTitleSuggestion(chosen);
    });

    document.addEventListener('click', event => {
        if (!input.contains(event.target) && !menu.contains(event.target)) {
            hideHabitTitleSuggestions();
        }
    });
}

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
    emojiContainer.innerHTML = HABIT_ICONS.map(({ emoji, label }) => `
        <button type="button" data-action="select-emoji" data-emoji="${emoji}"
            title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"
            class="h-10 sm:h-9 rounded-xl touch-manipulation flex items-center justify-center text-base transition border ${state.selectedEmoji === emoji ? 'border-brand-500 bg-brand-500/15 scale-105' : 'border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}">
            ${emoji}
        </button>
    `).join('');

    const colorContainer = document.getElementById('colorPicker');
    colorContainer.innerHTML = Object.entries(COLOR_PALETTES).map(([key, pal]) => `
        <button type="button" data-action="select-color" data-color="${key}"
            title="${escapeHtml(pal.name)}" aria-label="${escapeHtml(pal.name)}"
            class="w-8 h-8 sm:w-7 sm:h-7 rounded-full touch-manipulation ${pal.bg} flex items-center justify-center transition transform ${state.selectedColor === key ? 'ring-2 ring-offset-2 ring-brand-500 dark:ring-offset-slate-900 scale-110' : 'opacity-75 hover:opacity-100'}">
            ${state.selectedColor === key ? '<i data-lucide="check" class="w-3.5 h-3.5 text-white stroke-[3]"></i>' : ''}
        </button>
    `).join('');

    if (typeof window.lucide !== 'undefined') {
        window.lucide.createIcons();
    }
}

export function syncHabitTypeFields() {
    const typeSelect = document.getElementById('habitTypeInput');
    const bookGroup = document.getElementById('bookFieldsGroup');
    const milestoneGroup = document.getElementById('milestoneFieldsGroup');
    const counterGroup = document.getElementById('counterFieldsGroup');
    const checklistGroup = document.getElementById('checklistFieldsGroup');
    const cleanStreakGroup = document.getElementById('cleanStreakFieldsGroup');
    const ratingGroup = document.getElementById('ratingFieldsGroup');
    if (!typeSelect) return;

    const mode = typeSelect.value;
    const isBook = mode === 'book';
    const isMilestone = mode === 'milestone';
    const isCounter = mode === 'counter';
    const isChecklist = mode === 'checklist';
    const isCleanStreak = mode === 'clean_streak';
    const isRating = mode === 'rating';

    if (bookGroup) bookGroup.classList.toggle('hidden', !isBook);
    if (milestoneGroup) milestoneGroup.classList.toggle('hidden', !isMilestone);
    if (counterGroup) counterGroup.classList.toggle('hidden', !isCounter);
    if (checklistGroup) checklistGroup.classList.toggle('hidden', !isChecklist);
    if (cleanStreakGroup) cleanStreakGroup.classList.toggle('hidden', !isCleanStreak);
    if (ratingGroup) ratingGroup.classList.toggle('hidden', !isRating);

    if (state.editingHabitId === null) {
        const isDefault = ['💧', '📖', '🎓', '🔢', '✅', '🛡️', '⭐'].includes(state.selectedEmoji);
        if (isBook && isDefault && state.selectedEmoji !== '📖') {
            state.selectedEmoji = '📖';
            renderModalPickers();
        } else if (isMilestone && isDefault && state.selectedEmoji !== '🎓') {
            state.selectedEmoji = '🎓';
            renderModalPickers();
        } else if (isCounter && isDefault && state.selectedEmoji !== '🔢') {
            state.selectedEmoji = '🔢';
            renderModalPickers();
        } else if (isChecklist && isDefault && state.selectedEmoji !== '✅') {
            state.selectedEmoji = '✅';
            renderModalPickers();
        } else if (isCleanStreak && isDefault && state.selectedEmoji !== '🛡️') {
            state.selectedEmoji = '🛡️';
            renderModalPickers();
        } else if (isRating && isDefault && state.selectedEmoji !== '⭐') {
            state.selectedEmoji = '⭐';
            renderModalPickers();
        }
    }
}

export function setNotifyBeforeValue(selectEl, value) {
    if (!selectEl) return;
    Array.from(selectEl.querySelectorAll('option[data-custom-notify="true"]')).forEach(opt => opt.remove());

    const parsed = parseInt(value, 10);
    const n = Number.isFinite(parsed) ? Math.min(120, Math.max(0, parsed)) : 0;
    const strVal = String(n);

    const hasOption = Array.from(selectEl.options || []).some(opt => opt.value === strVal);
    if (!hasOption) {
        const customOpt = document.createElement('option');
        customOpt.value = strVal;
        customOpt.textContent = `${n} min before (custom)`;
        customOpt.setAttribute('data-custom-notify', 'true');
        selectEl.appendChild(customOpt);
    }

    selectEl.value = strVal;
    syncCustomSelect(selectEl);
}

export function syncHabitGCalFields() {
    const toggle = document.getElementById('habitSyncCalendarToggle');
    const fields = document.getElementById('habitGCalFields');
    if (!toggle || !fields) return;
    fields.classList.toggle('hidden', !toggle.checked);
}

export function getGCalFormPayload() {
    const toggle = document.getElementById('habitSyncCalendarToggle');
    const reminderTimeInput = document.getElementById('habitReminderTimeInput');
    const durationInput = document.getElementById('habitDurationInput');
    const notifyBeforeInput = document.getElementById('habitNotifyBeforeInput');

    const syncToCalendar = Boolean(toggle && toggle.checked);
    const rawTime = reminderTimeInput ? reminderTimeInput.value.trim() : '';
    const parsedDuration = parseInt(durationInput ? durationInput.value : '30', 10);
    const parsedNotify = parseInt(notifyBeforeInput ? notifyBeforeInput.value : '0', 10);

    const durationMinutes = Number.isFinite(parsedDuration)
        ? Math.min(240, Math.max(5, parsedDuration))
        : 30;
    const reminderMinutesBefore = Number.isFinite(parsedNotify)
        ? Math.min(120, Math.max(0, parsedNotify))
        : 0;

    if (syncToCalendar && !/^\d{2}:\d{2}$/.test(rawTime)) {
        return { error: 'Please pick a reminder time (HH:MM) to sync with Google Calendar.' };
    }

    return {
        sync_to_calendar: syncToCalendar,
        reminder_time: rawTime || null,
        duration_minutes: durationMinutes,
        reminder_minutes_before: reminderMinutesBefore
    };
}

export function openModal(habit = null) {
    const modal = document.getElementById('habitModal');
    const titleEl = document.getElementById('habitModalTitle');
    const submitBtn = document.getElementById('habitSubmitBtn');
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
    const syncCalendarToggle = document.getElementById('habitSyncCalendarToggle');
    const reminderTimeInput = document.getElementById('habitReminderTimeInput');
    const durationInput = document.getElementById('habitDurationInput');
    const notifyBeforeInput = document.getElementById('habitNotifyBeforeInput');
    const inlineGroup = document.getElementById('inlineCategoryGroup');

    if (inlineGroup) inlineGroup.classList.add('hidden');
    renderCategorySelect();

    if (habit) {
        state.editingHabitId = habit.id;
        const defaultEmoji = habit.habit_type === 'book'
            ? '📖'
            : habit.habit_type === 'milestone'
                ? '🎓'
                : habit.habit_type === 'counter'
                    ? '🔢'
                    : habit.habit_type === 'checklist'
                        ? '✅'
                        : habit.habit_type === 'clean_streak'
                            ? '🛡️'
                            : habit.habit_type === 'rating'
                                ? '⭐'
                                : '💧';
        state.selectedEmoji = habit.emoji || defaultEmoji;
        state.selectedColor = habit.color || 'indigo';
        titleEl.textContent = 'Edit Habit';
        submitBtn.textContent = 'Update Habit';
        nameInput.value = habit.name;
        categoryInput.value = habit.category;
        targetInput.value = String(habit.target_per_week || 7);
        if (timeSlotInput) {
            const validSlot = ['morning', 'afternoon', 'evening', 'anytime'].includes(habit.time_slot)
                ? habit.time_slot
                : 'anytime';
            timeSlotInput.value = validSlot;
            syncCustomSelect(timeSlotInput);
        }
        const validType = ['positive', 'scheduled', 'book', 'milestone', 'counter', 'checklist', 'clean_streak', 'rating'].includes(habit.habit_type)
            ? habit.habit_type
            : 'positive';
        if (typeInput) typeInput.value = validType;
        if (totalPagesInput) totalPagesInput.value = String(habit.total_pages || 300);
        if (pagesPerDayInput) pagesPerDayInput.value = String(habit.pages_per_day || 20);
        if (startingPageInput) startingPageInput.value = String(habit.starting_page || 1);
        if (unitLabelInput) unitLabelInput.value = habit.unit_label || 'Lesson';
        if (totalUnitsInput) totalUnitsInput.value = String(habit.total_units || 24);
        if (dailyGoalUnitsInput) dailyGoalUnitsInput.value = String(habit.daily_goal_units || 2);
        if (startUnitInput) startUnitInput.value = String(habit.start_unit || 1);
        if (dailyTargetInput) dailyTargetInput.value = String(habit.daily_target || 8);
        if (counterUnitInput) counterUnitInput.value = habit.habit_type === 'counter' ? (habit.unit_label || 'glasses') : 'glasses';
        if (stepSizeInput) stepSizeInput.value = String(habit.step_size || 1);
        if (checklistItemsInput) {
            checklistItemsInput.value = Array.isArray(habit.checklist_items)
                ? habit.checklist_items.join('\n')
                : '';
        }
        if (startDateInput) startDateInput.value = habit.start_date || '';
        if (lowLabelInput) lowLabelInput.value = habit.low_label || 'Low';
        if (highLabelInput) highLabelInput.value = habit.high_label || 'High';
        if (syncCalendarToggle) syncCalendarToggle.checked = Boolean(habit.sync_to_calendar);
        if (reminderTimeInput) reminderTimeInput.value = habit.reminder_time || '';
        if (durationInput) durationInput.value = String(habit.duration_minutes ?? 30);
        setNotifyBeforeValue(notifyBeforeInput, habit.reminder_minutes_before ?? 0);
    } else {
        state.editingHabitId = null;
        state.selectedEmoji = '💧';
        state.selectedColor = 'indigo';
        titleEl.textContent = 'New Habit';
        submitBtn.textContent = 'Save Habit';
        document.getElementById('addHabitForm').reset();
        if (timeSlotInput) {
            timeSlotInput.value = 'anytime';
            syncCustomSelect(timeSlotInput);
        }
        if (typeInput) typeInput.value = 'positive';
        if (totalPagesInput) totalPagesInput.value = '300';
        if (pagesPerDayInput) pagesPerDayInput.value = '20';
        if (startingPageInput) startingPageInput.value = '1';
        if (unitLabelInput) unitLabelInput.value = 'Lesson';
        if (totalUnitsInput) totalUnitsInput.value = '24';
        if (dailyGoalUnitsInput) dailyGoalUnitsInput.value = '2';
        if (startUnitInput) startUnitInput.value = '1';
        if (dailyTargetInput) dailyTargetInput.value = '8';
        if (counterUnitInput) counterUnitInput.value = 'glasses';
        if (stepSizeInput) stepSizeInput.value = '1';
        if (checklistItemsInput) checklistItemsInput.value = '';
        if (startDateInput) startDateInput.value = '';
        if (lowLabelInput) lowLabelInput.value = 'Low';
        if (highLabelInput) highLabelInput.value = 'High';
        if (syncCalendarToggle) syncCalendarToggle.checked = false;
        if (reminderTimeInput) reminderTimeInput.value = '';
        if (durationInput) durationInput.value = '30';
        setNotifyBeforeValue(notifyBeforeInput, 0);
    }

    initHabitTitleAutocomplete();
    hideHabitTitleSuggestions();
    syncHabitTypeFields();
    syncHabitGCalFields();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    document.body.classList.add('overflow-hidden');
    renderModalPickers();
    setTimeout(() => nameInput.focus(), 50);
}

export function closeModal() {
    hideHabitTitleSuggestions();
    const modal = document.getElementById('habitModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    const anyOtherOpen = ['archivedModal', 'categoryModal', 'habitActionModal'].some(id => {
        const el = document.getElementById(id);
        return el && !el.classList.contains('hidden');
    });
    if (!anyOtherOpen) {
        document.body.classList.remove('overflow-hidden');
    }
    state.editingHabitId = null;
    document.getElementById('addHabitForm').reset();
}
