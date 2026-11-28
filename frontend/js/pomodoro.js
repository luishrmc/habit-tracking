import {
    fetchPomodoroState,
    pausePomodoroApi,
    resetPomodoroApi,
    startPomodoroApi
} from './api.js';
import { COLOR_PALETTES } from './config.js';
import { getTodayNoon, toDateKey } from './dates.js';
import { bindCustomSelectDocument } from './ui/select.js';
import { escapeHtml, showToast } from './ui/toast.js';

const STORAGE_KEY = 'orbit_pomodoro_v1';
const POLL_INTERVAL_MS = 3000;
const DOCKED_EXPANDED_CLASS =
    'w-72 sm:w-80 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-2xl p-4 space-y-3';
const PIP_EXPANDED_CLASS =
    'w-full h-full bg-white dark:bg-slate-900 p-4 space-y-3 flex flex-col justify-between';

export function isMiniViewMode() {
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
let activePipWindow = null;
let isSyncing = false;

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

function isPipOpen() {
    return Boolean(activePipWindow && !activePipWindow.closed);
}

function getActiveRootDoc() {
    return isPipOpen() ? activePipWindow.document : document;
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

    if (notifyOnPhaseChange && prevStatus === 'running' && prevPhase !== timerState.phase) {
        playChime();
        if (timerState.phase === 'break') {
            showToast('Focus block complete! Break started.', 'emerald');
        } else {
            showToast('Break complete! Ready for next focus block.', 'indigo');
        }
        if (onSyncCallback) {
            onSyncCallback();
        }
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

export function renderPomodoroUI(rootDoc = getActiveRootDoc()) {
    const container = document.getElementById('pomodoroPlayer');
    if (!container) return;

    const isMini = isMiniViewMode();
    const isPip = isPipOpen() && rootDoc === activePipWindow.document;
    const expandedEl = rootDoc.getElementById('pomodoroExpanded');
    const brandStrip = rootDoc.getElementById('pomodoroBrandStrip');
    const collapsedEl = document.getElementById('pomodoroCollapsed');
    const emptyMiniEl = document.getElementById('pomodoroEmptyMini');
    const openFullBtn = rootDoc.getElementById('pomodoroOpenFullBtn');
    const popoutBtn = rootDoc.getElementById('pomodoroPopoutBtn');
    const minimizeBtn = rootDoc.getElementById('pomodoroMinimizeBtn');

    if (brandStrip) {
        const showBrand = isMini || isPip;
        brandStrip.classList.toggle('hidden', !showBrand);
        brandStrip.classList.toggle('flex', showBrand);
    }

    if (isMini) {
        container.className = 'fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-50 dark:bg-slate-950';
        if (openFullBtn) openFullBtn.classList.remove('hidden');
        if (popoutBtn) popoutBtn.classList.add('hidden');
        if (minimizeBtn) minimizeBtn.classList.add('hidden');
    } else if (isPip) {
        container.classList.add('hidden');
        if (openFullBtn) openFullBtn.classList.add('hidden');
        if (popoutBtn) popoutBtn.classList.add('hidden');
        if (minimizeBtn) minimizeBtn.classList.add('hidden');
    } else {
        container.className = 'fixed bottom-5 right-5 z-40 hidden';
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
    if (!isPip) {
        container.classList.remove('hidden');
    }

    const habit = getActiveHabit();
    const showCollapsed = !isMini && !isPip && timerState.collapsed;
    if (expandedEl && collapsedEl && !isPip) {
        expandedEl.classList.toggle('hidden', showCollapsed);
        collapsedEl.classList.toggle('hidden', !showCollapsed);
        collapsedEl.classList.toggle('inline-flex', showCollapsed);
    } else if (expandedEl && isPip) {
        expandedEl.classList.remove('hidden');
    }

    const selectEl = rootDoc.getElementById('pomodoroHabitSelect');
    if (selectEl) {
        const nextOptions = focusHabits.map(h =>
            `<option value="${h.id}" ${h.id === timerState.habitId ? 'selected' : ''}>${escapeHtml(h.emoji)} ${escapeHtml(h.name)}</option>`
        ).join('');
        if (selectEl.innerHTML !== nextOptions) {
            selectEl.innerHTML = nextOptions;
        }
        selectEl.disabled = timerState.running;
    }

    const remainingSec = getRemainingSec();
    const clockText = formatClock(remainingSec);

    const clockEl = rootDoc.getElementById('pomodoroClock');
    const pillClockEl = document.getElementById('pomodoroPillClock');
    if (clockEl) clockEl.textContent = clockText;
    if (pillClockEl) pillClockEl.textContent = clockText;

    const isBreak = timerState.phase === 'break';
    const badgeEl = rootDoc.getElementById('pomodoroPhaseBadge');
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
        startPauseBtn.textContent = timerState.running
            ? 'Pause'
            : (timerState.status === 'paused' || getElapsedInBlockSec() > 0 ? 'Resume' : 'Start');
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
    const habit = getActiveHabit();
    if (!habit) return;
    const todayKey = toDateKey(getTodayNoon());
    try {
        if (timerState.running) {
            const data = await pausePomodoroApi(todayKey);
            applyServerState(data, false);
            if (onSyncCallback) await onSyncCallback();
        } else {
            const data = await startPomodoroApi(habit.id, todayKey, timerState.soundEnabled);
            applyServerState(data, false);
        }
    } catch (error) {
        showToast(error.message || 'Failed to update timer', 'amber');
    }
}

export async function resetPomodoro() {
    const habit = getActiveHabit();
    const todayKey = toDateKey(getTodayNoon());
    try {
        const data = await resetPomodoroApi(
            habit ? habit.id : null,
            todayKey,
            timerState.soundEnabled
        );
        applyServerState(data, false);
        if (onSyncCallback) await onSyncCallback();
    } catch (error) {
        showToast(error.message || 'Failed to reset timer', 'amber');
    }
}

export async function selectPomodoroHabit(habitId) {
    if (timerState.running) return;
    const todayKey = toDateKey(getTodayNoon());
    try {
        const data = await resetPomodoroApi(Number(habitId), todayKey, timerState.soundEnabled);
        applyServerState(data, false);
    } catch (error) {
        showToast(error.message || 'Failed to select focus habit', 'amber');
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

function cloneDocumentStyles(targetDoc) {
    targetDoc.title = 'Habit Orbit — Focus Timer';
    targetDoc.documentElement.className = `${document.documentElement.className} orbit-pip`.trim();
    document.querySelectorAll('link[rel="stylesheet"], style').forEach(node => {
        targetDoc.head.appendChild(node.cloneNode(true));
    });
    document.querySelectorAll('script').forEach(node => {
        if (node.src && node.src.includes('tailwindcss')) {
            const s = targetDoc.createElement('script');
            s.src = node.src;
            targetDoc.head.appendChild(s);
        } else if (!node.src && node.textContent.includes('tailwind.config')) {
            const s = targetDoc.createElement('script');
            s.textContent = node.textContent;
            targetDoc.head.appendChild(s);
        }
    });
}

function bindPipDocumentEvents(pipDoc) {
    pipDoc.addEventListener('click', event => {
        const target = event.target.closest('[data-action]');
        if (!target) return;
        const action = target.dataset.action;
        if (action === 'toggle-pomodoro-run') {
            togglePomodoroRun();
        } else if (action === 'reset-pomodoro') {
            resetPomodoro();
        } else if (action === 'toggle-pomodoro-sound') {
            togglePomodoroSound();
        } else if (action === 'open-full-dashboard') {
            window.focus();
        }
    });
    bindCustomSelectDocument(pipDoc);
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
                width: 300,
                height: 256,
                disallowReturnToOpener: true
            });
            activePipWindow = pipWin;
            cloneDocumentStyles(pipWin.document);
            pipWin.document.body.className =
                'orbit-pip m-0 p-0 w-full h-full overflow-hidden bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-sans';
            expandedEl.className = PIP_EXPANDED_CLASS;
            pipWin.document.body.appendChild(expandedEl);
            bindPipDocumentEvents(pipWin.document);
            renderPomodoroUI(pipWin.document);

            pipWin.addEventListener('pagehide', () => {
                expandedEl.className = DOCKED_EXPANDED_CLASS;
                playerEl.prepend(expandedEl);
                activePipWindow = null;
                renderPomodoroUI(document);
            });
            return;
        } catch (_e) {
            // Fallback to standalone ?view=mini window below
        }
    }

    window.open('/?view=mini', 'orbit-pomodoro', 'width=320,height=280');
}

export function initPomodoro(onSync) {
    onSyncCallback = onSync;
    loadUiPrefs();
    if (!tickIntervalId) {
        tickIntervalId = setInterval(tick, 1000);
    }
    if (!pollIntervalId) {
        pollIntervalId = setInterval(() => {
            if (document.visibilityState === 'visible' || isPipOpen()) {
                syncPomodoroFromServer();
            }
        }, POLL_INTERVAL_MS);
    }
    syncPomodoroFromServer();
}
