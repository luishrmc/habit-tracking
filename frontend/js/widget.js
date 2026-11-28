import {
    createOrbitWidgetClient,
    getRemainingSec,
    MiniWindowRegistry,
    playOrbitChime,
    registerDefaultWidgetAdapters,
    toLocalDateKey
} from './widget_core.js';

const POLL_MS = 3000;
const client = createOrbitWidgetClient('');

registerDefaultWidgetAdapters(MiniWindowRegistry);

const state = {
    habits: [],
    pomodoroState: null,
    selectedHabitId: null,
    serverOffsetMs: 0,
    prevStatus: null,
    prevPhase: null,
    isSyncing: false
};

function syncTheme() {
    try {
        const saved = localStorage.getItem('theme');
        if (saved === 'light') {
            document.documentElement.classList.remove('dark');
        } else {
            document.documentElement.classList.add('dark');
        }
    } catch (_e) {
        document.documentElement.classList.add('dark');
    }
}

function render() {
    const mount = document.getElementById('widgetMount');
    if (!mount) return;
    MiniWindowRegistry.renderAll(mount, {
        habits: state.habits,
        pomodoroState: state.pomodoroState,
        selectedHabitId: state.selectedHabitId,
        serverOffsetMs: state.serverOffsetMs,
        nowMs: Date.now()
    });
}

function setStatus(text, isError = false) {
    const statusEl = document.getElementById('widgetStatusText');
    const errEl = document.getElementById('widgetErrorBanner');
    if (statusEl) statusEl.textContent = text;
    if (errEl) {
        errEl.style.display = isError ? 'block' : 'none';
        errEl.textContent = isError ? text : '';
    }
}

async function refresh() {
    if (state.isSyncing) return;
    state.isSyncing = true;
    const todayKey = toLocalDateKey();
    try {
        const [habits, pomo] = await Promise.all([
            client.fetchHabits(todayKey),
            client.fetchPomodoroState(todayKey)
        ]);
        state.habits = Array.isArray(habits) ? habits : [];
        if (pomo && typeof pomo.server_ts === 'number') {
            state.serverOffsetMs = pomo.server_ts * 1000 - Date.now();
        }
        if (
            state.prevStatus === 'running' &&
            pomo &&
            pomo.status === 'idle' &&
            state.prevPhase &&
            state.prevPhase !== pomo.phase
        ) {
            playOrbitChime(state.prevPhase, pomo.sound_enabled !== false);
        }
        state.prevStatus = pomo ? pomo.status : null;
        state.prevPhase = pomo ? pomo.phase : null;
        state.pomodoroState = pomo;
        if (pomo && pomo.habit_id) {
            state.selectedHabitId = pomo.habit_id;
        }
        setStatus(`Synced ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`, false);
        render();
    } catch (error) {
        setStatus(error.message || 'Offline', true);
    } finally {
        state.isSyncing = false;
    }
}

async function handleTogglePomodoro() {
    const focusHabits = state.habits.filter(h => h.habit_type === 'focus_timer');
    if (focusHabits.length === 0) return;
    const pomo = state.pomodoroState || {};
    const habitId = Number(pomo.habit_id || state.selectedHabitId || focusHabits[0].id);
    const todayKey = toLocalDateKey();

    try {
        const next = pomo.status === 'running'
            ? await client.postPomodoroAction('pause', { today: todayKey })
            : await client.postPomodoroAction('start', {
                habit_id: habitId,
                today: todayKey,
                sound_enabled: pomo.sound_enabled !== false
            });
        state.pomodoroState = next;
        state.prevStatus = next.status;
        state.prevPhase = next.phase;
        render();
    } catch (error) {
        setStatus(error.message || 'Timer action failed', true);
    }
}

async function handleResetPomodoro() {
    const focusHabits = state.habits.filter(h => h.habit_type === 'focus_timer');
    if (focusHabits.length === 0) return;
    const pomo = state.pomodoroState || {};
    const habitId = Number(pomo.habit_id || state.selectedHabitId || focusHabits[0].id);
    const todayKey = toLocalDateKey();

    try {
        const next = await client.postPomodoroAction('reset', {
            habit_id: habitId,
            today: todayKey,
            sound_enabled: pomo.sound_enabled !== false
        });
        state.pomodoroState = next;
        state.prevStatus = next.status;
        state.prevPhase = next.phase;
        render();
    } catch (error) {
        setStatus(error.message || 'Reset failed', true);
    }
}

function bindEvents() {
    const mount = document.getElementById('widgetMount');
    if (mount) {
        mount.addEventListener('click', event => {
            const btn = event.target.closest('[data-widget-action]');
            if (!btn) return;
            const action = btn.dataset.widgetAction;
            if (action === 'toggle-pomodoro') handleTogglePomodoro();
            if (action === 'reset-pomodoro') handleResetPomodoro();
        });

        mount.addEventListener('change', async event => {
            const select = event.target.closest('[data-widget-role="focus-habit-select"]');
            if (!select) return;
            const habitId = Number(select.value);
            if (!habitId) return;
            state.selectedHabitId = habitId;
            try {
                const next = await client.postPomodoroAction('reset', {
                    habit_id: habitId,
                    today: toLocalDateKey(),
                    sound_enabled: state.pomodoroState?.sound_enabled !== false
                });
                state.pomodoroState = next;
                render();
            } catch (error) {
                setStatus(error.message || 'Failed to switch habit', true);
            }
        });
    }

    const openDashBtn = document.getElementById('openDashboardBtn');
    if (openDashBtn) {
        openDashBtn.addEventListener('click', () => {
            if (window.opener && !window.opener.closed) {
                window.opener.focus();
                return;
            }
            window.open('/', '_blank', 'noopener');
        });
    }
}

window.addEventListener('DOMContentLoaded', () => {
    syncTheme();
    bindEvents();
    refresh();

    setInterval(() => {
        if (state.pomodoroState && state.pomodoroState.status === 'running') {
            const rem = getRemainingSec(state.pomodoroState, Date.now(), state.serverOffsetMs);
            if (rem <= 0) {
                refresh();
            } else {
                render();
            }
        }
    }, 1000);

    setInterval(() => {
        refresh();
    }, POLL_MS);
});
