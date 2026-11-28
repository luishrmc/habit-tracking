const API_BASE = 'http://127.0.0.1:8000';

let pomoState = null;
let serverOffsetMs = 0;

function toLocalDateKey(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function formatDuration(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins === 0) return `${secs}s`;
    return `${mins}m`;
}

function formatShort(totalSeconds, unit = 'minutes') {
    if (unit === 'hours') {
        return `${Number((totalSeconds / 3600).toFixed(1))}h`;
    }
    return `${Math.floor(totalSeconds / 60)}m`;
}

function formatClock(totalSeconds) {
    const clamped = Math.max(0, Math.floor(totalSeconds));
    const mins = Math.floor(clamped / 60);
    const secs = clamped % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function escapeText(str) {
    return String(str).replace(/[&<>"']/g, ch => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[ch]));
}

function getRemainingSec() {
    if (!pomoState) return 1500;
    if (pomoState.status === 'running' && pomoState.target_end_ts) {
        const nowServer = Date.now() + serverOffsetMs;
        return Math.max(0, Math.ceil((pomoState.target_end_ts - nowServer) / 1000));
    }
    return Math.max(0, pomoState.remaining_seconds || 0);
}

function renderPomodoroCard() {
    const card = document.getElementById('pomoCard');
    if (!card) return;
    const habits = pomoState && Array.isArray(pomoState.focus_habits) ? pomoState.focus_habits : [];
    if (!pomoState || habits.length === 0) {
        card.hidden = true;
        return;
    }
    card.hidden = false;

    const isBreak = pomoState.phase === 'break';
    const isRunning = pomoState.status === 'running';
    const badge = document.getElementById('pomoPhaseBadge');
    badge.textContent = isBreak ? (pomoState.status === 'idle' ? 'Ready for Break' : 'Break') : 'Focus';
    badge.className = isBreak ? 'phase-badge break' : 'phase-badge';

    const select = document.getElementById('pomoHabitSelect');
    const nextHtml = habits.map(h =>
        `<option value="${h.id}" ${h.id === pomoState.habit_id ? 'selected' : ''}>${escapeText(h.emoji)} ${escapeText(h.name)}</option>`
    ).join('');
    if (select.innerHTML !== nextHtml) {
        select.innerHTML = nextHtml;
    }
    select.disabled = isRunning;

    const remaining = getRemainingSec();
    document.getElementById('pomoClock').textContent = formatClock(remaining);

    const activeHabit = habits.find(h => h.id === pomoState.habit_id) || habits[0];
    const unit = activeHabit.limit_unit || 'minutes';
    const targetSec = (activeHabit.target_minutes_per_day || 30) * 60;
    const localAdvance = isRunning && !isBreak
        ? Math.max(0, (pomoState.remaining_seconds || 0) - remaining)
        : 0;
    const liveFocusSec = (activeHabit.today_focus_seconds || 0) + localAdvance;
    const pct = Math.min(100, Math.round((liveFocusSec / targetSec) * 100));

    document.getElementById('pomoDailyLabel').textContent =
        `${formatShort(liveFocusSec, unit)} / ${formatShort(targetSec, unit)}`;
    const bar = document.getElementById('pomoProgressBar');
    bar.style.width = `${pct}%`;
    bar.style.background = pct >= 100 ? '#10b981' : '#6366f1';

    const startBtn = document.getElementById('pomoStartPauseBtn');
    const elapsedInBlock = Math.max(0, (pomoState.block_duration_seconds || 0) - remaining);
    startBtn.textContent = isRunning
        ? 'Pause'
        : (pomoState.status === 'paused' || elapsedInBlock > 0
            ? 'Resume'
            : (isBreak ? 'Start Break' : 'Start Focus'));
}

async function fetchPomodoro(path = '/api/pomodoro/state', method = 'GET', body = null) {
    const today = toLocalDateKey();
    const url = method === 'GET'
        ? `${API_BASE}${path}?today=${encodeURIComponent(today)}`
        : `${API_BASE}${path}`;
    const opts = {
        method,
        headers: { 'Content-Type': 'application/json' }
    };
    if (body !== null) {
        opts.body = JSON.stringify({ ...body, today });
    }
    const resp = await fetch(url, opts);
    if (!resp.ok) throw new Error(`Pomodoro sync failed (${resp.status})`);
    const data = await resp.json();
    pomoState = data;
    serverOffsetMs = (data.server_now_ts || Date.now()) - Date.now();
    renderPomodoroCard();
}

async function renderPopup() {
    const {
        trackedHabits = [],
        pendingDeltas = {},
        lastSyncAt = null,
        lastError = null
    } = await chrome.storage.local.get([
        'trackedHabits',
        'pendingDeltas',
        'lastSyncAt',
        'lastError'
    ]);

    const errEl = document.getElementById('errorBanner');
    if (lastError) {
        errEl.hidden = false;
        errEl.textContent = lastError;
    } else {
        errEl.hidden = true;
    }

    const listEl = document.getElementById('habitList');
    if (trackedHabits.length === 0) {
        listEl.innerHTML = '<div class="empty">No active time-limit habits configured in Orbit.</div>';
    } else {
        listEl.innerHTML = trackedHabits.map(habit => {
            const used = habit.today_usage_seconds || 0;
            const maxSecs = (habit.max_minutes_per_day || 30) * 60;
            const pct = Math.min(100, Math.round((used / maxSecs) * 100));
            const color = used > maxSecs ? '#f43f5e' : pct >= 80 ? '#f59e0b' : '#10b981';
            const domains = (habit.tracked_domains || []).map(escapeText).join(', ');

            return `
                <div class="card">
                    <div class="row">
                        <strong>${escapeText(habit.emoji)} ${escapeText(habit.name)}</strong>
                        <span>${formatDuration(used)} / ${habit.max_minutes_per_day}m</span>
                    </div>
                    <div class="domains">${domains}</div>
                    <div class="bar-bg">
                        <div class="bar-fill" style="width: ${pct}%; background: ${color};"></div>
                    </div>
                </div>
            `;
        }).join('');
    }

    const pendingTotal = Object.values(pendingDeltas).reduce((a, b) => a + b, 0);
    const statusEl = document.getElementById('statusText');
    if (lastSyncAt) {
        const timeStr = new Date(lastSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        statusEl.textContent = pendingTotal > 0 ? `Synced ${timeStr} (+${pendingTotal}s queued)` : `Synced ${timeStr}`;
    } else {
        statusEl.textContent = pendingTotal > 0 ? `${pendingTotal}s queued` : 'Waiting for sync';
    }
}

document.getElementById('openCompanionBtn')?.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'OPEN_COMPANION_WINDOW' }, () => {
        void chrome.runtime.lastError;
    });
});

