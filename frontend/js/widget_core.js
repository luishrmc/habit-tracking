const MINI_WINDOW_STORAGE_KEY = 'orbit_mini_window_v1';
const VIEWPORT_MARGIN_PX = 8;

const adapters = new Map();

let dragState = {
    floating: false,
    x: null,
    y: null
};

let boundContainer = null;
let activeType = 'focus_timer';
let stateChangeListener = null;
let resizeBound = false;

export function toLocalDateKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export function formatClock(totalSeconds) {
    const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationShort(totalSeconds) {
    const safe = Math.max(0, Math.round(Number(totalSeconds) || 0));
    if (safe < 60) return `${safe}s`;
    const mins = Math.floor(safe / 60);
    if (mins < 60) return `${mins}m`;
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

export function formatUsagePair(spentSeconds, limitMinutes, limitUnit = 'minutes') {
    const safeSec = Math.max(0, Number(spentSeconds) || 0);
    const capMin = Math.max(1, Number(limitMinutes) || 1);
    if (limitUnit === 'hours') {
        const spentHours = +(safeSec / 3600).toFixed(1);
        const capHours = +(capMin / 60).toFixed(1);
        return `${spentHours}h / ${capHours}h`;
    }
    const spentMin = Math.round(safeSec / 60);
    return `${spentMin}m / ${capMin}m`;
}

export function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function playOrbitChime(kind = 'focus', enabled = true) {
    if (!enabled || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const notes = kind === 'break' ? [587.33, 440.0] : [523.25, 659.25, 783.99];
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
        // Ignore audio autoplay restrictions
    }
}

export function getRemainingSec(pomodoroState, nowMs = Date.now(), serverOffsetMs = 0) {
    if (!pomodoroState) return 25 * 60;
    if (pomodoroState.status === 'running' && pomodoroState.target_end_ts) {
        const serverNowSec = (nowMs + serverOffsetMs) / 1000;
        return Math.max(0, Math.ceil(pomodoroState.target_end_ts - serverNowSec));
    }
    return Math.max(0, Math.floor(Number(pomodoroState.remaining_seconds) || 0));
}

export function getLiveFocusSeconds(habit, pomodoroState, nowMs = Date.now(), serverOffsetMs = 0) {
    if (!habit) return 0;
    const baseSec = Math.max(0, Number(habit.today_focus_seconds) || 0);
    if (
        !pomodoroState ||
        pomodoroState.status !== 'running' ||
        pomodoroState.phase !== 'focus' ||
        Number(pomodoroState.habit_id) !== Number(habit.id)
    ) {
        return baseSec;
    }
    const blockSec = Math.max(60, Number(pomodoroState.block_duration_seconds) || 25 * 60);
    const remSec = getRemainingSec(pomodoroState, nowMs, serverOffsetMs);
    const elapsedSec = Math.max(0, blockSec - remSec);
    return baseSec + elapsedSec;
}

export function createOrbitWidgetClient(apiBase = '') {
    const base = apiBase.replace(/\/$/, '');

    async function requestJson(path, options = {}) {
        const res = await fetch(`${base}${path}`, {
            headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
            ...options
        });
        if (!res.ok) {
            let msg = `HTTP ${res.status}`;
            try {
                const body = await res.json();
                if (body && body.detail) msg = body.detail;
            } catch (_e) {
                // Keep HTTP status fallback
            }
            throw new Error(msg);
        }
        return res.json();
    }

    return {
        fetchHabits(todayKey = toLocalDateKey()) {
            return requestJson(`/api/habits?today=${encodeURIComponent(todayKey)}`);
        },
        fetchPomodoroState(todayKey = toLocalDateKey()) {
            return requestJson(`/api/pomodoro/state?today=${encodeURIComponent(todayKey)}`);
        },
        postPomodoroAction(action, payload = {}) {
            return requestJson(`/api/pomodoro/${action}`, {
                method: 'POST',
                body: JSON.stringify(payload)
            });
        }
    };
}

function loadDragState() {
    try {
        const raw = localStorage.getItem(MINI_WINDOW_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
            if (typeof parsed.floating === 'boolean') dragState.floating = parsed.floating;
            if (typeof parsed.x === 'number' && Number.isFinite(parsed.x)) dragState.x = parsed.x;
            if (typeof parsed.y === 'number' && Number.isFinite(parsed.y)) dragState.y = parsed.y;
        }
    } catch (_e) {
        // Ignore malformed localStorage
    }
}

function saveDragState() {
    try {
        localStorage.setItem(MINI_WINDOW_STORAGE_KEY, JSON.stringify(dragState));
    } catch (_e) {
        // Ignore storage quota errors
    }
}

function clampToViewport(x, y, containerEl) {
    const rect = containerEl.getBoundingClientRect();
    const width = rect.width || 320;
    const height = rect.height || 260;
    const maxX = Math.max(VIEWPORT_MARGIN_PX, window.innerWidth - width - VIEWPORT_MARGIN_PX);
    const maxY = Math.max(VIEWPORT_MARGIN_PX, window.innerHeight - height - VIEWPORT_MARGIN_PX);
    return {
        x: Math.min(Math.max(VIEWPORT_MARGIN_PX, Math.round(x)), maxX),
        y: Math.min(Math.max(VIEWPORT_MARGIN_PX, Math.round(y)), maxY)
    };
}

function applyFloatingLayout() {
    if (!boundContainer) return;
    if (!dragState.floating) {
        boundContainer.classList.remove('orbit-mini-floating');
        boundContainer.style.left = '';
        boundContainer.style.top = '';
        return;
    }

    boundContainer.classList.add('orbit-mini-floating');
    const rect = boundContainer.getBoundingClientRect();
    const fallbackX = window.innerWidth - (rect.width || 320) - 24;
    const fallbackY = window.innerHeight - (rect.height || 260) - 24;
    const rawX = typeof dragState.x === 'number' ? dragState.x : fallbackX;
    const rawY = typeof dragState.y === 'number' ? dragState.y : fallbackY;
    const clamped = clampToViewport(rawX, rawY, boundContainer);

    dragState.x = clamped.x;
    dragState.y = clamped.y;
    boundContainer.style.left = `${clamped.x}px`;
    boundContainer.style.top = `${clamped.y}px`;
}

function notifyDragChange() {
    if (typeof stateChangeListener === 'function') {
        stateChangeListener({ ...dragState, type: activeType });
    }
}

function bindDragEvents(containerEl) {
    if (!containerEl || containerEl.dataset.miniWindowBound === 'true') return;
    containerEl.dataset.miniWindowBound = 'true';

    let dragSession = null;

    containerEl.addEventListener('pointerdown', event => {
        const handle = event.target.closest('[data-drag-handle="mini-window"]');
        if (!handle || !containerEl.contains(handle)) return;
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        if (event.target.closest('button, a, select, input, [data-action]')) return;

        const rect = containerEl.getBoundingClientRect();
        dragSession = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            origLeft: rect.left,
            origTop: rect.top,
            moved: false
        };

        try {
            handle.setPointerCapture(event.pointerId);
        } catch (_e) {
            // Ignore pointer capture errors
        }
    });

    containerEl.addEventListener('pointermove', event => {
        if (!dragSession || event.pointerId !== dragSession.pointerId) return;
        const dx = event.clientX - dragSession.startX;
        const dy = event.clientY - dragSession.startY;

        if (!dragSession.moved) {
            if (Math.hypot(dx, dy) < 4) return;
            dragSession.moved = true;
            if (!dragState.floating) {
                dragState.floating = true;
                containerEl.classList.add('orbit-mini-floating');
            }
            containerEl.classList.add('orbit-mini-dragging');
        }

        const clamped = clampToViewport(dragSession.origLeft + dx, dragSession.origTop + dy, containerEl);
        dragState.x = clamped.x;
        dragState.y = clamped.y;
        containerEl.style.left = `${clamped.x}px`;
        containerEl.style.top = `${clamped.y}px`;
    });

    const endDrag = event => {
        if (!dragSession || event.pointerId !== dragSession.pointerId) return;
        const wasMoved = dragSession.moved;
        dragSession = null;
        containerEl.classList.remove('orbit-mini-dragging');
        if (wasMoved) {
            saveDragState();
            notifyDragChange();
        }
    };

    containerEl.addEventListener('pointerup', endDrag);
    containerEl.addEventListener('pointercancel', endDrag);
}

export const MiniWindowRegistry = {
    registerAdapter(type, adapter) {
        if (!type || !adapter || typeof adapter !== 'object') {
            throw new Error('MiniWindowRegistry.registerAdapter requires a type and adapter object');
        }
        adapters.set(type, {
            id: adapter.id || type,
            title: adapter.title || type,
            renderHeaderMeta: adapter.renderHeaderMeta || (() => {}),
            renderBody: adapter.renderBody || (() => {}),
            renderActions: adapter.renderActions || (() => {})
        });
    },

    getAdapter(type) {
        return adapters.get(type) || null;
    },

    getAdapters() {
        return Array.from(adapters.values());
    },

    setActiveType(type) {
        if (adapters.has(type)) {
            activeType = type;
        }
    },

    getActiveType() {
        return activeType;
    },

    renderAll(container, context = {}) {
        if (!container) return;
        const list = this.getAdapters();
        list.forEach(adapter => {
            let card = container.querySelector(`[data-adapter-id="${adapter.id}"]`);
            if (!card) {
                card = document.createElement('section');
                card.className = 'orbit-widget-card';
                card.dataset.adapterId = adapter.id;
                card.innerHTML = `
                    <div class="orbit-widget-card-head">
                        <span class="orbit-widget-title">${escapeHtml(adapter.title)}</span>
                        <div data-adapter-slot="header-meta"></div>
                    </div>
                    <div data-adapter-slot="body"></div>
                    <div data-adapter-slot="actions"></div>
                `;
                container.appendChild(card);
            }
            const metaEl = card.querySelector('[data-adapter-slot="header-meta"]');
            const bodyEl = card.querySelector('[data-adapter-slot="body"]');
            const actionsEl = card.querySelector('[data-adapter-slot="actions"]');
            adapter.renderHeaderMeta(metaEl, context);
            adapter.renderBody(bodyEl, context);
            adapter.renderActions(actionsEl, context);
        });
    },

    renderActive(container, context = {}) {
        const adapter = this.getAdapter(activeType);
        if (!adapter || !container) return;
        adapter.renderHeaderMeta(container, context);
        adapter.renderBody(container, context);
        adapter.renderActions(container, context);
    },

    attach(containerEl, type = 'focus_timer', onStateChange = null) {
        loadDragState();
        boundContainer = containerEl;
        activeType = type;
        stateChangeListener = onStateChange;
        bindDragEvents(containerEl);

        if (!resizeBound) {
            resizeBound = true;
            window.addEventListener('resize', () => {
                if (dragState.floating && boundContainer) {
                    applyFloatingLayout();
                    saveDragState();
                }
            });
        }
        applyFloatingLayout();
    },

    isFloating() {
        return dragState.floating;
    },

    setFloatingMode(enabled) {
        dragState.floating = Boolean(enabled);
        applyFloatingLayout();
        saveDragState();
        notifyDragChange();
    },

    resetPosition() {
        dragState.x = null;
        dragState.y = null;
        applyFloatingLayout();
        saveDragState();
        notifyDragChange();
    },

    getState() {
        return { ...dragState, type: activeType };
    }
};

function getPrimaryActionLabel(pomodoroState) {
    if (!pomodoroState) return 'Start';
    if (pomodoroState.status === 'running') return 'Pause';
    if (pomodoroState.status === 'paused') return 'Resume';
    return pomodoroState.phase === 'break' ? 'Start Break' : 'Start Focus';
}

export function registerDefaultWidgetAdapters(registry = MiniWindowRegistry) {
    registry.registerAdapter('focus_timer', {
        id: 'focus_timer',
        title: 'Focus Timer',
        renderHeaderMeta(el, ctx) {
            if (!el) return;
            const pomo = ctx.pomodoroState || {};
            const phase = pomo.phase === 'break' ? 'break' : 'focus';
            const label = pomo.status === 'paused'
                ? `${phase === 'break' ? 'Break' : 'Focus'} • Paused`
                : phase === 'break' ? 'Break' : 'Focus';

            let pill = el.querySelector('[data-role="phase-pill"]');
            if (!pill) {
                el.innerHTML = `<span class="orbit-widget-pill" data-role="phase-pill"></span>`;
                pill = el.querySelector('[data-role="phase-pill"]');
            }
            pill.dataset.phase = phase;
            if (pill.textContent !== label) {
                pill.textContent = label;
            }
        },

        renderBody(el, ctx) {
            if (!el) return;
            const habits = Array.isArray(ctx.habits) ? ctx.habits : [];
            const focusHabits = habits.filter(h => h.habit_type === 'focus_timer');
            const pomo = ctx.pomodoroState || {};

            if (focusHabits.length === 0) {
                if (el.dataset.empty !== 'true') {
                    el.dataset.empty = 'true';
                    el.innerHTML = `<p style="font-size:0.75rem;color:var(--orbit-muted);margin:0;">No Focus Timer habits configured yet.</p>`;
                }
                return;
            }

            if (el.dataset.empty === 'true' || !el.querySelector('[data-widget-role="focus-habit-select"]')) {
                el.dataset.empty = 'false';
                el.innerHTML = `
                    <div style="display:flex;flex-direction:column;gap:0.55rem;">
                        <select class="orbit-select" data-widget-role="focus-habit-select" aria-label="Select Focus Habit" style="width:100%;padding:0.45rem 0.65rem;border-radius:0.625rem;background:var(--orbit-surface);color:var(--orbit-text);border:1px solid var(--orbit-border);font-size:0.75rem;font-weight:600;"></select>
                        <div style="display:flex;align-items:baseline;justify-content:space-between;">
                            <div class="orbit-widget-clock" data-widget-role="focus-clock">25:00</div>
                            <span data-widget-role="focus-daily-label" style="font-size:0.75rem;color:var(--orbit-muted);font-weight:500;">0m / 30m</span>
                        </div>
                        <div class="orbit-widget-progress">
                            <div class="orbit-widget-progress-fill" data-widget-role="focus-progress-bar" style="width:0%;"></div>
                        </div>
                    </div>
                `;
            }

            const select = el.querySelector('[data-widget-role="focus-habit-select"]');
            const selectedId = Number(pomo.habit_id || ctx.selectedHabitId || focusHabits[0].id);
            const activeHabit = focusHabits.find(h => Number(h.id) === selectedId) || focusHabits[0];
            const optionsKey = focusHabits.map(h => `${h.id}:${h.emoji}:${h.name}`).join('|');

            if (select.dataset.optionsKey !== optionsKey) {
                select.dataset.optionsKey = optionsKey;
                select.innerHTML = focusHabits
                    .map(h => `<option value="${h.id}">${escapeHtml(h.emoji || '⏱️')} ${escapeHtml(h.name)}</option>`)
                    .join('');
            }
            if (Number(select.value) !== Number(activeHabit.id)) {
                select.value = String(activeHabit.id);
            }
            select.disabled = pomo.status === 'running';

            const nowMs = ctx.nowMs || Date.now();
            const offsetMs = ctx.serverOffsetMs || 0;
            const remaining = getRemainingSec(pomo, nowMs, offsetMs);
            const liveFocusSec = getLiveFocusSeconds(activeHabit, pomo, nowMs, offsetMs);
            const targetMin = Math.max(1, Number(activeHabit.target_minutes_per_day) || 30);
            const targetSec = targetMin * 60;
            const pct = Math.min(100, Math.round((liveFocusSec / targetSec) * 100));

            const clockEl = el.querySelector('[data-widget-role="focus-clock"]');
            const dailyEl = el.querySelector('[data-widget-role="focus-daily-label"]');
            const barEl = el.querySelector('[data-widget-role="focus-progress-bar"]');

            const nextClock = formatClock(remaining);
            if (clockEl.textContent !== nextClock) clockEl.textContent = nextClock;
            const nextDaily = `${formatDurationShort(liveFocusSec)} / ${targetMin}m`;
            if (dailyEl.textContent !== nextDaily) dailyEl.textContent = nextDaily;
            const nextWidth = `${pct}%`;
            if (barEl.style.width !== nextWidth) barEl.style.width = nextWidth;
        },

        renderActions(el, ctx) {
            if (!el) return;
            const habits = Array.isArray(ctx.habits) ? ctx.habits : [];
            const focusHabits = habits.filter(h => h.habit_type === 'focus_timer');
            if (focusHabits.length === 0) {
                el.innerHTML = '';
                return;
            }
            const pomo = ctx.pomodoroState || {};
            if (!el.querySelector('[data-widget-action="toggle-pomodoro"]')) {
                el.innerHTML = `
                    <div style="display:flex;gap:0.5rem;">
                        <button type="button" class="orbit-widget-btn orbit-widget-btn-primary" data-widget-action="toggle-pomodoro" style="flex:1;"></button>
                        <button type="button" class="orbit-widget-btn" data-widget-action="reset-pomodoro">Reset</button>
                    </div>
                `;
            }
            const primaryBtn = el.querySelector('[data-widget-action="toggle-pomodoro"]');
            const nextLabel = getPrimaryActionLabel(pomo);
            if (primaryBtn.textContent !== nextLabel) {
                primaryBtn.textContent = nextLabel;
            }
        }
    });

    registry.registerAdapter('time_limit', {
        id: 'time_limit',
        title: 'Time Limits',
        renderHeaderMeta(el, ctx) {
            if (!el) return;
            const habits = (Array.isArray(ctx.habits) ? ctx.habits : []).filter(h => h.habit_type === 'limit');
            const exceededCount = habits.filter(h => {
                const capSec = Math.max(1, Number(h.max_minutes_per_day) || 30) * 60;
                return (Number(h.today_usage_seconds) || 0) > capSec;
            }).length;
            const warnCount = habits.filter(h => {
                const capSec = Math.max(1, Number(h.max_minutes_per_day) || 30) * 60;
                const spent = Number(h.today_usage_seconds) || 0;
                return spent <= capSec && spent >= capSec * 0.8;
            }).length;

            let pill = el.querySelector('[data-role="limit-summary-pill"]');
            if (!pill) {
                el.innerHTML = `<span class="orbit-widget-pill" data-role="limit-summary-pill"></span>`;
                pill = el.querySelector('[data-role="limit-summary-pill"]');
            }
            if (exceededCount > 0) {
                pill.dataset.state = 'exceeded';
                pill.textContent = `${exceededCount} exceeded`;
            } else if (warnCount > 0) {
                pill.dataset.state = 'warning';
                pill.textContent = `${warnCount} near cap`;
            } else {
                pill.dataset.state = 'normal';
                pill.textContent = `${habits.length} active`;
            }
        },

        renderBody(el, ctx) {
            if (!el) return;
            const habits = (Array.isArray(ctx.habits) ? ctx.habits : []).filter(h => h.habit_type === 'limit');
            if (habits.length === 0) {
                if (el.dataset.empty !== 'true') {
                    el.dataset.empty = 'true';
                    el.innerHTML = `<p style="font-size:0.75rem;color:var(--orbit-muted);margin:0;">No Time Limit habits configured.</p>`;
                }
                return;
            }

            if (el.dataset.empty === 'true' || !el.querySelector('[data-widget-role="limit-list"]')) {
                el.dataset.empty = 'false';
                el.innerHTML = `<div data-widget-role="limit-list" style="display:flex;flex-direction:column;gap:0.625rem;"></div>`;
            }

            const listEl = el.querySelector('[data-widget-role="limit-list"]');
            const activeIds = new Set(habits.map(h => String(h.id)));
            Array.from(listEl.children).forEach(child => {
                if (!activeIds.has(child.dataset.habitId)) {
                    child.remove();
                }
            });

            habits.forEach(habit => {
                const spentSec = Math.max(0, Number(habit.today_usage_seconds) || 0);
                const capMin = Math.max(1, Number(habit.max_minutes_per_day) || 30);
                const capSec = capMin * 60;
                const rawPct = (spentSec / capSec) * 100;
                const barPct = Math.min(100, Math.round(rawPct));
                const barState = rawPct > 100 ? 'exceeded' : rawPct >= 80 ? 'warning' : 'normal';
                const usageText = formatUsagePair(spentSec, capMin, habit.limit_unit || 'minutes');
                const domainsText = Array.isArray(habit.tracked_domains) && habit.tracked_domains.length > 0
                    ? habit.tracked_domains.join(', ')
                    : 'No domains configured';

                let row = listEl.querySelector(`[data-habit-id="${habit.id}"]`);
                if (!row) {
                    row = document.createElement('div');
                    row.dataset.habitId = String(habit.id);
                    row.style.cssText = 'display:flex;flex-direction:column;gap:0.25rem;';
                    row.innerHTML = `
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;font-size:0.75rem;">
                            <span data-role="habit-name" style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></span>
                            <span data-role="habit-usage" style="font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;"></span>
                        </div>
                        <div data-role="habit-domains" style="font-size:0.6875rem;color:var(--orbit-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>
                        <div class="orbit-widget-progress">
                            <div class="orbit-widget-progress-fill" data-role="habit-bar" style="width:0%;"></div>
                        </div>
                    `;
                    listEl.appendChild(row);
                }

                const nameEl = row.querySelector('[data-role="habit-name"]');
                const usageEl = row.querySelector('[data-role="habit-usage"]');
                const domainsEl = row.querySelector('[data-role="habit-domains"]');
                const barEl = row.querySelector('[data-role="habit-bar"]');

                const nextName = `${habit.emoji || '⏳'} ${habit.name}`;
                if (nameEl.textContent !== nextName) nameEl.textContent = nextName;
                if (usageEl.textContent !== usageText) usageEl.textContent = usageText;
                usageEl.style.color = barState === 'exceeded'
                    ? 'var(--orbit-accent-rose)'
                    : barState === 'warning'
                        ? 'var(--orbit-accent-amber)'
                        : 'var(--orbit-text)';
                if (domainsEl.textContent !== domainsText) domainsEl.textContent = domainsText;
                const nextWidth = `${barPct}%`;
                if (barEl.style.width !== nextWidth) barEl.style.width = nextWidth;
                if (barEl.dataset.state !== barState) barEl.dataset.state = barState;
            });
        },

        renderActions(el, _ctx) {
            if (!el) return;
            if (!el.dataset.initialized) {
                el.dataset.initialized = 'true';
                el.innerHTML = `<div style="font-size:0.6875rem;color:var(--orbit-muted);">Live domain usage synced automatically</div>`;
            }
        }
    });
}
