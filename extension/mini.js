const API_BASE = 'http://127.0.0.1:8000';

let pomoState = null;
let serverOffsetMs = 0;

function toLocalDateKey(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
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

function renderMiniTimer() {
    const card = document.getElementById('pomoCard');
    const emptyEl = document.getElementById('pomoEmptyState');
    if (!card) return;

    const habits = pomoState && Array.isArray(pomoState.focus_habits) ? pomoState.focus_habits : [];
    if (!pomoState || habits.length === 0) {
        card.hidden = true;
        if (emptyEl) emptyEl.hidden = false;
        return;
    }

    card.hidden = false;
    if (emptyEl) emptyEl.hidden = true;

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
    bar.style.background = pct >= 100 ? 'var(--orbit-emerald)' : 'var(--orbit-accent)';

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

    const errEl = document.getElementById('errorBanner');
    if (errEl) errEl.hidden = true;
    const statusEl = document.getElementById('statusText');
    if (statusEl) {
        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        statusEl.textContent = `Synced ${timeStr}`;
    }

    renderMiniTimer();
}

function showError(err) {
    const errEl = document.getElementById('errorBanner');
    if (errEl) {
        errEl.hidden = false;
        errEl.textContent = err.message || 'Unable to reach Habit Orbit';
    }
    const statusEl = document.getElementById('statusText');
    if (statusEl) statusEl.textContent = 'Offline';
}

document.getElementById('pomoStartPauseBtn').addEventListener('click', async () => {
    if (!pomoState) return;
    try {
        if (pomoState.status === 'running') {
            await fetchPomodoro('/api/pomodoro/pause', 'POST', {});
        } else {
            await fetchPomodoro('/api/pomodoro/start', 'POST', { habit_id: pomoState.habit_id });
        }
    } catch (err) {
        showError(err);
    }
});

document.getElementById('pomoResetBtn').addEventListener('click', async () => {
    if (!pomoState) return;
    try {
        await fetchPomodoro('/api/pomodoro/reset', 'POST', { habit_id: pomoState.habit_id });
    } catch (err) {
        showError(err);
    }
});

document.getElementById('pomoHabitSelect').addEventListener('change', async event => {
    const habitId = Number(event.target.value);
    try {
        await fetchPomodoro('/api/pomodoro/reset', 'POST', { habit_id: habitId });
    } catch (err) {
        showError(err);
    }
});

document.addEventListener('DOMContentLoaded', () => {
    fetchPomodoro().catch(showError);
    setInterval(() => {
        if (pomoState && pomoState.status === 'running') {
            if (getRemainingSec() <= 0) {
                fetchPomodoro().catch(showError);
            } else {
                renderMiniTimer();
            }
        }
    }, 1000);
    setInterval(() => {
        fetchPomodoro().catch(showError);
    }, 3000);
});
