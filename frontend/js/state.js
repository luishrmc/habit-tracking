const THEME_STORAGE_KEY = 'orbit_theme_v1';
export const COLLAPSED_SLOTS_STORAGE_KEY = 'orbit_collapsed_slots_v1';

export function loadCollapsedSlots() {
    try {
        const raw = localStorage.getItem(COLLAPSED_SLOTS_STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
            const obj = {};
            for (const slot of parsed) {
                if (typeof slot === 'string') obj[slot] = true;
            }
            return obj;
        }
        if (parsed && typeof parsed === 'object') {
            return { ...parsed };
        }
    } catch (_e) {
        // Ignore malformed localStorage data
    }
    return {};
}

export function saveCollapsedSlots(collapsedSlots) {
    try {
        localStorage.setItem(COLLAPSED_SLOTS_STORAGE_KEY, JSON.stringify(collapsedSlots || {}));
    } catch (_e) {
        // Ignore storage errors
    }
}

export const state = {
    habits: [],
    archivedHabits: [],
    categories: [],
    stats: null,
    viewMode: 'week',
    weekOffset: 0,
    monthOffset: 0,
    categoryFilter: 'All',
    collapsedSlots: loadCollapsedSlots(),
    editingHabitId: null,
    selectedEmoji: '💧',
    selectedColor: 'indigo',
    gcalStatus: null,
    gcalSyncing: false
};

export function toggleCollapsedSlot(slot) {
    if (!slot) return false;
    const next = !state.collapsedSlots?.[slot];
    state.collapsedSlots = { ...(state.collapsedSlots || {}), [slot]: next };
    saveCollapsedSlots(state.collapsedSlots);
    return next;
}

export function initTheme() {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light') {
        document.documentElement.classList.remove('dark');
    } else if (saved === 'dark') {
        document.documentElement.classList.add('dark');
    }
}

export function toggleTheme() {
    const isDark = document.documentElement.classList.toggle('dark');
    localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
}
