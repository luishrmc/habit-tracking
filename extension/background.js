const API_BASE = 'http://127.0.0.1:8000';
const SYNC_ALARM_NAME = 'orbit-usage-sync';
const IDLE_SECONDS = 60;

function toLocalDateKey(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function normalizeHost(raw) {
    let host = String(raw || '').trim().toLowerCase();
    if (host.startsWith('www.')) host = host.slice(4);
    return host;
}

function extractHostname(url) {
    if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) {
        return null;
    }
    try {
        return normalizeHost(new URL(url).hostname);
    } catch (_e) {
        return null;
    }
}

function isTrackedHost(hostname, trackedHabits) {
    if (!hostname || !Array.isArray(trackedHabits)) return false;
    return trackedHabits.some(habit =>
        (habit.tracked_domains || []).some(pat => {
            const p = normalizeHost(pat);
            return p && (hostname === p || hostname.endsWith(`.${p}`));
        })
    );
}

async function getState() {
    const data = await chrome.storage.local.get([
        'activeSession',
        'pendingDeltas',
        'trackedHabits',
        'isIdle',
        'lastSyncAt',
        'lastError'
    ]);
    return {
        activeSession: data.activeSession || null,
        pendingDeltas: data.pendingDeltas || {},
        trackedHabits: data.trackedHabits || [],
        isIdle: Boolean(data.isIdle),
        lastSyncAt: data.lastSyncAt || null,
        lastError: data.lastError || null
    };
}

async function checkpoint(pauseSession = false) {
    const state = await getState();
    const session = state.activeSession;
    if (!session || !session.domain || !session.startedAt) {
        if (pauseSession) {
            await chrome.storage.local.set({ activeSession: null });
        }
        return state;
    }

    const nowMs = Date.now();
    const elapsedSeconds = Math.floor((nowMs - session.startedAt) / 1000);
    const pendingDeltas = { ...state.pendingDeltas };

    if (elapsedSeconds > 0) {
        const dateKey = toLocalDateKey(new Date(nowMs));
        const deltaKey = `${dateKey}|${session.domain}`;
        pendingDeltas[deltaKey] = (pendingDeltas[deltaKey] || 0) + elapsedSeconds;
    }

    const nextSession = pauseSession
        ? null
        : { domain: session.domain, startedAt: elapsedSeconds > 0 ? nowMs : session.startedAt };

    await chrome.storage.local.set({
        pendingDeltas,
        activeSession: nextSession
    });
    return { ...state, pendingDeltas, activeSession: nextSession };
}

async function evaluateActiveTab() {
    const state = await getState();
    if (state.isIdle) {
        await checkpoint(true);
        return;
    }

    try {
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        if (!tab || !tab.url) {
            await checkpoint(true);
            return;
        }
        const win = await chrome.windows.get(tab.windowId);
        if (!win || !win.focused) {
            await checkpoint(true);
            return;
        }
        const hostname = extractHostname(tab.url);
        if (!isTrackedHost(hostname, state.trackedHabits)) {
            await checkpoint(true);
            return;
        }
        if (state.activeSession && state.activeSession.domain === hostname) {
            return;
        }
        await checkpoint(true);
        await chrome.storage.local.set({
            activeSession: { domain: hostname, startedAt: Date.now() }
        });
    } catch (_e) {
        await checkpoint(true);
    }
}

async function fetchTrackedHabitsFromApi() {
    const today = toLocalDateKey();
    const resp = await fetch(`${API_BASE}/api/usage/tracked-domains?today=${encodeURIComponent(today)}`);
    if (!resp.ok) {
        throw new Error(`Tracked domains fetch failed (${resp.status})`);
    }
    const habits = await resp.json();
    await chrome.storage.local.set({ trackedHabits: habits, lastError: null });
    return habits;
}

async function syncWithBackend() {
    const state = await checkpoint(false);
    const entries = Object.entries(state.pendingDeltas)
        .filter(([, secs]) => secs > 0)
        .map(([key, delta_seconds]) => {
            const [date, domain] = key.split('|');
            return { date, domain, delta_seconds };
        });

    try {
        if (entries.length > 0) {
            const resp = await fetch(`${API_BASE}/api/usage/sync`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ today: toLocalDateKey(), entries })
            });
            if (!resp.ok) {
                throw new Error(`Usage sync failed (${resp.status})`);
            }
            await chrome.storage.local.set({ pendingDeltas: {} });
        }
        await fetchTrackedHabitsFromApi();
        const pomoResp = await fetch(`${API_BASE}/api/pomodoro/state?today=${encodeURIComponent(toLocalDateKey())}`);
        if (pomoResp.ok) {
            const pomoData = await pomoResp.json();
            const { lastPomodoroStatus = null, lastPomodoroPhase = null } = await chrome.storage.local.get([
                'lastPomodoroStatus',
                'lastPomodoroPhase'
            ]);
            if (lastPomodoroStatus === 'running' && pomoData.status === 'idle') {
                const completedFocus = lastPomodoroPhase === 'focus' || pomoData.phase === 'break';
                const message = completedFocus
                    ? 'Focus complete! Ready for Break.'
                    : 'Break complete! Ready for Focus.';
                chrome.notifications.create(`orbit-pomo-${Date.now()}`, {
                    type: 'basic',
                    iconUrl: 'icons/icon128.png',
                    title: 'Habit Orbit',
                    message
                });
            }
            await chrome.storage.local.set({
                lastPomodoroStatus: pomoData.status || null,
                lastPomodoroPhase: pomoData.phase || null
            });
        }
        await chrome.storage.local.set({
            lastSyncAt: new Date().toISOString(),
            lastError: null
        });
        await evaluateActiveTab();
    } catch (err) {
        await chrome.storage.local.set({
            lastError: err && err.message ? err.message : 'Orbit backend unreachable'
        });
    }
}

