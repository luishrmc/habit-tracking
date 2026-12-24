import {
    fetchPomodoroState,
    pausePomodoroApi,
    resetPomodoroApi,
    startPomodoroApi
} from './api.js';
import { COLOR_PALETTES } from './config.js';
import { getTodayNoon, toDateKey } from './dates.js';
import { MiniWindowRegistry } from './mini_window.js';
import { escapeHtml, showToast } from './ui/toast.js';

const STORAGE_KEY = 'orbit_pomodoro_v1';
const POLL_INTERVAL_MS = 3000;
const DEFAULT_DOCUMENT_TITLE = document.title || 'Habit Orbit — Daily Habit & Streak Tracker';

export function isMiniViewMode() {
    // Supports standalone /?view=mini mode alongside in-app MiniWindowRegistry floating mode
    return new URLSearchParams(window.location.search).get('view') === 'mini';
}

let timerState = {
    habitId: null,
    phase: 'focus',
    status: 'idle',
    running: false,
    targetEndTs: null,
    remainingSeconds: 25 * 60,
    blockDurationSec: 25 * 60,
    collapsed: false,
    soundEnabled: true
};

let serverOffsetMs = 0;
let focusHabits = [];
let onSyncCallback = null;
let tickIntervalId = null;
let pollIntervalId = null;
let isSyncing = false;
let actionInFlight = false;
let lifecycleBound = false;
let sharedAudioCtx = null;
let completionAlertPhase = null;

function loadUiPrefs() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
            if (typeof parsed.collapsed === 'boolean') timerState.collapsed = parsed.collapsed;
            if (typeof parsed.soundEnabled === 'boolean') timerState.soundEnabled = parsed.soundEnabled;
        }
    } catch (_e) {
        // Ignore malformed localStorage
    }
}

function saveUiPrefs() {
    try {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
                collapsed: timerState.collapsed,
                soundEnabled: timerState.soundEnabled
            })
        );
    } catch (_e) {
        // Ignore storage quota errors
    }
}

function getAudioContext() {
    if (sharedAudioCtx) return sharedAudioCtx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
        sharedAudioCtx = new AudioCtx();
        return sharedAudioCtx;
    } catch (_e) {
        return null;
    }
}

function unlockAudioContext() {
    try {
        const ctx = getAudioContext();
        if (ctx && ctx.state === 'suspended') {
            const res = ctx.resume();
            if (res && typeof res.catch === 'function') {
                res.catch(() => {});
            }
        }
    } catch (_e) {
        // Ignore audio unlock errors
    }
}

