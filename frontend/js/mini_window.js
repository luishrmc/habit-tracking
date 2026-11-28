const MINI_WINDOW_STORAGE_KEY = 'orbit_mini_window_v1';
const VIEWPORT_MARGIN_PX = 8;

const adapters = new Map();

let state = {
    floating: false,
    x: null,
    y: null
};

let boundContainer = null;
let activeType = 'focus_timer';
let stateChangeListener = null;
let resizeBound = false;

function loadState() {
    try {
        const raw = localStorage.getItem(MINI_WINDOW_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
            if (typeof parsed.floating === 'boolean') state.floating = parsed.floating;
            if (typeof parsed.x === 'number' && Number.isFinite(parsed.x)) state.x = parsed.x;
            if (typeof parsed.y === 'number' && Number.isFinite(parsed.y)) state.y = parsed.y;
        }
    } catch (_e) {
        // Ignore malformed localStorage
    }
}

function saveState() {
    try {
        localStorage.setItem(MINI_WINDOW_STORAGE_KEY, JSON.stringify(state));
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

    if (!state.floating) {
        boundContainer.classList.remove('orbit-mini-floating');
        boundContainer.style.left = '';
        boundContainer.style.top = '';
        return;
    }

    boundContainer.classList.add('orbit-mini-floating');
    const rect = boundContainer.getBoundingClientRect();
    const fallbackX = window.innerWidth - (rect.width || 320) - 24;
    const fallbackY = window.innerHeight - (rect.height || 260) - 24;
    const rawX = typeof state.x === 'number' ? state.x : fallbackX;
    const rawY = typeof state.y === 'number' ? state.y : fallbackY;
    const clamped = clampToViewport(rawX, rawY, boundContainer);

    state.x = clamped.x;
    state.y = clamped.y;
    boundContainer.style.left = `${clamped.x}px`;
    boundContainer.style.top = `${clamped.y}px`;
}

function notifyChange() {
    if (typeof stateChangeListener === 'function') {
        stateChangeListener({ ...state, type: activeType });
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
            if (!state.floating) {
                state.floating = true;
                containerEl.classList.add('orbit-mini-floating');
            }
            containerEl.classList.add('orbit-mini-dragging');
        }

        const clamped = clampToViewport(dragSession.origLeft + dx, dragSession.origTop + dy, containerEl);
        state.x = clamped.x;
        state.y = clamped.y;
        containerEl.style.left = `${clamped.x}px`;
        containerEl.style.top = `${clamped.y}px`;
    });

    const endDrag = event => {
        if (!dragSession || event.pointerId !== dragSession.pointerId) return;
        const wasMoved = dragSession.moved;
        dragSession = null;
        containerEl.classList.remove('orbit-mini-dragging');
        if (wasMoved) {
            saveState();
            notifyChange();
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
            renderHeaderMeta: adapter.renderHeaderMeta || (() => {}),
            renderBody: adapter.renderBody || (() => {}),
            renderActions: adapter.renderActions || (() => {})
        });
    },

    getAdapter(type) {
        return adapters.get(type) || null;
    },

    attach(containerEl, type = 'focus_timer', onStateChange = null) {
        loadState();
        boundContainer = containerEl;
        activeType = type;
        stateChangeListener = onStateChange;
        bindDragEvents(containerEl);

        if (!resizeBound) {
            resizeBound = true;
            window.addEventListener('resize', () => {
                if (state.floating && boundContainer) {
                    applyFloatingLayout();
                    saveState();
                }
            });
        }
        applyFloatingLayout();
    },

    isFloating() {
        return state.floating;
    },

    setFloatingMode(enabled) {
        state.floating = Boolean(enabled);
        applyFloatingLayout();
        saveState();
        notifyChange();
    },

    resetPosition() {
        state.x = null;
        state.y = null;
        applyFloatingLayout();
        saveState();
        notifyChange();
    },

    applyPosition() {
        applyFloatingLayout();
    },

    renderActive(context) {
        const adapter = adapters.get(activeType);
        if (!adapter || !boundContainer) return;
        adapter.renderHeaderMeta(boundContainer, context);
        adapter.renderBody(boundContainer, context);
        adapter.renderActions(boundContainer, context);
    }
};
