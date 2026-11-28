const THEME_STORAGE_KEY = 'orbit_theme_v1';

export const state = {
    habits: [],
    archivedHabits: [],
    categories: [],
    stats: null,
    viewMode: 'week',
    weekOffset: 0,
    monthOffset: 0,
    categoryFilter: 'All',
    timeEvoHabitId: null,
    timeEvoPeriod: 'week',
    timeEvolution: null,
    editingHabitId: null,
    selectedEmoji: '💧',
    selectedColor: 'indigo'
};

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
