async function apiFetch(url, options = {}) {
    const response = await fetch(url, {
        headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
        ...options
    });
    if (!response.ok) {
        let detail = `Request failed (${response.status})`;
        try {
            const err = await response.json();
            if (err && err.detail) detail = err.detail;
        } catch (_e) {
            // Keep fallback message
        }
        throw new Error(detail);
    }
    return response.json();
}

function buildQuery(today, weekOffset, category, viewMode = 'week', monthOffset = 0) {
    const params = new URLSearchParams({
        today,
        period: viewMode,
        week_offset: String(weekOffset),
        month_offset: String(monthOffset)
    });
    if (category && category !== 'All') {
        params.set('category', category);
    }
    return params.toString();
}

export function fetchHabits(today, weekOffset, category, viewMode = 'week', monthOffset = 0) {
    return apiFetch(`/api/habits?${buildQuery(today, weekOffset, category, viewMode, monthOffset)}`);
}

export function fetchArchivedHabits(today) {
    return apiFetch(`/api/habits?today=${encodeURIComponent(today)}&archived_only=true`);
}

export function fetchStats(today, weekOffset, category, viewMode = 'week', monthOffset = 0) {
    return apiFetch(`/api/stats?${buildQuery(today, weekOffset, category, viewMode, monthOffset)}`);
}

export function createHabit(payload) {
    return apiFetch('/api/habits', {
        method: 'POST',
        body: JSON.stringify(payload)
    });
}

export function updateHabit(habitId, payload, today, weekOffset) {
    const query = `today=${encodeURIComponent(today)}&week_offset=${weekOffset}`;
    return apiFetch(`/api/habits/${habitId}?${query}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
    });
}

export function archiveHabit(habitId) {
    return apiFetch(`/api/habits/${habitId}`, { method: 'DELETE' });
}

export function restoreHabit(habitId, today, weekOffset) {
    const query = `today=${encodeURIComponent(today)}&week_offset=${weekOffset}`;
    return apiFetch(`/api/habits/${habitId}/restore?${query}`, { method: 'POST' });
}

export function permanentlyDeleteHabit(habitId) {
    return apiFetch(`/api/habits/${habitId}?permanent=true`, { method: 'DELETE' });
}

export function toggleLog(habitId, completedDate, today) {
    return apiFetch('/api/logs', {
        method: 'POST',
        body: JSON.stringify({
            habit_id: habitId,
            completed_date: completedDate,
            today
        })
    });
}

export function completeAllToday(today, category) {
    return apiFetch('/api/logs/complete-all', {
        method: 'POST',
        body: JSON.stringify({ today, category })
    });
}

export function resetDemoSeed(today) {
    return apiFetch(`/api/seed?today=${encodeURIComponent(today)}`, { method: 'POST' });
}

export function fetchCategories() {
    return apiFetch('/api/categories');
}

export function createCategory(name, label = null) {
    return apiFetch('/api/categories', {
        method: 'POST',
        body: JSON.stringify(label ? { name, label } : { name })
    });
}

export function deleteCategory(categoryId) {
    return apiFetch(`/api/categories/${categoryId}`, {
        method: 'DELETE'
    });
}

export function fetchTimeEvolution(habitId, today, period, weekOffset, monthOffset) {
    const params = new URLSearchParams({
        habit_id: String(habitId),
        today,
        period,
        week_offset: String(weekOffset),
        month_offset: String(monthOffset)
    });
    return apiFetch(`/api/usage/history?${params.toString()}`);
}

export function syncFocusTime(habitId, date, deltaSeconds, today) {
    return apiFetch('/api/focus/sync', {
        method: 'POST',
        body: JSON.stringify({
            habit_id: habitId,
            date,
            delta_seconds: deltaSeconds,
            today
        })
    });
}

export function fetchPomodoroState(today) {
    return apiFetch(`/api/pomodoro/state?today=${encodeURIComponent(today)}`);
}

export function startPomodoroApi(habitId, today, soundEnabled = true) {
    return apiFetch('/api/pomodoro/start', {
        method: 'POST',
        body: JSON.stringify({ habit_id: habitId, today, sound_enabled: soundEnabled })
    });
}

export function pausePomodoroApi(today) {
    return apiFetch('/api/pomodoro/pause', {
        method: 'POST',
        body: JSON.stringify({ today })
    });
}

export function resetPomodoroApi(habitId, today, soundEnabled = true) {
    return apiFetch('/api/pomodoro/reset', {
        method: 'POST',
        body: JSON.stringify({ habit_id: habitId, today, sound_enabled: soundEnabled })
    });
}
