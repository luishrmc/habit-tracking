import { syncFocusTime } from './api.js';
import { getTodayNoon, toDateKey } from './dates.js';
import { escapeHtml, showToast } from './ui/toast.js';

const STORAGE_KEY = 'orbit_pomodoro_v1';

export function isMiniViewMode() {
    return new URLSearchParams(window.location.search).get('view') === 'mini';
}

let timerState = {
    habitId: null,
    phase: 'focus',
    running: false,
    startedAtMs: null,
    accumulatedMs: 0,
    blockDurationSec: 25 * 60,
    collapsed: false,
    soundEnabled: true,
    lastSyncedSec: 0
};

let focusHabits = [];
let onSyncCallback = null;
let tickIntervalId = null;

function loadPersistedState() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
            timerState = { ...timerState, ...parsed };
        }
    } catch (_e) {
        // Ignore malformed localStorage
    }
}

function saveState() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(timerState));
    } catch (_e) {
        // Ignore storage quota errors
    }
}

function playChime() {
    if (!timerState.soundEnabled) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        [523.25, 659.25].forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + idx * 0.14);
            gain.gain.setValueAtTime(0.08, now + idx * 0.14);
            gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.35);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + idx * 0.14);
            osc.stop(now + idx * 0.14 + 0.36);
        });
    } catch (_e) {
        // Ignore audio autoplay blocks
    }
}

function getActiveHabit() {
    return focusHabits.find(h => h.id === timerState.habitId) || focusHabits[0] || null;
}

function computeFocusBlockSec(habit) {
    if (!habit) return 25 * 60;
    const focusCap = (habit.pomodoro_focus_minutes || 25) * 60;
    const targetSec = (habit.target_minutes_per_day || 30) * 60;
    const doneSec = habit.today_focus_seconds || 0;
    const remainingTarget = targetSec - doneSec;
    if (remainingTarget > 0) {
        return Math.max(1, Math.min(focusCap, remainingTarget));
    }
    return focusCap;
}

function getElapsedSec() {
    const activeMs = timerState.running && timerState.startedAtMs
        ? Math.max(0, Date.now() - timerState.startedAtMs)
        : 0;
    return Math.floor((timerState.accumulatedMs + activeMs) / 1000);
}