function playChime(kind = 'focus') {
    if (!timerState.soundEnabled) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    try {
        if (ctx.state === 'suspended') {
            const res = ctx.resume();
            if (res && typeof res.catch === 'function') {
                res.catch(() => {});
            }
        }
        const now = ctx.currentTime;
        const notes = kind === 'break'
            ? [587.33, 440.0]
            : [523.25, 659.25, 783.99];
        notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = kind === 'break' ? 'triangle' : 'sine';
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

function sendBrowserNotification(title, body) {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (window.Notification.permission !== 'granted') return;
    try {
        new window.Notification(title, {
            body,
            icon: 'favicon.svg',
            tag: 'habit-orbit-pomodoro'
        });
    } catch (_e) {
        // Ignore notification errors in restricted contexts
    }
}

function requestNotificationPermissionIfNeeded() {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (window.Notification.permission === 'default') {
        try {
            const perm = window.Notification.requestPermission();
            if (perm && typeof perm.catch === 'function') {
                perm.catch(() => {});
            }
        } catch (_e) {
            // Ignore synchronous permission errors
        }
    }
}

function clearCompletionAlert() {
    completionAlertPhase = null;
    if (document.title !== DEFAULT_DOCUMENT_TITLE) {
        document.title = DEFAULT_DOCUMENT_TITLE;
    }
}

export function dismissPomodoroAlert() {
    clearCompletionAlert();
    renderPomodoroUI();
}

function getActiveHabit() {
    return focusHabits.find(h => h.id === timerState.habitId) || focusHabits[0] || null;
}

function getRemainingSec() {
    if (timerState.running && timerState.targetEndTs) {
        const nowServerMs = Date.now() + serverOffsetMs;
        return Math.max(0, Math.ceil((timerState.targetEndTs - nowServerMs) / 1000));
    }
    return Math.max(0, timerState.remainingSeconds || 0);
}

function getElapsedInBlockSec() {
    return Math.max(0, timerState.blockDurationSec - getRemainingSec());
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

function getLiveFocusSeconds(habit) {
    if (!habit) return 0;
    const base = habit.today_focus_seconds || 0;
    if (
        timerState.running &&
        timerState.phase === 'focus' &&
        habit.id === timerState.habitId
    ) {
        // Server response already includes live elapsed at server_now_ts; add only local delta since last server sync
        const serverRemainingAtSync = timerState.remainingSeconds || 0;
        const currentRemaining = getRemainingSec();
        const localAdvance = Math.max(0, serverRemainingAtSync - currentRemaining);
        return base + localAdvance;
    }
    return base;
}

function syncDashboardFocusRow(habit) {
    if (!habit) return;
    const unit = habit.limit_unit || 'minutes';
    const targetSec = (habit.target_minutes_per_day || 30) * 60;
    const liveFocusSec = getLiveFocusSeconds(habit);
    const pct = Math.min(100, Math.round((liveFocusSec / targetSec) * 100));
    const palette = COLOR_PALETTES[habit.color] || COLOR_PALETTES.indigo;

    const labelEl = document.querySelector(`[data-focus-goal-label="${habit.id}"]`);
    const pctEl = document.querySelector(`[data-focus-goal-pct="${habit.id}"]`);
    const barEl = document.querySelector(`[data-focus-goal-bar="${habit.id}"]`);

    if (labelEl) {
        labelEl.textContent = `${formatDurationShort(liveFocusSec, unit)} / ${formatDurationShort(targetSec, unit)}`;
        labelEl.className = `font-semibold ${pct >= 100 ? 'text-emerald-500' : 'text-slate-600 dark:text-slate-300'}`;
    }
    if (pctEl) {
        pctEl.textContent = `${pct}%`;
    }
    if (barEl) {
        barEl.style.width = `${pct}%`;
        barEl.className = `h-full ${pct >= 100 ? 'bg-emerald-500' : palette.bg} bar-transition rounded-full`;
    }
}

function applyServerState(data, notifyOnPhaseChange = true) {
    if (!data) return;
    const prevPhase = timerState.phase;
    const prevStatus = timerState.status;

    serverOffsetMs = (data.server_now_ts || Date.now()) - Date.now();
    timerState.habitId = data.habit_id;
    timerState.phase = data.phase || 'focus';
    timerState.status = data.status || 'idle';
    timerState.running = data.status === 'running';
    timerState.targetEndTs = data.target_end_ts || null;
    timerState.remainingSeconds = data.remaining_seconds ?? 1500;
    timerState.blockDurationSec = data.block_duration_seconds ?? 1500;

    if (Array.isArray(data.focus_habits)) {
        const colorById = new Map(focusHabits.map(h => [h.id, h.color]));
        focusHabits = data.focus_habits.map(h => ({
            ...h,
            color: colorById.get(h.id) || 'indigo'
        }));
    }

    if (notifyOnPhaseChange && prevStatus === 'running' && (prevPhase !== timerState.phase || timerState.status === 'idle')) {
        if (timerState.phase === 'break') {
            completionAlertPhase = 'break';
            playChime('focus');
            showToast('Focus block complete! Ready for Break.', 'emerald');
            sendBrowserNotification('Habit Orbit — Focus Complete', 'Focus block complete! Tap Start Break when ready.');
            document.title = '✓ Focus Complete — Habit Orbit';
        } else {
            completionAlertPhase = 'focus';
            playChime('break');
            showToast('Break complete! Ready for Focus.', 'indigo');
            sendBrowserNotification('Habit Orbit — Break Complete', 'Break complete! Tap Start Focus when ready.');
            document.title = '⏰ Break Complete — Habit Orbit';
        }
        if (onSyncCallback) {
            onSyncCallback();
        }
    } else if (timerState.running) {
        clearCompletionAlert();
    }

    renderPomodoroUI();
}

export async function syncPomodoroFromServer() {
    if (isSyncing) return;
    isSyncing = true;
    try {
        const todayKey = toDateKey(getTodayNoon());
        const data = await fetchPomodoroState(todayKey);
        applyServerState(data, true);
    } catch (_e) {
        // Keep current UI if transient offline
    } finally {
        isSyncing = false;
    }
}

export function renderPomodoroUI(rootDoc = document) {
    const container = document.getElementById('pomodoroPlayer');
    if (!container) return;

    const isMini = isMiniViewMode();
    const expandedEl = rootDoc.getElementById('pomodoroExpanded');
    const brandStrip = rootDoc.getElementById('pomodoroBrandStrip');
    const collapsedEl = document.getElementById('pomodoroCollapsed');
    const emptyMiniEl = document.getElementById('pomodoroEmptyMini');
    const openFullBtn = rootDoc.getElementById('pomodoroOpenFullBtn');
    const popoutBtn = rootDoc.getElementById('pomodoroPopoutBtn');
    const minimizeBtn = rootDoc.getElementById('pomodoroMinimizeBtn');

    if (brandStrip) {
        brandStrip.classList.remove('hidden');
        brandStrip.classList.add('flex');
    }

    if (isMini) {
        container.className = 'fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-50 dark:bg-slate-950';
        if (openFullBtn) openFullBtn.classList.remove('hidden');
        if (popoutBtn) popoutBtn.classList.add('hidden');
        if (minimizeBtn) minimizeBtn.classList.add('hidden');
    } else {
        const isFloating = MiniWindowRegistry.isFloating();
        container.className = `fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-4 sm:right-5 z-40 hidden${isFloating ? ' orbit-mini-floating' : ''}`;
        if (openFullBtn) openFullBtn.classList.add('hidden');
        if (popoutBtn) {
            popoutBtn.classList.remove('hidden');
            popoutBtn.title = isFloating ? 'Dock Mini-Window' : 'Float Mini-Window';
            popoutBtn.classList.toggle('text-brand-500', isFloating);
            popoutBtn.classList.toggle('bg-brand-500/10', isFloating);
        }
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
    if (!isMini && MiniWindowRegistry.isFloating()) {
        MiniWindowRegistry.applyPosition();
    }

    const habit = getActiveHabit();
    const showCollapsed = !isMini && timerState.collapsed;
    if (expandedEl && collapsedEl) {
        expandedEl.classList.toggle('hidden', showCollapsed);
        collapsedEl.classList.toggle('hidden', !showCollapsed);
        collapsedEl.classList.toggle('inline-flex', showCollapsed);
    }

    const selectEl = rootDoc.getElementById('pomodoroHabitSelect');
    if (selectEl) {
        const nextOptions = focusHabits.map(h =>
            `<option value="${h.id}" ${h.id === timerState.habitId ? 'selected' : ''}>${escapeHtml(h.emoji)} ${escapeHtml(h.name)}</option>`
        ).join('');
        if (selectEl.innerHTML !== nextOptions) {
            selectEl.innerHTML = nextOptions;
        }
        selectEl.disabled = timerState.running || actionInFlight;
    }

    const remainingSec = getRemainingSec();
    const clockText = formatClock(remainingSec);

    const clockEl = rootDoc.getElementById('pomodoroClock');
    const pillClockEl = document.getElementById('pomodoroPillClock');
    if (clockEl) clockEl.textContent = clockText;
    if (pillClockEl) pillClockEl.textContent = clockText;

    const isBreak = timerState.phase === 'break';
    const isIdleBreak = timerState.status === 'idle' && isBreak;
    const isIdleFocus = timerState.status === 'idle' && !isBreak;
    const isAwaitingFocusAfterBreak = isIdleFocus && completionAlertPhase === 'focus';

    const badgeEl = rootDoc.getElementById('pomodoroPhaseBadge');
    const pillDotEl = document.getElementById('pomodoroPillDot');
    if (badgeEl) {
        if (isIdleBreak) {
            badgeEl.textContent = 'Ready for Break';
        } else if (isAwaitingFocusAfterBreak) {
            badgeEl.textContent = 'Ready for Focus';
        } else {
            badgeEl.textContent = isBreak ? 'Break' : 'Focus';
        }
        badgeEl.className = isBreak
            ? 'text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500'
            : 'text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-brand-500/15 text-brand-500';
    }
    if (pillDotEl) {
        pillDotEl.className = `w-2.5 h-2.5 rounded-full ${isBreak ? 'bg-emerald-500' : 'bg-brand-500'}`;
    }

    const alertBanner = rootDoc.getElementById('pomodoroAlertBanner');
    const alertText = rootDoc.getElementById('pomodoroAlertText');
    const alertActionBtn = rootDoc.getElementById('pomodoroAlertActionBtn');
    if (alertBanner && alertText && alertActionBtn) {
        const showBanner = Boolean(completionAlertPhase) && timerState.status === 'idle';
        alertBanner.classList.toggle('hidden', !showBanner);
        if (showBanner) {
            const alertIsBreak = completionAlertPhase === 'break';
            alertBanner.className = alertIsBreak
                ? 'rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 space-y-2'
                : 'rounded-xl border border-brand-500/30 bg-brand-500/10 px-3 py-2 space-y-2';
            alertText.textContent = alertIsBreak
                ? 'Focus complete! Ready for Break.'
                : 'Break complete! Ready for Focus.';
            alertText.className = alertIsBreak
                ? 'text-xs font-semibold text-emerald-700 dark:text-emerald-300'
                : 'text-xs font-semibold text-brand-700 dark:text-brand-300';
            alertActionBtn.textContent = alertIsBreak ? 'Start Break' : 'Start Focus';
            alertActionBtn.className = alertIsBreak
                ? 'px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold transition'
                : 'px-2.5 py-1 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-[11px] font-semibold transition';
        }
    }

    if (habit) {
        const unit = habit.limit_unit || 'minutes';
        const targetSec = (habit.target_minutes_per_day || 30) * 60;
        const liveFocusSec = getLiveFocusSeconds(habit);
        const pct = Math.min(100, Math.round((liveFocusSec / targetSec) * 100));
        const dailyLabelEl = rootDoc.getElementById('pomodoroDailyLabel');
        const barEl = rootDoc.getElementById('pomodoroProgressBar');
        if (dailyLabelEl) {
            dailyLabelEl.textContent = `${formatDurationShort(liveFocusSec, unit)} / ${formatDurationShort(targetSec, unit)}`;
        }
        if (barEl) {
            barEl.style.width = `${pct}%`;
            barEl.className = `h-full ${pct >= 100 ? 'bg-emerald-500' : 'bg-brand-500'} bar-transition rounded-full`;
        }
        syncDashboardFocusRow(habit);
    }

    const startPauseBtn = rootDoc.getElementById('pomodoroStartPauseBtn');
    if (startPauseBtn) {
        startPauseBtn.disabled = actionInFlight;
        if (timerState.running) {
            startPauseBtn.textContent = 'Pause';
        } else if (timerState.status === 'paused' || (timerState.status !== 'idle' && getElapsedInBlockSec() > 0)) {
            startPauseBtn.textContent = 'Resume';
        } else {
            startPauseBtn.textContent = isBreak ? 'Start Break' : 'Start Focus';
        }
    }

    const soundBtn = rootDoc.getElementById('pomodoroSoundBtn');
    if (soundBtn) {
        soundBtn.classList.toggle('opacity-40', !timerState.soundEnabled);
    }
}

function tick() {
    if (!timerState.running) return;
    const remainingSec = getRemainingSec();
    if (remainingSec <= 0) {
        syncPomodoroFromServer();
    } else {
        renderPomodoroUI();
    }
}

export function updatePomodoroHabits(habits) {
    focusHabits = (habits || []).filter(h => h.habit_type === 'focus_timer');
    renderPomodoroUI();
}

export async function togglePomodoroRun() {
    if (actionInFlight) return;
    const habit = getActiveHabit();
    if (!habit) return;
    const todayKey = toDateKey(getTodayNoon());
    actionInFlight = true;
    renderPomodoroUI();
    try {
        if (timerState.running) {
            const data = await pausePomodoroApi(todayKey);
            applyServerState(data, false);
            if (onSyncCallback) await onSyncCallback();
        } else {
            unlockAudioContext();
            requestNotificationPermissionIfNeeded();
            clearCompletionAlert();
            const data = await startPomodoroApi(habit.id, todayKey, timerState.soundEnabled);
            applyServerState(data, false);
        }
    } catch (error) {
        showToast(error.message || 'Failed to update timer', 'amber');
    } finally {
        actionInFlight = false;
        renderPomodoroUI();
    }
}

export async function resetPomodoro() {
    if (actionInFlight) return;
    const habit = getActiveHabit();
    const todayKey = toDateKey(getTodayNoon());
    actionInFlight = true;
    renderPomodoroUI();
    try {
        clearCompletionAlert();
        const data = await resetPomodoroApi(
            habit ? habit.id : null,
            todayKey,
            timerState.soundEnabled
        );
        applyServerState(data, false);
        if (onSyncCallback) await onSyncCallback();
    } catch (error) {
        showToast(error.message || 'Failed to reset timer', 'amber');
    } finally {
        actionInFlight = false;
        renderPomodoroUI();
    }
}

export async function selectPomodoroHabit(habitId) {
    if (timerState.running || actionInFlight) return;
    const todayKey = toDateKey(getTodayNoon());
    actionInFlight = true;
    renderPomodoroUI();
    try {
        clearCompletionAlert();
        const data = await resetPomodoroApi(Number(habitId), todayKey, timerState.soundEnabled);
        applyServerState(data, false);
    } catch (error) {
        showToast(error.message || 'Failed to select focus habit', 'amber');
    } finally {
        actionInFlight = false;
        renderPomodoroUI();
    }
}

export function togglePomodoroCollapse() {
    timerState.collapsed = !timerState.collapsed;
    saveUiPrefs();
    renderPomodoroUI();
}

export function togglePomodoroSound() {
    timerState.soundEnabled = !timerState.soundEnabled;
    saveUiPrefs();
    renderPomodoroUI();
}

export function openPomodoroPopout() {
    if (isMiniViewMode()) return;
    const nextFloating = !MiniWindowRegistry.isFloating();
    if (nextFloating && timerState.collapsed) {
        timerState.collapsed = false;
        saveUiPrefs();
    }
    MiniWindowRegistry.setFloatingMode(nextFloating);
    renderPomodoroUI();
}

MiniWindowRegistry.registerAdapter('focus_timer', {
    renderHeaderMeta(_container, _ctx) {
        const badgeEl = document.getElementById('pomodoroPhaseBadge');
        return badgeEl ? badgeEl.textContent : '';
    },
    renderBody(_container, _ctx) {
        renderPomodoroUI();
    },
    renderActions(_container, _ctx) {
        const startPauseBtn = document.getElementById('pomodoroStartPauseBtn');
        return startPauseBtn ? startPauseBtn.textContent : '';
    }
});

export function initPomodoro(onSync) {
    onSyncCallback = onSync;
    loadUiPrefs();
    const container = document.getElementById('pomodoroPlayer');
    if (container && !isMiniViewMode()) {
        MiniWindowRegistry.attach(container, 'focus_timer', () => {
            renderPomodoroUI();
        });
    }
    if (!tickIntervalId) {
        tickIntervalId = setInterval(tick, 1000);
    }
    if (!pollIntervalId) {
        pollIntervalId = setInterval(() => {
            if (document.visibilityState === 'visible') {
                syncPomodoroFromServer();
            }
        }, POLL_INTERVAL_MS);
    }
    if (!lifecycleBound) {
        lifecycleBound = true;
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                syncPomodoroFromServer();
            }
        });
        window.addEventListener('pageshow', () => syncPomodoroFromServer());
        window.addEventListener('focus', () => syncPomodoroFromServer());
    }
    syncPomodoroFromServer();
}
