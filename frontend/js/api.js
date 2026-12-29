const OFFLINE_HTTP_STATUSES = new Set([502, 503, 504]);

let networkStatusHandler = null;

export function setNetworkStatusHandler(fn) {
    networkStatusHandler = typeof fn === 'function' ? fn : null;
}

async function apiFetch(url, options = {}) {
    let response;
    try {
        response = await fetch(url, {
            headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
            ...options
        });
    } catch (error) {
        if (networkStatusHandler) {
            networkStatusHandler(false, error);
        }
        throw error;
    }
    if (OFFLINE_HTTP_STATUSES.has(response.status)) {
        let detail = `Request failed (${response.status})`;
        try {
            const err = await response.json();
            if (err && err.detail) detail = err.detail;
        } catch (_e) {
            // Keep fallback message
        }
        const gatewayError = new Error(detail);
        if (networkStatusHandler) {
            networkStatusHandler(false, gatewayError);
        }
        throw gatewayError;
    }
    if (networkStatusHandler) {
        networkStatusHandler(true);
    }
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

export function reorderHabits(payload) {
    return apiFetch('/api/habits/reorder', {
        method: 'POST',
        body: JSON.stringify(payload)
    });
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

export function updateCounterLog(habitId, { date, today, delta = null, value = null }) {
    const body = { date, today };
    if (value !== null && value !== undefined) {
        body.value = value;
    } else if (delta !== null && delta !== undefined) {
        body.delta = delta;
    }
    return apiFetch(`/api/habits/${habitId}/counter`, {
        method: 'POST',
        body: JSON.stringify(body)
    });
}

export function updateChecklistLog(habitId, { date, today, toggleIndex = null, checkedIndices = null }) {
    const body = { date, today };
    if (toggleIndex !== null && toggleIndex !== undefined) {
        body.toggle_index = toggleIndex;
    } else if (Array.isArray(checkedIndices)) {
        body.checked_indices = checkedIndices;
    }
    return apiFetch(`/api/habits/${habitId}/checklist`, {
        method: 'POST',
        body: JSON.stringify(body)
    });
}

export function updateSlipLog(habitId, { date, today, isSlip = true, note = null }) {
    return apiFetch(`/api/habits/${habitId}/slip`, {
        method: 'POST',
        body: JSON.stringify({
            date,
            today,
            is_slip: isSlip,
            note: note || null
        })
    });
}

export function updateRatingLog(habitId, { date, today, value = null }) {
    return apiFetch(`/api/habits/${habitId}/rating`, {
        method: 'POST',
        body: JSON.stringify({
            date,
            today,
            value
        })
    });
}

export function setRestDay(habitId, date, active = true, today = null) {
    const body = { date, active: Boolean(active) };
    if (today) {
        body.today = today;
    }
    return apiFetch(`/api/habits/${habitId}/rest-day`, {
        method: 'POST',
        body: JSON.stringify(body)
    });
}

export function setRestDayAll(date = null, active = true, today = null) {
    const body = { active: Boolean(active) };
    if (date) {
        body.date = date;
    }
    if (today) {
        body.today = today;
    }
    return apiFetch('/api/logs/rest-day-all', {
        method: 'POST',
        body: JSON.stringify(body)
    });
}

export function exportBackup() {
    return apiFetch('/api/export');
}

export function importBackup(payload) {
    return apiFetch('/api/import', {
        method: 'POST',
        body: JSON.stringify(payload)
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

export function fetchGCalStatus() {
    return apiFetch('/api/gcal/status');
}

export function syncGCalNow() {
    return apiFetch('/api/gcal/sync', { method: 'POST' });
}

export function fetchBadges(today) {
    return apiFetch(`/api/badges?today=${encodeURIComponent(today)}`);
}