function ensureAlarm() {
    chrome.alarms.get(SYNC_ALARM_NAME, alarm => {
        if (!alarm) {
            chrome.alarms.create(SYNC_ALARM_NAME, {
                delayInMinutes: 0.5,
                periodInMinutes: 0.5
            });
        }
    });
}

chrome.runtime.onInstalled.addListener(() => {
    chrome.idle.setDetectionInterval(IDLE_SECONDS);
    ensureAlarm();
    syncWithBackend();
});

chrome.runtime.onStartup.addListener(() => {
    chrome.idle.setDetectionInterval(IDLE_SECONDS);
    ensureAlarm();
    syncWithBackend();
});

chrome.alarms.onAlarm.addListener(alarm => {
    if (alarm.name === SYNC_ALARM_NAME) {
        syncWithBackend();
    }
});

chrome.tabs.onActivated.addListener(() => {
    evaluateActiveTab();
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
    if (tab.active && (changeInfo.url || changeInfo.status === 'complete')) {
        evaluateActiveTab();
    }
});

chrome.windows.onFocusChanged.addListener(windowId => {
    if (windowId === chrome.windows.WINDOW_ID_NONE) {
        checkpoint(true);
    } else {
        evaluateActiveTab();
    }
});

chrome.idle.onStateChanged.addListener(async newState => {
    if (newState === 'idle' || newState === 'locked') {
        await chrome.storage.local.set({ isIdle: true });
        await checkpoint(true);
    } else if (newState === 'active') {
        await chrome.storage.local.set({ isIdle: false });
        await evaluateActiveTab();
    }
});

async function openOrFocusCompanionWindow() {
    const widgetUrl = chrome.runtime.getURL('widget.html');
    const existingTabs = await chrome.tabs.query({ url: widgetUrl });
    if (existingTabs.length > 0) {
        const tab = existingTabs[0];
        if (typeof tab.windowId === 'number') {
            await chrome.windows.update(tab.windowId, { focused: true });
        }
        if (typeof tab.id === 'number') {
            await chrome.tabs.update(tab.id, { active: true });
        }
        return { ok: true, windowId: tab.windowId };
    }
    const created = await chrome.windows.create({
        url: widgetUrl,
        type: 'popup',
        width: 360,
        height: 520
    });
    return { ok: true, windowId: created ? created.id : null };
}

async function openOrFocusDashboardTab() {
    const existingTabs = await chrome.tabs.query({
        url: [
            'http://habit-orbit.localhost:8000/*',
            'http://127.0.0.1:8000/*',
            'http://localhost:8000/*'
        ]
    });
    if (existingTabs.length > 0) {
        const tab = existingTabs[0];
        if (typeof tab.windowId === 'number') {
            await chrome.windows.update(tab.windowId, { focused: true });
        }
        if (typeof tab.id === 'number') {
            await chrome.tabs.update(tab.id, { active: true });
        }
        return { ok: true, tabId: tab.id, windowId: tab.windowId };
    }
    const created = await chrome.tabs.create({ url: 'http://habit-orbit.localhost:8000/' });
    return { ok: true, tabId: created ? created.id : null, windowId: created ? created.windowId : null };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'SYNC_NOW') {
        syncWithBackend().then(() => sendResponse({ ok: true }));
        return true;
    }
    if (
        msg &&
        (msg.type === 'OPEN_COMPANION_WINDOW' ||
            msg.type === 'OPEN_MINI_POPUP' ||
            msg.type === 'ORBIT_OPEN_MINI_POPUP')
    ) {
        openOrFocusCompanionWindow()
            .then(res => sendResponse(res))
            .catch(err => sendResponse({
                ok: false,
                error: err && err.message ? err.message : 'Failed to open companion window'
            }));
        return true;
    }
    if (msg && msg.type === 'OPEN_ORBIT_DASHBOARD') {
        openOrFocusDashboardTab()
            .then(res => sendResponse(res))
            .catch(err => sendResponse({
                ok: false,
                error: err && err.message ? err.message : 'Failed to open dashboard tab'
            }));
        return true;
    }
    return false;
});