function formatClock(totalSeconds) {
    const clamped = Math.max(0, Math.floor(totalSeconds));
    const mins = Math.floor(clamped / 60);
    const secs = clamped % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDurationShort(totalSeconds, unit = 'minutes') {
    if (unit === 'hours') {
        return `${Number((totalSeconds / 3600).toFixed(1))}h`;
    }
    return `${Math.floor(totalSeconds / 60)}m`;
}

async function flushUnsyncedFocus() {
    if (timerState.phase !== 'focus' || !timerState.habitId) return;
    const elapsedSec = Math.min(getElapsedSec(), timerState.blockDurationSec);
    const delta = elapsedSec - (timerState.lastSyncedSec || 0);
    if (delta <= 0) return;

    const todayKey = toDateKey(getTodayNoon());
    timerState.lastSyncedSec = elapsedSec;
    saveState();
    try {
        await syncFocusTime(timerState.habitId, todayKey, delta, todayKey);
        if (onSyncCallback) {
            await onSyncCallback();
        }
    } catch (error) {
        showToast(error.message || 'Failed to sync focus time', 'amber');
    }
}

async function handlePhaseComplete() {
    const habit = getActiveHabit();
    if (timerState.phase === 'focus') {
        await flushUnsyncedFocus();
        playChime();
        const breakSec = ((habit && habit.pomodoro_break_minutes) || 5) * 60;
        timerState.phase = 'break';
        timerState.blockDurationSec = breakSec;
        timerState.accumulatedMs = 0;
        timerState.startedAtMs = Date.now();
        timerState.running = true;
        timerState.lastSyncedSec = 0;
        saveState();
        showToast('Focus block complete! Break started.', 'emerald');
    } else {
        playChime();
        timerState.phase = 'focus';
        timerState.blockDurationSec = computeFocusBlockSec(habit);
        timerState.accumulatedMs = 0;
        timerState.startedAtMs = null;
        timerState.running = false;
        timerState.lastSyncedSec = 0;
        saveState();
        showToast('Break complete! Ready for next focus block.', 'indigo');
    }
    renderPomodoroUI();
}

export function renderPomodoroUI() {
    const container = document.getElementById('pomodoroPlayer');
    if (!container) return;

    const isMini = isMiniViewMode();
    const expandedEl = document.getElementById('pomodoroExpanded');
    const collapsedEl = document.getElementById('pomodoroCollapsed');
    const emptyMiniEl = document.getElementById('pomodoroEmptyMini');
    const openFullBtn = document.getElementById('pomodoroOpenFullBtn');
    const popoutBtn = document.getElementById('pomodoroPopoutBtn');
    const minimizeBtn = document.getElementById('pomodoroMinimizeBtn');

    if (isMini) {
        container.className = 'fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-50 dark:bg-slate-950';
        if (openFullBtn) openFullBtn.classList.remove('hidden');
        if (popoutBtn) popoutBtn.classList.add('hidden');
        if (minimizeBtn) minimizeBtn.classList.add('hidden');
    } else {
        if (openFullBtn) openFullBtn.classList.add('hidden');
        if (popoutBtn) popoutBtn.classList.remove('hidden');
        if (minimizeBtn) minimizeBtn.classList.remove('hidden');
    }

    if (focusHabits.length === 0) {
        if (isMini) {
            container.classList.remove('hidden');
            if (expandedEl) expandedEl.classList.add('hidden');
            if (collapsedEl) collapsedEl.classList.add('hidden');
            if (emptyMiniEl) emptyMiniEl.classList.remove('hidden');
        } else {
            container.classList.add('hidden');
        }
        return;
    }
    if (emptyMiniEl) emptyMiniEl.classList.add('hidden');
    container.classList.remove('hidden');

    const habit = getActiveHabit();
    if (habit && timerState.habitId !== habit.id) {
        timerState.habitId = habit.id;
        if (!timerState.running && timerState.accumulatedMs === 0 && timerState.phase === 'focus') {
            timerState.blockDurationSec = computeFocusBlockSec(habit);
        }
        saveState();
    }

    const showCollapsed = !isMini && timerState.collapsed;
    if (expandedEl && collapsedEl) {
        expandedEl.classList.toggle('hidden', showCollapsed);
        collapsedEl.classList.toggle('hidden', !showCollapsed);
        collapsedEl.classList.toggle('inline-flex', showCollapsed);
    }

    const selectEl = document.getElementById('pomodoroHabitSelect');
    if (selectEl) {
        selectEl.innerHTML = focusHabits.map(h =>
            `<option value="${h.id}" ${h.id === timerState.habitId ? 'selected' : ''}>${escapeHtml(h.emoji)} ${escapeHtml(h.name)}</option>`
        ).join('');
        selectEl.disabled = timerState.running;
    }

    const elapsedSec = getElapsedSec();
    const remainingSec = Math.max(0, timerState.blockDurationSec - elapsedSec);
    const clockText = formatClock(remainingSec);

    const clockEl = document.getElementById('pomodoroClock');
    const pillClockEl = document.getElementById('pomodoroPillClock');
    if (clockEl) clockEl.textContent = clockText;
    if (pillClockEl) pillClockEl.textContent = clockText;

    const isBreak = timerState.phase === 'break';
    const badgeEl = document.getElementById('pomodoroPhaseBadge');
    const pillDotEl = document.getElementById('pomodoroPillDot');
    if (badgeEl) {
        badgeEl.textContent = isBreak ? 'Break' : 'Focus';
        badgeEl.className = isBreak
            ? 'text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500'
            : 'text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-brand-500/15 text-brand-500';
    }
    if (pillDotEl) {
        pillDotEl.className = `w-2.5 h-2.5 rounded-full ${isBreak ? 'bg-emerald-500' : 'bg-brand-500'}`;
    }

    if (habit) {
        const unit = habit.limit_unit || 'minutes';
        const targetSec = (habit.target_minutes_per_day || 30) * 60;
        const liveFocusSec = (habit.today_focus_seconds || 0) +
            (!isBreak ? Math.max(0, Math.min(elapsedSec, timerState.blockDurationSec) - (timerState.lastSyncedSec || 0)) : 0);
        const pct = Math.min(100, Math.round((liveFocusSec / targetSec) * 100));
        const dailyLabelEl = document.getElementById('pomodoroDailyLabel');
        const barEl = document.getElementById('pomodoroProgressBar');
        if (dailyLabelEl) {
            dailyLabelEl.textContent = `${formatDurationShort(liveFocusSec, unit)} / ${formatDurationShort(targetSec, unit)}`;
        }
        if (barEl) {
            barEl.style.width = `${pct}%`;
            barEl.className = `h-full ${pct >= 100 ? 'bg-emerald-500' : 'bg-brand-500'} bar-transition rounded-full`;
        }
    }

    const startPauseBtn = document.getElementById('pomodoroStartPauseBtn');
    if (startPauseBtn) {
        startPauseBtn.textContent = timerState.running ? 'Pause' : (elapsedSec > 0 ? 'Resume' : 'Start');
    }

    const soundBtn = document.getElementById('pomodoroSoundBtn');
    if (soundBtn) {
        soundBtn.classList.toggle('opacity-40', !timerState.soundEnabled);
    }
}

function tick() {
    if (!timerState.running) return;
    const remainingSec = timerState.blockDurationSec - getElapsedSec();
    if (remainingSec <= 0) {
        handlePhaseComplete();
    } else {
        renderPomodoroUI();
    }
}

export function updatePomodoroHabits(habits) {
    focusHabits = (habits || []).filter(h => h.habit_type === 'focus_timer');
    renderPomodoroUI();
}

export async function togglePomodoroRun() {
    const habit = getActiveHabit();
    if (!habit) return;

    if (timerState.running) {
        const nowMs = Date.now();
        timerState.accumulatedMs += Math.max(0, nowMs - (timerState.startedAtMs || nowMs));
        timerState.startedAtMs = null;
        timerState.running = false;
        saveState();
        await flushUnsyncedFocus();
    } else {
        if (timerState.accumulatedMs === 0 && timerState.phase === 'focus') {
            timerState.blockDurationSec = computeFocusBlockSec(habit);
            timerState.lastSyncedSec = 0;
        }
        timerState.startedAtMs = Date.now();
        timerState.running = true;
        saveState();
    }
    renderPomodoroUI();
}

export async function resetPomodoro() {
    const habit = getActiveHabit();
    if (timerState.running && timerState.startedAtMs) {
        timerState.accumulatedMs += Math.max(0, Date.now() - timerState.startedAtMs);
    }
    timerState.running = false;
    timerState.startedAtMs = null;
    await flushUnsyncedFocus();

    timerState.phase = 'focus';
    timerState.accumulatedMs = 0;
    timerState.lastSyncedSec = 0;
    timerState.blockDurationSec = computeFocusBlockSec(habit);
    saveState();
    renderPomodoroUI();
}

export async function selectPomodoroHabit(habitId) {
    if (timerState.running) return;
    await flushUnsyncedFocus();
    timerState.habitId = Number(habitId);
    timerState.phase = 'focus';
    timerState.accumulatedMs = 0;
    timerState.lastSyncedSec = 0;
    timerState.startedAtMs = null;
    timerState.blockDurationSec = computeFocusBlockSec(getActiveHabit());
    saveState();
    renderPomodoroUI();
}

export function togglePomodoroCollapse() {
    timerState.collapsed = !timerState.collapsed;
    saveState();
    renderPomodoroUI();
}

export function togglePomodoroSound() {
    timerState.soundEnabled = !timerState.soundEnabled;
    saveState();
    renderPomodoroUI();
}

let activePipWindow = null;

function cloneDocumentStyles(targetDoc) {
    targetDoc.documentElement.className = document.documentElement.className;
    document.querySelectorAll('link[rel="stylesheet"], style').forEach(node => {
        targetDoc.head.appendChild(node.cloneNode(true));
    });
    document.querySelectorAll('script[src*="tailwindcss"]').forEach(node => {
        const s = targetDoc.createElement('script');
        s.src = node.src;
        targetDoc.head.appendChild(s);
    });
}

export async function openPomodoroPopout() {
    const expandedEl = document.getElementById('pomodoroExpanded');
    const playerEl = document.getElementById('pomodoroPlayer');
    if (!expandedEl || !playerEl) return;

    if ('documentPictureInPicture' in window) {
        if (activePipWindow && !activePipWindow.closed) {
            activePipWindow.focus();
            return;
        }
        try {
            const pipWin = await window.documentPictureInPicture.requestWindow({
                width: 340,
                height: 300,
                disallowReturnToOpener: true
            });
            activePipWindow = pipWin;
            cloneDocumentStyles(pipWin.document);
            pipWin.document.body.className =
                'm-0 p-3 overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans flex items-center justify-center min-h-screen';
            pipWin.document.body.appendChild(expandedEl);

            pipWin.addEventListener('pagehide', () => {
                playerEl.prepend(expandedEl);
                activePipWindow = null;
                renderPomodoroUI();
            });
            return;
        } catch (_e) {
            // Fallback to standalone ?view=mini window below
        }
    }

    window.open('/?view=mini', 'orbit-pomodoro', 'width=360,height=340');
}

export function initPomodoro(onSync) {
    onSyncCallback = onSync;
    loadPersistedState();
    if (!tickIntervalId) {
        tickIntervalId = setInterval(tick, 1000);
    }
    window.addEventListener('storage', event => {
        if (event.key === STORAGE_KEY) {
            loadPersistedState();
            renderPomodoroUI();
        }
    });
    renderPomodoroUI();
}