document.getElementById('syncBtn').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'SYNC_NOW' }, () => {
        renderPopup();
        fetchPomodoro().catch(() => {});
    });
});

document.getElementById('pomoStartPauseBtn').addEventListener('click', async () => {
    if (!pomoState) return;
    try {
        if (pomoState.status === 'running') {
            await fetchPomodoro('/api/pomodoro/pause', 'POST', {});
        } else {
            await fetchPomodoro('/api/pomodoro/start', 'POST', { habit_id: pomoState.habit_id });
        }
    } catch (err) {
        const errEl = document.getElementById('errorBanner');
        errEl.hidden = false;
        errEl.textContent = err.message;
    }
});

document.getElementById('pomoResetBtn').addEventListener('click', async () => {
    if (!pomoState) return;
    try {
        await fetchPomodoro('/api/pomodoro/reset', 'POST', { habit_id: pomoState.habit_id });
    } catch (err) {
        const errEl = document.getElementById('errorBanner');
        errEl.hidden = false;
        errEl.textContent = err.message;
    }
});

document.getElementById('pomoHabitSelect').addEventListener('change', async event => {
    const habitId = Number(event.target.value);
    try {
        await fetchPomodoro('/api/pomodoro/reset', 'POST', { habit_id: habitId });
    } catch (_e) {
        // Ignore
    }
});

document.addEventListener('DOMContentLoaded', () => {
    renderPopup();
    fetchPomodoro().catch(() => {});
    setInterval(() => {
        if (pomoState && pomoState.status === 'running') {
            if (getRemainingSec() <= 0) {
                fetchPomodoro().catch(() => {});
            } else {
                renderPomodoroCard();
            }
        }
    }, 1000);
    setInterval(() => {
        fetchPomodoro().catch(() => {});
    }, 3000);
});
